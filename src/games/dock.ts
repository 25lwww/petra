/**
 * 小游戏共用：把真实桌宠（#stage）停到棋盘“对面”（屏幕上方），
 * 和双人麻将的座位方式一致；卸载时恢复原来的位置/缩放变量。
 */

export function dockPetOpposite(scale = 0.26, top = 72): () => void {
  const stage = document.getElementById("stage");
  if (!stage) return () => {};

  const prev = {
    x: stage.style.getPropertyValue("--mg-pet-x"),
    y: stage.style.getPropertyValue("--mg-pet-y"),
    scale: stage.style.getPropertyValue("--mg-pet-scale"),
  };

  const place = () => {
    const anchorX = window.innerWidth / 2;
    stage.style.setProperty("--mg-pet-x", `${Math.round(anchorX - 350)}px`);
    stage.style.setProperty("--mg-pet-y", `${Math.round(top - 350)}px`);
    stage.style.setProperty("--mg-pet-scale", String(scale));
  };
  place();
  window.addEventListener("resize", place);

  return () => {
    window.removeEventListener("resize", place);
    if (prev.x) stage.style.setProperty("--mg-pet-x", prev.x);
    else stage.style.removeProperty("--mg-pet-x");
    if (prev.y) stage.style.setProperty("--mg-pet-y", prev.y);
    else stage.style.removeProperty("--mg-pet-y");
    if (prev.scale) stage.style.setProperty("--mg-pet-scale", prev.scale);
    else stage.style.removeProperty("--mg-pet-scale");
  };
}

export function gameButton(label: string, cls = "bs-btn"): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = label;
  return b;
}
