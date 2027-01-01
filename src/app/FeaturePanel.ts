/**
 * 功能面板容器：从注册表读取标签页。
 *
 * 位置不再固定 right/top（窗口被拖到屏幕右下角时会整块出屏），
 * 而是按“窗口在屏幕上的可见区 + 模型位置”选边、翻转、钳制，内容超高时内部滚动。
 */

import { getCurrentWindow } from "@tauri-apps/api/window";
import { getVisibleRect } from "../ui/visible";
import { getPanels, type PanelDefinition } from "./featureRegistry";
import "./featurePanel.css";

interface ModelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

let root: HTMLElement | null = null;
let tabBar: HTMLElement;
let content: HTMLElement;
let activeId = "";
let panels: PanelDefinition[] = [];
let modelRectProvider: (() => ModelRect | null) | null = null;
let listenersAttached = false;
let positionRaf = 0;
export type PlacementMode = "avoid" | "near";
let placementMode: PlacementMode = "avoid";

const MARGIN = 10;

/** main.ts 注入：拿桌宠当前位置，用来决定面板放人物左侧还是右侧 */
export function setFeaturePanelModelRectProvider(fn: (() => ModelRect | null) | null): void {
  modelRectProvider = fn;
}

function ensureRoot(): HTMLElement {
  if (root) return root;

  root = document.createElement("div");
  root.id = "feature-panel";
  root.className = "feature-panel hidden";
  root.setAttribute("data-petra-interactive", "true");

  const head = document.createElement("div");
  head.className = "feature-panel-head";

  const title = document.createElement("div");
  title.className = "feature-panel-title";
  title.textContent = "🥇 人升系统";

  const close = document.createElement("button");
  close.className = "feature-panel-close";
  close.type = "button";
  close.textContent = "×";
  close.title = "关闭";
  close.setAttribute("aria-label", "关闭功能面板");
  close.addEventListener("click", () => closeFeaturePanel());

  head.append(title, close);

  tabBar = document.createElement("div");
  tabBar.className = "feature-panel-tabs";

  content = document.createElement("div");
  content.className = "feature-panel-content";

  root.append(head, tabBar, content);
  root.addEventListener("pointerdown", (e) => e.stopPropagation());
  root.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
  document.body.appendChild(root);

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => schedulePosition());
    ro.observe(content);
  }
  return root;
}

function schedulePosition(): void {
  if (positionRaf) return;
  positionRaf = requestAnimationFrame(() => {
    positionRaf = 0;
    positionPanel();
  });
}

