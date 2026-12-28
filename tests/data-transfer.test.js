const assert = require("assert");
const data = require("./build/features/data/DataTransfer.js");
const store = require("./build/features/todo/TodoStore.js");
const shop = require("./build/features/shop/ShopStore.js");
const progress = require("./build/features/progress/ProgressStore.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

clearMemoryStorage();

store.createTodo(
  { title: "备份测试", type: "single", importance: 2, difficulty: 2 },
  Date.now(),
);
shop.createShopItem({ name: "奶茶", price: 30, cooldownPeriod: "week", cooldownMax: 2 });
progress.addCoins(50);

const raw = data.exportAll();
const parsed = JSON.parse(raw);
assert.strictEqual(parsed.app, "petra");
assert.strictEqual(parsed.version, 1);
assert.ok(parsed.todos.items.length === 1);

clearMemoryStorage();
data.importAll(raw);
assert.strictEqual(store.listTodos("all")[0].title, "备份测试");
assert.strictEqual(shop.listShopItems()[0].name, "奶茶");
assert.strictEqual(progress.loadProgress().coins.balance, 150);

console.log("data-transfer: pass");
