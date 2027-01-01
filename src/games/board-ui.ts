/** 扫雷 / 五子棋共用的窗口外壳构件，视觉与双人立直麻将（style.css 的 .mg-*）一致。 */
import { createRiichiIcon, type RiichiIconName } from "./riichi/icons";

export const THEME_BASE = "/mahjong/theme/";

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 标题前的月纹徽记（与麻将标题同款） */
export function emblem(): HTMLImageElement {
  const img = document.createElement("img");
  img.className = "mg-title-emblem";
  img.src = THEME_BASE + "moon-emblem.png";
  img.alt = "";
  img.draggable = false;
  img.setAttribute("aria-hidden", "true");
  return img;
}

/** 顶部工具栏按钮（图标 + 小字），与麻将 mg-tool 一致 */
export function toolButton(icon: RiichiIconName, label: string, onClick: () => void, title?: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mg-tool";
  b.title = title ?? label;
  b.setAttribute("aria-label", title ?? label);
  b.append(createRiichiIcon(icon), el("span", "mg-tool-label", label));
  b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onClick();
  });
  return b;
}

/** 动作按钮（mg-btn 系列） */
export function actionButton(label: string, cls: string, onClick: () => void, title?: string): HTMLButtonElement {
  const b = el("button", cls, label);
  b.type = "button";
  if (title) b.title = title;
  b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onClick();
  });
  return b;
}
