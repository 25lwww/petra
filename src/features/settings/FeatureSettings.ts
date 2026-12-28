/**
 * 功能设置：风格预设 + 高级覆盖 + 免打扰 + 激励语/升级台词模式 + 自动保存。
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
  autoSave: { enabled: boolean; intervalMinutes: number };
  fullscreen: {
    /** 全屏应用时自动隐藏桌宠 */
    autoHide: boolean;
    /** 全屏时待办只响提示音，不弹大气泡/系统通知 */
    dndOnlySound: boolean;
    /** 全屏时暂停漫游、主动问候、歌词/整点播报，降低帧率 */
    reduceResources: boolean;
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
    autoSave: { enabled: false, intervalMinutes: 30 },
    fullscreen: { autoHide: true, dndOnlySound: true, reduceResources: true },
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
    fullscreen: { ...base.fullscreen, ...(src.fullscreen ?? {}) },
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
  // 自动保存/全屏策略是用户自己的选择，不要被风格切换重置
  next.autoSave = current.autoSave;
  next.fullscreen = current.fullscreen;
  saveFeatureSettings(next);
  return next;
}
