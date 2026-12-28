/**
 * 完成待办 → 金币/经验/好感/统计/升级 的结算器。
 * TodoStore.completeTodo 只负责状态推进，这里通过 setCompletionSettler 接管奖励。
 */

import { setCompletionSettler } from "../todo/TodoStore";
import type { CompletionResult } from "../todo/TodoTypes";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import { calcAffection, calcCoins, calcExp } from "./Rewards";
import { levelUpLine } from "./Level";
import {
  addAffection,
  addCoins,
  addExp,
  loadProgress,
  recordCompletion,
} from "./ProgressStore";

export function installProgressSettlement(): void {
  setCompletionSettler((todo, now): Omit<CompletionResult, "todo"> => {
    const settings = loadFeatureSettings();
    const late = todo.lateCompleted === true;
    const mult = settings.infiniteRewardMultiplier;

    const coins = calcCoins(todo.importance, todo.difficulty, todo.type, late, mult);
    const exp = calcExp(todo.importance, todo.difficulty, todo.type, late, mult);
    const affection = calcAffection(todo.importance, todo.difficulty, todo.type);

    addCoins(coins);
    const levelResult = addExp(exp);
    addAffection(affection);
    recordCompletion(now);

    const title = loadProgress().level.title;
    const levelUpLines: string[] = [];
    for (let i = 0; i < levelResult.gained; i += 1) {
      levelUpLines.push(levelUpLine(levelResult.level - i, title));
    }

    return {
      coins,
      exp,
      affection,
      late,
      levelUps: levelResult.gained,
      levelUpLines,
    };
  });
}
