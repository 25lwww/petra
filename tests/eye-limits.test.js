// 眼球按方向限位：左右上下各自独立，0~1 倍率，非法值按 1（不限制）
const assert = require("assert");
const { clampEyeOffset, eyeLimitFactor } = require("./build/utils/eyeLimits.js");

// 1) 全部 1 = 不限制
let r = clampEyeOffset(0.9, -0.8, { left: 1, right: 1, up: 1, down: 1 });
assert.deepStrictEqual(r, { x: 0.9, y: -0.8 });

// 2) 方向各自生效：右移 0.4 限位、左移 0.25 限位；上移 0.5、下移 0.2
const lim = { left: 0.25, right: 0.4, up: 0.5, down: 0.2 };
r = clampEyeOffset(1, 0, lim);       // 向右顶到 0.4
assert.strictEqual(r.x, 0.4);
r = clampEyeOffset(-1, 0, lim);      // 向左顶到 -0.25
assert.strictEqual(r.x, -0.25);
r = clampEyeOffset(0, -1, lim);      // 向上（负 Y）顶到 -0.5
assert.strictEqual(r.y, -0.5);
r = clampEyeOffset(0, 1, lim);       // 向下（正 Y）顶到 0.2
assert.strictEqual(r.y, 0.2);
// 在范围内不动
r = clampEyeOffset(0.2, -0.1, lim);
assert.deepStrictEqual(r, { x: 0.2, y: -0.1 });
// 左右互不影响：只限右边不会限制左边
r = clampEyeOffset(-1, 0, { right: 0.1 });
assert.strictEqual(r.x, -1);

// 3) 缺省 / 非法值按 1；超范围夹到 0~1
assert.strictEqual(eyeLimitFactor(undefined), 1);
assert.strictEqual(eyeLimitFactor(NaN), 1);
assert.strictEqual(eyeLimitFactor(2), 1);
assert.strictEqual(eyeLimitFactor(-1), 0);
r = clampEyeOffset(0.8, 0.8, { left: 5, down: -3 });
assert.deepStrictEqual(r, { x: 0.8, y: 0 });

// 4) 0 = 该方向完全不移动，但仍保留该侧相反方向与其他方向的默认幅度
r = clampEyeOffset(0.7, 0.9, { right: 0, up: 0 });
assert.deepStrictEqual(r, { x: 0, y: 0.9 });
r = clampEyeOffset(-0.7, -0.9, { right: 0 });
assert.deepStrictEqual(r, { x: -0.7, y: -0.9 });
r = clampEyeOffset(0, -0.9, { up: 0 });
assert.deepStrictEqual(r, { x: 0, y: 0 });

console.log("eye-limits: pass");
