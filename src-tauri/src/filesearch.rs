//! 本地文件索引与搜索：内置的轻量「Everything」式服务（只索引文件名/路径元数据，不读内容）。
//!
//! 设计要点：
//! - 随应用启动在后台线程建立索引：所有固定磁盘（含系统盘）的全部目录都纳入索引
//!   （AppData、Windows、Program Files、ProgramData、node_modules、target、$Recycle.Bin 等不作排除）；
//!   每 5 分钟完整重扫一次；首次/重扫时边扫边发布，搜索可以立即查到已扫到的部分；
//! - 跳过：符号链接/联接点（reparse point，防目录环）、无权限读取的目录；
//! - 索引只存在内存里（不写磁盘，不联网），不读取文件内容；
//! - 搜索只在用户明确让桌宠「找文件」时由工具触发，结果仅在本机弹窗展示给用户；
//!   返回给模型的内容只有数量/状态，不包含具体路径，避免把文件名泄露给远端 API。

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};

const MAX_ENTRIES: usize = 1_000_000;
const RESCAN_EVERY: Duration = Duration::from_secs(300);
const FLUSH_EVERY: usize = 4096;
const MAX_QUERY_CHARS: usize = 120;

#[derive(Clone, Serialize, Deserialize)]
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

/// 紧凑条目：只保存原始路径 + 小写整路径（文件名小写是它的后缀切片）+ 元数据，
/// 不额外保存文件名/目录/类型字符串，百万级索引也能控制内存。
struct Entry {
    path: String,
    path_lower: String,
    /// 文件名（小写）在 path_lower 中的起始字节偏移
    name_off: u32,
    size: u64,
    modified: u64,
}

impl Entry {
    fn new(path: String, size: u64, modified: u64) -> Self {
        let lower_path = path.to_lowercase();
        let lower_name = path
            .rsplit(|c| c == '\\' || c == '/')
            .next()
            .unwrap_or(&path)
            .to_lowercase();
        let mut off = lower_path.len().saturating_sub(lower_name.len());
        while off > 0 && !lower_path.is_char_boundary(off) {
            off -= 1;
        }
        Entry {
            path,
            path_lower: lower_path,
            name_off: off as u32,
            size,
            modified,
        }
    }

    #[inline]
    fn name_lower(&self) -> &str {
        &self.path_lower[self.name_off as usize..]
    }

    #[inline]
    fn dir_lower(&self) -> &str {
        let off = self.name_off as usize;
        if off == 0 {
            ""
        } else {
            &self.path_lower[..off - 1]
        }
    }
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

fn metadata_ms(meta: &std::fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(windows)]
fn fixed_drives() -> Vec<PathBuf> {
    // 直接声明 Win32 API，避免依赖 windows crate 的具体模块路径；返回 3 = DRIVE_FIXED
    #[link(name = "kernel32")]
    extern "system" {
        fn GetDriveTypeW(root: *const u16) -> u32;
    }
    let mut out = Vec::new();
    for letter in b'A'..=b'Z' {
        let root = format!("{}:\\", letter as char);
        let wide: Vec<u16> = root.encode_utf16().chain(std::iter::once(0)).collect();
        let kind = unsafe { GetDriveTypeW(wide.as_ptr()) };
        if kind == 3 && Path::new(&root).is_dir() {
            out.push(PathBuf::from(root));
        }
    }
    out
}

#[cfg(not(windows))]
fn fixed_drives() -> Vec<PathBuf> {
    Vec::new()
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
    #[cfg(windows)]
    {
        // 优先级：系统盘的 Users（含当前用户目录与 AppData）> 其它普通目录 > Windows / Program Files / ProgramData 等
        let drives = fixed_drives();
        let mut out: Vec<PathBuf> = Vec::new();
        for (di, drive) in drives.iter().enumerate() {
            if di == 0 {
                let mut userish: Vec<PathBuf> = Vec::new();
                let mut normal: Vec<PathBuf> = Vec::new();
                let mut system: Vec<PathBuf> = Vec::new();
                if let Ok(rd) = std::fs::read_dir(drive) {
                    for item in rd.flatten() {
                        let Ok(ft) = item.file_type() else { continue };
                        if !ft.is_dir() {
                            continue;
                        }
                        let name = item.file_name().to_string_lossy().to_lowercase();
                        let p = item.path();
                        if name == "users" {
                            userish.push(p);
                        } else if matches!(
                            name.as_str(),
                            "windows" | "program files" | "program files (x86)" | "programdata"
                                | "$recycle.bin" | "system volume information" | "recovery"
                                | "perflogs" | "msocache" | "$windows.~bt" | "$windows.~ws"
                                | "documents and settings"
                        ) {
                            system.push(p);
                        } else {
                            normal.push(p);
                        }
                    }
                }
                out.extend(userish);
                out.extend(normal);
                out.extend(system);
            } else {
                out.push(drive.clone());
            }
        }
        return out;
    }
    #[cfg(not(windows))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let p = PathBuf::from(home);
            if p.is_dir() {
                return vec![p];
            }
        }
        Vec::new()
    }
}

