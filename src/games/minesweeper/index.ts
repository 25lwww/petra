/**
 * 扫雷 + 桌宠陪玩：桌宠会认真报点，也会偶尔骗你。
 * 窗口外壳与双人立直麻将一致（mg-head / mg-table / mg-seat / mg-actions / mg-banner + 深靛蓝牌桌主题）。
 */
import { registerMiniGame } from "../host";
import { syncGamePetAnchor } from "../dock";
import { centerGameWindow } from "../window";
import type { MiniGameContext, MiniGameInstance } from "../types";
import { actionButton, el, emblem, toolButton } from "../board-ui";
import {
  clickCell,
  createGame,
  flagCount,
  petHint,
  remainingMines,
  toggleFlag,
  type MineGame,
} from "./logic";
import "../board-games.css";

const PET_LINES = [
  "我一直在看着雷区哦。",
  "慌什么，慢慢想。",
  "这格我见过，你信不信？",
  "劝你点之前先问问我，虽然我不一定说实话。",
];

export function mountMinesweeper(ctx: MiniGameContext): MiniGameInstance {
  // ---------- 窗口骨架（与双人麻将一致） ----------
  const app = el("div", "mg-riichi gb-app ms-app");

  const head = el("header", "mg-head");
  head.title = "按住空白处拖动窗口";
  head.setAttribute("data-tauri-drag-region", "");
  const brand = el("div", "mg-title");
  brand.append(emblem(), el("span", "mg-title-text", "扫雷 · 排雷对局"));

  const overview = el("div", "mg-overview");
  const score = el("div", "mg-score");
  const minesEl = el("span", "mg-score-me", "雷 10");
  const flagsEl = el("span", "mg-score-pet", "旗 0");
  score.append(minesEl, el("span", "mg-score-sep", "·"), flagsEl);
  const status = el("div", "mg-status");
  const timeEl = el("span", "mg-handno", "⏱ 0s");
  const sizeEl = el("span", "mg-wall-count", "9×9 · 首点安全");
  status.append(timeEl, el("span", "mg-status-sep", "·"), sizeEl);
  overview.append(score, status);

  const tools = el("div", "mg-head-btns");
  const restartBtn = toolButton("rotate-ccw", "重开", () => reset(), "重开一局");
  const exitBtn = toolButton("x", "退出", () => ctx.close(), "关闭游戏");
  tools.append(restartBtn, exitBtn);
  head.append(brand, overview, tools);

  const table = el("main", "mg-table");

  const petSeat = el("section", "mg-seat mg-seat-pet");
  petSeat.appendChild(el("div", "mg-seat-name", "桌宠 · 雷区军师"));
  const petHit = el("button", "mg-pet-hit");
  petHit.type = "button";
  petHit.setAttribute("aria-label", "与对面的桌宠互动");
  petHit.addEventListener("click", (e) => {
    e.stopPropagation();
    say(PET_LINES[Math.floor(Math.random() * PET_LINES.length)]);
  });
  petSeat.append(petHit, el("div", "mg-pet-speech", "我先看着，你点格子就行。"));

  const arena = el("div", "gb-arena");
  const board = el("div", "gb-board ms-board");
  arena.appendChild(board);

  const actions = el("footer", "mg-actions gb-actions");
  const askBtn = actionButton("让桌宠看一眼", "mg-btn mg-btn-primary", () => askNow(), "让桌宠看一眼悬停的格子（偶尔会骗你）");
  const hintEl = el("span", "mg-hint", "把鼠标移到格子上，桌宠会看着");
  actions.append(askBtn, hintEl);

  table.append(petSeat, arena, actions);
  app.append(head, table);
  ctx.root.appendChild(app);

  const speech = app.querySelector<HTMLElement>(".mg-pet-speech")!;

  let game: MineGame = createGame();
  let hover: { row: number; col: number } | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let banner: HTMLElement | null = null;
  let closed = false;
  let restoreWindow: (() => void) | null = null;
  const undock = syncGamePetAnchor(app);
  void centerGameWindow().then((restore) => {
    if (closed) restore();
    else restoreWindow = restore;
  });

  const say = (text: string) => {
    speech.textContent = text;
  };

  const elapsed = () => {
    if (!game.startedAt) return 0;
    return Math.floor(((game.endedAt || Date.now()) - game.startedAt) / 1000);
  };

  const updateStatus = () => {
    minesEl.textContent = `雷 ${remainingMines(game)}`;
    flagsEl.textContent = `旗 ${flagCount(game)}`;
    timeEl.textContent = `⏱ ${elapsed()}s`;
    if (hover) {
      const cell = game.cells[hover.row]?.[hover.col];
      hintEl.textContent = `第 ${hover.row + 1} 行 · 第 ${hover.col + 1} 列${cell?.revealed ? " · 已翻开" : cell?.flagged ? " · 已插旗" : ""}`;
    } else {
      hintEl.textContent = "把鼠标移到格子上，桌宠会看着";
    }
  };

  const showBanner = (kicker: string, title: string, sub: string) => {
    banner?.remove();
    banner = el("div", "mg-banner gb-banner");
    const actionsRow = el("div", "gb-banner-actions");
    actionsRow.append(
      actionButton("再来一局", "mg-btn mg-btn-primary", () => reset()),
      actionButton("收起棋盘", "mg-btn mg-btn-subtle", () => ctx.close()),
    );
    banner.append(
      el("div", "mg-banner-kicker", kicker),
      el("div", "mg-banner-title", title),
      el("div", "mg-banner-text", sub),
      actionsRow,
    );
    table.appendChild(banner);
  };

  const stopTimer = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    timer = setInterval(updateStatus, 1000);
  };

  const paint = () => {
    board.style.gridTemplateColumns = `repeat(${game.cols}, var(--ms-cell))`;
    board.replaceChildren();
    for (let r = 0; r < game.rows; r++) {
      for (let c = 0; c < game.cols; c++) {
        const cell = game.cells[r][c];
        const b = el("button", "ms-cell");
        b.type = "button";
        b.dataset.row = String(r);
        b.dataset.col = String(c);
        if (cell.revealed) {
          b.classList.add("revealed");
          if (cell.mine) {
            b.classList.add("mine");
            b.textContent = "✹";
          } else if (cell.adjacent > 0) {
            b.classList.add(`n${cell.adjacent}`);
            b.textContent = String(cell.adjacent);
          }
        } else if (cell.flagged) {
          b.classList.add("flagged");
          b.textContent = "⚑";
        }
        b.addEventListener("pointermove", () => {
          if (hover?.row === r && hover?.col === c) return;
          hover = { row: r, col: c };
          updateStatus();
        });
        b.addEventListener("pointerleave", () => {
          if (hover?.row === r && hover?.col === c) hover = null;
          updateStatus();
        });
        b.addEventListener("click", () => {
          if (game.over) return;
          const result = clickCell(game, r, c);
          if (!result.changed) return;
          if (!game.startedAt) game.startedAt = Date.now();
          if (!timer) startTimer();
          if (result.hitMine) {
            say("哎呀，踩到雷啦……我本来想提醒你的。");
            stopTimer();
            paint();
            updateStatus();
            showBanner("💥 踩雷了", "雷炸了", "桌宠说：下次我认真一点……或者更坏一点。");
            return;
          }
          say(
            cell.adjacent === 0
              ? "这一片都安全，继续。"
              : `这格附近有 ${cell.adjacent} 颗雷，小心。`,
          );
          paint();
          updateStatus();
          if (game.won) {
            stopTimer();
            say("全部排完啦！你比我想的厉害。");
            showBanner("🎉 排雷成功", "雷区清空", `用时 ${elapsed()} 秒，桌宠给你鼓掌。`);
          }
        });
        b.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          if (game.over) return;
          if (toggleFlag(game, r, c)) {
            say("插旗了，先记着。");
            paint();
            updateStatus();
          }
        });
        board.appendChild(b);
      }
    }
  };

  const askNow = () => {
    if (game.over) return;
    let target = hover;
    if (!target || game.cells[target.row][target.col].revealed) {
      const hidden: Array<{ row: number; col: number }> = [];
      for (let r = 0; r < game.rows; r++) {
        for (let c = 0; c < game.cols; c++) {
          if (!game.cells[r][c].revealed) hidden.push({ row: r, col: c });
        }
      }
      if (hidden.length === 0) return;
      target = hidden[Math.floor(Math.random() * hidden.length)];
    }
    const truth = Math.random() > 0.28;
    const h = petHint(game, target.row, target.col, truth);
    say(h.text);
    const cell = board.querySelector<HTMLElement>(
      `[data-row="${target.row}"][data-col="${target.col}"]`,
    );
    cell?.classList.add("hint");
    setTimeout(() => cell?.classList.remove("hint"), 1200);
  };

  const reset = () => {
    game = createGame();
    hover = null;
    banner?.remove();
    banner = null;
    stopTimer();
    say("新一局。你点哪里？我帮你看看。");
    paint();
    updateStatus();
  };

  paint();
  updateStatus();
  say("点格子开始。不确定就问我——但我偶尔会骗你。");

  return {
    unmount: () => {
      closed = true;
      stopTimer();
      undock();
      restoreWindow?.();
      banner?.remove();
    },
  };
}

export function registerMinesweeperGame(): void {
  registerMiniGame({
    id: "minesweeper",
    name: "扫雷（桌宠陪玩）",
    emoji: "💣",
    desc: "桌宠会读取雷区，认真报点，也会偶尔骗你踩雷",
    mount: (ctx) => mountMinesweeper(ctx),
  });
}
