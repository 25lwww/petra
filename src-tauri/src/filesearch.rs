//! 本地文件索引与搜索：内置的轻量「Everything」式服务（只索引文件名/路径元数据，不读内容）。
//!
//! 设计要点：
//! - 随应用启动在后台线程建立索引：用户目录 + 其它固定盘；之后每 45 秒增量重扫一次，
//!   索引只存在内存里（不写磁盘，不联网），不读取文件内容；
//! - 跳过系统/程序/缓存/隐藏目录与系统文件（AppData、Windows、Program Files、node_modules、
//!   .git、所有点开头目录等），既提速也避免把隐私敏感目录带进索引；
//! - 搜索只在用户明确让桌宠「找文件」时由工具触发，结果仅在本机弹窗展示给用户；
//!   返回给模型的内容只有数量/状态，不包含具体路径，避免把文件名泄露给远端 API。

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const MAX_ENTRIES: usize = 350_000;
const RESCAN_EVERY: Duration = Duration::from_secs(45);
const MAX_QUERY_CHARS: usize = 120;

#[derive(Clone, Serialize)]
pub struct FileHit {
    pub path: String,
    pub name: String,
    pub dir: String,
    pub size: u64,
    /// 修改时间（Unix 毫秒）
    pub modified: u64,
    /// 扩展名（大写）或「文件」
    pub kind: String,
}

#[derive(Clone, Serialize)]
pub struct FileSearchResponse {
    pub ready: bool,
    pub indexing: bool,
    pub total: usize,
    pub truncated: bool,
    pub hits: Vec<FileHit>,
}

struct Entry {
    path: String,
    name: String,
    name_lower: String,
    dir_lower: String,
    size: u64,
    modified: u64,
    kind: String,
}

#[derive(Default)]
struct Index {
    entries: Vec<Entry>,
    roots: Vec<String>,
    building: bool,
    ready: bool,
    truncated: bool,
}

#[derive(Clone)]
pub struct FileSearchState {
    shared: Arc<Mutex<Index>>,
}

pub fn new_state() -> FileSearchState {
    FileSearchState { shared: Arc::new(Mutex::new(Index::default())) }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn metadata_ms(meta: &std::fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// 需要跳过的目录名（小写比较）：系统/程序/缓存/依赖目录；点开头的目录另行跳过（含 .ssh/.gnupg/.tauri 等隐私目录）。
const SKIP_DIRS: &[&str] = &[
    "appdata", "$recycle.bin", "system volume information", "windows", "program files",
    "program files (x86)", "programdata", "node_modules", "target", "bower_components",
    "__pycache__", "venv", "env", "site-packages", "winsxs", "recovery", "perflogs",
    "msocache", "$windows.~bt", "$windows.~ws", "onedrivetemp", "packages", "dist", "build",
];

/// 跳过的「噪声文件」扩展名（临时/日志/编译中间产物）
const SKIP_EXTS: &[&str] = &[
    "tmp", "temp", "log", "lock", "pdb", "obj", "etl", "tlog", "cache", "part", "crdownload", "mui",
];

fn should_skip_dir_name(name: &str) -> bool {
    if name.is_empty() || name.starts_with('.') {
        return true;
    }
    let lower = name.to_lowercase();
    SKIP_DIRS.contains(&lower.as_str())
}

fn should_skip_file(name: &str, ext: &str) -> bool {
    if name.is_empty() || name.starts_with('.') {
        return true;
    }
    SKIP_EXTS.contains(&ext)
}

#[cfg(windows)]
fn is_hidden_or_system(meta: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const HIDDEN: u32 = 0x2;
    const SYSTEM: u32 = 0x4;
    const REPARSE: u32 = 0x400;
    let attrs = meta.file_attributes();
    attrs & (HIDDEN | SYSTEM | REPARSE) != 0
}

#[cfg(not(windows))]
fn is_hidden_or_system(meta: &std::fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    // Unix：以点开头的已由名字过滤；这里只排除 setuid 之类的特殊文件
    let mode = meta.mode();
    mode & 0o6000 != 0
}

fn collect_roots() -> Vec<PathBuf> {
    if let Ok(raw) = std::env::var("PETRA_FILE_SEARCH_ROOTS") {
        let mut out = Vec::new();
        for part in raw.split(';') {
            let p = PathBuf::from(part.trim());
            if p.is_dir() {
                out.push(p);
            }
        }
        if !out.is_empty() {
            return out;
        }
    }
    let mut roots: Vec<PathBuf> = Vec::new();
    #[cfg(windows)]
    {
        if let Ok(home) = std::env::var("USERPROFILE") {
            let p = PathBuf::from(home);
            if p.is_dir() {
                roots.push(p);
            }
        }
        // 其余固定盘（D:..Z:）也纳入；C 盘的用户数据已由 USERPROFILE 覆盖，避免重复扫 C:\
        for letter in b'D'..=b'Z' {
            let p = PathBuf::from(format!("{}:\\", letter as char));
            if p.is_dir() {
                roots.push(p);
            }
        }
    }
    #[cfg(not(windows))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let p = PathBuf::from(home);
            if p.is_dir() {
                roots.push(p);
            }
        }
    }
    roots
}

