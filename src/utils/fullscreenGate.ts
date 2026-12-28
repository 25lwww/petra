/**
 * 全屏状态防抖闸门（纯逻辑，便于单元测试）。
 *
 * 单次采样可能因窗口切换瞬间抖动（alt-tab、全屏切换动画）而翻来覆去，
 * 若每次都上报会导致桌宠被反复隐藏/显示。要求连续 `confirmSamples` 次采样一致
 * 才真正改变状态并上报一次。
 */
export interface FullscreenGate {
  /** 喂入一次采样；状态真正变化时返回新状态，否则返回 null */
  feed(sample: boolean): boolean | null;
  /** 重置到初始状态（非全屏） */
  reset(): void;
}

export function createFullscreenGate(confirmSamples = 2): FullscreenGate {
  const need = Math.max(1, Math.floor(confirmSamples));
  let state = false;
  let pending: boolean | null = null;
  let count = 0;
  return {
    feed(sample: boolean): boolean | null {
      if (sample === state) {
        pending = null;
        count = 0;
        return null;
      }
      if (pending === sample) {
        count += 1;
      } else {
        pending = sample;
        count = 1;
      }
      if (count >= need) {
        state = sample;
        pending = null;
        count = 0;
        return state;
      }
      return null;
    },
    reset(): void {
      state = false;
      pending = null;
      count = 0;
    },
  };
}