/// 跳过符号链接/联接点/重解析点（防止目录环与重复遍历），其余目录一律纳入。
#[cfg(windows)]
fn is_reparse_or_link(ft: &std::fs::FileType, meta: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    if ft.is_symlink() {
        return true;
    }
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(not(windows))]
fn is_reparse_or_link(ft: &std::fs::FileType, _meta: &std::fs::Metadata) -> bool {
    ft.is_symlink()
}

fn publish(shared: &Arc<Mutex<Index>>, batch: &mut Vec<Entry>, first_flush: &mut bool, total: &mut usize) {
    if batch.is_empty() {
        return;
    }
    if let Ok(mut idx) = shared.lock() {
        if *first_flush {
            idx.entries.clear();
            *first_flush = false;
        }
        *total += batch.len();
        idx.entries.append(batch);
    }
}

/// 扫描全部根目录并分批发布到共享索引；返回是否被 MAX_ENTRIES 截断。
fn scan_and_publish(roots: &[PathBuf], shared: &Arc<Mutex<Index>>) -> bool {
    let mut batch: Vec<Entry> = Vec::with_capacity(FLUSH_EVERY);
    let mut first_flush = true;
    let mut total = 0usize;
    let mut truncated = false;
    'roots: for root in roots {
        let mut stack: Vec<PathBuf> = vec![root.clone()];
        while let Some(dir) = stack.pop() {
            // 无权限/不存在的目录直接跳过
            let Ok(rd) = std::fs::read_dir(&dir) else { continue };
            for item in rd.flatten() {
                let name_os = item.file_name();
                let name = name_os.to_string_lossy();
                let Ok(ft) = item.file_type() else { continue };
                let Ok(meta) = item.metadata() else { continue };
                if is_reparse_or_link(&ft, &meta) {
                    continue;
                }
                let path = item.path();
                if ft.is_dir() {
                    let _ = name;
                    stack.push(path);
                } else if ft.is_file() {
                    let path_str = path.to_string_lossy().to_string();
                    batch.push(Entry::new(path_str, meta.len(), metadata_ms(&meta)));
                    if batch.len() >= FLUSH_EVERY {
                        publish(shared, &mut batch, &mut first_flush, &mut total);
                        if total >= MAX_ENTRIES {
                            truncated = true;
                            break 'roots;
                        }
                    }
                }
            }
        }
    }
    publish(shared, &mut batch, &mut first_flush, &mut total);
    if total >= MAX_ENTRIES {
        truncated = true;
    }
    truncated
}

