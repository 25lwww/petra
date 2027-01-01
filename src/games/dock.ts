/**
 * 小游戏共用：把真实桌宠（#stage）停到对家座位，与双人立直麻将（view.ts 的 syncPetAnchor）
 * 使用同一套 CSS 变量与定位公式；卸载时移除监听。
 */

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** 依据当前对家点击区（.mg-pet-hit）把桌宠摆到对面，返回卸载函数。 */
export function syncGamePetAnchor(root: HTMLElement): () => void {
  const sync = () => {
    const stage = document.getElementById("stage");
    const hit = root.querySelector<HTMLElement>(".mg-pet-hit");
    if (!stage || !hit) return;
    const rect = hit.getBoundingClientRect();
    const fit = Math.min(root.clientWidth / 700, root.clientHeight / 700);
    // 与麻将一致：适配窗口尺寸，缩放到 0.34 左右
    const scale = clamp(0.34 * fit, 0.24, 0.34);
    const anchorX = rect.left + rect.width * 0.5;
    const anchorY = rect.top + rect.height * 0.65;
    stage.style.setProperty("--mg-pet-x", `${anchorX - 350}px`);
    stage.style.setProperty("--mg-pet-y", `${anchorY - 350}px`);
    stage.style.setProperty("--mg-pet-scale", String(scale));
  };
  sync();
  window.addEventListener("resize", sync);
  // 布局完成后（字体/样式生效）再校正一次
  requestAnimationFrame(sync);
  return () => window.removeEventListener("resize", sync);
}
