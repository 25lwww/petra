/**
 * 待办类型与默认值。纯类型文件，不依赖 DOM / Tauri。
 */

export type TaskType = "single" | "infinite" | "periodic";
export type Importance = 1 | 2 | 3;
export type Difficulty = 1 | 2 | 3;
export type RepeatKind = "daily" | "weekly" | "monthly" | "yearly" | "every_n_days";

export interface RepeatRule {
  kind: RepeatKind;
  /** "HH:mm" */
  time: string;
  /** 1=Mon .. 7=Sun */
  weekday?: number;
  /** 1..31 */
  dayOfMonth?: number;
  /** 1..12 */
  month?: number;
  /** 1..31 */
  day?: number;
  /** every_n_days 的 N */
  n?: number;
  /** every_n_days 的起始日 "YYYY-MM-DD" */
  anchorDate?: string;
}

export interface Todo {
  id: string;
  title: string;
  note?: string;
  type: TaskType;
  importance: Importance;
  difficulty: Difficulty;
  repeat?: RepeatRule;
  /** 单次任务可选的“提醒我”，不是截止 */
  remindAt?: number;
  /** 周期任务当前这一期的截止 */
  dueAt?: number;
  /** 周期任务下一期的开始 */
  nextDueAt?: number;
  status: "active" | "done" | "missed" | "archived";
  createdAt: number;
  completedAt?: number;
  lastCompletedAt?: number;
  /** 单次任务“提醒我”已经提醒过的时间 */
  lastNotifiedAt?: number;
  /** 周期任务当前这一期已经提醒过（存 dueAt） */
  lastNotifiedForDueAt?: number;
  /** 周期任务当前这一期已经发过提前提醒（存 dueAt） */
  preNotifiedForDueAt?: number;
  /** 周期任务当前这一期已经发过第二次提前提醒（存 dueAt） */
  preNotified2ForDueAt?: number;
  /** 已经扣过好感的期次（存 dueAt），用于幂等 */
  penaltyForDueAt?: number;
  /** 已经完成的是哪一期（存 dueAt） */
  completedForDueAt?: number;
  lateCompleted?: boolean;
  /** 当天内的稍后提醒到点时间 */
  snoozedUntil?: number;
  /** 手动置顶：置顶任务排在前面 */
  pinned?: boolean;
  /** 手动排序：越小越靠前；新任务追加到末尾 */
  sortOrder?: number;
  streak: number;
  bestStreak: number;
  totalCompletions: number;
}

export interface TodoState {
  schemaVersion: 1;
  items: Todo[];
}

export interface CreateTodoInput {
  title: string;
  note?: string;
  type: TaskType;
  importance: Importance;
  difficulty: Difficulty;
  repeat?: RepeatRule;
  remindAt?: number;
  pinned?: boolean;
  sortOrder?: number;
}

export interface CompletionResult {
  todo: Todo;
  coins: number;
  exp: number;
  affection: number;
  late: boolean;
  levelUps: number;
  levelUpLines: string[];
}

export interface ReconcileResult {
  due: number;
  missed: number;
  penaltyApplied: number;
}

export function defaultTodoState(): TodoState {
  return { schemaVersion: 1, items: [] };
}
