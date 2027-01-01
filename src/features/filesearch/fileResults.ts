/**
 * 本地文件搜索候选面板：与右键菜单一致的淡白玻璃风格。
 * 每行右侧两个按钮：打开（系统默认程序）/ 定位（资源管理器选中该文件）。
 */
import { invoke } from "@tauri-apps/api/core";
import { toast } from "../../ui/Toast";
import { centerGameWindow } from "../../games/window";
import "./fileResults.css";

export interface FileHit {
  path: string;
  name: string;
  dir: string;
  size: number;
  /** 修改时间（Unix 毫秒） */
  modified: number;
  /** 扩展名（大写）或「文件」 */
  kind: string;
}

let root: HTMLElement | null = null;
let listEl: HTMLElement | null = null;
let titleEl: HTMLElement | null = null;
let outsideHandler: ((e: PointerEvent) => void) | null = null;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;

// 候选面板画在桌宠窗口里：弹窗时把主窗口临时移到当前显示器正中（这样面板就是屏幕居中、不会被挤到屏幕边缘看不全），
// 关闭面板后把窗口挪回桌宠原来的位置。
let restoreWindowPos: (() => void) | null = null;
let centerToken = 0;
let resultsVisible = false;

function centerWindowForResults(): void {
  if (restoreWindowPos) return;
  const token = ++centerToken;
  void centerGameWindow().then((restore) => {
    if (resultsVisible && token === centerToken) restoreWindowPos = restore;
    else restore();
  });
}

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

function removeGlobalListeners(): void {
  if (outsideHandler) {
    window.removeEventListener("pointerdown", outsideHandler, true);
    outsideHandler = null;
  }
  if (keyHandler) {
    window.removeEventListener("keydown", keyHandler, true);
    keyHandler = null;
  }
}

export function hideFileResults(): void {
  resultsVisible = false;
  centerToken++;
  removeGlobalListeners();
  root?.classList.add("hidden");
  if (restoreWindowPos) {
    const restore = restoreWindowPos;
    restoreWindowPos = null;
    restore();
  }
}

function ensureRoot(): HTMLElement {
  if (root) return root;
  const el = document.createElement("div");
  el.id = "file-results";
  el.className = "pet-menu file-results hidden";
  el.setAttribute("data-petra-interactive", "true");
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  el.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });

  const head = document.createElement("div");
  head.className = "fr-head";
  titleEl = document.createElement("div");
  titleEl.className = "fr-title";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "fr-close";
  close.textContent = "×";
  close.title = "关闭";
  close.setAttribute("aria-label", "关闭文件候选列表");
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    hideFileResults();
  });
  head.append(titleEl, close);

  listEl = document.createElement("div");
  listEl.className = "fr-list";
  el.append(head, listEl);
  document.body.appendChild(el);
  root = el;
  return el;
}

function placeCentered(el: HTMLElement): void {
  el.style.left = "0px";
  el.style.top = "0px";
  el.classList.remove("hidden");
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const left = Math.max(8, Math.round((window.innerWidth - w) / 2));
  const top = Math.max(12, Math.round((window.innerHeight - h) / 2));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

async function doOpen(path: string): Promise<void> {
  try {
    await invoke("open_path", { path });
    hideFileResults();
  } catch (e) {
    toast(`打开失败：${e instanceof Error ? e.message : String(e)}`, "warn");
  }
}

async function doReveal(path: string): Promise<void> {
  try {
    await invoke("reveal_path", { path });
    hideFileResults();
  } catch (e) {
    toast(`定位失败：${e instanceof Error ? e.message : String(e)}`, "warn");
  }
}

/** 展示搜索结果（不超过 ~12 行，超出可滚动） */
export function showFileResults(query: string, hits: FileHit[]): void {
  const el = ensureRoot();
  if (titleEl) titleEl.textContent = `📄 找到 ${hits.length} 个文件 ·「${query}」`;
  if (listEl) {
    listEl.replaceChildren();
    for (const hit of hits) {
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
      open.addEventListener("click", (e) => {
        e.stopPropagation();
        void doOpen(hit.path);
      });
      const reveal = document.createElement("button");
      reveal.type = "button";
      reveal.className = "fr-btn";
      reveal.textContent = "定位";
      reveal.title = "在资源管理器中显示该文件";
      reveal.addEventListener("click", (e) => {
        e.stopPropagation();
        void doReveal(hit.path);
      });
      actions.append(open, reveal);

      row.append(main, actions);
      listEl.appendChild(row);
    }
  }
  resultsVisible = true;
  centerWindowForResults();
  placeCentered(el);
  removeGlobalListeners();
  outsideHandler = (e: PointerEvent) => {
    const t = e.target as Node | null;
    if (root && !root.classList.contains("hidden") && t && !root.contains(t)) hideFileResults();
  };
  keyHandler = (e: KeyboardEvent) => {
    if (e.key === "Escape") hideFileResults();
  };
  window.addEventListener("pointerdown", outsideHandler, true);
  window.addEventListener("keydown", keyHandler, true);
}
