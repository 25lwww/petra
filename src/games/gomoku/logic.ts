/** 五子棋规则 + 四档 AI（纯逻辑，不碰 DOM）。 */

export type Stone = 0 | 1 | 2;
export type Board = Stone[][];

export const BOARD_SIZE = 15;
export const USER: Stone = 1;
export const PET: Stone = 2;
export type GomokuDifficulty = 1 | 2 | 3 | 4;

export function createBoard(size = BOARD_SIZE): Board {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => 0 as Stone));
}

export function inBounds(board: Board, r: number, c: number): boolean {
  return r >= 0 && r < board.length && c >= 0 && c < board.length;
}

export function checkWin(board: Board, row: number, col: number, player: Stone): boolean {
  if (!inBounds(board, row, col)) return false;
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of dirs) {
    let count = 1;
    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (inBounds(board, r, c) && board[r][c] === player) {
        count++;
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (count >= 5) return true;
  }
  return false;
}

export function isFull(board: Board): boolean {
  return board.every((row) => row.every((cell) => cell !== 0));
}

export function candidateMoves(board: Board, radius = 2): Array<[number, number]> {
  const size = board.length;
  let hasStone = false;
  const set = new Set<string>();
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] === 0) continue;
      hasStone = true;
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(board, nr, nc) && board[nr][nc] === 0) set.add(`${nr},${nc}`);
        }
      }
    }
  }
  if (!hasStone) {
    const mid = Math.floor(size / 2);
    return [[mid, mid]];
  }
  return [...set].map((k) => k.split(",").map(Number) as [number, number]);
}

function patternScore(total: number, openEnds: number): number {
  if (total >= 5) return 2_000_000;
  if (total === 4) return openEnds === 2 ? 260_000 : openEnds === 1 ? 32_000 : 0;
  if (total === 3) return openEnds === 2 ? 18_000 : openEnds === 1 ? 1_400 : 0;
  if (total === 2) return openEnds === 2 ? 900 : openEnds === 1 ? 120 : 0;
  if (total === 1) return openEnds === 2 ? 40 : 8;
  return 0;
}

export function moveScore(board: Board, row: number, col: number, player: Stone): number {
  if (!inBounds(board, row, col) || board[row][col] !== 0) return -1;
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  let total = 0;
  for (const [dr, dc] of dirs) {
    let count = 1;
    let open = 0;
    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (inBounds(board, r, c) && board[r][c] === player) {
        count++;
        r += dr * sign;
        c += dc * sign;
      }
      if (inBounds(board, r, c) && board[r][c] === 0) open++;
    }
    total += patternScore(count, open);
  }
  return total;
}

function findWin(board: Board, player: Stone, moves: Array<[number, number]>): [number, number] | null {
  for (const [r, c] of moves) {
    board[r][c] = player;
    const win = checkWin(board, r, c, player);
    board[r][c] = 0;
    if (win) return [r, c];
  }
  return null;
}

function bestByScore(board: Board, player: Stone, moves: Array<[number, number]>): [number, number] | null {
  let best: [number, number] | null = null;
  let bestScore = -Infinity;
  for (const [r, c] of moves) {
    const own = moveScore(board, r, c, player);
    const opp = moveScore(board, r, c, player === PET ? USER : PET);
    const score = own + opp * 0.9;
    if (score > bestScore) {
      bestScore = score;
      best = [r, c];
    }
  }
  return best;
}

function pick<T>(items: T[], rand: () => number): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(rand() * items.length)] ?? items[0];
}

export function chooseMove(
  board: Board,
  difficulty: GomokuDifficulty,
  rand: () => number = Math.random,
): [number, number] | null {
  const moves = candidateMoves(board);
  if (moves.length === 0) return null;

  // 能赢先赢，能堵先堵；四档都遵守这条底线（低难度故意留一点失误）
  const win = findWin(board, PET, moves);
  if (win) return win;
  const block = findWin(board, USER, moves);
  if (block && difficulty >= 2) return block;

  if (difficulty === 1) return pick(moves, rand);

  const scored = moves
    .map(([r, c]) => {
      const own = moveScore(board, r, c, PET);
      const opp = moveScore(board, r, c, USER);
      return { r, c, score: own + opp * 1.05 + (difficulty >= 3 ? opp * 0.25 : 0) };
    })
    .sort((a, b) => b.score - a.score);

  if (difficulty === 2) {
    const top = scored.slice(0, 3);
    const chosen = pick(top, rand);
    return chosen ? [chosen.r, chosen.c] : null;
  }

  if (difficulty === 3) {
    const top = scored.slice(0, 2);
    return top.length ? [top[0].r, top[0].c] : null;
  }

  // 第四档：两层搜索（AI 下完，人类最强回应），在候选前 8 手里选最稳的
  const top = scored.slice(0, 8);
  let best: [number, number] | null = null;
  let bestValue = -Infinity;
  for (const m of top) {
    board[m.r][m.c] = PET;
    if (checkWin(board, m.r, m.c, PET)) {
      board[m.r][m.c] = 0;
      return [m.r, m.c];
    }
    const replies = candidateMoves(board, 1);
    const reply = replies.length ? findWin(board, USER, replies) ?? bestByScore(board, USER, replies) : null;
    let humanValue = 0;
    if (reply) {
      board[reply[0]][reply[1]] = USER;
      humanValue = moveScore(board, reply[0], reply[1], USER);
      board[reply[0]][reply[1]] = 0;
    }
    const value = m.score - humanValue * 1.2;
    board[m.r][m.c] = 0;
    if (value > bestValue) {
      bestValue = value;
      best = [m.r, m.c];
    }
  }
  return best ?? (top.length ? [top[0].r, top[0].c] : null);
}
