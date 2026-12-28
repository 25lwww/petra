/**
 * 让已配置的大模型即兴说一句（完成激励 / 升级台词）。
 * 失败、超时、未配置 API 都返回 null，调用方回退到本地模板。
 */

import { chatStream, isProviderReady, type ChatMessage } from "../../assistant/AssistantClient";
import { currentKeyScope, getApiKey } from "../../assistant/apiKey";
import { loadSettings } from "../../utils/settings";

export async function generateLine(prompt: string, timeoutMs = 3000): Promise<string | null> {
  const settings = loadSettings();
  if (!settings.assistant.enabled) return null;

  const apiKey = await getApiKey(currentKeyScope());
  if (!isProviderReady(settings.assistant, apiKey)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let text = "";
  try {
    const history: ChatMessage[] = [{ role: "user", content: prompt }];
    await chatStream(
      settings.assistant.provider,
      apiKey,
      settings.assistant.model,
      history,
      settings.assistant.persona,
      [],
      settings.assistant.customBaseUrl,
      (delta) => {
        text += delta;
      },
      false,
      "",
      "只输出一句符合桌宠人设的中文台词，不要引号、不要解释、不要换行。",
      { signal: controller.signal, maxOutputTokens: 80 },
    );
    const line = text.trim().replace(/^["“]|["”]$/g, "").trim();
    return line || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
