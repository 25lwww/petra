/**
 * 功能设置：风格预设 + 高级覆盖 + 免打扰 + 激励语/升级台词模式 + 自动保存。
 * 注：全屏应用策略已迁到 Petra 主设置（控制面板「外观 → 行为」→ settings.fullscreen）。
 */

import { loadJson, saveJson } from "../shared/storage";

export type CompanionStyle = "gentle" | "standard" | "strict";
export type LineMode = "template" | "api";

export interface FeatureSettings {
  schemaVersion: 1;
  style: CompanionStyle;
  quietHours: { enabled: boolean; start: string; end: string };
  reminders: {
    /** 第一次提前提醒（分钟，0=不提醒） */
    preMinutes: number;
    /** 第二次提前提醒（分钟，0=不提醒；严格模式用） */
    preMinutes2: number;
    escalateCount: number;
    escalateInterval: number;
    dailyCapPerTask: number;
    systemNotification: boolean;
    tts: boolean;
  };
  encouragement: { mode: LineMode };
  levelUp: { mode: LineMode };
  infiniteRewardMultiplier: number;
  autoSave: {
    enabled: boolean;
    intervalMinutes: number;
    /** 备份文件夹（手动导出与定时保存都写到这里）；为空表示还没选 */
    backupDir: string;
  };
}

const KEY = "petra.features.settings.v1";

export function preset(style: CompanionStyle): FeatureSettings {
  const base: FeatureSettings = {
    schemaVersion: 1,
    style,
    quietHours: { enabled: true, start: "23:00", end: "08:00" },
    reminders: {
      preMinutes: 0,
      preMinutes2: 0,
      escalateCount: 1,
      escalateInterval: 30,
      dailyCapPerTask: 2,
      systemNotification: false,
      tts: false,
    },
    encouragement: { mode: "template" },
    levelUp: { mode: "template" },
    infiniteRewardMultiplier: 0.3,
    autoSave: { enabled: false, intervalMinutes: 30, backupDir: "" },
  };
  if (style === "standard") {
    base.reminders = {
      ...base.reminders,
      preMinutes: 15,
      preMinutes2: 0,
      escalateCount: 2,
      escalateInterval: 15,
      dailyCapPerTask: 3,
      systemNotification: true,
    };
  } else if (style === "strict") {
    base.reminders = {
      ...base.reminders,
      preMinutes: 30,
      preMinutes2: 10,
      escalateCount: 3,
      escalateInterval: 10,
      dailyCapPerTask: 5,
      systemNotification: true,
      // TTS 还没接入，先保持关闭，避免设置看起来生效但实际不出声
      tts: false,
    };
  }
  return base;
}

function normalize(raw: Partial<FeatureSettings> | null | undefined): FeatureSettings {
  const style: CompanionStyle =
    raw?.style === "standard" || raw?.style === "strict" || raw?.style === "gentle"
      ? raw.style
      : "gentle";
  const base = preset(style);
  const src = raw ?? {};
  return {
    ...base,
    ...src,
    schemaVersion: 1,
    style,
    quietHours: { ...base.quietHours, ...(src.quietHours ?? {}) },
    reminders: { ...base.reminders, ...(src.reminders ?? {}) },
    encouragement: { ...base.encouragement, ...(src.encouragement ?? {}) },
    levelUp: { ...base.levelUp, ...(src.levelUp ?? {}) },
    autoSave: { ...base.autoSave, ...(src.autoSave ?? {}) },
  };
}

export function loadFeatureSettings(): FeatureSettings {
  const raw = loadJson<Partial<FeatureSettings>>(KEY, {}, (v): v is Partial<FeatureSettings> => {
    return !!v && typeof v === "object";
  });
  return normalize(raw);
}

export function saveFeatureSettings(settings: FeatureSettings): void {
  saveJson(KEY, normalize(settings));
}

export function importFeatureSettings(raw: unknown): FeatureSettings {
  if (!raw || typeof raw !== "object") throw new Error("设置数据格式不正确");
  const next = normalize(raw as Partial<FeatureSettings>);
  saveFeatureSettings(next);
  return next;
}

export function applyPreset(style: CompanionStyle): FeatureSettings {
  const current = loadFeatureSettings();
  const next = preset(style);
  // 自动保存（含备份文件夹）是用户自己的选择，不要被风格切换重置
  next.autoSave = current.autoSave;
  saveFeatureSettings(next);
  return next;
}
