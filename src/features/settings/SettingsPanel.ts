import { toast } from "../../ui/Toast";
import { confirmDialog } from "../../ui/ConfirmDialog";
import { configureAutoSave, exportBackupNow } from "../data/AutoSave";
import { importAll } from "../data/DataTransfer";
import {
  applyPreset,
  loadFeatureSettings,
  saveFeatureSettings,
  type CompanionStyle,
  type FeatureSettings,
  type LineMode,
} from "./FeatureSettings";
import "./settings.css";

let root: HTMLElement | null = null;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function field(label: string, control: HTMLElement): HTMLElement {
  const row = el("label", "st-field");
  row.append(el("span", "st-field-label", label), control);
  return row;
}

function num(value: number, min: number, max: number, step = 1): HTMLInputElement {
  const i = el("input", "st-input");
  i.type = "number";
  i.min = String(min);
  i.max = String(max);
  i.step = String(step);
  i.value = String(value);
  return i;
}

function time(value: string): HTMLInputElement {
  const i = el("input", "st-input");
  i.type = "time";
  i.value = value;
  return i;
}

function checkbox(checked: boolean): HTMLInputElement {
  const i = el("input", "st-check");
  i.type = "checkbox";
  i.checked = checked;
  return i;
}

function select(options: Array<[string, string]>, value: string): HTMLSelectElement {
  const s = el("select", "st-input");
  for (const [v, label] of options) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label;
    s.appendChild(opt);
  }
  s.value = value;
  return s;
}

function styleLabel(style: CompanionStyle): string {
  return style === "gentle" ? "温柔" : style === "standard" ? "标准" : "严格";
}

