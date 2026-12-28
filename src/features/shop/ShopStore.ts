/**
 * 商店存储：商品 CRUD、购买记录、冷却判断。
 * 支付通过回调注入（Phase 4 接 ProgressStore.spendCoins），避免 store 互相依赖。
 */

import { loadJson, saveJson } from "../shared/storage";
import {
  defaultShopState,
  type CooldownPeriod,
  type CreateShopItemInput,
  type Purchase,
  type ShopItem,
  type ShopState,
} from "./ShopTypes";

const KEY = "petra.shop.v1";
const SEED_KEY = "petra.shop.seeded.v1";

function isShopState(value: unknown): value is ShopState {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ShopState>;
  return v.schemaVersion === 1 && Array.isArray(v.items) && Array.isArray(v.purchases);
}

export function loadShop(): ShopState {
  return loadJson<ShopState>(KEY, defaultShopState(), isShopState);
}

export function saveShop(state: ShopState): void {
  saveJson(KEY, state);
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("shop-changed"));
  }
}

/** 首次启动放三个示例商品；用户全删了也不会再次塞回来 */
export function seedDefaultShopItems(now = Date.now()): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (localStorage.getItem(SEED_KEY)) return;
    if (loadShop().items.length === 0) {
      createShopItem(
        { name: "奶茶", price: 30, line: "奶茶到手，慢慢喝～", cooldownPeriod: "week", cooldownMax: 2 },
        now,
      );
      createShopItem(
        { name: "游戏 1 小时", price: 50, line: "玩一会儿吧，记得回来。", cooldownPeriod: "day", cooldownMax: 1 },
        now,
      );
      createShopItem(
        { name: "睡懒觉", price: 80, line: "今天多睡一会儿，我替你看着时间。", cooldownPeriod: "week", cooldownMax: 1 },
        now,
      );
    }
    localStorage.setItem(SEED_KEY, "1");
  } catch {
    /* localStorage 不可用时跳过 */
  }
}

export function createShopItem(input: CreateShopItemInput, now = Date.now()): ShopItem {
  const name = (input.name ?? "").trim();
  if (!name) throw new Error("商品名称不能为空");
  const price = Math.max(1, Math.round(input.price));
  const item: ShopItem = {
    id: `item_${now}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    price,
    line: (input.line ?? "").trim() || `买到了「${name}」，记得好好享受～`,
    cooldownPeriod: input.cooldownPeriod ?? "none",
    cooldownMax: Math.max(1, Math.round(input.cooldownMax ?? 1)),
    enabled: true,
    createdAt: now,
  };
  const state = loadShop();
  state.items.push(item);
  saveShop(state);
  return item;
}

export function updateShopItem(id: string, patch: Partial<ShopItem>): ShopItem {
  const state = loadShop();
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx < 0) throw new Error(`商品不存在：${id}`);
  const next: ShopItem = { ...state.items[idx], ...patch, id };
  next.price = Math.max(1, Math.round(next.price));
  next.cooldownMax = Math.max(1, Math.round(next.cooldownMax));
  state.items[idx] = next;
  saveShop(state);
  return next;
}

/** 软删除：历史购买记录仍保留名称快照 */
export function deleteShopItem(id: string, now = Date.now()): void {
  const state = loadShop();
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  item.deletedAt = now;
  item.enabled = false;
  saveShop(state);
}

export function listShopItems(includeDeleted = false): ShopItem[] {
  return loadShop().items.filter((i) => includeDeleted || !i.deletedAt);
}

export function periodStart(period: CooldownPeriod, now: number): number {
  const d = new Date(now);
  if (period === "day") return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (period === "week") {
    const day = (d.getDay() + 6) % 7; // Mon=0
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day).getTime();
  }
  if (period === "month") return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return 0;
}

export function canBuy(
  item: ShopItem,
  purchases: Purchase[],
  now: number,
): { ok: boolean; remaining: number; reason?: string } {
  if (!item.enabled || item.deletedAt) return { ok: false, remaining: 0, reason: "已下架" };
  if (item.cooldownPeriod === "none") return { ok: true, remaining: Number.POSITIVE_INFINITY };
  const start = periodStart(item.cooldownPeriod, now);
  const used = purchases.filter((p) => p.itemId === item.id && p.at >= start).length;
  const remaining = Math.max(0, item.cooldownMax - used);
  return remaining > 0
    ? { ok: true, remaining }
    : { ok: false, remaining: 0, reason: "冷却中" };
}

export function recordPurchase(item: ShopItem, now = Date.now()): Purchase {
  const purchase: Purchase = {
    id: `buy_${now}_${Math.random().toString(36).slice(2, 8)}`,
    itemId: item.id,
    nameSnapshot: item.name,
    price: item.price,
    at: now,
  };
  const state = loadShop();
  state.purchases.push(purchase);
  saveShop(state);
  return purchase;
}

export interface BuyResult {
  ok: boolean;
  item?: ShopItem;
  reason?: string;
  line?: string;
  purchase?: Purchase;
}

/**
 * 购买：先查冷却，再调用 pay 扣金币，成功后写历史。
 * pay 返回 false 表示余额不足（Phase 4 传 ProgressStore.spendCoins）。
 */
export function buyItem(
  id: string,
  now = Date.now(),
  pay?: (price: number) => boolean,
): BuyResult {
  const state = loadShop();
  const item = state.items.find((i) => i.id === id);
  if (!item) return { ok: false, reason: "商品不存在" };

  const check = canBuy(item, state.purchases, now);
  if (!check.ok) return { ok: false, item, reason: check.reason };

  if (pay && !pay(item.price)) return { ok: false, item, reason: "金币不足" };

  const purchase = recordPurchase(item, now);
  return { ok: true, item, line: item.line, purchase };
}

export function shopHistory(): Purchase[] {
  return loadShop().purchases.slice().sort((a, b) => b.at - a.at);
}

export function exportShop(): string {
  return JSON.stringify(loadShop(), null, 2);
}

export function importShop(raw: string): ShopState {
  const parsed: unknown = JSON.parse(raw);
  if (!isShopState(parsed)) throw new Error("商店数据格式不正确");
  saveShop(parsed);
  return parsed;
}
