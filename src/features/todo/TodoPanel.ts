import { toast } from "../../ui/Toast";
import { confirmDialog } from "../../ui/ConfirmDialog";
import { sayPetLine } from "../../assistant/AssistantPanel";
import { ttsPlayer } from "../../tts/TTSPlayer";
import { encouragementLine } from "../progress/Encouragement";
import { generateLine } from "../progress/AutoLine";
import { loadProgress } from "../progress/ProgressStore";
import { loadFeatureSettings } from "../settings/FeatureSettings";
import { describeRepeat } from "./Recurrence";
import {
  completeTodo,
  createTodo,
  deleteTodo,
  getTodo,
  listTodos,
  moveTodo,
  toggleTodoPin,
  updateTodo,
} from "./TodoStore";
import { snoozeTodo } from "./TodoScheduler";
import type { Difficulty, Importance, RepeatKind, RepeatRule, Todo } from "./TodoTypes";
import "./todo.css";

type Scope = "today" | "all" | "done";

let root: HTMLElement | null = null;
let scope: Scope = "today";
let formOpen = false;
let editingId: string | null = null;
let listening = false;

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

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", cls, label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function field(labelText: string, control: HTMLElement): HTMLElement {
  const row = el("label", "todo-field");
  const span = el("span", "todo-field-label", labelText);
  row.append(span, control);
  return row;
}

function textInput(value = "", type = "text"): HTMLInputElement {
  const input = el("input", "todo-input");
  input.type = type;
  input.value = value;
  return input;
}

function select(options: Array<[string, string]>, value: string): HTMLSelectElement {
  const sel = el("select", "todo-select");
  for (const [v, label] of options) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label;
    sel.appendChild(opt);
  }
  sel.value = value;
  return sel;
}

