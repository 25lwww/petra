/**
 * 完成待办后的本地激励语：按难易度分组，零 token。
 * 之后接 AI 时，这里作为失败/关闭 AI 时的回退。
 */

import type { Difficulty, Todo } from "../todo/TodoTypes";

const LINES: Record<Difficulty, string[]> = {
  1: [
    "「{title}」搞定，轻松的一天又前进一点。",
    "小事也值得被记住，{title} 完成啦。",
    "又清掉一条，舒服～",
    "这种小事交给你，我放心。",
    "完成「{title}」，给自己倒杯水吧。",
  ],
  2: [
    "「{title}」做完了，稳。",
    "这件不容易，你做到了。",
    "推进得漂亮，休息一下再继续吧。",
    "「{title}」完成，今天的你挺靠谱的。",
    "不慌不忙地做完，很好。",
  ],
  3: [
    "「{title}」这种硬骨头都啃下来了，厉害。",
    "这么难的事也完成了，给自己一点奖励吧。",
    "关键任务拿下，今天很有成就感。",
    "「{title}」完成——我真的有点佩服你了。",
    "最难的那件过去了，剩下的都不算什么。",
  ],
};

export function encouragementLine(todo: Todo, rand: () => number = Math.random): string {
  const pool = LINES[todo.difficulty] ?? LINES[1];
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rand() * pool.length)));
  return pool[idx].replace(/\{title\}/g, todo.title);
}
