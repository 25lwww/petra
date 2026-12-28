import { toast } from "../../ui/Toast";
import { expToNext, formatLevel } from "./Level";
import { loadProgress, setTitle } from "./ProgressStore";
import { AFFECTION_MAX, AFFECTION_MIN } from "./ProgressTypes";
import "./progress.css";

let root: HTMLElement | null = null;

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

function paint(): void {
  if (!root) return;
  const p = loadProgress();
  root.innerHTML = "";

  const head = el("div", "pg-head");
  head.append(el("div", "pg-title", "我的桌宠"));
  root.appendChild(head);

  const affection = Math.round(p.affection.value * 10) / 10;
  const heart = affection >= 80 ? "💗" : affection >= 60 ? "💖" : "💛";
  const affCard = el("div", "pg-card");
  const affTop = el("div", "pg-card-top");
  affTop.append(el("div", "pg-card-label", "好感度"), el("div", "pg-card-value", `${heart} ${affection}`));
  const affBar = el("div", "pg-bar");
  const affFill = el("div", "pg-bar-fill affection");
  affFill.style.width = `${Math.max(0, Math.min(100, affection))}%`;
  affBar.appendChild(affFill);
  affCard.append(affTop, affBar, el("div", "pg-hint", `范围 ${AFFECTION_MIN}–${AFFECTION_MAX}，只影响语气/动作/主动程度`));
  root.appendChild(affCard);

  const level = el("div", "pg-card");
  const levelTop = el("div", "pg-card-top");
  levelTop.append(
    el("div", "pg-card-label", "等级"),
    el("div", "pg-card-value", formatLevel(p.level.title, p.level.level)),
  );
  const need = expToNext(p.level.level);
  const expPct = Math.max(0, Math.min(100, (p.level.exp / Math.max(1, need)) * 100));
  const expBar = el("div", "pg-bar");
  const expFill = el("div", "pg-bar-fill exp");
  expFill.style.width = `${expPct}%`;
  expBar.appendChild(expFill);
  level.append(levelTop, expBar, el("div", "pg-hint", `经验 ${p.level.exp} / ${need}`));
  root.appendChild(level);

  const titleRow = el("div", "pg-title-row");
  const input = el("input", "pg-input");
  input.type = "text";
  input.maxLength = 20;
  input.value = p.level.title;
  input.placeholder = "称呼，例如：小白";
  const save = el("button", "pg-btn", "保存称呼");
  save.type = "button";
  save.addEventListener("click", () => {
    setTitle(input.value);
    toast("称呼已更新");
    paint();
  });
  titleRow.append(input, save);
  root.appendChild(titleRow);

  const coins = el("div", "pg-card");
  const coinTop = el("div", "pg-card-top");
  coinTop.append(el("div", "pg-card-label", "金币"), el("div", "pg-card-value", `🪙 ${p.coins.balance}`));
  coins.append(
    coinTop,
    el("div", "pg-hint", `累计获得 ${p.coins.totalEarned} · 累计花费 ${p.coins.totalSpent}`),
  );
  root.appendChild(coins);

  const stats = el("div", "pg-card");
  const statTop = el("div", "pg-card-top");
  statTop.append(el("div", "pg-card-label", "完成"));
  statTop.append(el("div", "pg-card-value", `今日完成 ${p.stats.completedToday} 条`));
  stats.append(statTop, el("div", "pg-hint", `累计完成 ${p.stats.completedTotal} 条`));
  root.appendChild(stats);
}

export function renderProgressPanel(): HTMLElement {
  root = el("div", "progress-panel");
  paint();
  return root;
}

// 完成任务/升级/扣好感时刷新；正在输入称号时不打断
if (typeof document !== "undefined") {
  document.addEventListener("progress-changed", () => {
    if (!root?.isConnected) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && root.contains(active)) return;
    paint();
  });
}
