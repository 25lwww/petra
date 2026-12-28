/**
 * 数据导出/导入：把待办、商店、进度、功能设置打成一个 JSON。
 * 不含 API Key（Key 在 Windows DPAPI 里，不随备份走）。
 */

import { exportTodos, importTodos } from "../todo/TodoStore";
import { exportShop, importShop } from "../shop/ShopStore";
import { exportProgress, importProgress } from "../progress/ProgressStore";
import { importFeatureSettings, loadFeatureSettings } from "../settings/FeatureSettings";

export interface BackupBundle {
  app: "petra";
  version: 1;
  exportedAt: string;
  todos: unknown;
  shop: unknown;
  progress: unknown;
  settings: unknown;
}

export function exportAll(): string {
  const bundle: BackupBundle = {
    app: "petra",
    version: 1,
    exportedAt: new Date().toISOString(),
    todos: JSON.parse(exportTodos()),
    shop: JSON.parse(exportShop()),
    progress: JSON.parse(exportProgress()),
    settings: loadFeatureSettings(),
  };
  return JSON.stringify(bundle, null, 2);
}

export function importAll(raw: string): void {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") throw new Error("备份文件不是 JSON 对象");
  const b = parsed as Partial<BackupBundle>;
  if (b.app !== "petra" || b.version !== 1) throw new Error("不是人升系统的备份文件");
  if (!b.todos || !b.shop || !b.progress || !b.settings) {
    throw new Error("备份文件缺少 todos/shop/progress/settings");
  }
  importTodos(JSON.stringify(b.todos));
  importShop(JSON.stringify(b.shop));
  importProgress(JSON.stringify(b.progress));
  importFeatureSettings(b.settings);
}
