/**
 * 眼球偏移按方向限位（纯逻辑，便于单测）。
 *
 * 输入为最终视线驱动值：正 X = 向右，正 Y = 向下（与 PsdRuntime 的
 * `x += eyeX * 11; y += eyeY * 6` 及鼠标光标方向一致）。
 * 每个方向一个 0~1 的倍率（1 = 不额外限制，0 = 该方向完全不动；缺省/非法值按 1 处理）。
 */
export interface EyeLimitParams {
  left?: number;
  right?: number;
  up?: number;
  down?: number;
}

export function eyeLimitFactor(v: number | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
}

export function clampEyeOffset(
  x: number,
  y: number,
  p: EyeLimitParams,
): { x: number; y: number } {
  const left = eyeLimitFactor(p.left);
  const right = eyeLimitFactor(p.right);
  const up = eyeLimitFactor(p.up);
  const down = eyeLimitFactor(p.down);
  const cleanX = Math.min(Math.max(x, -left), right);
  const cleanY = Math.min(Math.max(y, -up), down);
  return {
    // `+ 0` 把 -0 归一成 0，避免下游拿到 -0 引起无意义的比较差异
    x: cleanX + 0,
    y: cleanY + 0,
  };
}
