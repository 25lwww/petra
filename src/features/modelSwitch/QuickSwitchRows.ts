/**
 * 「👚 快速切换 → 配置」子菜单：定时切换开关、时间设定、切换顺序。
 * 时间设定复用整点免打扰时段的 ▼/▲ 行内控件样式（.hq-inline*），
 * 通过 read() 实时读当前设置，避免存快照导致点了 ▲▼ 数字不刷新。
 */
import type { MenuItemSpec } from "../../ui/ContextMenu";
import {
  convertQuickSwitchUnit,
  stepQuickSwitchInterval,
  type QuickSwitchSettings,
} from "./QuickSwitch";

export function buildQuickSwitchConfigItems(
  read: () => QuickSwitchSettings,
  onChange: (patch: Partial<QuickSwitchSettings>) => void,
): MenuItemSpec[] {
  const intervalRow = (row: HTMLElement) => {
    const wrap = document.createElement("span");
    wrap.className = "hq-inline";

    const down = document.createElement("button");
    down.type = "button";
    down.className = "hq-inline-btn";
    down.textContent = "▼";
    down.title = "减少 1";

    const value = document.createElement("span");
    value.className = "hq-inline-val";

    const up = document.createElement("button");
    up.type = "button";
    up.className = "hq-inline-btn";
    up.textContent = "▲";
    up.title = "增加 1";

    const unit = document.createElement("button");
    unit.type = "button";
    unit.className = "hq-inline-btn qs-unit";
    unit.style.width = "auto";
    unit.style.padding = "3px 7px";
    unit.title = "点击切换 分钟 / 小时";

    const paint = () => {
      const cfg = read();
      value.textContent = String(cfg.intervalValue).padStart(2, "0");
      unit.textContent = cfg.intervalUnit === "hours" ? "小时" : "分钟";
    };
    paint();

    down.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const cfg = read();
      onChange({ intervalValue: stepQuickSwitchInterval(cfg.intervalValue, cfg.intervalUnit, -1) });
      paint();
    });
    up.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const cfg = read();
      onChange({ intervalValue: stepQuickSwitchInterval(cfg.intervalValue, cfg.intervalUnit, 1) });
      paint();
    });
    unit.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const cfg = read();
      const next = cfg.intervalUnit === "hours" ? "minutes" : "hours";
      onChange({
        intervalUnit: next,
        intervalValue: convertQuickSwitchUnit(cfg.intervalValue, cfg.intervalUnit, next),
      });
      paint();
    });

    wrap.append(down, value, up, unit);
    row.appendChild(wrap);
  };

  const cfg = read();
  return [
    {
      id: "quick-switch-timer",
      label: "定时切换",
      state: cfg.timerEnabled ? "开" : "关",
      onPick: () => onChange({ timerEnabled: !read().timerEnabled }),
    },
    {
      id: "quick-switch-interval",
      label: "时间设定",
      control: intervalRow,
    },
    {
      id: "quick-switch-order",
      label: "切换顺序",
      state: cfg.order === "random" ? "随机" : "顺序",
      onPick: () => onChange({ order: read().order === "random" ? "sequential" : "random" }),
    },
  ];
}
