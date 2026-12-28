/**
 * 打开小游戏时把主窗口临时移到当前显示器中央，关闭时恢复桌宠原位。
 * 这样游戏不再焊死在桌宠所在的右下角；顶部标题栏带拖拽区，可继续移动。
 */
import { currentMonitor, getCurrentWindow, PhysicalPosition } from "@tauri-apps/api/window";

export async function centerGameWindow(): Promise<() => void> {
  const win = getCurrentWindow();
  let oldPos: PhysicalPosition | null = null;
  try {
    oldPos = await win.outerPosition();
    const size = await win.outerSize();
    const monitor = await currentMonitor();
    if (!monitor) return () => {};
    const x = monitor.position.x + Math.round((monitor.size.width - size.width) / 2);
    const y = monitor.position.y + Math.round((monitor.size.height - size.height) / 2);
    await win.setPosition(new PhysicalPosition(x, y));
  } catch {
    return () => {};
  }
  const saved = oldPos;
  return () => {
    if (saved) void win.setPosition(saved).catch(() => {});
  };
}
