const assert = require("assert");
const rec = require("./build/features/todo/Recurrence.js");
const store = require("./build/features/todo/TodoStore.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

const ts = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

function reset() {
  clearMemoryStorage();
  store.setCompletionSettler(null);
}

function testRecurrence() {
  const daily = { kind: "daily", time: "09:00" };
  assert.strictEqual(rec.firstDue(daily, ts(2026, 1, 1, 8)), ts(2026, 1, 1, 9), "每日：当天");
  assert.strictEqual(rec.firstDue(daily, ts(2026, 1, 1, 10)), ts(2026, 1, 2, 9), "每日：次日");

  const weekly = { kind: "weekly", weekday: 1, time: "09:00" };
  assert.strictEqual(rec.firstDue(weekly, ts(2026, 1, 6, 8)), ts(2026, 1, 12, 9), "每周：下周一");

  const monthly = { kind: "monthly", dayOfMonth: 31, time: "09:00" };
  assert.strictEqual(rec.firstDue(monthly, ts(2026, 2, 1, 0)), ts(2026, 2, 28, 9), "每月 31：短月取最后一天");

  const yearly = { kind: "yearly", month: 2, day: 29, time: "09:00" };
  assert.strictEqual(rec.firstDue(yearly, ts(2025, 3, 1, 0)), ts(2026, 2, 28, 9), "每年 2/29：平年 2/28");
  assert.strictEqual(rec.firstDue(yearly, ts(2024, 1, 1, 0)), ts(2024, 2, 29, 9), "每年 2/29：闰年");

  const every = { kind: "every_n_days", n: 3, time: "09:00", anchorDate: "2026-01-01" };
  assert.strictEqual(rec.firstDue(every, ts(2026, 1, 2, 8)), ts(2026, 1, 4, 9), "每 3 天：锚点");
  assert.strictEqual(rec.firstDue(every, ts(2026, 1, 4, 10)), ts(2026, 1, 7, 9), "每 3 天：跳过已过");

  const todo = {
    repeat: monthly,
    dueAt: ts(2026, 1, 31, 9),
    nextDueAt: ts(2026, 2, 28, 9),
  };
  assert.strictEqual(rec.lateDeadline(todo), ts(2026, 2, 7, 9), "每月迟交窗口封顶 7 天");
}

function testStore() {
  reset();
  const now = ts(2026, 1, 1, 8);

  const single = store.createTodo(
    { title: "买菜", type: "single", importance: 1, difficulty: 1 },
    now,
  );
  assert.strictEqual(single.status, "active");
  assert.strictEqual(store.listTodos("today", now).length, 1, "今日列表含单次");
  const done = store.completeTodo(single.id, now + 1000);
  assert.strictEqual(done.todo.status, "done");
  assert.strictEqual(done.todo.totalCompletions, 1);
  assert.strictEqual(store.listTodos("done", now).length, 1, "已完成列表");

  const inf = store.createTodo(
    { title: "喝水", type: "infinite", importance: 1, difficulty: 1 },
    now,
  );
  store.completeTodo(inf.id, now + 1000);
  const inf2 = store.completeTodo(inf.id, now + 2000);
  assert.strictEqual(inf2.todo.status, "active", "无限完成后仍在列表");
  assert.strictEqual(inf2.todo.totalCompletions, 2);

  const daily = store.createTodo(
    {
      title: "背单词",
      type: "periodic",
      importance: 2,
      difficulty: 2,
      repeat: { kind: "daily", time: "09:00" },
    },
    now,
  );
  assert.strictEqual(daily.dueAt, ts(2026, 1, 1, 9), "周期首次到期");
  const late = store.completeTodo(daily.id, ts(2026, 1, 1, 9, 30));
  assert.strictEqual(late.late, true, "迟交标记");
  assert.strictEqual(late.todo.completedForDueAt, ts(2026, 1, 1, 9));
  assert.strictEqual(late.todo.dueAt, ts(2026, 1, 2, 9), "推进到下一期");
  assert.strictEqual(late.todo.nextDueAt, ts(2026, 1, 3, 9), "下一期开始");
  assert.strictEqual(late.todo.streak, 0, "迟交不延长连续");

  const onTime = store.createTodo(
    {
      title: "早起",
      type: "periodic",
      importance: 2,
      difficulty: 2,
      repeat: { kind: "daily", time: "08:00" },
    },
    ts(2026, 1, 1, 6),
  );
  const ok = store.completeTodo(onTime.id, ts(2026, 1, 1, 7, 30));
  assert.strictEqual(ok.late, false);
  assert.strictEqual(ok.todo.streak, 1);

  store.setCompletionSettler(() => ({
    coins: 42,
    exp: 33,
    affection: 2,
    late: false,
    levelUps: 0,
    levelUpLines: [],
  }));
  const settled = store.completeTodo(inf.id, now + 3000);
  assert.strictEqual(settled.coins, 42, "结算器接管");
  store.setCompletionSettler(null);

  const raw = store.exportTodos();
  reset();
  store.importTodos(raw);
  assert.ok(store.getTodo(single.id), "导出/导入保留数据");

  const updated = store.updateTodo(daily.id, {
    repeat: { kind: "weekly", weekday: 5, time: "18:00" },
  });
  assert.strictEqual(new Date(updated.dueAt).getHours(), 18, "改规则重算到期");

  // 周期翻页：过了当天 24:00 就显示下一期，不挂昨天
  const occ = rec.occurrenceFor(
    { repeat: { kind: "daily", time: "09:00" }, dueAt: ts(2026, 1, 1, 9), nextDueAt: ts(2026, 1, 2, 9) },
    ts(2026, 1, 2, 0, 30),
  );
  assert.strictEqual(occ.dueAt, ts(2026, 1, 2, 9), "午夜后进入新一期");
  assert.strictEqual(occ.nextDueAt, ts(2026, 1, 3, 9));

  // 手动置顶 / 排序
  reset();
  const a = store.createTodo({ title: "A", type: "single", importance: 1, difficulty: 1 }, now);
  const b = store.createTodo({ title: "B", type: "single", importance: 1, difficulty: 1 }, now + 1);
  store.toggleTodoPin(b.id);
  assert.strictEqual(store.listTodos("all", now + 2)[0].id, b.id, "置顶排最前");
  store.moveTodo(b.id, 1);
  store.moveTodo(a.id, -1);
  assert.strictEqual(store.listTodos("all", now + 2).length, 2, "排序仍完整");
}

try {
  testRecurrence();
  testStore();
  console.log("todo-logic: pass");
} catch (e) {
  console.error(e);
  process.exit(1);
}