fn scan_roots(roots: &[PathBuf]) -> (Vec<Entry>, bool) {
    let mut entries: Vec<Entry> = Vec::new();
    let mut truncated = false;
    'roots: for root in roots {
        let mut stack: Vec<PathBuf> = vec![root.clone()];
        while let Some(dir) = stack.pop() {
            // 防御：无权限/不存在的目录直接跳过
            let Ok(rd) = std::fs::read_dir(&dir) else { continue };
            for item in rd.flatten() {
                let name_os = item.file_name();
                let name = name_os.to_string_lossy();
                let Ok(ft) = item.file_type() else { continue };
                if ft.is_symlink() {
                    continue;
                }
                let path = item.path();
                if ft.is_dir() {
                    if should_skip_dir_name(&name) {
                        continue;
                    }
                    if let Ok(meta) = item.metadata() {
                        if is_hidden_or_system(&meta) {
                            continue;
                        }
                    }
                    stack.push(path);
                } else if ft.is_file() {
                    let lower_name = name.to_lowercase();
                    let ext = lower_name.rsplit_once('.').map(|(_, e)| e.to_string()).unwrap_or_default();
                    if should_skip_file(&lower_name, &ext) && !lower_name.starts_with('.') {
                        // 点开头的名字在 should_skip_file 内部已拦截；这里只拦截噪声扩展名
                        continue;
                    }
                    if lower_name.starts_with('.') {
                        continue;
                    }
                    let Ok(meta) = item.metadata() else { continue };
                    if is_hidden_or_system(&meta) {
                        continue;
                    }
                    let dir_str = path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
                    entries.push(Entry {
                        path: path.to_string_lossy().to_string(),
                        name: name.to_string(),
                        name_lower: lower_name,
                        dir_lower: dir_str.to_lowercase(),
                        size: meta.len(),
                        modified: metadata_ms(&meta),
                        kind: if ext.is_empty() { "文件".to_string() } else { ext.to_uppercase() },
                    });
                    if entries.len() >= MAX_ENTRIES {
                        truncated = true;
                        break 'roots;
                    }
                }
            }
        }
    }
    (entries, truncated)
}

/// 启动后台索引线程（幂等：只调用一次）。
pub fn start_indexer(state: FileSearchState) {
    let shared = state.shared;
    std::thread::Builder::new()
        .name("petra-file-index".into())
        .spawn(move || {
            let roots = collect_roots();
            {
                let mut idx = shared.lock().unwrap();
                idx.roots = roots.iter().map(|p| p.to_string_lossy().to_string()).collect();
                idx.building = true;
            }
            loop {
                let (entries, truncated) = scan_roots(&roots);
                {
                    let mut idx = shared.lock().unwrap();
                    idx.entries = entries;
                    idx.truncated = truncated;
                    idx.building = false;
                    idx.ready = true;
                }
                crate::log_line(&format!(
                    "[filesearch] 索引完成：{} 条（{}）",
                    shared.lock().map(|i| i.entries.len()).unwrap_or(0),
                    if truncated { "已截断" } else { "完整" }
                ));
                std::thread::sleep(RESCAN_EVERY);
                if let Ok(mut idx) = shared.lock() {
                    idx.building = true;
                }
            }
        })
        .ok();
}

fn is_subsequence(needle: &str, hay: &str) -> bool {
    let mut it = hay.chars();
    needle.chars().all(|c| it.any(|h| h == c))
}

