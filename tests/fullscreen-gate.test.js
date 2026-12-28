// 全屏状态防抖闸门测试：单次抖动不上报，连续一致才切换
const assert = require("assert");
const { createFullscreenGate } = require("./build/utils/fullscreenGate.js");

// 1) 初始非全屏；单次 fullscreen 采样不立即上报
{
  const g = createFullscreenGate(2);
  assert.strictEqual(g.feed(false), null);
  assert.strictEqual(g.feed(true), null, "单次采样不应触发进入全屏");
  assert.strictEqual(g.feed(true), true, "连续两次全屏应上报一次");
  assert.strictEqual(g.feed(true), null, "同状态不重复上报");
}

// 2) 进入全屏前的抖动（true,false,true）不应触发
{
  const g = createFullscreenGate(2);
  assert.strictEqual(g.feed(true), null);
  assert.strictEqual(g.feed(false), null);
  assert.strictEqual(g.feed(true), null);
  assert.strictEqual(g.feed(false), null);
  assert.strictEqual(g.feed(true), null);
  assert.strictEqual(g.feed(true), true);
}

// 3) 退出全屏同样要连续两次；中间一次抖动不切换
{
  const g = createFullscreenGate(2);
  g.feed(true); g.feed(true);
  assert.strictEqual(g.feed(false), null);
  assert.strictEqual(g.feed(true), null, "退全屏时一次抖动应被打断");
  assert.strictEqual(g.feed(false), null);
  assert.strictEqual(g.feed(false), false);
  assert.strictEqual(g.feed(false), null);
}

// 4) reset 回到非全屏，且清掉待确认状态
{
  const g = createFullscreenGate(2);
  g.feed(true);           // pending=true
  g.reset();
  assert.strictEqual(g.feed(true), null, "reset 后旧的待确认应失效");
  assert.strictEqual(g.feed(true), true);
  g.reset();
  assert.strictEqual(g.feed(false), null, "reset 后已是初始非全屏");
}

// 5) confirmSamples=1 时立即切换
{
  const g = createFullscreenGate(1);
  assert.strictEqual(g.feed(true), true);
  assert.strictEqual(g.feed(false), false);
}

console.log("fullscreen-gate: pass");
