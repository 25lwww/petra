/**
 * 周期规则：算下一期、算当前期、算迟交窗口。
 *
 * 全部按本地时区；日期用 Date 的 setDate/setHours 做，避免跨 DST 的毫秒误差。
 * 纯函数，单测见 tests/todo-logic.test.js。
 */

import type { RepeatRule, Todo } from "./TodoTypes";

const DAY_MS = 86_400_000;

export function parseTime(time: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time || "").trim());
  if (!m) return { hour: 9, minute: 0 };
  return {
    hour: Math.min(23, Math.max(0, Number(m[1]))),
    minute: Math.min(59, Math.max(0, Number(m[2]))),
  };
}

function atTime(base: Date, time: string): Date {
  const { hour, minute } = parseTime(time);
  const d = new Date(base);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

function parseAnchor(date: string | undefined, time: string): Date {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split("-").map(Number);
    return atTime(new Date(y, m - 1, d), time);
  }
  return atTime(new Date(), time);
}

/** 从 from 之后（不含 from 恰好等于到期）的第一次到期时间 */
export function firstDue(rule: RepeatRule, from: number): number {
  const base = new Date(from);
  switch (rule.kind) {
    case "daily": {
      let c = atTime(base, rule.time);
      if (c.getTime() <= from) c = addDays(c, 1);
      return c.getTime();
    }
    case "weekly": {
      const target = Math.min(7, Math.max(1, rule.weekday ?? 1));
      const targetJs = target % 7; // 1..6 -> 1..6, 7(Sun) -> 0
      let c = atTime(base, rule.time);
      const diff = (targetJs - c.getDay() + 7) % 7;
      c = addDays(c, diff);
      if (c.getTime() <= from) c = addDays(c, 7);
      return c.getTime();
    }
    case "monthly": {
      const day = Math.min(31, Math.max(1, rule.dayOfMonth ?? 1));
      let year = base.getFullYear();
      let month = base.getMonth();
      let c = atTime(new Date(year, month, Math.min(day, daysInMonth(year, month))), rule.time);
      if (c.getTime() <= from) {
        month += 1;
        if (month > 11) {
          month = 0;
          year += 1;
        }
        c = atTime(new Date(year, month, Math.min(day, daysInMonth(year, month))), rule.time);
      }
      return c.getTime();
    }
    case "yearly": {
      const month = Math.min(12, Math.max(1, rule.month ?? 1)) - 1;
      const day = Math.min(31, Math.max(1, rule.day ?? 1));
      const year = base.getFullYear();
      const make = (y: number) =>
        atTime(new Date(y, month, Math.min(day, daysInMonth(y, month))), rule.time);
      let c = make(year);
      if (c.getTime() <= from) c = make(year + 1);
      return c.getTime();
    }
    case "every_n_days": {
      const n = Math.max(1, Math.round(rule.n ?? 1));
      const anchor = parseAnchor(rule.anchorDate, rule.time);
      if (anchor.getTime() > from) return anchor.getTime();
      const diffDays = Math.floor((from - anchor.getTime()) / DAY_MS);
      let c = addDays(anchor, (Math.floor(diffDays / n) + 1) * n);
      if (c.getTime() <= from) c = addDays(c, n);
      return c.getTime();
    }
    default:
      return from + DAY_MS;
  }
}

/** 当前期之后的下一次（不含当前期） */
export function nextDue(rule: RepeatRule, after: number): number {
  return firstDue(rule, after);
}

/**
 * 当前这一期：返回 [dueAt, nextDueAt)。
 *
 * 周期任务按“自然日/自然周/自然月”翻页，而不是等下一次 due 才开始新一期：
 * 每天 09:00 的任务，过了当天 24:00 就进入下一期（显示明天 09:00），
 * 不会在第二天早上还挂着昨天那一期。
 */
export function occurrenceFor(
  todo: Todo,
  now: number,
): { dueAt: number; nextDueAt: number } | null {
  if (!todo.repeat) return null;
  // 从今天 00:00 的前一毫秒开始找：今天这一期即使还没到点，也算当前期
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  let dueAt = firstDue(todo.repeat, startOfToday.getTime() - 1);
  let nextDueAt = firstDue(todo.repeat, dueAt);

  // 创建得比今天这一期晚（例如 10:00 才建 09:00 的任务），第一期为明天；
  // 今天已经完成并推进到明天时，也保留明天，不要倒回今天。
  if (todo.dueAt != null && todo.dueAt > dueAt) {
    dueAt = todo.dueAt;
    nextDueAt = firstDue(todo.repeat, dueAt);
  }
  return { dueAt, nextDueAt };
}

/**
 * 迟交窗口的截止：每日/每周到下一期开始；每月/每年最长 7 天。
 * 返回 0 表示没有周期。
 */
export function lateDeadline(todo: Todo): number {
  if (!todo.repeat || todo.dueAt == null) return 0;
  const next = todo.nextDueAt ?? firstDue(todo.repeat, todo.dueAt);
  if (todo.repeat.kind === "monthly" || todo.repeat.kind === "yearly") {
    return Math.min(next, todo.dueAt + 7 * DAY_MS);
  }
  return next;
}

/**
 * 完成当前期后，推进到下一期；如果完成得太晚已经越过好几期，跳过中间期。
 * 完成不改变节奏：下一期永远从“当前期”的日程往后推，不从完成时刻算。
 */
export function advancePeriodic(todo: Todo, completedAt: number): { dueAt: number; nextDueAt: number } {
  if (!todo.repeat) {
    return { dueAt: todo.dueAt ?? completedAt, nextDueAt: todo.nextDueAt ?? completedAt };
  }
  let dueAt = todo.nextDueAt ?? firstDue(todo.repeat, todo.dueAt ?? completedAt);
  let nextDueAt = firstDue(todo.repeat, dueAt);
  while (nextDueAt <= completedAt) {
    dueAt = nextDueAt;
    nextDueAt = firstDue(todo.repeat, dueAt);
  }
  return { dueAt, nextDueAt };
}

const WEEK_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

export function describeRepeat(rule: RepeatRule): string {
  const time = rule.time || "09:00";
  switch (rule.kind) {
    case "daily":
      return `每天 ${time}`;
    case "weekly":
      return `每周${WEEK_LABELS[(rule.weekday ?? 1) - 1] ?? "一"} ${time}`;
    case "monthly":
      return `每月 ${rule.dayOfMonth ?? 1} 日 ${time}`;
    case "yearly":
      return `每年 ${rule.month ?? 1} 月 ${rule.day ?? 1} 日 ${time}`;
    case "every_n_days":
      return `每 ${rule.n ?? 1} 天 ${time}`;
    default:
      return time;
  }
}