/// 有界编辑距离是否 ≤ max_d（仅用于 ASCII 查询词的拼写容错；支持相邻字符换位的 Damerau 距离）
fn edit_distance_leq(a: &[u8], b: &[u8], max_d: usize) -> bool {
    let m = b.len();
    let mut prev2: Vec<usize> = vec![0; m + 1];
    let mut prev: Vec<usize> = (0..=m).collect();
    let mut cur = vec![0usize; m + 1];
    for i in 1..=a.len() {
        cur[0] = i;
        let mut row_min = cur[0];
        for j in 1..=m {
            let cost = if a[i - 1] == b[j - 1] { 0 } else { 1 };
            let mut v = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                v = v.min(prev2[j - 2] + 1);
            }
            cur[j] = v;
            row_min = row_min.min(v);
        }
        if row_min > max_d {
            return false;
        }
        prev2.copy_from_slice(&prev);
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[m] <= max_d
}

fn approx_contains(hay: &str, needle: &str, max_d: usize) -> bool {
    if !hay.is_ascii() || !needle.is_ascii() {
        return false;
    }
    let h = hay.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() {
        return false;
    }
    let min_w = n.len().saturating_sub(max_d).max(1);
    let max_w = (n.len() + max_d).min(h.len());
    if min_w > max_w {
        return false;
    }
    for w in min_w..=max_w {
        for start in 0..=(h.len() - w) {
            if edit_distance_leq(&h[start..start + w], n, max_d) {
                return true;
            }
        }
    }
    false
}

fn score_entry(name: &str, dir_lower: &str, terms: &[String], compact: &str) -> Option<i32> {
    let mut score = 0i32;
    let mut all_in_name = true;
    for t in terms {
        if let Some(pos) = name.find(t.as_str()) {
            score += if pos == 0 { 60 } else { 40 };
        } else if t.chars().count() >= 2 && is_subsequence(t, name) {
            score += 12;
        } else if t.is_ascii() && t.len() >= 4 && approx_contains(name, t, if t.len() >= 8 { 2 } else { 1 }) {
            score += 8;
        } else {
            all_in_name = false;
            break;
        }
    }
    if !all_in_name {
        // 文件名不匹配时，允许全部查询词都在所在目录路径里出现（低优先级）
        if terms.is_empty() || !terms.iter().all(|t| dir_lower.contains(t.as_str())) {
            return None;
        }
        score = 5;
    }
    if name == compact {
        score += 200;
    } else if name.starts_with(compact) {
        score += 80;
    } else if let Some(dot) = name.rfind('.') {
        if &name[..dot] == compact {
            score += 120;
        }
    }
    if name.contains(compact) {
        score += 15;
    }
    Some(score)
}

fn search_index(entries: &[Entry], query: &str, limit: usize) -> Vec<FileHit> {
    let compact: String = query.trim().to_lowercase();
    if compact.is_empty() {
        return Vec::new();
    }
    let terms: Vec<String> = compact.split_whitespace().filter(|s| !s.is_empty()).map(|s| s.to_string()).collect();
    let compact_nospace: String = terms.concat();
    let mut scored: Vec<(i32, usize)> = Vec::new();
    for (i, e) in entries.iter().enumerate() {
        if let Some(score) = score_entry(&e.name_lower, &e.dir_lower, &terms, &compact_nospace) {
            scored.push((score, i));
        }
    }
    scored.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| entries[a.1].name_lower.len().cmp(&entries[b.1].name_lower.len()))
            .then_with(|| entries[b.1].modified.cmp(&entries[a.1].modified))
    });
    scored
        .into_iter()
        .take(limit.clamp(1, 50))
        .map(|(_, i)| {
            let e = &entries[i];
            let dir = e.path.rfind('\\').or_else(|| e.path.rfind('/')).map(|p| e.path[..p].to_string()).unwrap_or_default();
            FileHit {
                path: e.path.clone(),
                name: e.name.clone(),
                dir,
                size: e.size,
                modified: e.modified,
                kind: e.kind.clone(),
            }
        })
        .collect()
}

/// 搜索本地文件索引（纯文件名/路径匹配）。返回给前端展示用；不包含文件内容。
#[tauri::command]
pub fn search_files(state: tauri::State<'_, FileSearchState>, query: String, limit: Option<u32>) -> FileSearchResponse {
    let limited: String = query.trim().chars().take(MAX_QUERY_CHARS).collect();
    let idx = state.shared.lock().unwrap();
    let hits = if limited.is_empty() { Vec::new() } else { search_index(&idx.entries, &limited, limit.unwrap_or(20) as usize) };
    FileSearchResponse {
        ready: idx.ready,
        indexing: idx.building,
        total: idx.entries.len(),
        truncated: idx.truncated,
        hits,
    }
}

