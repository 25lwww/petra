/**
 * 本地存储小工具：统一 schemaVersion、备份、损坏兜底。
 *
 * 功能数据都放 localStorage（与 Petra 的日记/记忆一致），不引入数据库。
 * Node 单测里没有 localStorage 时退化为内存 Map，测试之间可用 clearMemoryStorage() 清空。
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memory = new Map<string, string>();

const memoryStorage: StorageLike = {
  getItem(key) {
    return memory.has(key) ? (memory.get(key) as string) : null;
  },
  setItem(key, value) {
    memory.set(key, value);
  },
  removeItem(key) {
    memory.delete(key);
  },
};

export function getStorage(): StorageLike {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    /* 某些环境访问 localStorage 会抛异常 */
  }
  return memoryStorage;
}

export function loadJson<T>(
  key: string,
  fallback: T,
  validate?: (value: unknown) => value is T,
): T {
  const raw = getStorage().getItem(key);
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  const storage = getStorage();
  try {
    const old = storage.getItem(key);
    if (old) storage.setItem(`${key}.bak`, old);
    storage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`[storage] save failed: ${key}`, e);
  }
}

export function removeJson(key: string): void {
  const storage = getStorage();
  try {
    storage.removeItem(key);
    storage.removeItem(`${key}.bak`);
  } catch {
    /* 忽略 */
  }
}

/** 测试用：清空 Node 环境下的内存存储。 */
export function clearMemoryStorage(): void {
  memory.clear();
}
