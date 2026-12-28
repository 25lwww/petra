/**
 * 居中确认框：替代 window.confirm。
 *
 * window.confirm 在 Tauri 窗口贴边时会卡在屏幕边缘、甚至阻塞整个 WebView；
 * 这里用可见区内的 DOM 遮罩，始终居中，点击/键盘都能关闭。
 */

import { getVisibleRect } from "./visible";

export interface ConfirmOptions {
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

export function confirmDialog(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const vr = getVisibleRect();
    const left = Number.isFinite(vr.left) ? vr.left : 0;
    const top = Number.isFinite(vr.top) ? vr.top : 0;
    const width = Math.max(220, vr.right - vr.left);
    const height = Math.max(160, vr.bottom - vr.top);

    const overlay = document.createElement("div");
    overlay.setAttribute("data-petra-interactive", "true");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.style.cssText = [
      "position:fixed",
      `left:${left}px`,
      `top:${top}px`,
      `width:${width}px`,
      `height:${height}px`,
      "z-index:400",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "background:rgba(8,4,12,0.48)",
      "backdrop-filter:blur(2px)",
    ].join(";");

    const box = document.createElement("div");
    box.style.cssText = [
      "width:min(320px, calc(100vw - 48px))",
      "max-height:calc(100vh - 48px)",
      "overflow:auto",
      "border-radius:14px",
      "padding:16px",
      "background:rgba(32,24,38,0.98)",
      "border:1px solid rgba(255,214,240,0.24)",
      "box-shadow:0 18px 50px rgba(0,0,0,0.45)",
      "color:#f4eaf6",
      "font-size:13px",
      "line-height:1.65",
    ].join(";");

    const text = document.createElement("div");
    text.textContent = message;
    text.style.cssText = "white-space:pre-wrap;word-break:break-word;";
    box.appendChild(text);

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;margin-top:14px;";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = options.cancelText ?? "取消";
    cancel.style.cssText =
      "flex:1;border:0;border-radius:8px;padding:8px;background:rgba(255,255,255,0.08);color:rgba(244,234,246,0.82);font-size:12px;cursor:pointer;";

    const ok = document.createElement("button");
    ok.type = "button";
    ok.textContent = options.confirmText ?? "确认";
    ok.style.cssText = [
      "flex:1",
      "border:0",
      "border-radius:8px",
      "padding:8px",
      "background:" + (options.danger ? "rgba(235,90,110,0.85)" : "rgba(255,122,168,0.34)"),
      "color:#fff",
      "font-size:12px",
      "font-weight:700",
      "cursor:pointer",
    ].join(";");

    actions.append(cancel, ok);
    box.appendChild(actions);
    overlay.appendChild(box);

    let done = false;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        finish(false);
      }
    }
    function finish(value: boolean) {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(value);
    }

    cancel.addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
    overlay.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (e.target === overlay) finish(false);
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
    ok.focus();
  });
}
