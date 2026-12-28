/**
 * 功能注册表：把「新功能」与 Petra 的 4 个接缝解耦。
 *
 * 设计原则：
 *  - 注册表本身不 import 任何功能模块，避免循环依赖；
 *  - AssistantClient / toolRuntime / AssistantPanel / main 只依赖这个文件；
 *  - 功能模块通过 registerFeature() 把自己的工具、处理器、面板、菜单、初始化塞进来。
 */

export interface ToolSpecLike {
  required?: string[];
  maxResultChars?: number;
  readOnly?: boolean;
  confirm?: boolean;
}

export type ToolHandler = (
  args: Record<string, unknown>,
  ctx: ToolContext,
) => Promise<string> | string;

export interface ToolContext {
  addBubble(kind: "ai" | "sys" | "confirm" | "user", text: string): HTMLElement;
  confirm(text: string): Promise<boolean>;
  say(text: string): void;
  react(emotion: string): void;
}

export interface MenuItem {
  id: string;
  label: string;
  onClick: () => void;
}

export interface PanelDefinition {
  /** "todo" | "shop" | "me" | "settings" */
  id: string;
  label: string;
  /** 1=待办, 2=商店, 3=我的, 9=设置 */
  order: number;
  render(): HTMLElement;
}

export interface FeatureDefinition {
  id: string;
  /** OpenAI function 定义；由 AssistantClient 合并到工具表 */
  tools?: unknown[];
  /** 参数校验；由 toolRuntime 合并 */
  toolSpecs?: Record<string, ToolSpecLike>;
  /** 工具执行；由 AssistantPanel 在进入内置 if 链之前分发 */
  handlers?: Record<string, ToolHandler>;
  /** 右键菜单项 */
  menuItems?: MenuItem[];
  /** 侧边面板标签页 */
  panel?: PanelDefinition;
  /** 启动初始化（注册 store、启动调度器等） */
  init?: () => void | Promise<void>;
  /** 主动问候上下文（今日待办/到期/完成率） */
  proactiveContext?: () => string;
}

const features = new Map<string, FeatureDefinition>();
let initialized = false;

export function registerFeature(def: FeatureDefinition): void {
  if (!def || !def.id) throw new Error("registerFeature: id is required");
  if (features.has(def.id)) throw new Error(`registerFeature: duplicate id "${def.id}"`);
  features.set(def.id, def);
}

export function getRegisteredTools(): unknown[] {
  const out: unknown[] = [];
  for (const f of features.values()) if (f.tools) out.push(...f.tools);
  return out;
}

export function getRegisteredToolSpecs(): Record<string, ToolSpecLike> {
  const out: Record<string, ToolSpecLike> = {};
  for (const f of features.values()) {
    if (f.toolSpecs) Object.assign(out, f.toolSpecs);
  }
  return out;
}

export function getRegisteredToolHandlers(): Record<string, ToolHandler> {
  const out: Record<string, ToolHandler> = {};
  for (const f of features.values()) {
    if (f.handlers) Object.assign(out, f.handlers);
  }
  return out;
}

export function getMenuItems(): MenuItem[] {
  const out: MenuItem[] = [];
  for (const f of features.values()) if (f.menuItems) out.push(...f.menuItems);
  return out;
}

export function getPanels(): PanelDefinition[] {
  const out: PanelDefinition[] = [];
  for (const f of features.values()) if (f.panel) out.push(f.panel);
  return out.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function getProactiveContext(): string {
  const parts: string[] = [];
  for (const f of features.values()) {
    try {
      const text = f.proactiveContext?.() ?? "";
      if (text.trim()) parts.push(text.trim());
    } catch (e) {
      console.warn(`[features] proactiveContext failed: ${f.id}`, e);
    }
  }
  return parts.join("\n");
}

export async function initFeatures(): Promise<void> {
  if (initialized) return;
  initialized = true;
  for (const f of features.values()) {
    try {
      await f.init?.();
    } catch (e) {
      console.error(`[features] init failed: ${f.id}`, e);
    }
  }
}

/** 测试用：清空注册表。生产代码不要调用。 */
export function resetFeatures(): void {
  features.clear();
  initialized = false;
}

/** 测试用：看当前注册了哪些 feature id。 */
export function getFeatureIds(): string[] {
  return [...features.keys()];
}
