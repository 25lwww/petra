/**
 * 聊天工具：让桌宠能通过对话创建/查看/完成/稍后/删除待办。
 * 工具定义、参数规格、执行器集中在这里，由 registerTodoFeature 注册。
 */

import type { ToolContext, ToolHandler, ToolSpecLike } from "../../app/featureRegistry";
import { loadProgress } from "../progress/ProgressStore";
import { describeRepeat } from "./Recurrence";
import { createTodo, deleteTodo, listTodos, completeTodo } from "./TodoStore";
import { snoozeTodo } from "./TodoScheduler";
import type { Difficulty, Importance, RepeatKind, RepeatRule, TaskType, Todo } from "./TodoTypes";

const TYPE_LABEL: Record<TaskType, string> = {
  single: "单次",
  infinite: "无限",
  periodic: "周期",
};

function repeatFromArgs(raw: unknown): RepeatRule | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const kind = String(r.kind ?? "daily") as RepeatKind;
  if (!["daily", "weekly", "monthly", "yearly", "every_n_days"].includes(kind)) return undefined;
  const rule: RepeatRule = { kind, time: String(r.time ?? "09:00") };
  if (kind === "weekly") rule.weekday = Math.min(7, Math.max(1, Number(r.weekday) || 1));
  if (kind === "monthly") rule.dayOfMonth = Math.min(31, Math.max(1, Number(r.dayOfMonth) || 1));
  if (kind === "yearly") {
    rule.month = Math.min(12, Math.max(1, Number(r.month) || 1));
    rule.day = Math.min(31, Math.max(1, Number(r.day) || 1));
  }
  if (kind === "every_n_days") {
    rule.n = Math.max(1, Number(r.n) || 1);
    rule.anchorDate = String(r.anchorDate ?? new Date().toISOString().slice(0, 10));
  }
  return rule;
}

function findTodo(query: string): Todo | undefined {
  const q = (query ?? "").trim();
  if (!q) return undefined;
  const items = listTodos("all");
  return (
    items.find((t) => t.id === q) ??
    items.find((t) => t.title === q) ??
    items.find((t) => t.title.includes(q))
  );
}

function fmtTodo(todo: Todo, index: number): string {
  const due = todo.dueAt ? new Date(todo.dueAt).toLocaleString("zh-CN", { hour12: false }) : "";
  const repeat = todo.repeat ? `｜${describeRepeat(todo.repeat)}` : "";
  return `${index + 1}. ${todo.title}（${TYPE_LABEL[todo.type]}${repeat}${due ? `｜${due}` : ""}）`;
}

export const todoProactiveContext = (): string => {
  const today = listTodos("today");
  if (today.length === 0) return "";
  const now = Date.now();
  const overdue = today.filter((t) => t.dueAt != null && t.dueAt < now).length;
  const lines = today.slice(0, 5).map((t) => `- ${t.title}`);
  return `【今日待办】共 ${today.length} 条${overdue > 0 ? `，其中 ${overdue} 条已过期` : ""}：\n${lines.join("\n")}`;
};

export const todoToolDefs: unknown[] = [
  {
    type: "function",
    function: {
      name: "add_todo",
      description:
        "创建一条待办。用户说『记一下/提醒我/每天/周五做某事』时使用。创建前必须让用户确认。",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "待办标题" },
          type: { type: "string", enum: ["single", "infinite", "periodic"], description: "默认单次" },
          importance: { type: "number", enum: [1, 2, 3], description: "1 普通 / 2 重要 / 3 关键" },
          difficulty: { type: "number", enum: [1, 2, 3], description: "1 轻松 / 2 一般 / 3 困难" },
          remind_at: { type: "string", description: "单次任务的提醒时间，ISO 8601，例如 2026-10-24T09:00:00" },
          repeat: {
            type: "object",
            description: "周期任务规则；type=periodic 时必填",
            properties: {
              kind: { type: "string", enum: ["daily", "weekly", "monthly", "yearly", "every_n_days"] },
              time: { type: "string", description: "HH:mm" },
              weekday: { type: "number", description: "1=周一..7=周日" },
              dayOfMonth: { type: "number" },
              month: { type: "number" },
              day: { type: "number" },
              n: { type: "number", description: "每 N 天" },
            },
            required: ["kind", "time"],
          },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_todos",
      description: "查看待办列表。scope：today 今天 / all 全部 / done 已完成。",
      parameters: {
        type: "object",
        properties: {
          scope: { type: "string", enum: ["today", "all", "done"], description: "默认 today" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "complete_todo",
      description: "完成一条待办，按标题或 id 查找。",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "标题或 id" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "snooze_todo",
      description: "把一条待办稍后提醒，默认 10 分钟。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "标题或 id" },
          minutes: { type: "number", description: "默认 10" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_todo",
      description: "删除一条待办，删除前必须让用户确认。",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "标题或 id" } },
        required: ["query"],
      },
    },
  },
];

