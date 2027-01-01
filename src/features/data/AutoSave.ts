/**
 * 备份：把整包数据写到用户自定义的备份文件夹。
 * - 手动导出（exportBackupNow）与定时自动保存（saveNow）都写入同一个文件夹；
 * - 文件夹在「人升系统 → 设置 → 备份」里通过 Windows 文件夹选择框挑选，
 *   保存在 FeatureSettings.autoSave.backupDir；
 * - 未选择文件夹时不写任何文件（不再默认写桌面）。
 */

import { invoke } from "@tauri-apps/api/core";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import { exportAll } from "./DataTransfer";

let timer: ReturnType<typeof setInterval> | null = null;
let lastSavedAt = 0;
let saving = false;

/** 当前配置的备份文件夹（去掉首尾空白；未选择时为空串） */
export function currentBackupDir(): string {
  return (loadFeatureSettings().autoSave.backupDir ?? "").trim();
}

async function writeBackup(fileName: string): Promise<string | null> {
  const dir = currentBackupDir();
  if (!dir) {
    console.warn("[backup] 还没有选择备份文件夹");
    return null;
  }
  try {
    const path = await invoke<string>("write_text_to_dir", {
      dir,
      fileName,
      text: exportAll(),
    });
    return path;
  } catch (e) {
    console.warn("[backup] write failed", e);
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

/** 按当前设置（重新）启动或停止定时保存；设置变更后调用 */
export function configureAutoSave(): void {
  stopAutoSave();
  const s = loadFeatureSettings();
  if (!s.autoSave.enabled || !currentBackupDir()) return;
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

/** 手动导出到备份文件夹，返回文件路径（未选择文件夹或写入失败时返回 null） */
export async function exportBackupNow(): Promise<string | null> {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const name = `petra-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  return writeBackup(name);
}
