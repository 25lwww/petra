/**
 * 桌宠显示/隐藏的统一入口（手动隐藏优先级最高）。
 *
 * 规则（见 Rust 侧 PET_MANUALLY_HIDDEN）：
 *  - 用户手动隐藏（托盘左键收起 / 右键菜单「隐藏」）后，状态置为 manual-hidden；
 *  - manual-hidden 期间，所有自动显示（全屏/窗口检测退出、语音唤醒、面板唤起）一律无效；
 *  - 只有用户再次手动显示（托盘左键展开、全局快捷键、面板「把桌宠叫到前面」、
 *    再次启动程序）才解除 manual-hidden。
 *
 * 把判断放在 Rust 侧，避免窗口可见性变化和前端异步调用之间的竞态导致的“反复被显示”。
 */
import { invoke } from "@tauri-apps/api/core";

/** 是否处于「用户手动隐藏」状态 */
export async function isPetManuallyHidden(): Promise<boolean> {
  try {
    return await invoke<boolean>("is_pet_manually_hidden");
  } catch {
    return false;
  }
}

/** 自动隐藏（全屏/窗口检测）：手动隐藏期间无效；返回是否真的隐藏了 */
export async function autoHidePet(): Promise<boolean> {
  try {
    return await invoke<boolean>("auto_hide_pet");
  } catch {
    return false;
  }
}

/** 自动显示（退出全屏等）：手动隐藏期间无效；返回是否真的显示了 */
export async function autoShowPet(): Promise<boolean> {
  try {
    return await invoke<boolean>("auto_show_pet");
  } catch {
    return false;
  }
}

/** 手动隐藏：置 manual-hidden 并收起窗口 */
export async function manualHidePet(): Promise<void> {
  try {
    await invoke("hide_pet");
  } catch {
    /* 忽略 */
  }
}

/** 手动显示：解除 manual-hidden 并显示窗口 */
export async function manualShowPet(): Promise<void> {
  try {
    await invoke("show_pet");
  } catch {
    /* 忽略 */
  }
}