function localDateInput(ts: number | undefined): string {
  if (!ts) return "";
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatWhen(ts: number | undefined): string {
  if (!ts) return "随时";
  const d = new Date(ts);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (sameDay(d, now)) return `今天 ${hm}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(d, tomorrow)) return `明天 ${hm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

const IMPORTANCE_LABEL: Record<Importance, string> = { 1: "普通", 2: "重要", 3: "关键" };
const DIFFICULTY_LABEL: Record<Difficulty, string> = { 1: "轻松", 2: "一般", 3: "困难" };
const WEEK_LABEL: Record<string, string> = {
  "1": "周一",
  "2": "周二",
  "3": "周三",
  "4": "周四",
  "5": "周五",
  "6": "周六",
  "7": "周日",
};

function metaText(todo: Todo): string {
  const parts: string[] = [];
  if (todo.type === "infinite") parts.push("随时 · 可重复");
  else if (todo.type === "single") parts.push(todo.remindAt ? `提醒 ${formatWhen(todo.remindAt)}` : "随时");
  else if (todo.repeat) {
    parts.push(describeRepeat(todo.repeat));
    if (todo.dueAt) parts.push(formatWhen(todo.dueAt));
  }
  if (todo.type === "periodic" && todo.streak > 0) {
    const unit = todo.repeat?.kind === "daily" ? "天" : "次";
    parts.push(`连续 ${todo.streak} ${unit}`);
  }
  return parts.join(" · ");
}

function paint(): void {
  if (!root) return;
  root.innerHTML = "";

  const head = el("div", "todo-head");
  head.append(el("div", "todo-title", "待办"));
  head.appendChild(button("＋ 新建", "todo-add", () => openForm()));
  root.appendChild(head);

  const tabs = el("div", "todo-tabs");
  for (const [id, label] of [
    ["today", "今天"],
    ["all", "全部"],
    ["done", "已完成"],
  ] as Array<[Scope, string]>) {
    const b = button(label, `todo-tab${scope === id ? " active" : ""}`, () => {
      scope = id;
      formOpen = false;
      editingId = null;
      paint();
    });
    tabs.appendChild(b);
  }
  root.appendChild(tabs);

  if (formOpen) {
    root.appendChild(renderForm());
    return;
  }

  const list = el("div", "todo-list");
  const items = listTodos(scope);
  if (items.length === 0) {
    list.appendChild(
      el(
        "div",
        "feature-empty",
        scope === "done" ? "还没有完成的待办。" : "今天还没有待办，点右上角「＋ 新建」。",
      ),
    );
  } else {
    for (const todo of items) list.appendChild(renderCard(todo));
  }
  root.appendChild(list);
}

function renderCard(todo: Todo): HTMLElement {
  const card = el(
    "div",
    `todo-card imp-${todo.importance}${todo.status === "done" ? " done" : ""}${todo.pinned ? " pinned" : ""}`,
  );
  const top = el("div", "todo-card-top");
  top.appendChild(el("div", "todo-card-title", todo.title));

  const badges = el("div", "todo-badges");
  if (todo.pinned) badges.appendChild(el("span", "todo-badge pin", "置顶"));
  badges.appendChild(el("span", "todo-badge", IMPORTANCE_LABEL[todo.importance]));
  badges.appendChild(el("span", "todo-badge ghost", DIFFICULTY_LABEL[todo.difficulty]));
  top.appendChild(badges);
  card.appendChild(top);

  if (todo.note) card.appendChild(el("div", "todo-note", todo.note));
  card.appendChild(el("div", "todo-meta", metaText(todo)));

  const actions = el("div", "todo-actions");
  if (scope !== "done") {
    actions.appendChild(
      button("完成", "todo-btn primary", () => {
        try {
          const result = completeTodo(todo.id);
          toast(`完成：${todo.title}  +${result.coins} 金币 · +${result.exp} 经验`);
          const fallback =
            result.levelUps > 0
              ? result.levelUpLines[result.levelUpLines.length - 1]
              : encouragementLine(todo);
          const settings = loadFeatureSettings();
          const mode =
            result.levelUps > 0 ? settings.levelUp.mode : settings.encouragement.mode;
          const speak = (line: string | undefined) => {
            if (!line) return;
            sayPetLine(line);
            if (settings.reminders.tts) ttsPlayer.speak(line);
          };
          if (mode === "api") {
            const prompt =
              result.levelUps > 0
                ? `用户刚刚把「${todo.title}」做完并升到了 Lv.${loadProgress().level.level}。用桌宠的口吻说一句升级台词，只输出一句。`
                : `用户刚刚完成了「${todo.title}」（重要度 ${todo.importance}/3，难度 ${todo.difficulty}/3）。用桌宠的口吻鼓励一句，只输出一句。`;
            void generateLine(prompt).then((line) => speak(line ?? fallback));
          } else {
            speak(fallback);
          }
          paint();
        } catch (e) {
          toast(e instanceof Error ? e.message : String(e), "warn");
        }
      }),
    );
    actions.appendChild(
      button("稍后 10 分钟", "todo-btn", () => {
        snoozeTodo(todo.id, 10);
        toast("10 分钟后再提醒你");
        paint();
      }),
    );
    actions.appendChild(
      button(todo.pinned ? "取消置顶" : "置顶", "todo-btn pin-btn", () => {
        toggleTodoPin(todo.id);
        paint();
      }),
    );
    actions.appendChild(
      button("↑", "todo-btn icon-btn", () => {
        if (moveTodo(todo.id, -1)) paint();
      }),
    );
    actions.appendChild(
      button("↓", "todo-btn icon-btn", () => {
        if (moveTodo(todo.id, 1)) paint();
      }),
    );
    actions.appendChild(button("编辑", "todo-btn", () => openForm(todo)));
  }
  actions.appendChild(
    button("删除", "todo-btn danger", () => {
      void confirmDialog(`删除「${todo.title}」？`, { danger: true }).then((ok) => {
        if (!ok) return;
        deleteTodo(todo.id);
        paint();
      });
    }),
  );
  card.appendChild(actions);
  return card;
}

function openForm(todo?: Todo): void {
  editingId = todo?.id ?? null;
  formOpen = true;
  paint();
}

function closeForm(): void {
  editingId = null;
  formOpen = false;
  paint();
}

function renderForm(): HTMLElement {
  const todo = editingId ? getTodo(editingId) : undefined;
  const box = el("div", "todo-form");

  const title = textInput(todo?.title ?? "");
  title.placeholder = "要做什么？";
  box.appendChild(field("标题", title));

  const note = textInput(todo?.note ?? "");
  note.placeholder = "备注（可选）";
  box.appendChild(field("备注", note));

  const type = select(
    [
      ["single", "单次 · 有空再做"],
      ["infinite", "无限 · 可反复完成"],
      ["periodic", "周期 · 固定时间"],
    ],
    todo?.type ?? "single",
  );
  box.appendChild(field("类型", type));

  const importance = select(
    [
      ["1", "普通"],
      ["2", "重要"],
      ["3", "关键"],
    ],
    String(todo?.importance ?? 1),
  );
  box.appendChild(field("重要度", importance));

  const difficulty = select(
    [
      ["1", "轻松"],
      ["2", "一般"],
      ["3", "困难"],
    ],
    String(todo?.difficulty ?? 1),
  );
  box.appendChild(field("难易度", difficulty));

  // 单次：可选的“提醒我”
  const singleRow = el("div", "todo-form-row");
  const remind = textInput(localDateInput(todo?.remindAt), "datetime-local");
  singleRow.appendChild(field("提醒我（可选）", remind));
  box.appendChild(singleRow);

  // 周期：固定日历
  const periodicBox = el("div", "todo-periodic");
  const repeatKind = select(
    [
      ["daily", "每天"],
      ["weekly", "每周"],
      ["monthly", "每月"],
      ["yearly", "每年"],
      ["every_n_days", "每 N 天"],
    ],
    todo?.repeat?.kind ?? "daily",
  );
  const repeatTime = textInput(todo?.repeat?.time ?? "09:00", "time");
  periodicBox.appendChild(field("重复", repeatKind));
  periodicBox.appendChild(field("时间", repeatTime));

  const weeklyRow = el("div", "todo-form-row");
  const weekday = select(
    Object.entries(WEEK_LABEL).map(([v, label]) => [v, label] as [string, string]),
    String(todo?.repeat?.weekday ?? 1),
  );
  weeklyRow.appendChild(field("星期", weekday));
  periodicBox.appendChild(weeklyRow);

  const monthlyRow = el("div", "todo-form-row");
  const dayOfMonth = textInput(String(todo?.repeat?.dayOfMonth ?? 1), "number");
  dayOfMonth.min = "1";
  dayOfMonth.max = "31";
  monthlyRow.appendChild(field("几号", dayOfMonth));
  periodicBox.appendChild(monthlyRow);

  const yearlyRow = el("div", "todo-form-row");
  const month = textInput(String(todo?.repeat?.month ?? 1), "number");
  month.min = "1";
  month.max = "12";
  const day = textInput(String(todo?.repeat?.day ?? 1), "number");
  day.min = "1";
  day.max = "31";
  yearlyRow.append(field("月", month), field("日", day));
  periodicBox.appendChild(yearlyRow);

  const everyRow = el("div", "todo-form-row");
  const everyN = textInput(String(todo?.repeat?.n ?? 3), "number");
  everyN.min = "1";
  everyRow.appendChild(field("每几天", everyN));
  periodicBox.appendChild(everyRow);

  box.appendChild(periodicBox);

  const updateVisibility = () => {
    const t = type.value;
    singleRow.style.display = t === "single" ? "" : "none";
    periodicBox.style.display = t === "periodic" ? "" : "none";
    const kind = repeatKind.value;
    weeklyRow.style.display = kind === "weekly" ? "" : "none";
    monthlyRow.style.display = kind === "monthly" ? "" : "none";
    yearlyRow.style.display = kind === "yearly" ? "" : "none";
    everyRow.style.display = kind === "every_n_days" ? "" : "none";
  };
  type.addEventListener("change", updateVisibility);
  repeatKind.addEventListener("change", updateVisibility);
  updateVisibility();

  const actions = el("div", "todo-form-actions");
  actions.appendChild(button("保存", "todo-btn primary", () => saveForm(todo, {
    title,
    note,
    type,
    importance,
    difficulty,
    remind,
    repeatKind,
    repeatTime,
    weekday,
    dayOfMonth,
    month,
    day,
    everyN,
  })));
  actions.appendChild(button("取消", "todo-btn", closeForm));
  box.appendChild(actions);

  return box;
}

function buildRepeat(args: {
  repeatKind: HTMLSelectElement;
  repeatTime: HTMLInputElement;
  weekday: HTMLSelectElement;
  dayOfMonth: HTMLInputElement;
  month: HTMLInputElement;
  day: HTMLInputElement;
  everyN: HTMLInputElement;
  existing?: RepeatRule;
}): RepeatRule {
  const kind = args.repeatKind.value as RepeatKind;
  const rule: RepeatRule = {
    kind,
    time: args.repeatTime.value || "09:00",
  };
  if (kind === "weekly") rule.weekday = Number(args.weekday.value) || 1;
  if (kind === "monthly") rule.dayOfMonth = Math.min(31, Math.max(1, Number(args.dayOfMonth.value) || 1));
  if (kind === "yearly") {
    rule.month = Math.min(12, Math.max(1, Number(args.month.value) || 1));
    rule.day = Math.min(31, Math.max(1, Number(args.day.value) || 1));
  }
  if (kind === "every_n_days") {
    rule.n = Math.max(1, Number(args.everyN.value) || 1);
    rule.anchorDate = args.existing?.anchorDate ?? localDateStr(new Date());
  }
  return rule;
}

function localDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function saveForm(
  todo: Todo | undefined,
  ctrl: {
    title: HTMLInputElement;
    note: HTMLInputElement;
    type: HTMLSelectElement;
    importance: HTMLSelectElement;
    difficulty: HTMLSelectElement;
    remind: HTMLInputElement;
    repeatKind: HTMLSelectElement;
    repeatTime: HTMLInputElement;
    weekday: HTMLSelectElement;
    dayOfMonth: HTMLInputElement;
    month: HTMLInputElement;
    day: HTMLInputElement;
    everyN: HTMLInputElement;
  },
): void {
  const title = ctrl.title.value.trim();
  if (!title) {
    toast("先写个标题吧", "warn");
    ctrl.title.focus();
    return;
  }
  const type = ctrl.type.value as "single" | "infinite" | "periodic";
  const importance = Number(ctrl.importance.value) as Importance;
  const difficulty = Number(ctrl.difficulty.value) as Difficulty;
  const repeat =
    type === "periodic"
      ? buildRepeat({
          repeatKind: ctrl.repeatKind,
          repeatTime: ctrl.repeatTime,
          weekday: ctrl.weekday,
          dayOfMonth: ctrl.dayOfMonth,
          month: ctrl.month,
          day: ctrl.day,
          everyN: ctrl.everyN,
          existing: todo?.repeat,
        })
      : undefined;

  const remindAt =
    type === "single" && ctrl.remind.value
      ? new Date(ctrl.remind.value).getTime()
      : undefined;

  try {
    if (todo) {
      updateTodo(todo.id, {
        title,
        note: ctrl.note.value.trim() || undefined,
        type,
        importance,
        difficulty,
        repeat,
        remindAt,
      });
      toast("已保存");
    } else {
      createTodo({
        title,
        note: ctrl.note.value.trim() || undefined,
        type,
        importance,
        difficulty,
        repeat,
        remindAt,
      });
      toast("已创建");
    }
    closeForm();
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), "warn");
  }
}

export function renderTodoPanel(): HTMLElement {
  root = el("div", "todo-panel");
  formOpen = false;
  editingId = null;
  if (!listening) {
    listening = true;
    document.addEventListener("reminders-changed", () => {
      // 跨午夜翻期 / 其他入口完成待办时，面板开着也能立刻刷新
      if (root && !formOpen) paint();
    });
  }
  paint();
  return root;
}

/** 从左键信息板的「＋ 添加」进来：打开待办标签并直接展开新建表单 */
export function openNewTodoForm(): void {
  if (!root) return;
  editingId = null;
  formOpen = true;
  paint();
}

// 外部（调度器、聊天工具、左键信息板）改了待办时刷新列表；编辑中不打断输入
if (typeof document !== "undefined") {
  document.addEventListener("reminders-changed", () => {
    if (root?.isConnected && !formOpen) paint();
  });
}
