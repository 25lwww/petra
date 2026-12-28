const assert = require("assert");
const reg = require("./build/app/featureRegistry.js");

async function main() {
  reg.resetFeatures();
  let initCount = 0;

  reg.registerFeature({
    id: "demo",
    tools: [{ type: "function", function: { name: "demo_tool" } }],
    toolSpecs: { demo_tool: { required: ["x"] } },
    handlers: { demo_tool: async (args) => `ok:${args.x}` },
    panel: { id: "demo", label: "演示", order: 1, render: () => ({}) },
    menuItems: [{ id: "open-demo", label: "演示", onClick: () => {} }],
    proactiveContext: () => "今日待办：1 条",
    init: () => {
      initCount += 1;
    },
  });
  reg.registerFeature({
    id: "later",
    panel: { id: "later", label: "稍后", order: 3, render: () => ({}) },
  });

  assert.strictEqual(reg.getRegisteredTools().length, 1, "工具数");
  assert.deepStrictEqual(reg.getRegisteredToolSpecs().demo_tool.required, ["x"]);
  assert.strictEqual(Object.keys(reg.getRegisteredToolHandlers())[0], "demo_tool");
  assert.deepStrictEqual(reg.getPanels().map((p) => p.id), ["demo", "later"], "面板按 order 排序");
  assert.strictEqual(reg.getMenuItems()[0].id, "open-demo");
  assert.ok(reg.getProactiveContext().includes("今日待办"), "主动上下文");

  await reg.initFeatures();
  await reg.initFeatures();
  assert.strictEqual(initCount, 1, "init 只跑一次");

  assert.throws(() => reg.registerFeature({ id: "demo" }), /duplicate/, "重复 id 抛错");
  assert.deepStrictEqual(reg.getFeatureIds().sort(), ["demo", "later"]);

  console.log("feature-registry: pass");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
