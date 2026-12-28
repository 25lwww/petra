/**
 * 待办调度器：30s tick、提前提醒、到期提醒、升级催促、免打扰、稍后、启动补偿。
 *
 * 纯逻辑入口 `reconcileTodos(now, deps)` 便于单测；
 * `startTodoScheduler` 只负责定时调用它。
 */

import { loadTodos, saveTodos } from "./TodoStore";
import { occurrenceFor } from "./Recurrence";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import type { Todo } from "./TodoTypes";

export type ReminderKind = "pre" | "pre2" | "due" | "escalate";

export interface SchedulerDeps {
  now(): number;
  isQuietHours(now: number): boolean;
  onDue(todo: Todo, kind: ReminderKind): void;
  onOverdue(todo: Todo, dueAt: number): void;
  onSummary(count: number): void;
}

export interface ReconcileResult {
  due: number;
  overdue: number;
}

const TICK_MS = 30_000;

let timer: ReturnType<typeof setInterval> | null = null;
let deps: SchedulerDeps | null = null;

/** key = `${todo.id}:${dueAt}`，value = 已发提醒次数（due 算第 1 次） */
const reminderCount = new Map<string, number>();
const preNotified = new Set<string>();
const preNotified2 = new Set<string>();
const quietPending = new Set<string>();

export function startTodoScheduler(d: SchedulerDeps): void {
  stopTodoScheduler();
  deps = d;
  void reconcileTodos(d.now(), d);
  timer = setInterval(() => {
    if (!deps) return;
    try {
      void reconcileTodos(deps.now(), deps);
    } catch (e) {
      console.error("[todo] scheduler tick failed", e);
    }
  }, TICK_MS);
}

export function stopTodoScheduler(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  deps = null;
  reminderCount.clear();
  preNotified.clear();
  preNotified2.clear();
  quietPending.clear();
}

function keyOf(todo: Todo, dueAt: number): string {
  return `${todo.id}:${dueAt}`;
}

export function snoozeTodo(id: string, minutes: number, now = Date.now()): void {
  const state = loadTodos();
  const todo = state.items.find((t) => t.id === id);
  if (!todo) return;
  todo.snoozedUntil = now + Math.max(1, Math.round(minutes)) * 60_000;
  // 让“稍后”结束后还能再提醒一次（否则 lastNotified 会把它压掉）
  if (todo.type === "single") todo.lastNotifiedAt = undefined;
  if (todo.type === "periodic") {
    todo.lastNotifiedForDueAt = undefined;
    todo.preNotifiedForDueAt = undefined;
    todo.preNotified2ForDueAt = undefined;
  }
  for (const key of reminderCount.keys()) {
    if (key.startsWith(`${id}:`)) reminderCount.delete(key);
  }
  for (const key of preNotified) {
    if (key.startsWith(`${id}:`)) preNotified.delete(key);
  }
  for (const key of preNotified2) {
    if (key.startsWith(`${id}:`)) preNotified2.delete(key);
  }
  saveTodos(state);
}

function isReminderCapped(todo: Todo, count: number): boolean {
  const cap = Math.max(1, loadFeatureSettings().reminders.dailyCapPerTask);
  return count >= cap;
}

/**
 * 对当前时间做一次对账：只做状态推进和回调，不直接操作 UI。
 * 返回本次实际发出的 due / overdue 数量，便于测试。
 */
