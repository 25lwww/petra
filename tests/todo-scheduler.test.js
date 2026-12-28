const assert = require("assert");
const sched = require("./build/features/todo/TodoScheduler.js");
const store = require("./build/features/todo/TodoStore.js");
const settings = require("./build/features/settings/FeatureSettings.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

const ts = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

function run(now, quiet = false) {
  const events = { due: [], overdue: [], summary: [] };
  const deps = {
    now: () => now,
    isQuietHours: () => quiet,
    onDue: (todo, kind) => events.due.push({ kind, title: todo.title }),
    onOverdue: (todo, dueAt) => events.overdue.push({ title: todo.title, dueAt }),
    onSummary: (count) => events.summary.push(count),
  };
  const result = sched.reconcileTodos(now, deps);
  return { events, result };
}

function reset() {
  clearMemoryStorage();
  sched.stopTodoScheduler();
  settings.applyPreset("gentle");
}

// 到期 + 只扣一次 + 升级催促
{
  reset();
  const todo = store.createTodo(
    {
      title: "背单词",
      type: "periodic",
      importance: 2,
      difficulty: 2,
      repeat: { kind: "daily", time: "09:00" },
    },
    ts(2026, 1, 1, 8),
  );

  let r = run(ts(2026, 1, 1, 8, 30));
  assert.strictEqual(r.events.due.length, 0, "未到期不提醒");
  assert.strictEqual(r.events.overdue.length, 0);

  r = run(ts(2026, 1, 1, 9, 0));
  assert.strictEqual(r.events.overdue.length, 1, "到期扣一次");
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["due"], "到期提醒一次");

  r = run(ts(2026, 1, 1, 9, 0));
  assert.strictEqual(r.events.overdue.length, 0, "同一期不重复扣");
  assert.strictEqual(r.events.due.length, 0, "同一期不重复提醒");

  r = run(ts(2026, 1, 1, 9, 30));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["escalate"], "30 分钟后升级一次");

  r = run(ts(2026, 1, 1, 10, 0));
  assert.strictEqual(r.events.due.length, 0, "温柔模式只催一次");

  const saved = store.getTodo(todo.id);
  assert.strictEqual(saved.penaltyForDueAt, ts(2026, 1, 1, 9), "扣分幂等标记");
  assert.strictEqual(saved.lastNotifiedForDueAt, ts(2026, 1, 1, 9), "提醒幂等标记");
}

// 提前提醒
{
  reset();
  settings.applyPreset("standard"); // 提前 15 分钟
  const todo = store.createTodo(
    {
      title: "开会",
      type: "periodic",
      importance: 3,
      difficulty: 2,
      repeat: { kind: "daily", time: "09:00" },
    },
    ts(2026, 1, 2, 8),
  );

  let r = run(ts(2026, 1, 2, 8, 44));
  assert.strictEqual(r.events.due.length, 0, "提前 15 分钟之前不提醒");
  r = run(ts(2026, 1, 2, 8, 45));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["pre"], "提前 15 分钟");
  r = run(ts(2026, 1, 2, 8, 46));
  assert.strictEqual(r.events.due.length, 0, "提前提醒不重复");
  r = run(ts(2026, 1, 2, 9, 0));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["due"], "到期提醒");
  assert.strictEqual(r.events.overdue.length, 1);
  assert.ok(store.getTodo(todo.id));
}

// 严格模式：两次提前提醒（30 分钟 + 10 分钟）
{
  reset();
  settings.applyPreset("strict");
  store.createTodo(
    {
      title: "重要会议",
      type: "periodic",
      importance: 3,
      difficulty: 2,
      repeat: { kind: "daily", time: "09:00" },
    },
    ts(2026, 1, 7, 8),
  );

  let r = run(ts(2026, 1, 7, 8, 29));
  assert.strictEqual(r.events.due.length, 0);
  r = run(ts(2026, 1, 7, 8, 30));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["pre"], "第一次提前 30 分钟");
  r = run(ts(2026, 1, 7, 8, 50));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["pre2"], "第二次提前 10 分钟");
  r = run(ts(2026, 1, 7, 9, 0));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["due"], "到期");
  assert.strictEqual(r.events.overdue.length, 1);
}

// 周期任务过夜：未完成直接进入新一期并断连，不挂昨天
{
  reset();
  const todo = store.createTodo(
    {
      title: "每日拉伸",
      type: "periodic",
      importance: 2,
      difficulty: 1,
      repeat: { kind: "daily", time: "09:00" },
    },
    ts(2026, 1, 6, 8),
  );
  run(ts(2026, 1, 6, 12));
  assert.strictEqual(store.getTodo(todo.id).dueAt, ts(2026, 1, 6, 9));
  run(ts(2026, 1, 7, 0, 30));
  const after = store.getTodo(todo.id);
  assert.strictEqual(after.dueAt, ts(2026, 1, 7, 9), "午夜后重置到第二天");
  assert.strictEqual(after.streak, 0, "未完成断连");
}

// 免打扰：期间静默，结束后汇总 + 补提醒
{
  reset();
  store.createTodo(
    {
      title: "吃药",
      type: "periodic",
      importance: 3,
      difficulty: 1,
      repeat: { kind: "daily", time: "23:30" },
    },
    ts(2026, 1, 3, 23, 0),
  );

  let r = run(ts(2026, 1, 3, 23, 30), true);
  assert.strictEqual(r.events.due.length, 0, "免打扰期间不提醒");
  assert.strictEqual(r.events.overdue.length, 0, "免打扰期间不扣分");

  r = run(ts(2026, 1, 4, 8, 0), false);
  assert.deepStrictEqual(r.events.summary, [1], "结束后汇总");
  assert.strictEqual(r.events.overdue.length, 1, "结束后补扣");
  // 新的一天：昨天那期已断连并重置为今天 23:30，不再补昨天的到期提醒
  assert.deepStrictEqual(r.events.due, [], "结束后不补昨天的提醒");
}

// 稍后 10 分钟
{
  reset();
  const todo = store.createTodo(
    {
      title: "回邮件",
      type: "periodic",
      importance: 2,
      difficulty: 1,
      repeat: { kind: "daily", time: "09:00" },
    },
    ts(2026, 1, 5, 8),
  );

  run(ts(2026, 1, 5, 9, 0));
  sched.snoozeTodo(todo.id, 10, ts(2026, 1, 5, 9, 0));
  let r = run(ts(2026, 1, 5, 9, 5));
  assert.strictEqual(r.events.due.length, 0, "稍后期间不提醒");
  assert.strictEqual(r.events.overdue.length, 0, "稍后期间不重复扣");
  r = run(ts(2026, 1, 5, 9, 11));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["due"], "稍后结束再提醒");
  assert.strictEqual(r.events.overdue.length, 0, "不重复扣");
}

// 单次的“提醒我”
{
  reset();
  store.createTodo(
    {
      title: "交报告",
      type: "single",
      importance: 3,
      difficulty: 2,
      remindAt: ts(2026, 1, 6, 10),
    },
    ts(2026, 1, 6, 8),
  );
  let r = run(ts(2026, 1, 6, 9, 59));
  assert.strictEqual(r.events.due.length, 0);
  r = run(ts(2026, 1, 6, 10, 0));
  assert.deepStrictEqual(r.events.due.map((e) => e.kind), ["due"]);
  r = run(ts(2026, 1, 6, 10, 1));
  assert.strictEqual(r.events.due.length, 0, "单次提醒只发一次");
}

console.log("todo-scheduler: pass");
