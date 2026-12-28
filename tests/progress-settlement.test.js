const assert = require("assert");
const store = require("./build/features/todo/TodoStore.js");
const progress = require("./build/features/progress/ProgressStore.js");
const settlement = require("./build/features/progress/Settlement.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

const ts = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

function reset() {
  clearMemoryStorage();
  progress.resetProgress(ts(2026, 1, 1, 10));
  settlement.installProgressSettlement();
}

// 单次 3×3：90 金币 / 72 经验 / +5 好感
{
  reset();
  const todo = store.createTodo(
    { title: "交报告", type: "single", importance: 3, difficulty: 3 },
    ts(2026, 1, 1, 10),
  );
  const r = store.completeTodo(todo.id, ts(2026, 1, 1, 11));
  assert.strictEqual(r.coins, 90);
  assert.strictEqual(r.exp, 72);
  assert.strictEqual(r.affection, 5);
  assert.strictEqual(r.late, false);
  const p = progress.loadProgress();
  assert.strictEqual(p.coins.balance, 190);
  assert.strictEqual(p.affection.value, 65);
  assert.strictEqual(p.stats.completedTotal, 1);
}

// 无限 3×3：27 / 22 / +0.5
{
  reset();
  const todo = store.createTodo(
    { title: "喝水", type: "infinite", importance: 3, difficulty: 3 },
    ts(2026, 1, 1, 10),
  );
  const r = store.completeTodo(todo.id, ts(2026, 1, 1, 10, 1));
  assert.strictEqual(r.coins, 27);
  assert.strictEqual(r.exp, 22);
  assert.strictEqual(r.affection, 0.5);
  assert.strictEqual(progress.loadProgress().affection.value, 60.5);
}

// 周期迟交：7 折
{
  reset();
  const todo = store.createTodo(
    {
      title: "晨跑",
      type: "periodic",
      importance: 3,
      difficulty: 3,
      repeat: { kind: "daily", time: "09:00" },
    },
    ts(2026, 1, 2, 8),
  );
  const r = store.completeTodo(todo.id, ts(2026, 1, 2, 10));
  assert.strictEqual(r.late, true);
  assert.strictEqual(r.coins, 63);
  assert.strictEqual(r.exp, 50);
  assert.strictEqual(r.affection, 5);
}

// 升级：经验溢出 + 台词
{
  reset();
  const p = progress.loadProgress();
  p.level.exp = 90;
  progress.saveProgress(p);

  const todo = store.createTodo(
    { title: "难事", type: "single", importance: 3, difficulty: 3 },
    ts(2026, 1, 1, 10),
  );
  const r = store.completeTodo(todo.id, ts(2026, 1, 1, 10, 1));
  assert.strictEqual(r.levelUps, 1, "升 1 级");
  assert.strictEqual(r.levelUpLines.length, 1);
  assert.strictEqual(progress.loadProgress().level.level, 2);
  assert.strictEqual(progress.loadProgress().level.exp, 62);
}

console.log("progress-settlement: pass");
