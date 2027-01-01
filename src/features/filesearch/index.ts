/**
 * 聊天工具：find_files —— 只有当用户明确让桌宠找本机文件时才调用内置文件索引。
 *
 * 隐私约束：
 *  - 索引只在本地内存（文件名/路径元数据，不读内容、不写盘、不联网）；
 *  - 返回给模型的内容只有状态与数量，不含具体路径/文件名；候选列表在独立的屏幕居中弹窗里给用户看；
 *  - 用户点「打开」/「定位」后才对所选文件执行系统操作。
 */
import { invoke } from "@tauri-apps/api/core";
import { registerFeature, type ToolHandler, type ToolSpecLike } from "../../app/featureRegistry";
import type { FileHit, FileSearchResponse } from "./types";

export const fileSearchToolDefs: unknown[] = [
  {
    type: "function",
    function: {
      name: "find_files",
      description:
        "在本机文件索引里按文件名查找文件（Everything 式：只匹配文件名与所在路径，不读文件内容）。" +
        "仅当用户明确让你帮忙找/搜他电脑里的某个文件、文档、图片、安装包等时调用。" +
        "平时不要调用；不要用它浏览文件内容，也不要用它列目录。",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "文件名关键词（如「高数作业」「报告 pdf」「setup」），多个关键词用空格分隔",
          },
          limit: { type: "number", description: "最多返回多少个候选，默认 12，最大 30" },
        },
        required: ["query"],
      },
    },
  },
];

export const fileSearchToolSpecs: Record<string, ToolSpecLike> = {
  find_files: { required: ["query"], maxResultChars: 600 },
};

const findFiles: ToolHandler = async (args) => {
  const query = String(args.query ?? "").trim();
  if (!query) return "缺少要查找的文件名关键词（query）。";
  const limit = Math.min(30, Math.max(1, Math.round(Number(args.limit) || 12)));
  let res: FileSearchResponse;
  try {
    res = await invoke<FileSearchResponse>("search_files", { query, limit });
  } catch (e) {
    return `本地文件搜索服务调用失败：${e instanceof Error ? e.message : String(e)}。请如实告诉用户搜索服务不可用。`;
  }
  if (!res.ready) {
    return "本地文件索引还在建立中，请告诉用户稍等几秒再问一次。";
  }
  if (!res.hits.length) {
    // 没有结果：关掉之前的候选窗（如果有），不弹新窗口，直接文字回复
    void invoke("hide_file_results_window").catch(() => {});
    return `没有找到文件名包含「${query}」的文件（已索引 ${res.total} 个文件）。请直接用一句话告诉用户没找到，不要编造路径或结果。`;
  }
  const hits: FileHit[] = res.hits;
  try {
    // 独立弹窗：位于电脑屏幕正中，不移动桌宠主窗口
    await invoke("show_file_results", { query, hits });
  } catch (e) {
    return `已找到 ${hits.length} 个候选，但无法弹出候选窗口：${e instanceof Error ? e.message : String(e)}。请告诉用户打开了文件搜索但窗口创建失败。`;
  }
  return (
    `已在本机找到 ${hits.length} 个候选文件，并在屏幕中央弹出候选列表（列表只在本机显示给用户）。` +
    `请用一句简短的话告诉用户找到了 ${hits.length} 个，可以在候选列表点「打开」或「定位」。` +
    "不要在回复里输出具体文件路径或文件名。"
  );
};

export function registerFileSearchFeature(): void {
  registerFeature({
    id: "filesearch",
    tools: fileSearchToolDefs,
    toolSpecs: fileSearchToolSpecs,
    handlers: { find_files: findFiles },
  });
}
