/**
 * 前台全屏检测（Windows 由 Rust 侧 GetForegroundWindow + 显示器矩形判断）。
 *
 * 用途：
 *  - 全屏游戏时隐藏桌宠、暂停漫游/主动打扰、降低渲染帧率；
 *  - 全屏时待办只响提示音，不弹居中面板。
 *
 * 稳定性：单次采样可能因窗口切换瞬间抖动而翻来覆去，这里通过 FullscreenGate
 * 要求连续两次采样一致才上报状态变化，避免桌宠被反复隐藏/显示。
 */

import { invoke } from "@tauri-apps/api/core";
import { createFullscreenGate } from "./fullscreenGate";

let fullscreenNow = false;
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight = false;
const gate = createFullscreenGate(2);

export function isFullscreenNow(): boolean {
  return fullscreenNow;
}

export async function queryForegroundFullscreen(): Promise<boolean> {
  try {
    return await invoke<boolean>("foreground_fullscreen");
  } catch {
    return false;
  }
}

export function startFullscreenWatcher(
  onChange: (fullscreen: boolean) => void,
  intervalMs = 1500,
): void {
  stopFullscreenWatcher();
  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const next = await queryForegroundFullscreen();
      const changed = gate.feed(next);
      if (changed !== null) {
        fullscreenNow = changed;
        onChange(changed);
      }
    } finally {
      inFlight = false;
    }
  };
  void tick();
  timer = setInterval(() => void tick(), Math.max(500, intervalMs));
}

export function stopFullscreenWatcher(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  fullscreenNow = false;
  gate.reset();
}