/// 启动后台索引线程（只调用一次）。
pub fn start_indexer(state: FileSearchState) {
    let shared = state.shared;
    std::thread::Builder::new()
        .name("petra-file-index".into())
        .spawn(move || {
            let roots = collect_roots();
            if let Ok(mut idx) = shared.lock() {
                idx.roots = roots.iter().map(|p| p.to_string_lossy().to_string()).collect();
                idx.building = true;
            }
            loop {
                let truncated = scan_and_publish(&roots, &shared);
                {
                    let Ok(mut idx) = shared.lock() else { return };
                    idx.truncated = truncated;
                    idx.building = false;
                    idx.ready = true;
                    crate::log_line(&format!(
                        "[filesearch] 索引完成：{} 条（{}，根目录 {} 个）",
                        idx.entries.len(),
                        if truncated { "已达上限" } else { "完整" },
                        idx.roots.len()
                    ));
                }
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

/// 廉价预筛：拼写容错前先确认查询词的首、尾字节都在文件名里出现（排除大量明显无关的名字）
fn edge_bytes_present(hay: &str, needle: &str) -> bool {
    let h = hay.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() {
        return false;
    }
    h.contains(&n[0]) && h.contains(&n[n.len() - 1])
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

/// 第一层（快速通道）：只做子串包含判断。多词必须全部在文件名里命中，否则要求全部在目录路径里命中。
fn score_contains(name: &str, dir_lower: &str, terms: &[String], compact: &str) -> Option<i32> {
    let mut score = 0i32;
    let mut all_in_name = true;
    for t in terms {
        if let Some(pos) = name.find(t.as_str()) {
            score += if pos == 0 { 60 } else { 40 };
        } else {
            all_in_name = false;
            break;
        }
    }
    if !all_in_name {
        if terms.is_empty() || !terms.iter().all(|t| dir_lower.contains(t.as_str())) {
            return None;
        }
        score = 5;
    }
    Some(score + name_bonus(name, compact))
}

/// 第二层（有歧义/稀疏时才跑）：子序列 + ASCII 拼写容错。
fn score_fuzzy(name: &str, dir_lower: &str, terms: &[String], compact: &str) -> Option<i32> {
    let mut score = 0i32;
    for t in terms {
        if let Some(pos) = name.find(t.as_str()) {
            score += if pos == 0 { 60 } else { 40 };
        } else if t.chars().count() >= 2 && is_subsequence(t, name) {
            score += 12;
        } else if t.is_ascii()
            && t.len() >= 4
            && edge_bytes_present(name, t)
            && approx_contains(name, t, if t.len() >= 8 { 2 } else { 1 })
        {
            score += 8;
        } else {
            return None;
        }
    }
    let _ = dir_lower; // 模糊层只匹配文件名，避免噪声
    Some(score + name_bonus(name, compact))
}

fn name_bonus(name: &str, compact: &str) -> i32 {
    let mut bonus = 0;
    if name == compact {
        bonus += 200;
    } else if name.starts_with(compact) {
        bonus += 80;
    } else if let Some(dot) = name.rfind('.') {
        if &name[..dot] == compact {
            bonus += 120;
        }
    }
    if name.contains(compact) {
        bonus += 15;
    }
    bonus
}

fn split_name_dir(path: &str) -> (&str, &str) {
    match path.rfind(|c| c == '\\' || c == '/') {
        Some(i) => (&path[i + 1..], &path[..i]),
        None => (path, ""),
    }
}

fn finish_hits(mut scored: Vec<(i32, usize)>, entries: &[Entry], limit: usize) -> Vec<FileHit> {
    scored.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| entries[a.1].name_lower().len().cmp(&entries[b.1].name_lower().len()))
            .then_with(|| entries[b.1].modified.cmp(&entries[a.1].modified))
    });
    scored
        .into_iter()
        .take(limit.clamp(1, 50))
        .map(|(_, i)| {
            let e = &entries[i];
            let (name, dir) = split_name_dir(&e.path);
            let kind = name
                .rsplit_once('.')
                .map(|(_, ext)| ext.to_uppercase())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "文件".to_string());
            FileHit {
                path: e.path.clone(),
                name: name.to_string(),
                dir: dir.to_string(),
                size: e.size,
                modified: e.modified,
                kind,
            }
        })
        .collect()
}

fn search_index(entries: &[Entry], query: &str, limit: usize) -> Vec<FileHit> {
    let compact: String = query.trim().to_lowercase();
    if compact.is_empty() {
        return Vec::new();
    }
    let limit = limit.clamp(1, 50);
    let terms: Vec<String> = compact.split_whitespace().filter(|s| !s.is_empty()).map(|s| s.to_string()).collect();
    let compact_nospace: String = terms.concat();

    // 第一层：快速子串匹配（绝大多数查询在这里就能拿到足够结果，不再做昂贵的模糊扫描）
    let mut scored: Vec<(i32, usize)> = Vec::new();
    for (i, e) in entries.iter().enumerate() {
        if let Some(sc) = score_contains(e.name_lower(), e.dir_lower(), &terms, &compact_nospace) {
            // 常见短词（如 "a"）可能命中几十万条：只保留分数较高的或前 5 万条，避免排序爆内存
            if sc >= 40 || scored.len() < 50_000 {
                scored.push((sc, i));
            }
        }
    }
    if scored.len() >= limit {
        return finish_hits(scored, entries, limit);
    }

    // 第二层：拼写容错 / 子序列（仅当严格匹配不足 limit 条时）
    let mut seen: std::collections::HashSet<usize> = scored.iter().map(|(_, i)| *i).collect();
    for (i, e) in entries.iter().enumerate() {
        if seen.contains(&i) {
            continue;
        }
        if let Some(sc) = score_fuzzy(e.name_lower(), e.dir_lower(), &terms, &compact_nospace) {
            scored.push((sc, i));
            seen.insert(i);
            // 已经凑够候选就不必继续全量扫描；索引靠前的条目（用户目录优先）先被看到
            if scored.len() >= limit {
                break;
            }
        }
    }
    finish_hits(scored, entries, limit)
}

/// 搜索本地文件索引（纯文件名/路径匹配）。返回给前端展示用；不包含文件内容。
///
/// 必须放在阻塞线程池里执行：百万级索引的模糊扫描可能耗时较长，直接在同步命令里
/// 运行会占住 Tauri 主线程，桌宠在这段时间内无法重绘/响应点击。
#[tauri::command]
pub async fn search_files(
    state: tauri::State<'_, FileSearchState>,
    query: String,
    limit: Option<u32>,
) -> Result<FileSearchResponse, String> {
    let limited: String = query.trim().chars().take(MAX_QUERY_CHARS).collect();
    let shared = state.shared.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // 索引线程 panic 导致锁中毒时也继续工作，避免一次异常后文件搜索永久不可用。
        let idx = shared.lock().unwrap_or_else(|e| e.into_inner());
        let hits = if limited.is_empty() {
            Vec::new()
        } else {
            search_index(&idx.entries, &limited, limit.unwrap_or(20) as usize)
        };
        FileSearchResponse {
            ready: idx.ready,
            indexing: idx.building,
            total: idx.entries.len(),
            truncated: idx.truncated,
            hits,
        }
    })
    .await
    .map_err(|e| format!("文件搜索任务异常：{e}"))
}

