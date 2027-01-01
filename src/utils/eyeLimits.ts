/**
 * 眼球偏移按方向调节（纯逻辑，便于单测）。
 *
 * 输入为最终视线驱动值：正 X = 向右，正 Y = 向下（与 PsdRuntime 的
 * `x += eyeX * 11; y += eyeY * 6` 及鼠标光标方向一致）。
 * 每个方向一个 0~2 的倍率：0 = 该方向完全不动，1 = 原始幅度（默认），2 = 放大一倍；
 * 缺省 / 非有限数值按 1 处理。
 */
export interface EyeLimitParams {
  left?: number;
  right?: number;
  up?: number;
  down?: number;
}

export function eyeLimitFactor(v: number | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1;
}

/** 按方向缩放：负方向（左/上）用 left/up 倍率，正方向（右/下）用 right/down 倍率 */
export function clampEyeOffset(
  x: number,
  y: number,
  p: EyeLimitParams,
): { x: number; y: number } {
  const left = eyeLimitFactor(p.left);
  const right = eyeLimitFactor(p.right);
  const up = eyeLimitFactor(p.up);
  const down = eyeLimitFactor(p.down);
  const outX = x < 0 ? x * left : x * right;
  const outY = y < 0 ? y * up : y * down;
  return {
    // `+ 0` 把 -0 归一成 0，避免下游拿到 -0 引起无意义的比较差异
    x: outX + 0,
    y: outY + 0,
  };
}
