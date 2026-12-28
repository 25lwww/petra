/**
 * 主动关心：早间简报、晚间复盘、久坐提醒。
 * 只做本地文案，零 token；调度器负责待办到期，这里负责“陪伴感”。
 */

import { invoke } from "@tauri-apps/api/core";
import { sayPetLine } from "../../assistant/AssistantPanel";
import { ttsPlayer } from "../../tts/TTSPlayer";
import { isFullscreenNow } from "../../utils/fullscreen";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import { loadProgress } from "../progress/ProgressStore";
import { listTodos } from "./TodoStore";

let timer: ReturnType<typeof setInterval> | null = null;
let lastMorning = "";
let lastEvening = "";
let lastIdleNudge = 0;

function dateKey(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function titles(todos: ReturnType<typeof listTodos>, max = 3): string {
  return todos.slice(0, max).map((t) => `「${t.title}」`).join("、");
}

function speakLine(text: string): void {
  sayPetLine(text);
  if (loadFeatureSettings().reminders.tts) ttsPlayer.speak(text);
}

async function tick(): Promise<void> {
  if (isFullscreenNow()) return;
  const now = new Date();
  const key = dateKey(now);
  const hour = now.getHours();

  if (hour >= 8 && hour < 12 && lastMorning !== key) {
    lastMorning = key;
    const today = listTodos("today");
    if (today.length > 0) {
      speakLine(`早上好～今天有 ${today.length} 条待办：${titles(today)}。先从哪件开始？`);
    }
  }

  if (hour >= 21 && hour < 23 && lastEvening !== key) {
    lastEvening = key;
    const progress = loadProgress();
    const today = listTodos("today");
    const pending = today.filter((t) => t.status === "active");
    if (pending.length > 0) {
      speakLine(
        `今天完成了 ${progress.stats.completedToday} 条，还有 ${pending.length} 条没做：${titles(pending)}。要顺延到明天吗？`,
      );
    } else if (progress.stats.completedToday > 0) {
      speakLine(`今天完成了 ${progress.stats.completedToday} 条，辛苦啦，早点休息。`);
    }
  }

  // 久坐：只在 9–22 点、每 2 小时最多提醒一次
  if (hour >= 9 && hour < 22 && Date.now() - lastIdleNudge > 2 * 60 * 60 * 1000) {
    try {
      const idle = await invoke<number>("get_idle_seconds");
      if (idle >= 45 * 60) {
        const pending = listTodos("today").filter((t) => t.type !== "infinite");
        if (pending.length > 0) {
          speakLine("坐了挺久啦，起来走两步、喝口水，回来再继续。");
          lastIdleNudge = Date.now();
        }
      }
    } catch {
      /* 非 Tauri 环境 / 命令不可用时忽略 */
    }
  }
}

export function startTodoCompanion(): void {
  if (timer !== null) return;
  void tick();
  timer = setInterval(() => void tick(), 60_000);
}

export function stopTodoCompanion(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}
