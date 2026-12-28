/**
 * 奖励公式：金币 / 经验 / 好感 / 过期扣分。
 * 纯函数，单测见 tests/progress-logic.test.js。
 */

import type { Difficulty, Importance, TaskType } from "../todo/TodoTypes";

/** 基础金币 = 10 × 重要度 × 难易度 */
export function baseCoins(importance: Importance, difficulty: Difficulty): number {
  return 10 * importance * difficulty;
}

/**
 * 金币：
 *  - 单次/周期：基础金币
 *  - 无限：基础金币 × infiniteMult（默认 0.3）
 *  - 迟交（仅周期）：再 × 0.7
 */
export function calcCoins(
  importance: Importance,
  difficulty: Difficulty,
  type: TaskType,
  late: boolean,
  infiniteMult = 0.3,
): number {
  const base = baseCoins(importance, difficulty);
  const typeMult = type === "infinite" ? Math.min(1, Math.max(0.1, infiniteMult)) : 1;
  const lateMult = late ? 0.7 : 1;
  return Math.max(1, Math.round(base * typeMult * lateMult));
}

/** 经验 = 金币 × 0.8 */
export function calcExp(
  importance: Importance,
  difficulty: Difficulty,
  type: TaskType,
  late: boolean,
  infiniteMult = 0.3,
): number {
  return Math.max(1, Math.round(calcCoins(importance, difficulty, type, late, infiniteMult) * 0.8));
}

const AFFECTION_GAIN = [1, 1, 2, 2, 3, 3, 4, 4, 5];
const AFFECTION_PENALTY = [1, 1, 1, 2, 2, 2, 3, 3, 3];

/** 完成好感：无限固定 +0.5；单次/周期按 重要度×难易度 查表 */
export function calcAffection(
  importance: Importance,
  difficulty: Difficulty,
  type: TaskType,
): number {
  if (type === "infinite") return 0.5;
  const idx = Math.min(9, Math.max(1, importance * difficulty)) - 1;
  return AFFECTION_GAIN[idx];
}

/** 周期任务错过当期：按 重要度×难易度 查表，扣 1–3 */
export function calcPenalty(importance: Importance, difficulty: Difficulty): number {
  const idx = Math.min(9, Math.max(1, importance * difficulty)) - 1;
  return AFFECTION_PENALTY[idx];
}