export function reconcileTodos(now: number, d: SchedulerDeps): ReconcileResult {
  const settings = loadFeatureSettings();
  const quiet = d.isQuietHours(now);
  const catchUpIds = new Set<string>();

  // 免打扰结束：把攒下的事件汇总一次
  if (!quiet && quietPending.size > 0) {
    const count = quietPending.size;
    for (const id of quietPending) catchUpIds.add(id);
    quietPending.clear();
    d.onSummary(count);
  }

  const state = loadTodos();
  let changed = false;
  let due = 0;
  let overdue = 0;

  for (const todo of state.items) {
    if (todo.status !== "active") continue;
    if (todo.snoozedUntil && now < todo.snoozedUntil) continue;

    // 单次：只有“提醒我”，没有截止
    if (todo.type === "single") {
      if (todo.remindAt && now >= todo.remindAt && todo.lastNotifiedAt !== todo.remindAt) {
        if (quiet) {
          quietPending.add(todo.id);
          continue;
        }
        d.onDue(todo, "due");
        todo.lastNotifiedAt = todo.remindAt;
        changed = true;
        due += 1;
      }
      continue;
    }

    if (todo.type !== "periodic") continue;

    const occ = occurrenceFor(todo, now);
    if (!occ) continue;
    const previousDue = todo.dueAt;
    if (todo.dueAt !== occ.dueAt || todo.nextDueAt !== occ.nextDueAt) {
      // 从上一期翻到新一期：没完成就断连。补一次上一期的好感惩罚（离线跨天也只补一次）。
      if (
        previousDue != null &&
        occ.dueAt > previousDue &&
        todo.completedForDueAt !== previousDue
      ) {
        todo.streak = 0;
        if (todo.penaltyForDueAt !== previousDue) {
          if (!quiet) {
            d.onOverdue(todo, previousDue);
            todo.penaltyForDueAt = previousDue;
            overdue += 1;
          } else {
            quietPending.add(todo.id);
          }
        }
      }
      todo.dueAt = occ.dueAt;
      todo.nextDueAt = occ.nextDueAt;
      changed = true;
    }

    const dueAt = occ.dueAt;

    // 提前提醒：严格模式有两次（30 分钟 + 10 分钟）
    if (now < dueAt) {
      const key = keyOf(todo, dueAt);
      const pre1 = Math.max(0, settings.reminders.preMinutes);
      const pre2 = Math.max(0, settings.reminders.preMinutes2 ?? 0);
      const firstDue =
        pre1 > 0 &&
        now >= dueAt - pre1 * 60_000 &&
        !preNotified.has(key) &&
        todo.preNotifiedForDueAt !== dueAt;
      const secondDue =
        pre2 > 0 &&
        now >= dueAt - pre2 * 60_000 &&
        !preNotified2.has(key) &&
        todo.preNotified2ForDueAt !== dueAt;

      if (firstDue || secondDue) {
        if (quiet) {
          quietPending.add(todo.id);
          continue;
        }
        if (secondDue) {
          // 已经接近到期（或启动时两次都过了），优先说更近的那次
          d.onDue(todo, "pre2");
          preNotified2.add(key);
          todo.preNotified2ForDueAt = dueAt;
          if (firstDue) {
            preNotified.add(key);
            todo.preNotifiedForDueAt = dueAt;
          }
        } else {
          d.onDue(todo, "pre");
          preNotified.add(key);
          todo.preNotifiedForDueAt = dueAt;
        }
        changed = true;
        due += 1;
      }
      continue;
    }

    // 已到期/已过期
    if (quiet) {
      quietPending.add(todo.id);
      continue;
    }

    if (todo.penaltyForDueAt !== dueAt) {
      d.onOverdue(todo, dueAt);
      todo.penaltyForDueAt = dueAt;
      changed = true;
      overdue += 1;
    }

    const key = keyOf(todo, dueAt);
    let count =
      reminderCount.get(key) ?? (todo.lastNotifiedForDueAt === dueAt ? 1 : 0);

    if (count === 0 && todo.lastNotifiedForDueAt !== dueAt) {
      if (!isReminderCapped(todo, count)) {
        d.onDue(todo, "due");
        count = 1;
        reminderCount.set(key, count);
        todo.lastNotifiedForDueAt = dueAt;
        changed = true;
        due += 1;
      }
    }

    const interval = Math.max(1, settings.reminders.escalateInterval) * 60_000;
    const maxEscalate = Math.max(0, settings.reminders.escalateCount);
    // 免打扰/关机跨太久：只补一条“到期”，不要一次性补一堆催促
    if (catchUpIds.has(todo.id) || now - dueAt > Math.max(interval * 2, 10 * 60_000)) {
      count = maxEscalate + 1;
    }
    while (count > 0 && count <= maxEscalate && now >= dueAt + count * interval) {
      if (isReminderCapped(todo, count)) break;
      d.onDue(todo, "escalate");
      count += 1;
      reminderCount.set(key, count);
      due += 1;
    }
  }

  if (changed) saveTodos(state);
  return { due, overdue };
}

/** 当前是否有调度器在跑（测试/诊断用） */
export function isTodoSchedulerRunning(): boolean {
  return timer !== null;
}
