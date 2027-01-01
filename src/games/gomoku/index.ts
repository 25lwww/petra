/**
 * 五子棋：用户执黑，桌宠执白，四档难度。
 * 窗口外壳与双人立直麻将一致（mg-head / mg-table / mg-seat / mg-actions / mg-banner + 深靛蓝牌桌主题）。
 */
import { registerMiniGame } from "../host";
import { syncGamePetAnchor } from "../dock";
import { centerGameWindow } from "../window";
import type { MiniGameContext, MiniGameInstance } from "../types";
import { actionButton, el, emblem, toolButton } from "../board-ui";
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
const PET_LINES = [
  "我坐对面，看得见你的每一步。",
  "摸鱼也没用，我会算的。",
  "你这一手，有点像在试探我。",
];

export function mountGomoku(ctx: MiniGameContext): MiniGameInstance {
  // ---------- 窗口骨架（与双人麻将一致） ----------
  const app = el("div", "mg-riichi gb-app gm-app");

  const head = el("header", "mg-head");
  head.title = "按住空白处拖动窗口";
  head.setAttribute("data-tauri-drag-region", "");
  const brand = el("div", "mg-title");
  brand.append(emblem(), el("span", "mg-title-text", "五子棋 · 对局"));

  const overview = el("div", "mg-overview");
  const score = el("div", "mg-score");
  const userWinsEl = el("span", "mg-score-me", "你 0 胜");
  const petWinsEl = el("span", "mg-score-pet", "桌宠 0 胜");
  score.append(userWinsEl, el("span", "mg-score-sep", "·"), petWinsEl);
  const status = el("div", "mg-status");
  const movesEl = el("span", "mg-handno", "第 0 手");
  const turnEl = el("span", "mg-wall-count", "轮到你");
  status.append(movesEl, el("span", "mg-status-sep", "·"), turnEl);
  overview.append(score, status);

  const tools = el("div", "mg-head-btns");
  const restartBtn = toolButton("rotate-ccw", "重开", () => reset(), "重开一局");
  const exitBtn = toolButton("x", "退出", () => ctx.close(), "关闭游戏");
  tools.append(restartBtn, exitBtn);
  head.append(brand, overview, tools);

  const table = el("main", "mg-table");

  const petSeat = el("section", "mg-seat mg-seat-pet");
  petSeat.appendChild(el("div", "mg-seat-name", "桌宠 · 白方"));
  const petHit = el("button", "mg-pet-hit");
  petHit.type = "button";
  petHit.setAttribute("aria-label", "与对面的桌宠互动");
  petHit.addEventListener("click", (e) => {
    e.stopPropagation();
    say(PET_LINES[Math.floor(Math.random() * PET_LINES.length)]);
  });
  petSeat.append(petHit, el("div", "mg-pet-speech", "我坐对面。你先下，我让你三招……开玩笑的。"));

  const arena = el("div", "gb-arena");
  const boardEl = el("div", "gb-board gm-board");
  arena.appendChild(boardEl);

  const level = el("select", "gb-select") as HTMLSelectElement;
  level.setAttribute("aria-label", "五子棋难度");
  for (const n of [1, 2, 3, 4] as GomokuDifficulty[]) {
    const opt = document.createElement("option");
    opt.value = String(n);
    opt.textContent = DIFFICULTY_LABEL[n];
    level.appendChild(opt);
  }
  level.value = "2";
  const actions = el("footer", "mg-actions gb-actions");
  const hintEl = el("span", "mg-hint", "你执黑先行 · 五子连珠获胜");
  actions.append(el("span", "gb-field-label", "难度"), level, hintEl);

  table.append(petSeat, arena, actions);
  app.append(head, table);
  ctx.root.appendChild(app);

  const speech = app.querySelector<HTMLElement>(".mg-pet-speech")!;

  let board: Board = createBoard();
  let over = false;
  let thinking = false;
  let last: [number, number] | null = null;
  let banner: HTMLElement | null = null;
  let aiTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let restoreWindow: (() => void) | null = null;
  let userWins = 0;
  let petWins = 0;
  let moves = 0;
  const undock = syncGamePetAnchor(app);
  void centerGameWindow().then((restore) => {
    if (closed) restore();
    else restoreWindow = restore;
  });

  const say = (text: string) => {
    speech.textContent = text;
  };

  const updateStatus = (text?: string) => {
    userWinsEl.textContent = `你 ${userWins} 胜`;
    petWinsEl.textContent = `桌宠 ${petWins} 胜`;
    movesEl.textContent = `第 ${moves} 手`;
    turnEl.textContent = text ?? (over ? "本局结束" : thinking ? "桌宠思考中" : "轮到你");
  };

  const stopAi = () => {
    if (aiTimer !== null) {
      clearTimeout(aiTimer);
      aiTimer = null;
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

  const paint = () => {
    boardEl.style.gridTemplateColumns = `repeat(${BOARD_SIZE}, var(--gm-cell))`;
    boardEl.replaceChildren();
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const b = el("button", "gm-cell");
        b.type = "button";
        if (over || thinking || board[r][c] !== 0) b.classList.add("disabled");
        if (last && last[0] === r && last[1] === c) b.classList.add("last");
        if (board[r][c] !== 0) {
          const stone = el("span", `gm-stone ${board[r][c] === USER ? "black" : "white"}`);
          if (last && last[0] === r && last[1] === c) stone.classList.add("is-last");
          b.appendChild(stone);
        } else if (!over && !thinking) {
          b.appendChild(el("span", "gm-ghost"));
        }
        b.addEventListener("click", () => userMove(r, c));
        boardEl.appendChild(b);
      }
    }
  };

  const end = (kicker: string, title: string, line: string) => {
    over = true;
    stopAi();
    thinking = false;
    say(line);
    paint();
    updateStatus();
    showBanner(kicker, title, line);
  };

  const petTurn = () => {
    if (over) return;
    thinking = true;
    updateStatus();
    paint();
    const difficulty = Math.max(1, Math.min(4, Number(level.value) || 2)) as GomokuDifficulty;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      const move = chooseMove(board, difficulty);
      thinking = false;
      if (!move) {
        if (isFull(board)) end("平局", "棋盘满了", "棋盘满了，谁也没连成五子。握手言和。");
        else end("平局", "没有可下的位置了", "棋盘满了，握手言和。");
        return;
      }
      const [r, c] = move;
      board[r][c] = PET;
      last = [r, c];
      moves += 1;
      if (checkWin(board, r, c, PET)) {
        petWins += 1;
        end("对局结束", "桌宠赢了", "嘿嘿，这局我拿下啦。要不要再来？");
        return;
      }
      if (isFull(board)) {
        end("平局", "棋盘满了", "棋盘满了，握手言和。");
        return;
      }
      paint();
      updateStatus();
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
    moves += 1;
    if (checkWin(board, r, c, USER)) {
      userWins += 1;
      end("对局结束", "你赢了", "这局你赢了……我记住你的套路了。");
      return;
    }
    if (isFull(board)) {
      end("平局", "棋盘满了", "棋盘满了，握手言和。");
      return;
    }
    paint();
    const taunts = ["该我了。", "这一步有点意思。", "让我想想。", "你确定不堵我？"];
    say(taunts[Math.floor(Math.random() * taunts.length)]);
    updateStatus();
    petTurn();
  };

  const reset = () => {
    stopAi();
    board = createBoard();
    over = false;
    thinking = false;
    last = null;
    moves = 0;
    banner?.remove();
    banner = null;
    level.disabled = false;
    say("新一局。你先下黑子。");
    paint();
    updateStatus();
  };

  level.addEventListener("change", () => {
    reset();
    const d = Number(level.value) as GomokuDifficulty;
    if (d === 4) say("四档……我会认真算的。");
    else if (d === 1) say("一档？那我随便陪你玩玩。");
    hintEl.textContent = `当前 ${DIFFICULTY_LABEL[d]} · 你执黑先行`;
  });

  paint();
  updateStatus();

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
