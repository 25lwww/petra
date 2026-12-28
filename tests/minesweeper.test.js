const assert = require("assert");
const m = require("./build/games/minesweeper/logic.js");

const game = m.createGame(9, 9, 10);
assert.strictEqual(game.cells.length, 9);
const first = m.clickCell(game, 4, 4, () => 0.5);
assert.strictEqual(first.changed, true);
assert.strictEqual(game.started, true);
assert.strictEqual(game.cells[4][4].mine, false, "首点安全");
assert.ok(game.cells[4][4].revealed, "首点翻开");

m.toggleFlag(game, 0, 0);
assert.strictEqual(game.cells[0][0].flagged, true, "插旗");
m.toggleFlag(game, 0, 0);
assert.strictEqual(game.cells[0][0].flagged, false, "取消旗");

// 把非雷格全部翻开 -> 胜利
for (let r = 0; r < game.rows; r++) {
  for (let c = 0; c < game.cols; c++) {
    if (!game.cells[r][c].mine && !game.cells[r][c].revealed) m.clickCell(game, r, c, () => 0.5);
  }
}
assert.strictEqual(game.won, true, "排完雷胜利");
assert.strictEqual(game.over, true);

const g2 = m.createGame(9, 9, 10);
m.clickCell(g2, 2, 2, () => 0.1);
const mines = m.mineCells(g2);
assert.strictEqual(mines.length, 10, "雷数");
const [mr, mc] = mines[0];
assert.ok(m.petHint(g2, mr, mc, true).text.includes("有雷"), "认真提示雷");
assert.ok(m.petHint(g2, mr, mc, false).text.includes("安全"), "说谎提示安全");

console.log("minesweeper: pass");
