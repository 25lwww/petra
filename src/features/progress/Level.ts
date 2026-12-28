/**
 * 等级与称号：纯展示，不解锁功能、不加数值。
 * 无等级上限；称号由用户自定义，显示为「称号 Lv.N」。
 */

export const DEFAULT_TITLE = "Petra";
const MAX_LEVEL = 9999;

export function expToNext(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.max(100, Math.round(100 * Math.pow(lv, 1.5)));
}

export function applyExp(
  level: number,
  exp: number,
  gain: number,
): { level: number; exp: number; gained: number } {
  let lv = Math.max(1, Math.floor(level));
  let cur = Math.max(0, Math.floor(exp)) + Math.max(0, Math.floor(gain));
  let gained = 0;
  while (cur >= expToNext(lv) && lv < MAX_LEVEL) {
    cur -= expToNext(lv);
    lv += 1;
    gained += 1;
  }
  if (lv >= MAX_LEVEL) {
    cur = 0;
  }
  return { level: lv, exp: cur, gained };
}

export function normalizeTitle(title: string | undefined): string {
  const t = (title ?? "").trim().slice(0, 20);
  return t || DEFAULT_TITLE;
}

export function formatLevel(title: string | undefined, level: number): string {
  return `${normalizeTitle(title)} Lv.${Math.max(1, Math.floor(level))}`;
}

const LEVEL_UP_LINES = [
  "升级啦！{title} 现在 {level} 级了，今天的你也很努力～",
  "叮——{title} 升到 Lv.{level} 了，继续保持！",
  "又长大一点点了。{title} Lv.{level}，离更厉害的你更近一步。",
  "等级提升！{title} 到 Lv.{level} 啦，要不要休息一下再继续？",
  "嘿嘿，{title} 升到 Lv.{level} 了，我是不是很能干？",
  "Lv.{level} 达成。{title} 把这份成长收好啦。",
  "升级成功～{title} 现在是 Lv.{level}，今天也辛苦你了。",
  "经验条满了！{title} Lv.{level}，接下来也一起慢慢来吧。",
  "{title} 升到 Lv.{level} 了。别急，稳稳地往前走就好。",
  "新的等级，新的小目标。{title} Lv.{level}，我陪着你。",
];

export function levelUpLine(
  level: number,
  title: string | undefined,
  rand: () => number = Math.random,
): string {
  const pool = LEVEL_UP_LINES;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rand() * pool.length)));
  return pool[idx]
    .replace(/\{title\}/g, normalizeTitle(title))
    .replace(/\{level\}/g, String(Math.max(1, Math.floor(level))));
}
