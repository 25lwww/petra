/**
 * 文件搜索候选弹窗（独立 Tauri 窗口 "file-results"，由 Rust 放在主显示器正中）。
 * 样式沿用右键菜单的淡白玻璃：只负责展示列表、打开/定位、关闭。
 */
import "./style.css";
import "./features/filesearch/fileResults.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { FileHit } from "./features/filesearch/types";

interface Payload {
  query: string;
  hits: FileHit[];
}

const titleEl = document.getElementById("fr-title") as HTMLElement | null;
const listEl = document.getElementById("fr-list") as HTMLElement | null;
const errorEl = document.getElementById("fr-error") as HTMLElement | null;
const closeBtn = document.getElementById("fr-close") as HTMLButtonElement | null;

function fmtSize(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function fmtTime(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function showError(text: string): void {
  if (errorEl) errorEl.textContent = text;
}

async function hide(): Promise<void> {
  try {
    await invoke("hide_file_results_window");
  } catch {
    /* 忽略 */
  }
}

async function doOpen(path: string): Promise<void> {
  try {
    await invoke("open_path", { path });
    await hide();
  } catch (e) {
    showError(`打开失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

async function doReveal(path: string): Promise<void> {
  try {
    await invoke("reveal_path", { path });
    await hide();
  } catch (e) {
    showError(`定位失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

function render(payload: Payload): void {
  if (!listEl) return;
  if (titleEl) titleEl.textContent = `📄 找到 ${payload.hits.length} 个文件 ·「${payload.query}」`;
  if (errorEl) errorEl.textContent = "";
  listEl.replaceChildren();
  for (const hit of payload.hits) {
    const row = document.createElement("div");
    row.className = "fr-row";

    const main = document.createElement("div");
    main.className = "fr-main";
    const name = document.createElement("div");
    name.className = "fr-name";
    name.textContent = hit.name;
    name.title = hit.path;
    const meta = document.createElement("div");
    meta.className = "fr-meta";
    meta.textContent = `${hit.dir} · ${fmtSize(hit.size)} · ${fmtTime(hit.modified)}`;
    meta.title = hit.path;
    main.append(name, meta);

    const actions = document.createElement("div");
    actions.className = "fr-actions";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "fr-btn primary";
    open.textContent = "打开";
    open.title = "用系统默认程序打开";
    open.addEventListener("click", () => void doOpen(hit.path));
    const reveal = document.createElement("button");
    reveal.type = "button";
    reveal.className = "fr-btn";
    reveal.textContent = "定位";
    reveal.title = "在资源管理器中显示该文件";
    reveal.addEventListener("click", () => void doReveal(hit.path));
    actions.append(open, reveal);

    row.append(main, actions);
    listEl.appendChild(row);
  }
  listEl.scrollTop = 0;
}

closeBtn?.addEventListener("click", () => void hide());
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") void hide();
});
document.addEventListener("contextmenu", (e) => e.preventDefault());

async function init(): Promise<void> {
  await listen<Payload>("file-results:data", (e) => render(e.payload));
  try {
    const initial = await invoke<Payload | null>("get_file_results");
    if (initial) render(initial);
    else await hide();
  } catch (e) {
    showError(`无法读取搜索结果：${e instanceof Error ? e.message : String(e)}`);
  }
}

void init();
