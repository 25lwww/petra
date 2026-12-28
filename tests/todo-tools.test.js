const assert = require("assert");
const tools = require("./build/features/todo/TodoTools.js");
const store = require("./build/features/todo/TodoStore.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

const ctx = {
  addBubble: () => ({}),
  confirm: async () => true,
  say: () => {},
  react: () => {},
};

async function main() {
  clearMemoryStorage();

  const created = await tools.todoToolHandlers.add_todo(
    {
      title: "交报告",
      type: "single",
      importance: 3,
      difficulty: 2,
      remind_at: new Date(Date.now() + 3600000).toISOString(),
    },
    ctx,
  );
  assert.ok(created.includes("已创建"), created);
  assert.strictEqual(store.listTodos("all").length, 1);

  const listed = tools.todoToolHandlers.list_todos({ scope: "all" }, ctx);
  assert.ok(listed.includes("交报告"), listed);

  const completed = tools.todoToolHandlers.complete_todo({ query: "交报告" }, ctx);
  assert.ok(completed.includes("完成"), completed);

  const created2 = await tools.todoToolHandlers.add_todo(
    { title: "背单词", type: "periodic", importance: 2, difficulty: 2, repeat: { kind: "daily", time: "09:00" } },
    ctx,
  );
  assert.ok(created2.includes("已创建"), created2);

  const snoozed = tools.todoToolHandlers.snooze_todo({ query: "背单词", minutes: 10 }, ctx);
  assert.ok(snoozed.includes("稍后"), snoozed);

  const deleted = await tools.todoToolHandlers.delete_todo({ query: "背单词" }, ctx);
  assert.ok(deleted.includes("已删除"), deleted);
  assert.strictEqual(store.listTodos("all").length, 0);

  assert.ok(tools.todoToolSpecs.add_todo.required.includes("title"));
  assert.ok(tools.todoProactiveContext().includes("交报告") === false); // 已完成，不在今日 active 列表

  // 0.3.6：功能工具要注册进 toolRuntime 的动态工具表，聊天参数校验才能识别
  const rt = require("./build/assistant/toolRuntime.js");
  for (const [name, spec] of Object.entries(tools.todoToolSpecs)) {
    rt.registerToolSpec(name, spec);
  }
  assert.ok(rt.toolNames().includes("add_todo"));
  assert.strictEqual(rt.validateToolArgs("add_todo", {}).ok, false);
  assert.strictEqual(rt.validateToolArgs("add_todo", { title: "测试" }).ok, true);
  const truncated = rt.truncateToolResult("add_todo", "x".repeat(700));
  assert.ok(truncated.includes("省略"), truncated);
  assert.ok(truncated.length < 700);

  console.log("todo-tools: pass");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
