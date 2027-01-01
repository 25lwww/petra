import { invoke } from "@tauri-apps/api/core";
import { registerFeature } from "../../app/featureRegistry";
import { sayPetLine } from "../../assistant/AssistantPanel";
import { toast } from "../../ui/Toast";
import { ttsPlayer } from "../../tts/TTSPlayer";
import { isFullscreenNow } from "../../utils/fullscreen";
import { loadSettings } from "../../utils/settings";
import { trackEvent } from "../diary/DiaryEventTracker";
import { calcPenalty } from "../progress/Rewards";
import { addAffection } from "../progress/ProgressStore";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import { renderTodoPanel } from "./TodoPanel";
import { startTodoScheduler } from "./TodoScheduler";
import { startTodoCompanion } from "./TodoCompanion";
import {
  todoProactiveContext,
  todoToolDefs,
  todoToolHandlers,
  todoToolSpecs,
} from "./TodoTools";

function parseHm(value: string): { h: number; m: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!m) return { h: 23, m: 0 };
  return { h: Math.min(23, Number(m[1])), m: Math.min(59, Number(m[2])) };
}

function isQuietHours(now: number): boolean {
  const s = loadFeatureSettings();
  if (!s.quietHours.enabled) return false;
  const { h: sh, m: sm } = parseHm(s.quietHours.start);
  const { h: eh, m: em } = parseHm(s.quietHours.end);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return false;
  const d = new Date(now);
  const cur = d.getHours() * 60 + d.getMinutes();
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

export function registerTodoFeature(): void {
  registerFeature({
    id: "todo",
    panel: {
      id: "todo",
      label: "待办",
      order: 1,
      render: renderTodoPanel,
    },
    tools: todoToolDefs,
    toolSpecs: todoToolSpecs,
    handlers: todoToolHandlers,
    proactiveContext: todoProactiveContext,
    init: () => {
      startTodoScheduler({
        now: () => Date.now(),
        isQuietHours,
        onDue: (todo, kind) => {
          const s = loadFeatureSettings();
          if (isFullscreenNow() && loadSettings().fullscreen.dndOnlySound) {
            // 全屏游戏/视频：只在到期/催促时响提示音，不弹气泡、不发系统通知
            if (kind === "due" || kind === "escalate") {
              document.dispatchEvent(new CustomEvent("reminder-sound"));
              trackEvent({ type: "reminder_done", summary: `全屏静默提醒：${todo.title}` });
            }
            return;
          }
          if (kind === "pre" || kind === "pre2") {
            const minutes =
              kind === "pre2" ? s.reminders.preMinutes2 : s.reminders.preMinutes;
            const message = `还有 ${minutes} 分钟：${todo.title}`;
            sayPetLine(message);
            toast(message);
            if (s.reminders.tts) ttsPlayer.speak(message);
            return;
          }
          const message =
            kind === "escalate" ? `还在等你：${todo.title}` : `到点啦：${todo.title}`;
          // 复用 Petra 自带的“模型头顶大气泡 + 提示音”
          document.dispatchEvent(new CustomEvent("reminder-due", { detail: { text: message } }));
          trackEvent({ type: "reminder_done", summary: message });
          if (s.reminders.tts) ttsPlayer.speak(message);
          if (s.reminders.systemNotification) {
            void invoke("send_notification", { title: "人升系统", body: message }).catch(() => {
              /* 通知失败不影响大气泡 */
            });
          }
        },
        onOverdue: (todo) => {
          // 只在这里结算好感；提醒文案交给 onDue，避免同一秒连弹两条
          addAffection(-calcPenalty(todo.importance, todo.difficulty));
          console.info(`[todo] overdue: ${todo.title}`);
        },
        onSummary: (count) => {
          if (isFullscreenNow() && loadSettings().fullscreen.dndOnlySound) return;
          const message = `免打扰结束啦，期间有 ${count} 条待办到期，今天补上好不好？`;
          sayPetLine(message);
          if (loadFeatureSettings().reminders.tts) ttsPlayer.speak(message);
        },
      });
      startTodoCompanion();
    },
  });
}