/// 文件候选弹窗的数据（主窗口 → Rust 保存 → 独立弹窗读取/监听）
#[derive(Clone, Serialize, Deserialize)]
pub struct FileResultsPayload {
    pub query: String,
    pub hits: Vec<FileHit>,
}

/// 最近一次搜索结果（供独立弹窗加载时拉取，避免事件先于监听注册丢失）
#[derive(Default)]
pub struct FileResultsStore(pub Mutex<Option<FileResultsPayload>>);

const POPUP_W: f64 = 520.0;

/// 串行化候选弹窗的创建：连续两次 find_files 同时进来时，只允许一个线程 build 同名窗口。
static POPUP_BUILD_LOCK: Mutex<()> = Mutex::new(());

fn popup_height(rows: usize) -> f64 {
    // 头部 + 每行 56px + 上下留白；限制在 160~620 之间
    (80.0 + rows.min(10) as f64 * 56.0).clamp(160.0, 620.0)
}

/// 把弹窗窗口放到主显示器正中（物理像素），与桌宠主窗口的位置完全无关。
fn place_popup_centered(app: &tauri::AppHandle, win: &tauri::WebviewWindow, height: f64) {
    use tauri::{LogicalSize, PhysicalPosition};
    let _ = win.set_size(LogicalSize::new(POPUP_W, height));
    let monitor = app
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| app.available_monitors().ok().and_then(|m| m.into_iter().next()));
    let Some(mon) = monitor else { return };
    let sf = win.scale_factor().unwrap_or(1.0);
    let w = (POPUP_W * sf).round() as i32;
    let h = (height * sf).round() as i32;
    let x = mon.position().x + ((mon.size().width as i32 - w) / 2).max(0);
    let y = mon.position().y + ((mon.size().height as i32 - h) / 2).max(0);
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

