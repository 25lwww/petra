/**
 * 待办存储：CRUD、状态、持久化、导出/导入。
 *
 * Phase 1 只做“存 + 完成状态推进”；奖励/好感/等级通过 CompletionSettler 由 Phase 3 接管。
 */

import { loadJson, saveJson } from "../shared/storage";
import { advancePeriodic, firstDue, occurrenceFor } from "./Recurrence";
import {
  defaultTodoState,
  type CompletionResult,
  type CreateTodoInput,
  type Difficulty,
  type Importance,
  type Todo,
  type TodoState,
} from "./TodoTypes";

const KEY = "petra.todo.v1";

let settler: ((todo: Todo, now: number) => Omit<CompletionResult, "todo">) | null = null;

/** Phase 3 注册：拿到完成事件，结算金币/经验/好感/升级 */
export function setCompletionSettler(
  fn: ((todo: Todo, now: number) => Omit<CompletionResult, "todo">) | null,
): void {
  settler = fn;
}

function isTodoState(value: unknown): value is TodoState {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<TodoState>;
  return v.schemaVersion === 1 && Array.isArray(v.items);
}

export function defaultTodos(): TodoState {
  return defaultTodoState();
}

export function loadTodos(): TodoState {
  return loadJson<TodoState>(KEY, defaultTodos(), isTodoState);
}

export function saveTodos(state: TodoState): void {
  saveJson(KEY, { schemaVersion: 1, items: state.items } satisfies TodoState);
  // 左键信息板/其他视图监听这个事件刷新；Node 单测没有 document
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("reminders-changed"));
  }
}

function clampImportance(n: number): Importance {
  return Math.min(3, Math.max(1, Math.round(n))) as Importance;
}

function clampDifficulty(n: number): Difficulty {
  return Math.min(3, Math.max(1, Math.round(n))) as Difficulty;
}

function localDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function createTodo(input: CreateTodoInput, now = Date.now()): Todo {
  const title = (input.title ?? "").trim();
  if (!title) throw new Error("待办标题不能为空");
  if (input.type === "periodic" && !input.repeat) throw new Error("周期待办必须有重复规则");

  const repeat = input.repeat ? { ...input.repeat } : undefined;
  if (repeat?.kind === "every_n_days" && !repeat.anchorDate) {
    repeat.anchorDate = localDateStr(new Date(now));
  }

  const state = loadTodos();
  const existingOrders = state.items.map((t, i) => t.sortOrder ?? i);
  const sortOrder =
    input.sortOrder ?? (existingOrders.length ? Math.max(...existingOrders) + 1 : 0);
  const todo: Todo = {
    id: `todo_${now}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    note: (input.note ?? "").trim() || undefined,
    type: input.type,
    importance: clampImportance(input.importance),
    difficulty: clampDifficulty(input.difficulty),
    repeat,
    remindAt: input.type === "single" ? input.remindAt : undefined,
    status: "active",
    createdAt: now,
    pinned: !!input.pinned,
    sortOrder,
    streak: 0,
    bestStreak: 0,
    totalCompletions: 0,
  };

  if (input.type === "periodic" && repeat) {
    todo.dueAt = firstDue(repeat, now);
    todo.nextDueAt = firstDue(repeat, todo.dueAt);
  }

  state.items.push(todo);
  saveTodos(state);
  return todo;
}

export function getTodo(id: string): Todo | undefined {
  return loadTodos().items.find((t) => t.id === id);
}

export function updateTodo(id: string, patch: Partial<Todo>): Todo {
  const state = loadTodos();
  const idx = state.items.findIndex((t) => t.id === id);
  if (idx < 0) throw new Error(`待办不存在：${id}`);
  const current = state.items[idx];
  const next: Todo = { ...current, ...patch, id: current.id };

  // 改重复规则时重算当前期/下一期，避免旧 dueAt 留着
  if (patch.repeat && next.type === "periodic") {
    next.dueAt = firstDue(patch.repeat, Date.now());
    next.nextDueAt = firstDue(patch.repeat, next.dueAt);
  }
  if (patch.type && patch.type !== "periodic") {
    next.dueAt = undefined;
    next.nextDueAt = undefined;
  }

  state.items[idx] = next;
  saveTodos(state);
  return next;
}

export function deleteTodo(id: string): void {
  const state = loadTodos();
  state.items = state.items.filter((t) => t.id !== id);
  saveTodos(state);
}

/** 置顶优先，其次手动排序，最后按到期/创建时间兜底 */
function activeOrder(a: Todo, b: Todo): number {
  const pinned = Number(!!b.pinned) - Number(!!a.pinned);
  if (pinned !== 0) return pinned;
  const ao = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const bo = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
  if (ao !== bo) return ao - bo;
  const ad = a.dueAt ?? Number.MAX_SAFE_INTEGER;
  const bd = b.dueAt ?? Number.MAX_SAFE_INTEGER;
  if (ad !== bd) return ad - bd;
  return a.createdAt - b.createdAt;
}

export function toggleTodoPin(id: string): void {
  const state = loadTodos();
  const todo = state.items.find((t) => t.id === id);
  if (!todo) return;
  todo.pinned = !todo.pinned;
  const active = state.items.filter((t) => t.status === "active");
  const orders = active.map((t, i) => t.sortOrder ?? i);
  todo.sortOrder = todo.pinned
    ? (orders.length ? Math.min(...orders) - 1 : 0)
    : (orders.length ? Math.max(...orders) + 1 : 0);
  saveTodos(state);
}

/** 在同一置顶分组内上移/下移一格 */
export function moveTodo(id: string, direction: -1 | 1): boolean {
  const state = loadTodos();
  const todo = state.items.find((t) => t.id === id);
  if (!todo || todo.status !== "active") return false;
  const group = state.items
    .filter((t) => t.status === "active" && !!t.pinned === !!todo.pinned)
    .sort(activeOrder);
  group.forEach((t, i) => {
    t.sortOrder = i;
  });
  const idx = group.findIndex((t) => t.id === id);
  const swap = idx + direction;
  if (idx < 0 || swap < 0 || swap >= group.length) return false;
  const a = group[idx].sortOrder ?? 0;
  const b = group[swap].sortOrder ?? 0;
  group[idx].sortOrder = b;
  group[swap].sortOrder = a;
  saveTodos(state);
  return true;
}

export function completeTodo(id: string, now = Date.now()): CompletionResult {
  const state = loadTodos();
  const idx = state.items.findIndex((t) => t.id === id);
  if (idx < 0) throw new Error(`待办不存在：${id}`);
  const todo = state.items[idx];
  if (todo.status !== "active") throw new Error("这条待办已经完成或归档");

  // 用户可能在午夜后、调度器下一次 tick 之前点完成：
  // 先把周期任务推进到当前期，避免把今天这一期跳过。
  if (todo.type === "periodic") {
    const occ = occurrenceFor(todo, now);
    if (occ && todo.dueAt != null && occ.dueAt > todo.dueAt) {
      todo.dueAt = occ.dueAt;
      todo.nextDueAt = occ.nextDueAt;
      todo.streak = 0;
    }
  }

  const late = todo.type === "periodic" && todo.dueAt != null && now > todo.dueAt;
  todo.completedAt = now;
  todo.lastCompletedAt = now;
  todo.totalCompletions += 1;
  todo.lateCompleted = late;
  todo.snoozedUntil = undefined;

  if (todo.type === "single") {
    todo.status = "done";
    todo.streak += 1;
  } else if (todo.type === "infinite") {
    todo.status = "active";
    todo.streak += 1;
  } else {
    todo.completedForDueAt = todo.dueAt;
    todo.streak = late ? 0 : todo.streak + 1;
    const next = advancePeriodic(todo, now);
    todo.dueAt = next.dueAt;
    todo.nextDueAt = next.nextDueAt;
    todo.status = "active";
  }
  todo.bestStreak = Math.max(todo.bestStreak, todo.streak);

  state.items[idx] = todo;
  saveTodos(state);

  const base = settler?.(todo, now) ?? {
    coins: 0,
    exp: 0,
    affection: 0,
    late,
    levelUps: 0,
    levelUpLines: [],
  };
  return { ...base, todo };
}

function sameLocalDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function listTodos(scope: "today" | "all" | "done", now = Date.now()): Todo[] {
  const items = loadTodos().items;
  if (scope === "done") {
    return items
      .filter((t) => t.status === "done")
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  }
  if (scope === "all") {
    return items.filter((t) => t.status === "active").sort(activeOrder);
  }
  return items
    .filter((t) => {
      if (t.status !== "active") return false;
      if (t.type !== "periodic") return true;
      if (t.dueAt == null) return false;
      const endOfToday = new Date(now);
      endOfToday.setHours(23, 59, 59, 999);
      return t.dueAt <= endOfToday.getTime();
    })
    .sort(activeOrder);
}

export function exportTodos(): string {
  return JSON.stringify(loadTodos(), null, 2);
}

export function importTodos(raw: string): TodoState {
  const parsed: unknown = JSON.parse(raw);
  if (!isTodoState(parsed)) throw new Error("待办数据格式不正确");
  saveTodos(parsed);
  return parsed;
}
