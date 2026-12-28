/** 五子棋：用户执黑，桌宠执白，四档难度。 */
import { registerMiniGame } from "../host";
import { dockPetOpposite, gameButton } from "../dock";
import { centerGameWindow } from "../window";
import type { MiniGameContext, MiniGameInstance } from "../types";
import {
  BOARD_SIZE,
  PET,
  USER,
  checkWin,
  chooseMove,
  createBoard,
  isFull,
  type Board,
  type GomokuDifficulty,
} from "./logic";
import "../board-games.css";

const DIFFICULTY_LABEL: Record<GomokuDifficulty, string> = {
  1: "1 档 · 随便下下",
  2: "2 档 · 会堵你",
  3: "3 档 · 认真下",
  4: "4 档 · AI 最强",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

export function mountGomoku(ctx: MiniGameContext): MiniGameInstance {
  const shell = el("div", "bs-shell gm-shell");
  const head = el("div", "bs-head");
  const title = el("div", "bs-title", "⚫ 五子棋");
  const sub = el("div", "bs-sub", "你执黑 · 桌宠执白");
  title.setAttribute("data-tauri-drag-region", "");
  sub.setAttribute("data-tauri-drag-region", "");
  head.append(title, sub);
  const status = el("div", "bs-sub", "");
  const spacer = el("div", "bs-spacer");
  spacer.setAttribute("data-tauri-drag-region", "");
  const level = el("select", "bs-select") as HTMLSelectElement;
  for (const n of [1, 2, 3, 4] as GomokuDifficulty[]) {
    const opt = document.createElement("option");
    opt.value = String(n);
    opt.textContent = DIFFICULTY_LABEL[n];
    level.appendChild(opt);
  }
  level.value = "2";
  const restart = gameButton("重开", "bs-btn");
  const close = gameButton("×", "bs-btn");
  close.title = "关闭游戏";
  head.append(status, spacer, level, restart, close);
  shell.appendChild(head);

  const speech = el("div", "bs-pet-speech", "我坐对面。你先下，我让你三招……开玩笑的。");
  shell.appendChild(speech);

  const wrap = el("div", "bs-board-wrap");
  const boardEl = el("div", "gm-board");
  wrap.appendChild(boardEl);
  shell.appendChild(wrap);
  ctx.root.appendChild(shell);

  let board: Board = createBoard();
  let over = false;
  let thinking = false;
  let last: [number, number] | null = null;
  let banner: HTMLElement | null = null;
  let aiTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let restoreWindow: (() => void) | null = null;
  const undock = dockPetOpposite(0.36, 105);
  void centerGameWindow().then((restore) => {
    if (closed) restore();
    else restoreWindow = restore;
  });

  const say = (text: string) => {
    speech.textContent = text;
  };

  const stopAi = () => {
    if (aiTimer !== null) {
      clearTimeout(aiTimer);
      aiTimer = null;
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

  const paint = () => {
    boardEl.style.gridTemplateColumns = `repeat(${BOARD_SIZE}, 28px)`;
    boardEl.innerHTML = "";
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const b = el("button", "gm-cell");
        b.type = "button";
        if (over || thinking || board[r][c] !== 0) b.classList.add("disabled");
        if (last && last[0] === r && last[1] === c) b.classList.add("last");
        if (board[r][c] !== 0) {
          const stone = el("span", `gm-stone ${board[r][c] === USER ? "black" : "white"}`);
          b.appendChild(stone);
        } else if (!over && !thinking) {
          const ghost = el("span", "gm-ghost");
          b.appendChild(ghost);
        }
        b.addEventListener("click", () => userMove(r, c));
        boardEl.appendChild(b);
      }
    }
  };

  const end = (title: string, sub: string, line: string) => {
    over = true;
    stopAi();
    say(line);
    paint();
    showBanner(title, sub);
  };

  const petTurn = () => {
    if (over) return;
    thinking = true;
    status.textContent = "桌宠思考中…";
    paint();
    const difficulty = Math.max(1, Math.min(4, Number(level.value) || 2)) as GomokuDifficulty;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      const move = chooseMove(board, difficulty);
      thinking = false;
      status.textContent = "";
      if (!move) {
        if (isFull(board)) end("平局", "棋盘满了，谁也没连成五子。", "这局算平手，再来？");
        else end("平局", "没有可下的位置了。", "棋盘满了，握手言和。");
        return;
      }
      const [r, c] = move;
      board[r][c] = PET;
      last = [r, c];
      if (checkWin(board, r, c, PET)) {
        end("桌宠赢了", DIFFICULTY_LABEL[difficulty], "嘿嘿，这局我拿下啦。要不要再来？");
        return;
      }
      if (isFull(board)) {
        end("平局", "棋盘满了", "棋盘满了，握手言和。");
        return;
      }
      paint();
      const lines =
        difficulty === 1
          ? ["我随便下的，别介意。", "嗯……这里好像不错。"]
          : difficulty === 2
            ? ["我可要认真堵你了。", "这手位置不错吧？"]
            : difficulty === 3
              ? ["我在算你的活三。", "这局没那么容易让你赢。"]
              : ["我认真了。", "这一手，我算了两种回应。"];
      say(lines[Math.floor(Math.random() * lines.length)]);
    }, difficulty >= 4 ? 420 : 220);
  };

  const userMove = (r: number, c: number) => {
    if (over || thinking || board[r][c] !== 0) return;
    board[r][c] = USER;
    last = [r, c];
    if (checkWin(board, r, c, USER)) {
      end("你赢了", "五子连珠", "这局你赢了……我记住你的套路了。");
      return;
    }
    if (isFull(board)) {
      end("平局", "棋盘满了", "棋盘满了，握手言和。");
      return;
    }
    paint();
    const taunts = ["该我了。", "这一步有点意思。", "让我想想。", "你确定不堵我？"];
    say(taunts[Math.floor(Math.random() * taunts.length)]);
    petTurn();
  };

  const reset = () => {
    stopAi();
    board = createBoard();
    over = false;
    thinking = false;
    last = null;
    status.textContent = "";
    banner?.remove();
    banner = null;
    level.disabled = false;
    say("新一局。你先下黑子。");
    paint();
  };

  level.addEventListener("change", () => {
    reset();
    const d = Number(level.value) as GomokuDifficulty;
    if (d === 4) say("四档……我会认真算的。");
    else if (d === 1) say("一档？那我随便陪你玩玩。");
  });
  restart.addEventListener("click", reset);
  close.addEventListener("click", () => ctx.close());

  paint();

  return {
    unmount: () => {
      closed = true;
      stopAi();
      undock();
      restoreWindow?.();
      banner?.remove();
    },
  };
}

export function registerGomokuGame(): void {
  registerMiniGame({
    id: "gomoku",
    name: "五子棋（对桌宠）",
    emoji: "⚫",
    desc: "和坐在对面的桌宠下五子棋，四档难度，最后一档会认真搜两步",
    mount: (ctx) => mountGomoku(ctx),
  });
}
