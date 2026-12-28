/**
 * 进度存储：好感度 / 等级经验 / 金币 / 统计。
 * 纯逻辑 + localStorage，不依赖 DOM。
 */

import { loadJson, saveJson } from "../shared/storage";
import { applyExp, normalizeTitle } from "./Level";
import {
  AFFECTION_MAX,
  AFFECTION_MIN,
  DECAY_PER_DAY,
  DECAY_START_DAYS,
  INTERACTION_DAILY_CAP,
  INTERACTION_GAIN,
  defaultProgress,
  localDateStr,
  type ProgressState,
} from "./ProgressTypes";

const KEY = "petra.progress.v1";
const DAY_MS = 86_400_000;

function isProgressState(value: unknown): value is ProgressState {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ProgressState>;
  return (
    v.schemaVersion === 1 &&
    !!v.affection &&
    !!v.level &&
    !!v.coins &&
    !!v.stats
  );
}

export function loadProgress(): ProgressState {
  return loadJson<ProgressState>(KEY, defaultProgress(), isProgressState);
}

export function saveProgress(state: ProgressState): void {
  saveJson(KEY, state);
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("progress-changed"));
  }
}

export function resetProgress(now = Date.now()): ProgressState {
  const state = defaultProgress(now);
  saveProgress(state);
  return state;
}

function mutate(fn: (state: ProgressState) => void): ProgressState {
  const state = loadProgress();
  fn(state);
  saveProgress(state);
  return state;
}

function clampAffection(value: number): number {
  return Math.min(AFFECTION_MAX, Math.max(AFFECTION_MIN, Math.round(value * 10) / 10));
}

export function addCoins(n: number): ProgressState {
  const amount = Math.max(0, Math.round(n));
  return mutate((s) => {
    s.coins.balance += amount;
    s.coins.totalEarned += amount;
  });
}

export function spendCoins(n: number): boolean {
  const amount = Math.max(0, Math.round(n));
  const state = loadProgress();
  if (state.coins.balance < amount) return false;
  state.coins.balance -= amount;
  state.coins.totalSpent += amount;
  saveProgress(state);
  return true;
}

export function addAffection(n: number): ProgressState {
  return mutate((s) => {
    s.affection.value = clampAffection(s.affection.value + n);
  });
}

/** 聊天/摸头：+0.5/次，每日最多 +2；同时刷新“最后互动时间” */
export function recordInteraction(now = Date.now()): ProgressState {
  return mutate((s) => {
    const today = localDateStr(new Date(now));
    if (s.affection.dailyGainDate !== today) {
      s.affection.dailyGainDate = today;
      s.affection.dailyGain = 0;
    }
    if (s.affection.dailyGain < INTERACTION_DAILY_CAP) {
      s.affection.dailyGain = Math.min(
        INTERACTION_DAILY_CAP,
        s.affection.dailyGain + INTERACTION_GAIN,
      );
      s.affection.value = clampAffection(s.affection.value + INTERACTION_GAIN);
    }
    s.affection.lastInteractionAt = now;
  });
}

/**
 * 自然衰减：连续 7 天完全没互动，第 8 天起每天 -0.5，最低 40。
 * 同一天只结算一次；不互动但打开应用不算“互动”。
 */
export function decayAffection(now = Date.now()): ProgressState {
  const state = loadProgress();
  const today = localDateStr(new Date(now));
  if (state.affection.lastDecayDate === today) return state;

  const days = Math.floor((now - state.affection.lastInteractionAt) / DAY_MS);
  if (days <= DECAY_START_DAYS) return state;

  const amount = (days - DECAY_START_DAYS) * DECAY_PER_DAY;
  state.affection.value = clampAffection(state.affection.value - amount);
  state.affection.lastDecayDate = today;
  saveProgress(state);
  return state;
}

export function addExp(gain: number): { level: number; exp: number; gained: number } {
  const state = loadProgress();
  const result = applyExp(state.level.level, state.level.exp, gain);
  state.level.level = result.level;
  state.level.exp = result.exp;
  saveProgress(state);
  return result;
}

export function setTitle(title: string): ProgressState {
  return mutate((s) => {
    s.level.title = normalizeTitle(title);
  });
}

export function recordCompletion(now = Date.now()): ProgressState {
  return mutate((s) => {
    const today = localDateStr(new Date(now));
    if (s.stats.completedDate !== today) {
      s.stats.completedDate = today;
      s.stats.completedToday = 0;
    }
    s.stats.completedTotal += 1;
    s.stats.completedToday += 1;
  });
}

export function exportProgress(): string {
  return JSON.stringify(loadProgress(), null, 2);
}

export function importProgress(raw: string): ProgressState {
  const parsed: unknown = JSON.parse(raw);
  if (!isProgressState(parsed)) throw new Error("进度数据格式不正确");
  saveProgress(parsed);
  return parsed;
}
