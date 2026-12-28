const assert = require("assert");
const shop = require("./build/features/shop/ShopStore.js");
const { clearMemoryStorage } = require("./build/features/shared/storage.js");

const ts = (y, m, d, h = 10, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

clearMemoryStorage();

const item = shop.createShopItem(
  {
    name: "奶茶",
    price: 30,
    line: "奶茶到手，慢慢喝～",
    cooldownPeriod: "week",
    cooldownMax: 2,
  },
  ts(2026, 1, 5, 9),
);

const monday = ts(2026, 1, 5, 10);
let state = shop.loadShop();
let check = shop.canBuy(item, state.purchases, monday);
assert.strictEqual(check.ok, true, "本周第一次可买");
assert.strictEqual(check.remaining, 2);

shop.recordPurchase(item, monday);
state = shop.loadShop();
check = shop.canBuy(item, state.purchases, monday);
assert.strictEqual(check.remaining, 1, "买一次后剩 1");

shop.recordPurchase(item, ts(2026, 1, 6, 11));
state = shop.loadShop();
check = shop.canBuy(item, state.purchases, ts(2026, 1, 7, 12));
assert.strictEqual(check.ok, false, "本周两次后冷却");
assert.strictEqual(check.reason, "冷却中");

check = shop.canBuy(item, state.purchases, ts(2026, 1, 12, 10));
assert.strictEqual(check.ok, true, "下周一重置");
assert.strictEqual(check.remaining, 2);

// 支付失败
const buyFail = shop.buyItem(item.id, ts(2026, 1, 12, 10), () => false);
assert.strictEqual(buyFail.ok, false);
assert.strictEqual(buyFail.reason, "金币不足");

// 支付成功 + 台词
const buyOk = shop.buyItem(item.id, ts(2026, 1, 12, 11), () => true);
assert.strictEqual(buyOk.ok, true);
assert.strictEqual(buyOk.line, "奶茶到手，慢慢喝～");
assert.ok(buyOk.purchase && buyOk.purchase.nameSnapshot === "奶茶");

// 软删除：商品不可买，历史仍在
shop.deleteShopItem(item.id, ts(2026, 1, 12, 12));
const history = shop.shopHistory();
assert.ok(history.some((p) => p.itemId === item.id), "删除后历史保留");
const deleted = shop.loadShop().items.find((i) => i.id === item.id);
assert.ok(deleted.deletedAt, "软删除标记");
check = shop.canBuy(deleted, shop.loadShop().purchases, ts(2026, 1, 13, 10));
assert.strictEqual(check.ok, false, "删除后不可买");

// 周窗口从周一 00:00 起
const weekStart = shop.periodStart("week", ts(2026, 1, 8, 23));
assert.strictEqual(new Date(weekStart).getDay(), 1, "周窗口从周一开始");
assert.strictEqual(new Date(weekStart).getHours(), 0);

// 日窗口 + 月窗口
assert.strictEqual(
  shop.periodStart("day", ts(2026, 1, 8, 23)),
  ts(2026, 1, 8, 0),
  "日窗口从 0 点",
);
assert.strictEqual(
  shop.periodStart("month", ts(2026, 1, 8, 23)),
  ts(2026, 1, 1, 0),
  "月窗口从 1 号 0 点",
);

console.log("shop-logic: pass");
