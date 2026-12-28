/**
 * 左键信息板的适配层：把旧的 ReminderPanel 接口，全部转到 TodoStore。
 *
 * 这样左键「待办事项」和右键「人升系统」是同一份数据；
 * 到点弹窗仍复用 main.ts 里的 showBigReminder（监听 reminder-due 事件）。
 */

import { createTodo, deleteTodo, loadTodos } from "./TodoStore";
import { openFeaturePanel } from "../../app/FeaturePanel";
import { openNewTodoForm } from "./TodoPanel";

export interface Reminder {
  id: string;
  time: number;
  text: string;
  done?: boolean;
}

const LEGACY_KEY = "petra-reminders";

export function fmtReminderTime(ts: number): string {
  if (!ts) return "随时";
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 左键信息板只显示“有时间点”的待办；无限任务在完整面板里看 */
export function getReminders(): Reminder[] {
  const out: Reminder[] = [];
  for (const todo of loadTodos().items) {
    if (todo.status !== "active") continue;
    if (todo.type === "single" && todo.remindAt) {
      out.push({ id: todo.id, time: todo.remindAt, text: todo.title });
    } else if (todo.type === "periodic" && todo.dueAt) {
      out.push({ id: todo.id, time: todo.dueAt, text: todo.title });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

export function removeReminder(id: string): void {
  deleteTodo(id);
}

export function addReminder(time: number, text: string): void {
  createTodo({
    title: text,
    type: "single",
    importance: 1,
    difficulty: 1,
    remindAt: time,
  });
}

/** 左键「＋ 添加」→ 打开人升系统的待办标签并展开新建表单 */
export function openReminderModal(): void {
  openFeaturePanel("todo", "near");
  openNewTodoForm();
}

/**
 * 启动时把旧版 petra-reminders 迁移到 TodoStore。
 * 只迁未完成项；迁移成功后删掉旧 key，避免每次启动重复。
 */
export function setupReminder(): void {
  if (typeof localStorage === "undefined") return;
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return;
  try {
    const arr = JSON.parse(raw) as Array<{ time?: number; text?: string; done?: boolean }>;
    if (!Array.isArray(arr)) return;
    for (const r of arr) {
      if (!r || r.done) continue;
      const text = (r.text ?? "").trim();
      const time = Number(r.time);
      if (!text || !Number.isFinite(time)) continue;
      const exists = loadTodos().items.some(
        (t) => t.title === text && t.remindAt === time,
      );
      if (exists) continue;
      createTodo({
        title: text,
        type: "single",
        importance: 1,
        difficulty: 1,
        remindAt: time,
      });
    }
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* 旧数据坏了就留着，不阻塞启动 */
  }
}

/** 到期检查交给 TodoScheduler；保留空实现兼容旧调用 */
export function checkDue(): void {
  /* no-op */
}
