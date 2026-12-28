/**
 * 商店：用户自定商品 + 日/周/月冷却。购买即已兑换，只留历史。
 */

export type CooldownPeriod = "none" | "day" | "week" | "month";

export interface ShopItem {
  id: string;
  name: string;
  price: number;
  line: string;
  cooldownPeriod: CooldownPeriod;
  cooldownMax: number;
  enabled: boolean;
  createdAt: number;
  deletedAt?: number;
}

export interface Purchase {
  id: string;
  itemId: string;
  nameSnapshot: string;
  price: number;
  at: number;
}

export interface ShopState {
  schemaVersion: 1;
  items: ShopItem[];
  purchases: Purchase[];
}

export interface CreateShopItemInput {
  name: string;
  price: number;
  line?: string;
  cooldownPeriod?: CooldownPeriod;
  cooldownMax?: number;
}

export function defaultShopState(): ShopState {
  return { schemaVersion: 1, items: [], purchases: [] };
}
