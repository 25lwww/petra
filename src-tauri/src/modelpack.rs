//! 模型整合包（`.zip`）：把「已导入的 PSD + 每个模型的配置 + 可选当前人设」打成
//! 一个不加密的 zip，并支持再次导入。
//!
//! 包格式（format = `petra-model-bundle`，version = 1）：
//! ```text
//! manifest.json
//! models/<模型文件名>.psd
//! ```
//! `manifest.json` 只保存配置元数据，PSD 本体在 `models/` 下单独存放。导入时只按
//! manifest 里声明的、经过校验的模型名读取固定路径，不把 zip 条目名直接当磁盘路径，
//! 从根上杜绝 zip-slip（`../` 之类路径穿越）。

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeSet;
use std::fs::File;
use std::io::{Cursor, Read, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const PACKAGE_FORMAT: &str = "petra-model-bundle";
pub const PACKAGE_VERSION: u32 = 1;
const MANIFEST_NAME: &str = "manifest.json";
const MODELS_PREFIX: &str = "models/";
const MAX_MANIFEST_BYTES: u64 = 8 * 1024 * 1024;
const MAX_MODEL_BYTES: u64 = 200 * 1024 * 1024;
const MAX_TOTAL_MODEL_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_MODELS: usize = 100;

/// 每个模型各自的大小、边界、圆角、模型调节参数与自动行为。
/// 字段名与前端 `Settings` 中的 per-model map 对齐（camelCase）。
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageConfig {
    #[serde(default)]
    pub model_profiles: Map<String, Value>,
    #[serde(default)]
    pub model_params: Map<String, Value>,
    #[serde(default)]
    pub model_auto: Map<String, Value>,
    #[serde(default)]
    pub model_scales: Map<String, Value>,
    #[serde(default)]
    pub bounds_paddings: Map<String, Value>,
    #[serde(default)]
    pub bounds_corners: Map<String, Value>,
}

/// 当前生效的人设的结构化字段。
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonaFields {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub age: String,
    #[serde(default)]
    pub identity: String,
    #[serde(default)]
    pub world: String,
    #[serde(default)]
    pub desire: String,
    #[serde(default)]
    pub traits: String,
    #[serde(default)]
    pub speech: String,
    #[serde(default)]
    pub catchphrase: String,
    #[serde(default)]
    pub emoji: String,
}

fn default_true() -> bool {
    true
}

/// 勾选“包含人设参数”时写入整合包的内容：只有当前生效人设的字段、自由补充和称呼。
/// 不包含 API Key、接口地址/模型、人设预设列表、聊天记录。
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonaParameters {
    #[serde(default)]
    pub persona_fields: PersonaFields,
    #[serde(default)]
    pub persona_free: String,
    #[serde(default)]
    pub nickname: String,
    #[serde(default = "default_true")]
    pub persona_initialized: bool,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageManifest {
    pub format: String,
    pub version: u32,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub models: Vec<String>,
    #[serde(default)]
    pub config: PackageConfig,
    #[serde(default)]
    pub persona: Option<PersonaParameters>,
}

/// 面板导出时提交的请求（模型文件由后端自己从 models 目录读取，不经过浏览器）。
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    #[serde(default)]
    pub include_persona: bool,
    #[serde(default)]
    pub config: PackageConfig,
    #[serde(default)]
    pub persona: Option<PersonaParameters>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInspect {
    pub name: String,
    pub size: u64,
    pub exists: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectResult {
    pub format: String,
    pub version: u32,
    pub app_version: String,
    pub created_at: String,
    pub models: Vec<ModelInspect>,
    pub conflicts: Vec<String>,
    pub has_persona: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportOutcome {
    pub imported: Vec<String>,
    pub skipped: Vec<String>,
    pub config: PackageConfig,
    pub persona: Option<PersonaParameters>,
    pub applied_persona: bool,
    pub switch_to: Option<String>,
}

fn open_zip(data: &[u8]) -> Result<ZipArchive<Cursor<&[u8]>>, String> {
    ZipArchive::new(Cursor::new(data)).map_err(|e| format!("不是有效的 zip 整合包：{e}"))
}

fn validate_manifest(m: &PackageManifest) -> Result<(), String> {
    if m.format != PACKAGE_FORMAT {
        return Err("不是 Petra 模型整合包（format 字段不匹配）".into());
    }
    if m.version != PACKAGE_VERSION {
        return Err(format!(
            "不支持的整合包版本：{}（当前只支持 {}）",
            m.version, PACKAGE_VERSION
        ));
    }
    if m.models.is_empty() {
        return Err("整合包里没有模型".into());
    }
    if m.models.len() > MAX_MODELS {
        return Err(format!("整合包里的模型过多（最多 {MAX_MODELS} 个）"));
    }
    let mut seen = BTreeSet::new();
    for raw in &m.models {
        let name = crate::sanitize_psd_name(raw);
        if name != *raw || !name.to_lowercase().ends_with(".psd") {
            return Err(format!("整合包里的模型名不合法：{raw}"));
        }
        if !seen.insert(name.clone()) {
            return Err(format!("整合包清单里模型重复：{name}"));
        }
    }
    Ok(())
}

fn read_manifest(data: &[u8]) -> Result<PackageManifest, String> {
    let mut zip = open_zip(data)?;
    let mut entry = zip
        .by_name(MANIFEST_NAME)
        .map_err(|_| "整合包缺少 manifest.json".to_string())?;
    if entry.size() > MAX_MANIFEST_BYTES {
        return Err("整合包清单过大".into());
    }
    let mut text = String::new();
    entry
        .read_to_string(&mut text)
        .map_err(|e| format!("读取整合包清单失败：{e}"))?;
    let m: PackageManifest =
        serde_json::from_str(&text).map_err(|e| format!("整合包清单格式错误：{e}"))?;
    validate_manifest(&m)?;
    Ok(m)
}

fn list_installed_models(dir: &Path) -> Result<Vec<String>, String> {
    let rd = std::fs::read_dir(dir).map_err(|e| format!("读取模型目录失败：{e}"))?;
    let mut names: Vec<String> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let valid = name.to_lowercase().ends_with(".psd")
                && crate::sanitize_psd_name(&name) == name;
            valid.then_some(name)
        })
        .collect();
    names.sort();
    Ok(names)
}

fn pick_entries(map: &Map<String, Value>, names: &BTreeSet<String>) -> Map<String, Value> {
    map.iter()
        .filter(|(k, _)| names.contains(*k))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect()
}

fn filter_config(config: &PackageConfig, names: &BTreeSet<String>) -> PackageConfig {
    PackageConfig {
        model_profiles: pick_entries(&config.model_profiles, names),
        model_params: pick_entries(&config.model_params, names),
        model_auto: pick_entries(&config.model_auto, names),
        model_scales: pick_entries(&config.model_scales, names),
        bounds_paddings: pick_entries(&config.bounds_paddings, names),
        bounds_corners: pick_entries(&config.bounds_corners, names),
    }
}

fn zip_opts() -> SimpleFileOptions {
    SimpleFileOptions::default().compression_method(CompressionMethod::Deflated)
}

/// 生成整合包字节。模型文件直接由后端从 models 目录读取，配置只保留实际存在的模型。
pub fn export_package(dir: &Path, req: &ExportRequest) -> Result<Vec<u8>, String> {
    let names = list_installed_models(dir)?;
    if names.is_empty() {
        return Err("还没有已导入的模型，无法导出配置".into());
    }
    let name_set: BTreeSet<String> = names.iter().cloned().collect();
    let persona = if req.include_persona {
        Some(
            req.persona
                .clone()
                .ok_or_else(|| "勾选了人设参数，但请求里没有当前人设".to_string())?,
        )
    } else {
        None
    };
    let manifest = PackageManifest {
        format: PACKAGE_FORMAT.to_string(),
        version: PACKAGE_VERSION,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        created_at: chrono::Local::now().to_rfc3339(),
        models: names.clone(),
        config: filter_config(&req.config, &name_set),
        persona,
    };
    let manifest_json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("生成整合包清单失败：{e}"))?;

    let mut zw = ZipWriter::new(Cursor::new(Vec::<u8>::new()));
    zw.start_file(MANIFEST_NAME, zip_opts())
        .map_err(|e| format!("写入整合包清单失败：{e}"))?;
    zw.write_all(manifest_json.as_bytes())
        .map_err(|e| format!("写入整合包清单失败：{e}"))?;

    let mut total: u64 = 0;
    for name in &names {
        let path = dir.join(name);
        let meta = std::fs::metadata(&path).map_err(|e| format!("读取模型 {name} 失败：{e}"))?;
        if meta.len() > MAX_MODEL_BYTES {
            return Err(format!("模型 {name} 超过 200MB，无法打包"));
        }
        total = total.saturating_add(meta.len());
        if total > MAX_TOTAL_MODEL_BYTES {
            return Err("模型总大小超过 1GB，无法打包".into());
        }
        zw.start_file(format!("{MODELS_PREFIX}{name}"), zip_opts())
            .map_err(|e| format!("写入模型 {name} 失败：{e}"))?;
        let mut f = File::open(&path).map_err(|e| format!("读取模型 {name} 失败：{e}"))?;
        std::io::copy(&mut f, &mut zw).map_err(|e| format!("写入模型 {name} 失败：{e}"))?;
    }
    let cursor = zw.finish().map_err(|e| format!("完成整合包失败：{e}"))?;
    Ok(cursor.into_inner())
}

/// 只读检查整合包：列出模型、大小、同名冲突与是否带人设，不改任何文件。
pub fn inspect_package(dir: &Path, data: &[u8]) -> Result<InspectResult, String> {
    let manifest = read_manifest(data)?;
    let mut zip = open_zip(data)?;
    let mut models = Vec::new();
    let mut conflicts = Vec::new();
    let mut total: u64 = 0;
    for name in &manifest.models {
        let path_in_zip = format!("{MODELS_PREFIX}{name}");
        let entry = zip
            .by_name(&path_in_zip)
            .map_err(|_| format!("整合包缺少模型文件：{name}"))?;
        let size = entry.size();
        if size > MAX_MODEL_BYTES {
            return Err(format!("模型 {name} 超过 200MB，无法导入"));
        }
        total = total.saturating_add(size);
        if total > MAX_TOTAL_MODEL_BYTES {
            return Err("整合包内模型总大小超过 1GB，无法导入".into());
        }
        let exists = dir.join(name).is_file();
        if exists {
            conflicts.push(name.clone());
        }
        models.push(ModelInspect {
            name: name.clone(),
            size,
            exists,
        });
    }
    Ok(InspectResult {
        format: manifest.format,
        version: manifest.version,
        app_version: manifest.app_version,
        created_at: manifest.created_at,
        models,
        conflicts,
        has_persona: manifest.persona.is_some(),
    })
}

fn write_model_atomic(dir: &Path, name: &str, bytes: &[u8], index: usize) -> Result<(), String> {
    let tmp = dir.join(format!(".import-{}-{index}.tmp", std::process::id()));
    let target = dir.join(name);
    if let Err(e) = std::fs::write(&tmp, bytes) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("写入模型 {name} 失败：{e}"));
    }
    if let Err(e) = std::fs::rename(&tmp, &target) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("保存模型 {name} 失败：{e}"));
    }
    Ok(())
}

