import { toast } from "../../ui/Toast";
import { confirmDialog } from "../../ui/ConfirmDialog";
import { sayPetLine } from "../../assistant/AssistantPanel";
import { spendCoins, loadProgress } from "../progress/ProgressStore";
import {
  buyItem,
  canBuy,
  createShopItem,
  deleteShopItem,
  listShopItems,
  loadShop,
  seedDefaultShopItems,
  shopHistory,
  updateShopItem,
} from "./ShopStore";
import type { CooldownPeriod, ShopItem } from "./ShopTypes";
import "./shop.css";

let root: HTMLElement | null = null;
let formOpen = false;
let editingId: string | null = null;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", cls, label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function field(labelText: string, control: HTMLElement): HTMLElement {
  const row = el("label", "shop-field");
  row.append(el("span", "shop-field-label", labelText), control);
  return row;
}

function input(value = "", type = "text"): HTMLInputElement {
  const i = el("input", "shop-input");
  i.type = type;
  i.value = value;
  return i;
}

function select(options: Array<[string, string]>, value: string): HTMLSelectElement {
  const s = el("select", "shop-select");
  for (const [v, label] of options) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label;
    s.appendChild(opt);
  }
  s.value = value;
  return s;
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function periodLabel(p: CooldownPeriod): string {
  return p === "day" ? "每天" : p === "week" ? "每周" : p === "month" ? "每月" : "不限";
}

function cooldownText(item: ShopItem): string {
  const state = loadShop();
  const check = canBuy(item, state.purchases, Date.now());
  if (check.ok) {
    if (item.cooldownPeriod === "none") return "不限次数";
    return `${periodLabel(item.cooldownPeriod)}还可买 ${check.remaining} 次`;
  }
  return check.reason === "冷却中" ? "冷却中" : "已下架";
}

function paint(): void {
  if (!root) return;
  root.innerHTML = "";
  const balance = loadProgress().coins.balance;

  const head = el("div", "shop-head");
  head.append(el("div", "shop-title", "商店"), el("div", "shop-balance", `🪙 ${balance}`));
  root.appendChild(head);

  if (formOpen) {
    root.appendChild(renderForm());
    return;
  }

  const toolbar = el("div", "shop-toolbar");
  toolbar.appendChild(button("＋ 添加商品", "shop-add", () => openForm()));
  root.appendChild(toolbar);

  const list = el("div", "shop-items");
  const items = listShopItems();
  if (items.length === 0) {
    list.appendChild(el("div", "feature-empty", "还没有商品，点「＋ 添加商品」写一个想奖励自己的东西。"));
  } else {
    for (const item of items) list.appendChild(renderItem(item));
  }
  root.appendChild(list);

  const history = shopHistory().slice(0, 10);
  if (history.length > 0) {
    root.appendChild(el("div", "shop-history-title", "购买记录"));
    const box = el("div", "shop-history");
    for (const p of history) {
      const row = el("div", "shop-history-row");
      row.append(
        el("span", "shop-history-time", fmtTime(p.at)),
        el("span", "shop-history-name", p.nameSnapshot),
        el("span", "shop-history-price", `-${p.price}`),
      );
      box.appendChild(row);
    }
    root.appendChild(box);
  }
}

function renderItem(item: ShopItem): HTMLElement {
  const card = el("div", "shop-item");
  const top = el("div", "shop-item-top");
  top.append(el("div", "shop-item-name", item.name), el("div", "shop-item-price", `🪙 ${item.price}`));
  card.appendChild(top);
  if (item.line) card.appendChild(el("div", "shop-item-line", item.line));
  card.appendChild(el("div", "shop-item-meta", cooldownText(item)));

  const actions = el("div", "shop-actions");
  const check = canBuy(item, loadShop().purchases, Date.now());
  const buy = button(check.ok ? "兑换" : "冷却中", "shop-btn primary", () => {
    if (!check.ok) return;
    const result = buyItem(item.id, Date.now(), (price) => spendCoins(price));
    if (!result.ok) {
      toast(result.reason ?? "购买失败", "warn");
      return;
    }
    toast(`已兑换：${item.name}（-${item.price} 金币）`);
    if (result.line) sayPetLine(result.line);
    paint();
  });
  buy.disabled = !check.ok;
  actions.appendChild(buy);
  actions.appendChild(button("编辑", "shop-btn", () => openForm(item)));
  actions.appendChild(
    button("删除", "shop-btn danger", () => {
      void confirmDialog(`删除商品「${item.name}」？购买记录会保留。`, { danger: true }).then((ok) => {
        if (!ok) return;
        deleteShopItem(item.id);
        paint();
      });
    }),
  );
  card.appendChild(actions);
  return card;
}

function openForm(item?: ShopItem): void {
  editingId = item?.id ?? null;
  formOpen = true;
  paint();
}

function closeForm(): void {
  editingId = null;
  formOpen = false;
  paint();
}

function renderForm(): HTMLElement {
  const item = editingId ? listShopItems(true).find((i) => i.id === editingId) : undefined;
  const box = el("div", "shop-form");

  const name = input(item?.name ?? "");
  name.placeholder = "商品名，例如：奶茶";
  box.appendChild(field("名称", name));

  const price = input(String(item?.price ?? 30), "number");
  price.min = "1";
  box.appendChild(field("价格", price));

  const line = input(item?.line ?? "");
  line.placeholder = "成功购买后桌宠对你说的话";
  box.appendChild(field("台词", line));

  const period = select(
    [
      ["none", "不限次数"],
      ["day", "每天"],
      ["week", "每周"],
      ["month", "每月"],
    ],
    item?.cooldownPeriod ?? "week",
  );
  box.appendChild(field("补货", period));

  const max = input(String(item?.cooldownMax ?? 1), "number");
  max.min = "1";
  box.appendChild(field("购买上限", max));

  const actions = el("div", "shop-form-actions");
  actions.appendChild(
    button("保存", "shop-btn primary", () => {
      const n = name.value.trim();
      if (!n) {
        toast("先写个商品名吧", "warn");
        name.focus();
        return;
      }
      try {
        if (item) {
          updateShopItem(item.id, {
            name: n,
            price: Math.max(1, Number(price.value) || 1),
            line: line.value.trim(),
            cooldownPeriod: period.value as CooldownPeriod,
            cooldownMax: Math.max(1, Number(max.value) || 1),
          });
          toast("商品已更新");
        } else {
          createShopItem({
            name: n,
            price: Math.max(1, Number(price.value) || 1),
            line: line.value.trim(),
            cooldownPeriod: period.value as CooldownPeriod,
            cooldownMax: Math.max(1, Number(max.value) || 1),
          });
          toast("商品已添加");
        }
        closeForm();
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), "warn");
      }
    }),
  );
  actions.appendChild(button("取消", "shop-btn", closeForm));
  box.appendChild(actions);
  return box;
}

export function renderShopPanel(): HTMLElement {
  root = el("div", "shop-panel");
  formOpen = false;
  editingId = null;
  seedDefaultShopItems();
  paint();
  return root;
}

if (typeof document !== "undefined") {
  document.addEventListener("shop-changed", () => {
    if (root?.isConnected && !formOpen) paint();
  });
  document.addEventListener("progress-changed", () => {
    if (root?.isConnected && !formOpen) paint();
  });
}