function paint(): void {
  if (!root) return;
  const s = loadFeatureSettings();
  root.innerHTML = "";

  const head = el("div", "st-head");
  head.append(el("div", "st-title", "设置"));
  root.appendChild(head);

  // 风格
  const styleCard = el("div", "st-card");
  styleCard.append(el("div", "st-card-title", "陪伴风格"));
  const styleRow = el("div", "st-style-row");
  for (const style of ["gentle", "standard", "strict"] as CompanionStyle[]) {
    const b = el(
      "button",
      `st-style${s.style === style ? " active" : ""}`,
      styleLabel(style),
    );
    b.type = "button";
    b.addEventListener("click", () => {
      applyPreset(style);
      toast(`已切换为${styleLabel(style)}模式`);
      paint();
    });
    styleRow.appendChild(b);
  }
  styleCard.appendChild(styleRow);
  styleCard.appendChild(
    el("div", "st-hint", "预设会改提醒频率/催促次数/系统通知；下面的高级设置可以再覆盖。"),
  );
  root.appendChild(styleCard);

  // 提醒
  const remindCard = el("div", "st-card");
  remindCard.append(el("div", "st-card-title", "提醒"));
  const pre = num(s.reminders.preMinutes, 0, 120);
  const pre2 = num(s.reminders.preMinutes2 ?? 0, 0, 120);
  const escCount = num(s.reminders.escalateCount, 0, 10);
  const escInterval = num(s.reminders.escalateInterval, 1, 180);
  const cap = num(s.reminders.dailyCapPerTask, 1, 20);
  const sys = checkbox(s.reminders.systemNotification);
  const tts = checkbox(s.reminders.tts);
  remindCard.append(
    field("第一次提前（分钟）", pre),
    field("第二次提前（分钟）", pre2),
    field("催促次数", escCount),
    field("催促间隔（分钟）", escInterval),
    field("每任务每日上限", cap),
  );
  const sysRow = el("label", "st-inline");
  sysRow.append(sys, el("span", "", "到期时同时发 Windows 系统通知"));
  remindCard.appendChild(sysRow);
  const ttsRow = el("label", "st-inline");
  ttsRow.append(tts, el("span", "", "提醒/完成台词也朗读（需先配置 Petra 语音输出）"));
  remindCard.appendChild(ttsRow);
  root.appendChild(remindCard);

  // 免打扰
  const quietCard = el("div", "st-card");
  quietCard.append(el("div", "st-card-title", "免打扰"));
  const quietOn = checkbox(s.quietHours.enabled);
  const quietRow = el("label", "st-inline");
  quietRow.append(quietOn, el("span", "", "开启免打扰"));
  const start = time(s.quietHours.start);
  const end = time(s.quietHours.end);
  quietCard.append(quietRow, field("开始", start), field("结束", end));
  quietCard.appendChild(el("div", "st-hint", "跨零点也可以；期间只静默，结束后汇总，到期扣分顺延。"));
  root.appendChild(quietCard);

  // 无限任务系数
  const infiniteCard = el("div", "st-card");
  infiniteCard.append(el("div", "st-card-title", "无限任务"));
  const mult = num(s.infiniteRewardMultiplier, 0.1, 1, 0.1);
  infiniteCard.appendChild(field("奖励系数", mult));
  infiniteCard.appendChild(el("div", "st-hint", "默认 0.3；觉得太克制可以调到 0.5。"));
  root.appendChild(infiniteCard);

  // 台词模式
  const lineCard = el("div", "st-card");
  lineCard.append(el("div", "st-card-title", "台词"));
  const encMode = select(
    [
      ["template", "本地模板"],
      ["api", "AI 即兴"],
    ],
    s.encouragement.mode,
  );
  const levelMode = select(
    [
      ["template", "本地模板"],
      ["api", "AI 即兴"],
    ],
    s.levelUp.mode,
  );
  lineCard.append(field("完成激励语", encMode), field("升级台词", levelMode));
  lineCard.appendChild(
    el("div", "st-hint", "AI 即兴会调用已配置好的大模型，3 秒超时；无响应自动调用模板。"),
  );
  root.appendChild(lineCard);

  // 数据
  const dataCard = el("div", "st-card");
  dataCard.append(el("div", "st-card-title", "备份"));
  const autoOn = checkbox(s.autoSave.enabled);
  const autoRow = el("label", "st-inline");
  autoRow.append(autoOn, el("span", "", "定时自动保存到桌面"));
  const autoInterval = num(s.autoSave.intervalMinutes, 5, 240);
  dataCard.append(autoRow, field("自动保存间隔（分钟）", autoInterval));

  const dataBtns = el("div", "st-data-btns");
  const exportBtn = el("button", "st-data-btn", "导出数据");
  exportBtn.type = "button";
  exportBtn.addEventListener("click", () => {
    void exportBackupNow().then((path) => {
      if (path) toast(`已导出到桌面：${path}`);
      else toast("导出失败，请查看日志", "warn");
    });
  });
  const importBtn = el("button", "st-data-btn", "导入数据");
  importBtn.type = "button";
  const fileInput = el("input", "st-hidden-file");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void confirmDialog("导入会覆盖当前待办/商店/进度/设置，确定继续？", {
      danger: true,
      confirmText: "导入",
    }).then((ok) => {
      if (!ok) {
        fileInput.value = "";
        return;
      }
      void file
        .text()
        .then((text) => {
          importAll(text);
          configureAutoSave();
          toast("导入成功");
          paint();
        })
        .catch((e) => toast(e instanceof Error ? e.message : String(e), "warn"));
    });
  });
  importBtn.addEventListener("click", () => fileInput.click());
  dataBtns.append(exportBtn, importBtn, fileInput);
  dataCard.appendChild(dataBtns);
  dataCard.appendChild(
    el("div", "st-hint", "备份包含待办/商店/进度/设置，不含 API Key。自动保存会写桌面的 petra-autosave.json。"),
  );
  root.appendChild(dataCard);

  // 全屏应用
  const fullCard = el("div", "st-card");
  fullCard.append(el("div", "st-card-title", "全屏应用"));
  const autoHide = checkbox(s.fullscreen.autoHide);
  const dndOnlySound = checkbox(s.fullscreen.dndOnlySound);
  const reduceResources = checkbox(s.fullscreen.reduceResources);
  const autoHideRow = el("label", "st-inline");
  autoHideRow.append(autoHide, el("span", "", "全屏游戏/视频时自动隐藏桌宠"));
  const dndRow = el("label", "st-inline");
  dndRow.append(dndOnlySound, el("span", "", "全屏时待办只响提示音，不弹大气泡/系统通知"));
  const reduceRow = el("label", "st-inline");
  reduceRow.append(reduceResources, el("span", "", "全屏时暂停漫游/主动问候/歌词，降低帧率"));
  fullCard.append(autoHideRow, dndRow, reduceRow);
  fullCard.appendChild(
    el("div", "st-hint", "窗口化工作时桌宠保持置顶；全屏应用退出后自动恢复。"),
  );
  root.appendChild(fullCard);

  const save = el("button", "st-save", "保存高级设置");
  save.type = "button";
  save.addEventListener("click", () => {
    const next: FeatureSettings = {
      ...s,
      quietHours: {
        enabled: quietOn.checked,
        start: start.value || "23:00",
        end: end.value || "08:00",
      },
      reminders: {
        ...s.reminders,
        preMinutes: Math.max(0, Math.min(120, Number(pre.value) || 0)),
        preMinutes2: Math.max(0, Math.min(120, Number(pre2.value) || 0)),
        escalateCount: Math.max(0, Math.min(10, Number(escCount.value) || 0)),
        escalateInterval: Math.max(1, Math.min(180, Number(escInterval.value) || 30)),
        dailyCapPerTask: Math.max(1, Math.min(20, Number(cap.value) || 2)),
        systemNotification: sys.checked,
        tts: tts.checked,
      },
      encouragement: { mode: encMode.value as LineMode },
      levelUp: { mode: levelMode.value as LineMode },
      autoSave: {
        enabled: autoOn.checked,
        intervalMinutes: Math.max(5, Math.min(240, Number(autoInterval.value) || 30)),
      },
      fullscreen: {
        autoHide: autoHide.checked,
        dndOnlySound: dndOnlySound.checked,
        reduceResources: reduceResources.checked,
      },
      infiniteRewardMultiplier: Math.max(0.1, Math.min(1, Number(mult.value) || 0.3)),
    };
    saveFeatureSettings(next);
    configureAutoSave();
    toast("设置已保存，下一次提醒生效");
    paint();
  });
  root.appendChild(save);
}

export function renderSettingsPanel(): HTMLElement {
  root = el("div", "settings-panel");
  paint();
  return root;
}
