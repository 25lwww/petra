const assert = require("assert");
const g = require("./build/games/gomoku/logic.js");

{
  const b = g.createBoard();
  for (let c = 3; c <= 7; c++) b[7][c] = g.USER;
  assert.strictEqual(g.checkWin(b, 7, 5, g.USER), true, "横向五连");
  assert.strictEqual(g.checkWin(b, 7, 5, g.PET), false);
}
{
  const b = g.createBoard();
  for (let i = 0; i < 5; i++) b[3 + i][3 + i] = g.PET;
  assert.strictEqual(g.checkWin(b, 5, 5, g.PET), true, "斜向五连");
}
{
  const b = g.createBoard();
  for (let c = 4; c <= 7; c++) b[7][c] = g.USER;
  const move = g.chooseMove(b, 2);
  assert.ok(move, "AI 有落子");
  assert.ok(
    (move[0] === 7 && (move[1] === 3 || move[1] === 8)),
    `二档应堵四连，实际 ${move}`,
  );
}
{
  const b = g.createBoard();
  for (let c = 4; c <= 7; c++) b[7][c] = g.PET;
  const move = g.chooseMove(b, 4);
  assert.ok(move, "四档有落子");
  assert.ok(
    (move[0] === 7 && (move[1] === 3 || move[1] === 8)),
    `四档应直接成五，实际 ${move}`,
  );
}
{
  const b = g.createBoard();
  const move = g.chooseMove(b, 1);
  assert.deepStrictEqual(move, [7, 7], "空盘下天元");
}

console.log("gomoku: pass");
