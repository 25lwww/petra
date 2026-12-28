/**
 * 进度：好感度 / 等级经验 / 金币 / 统计。三线独立。
 */

export interface AffectionState {
  value: number;
  lastInteractionAt: number;
  lastDecayDate: string;
  dailyGain: number;
  dailyGainDate: string;
}

export interface LevelState {
  level: number;
  exp: number;
  title: string;
}

export interface CoinState {
  balance: number;
  totalEarned: number;
  totalSpent: number;
}

export interface StatsState {
  completedTotal: number;
  completedToday: number;
  completedDate: string;
}

export interface ProgressState {
  schemaVersion: 1;
  affection: AffectionState;
  level: LevelState;
  coins: CoinState;
  stats: StatsState;
}

export const AFFECTION_MIN = 40;
export const AFFECTION_MAX = 100;
export const AFFECTION_START = 60;
export const INTERACTION_GAIN = 0.5;
export const INTERACTION_DAILY_CAP = 2;
export const DECAY_START_DAYS = 7;
export const DECAY_PER_DAY = 0.5;

export function localDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function defaultProgress(now = Date.now()): ProgressState {
  const today = localDateStr(new Date(now));
  return {
    schemaVersion: 1,
    affection: {
      value: AFFECTION_START,
      lastInteractionAt: now,
      lastDecayDate: today,
      dailyGain: 0,
      dailyGainDate: today,
    },
    level: { level: 1, exp: 0, title: "Petra" },
    coins: { balance: 100, totalEarned: 100, totalSpent: 0 },
    stats: { completedTotal: 0, completedToday: 0, completedDate: today },
  };
}
