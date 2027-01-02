/**
 * 右键「👚 快速切换」里的定时轮换逻辑。
 *
 * 规则（和用户确认过）：
 * - 默认关闭；默认每 30 分钟，单位分钟 1~1440、小时 1~24（整数）。
 * - 开启后先等一个完整间隔才第一次切换；关闭再开启从零计时。
 * - 只轮换「已导入」模型，绝不自动切到内置模型；当前是内置时，到点切到导入模型。
 * - 手动切换不重置倒计时；顺序可先设为随机，定时开启后才实际生效。
 * - 没有可切换的导入模型时保持当前并提示一次；重启保留配置但重新计时。
 */

export type ModelSwitchOrder = "sequential" | "random";
export type ModelSwitchUnit = "minutes" | "hours";

export interface QuickSwitchSettings {
  timerEnabled: boolean;
  intervalValue: number;
  intervalUnit: ModelSwitchUnit;
  order: ModelSwitchOrder;
}

export const DEFAULT_QUICK_SWITCH: QuickSwitchSettings = {
  timerEnabled: false,
  intervalValue: 30,
  intervalUnit: "minutes",
  order: "sequential",
};

export function normalizeQuickSwitchSettings(raw: unknown): QuickSwitchSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const intervalUnit: ModelSwitchUnit = o.intervalUnit === "hours" ? "hours" : "minutes";
  const max = intervalUnit === "hours" ? 24 : 1440;
  let value = Number(o.intervalValue);
  if (!Number.isFinite(value)) value = intervalUnit === "hours" ? 1 : 30;
  value = Math.max(1, Math.min(max, Math.round(value)));
  return {
    timerEnabled: o.timerEnabled === true,
    intervalValue: value,
    intervalUnit,
    order: o.order === "random" ? "random" : "sequential",
  };
}

export function quickSwitchIntervalMs(cfg: QuickSwitchSettings): number {
  const c = normalizeQuickSwitchSettings(cfg);
  return c.intervalValue * (c.intervalUnit === "hours" ? 3_600_000 : 60_000);
}

export function stepQuickSwitchInterval(
  value: number,
  unit: ModelSwitchUnit,
  delta: number,
): number {
  const max = unit === "hours" ? 24 : 1440;
  return Math.max(1, Math.min(max, Math.round(value) + Math.round(delta)));
}

/** 切换单位时尽量保持时长：30 分钟 → 1 小时；2 小时 → 120 分钟。 */
export function convertQuickSwitchUnit(
  value: number,
  from: ModelSwitchUnit,
  to: ModelSwitchUnit,
): number {
  if (from === to) return stepQuickSwitchInterval(value, to, 0);
  if (from === "minutes" && to === "hours") {
    return Math.max(1, Math.min(24, Math.round(value / 60) || 1));
  }
  return Math.max(1, Math.min(1440, Math.round(value) * 60));
}

/**
 * 从已导入模型列表里选下一个：
 * - 顺序：按 list_models 的排序循环；当前不在导入列表（例如内置）时从第一个开始。
 * - 随机：从「除当前模型外」的导入模型里随机；只剩当前一个时返回 null（不重复加载）。
 * - 列表为空 / 没有别的可选项时返回 null。
 */
export function nextImportedModel(
  models: string[],
  currentName: string | null,
  currentIsImported: boolean,
  order: ModelSwitchOrder,
  rand: () => number = Math.random,
): string | null {
  const list = models.filter((n) => typeof n === "string" && n.length > 0);
  if (!list.length) return null;
  const currentInList = !!(currentIsImported && currentName && list.includes(currentName));

  if (order === "random") {
    const candidates = currentInList ? list.filter((n) => n !== currentName) : list.slice();
    if (!candidates.length) return null;
    const r = Number(rand());
    const i = Number.isFinite(r) ? Math.max(0, Math.min(candidates.length - 1, Math.floor(r * candidates.length))) : 0;
    return candidates[i];
  }

  if (currentInList) {
    if (list.length <= 1) return null;
    const idx = list.indexOf(currentName as string);
    return list[(idx + 1) % list.length];
  }
  return list[0];
}

export interface QuickSwitchDeps {
  getConfig: () => QuickSwitchSettings;
  listImported: () => Promise<string[]>;
  current: () => { type: string; name?: string };
  /** 切到已导入模型；成功返回 true。不要在这个回调里再弹提示，由控制器统一提示。 */
  switchToImported: (name: string) => Promise<boolean>;
  notify: (message: string, kind?: "info" | "warn") => void;
}

/**
 * 定时器控制器：每次 interval 到期后重新拉取导入列表，再按顺序/随机挑一个。
 * 切模型（PSD 解析/WebGL 重建）可能比 interval 慢，所以 tick 用 Promise 链串行化，
 * 且每个 tick 完成才排下一个，不会重叠。generation 用于让关闭/改间隔时旧的 tick 失效。
 */
export class QuickSwitchController {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private warned = false;
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly deps: QuickSwitchDeps) {}

  /** resetTimer=true：开关/间隔/单位变化或启动时，从零开始计时；false：只同步顺序。 */
  sync(resetTimer = true): void {
    if (!resetTimer) return;
    this.clearTimer();
    this.generation++;
    this.warned = false;
    this.arm(this.generation);
  }

  stop(): void {
    this.clearTimer();
    this.generation++;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private arm(gen: number): void {
    if (gen !== this.generation) return;
    const cfg = this.deps.getConfig();
    if (!cfg.timerEnabled) return;
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.enqueue(gen);
    }, quickSwitchIntervalMs(cfg));
  }

  private enqueue(gen: number): void {
    this.chain = this.chain
      .then(async () => {
        if (gen !== this.generation) return;
        const cfg = this.deps.getConfig();
        if (!cfg.timerEnabled) return;
        try {
          const models = await this.deps.listImported();
          if (gen !== this.generation) return;
          const cur = this.deps.current();
          const next = nextImportedModel(models, cur.name ?? null, cur.type === "import", cfg.order);
          if (!next) {
            if (!this.warned) {
              this.warned = true;
              this.deps.notify(
                models.length ? "定时切换：没有其他已导入模型可切换" : "定时切换：还没有导入模型，暂时不会切换",
                "info",
              );
            }
          } else {
            this.warned = false;
            const ok = await this.deps.switchToImported(next);
            if (ok && gen === this.generation) {
              this.deps.notify(`定时切换：已切换到 ${next.replace(/\.psd$/i, "")}`, "info");
            }
          }
        } catch (e) {
          if (gen === this.generation) {
            this.deps.notify(`定时切换失败：${e instanceof Error ? e.message : String(e)}`, "warn");
          }
        } finally {
          if (gen === this.generation) this.arm(gen);
        }
      })
      .catch(() => {
        if (gen === this.generation) this.arm(gen);
      });
  }
}