/// 在系统文件管理器中定位并选中文件（Windows 资源管理器 /select）。
#[cfg(windows)]
#[tauri::command]
pub fn reveal_path(path: String) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("路径不存在：{path}"));
    }
    crate::hidden_command("explorer.exe")
        .arg("/select,")
        .raw_arg(format!("\"{}\"", path.replace('"', "")))
        .spawn()
        .map_err(|e| format!("无法打开资源管理器：{e}"))?;
    Ok(format!("已在资源管理器中定位：{path}"))
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub fn reveal_path(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("路径不存在：{path}"));
    }
    std::process::Command::new("open").arg("-R").arg(p).spawn().map_err(|e| e.to_string())?;
    Ok(format!("已在访达中定位：{path}"))
}

#[cfg(all(unix, not(target_os = "macos")))]
#[tauri::command]
pub fn reveal_path(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    let dir = p.parent().filter(|d| d.exists()).ok_or_else(|| format!("路径不存在：{path}"))?;
    std::process::Command::new("xdg-open").arg(dir).spawn().map_err(|e| e.to_string())?;
    Ok(format!("已打开所在目录：{}", dir.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk(name: &str, dir: &str) -> Entry {
        Entry {
            path: format!("{dir}\\{name}"),
            name: name.to_string(),
            name_lower: name.to_lowercase(),
            dir_lower: dir.to_lowercase(),
            size: 10,
            modified: 1,
            kind: "文件".into(),
        }
    }

    #[test]
    fn search_ranks_exact_and_prefix_first() {
        let entries = vec![
            mk("report.docx", r"C:\work"),
            mk("report-final.pdf", r"C:\work"),
            mk("my_report_2025.txt", r"C:\work"),
            mk("notes.md", r"C:\report-backup"),
            mk("unrelated.txt", r"C:\tmp"),
        ];
        let hits = search_index(&entries, "report", 10);
        let names: Vec<&str> = hits.iter().map(|h| h.name.as_str()).collect();
        assert_eq!(names[0], "report.docx", "完全同名/前缀应排最前");
        assert!(names.contains(&"report-final.pdf"));
        assert!(names.contains(&"my_report_2025.txt"));
        assert!(!names.contains(&"unrelated.txt"));
    }

    #[test]
    fn search_handles_multi_terms_and_fuzzy() {
        let entries = vec![
            mk("高等数学作业第三章.pdf", r"C:\学习"),
            mk("高数笔记.txt", r"C:\学习"),
            mk("gaoshu-final.pdf", r"C:\study"),
            mk("readme.md", r"C:\proj"),
        ];
        // 多词：全部要在文件名里命中
        let hits = search_index(&entries, "作业 pdf", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "高等数学作业第三章.pdf");
        // 中文子序列（高…数）
        let hits = search_index(&entries, "高数", 10);
        assert_eq!(hits[0].name, "高数笔记.txt");
        // 拼写容错（1 个字符错）
        let hits = search_index(&entries, "raedme", 10);
        assert!(hits.iter().any(|h| h.name == "readme.md"), "拼写错误一个字符应能找回");
    }

    #[test]
    fn scan_skips_noise_dirs_and_temp_files() {
        let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("build-tmp")
            .join(format!("filesearch_test_{}", std::process::id()));
        let sub = root.join("资料").join("作业");
        std::fs::create_dir_all(sub.join("node_modules")).unwrap();
        std::fs::create_dir_all(root.join(".hidden")).unwrap();
        std::fs::write(sub.join("高等数学第三章.pdf"), b"x").unwrap();
        std::fs::write(sub.join("scratch.tmp"), b"x").unwrap();
        std::fs::write(sub.join("node_modules").join("index.js"), b"x").unwrap();
        std::fs::write(root.join(".hidden").join("secret.txt"), b"x").unwrap();
        std::fs::write(root.join(".dotfile"), b"x").unwrap();
        let (entries, truncated) = scan_roots(&[root.clone()]);
        assert!(!truncated);
        let names: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();
        assert!(names.contains(&"高等数学第三章.pdf"), "正常文件应被索引: {names:?}");
        assert!(!names.contains(&"scratch.tmp"), "噪声扩展名应跳过");
        assert!(!names.contains(&"index.js"), "node_modules 应跳过");
        assert!(!names.contains(&"secret.txt"), "点开头目录（隐私目录）应跳过");
        assert!(!names.contains(&".dotfile"), "隐藏文件应跳过");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn search_returns_empty_for_blank_or_no_match() {
        let entries = vec![mk("a.txt", r"C:\x")];
        assert!(search_index(&entries, "", 10).is_empty());
        assert!(search_index(&entries, "   ", 10).is_empty());
        assert!(search_index(&entries, "zzzzzz", 10).is_empty());
    }
}