/// 导入整合包：按 manifest 声明的固定 `models/<name>` 读取，只写 models 目录。
/// 同名模型是否覆盖由 `overwrite` 决定；没有写入的模型，其配置也不会被应用。
pub fn import_package(
    dir: &Path,
    data: &[u8],
    overwrite: bool,
    apply_persona: bool,
    switch_to_first: bool,
) -> Result<ImportOutcome, String> {
    let manifest = read_manifest(data)?;
    let mut zip = open_zip(data)?;

    // 先把包内结构整体校验一遍，避免读到一半才因为缺文件/超大失败。
    let mut total: u64 = 0;
    for name in &manifest.models {
        let entry = zip
            .by_name(&format!("{MODELS_PREFIX}{name}"))
            .map_err(|_| format!("整合包缺少模型文件：{name}"))?;
        if entry.size() > MAX_MODEL_BYTES {
            return Err(format!("模型 {name} 超过 200MB，无法导入"));
        }
        total = total.saturating_add(entry.size());
        if total > MAX_TOTAL_MODEL_BYTES {
            return Err("整合包内模型总大小超过 1GB，无法导入".into());
        }
    }

    let mut imported: Vec<String> = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    for (index, name) in manifest.models.iter().enumerate() {
        let exists = dir.join(name).is_file();
        if exists && !overwrite {
            skipped.push(name.clone());
            continue;
        }
        let mut entry = zip
            .by_name(&format!("{MODELS_PREFIX}{name}"))
            .map_err(|_| format!("整合包缺少模型文件：{name}"))?;
        let mut bytes = Vec::with_capacity(entry.size() as usize);
        entry
            .read_to_end(&mut bytes)
            .map_err(|e| format!("读取模型 {name} 失败：{e}"))?;
        if bytes.len() as u64 > MAX_MODEL_BYTES {
            return Err(format!("模型 {name} 超过 200MB，无法导入"));
        }
        write_model_atomic(dir, name, &bytes, index)?;
        imported.push(name.clone());
    }

    let imported_set: BTreeSet<String> = imported.iter().cloned().collect();
    let config = filter_config(&manifest.config, &imported_set);
    let applied_persona = apply_persona && manifest.persona.is_some();
    let persona = if applied_persona { manifest.persona.clone() } else { None };
    let switch_to = if switch_to_first { imported.first().cloned() } else { None };

    Ok(ImportOutcome {
        imported,
        skipped,
        config,
        persona,
        applied_persona,
        switch_to,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let n = SEQ.fetch_add(1, Ordering::SeqCst);
        // cargo 的 [env] 把 TEMP 指到仓库内的 build-tmp（带拒绝删除子项的 ACL）；
        // 测试临时目录改用 target 下，和构建产物一样可自由创建/清理。
        let p = std::env::current_dir()
            .unwrap()
            .join("target")
            .join("petra-modelpack-tests")
            .join(format!("{tag}-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    fn config_for(models: &[&str]) -> PackageConfig {
        let mut cfg = PackageConfig::default();
        for (i, name) in models.iter().enumerate() {
            cfg.model_profiles.insert(
                (*name).to_string(),
                json!({"scale": 1.0 + i as f64 * 0.1, "padding": {"left": 0, "right": 0, "top": 0, "bottom": 0}, "corner": 0}),
            );
            cfg.model_params.insert((*name).to_string(), json!({"hairSway": 1.2}));
            cfg.model_auto.insert((*name).to_string(), json!({"breathing": true}));
            cfg.model_scales.insert((*name).to_string(), json!(1.0));
            cfg.bounds_paddings.insert((*name).to_string(), json!({"left": 0}));
            cfg.bounds_corners.insert((*name).to_string(), json!(0));
        }
        cfg
    }

    #[test]
    fn export_inspect_import_roundtrip() {
        let src = temp_dir("src");
        let dst = temp_dir("dst");
        std::fs::write(src.join("alpha.psd"), b"alpha-psd").unwrap();
        std::fs::write(src.join("beta.psd"), b"beta-psd").unwrap();
        let mut cfg = config_for(&["alpha.psd", "beta.psd"]);
        cfg.model_params.insert("ghost.psd".into(), json!({"hairSway": 0.1}));
        let persona = PersonaParameters {
            persona_fields: PersonaFields { name: "小满".into(), traits: "安静".into(), ..Default::default() },
            persona_free: "自由补充".into(),
            nickname: "老大".into(),
            persona_initialized: true,
        };
        let req = ExportRequest { include_persona: true, config: cfg, persona: Some(persona.clone()) };
        let bytes = export_package(&src, &req).unwrap();

        let inspect = inspect_package(&src, &bytes).unwrap();
        assert_eq!(inspect.models.len(), 2);
        assert_eq!(inspect.conflicts, vec!["alpha.psd", "beta.psd"]);
        assert!(inspect.has_persona);

        let out = import_package(&dst, &bytes, false, true, true).unwrap();
        assert_eq!(out.imported, vec!["alpha.psd", "beta.psd"]);
        assert!(out.skipped.is_empty());
        assert_eq!(std::fs::read(dst.join("alpha.psd")).unwrap(), b"alpha-psd");
        assert!(!out.config.model_params.contains_key("ghost.psd"));
        assert_eq!(out.config.model_params["alpha.psd"]["hairSway"], json!(1.2));
        assert!(out.applied_persona);
        assert_eq!(out.persona.unwrap().nickname, "老大");
        assert_eq!(out.switch_to.as_deref(), Some("alpha.psd"));
        let _ = std::fs::remove_dir_all(&src);
        let _ = std::fs::remove_dir_all(&dst);
    }

    #[test]
    fn import_skips_conflicts_unless_overwrite() {
        let src = temp_dir("src2");
        let dst = temp_dir("dst2");
        std::fs::write(src.join("alpha.psd"), b"new").unwrap();
        std::fs::write(src.join("beta.psd"), b"new-beta").unwrap();
        std::fs::write(dst.join("alpha.psd"), b"old").unwrap();
        let req = ExportRequest { config: config_for(&["alpha.psd", "beta.psd"]), ..Default::default() };
        let bytes = export_package(&src, &req).unwrap();

        let skip = import_package(&dst, &bytes, false, false, false).unwrap();
        assert_eq!(skip.skipped, vec!["alpha.psd"]);
        assert_eq!(skip.imported, vec!["beta.psd"]);
        assert_eq!(std::fs::read(dst.join("alpha.psd")).unwrap(), b"old");
        assert!(!skip.config.model_params.contains_key("alpha.psd"));
        assert!(skip.persona.is_none());
        assert!(skip.switch_to.is_none());

        let over = import_package(&dst, &bytes, true, false, false).unwrap();
        assert_eq!(over.skipped.len(), 0);
        assert_eq!(std::fs::read(dst.join("alpha.psd")).unwrap(), b"new");
        assert!(over.config.model_profiles.contains_key("alpha.psd"));
        let _ = std::fs::remove_dir_all(&src);
        let _ = std::fs::remove_dir_all(&dst);
    }

    #[test]
    fn rejects_path_traversal_model_names() {
        let mut manifest = PackageManifest {
            format: PACKAGE_FORMAT.into(),
            version: PACKAGE_VERSION,
            app_version: String::new(),
            created_at: String::new(),
            models: vec!["../evil.psd".into()],
            config: PackageConfig::default(),
            persona: None,
        };
        manifest.models = vec!["../evil.psd".into()];
        let mut zw = ZipWriter::new(Cursor::new(Vec::<u8>::new()));
        zw.start_file(MANIFEST_NAME, zip_opts()).unwrap();
        zw.write_all(serde_json::to_string(&manifest).unwrap().as_bytes()).unwrap();
        zw.start_file("models/../evil.psd", zip_opts()).unwrap();
        zw.write_all(b"evil").unwrap();
        let bytes = zw.finish().unwrap().into_inner();
        let dir = temp_dir("evil");
        assert!(read_manifest(&bytes).is_err());
        assert!(inspect_package(&dir, &bytes).is_err());
        assert!(import_package(&dir, &bytes, true, false, false).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn json_contract_matches_panel_camel_case() {
        // 控制面板（浏览器）发来的字段名是 camelCase；这里钉住 Rust 侧的 JSON 契约。
        let req: ExportRequest = serde_json::from_value(json!({
            "includePersona": true,
            "config": {
                "modelProfiles": { "a.psd": { "scale": 1.0 } },
                "modelParams": { "a.psd": { "hairSway": 1.2 } },
                "modelAuto": { "a.psd": { "breathing": true } }
            },
            "persona": {
                "personaFields": { "name": "小满", "traits": "安静" },
                "personaFree": "自由补充",
                "nickname": "老大",
                "personaInitialized": true
            }
        }))
        .unwrap();
        assert!(req.include_persona);
        assert_eq!(req.config.model_profiles["a.psd"]["scale"], json!(1.0));
        assert_eq!(req.config.model_params["a.psd"]["hairSway"], json!(1.2));
        let p = req.persona.unwrap();
        assert_eq!(p.persona_fields.name, "小满");
        assert_eq!(p.nickname, "老大");

        let outcome = ImportOutcome {
            imported: vec!["a.psd".into()],
            skipped: vec![],
            config: config_for(&["a.psd"]),
            persona: Some(p),
            applied_persona: true,
            switch_to: Some("a.psd".into()),
        };
        let v = serde_json::to_value(&outcome).unwrap();
        assert!(v.get("appliedPersona").is_some());
        assert!(v.get("switchTo").is_some());
        assert!(v["config"].get("modelProfiles").is_some());
        assert!(v["config"].get("boundsPaddings").is_some());
    }
}
