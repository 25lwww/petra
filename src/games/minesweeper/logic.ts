/** 扫雷：纯规则，不碰 DOM，方便单测与桌宠读取雷区。 */

export interface MineCell {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
}

export interface MineGame {
  rows: number;
  cols: number;
  mineCount: number;
  cells: MineCell[][];
  started: boolean;
  over: boolean;
  won: boolean;
  startedAt: number;
  endedAt: number;
  revealed: number;
}

export function createGame(rows = 9, cols = 9, mineCount = 10): MineGame {
  const cells: MineCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MineCell[] = [];
    for (let c = 0; c < cols; c++) row.push({ mine: false, revealed: false, flagged: false, adjacent: 0 });
    cells.push(row);
  }
  return {
    rows,
    cols,
    mineCount: Math.min(mineCount, rows * cols - 9),
    cells,
    started: false,
    over: false,
    won: false,
    startedAt: 0,
    endedAt: 0,
    revealed: 0,
  };
}

function forEachNeighbor(game: MineGame, row: number, col: number, fn: (r: number, c: number) => void): void {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = row + dr;
      const c = col + dc;
      if (r >= 0 && r < game.rows && c >= 0 && c < game.cols) fn(r, c);
    }
  }
}

function placeMines(game: MineGame, safeRow: number, safeCol: number, rand: () => number): void {
  const blocked = new Set<string>([`${safeRow},${safeCol}`]);
  forEachNeighbor(game, safeRow, safeCol, (r, c) => blocked.add(`${r},${c}`));
  const candidates: Array<[number, number]> = [];
  for (let r = 0; r < game.rows; r++) {
    for (let c = 0; c < game.cols; c++) {
      if (!blocked.has(`${r},${c}`)) candidates.push([r, c]);
    }
  }
  // Fisher-Yates
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const [r, c] of candidates.slice(0, game.mineCount)) game.cells[r][c].mine = true;
  for (let r = 0; r < game.rows; r++) {
    for (let c = 0; c < game.cols; c++) {
      let n = 0;
      forEachNeighbor(game, r, c, (nr, nc) => {
        if (game.cells[nr][nc].mine) n++;
      });
      game.cells[r][c].adjacent = n;
    }
  }
}

export function toggleFlag(game: MineGame, row: number, col: number): boolean {
  const cell = game.cells[row]?.[col];
  if (!cell || game.over || cell.revealed) return false;
  cell.flagged = !cell.flagged;
  return true;
}

export function clickCell(
  game: MineGame,
  row: number,
  col: number,
  rand: () => number = Math.random,
): { hitMine: boolean; changed: boolean } {
  const cell = game.cells[row]?.[col];
  if (!cell || game.over || cell.flagged) return { hitMine: false, changed: false };
  if (cell.revealed) return { hitMine: false, changed: false };

  if (!game.started) {
    placeMines(game, row, col, rand);
    game.started = true;
    game.startedAt = Date.now();
  }
  if (cell.mine) {
    game.over = true;
    game.won = false;
    game.endedAt = Date.now();
    for (const line of game.cells) for (const c of line) if (c.mine) c.revealed = true;
    return { hitMine: true, changed: true };
  }

  const stack: Array<[number, number]> = [[row, col]];
  while (stack.length > 0) {
    const [r, c] = stack.pop()!;
    const cur = game.cells[r][c];
    if (cur.revealed || cur.flagged) continue;
    cur.revealed = true;
    game.revealed += 1;
    if (cur.adjacent === 0) {
      forEachNeighbor(game, r, c, (nr, nc) => {
        if (!game.cells[nr][nc].revealed) stack.push([nr, nc]);
      });
    }
  }
  checkWin(game);
  return { hitMine: false, changed: true };
}

export function checkWin(game: MineGame): boolean {
  if (game.over) return game.won;
  const total = game.rows * game.cols;
  if (game.revealed >= total - game.mineCount) {
    game.over = true;
    game.won = true;
    game.endedAt = Date.now();
    for (const line of game.cells) for (const cell of line) if (cell.mine) cell.flagged = true;
  }
  return game.won;
}

export function flagCount(game: MineGame): number {
  let n = 0;
  for (const line of game.cells) for (const cell of line) if (cell.flagged) n++;
  return n;
}

export function remainingMines(game: MineGame): number {
  return Math.max(0, game.mineCount - flagCount(game));
}

export function safeCells(game: MineGame): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let r = 0; r < game.rows; r++) {
    for (let c = 0; c < game.cols; c++) {
      if (!game.cells[r][c].mine && !game.cells[r][c].revealed) out.push([r, c]);
    }
  }
  return out;
}

export function mineCells(game: MineGame): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let r = 0; r < game.rows; r++) {
    for (let c = 0; c < game.cols; c++) if (game.cells[r][c].mine) out.push([r, c]);
  }
  return out;
}

/**
 * 桌宠提示：truth=true 时认真说，false 时故意反着说。
 * 返回给 UI 的台词；同时暴露“说的是不是真的”，方便做表情。
 */
export function petHint(
  game: MineGame,
  row: number,
  col: number,
  truth: boolean,
): { text: string; lying: boolean } {
  const cell = game.cells[row]?.[col];
  if (!cell) return { text: "你指的地方没有格子啦。", lying: false };
  if (cell.revealed) return { text: "这格已经翻开啦，换一格？", lying: false };
  const where = `第 ${row + 1} 行第 ${col + 1} 列`;
  const hasMine = cell.mine;
  if (truth) {
    return {
      text: hasMine ? `${where}……我认真看了，那里有雷，别点。` : `${where}是安全的，放心点。`,
      lying: false,
    };
  }
  return {
    text: hasMine ? `${where}看着挺安全的，点吧～` : `${where}我总觉得有雷，你信不信？`,
    lying: true,
  };
}
