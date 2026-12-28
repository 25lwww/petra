/**
 * 定时自动保存：按设置把整包数据写到桌面 petra-autosave.json。
 * 默认关闭；在「设置 → 数据」里开启并设置间隔。
 */

import { invoke } from "@tauri-apps/api/core";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import { exportAll } from "./DataTransfer";

let timer: ReturnType<typeof setInterval> | null = null;
let lastSavedAt = 0;
let saving = false;

async function writeBackup(fileName: string): Promise<string | null> {
  try {
    const path = await invoke<string>("export_text_to_desktop", {
      fileName,
      text: exportAll(),
    });
    return path;
  } catch (e) {
    console.warn("[autosave] write failed", e);
    return null;
  }
}

async function saveNow(): Promise<void> {
  if (saving) return;
  saving = true;
  try {
    const path = await writeBackup("petra-autosave.json");
    if (path) lastSavedAt = Date.now();
  } finally {
    saving = false;
  }
}

export function configureAutoSave(): void {
  stopAutoSave();
  const s = loadFeatureSettings();
  if (!s.autoSave.enabled) return;
  lastSavedAt = Date.now();
  timer = setInterval(() => {
    const current = loadFeatureSettings();
    if (!current.autoSave.enabled) {
      stopAutoSave();
      return;
    }
    const interval = Math.max(5, current.autoSave.intervalMinutes) * 60_000;
    if (Date.now() - lastSavedAt >= interval) void saveNow();
  }, 60_000);
}

export function stopAutoSave(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

/** 手动导出到桌面，返回文件路径 */
export async function exportBackupNow(): Promise<string | null> {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const name = `petra-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  return writeBackup(name);
}
