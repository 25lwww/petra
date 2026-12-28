/** 扫雷 + 桌宠陪玩：桌宠会认真报点，也会偶尔骗你。 */
import { registerMiniGame } from "../host";
import { dockPetOpposite, gameButton } from "../dock";
import { centerGameWindow } from "../window";
import type { MiniGameContext, MiniGameInstance } from "../types";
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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

export function mountMinesweeper(ctx: MiniGameContext): MiniGameInstance {
  const shell = el("div", "bs-shell ms-shell");
  const head = el("div", "bs-head");
  const title = el("div", "bs-title", "💣 扫雷");
  const sub = el("div", "bs-sub", "和桌宠一起排雷");
  title.setAttribute("data-tauri-drag-region", "");
  sub.setAttribute("data-tauri-drag-region", "");
  head.append(title, sub);
  const status = el("div", "bs-status", "");
  const hint = el("div", "bs-hint", "");
  const spacer = el("div", "bs-spacer");
  spacer.setAttribute("data-tauri-drag-region", "");
  const ask = gameButton("让桌宠看一眼", "bs-btn primary");
  const restart = gameButton("重开", "bs-btn");
  const close = gameButton("×", "bs-btn");
  close.title = "关闭游戏";
  head.append(status, hint, spacer, ask, restart, close);
  shell.appendChild(head);

  const speech = el("div", "bs-pet-speech", "我先看着，你点格子就行。");
  shell.appendChild(speech);

  const wrap = el("div", "bs-board-wrap");
  const board = el("div", "ms-board");
  wrap.appendChild(board);
  shell.appendChild(wrap);
  ctx.root.appendChild(shell);

  let game: MineGame = createGame();
  let hover: { row: number; col: number } | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let banner: HTMLElement | null = null;
  let closed = false;
  let restoreWindow: (() => void) | null = null;
  const undock = dockPetOpposite(0.36, 105);
  // 游戏窗口先居中；关闭时恢复桌宠原来在桌面上的位置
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
    status.textContent = `💣 ${remainingMines(game)}  🚩 ${flagCount(game)}  ⏱ ${elapsed()}s`;
    if (hover) {
      const cell = game.cells[hover.row]?.[hover.col];
      hint.textContent = `第 ${hover.row + 1} 行第 ${hover.col + 1} 列${cell?.revealed ? " · 已翻开" : ""}`;
    } else {
      hint.textContent = "鼠标移到格子上，桌宠会看着";
    }
  };

  const showBanner = (title: string, sub: string) => {
    banner?.remove();
    banner = el("div", "bs-banner");
    banner.append(el("div", "bs-banner-title", title), el("div", "bs-banner-sub", sub));
    const actions = el("div", "bs-banner-actions");
    const again = gameButton("再来一局", "bs-btn primary");
    const quit = gameButton("收起棋盘", "bs-btn");
    again.addEventListener("click", reset);
    quit.addEventListener("click", () => ctx.close());
    actions.append(again, quit);
    banner.appendChild(actions);
    shell.appendChild(banner);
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
    board.style.gridTemplateColumns = `repeat(${game.cols}, 34px)`;
    board.innerHTML = "";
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
            b.textContent = "💥";
          } else if (cell.adjacent > 0) {
            b.classList.add(`n${cell.adjacent}`);
            b.textContent = String(cell.adjacent);
          }
        } else if (cell.flagged) {
          b.classList.add("flagged");
          b.textContent = "🚩";
        }
        b.addEventListener("pointermove", () => {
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
            showBanner("💥 踩雷了", "桌宠说：下次我认真一点……或者更坏一点。");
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
            showBanner("🎉 排雷成功", `用时 ${elapsed()} 秒，桌宠给你鼓掌。`);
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

  ask.addEventListener("click", () => {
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
  });

  restart.addEventListener("click", reset);
  close.addEventListener("click", () => ctx.close());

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
