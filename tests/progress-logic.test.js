const assert = require("assert");
const rewards = require("./build/features/progress/Rewards.js");
const level = require("./build/features/progress/Level.js");
const progress = require("./build/features/progress/ProgressStore.js");
const types = require("./build/features/progress/ProgressTypes.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

const ts = (y, m, d, h = 10, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();
const DAY = 86_400_000;

clearMemoryStorage();

// 奖励表
assert.strictEqual(rewards.calcCoins(3, 3, "periodic", false), 90);
assert.strictEqual(rewards.calcExp(3, 3, "periodic", false), 72);
assert.strictEqual(rewards.calcAffection(3, 3, "periodic"), 5);
assert.strictEqual(rewards.calcCoins(3, 3, "infinite", false), 27, "无限 ×0.3");
assert.strictEqual(rewards.calcExp(3, 3, "infinite", false), 22);
assert.strictEqual(rewards.calcAffection(3, 3, "infinite"), 0.5, "无限好感固定 +0.5");
assert.strictEqual(rewards.calcCoins(3, 3, "periodic", true), 63, "迟交 7 折");
assert.strictEqual(rewards.calcExp(3, 3, "periodic", true), 50);
assert.strictEqual(rewards.calcPenalty(3, 3), 3);
assert.strictEqual(rewards.calcPenalty(1, 1), 1);
assert.strictEqual(rewards.calcPenalty(2, 2), 2);

// 等级
assert.strictEqual(level.expToNext(1), 100);
assert.strictEqual(level.expToNext(2), 283);
assert.deepStrictEqual(level.applyExp(1, 0, 100), { level: 2, exp: 0, gained: 1 });
assert.deepStrictEqual(level.applyExp(1, 0, 383), { level: 3, exp: 0, gained: 2 });
assert.deepStrictEqual(level.applyExp(1, 0, 382), { level: 2, exp: 282, gained: 1 });
assert.strictEqual(level.formatLevel("帕清姬", 100), "帕清姬 Lv.100");
assert.strictEqual(level.formatLevel("   ", 3), "Petra Lv.3");
assert.ok(level.levelUpLine(12, "帕清姬").includes("帕清姬"));

// 金币
const t0 = ts(2026, 1, 1, 10);
let p = progress.resetProgress(t0);
assert.strictEqual(p.coins.balance, 100);
p = progress.addCoins(50);
assert.strictEqual(p.coins.balance, 150);
assert.strictEqual(progress.spendCoins(30), true);
assert.strictEqual(progress.loadProgress().coins.balance, 120);
assert.strictEqual(progress.spendCoins(1000), false, "余额不足");
assert.strictEqual(progress.loadProgress().coins.balance, 120);

// 好感上下限
progress.resetProgress(t0);
progress.addAffection(-1000);
assert.strictEqual(progress.loadProgress().affection.value, types.AFFECTION_MIN);
progress.addAffection(1000);
assert.strictEqual(progress.loadProgress().affection.value, types.AFFECTION_MAX);

// 互动每日 +2 上限
progress.resetProgress(t0);
for (let i = 0; i < 6; i += 1) progress.recordInteraction(t0 + i * 1000);
const afterInteractions = progress.loadProgress();
assert.strictEqual(afterInteractions.affection.dailyGain, 2, "每日互动上限");
assert.strictEqual(afterInteractions.affection.value, 62, "60 + 2");

// 自然衰减：7 天不扣，第 8 天扣 0.5，下限 40
progress.resetProgress(t0);
{
  const s = progress.loadProgress();
  s.affection.lastInteractionAt = t0 - 8 * DAY;
  s.affection.lastDecayDate = "2000-01-01";
  progress.saveProgress(s);
}
progress.decayAffection(t0);
assert.strictEqual(progress.loadProgress().affection.value, 59.5, "第 8 天 -0.5");

// 完成统计
progress.resetProgress(t0);
progress.recordCompletion(t0);
progress.recordCompletion(t0 + 1000);
assert.strictEqual(progress.loadProgress().stats.completedTotal, 2);
assert.strictEqual(progress.loadProgress().stats.completedToday, 2);

// 称号
progress.setTitle("帕清姬");
assert.strictEqual(progress.loadProgress().level.title, "帕清姬");

console.log("progress-logic: pass");
