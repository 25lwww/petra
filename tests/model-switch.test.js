/**
 * 快速切换 / 定时轮换纯逻辑测试。
 * 重点：默认 30 分钟、只轮换已导入模型、顺序/随机选择、单位转换、控制器不会把内置模型当目标。
 */
const assert = require("node:assert/strict");
const {
  DEFAULT_QUICK_SWITCH,
  normalizeQuickSwitchSettings,
  quickSwitchIntervalMs,
  stepQuickSwitchInterval,
  convertQuickSwitchUnit,
  nextImportedModel,
  QuickSwitchController,
} = require("./build/features/modelSwitch/QuickSwitch.js");

let fail = 0;
function check(name, cond, extra = "") {
  if (!cond) fail++;
  console.log((cond ? "PASS " : "FAIL ") + name + (extra ? "  " + extra : ""));
}

// ---- 默认值与归一化 ----
const def = normalizeQuickSwitchSettings(undefined);
check("默认关闭定时", def.timerEnabled === false);
check("默认 30 分钟", def.intervalValue === 30 && def.intervalUnit === "minutes");
check("默认顺序切换", def.order === "sequential");
check("默认配置与规范一致", JSON.stringify(def) === JSON.stringify(DEFAULT_QUICK_SWITCH));

const bad = normalizeQuickSwitchSettings({ timerEnabled: "yes", intervalValue: 9999, intervalUnit: "days", order: "chaos" });
check("非法单位回退分钟", bad.intervalUnit === "minutes");
check("分钟值上限 1440", bad.intervalValue === 1440);
check("非法顺序回退顺序", bad.order === "sequential");
check("timerEnabled 只认 true", bad.timerEnabled === false);
check("小时上限 24", normalizeQuickSwitchSettings({ intervalValue: 99, intervalUnit: "hours" }).intervalValue === 24);
check("最小值为 1", normalizeQuickSwitchSettings({ intervalValue: 0 }).intervalValue === 1);

// ---- 间隔与单位 ----
check("30 分钟 = 1800000ms", quickSwitchIntervalMs(def) === 30 * 60 * 1000);
check("2 小时 = 7200000ms", quickSwitchIntervalMs({ ...def, intervalValue: 2, intervalUnit: "hours" }) === 2 * 3600 * 1000);
check("分钟步进 +1", stepQuickSwitchInterval(30, "minutes", 1) === 31);
check("分钟步进下限夹到 1", stepQuickSwitchInterval(1, "minutes", -1) === 1);
check("小时步进上限夹到 24", stepQuickSwitchInterval(24, "hours", 1) === 24);
check("30 分钟→小时 约 1 小时", convertQuickSwitchUnit(30, "minutes", "hours") === 1);
check("120 分钟→小时 = 2", convertQuickSwitchUnit(120, "minutes", "hours") === 2);
check("2 小时→分钟 = 120", convertQuickSwitchUnit(2, "hours", "minutes") === 120);

// ---- 选择下一个导入模型 ----
const list = ["a.psd", "b.psd", "c.psd"];
check("顺序：a → b", nextImportedModel(list, "a.psd", true, "sequential") === "b.psd");
check("顺序：b → c", nextImportedModel(list, "b.psd", true, "sequential") === "c.psd");
check("顺序：c 回到 a", nextImportedModel(list, "c.psd", true, "sequential") === "a.psd");
check("顺序：当前是内置 → 第一个导入", nextImportedModel(list, "Elaina.psd", false, "sequential") === "a.psd");
check("顺序：当前导入已不存在 → 第一个导入", nextImportedModel(list, "gone.psd", true, "sequential") === "a.psd");
check("只有一个导入且正在用它 → 不切", nextImportedModel(["a.psd"], "a.psd", true, "sequential") === null);
check("当前内置 + 一个导入 → 切过去", nextImportedModel(["a.psd"], "Elaina.psd", false, "sequential") === "a.psd");
check("空列表 → null", nextImportedModel([], "a.psd", true, "sequential") === null);
check("随机：当前 a 时排除 a", nextImportedModel(list, "a.psd", true, "random", () => 0) === "b.psd");
check("随机：当前 a 时按随机值取 c", nextImportedModel(list, "a.psd", true, "random", () => 0.99) === "c.psd");
check("随机：当前内置可从全部导入里选", nextImportedModel(list, "X.psd", false, "random", () => 0.5) === "b.psd");
check("随机：只有一个导入且正在用它 → 不切", nextImportedModel(["a.psd"], "a.psd", true, "random", () => 0) === null);

// ---- 定时控制器 ----
(async () => {
  const realSetTimeout = global.setTimeout;
  const realClearTimeout = global.clearTimeout;
  const timers = [];
  let nextId = 1;
  global.setTimeout = (fn, ms) => {
    const t = { id: nextId++, fn: () => { t.fired = true; fn(); }, ms, cleared: false, fired: false };
    timers.push(t);
    return t.id;
  };
  global.clearTimeout = (id) => {
    const t = timers.find((x) => x.id === id);
    if (t) t.cleared = true;
  };
  const active = () => timers.filter((t) => !t.cleared && !t.fired);

  const cfg = { timerEnabled: true, intervalValue: 30, intervalUnit: "minutes", order: "sequential" };
  let current = { type: "import", name: "a.psd" };
  const switched = [];
  const notes = [];
  const ctrl = new QuickSwitchController({
    getConfig: () => cfg,
    listImported: async () => ["a.psd", "b.psd"],
    current: () => current,
    switchToImported: async (name) => {
      switched.push(name);
      current = { type: "import", name };
      return true;
    },
    notify: (m) => notes.push(m),
  });

  ctrl.sync(true);
  check("开启后先等一个完整间隔", active().length === 1 && active()[0].ms === 30 * 60 * 1000);
  check("还没到点不切换", switched.length === 0);

  active()[0].fn();
  await new Promise((r) => realSetTimeout(r, 20));
  check("到点切到下一个导入模型", switched.length === 1 && switched[0] === "b.psd", switched.join(","));
  check("切换成功后提示", notes.some((x) => x.includes("已切换到 b")));
  check("完成后重新排下一次", active().length === 1);

  cfg.timerEnabled = false;
  ctrl.sync(true);
  check("关闭定时后没有待触发计时器", active().length === 0);
  cfg.timerEnabled = true;
  ctrl.sync(true);
  check("再次开启从零计时", active().length === 1 && active()[0].ms === 30 * 60 * 1000);
  ctrl.stop();

  // 当前是内置模型、只有一个导入模型：定时切到导入（不会停在“已是当前”）
  cfg.timerEnabled = true;
  current = { type: "manifest", name: "Elaina.psd" };
  switched.length = 0;
  const ctrl2 = new QuickSwitchController({
    getConfig: () => cfg,
    listImported: async () => ["a.psd"],
    current: () => current,
    switchToImported: async (name) => {
      switched.push(name);
      current = { type: "import", name };
      return true;
    },
    notify: () => {},
  });
  ctrl2.sync(true);
  active()[active().length - 1].fn();
  await new Promise((r) => realSetTimeout(r, 20));
  check("定时可从内置切到唯一导入模型", switched.length === 1 && switched[0] === "a.psd");
  ctrl2.stop();

  global.setTimeout = realSetTimeout;
  global.clearTimeout = realClearTimeout;
  console.log("model-switch: " + (fail === 0 ? "pass=all" : "has failures") + " fail=" + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
