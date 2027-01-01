// 眼球按方向倍率调节：左右上下各自独立，0~2（1=原始幅度，2=放大一倍），非法值按 1
const assert = require("assert");
const { clampEyeOffset, eyeLimitFactor } = require("./build/utils/eyeLimits.js");

// 1) 全部 1 = 原始幅度（数值不变）
let r = clampEyeOffset(0.9, -0.8, { left: 1, right: 1, up: 1, down: 1 });
assert.deepStrictEqual(r, { x: 0.9, y: -0.8 });

// 2) 0~1：缩小对应方向（比例缩放，非硬钳制）
const lim = { left: 0.5, right: 0.25, up: 0.4, down: 0.2 };
assert.strictEqual(clampEyeOffset(0.8, 0, lim).x, 0.2);      // 向右 ×0.25
assert.strictEqual(clampEyeOffset(-0.8, 0, lim).x, -0.4);    // 向左 ×0.5
assert.strictEqual(clampEyeOffset(0, -0.5, lim).y, -0.2);    // 向上（负 Y）×0.4
assert.strictEqual(clampEyeOffset(0, 0.5, lim).y, 0.1);      // 向下（正 Y）×0.2

// 3) 1~2：放大对应方向（参数范围上限 2.0）
const amp = { left: 1.5, right: 2, up: 1.25, down: 1.8 };
assert.strictEqual(clampEyeOffset(0.5, 0, amp).x, 1);        // 向右 ×2
assert.strictEqual(clampEyeOffset(-0.5, 0, amp).x, -0.75);   // 向左 ×1.5
assert.strictEqual(clampEyeOffset(0, -0.4, amp).y, -0.4 * 1.25 - 0); // 向上 ×1.25
assert.ok(Math.abs(clampEyeOffset(0, 0.5, amp).y - 0.9) < 1e-9);     // 向下 ×1.8

// 4) 方向互不影响：只放大右边不改变左边
r = clampEyeOffset(-0.5, 0, { right: 2 });
assert.strictEqual(r.x, -0.5);

// 5) 缺省 / 非法值按 1；范围夹到 0~2
assert.strictEqual(eyeLimitFactor(undefined), 1);
assert.strictEqual(eyeLimitFactor(NaN), 1);
assert.strictEqual(eyeLimitFactor(3), 2);
assert.strictEqual(eyeLimitFactor(-1), 0);
assert.deepStrictEqual(clampEyeOffset(0.8, 0.8, { left: 5, down: -3 }), { x: 0.8, y: 0 });
assert.deepStrictEqual(clampEyeOffset(0.5, -0.5, { right: 3, up: 9 }), { x: 1, y: -1 });

// 6) 0 = 该方向完全不移动，其他方向保持默认（1）
r = clampEyeOffset(0.7, 0.9, { right: 0, up: 0 });
assert.deepStrictEqual(r, { x: 0, y: 0.9 });
r = clampEyeOffset(0, -0.9, { up: 0 });
assert.deepStrictEqual(r, { x: 0, y: 0 });
// 0 值输入不会产生 -0
assert.ok(Object.is(clampEyeOffset(0, 0, lim).x, 0));
assert.ok(Object.is(clampEyeOffset(0, 0, lim).y, 0));

console.log("eye-limits: pass");