function positionPanel(): void {
  if (!root || root.classList.contains("hidden")) return;
  const vr = getVisibleRect();
  const safe = {
    left: vr.left + MARGIN,
    top: vr.top + MARGIN,
    right: vr.right - MARGIN,
    bottom: vr.bottom - MARGIN,
  };
  const availableW = Math.max(160, Math.round(safe.right - safe.left));
  const preferredW = Math.min(400, availableW);
  // 不要为了避让把面板收成“竖长条”；侧边放不下就换上下，宁可压一点人物也要保持可读宽度
  const minW = Math.min(320, preferredW);
  const maxH = Math.max(160, Math.round(safe.bottom - safe.top));

  // 先按目标宽度量一次内容高度；高度不够时后面会让内容内部滚动
  root.style.width = `${preferredW}px`;
  root.style.height = "auto";
  root.style.maxHeight = `${maxH}px`;
  root.style.right = "auto";
  root.style.bottom = "auto";
  const contentH = Math.min(maxH, Math.max(160, root.scrollHeight || 320));

  const mr = modelRectProvider?.() ?? null;
  if (!mr) {
    const w = preferredW;
    const h = Math.min(contentH, maxH);
    root.style.width = `${w}px`;
    root.style.height = `${h}px`;
    root.style.left = `${Math.round(safe.right - w)}px`;
    root.style.top = `${Math.round(safe.top)}px`;
    return;
  }

  // 左键信息板「＋ 添加」进来的：保持原来“贴着人物”的摆法，不做大范围避让
  if (placementMode === "near") {
    const w = preferredW;
    const h = Math.min(contentH, maxH);
    const top = Math.min(Math.max(mr.top, safe.top), Math.max(safe.top, safe.bottom - h));
    const left = mr.left - 10 - w;
    const right = mr.right + 10;
    const preferRight = (mr.left + mr.right) / 2 <= (safe.left + safe.right) / 2;
    const order = preferRight ? [right, left] : [left, right];
    for (const l of order) {
      if (l >= safe.left && l + w <= safe.right) {
        root.style.width = `${w}px`;
        root.style.height = `${h}px`;
        root.style.left = `${Math.round(l)}px`;
        root.style.top = `${Math.round(top)}px`;
        return;
      }
    }
    root.style.width = `${w}px`;
    root.style.height = `${h}px`;
    root.style.left = `${Math.round(Math.min(Math.max(preferRight ? right : left, safe.left), safe.right - w))}px`;
    root.style.top = `${Math.round(top)}px`;
    return;
  }

  type Placement = { left: number; top: number; width: number; height: number; area: number };
  const placements: Placement[] = [];
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

  const add = (left: number, top: number, width: number, height: number) => {
    if (width < minW || height < 160) return;
    if (left < safe.left || left + width > safe.right) return;
    if (top < safe.top || top + height > safe.bottom) return;
    // 不允许压住桌宠，否则面板打开后点不到角色
    const overlapsModel =
      left < mr.right + 8 &&
      left + width > mr.left - 8 &&
      top < mr.bottom + 8 &&
      top + height > mr.top - 8;
    if (overlapsModel) return;
    placements.push({ left, top, width, height, area: width * height });
  };

  // 左右：只在能保持可读宽度时放；否则换上下
  const rightSpace = safe.right - (mr.right + 10);
  if (rightSpace >= minW) {
    const w = Math.min(preferredW, Math.round(rightSpace));
    const h = Math.min(contentH, maxH);
    add(mr.right + 10, clamp(mr.top, safe.top, safe.bottom - h), w, h);
  }
  const leftSpace = mr.left - 10 - safe.left;
  if (leftSpace >= minW) {
    const w = Math.min(preferredW, Math.round(leftSpace));
    const h = Math.min(contentH, maxH);
    add(mr.left - 10 - w, clamp(mr.top, safe.top, safe.bottom - h), w, h);
  }

  // 上下：宽度保持 preferredW，高度不够就收矮，让内容内部滚动
  const w = preferredW;
  const belowSpace = safe.bottom - (mr.bottom + 10);
  if (belowSpace >= 160) {
    const h = Math.min(contentH, Math.round(belowSpace));
    add(clamp(mr.left + (mr.width - w) / 2, safe.left, safe.right - w), mr.bottom + 10, w, h);
  }
  const aboveSpace = mr.top - 10 - safe.top;
  if (aboveSpace >= 160) {
    const h = Math.min(contentH, Math.round(aboveSpace));
    add(clamp(mr.left + (mr.width - w) / 2, safe.left, safe.right - w), mr.top - 10 - h, w, h);
  }

  placements.sort((a, b) => b.area - a.area);
  const best = placements[0];
  if (best) {
    root.style.width = `${Math.round(best.width)}px`;
    root.style.height = `${Math.round(best.height)}px`;
    root.style.left = `${Math.round(best.left)}px`;
    root.style.top = `${Math.round(best.top)}px`;
    return;
  }

  // 兜底：可见区实在太窄/桌宠太大，也保持目标宽度，宁可压一点人物
  const wFallback = preferredW;
  const hFallback = Math.min(contentH, maxH);
  root.style.width = `${wFallback}px`;
  root.style.height = `${hFallback}px`;
  root.style.left = `${Math.round(safe.left)}px`;
  root.style.top = `${Math.round(safe.top)}px`;
}

function attachWindowListeners(): void {
  if (listenersAttached) return;
  listenersAttached = true;
  window.addEventListener("resize", schedulePosition);
  try {
    void getCurrentWindow()
      .onMoved(() => schedulePosition())
      .catch(() => {
        /* 非 Tauri 环境忽略 */
      });
  } catch {
    /* 非 Tauri 环境忽略 */
  }
}

function renderTabs(): void {
  if (!tabBar) return;
  tabBar.innerHTML = "";
  if (panels.length === 0) return;
  for (const panel of panels) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `feature-tab${panel.id === activeId ? " active" : ""}`;
    btn.textContent = panel.label;
    btn.addEventListener("click", () => {
      activeId = panel.id;
      renderTabs();
      renderContent();
    });
    tabBar.appendChild(btn);
  }
}

function renderContent(): void {
  if (!content) return;
  content.innerHTML = "";
  const panel = panels.find((p) => p.id === activeId) ?? panels[0];
  if (!panel) {
    const empty = document.createElement("div");
    empty.className = "feature-empty";
    empty.textContent = "功能还没有注册。";
    content.appendChild(empty);
    schedulePosition();
    return;
  }
  activeId = panel.id;
  try {
    content.appendChild(panel.render());
  } catch (e) {
    const err = document.createElement("div");
    err.className = "feature-empty";
    err.textContent = `面板加载失败：${e instanceof Error ? e.message : String(e)}`;
    content.appendChild(err);
  }
  schedulePosition();
}

export function openFeaturePanel(id?: string, mode: PlacementMode = "avoid"): void {
  ensureRoot();
  attachWindowListeners();
  placementMode = mode;
  panels = getPanels();
  if (id && panels.some((p) => p.id === id)) activeId = id;
  if (!panels.some((p) => p.id === activeId)) activeId = panels[0]?.id ?? "";
  renderTabs();
  renderContent();
  root!.classList.remove("hidden");
  schedulePosition();
}

export function closeFeaturePanel(): void {
  root?.classList.add("hidden");
}

export function toggleFeaturePanel(id?: string, mode: PlacementMode = "avoid"): void {
  if (root && !root.classList.contains("hidden")) {
    closeFeaturePanel();
  } else {
    openFeaturePanel(id, mode);
  }
}

export function isFeaturePanelOpen(): boolean {
  return !!root && !root.classList.contains("hidden");
}
