/**
 * 功能装配入口：只负责“把功能注册进 featureRegistry”。
 * main.ts 只 import 这个文件一次，随后调用 initFeatures()。
 */

import { registerFeature, getRegisteredToolSpecs } from "./featureRegistry";
import { openFeaturePanel } from "./FeaturePanel";
import { registerToolSpec } from "../assistant/toolRuntime";
import { registerProgressFeature } from "../features/progress";
import { registerShopFeature } from "../features/shop";
import { registerSettingsFeature } from "../features/settings";
import { registerTodoFeature } from "../features/todo";
import { registerFileSearchFeature } from "../features/filesearch";

export function registerFeatures(): void {
  // 先装结算，再启动待办调度器：initFeatures 按注册顺序执行
  registerProgressFeature();
  registerTodoFeature();
  registerShopFeature();
  registerSettingsFeature();
  registerFileSearchFeature();

  // 三个面板共用同一个窗口，右键菜单只保留一个入口，避免菜单过长
  registerFeature({
    id: "life-system",
    menuItems: [
      {
        id: "open-life-system",
        label: "🥇 人升系统",
        onClick: () => openFeaturePanel("todo"),
      },
    ],
  });

  // 0.3.6 的 toolRuntime 用动态工具表；把功能工具注册进去，
  // validateToolArgs / toolNames / truncateToolResult 就会认识它们。
  for (const [name, spec] of Object.entries(getRegisteredToolSpecs())) {
    registerToolSpec(name, spec);
  }
}