/// 在工作线程里查找/创建候选弹窗、居中、填入新数据并显示。
///
/// 注意：**不能**在同步 Tauri 命令或事件处理器里调用 `WebviewWindowBuilder::build()`。
/// Windows 上同步命令运行在主线程，而 WebView2 创建需要主线程继续泵事件循环，
/// 会形成自锁：窗口建不出来，整只桌宠也永远不再响应。Tauri 的
/// `WebviewWindowBuilder::new` 文档明确要求用 async 命令 / 独立线程创建窗口。
fn present_results_window(
    app: &tauri::AppHandle,
    payload: FileResultsPayload,
    height: f64,
) -> Result<(), String> {
    use tauri::{Emitter, Manager};
    // 上一次异常导致的锁中毒不应让弹窗功能永久失效。
    let _build_guard = POPUP_BUILD_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let win = match app.get_webview_window("file-results") {
        Some(w) => w,
        None => {
            crate::log_line(&format!(
                "[filesearch] 创建文件候选弹窗（{} 条结果）",
                payload.hits.len()
            ));
            tauri::WebviewWindowBuilder::new(
                app,
                "file-results",
                tauri::WebviewUrl::App("file-results.html".into()),
            )
            .title("Petra · 文件搜索")
            .inner_size(POPUP_W, height)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .shadow(false)
            .build()
            .map_err(|e| {
                crate::log_line(&format!("[filesearch] 创建文件候选弹窗失败：{e}"));
                format!("无法创建文件搜索窗口：{e}")
            })?
        }
    };
    place_popup_centered(app, &win, height);
    let _ = win.emit("file-results:data", payload);
    let _ = win.show();
    let _ = win.set_focus();
    Ok(())
}

/// 更新候选数据并在屏幕中央显示独立弹窗（不移动桌宠主窗口）；窗口已存在则复用。
///
/// 异步命令 + `spawn_blocking`：窗口创建放到独立工作线程，主线程继续处理事件循环，
/// 从根上避开 Windows WebView2 的同步创建死锁；搜索再慢也不会冻结桌宠。
#[tauri::command]
pub async fn show_file_results(
    app: tauri::AppHandle,
    store: tauri::State<'_, FileResultsStore>,
    query: String,
    hits: Vec<FileHit>,
) -> Result<(), String> {
    let payload = FileResultsPayload { query, hits };
    let height = popup_height(payload.hits.len());
    {
        // 用短临界区保存数据，绝不跨 await 持锁。
        let mut slot = store.0.lock().unwrap_or_else(|e| e.into_inner());
        *slot = Some(payload.clone());
    }
    tauri::async_runtime::spawn_blocking(move || present_results_window(&app, payload, height))
        .await
        .map_err(|e| format!("文件候选窗口任务异常：{e}"))?
}

/// 弹窗页面加载时拉取最近一次数据（没有数据返回 None）
#[tauri::command]
pub fn get_file_results(store: tauri::State<'_, FileResultsStore>) -> Option<FileResultsPayload> {
    store.0.lock().ok().and_then(|slot| slot.clone())
}