export const todoToolSpecs: Record<string, ToolSpecLike> = {
  add_todo: { required: ["title"], maxResultChars: 600 },
  list_todos: { maxResultChars: 1200, readOnly: true },
  complete_todo: { required: ["query"], maxResultChars: 600 },
  snooze_todo: { required: ["query"], maxResultChars: 400 },
  delete_todo: { required: ["query"], maxResultChars: 400, confirm: true },
};

export const todoToolHandlers: Record<string, ToolHandler> = {
  async add_todo(args, ctx: ToolContext) {
    const title = String(args.title ?? "").trim();
    if (!title) return "❌ 标题不能为空";
    const rawType = String(args.type ?? "single");
    const type = (["single", "infinite", "periodic"].includes(rawType) ? rawType : "single") as TaskType;
    const importance = Math.min(3, Math.max(1, Number(args.importance) || 1)) as Importance;
    const difficulty = Math.min(3, Math.max(1, Number(args.difficulty) || 1)) as Difficulty;
    const repeat = type === "periodic" ? repeatFromArgs(args.repeat) : undefined;
    if (type === "periodic" && !repeat) return "❌ 周期任务缺少有效的 repeat 规则";

    const when = type === "periodic" && repeat
      ? describeRepeat(repeat)
      : args.remind_at
        ? new Date(String(args.remind_at)).toLocaleString("zh-CN", { hour12: false })
        : "随时";
    const ok = await ctx.confirm(
      `要创建「${title}」吗？\n${TYPE_LABEL[type]} · ${when} · ${importance} 重要 / ${difficulty} 难`,
    );
    if (!ok) return "用户取消了创建。";

    const remindAt =
      type === "single" && args.remind_at
        ? new Date(String(args.remind_at)).getTime()
        : undefined;
    if (remindAt != null && Number.isNaN(remindAt)) return "❌ remind_at 不是有效时间";

    const todo = createTodo({ title, type, importance, difficulty, repeat, remindAt });
    return `✅ 已创建待办：${todo.title}`;
  },

  list_todos(args) {
    const scope = String(args.scope ?? "today") as "today" | "all" | "done";
    const items = listTodos(scope);
    if (items.length === 0) return "没有待办。";
    return items.slice(0, 20).map(fmtTodo).join("\n");
  },

  complete_todo(args) {
    const todo = findTodo(String(args.query ?? ""));
    if (!todo) return "❌ 没找到这条待办";
    const result = completeTodo(todo.id);
    const extra = result.levelUps > 0 ? `，升到 Lv.${loadProgress().level.level}` : "";
    return `✅ 完成：${todo.title}，+${result.coins} 金币 / +${result.exp} 经验 / +${result.affection} 好感${extra}`;
  },

  snooze_todo(args) {
    const todo = findTodo(String(args.query ?? ""));
    if (!todo) return "❌ 没找到这条待办";
    const minutes = Math.max(1, Number(args.minutes) || 10);
    snoozeTodo(todo.id, minutes);
    return `⏰ ${todo.title} 已稍后 ${minutes} 分钟`;
  },

  async delete_todo(args, ctx: ToolContext) {
    const todo = findTodo(String(args.query ?? ""));
    if (!todo) return "❌ 没找到这条待办";
    const ok = await ctx.confirm(`要删除「${todo.title}」吗？这个操作不能撤销。`);
    if (!ok) return "用户取消了删除。";
    deleteTodo(todo.id);
    return `🗑️ 已删除：${todo.title}`;
  },
};