/// 关闭（隐藏）文件候选弹窗；不影响桌宠主窗口
#[tauri::command]
pub fn hide_file_results_window(app: tauri::AppHandle) {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window("file-results") {
        let _ = w.hide();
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

    fn mk(path: &str) -> Entry {
        Entry::new(path.to_string(), 10, 1)
    }

    #[test]
    fn entry_slices_name_and_dir() {
        let e = mk(r"C:\Work\Project\Report.PDF");
        assert_eq!(e.name_lower(), "report.pdf");
        assert_eq!(e.dir_lower(), r"c:\work\project");
        let f = mk("C:\\Report\\notes.txt");
        assert_eq!(f.dir_lower(), r"c:\report");
    }

    #[test]
    fn search_ranks_exact_and_prefix_first() {
        let entries = vec![
            mk(r"C:\work\report.docx"),
            mk(r"C:\work\report-final.pdf"),
            mk(r"C:\work\my_report_2025.txt"),
            mk(r"C:\report-backup\notes.md"),
            mk(r"C:\tmp\unrelated.txt"),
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
            mk(r"C:\学习\高等数学作业第三章.pdf"),
            mk(r"C:\学习\高数笔记.txt"),
            mk(r"C:\study\gaoshu-final.pdf"),
            mk(r"C:\proj\readme.md"),
        ];
        let hits = search_index(&entries, "作业 pdf", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "高等数学作业第三章.pdf");
        let hits = search_index(&entries, "高数", 10);
        assert_eq!(hits[0].name, "高数笔记.txt");
        let hits = search_index(&entries, "raedme", 10);
        assert!(hits.iter().any(|h| h.name == "readme.md"), "拼写错误一个字符应能找回");
    }

    #[test]
    fn search_returns_empty_for_blank_or_no_match() {
        let entries = vec![mk(r"C:\x\a.txt")];
        assert!(search_index(&entries, "", 10).is_empty());
        assert!(search_index(&entries, "   ", 10).is_empty());
        assert!(search_index(&entries, "zzzzzz", 10).is_empty());
    }

    #[test]
    fn scan_includes_hidden_dirs_node_modules_and_cache_files() {
        let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("build-tmp")
            .join(format!("filesearch_test_{}", std::process::id()));
        let sub = root.join("资料").join("作业");
        std::fs::create_dir_all(sub.join("node_modules")).unwrap();
        std::fs::create_dir_all(root.join(".hidden")).unwrap();
        std::fs::create_dir_all(root.join("AppData").join("Local")).unwrap();
        std::fs::write(sub.join("高等数学第三章.pdf"), b"x").unwrap();
        std::fs::write(sub.join("scratch.tmp"), b"x").unwrap();
        std::fs::write(sub.join("node_modules").join("index.js"), b"x").unwrap();
        std::fs::write(root.join(".hidden").join("secret.txt"), b"x").unwrap();
        std::fs::write(root.join("AppData").join("Local").join("cache.dat"), b"x").unwrap();

        let shared = Arc::new(Mutex::new(Index::default()));
        let truncated = scan_and_publish(&[root.clone()], &shared);
        assert!(!truncated);
        let idx = shared.lock().unwrap();
        let names: Vec<&str> = idx.entries.iter().map(|e| e.name_lower()).collect();
        for want in [
            "高等数学第三章.pdf",
            "scratch.tmp",
            "index.js",
            "secret.txt",
            "cache.dat",
        ] {
            assert!(names.contains(&want), "应索引 {want}: {names:?}");
        }
        drop(idx);
        std::fs::remove_dir_all(&root).ok();
    }
    /// 手动基准：cargo test --lib bench_full_scan -- --ignored --nocapture
    #[test]
    #[ignore]
    fn bench_full_scan() {
        let roots = collect_roots();
        let shared = Arc::new(Mutex::new(Index::default()));
        let t = std::time::Instant::now();
        let truncated = scan_and_publish(&roots, &shared);
        let idx = shared.lock().unwrap();
        println!("roots={:?} entries={} truncated={} elapsed={:?}", roots, idx.entries.len(), truncated, t.elapsed());
        let t2 = std::time::Instant::now();
        let hits = search_index(&idx.entries, "report", 12);
        println!("search 'report' -> {} hits in {:?}; first={:?}", hits.len(), t2.elapsed(), hits.first().map(|h| h.path.clone()));
    }

}
