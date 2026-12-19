/**
 * 客户端本地偏好：localStorage 键、抽屉宽度、更新缓存与旧键迁移。
 */
import { asRecord } from '../core/format.js';

/** 现用 localStorage 键前缀。 */
export const STORAGE_PREFIX = 'dsh-omni-keeper:';

/** 改名前的 `dsh-keeper:` 键前缀，只用于迁移。 */
export const LEGACY_STORAGE_PREFIX = 'dsh-keeper:';

/** 需要跟着前缀一起搬的全部键后缀：界面偏好、更新检查、面板记忆、快捷键、通知。 */
const PREF_SUFFIXES = [
  'ui-prefs',
  'last-update-check',
  'update-cache',
  'panel-memory',
  'qj-mru',
  'notify-cursor',
  'notify-epoch',
  'notify-log',
];

/** 把旧前缀下的键搬到新前缀；新键已存在或 storage 不可用时跳过。 */
export function migrateLegacyStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const suffix of PREF_SUFFIXES) {
      const newKey = STORAGE_PREFIX + suffix;
      if (window.localStorage.getItem(newKey) !== null) continue;
      const oldValue = window.localStorage.getItem(LEGACY_STORAGE_PREFIX + suffix);
      if (oldValue !== null) window.localStorage.setItem(newKey, oldValue);
    }
  } catch {
    /* 尽力而为：localStorage 被拦截也不能让插件停摆 */
  }
}

/** 界面偏好：全部字段存成一个 JSON。 */
export const UI_PREFS_KEY = 'dsh-omni-keeper:ui-prefs';

/** 上次检查更新的时刻。 */
export const UPDATE_CHECK_KEY = 'dsh-omni-keeper:last-update-check';

/** 两次检查更新的最小间隔：60 秒。 */
export const UPDATE_CHECK_INTERVAL = 60 * 1000;

/** 检查更新结果的缓存键。 */
export const UPDATE_CACHE_KEY = 'dsh-omni-keeper:update-cache';

/** 读上次检查更新的时刻，读不到按 0。 */
export function readLastUpdateCheck(): number {
  try {
    return Number(window.localStorage.getItem(UPDATE_CHECK_KEY)) || 0;
  } catch (error) {
    return 0;
  }
}

/** 记下本次检查更新的时刻；storage 不可用时静默跳过。 */
export function writeLastUpdateCheck(at: number): void {
  try {
    window.localStorage.setItem(UPDATE_CHECK_KEY, String(at));
  } catch (error) {
    /* ignore */
  }
}

/**
 * 检查更新结果在浏览器里的副本：只保证带 `items` 数组，条目形状归插件视图解释。
 *
 * P7-11 去掉了原来的 `[key: string]: unknown` 索引签名：带上它之后
 * `PluginUpdateResult`（interface，无索引签名）就赋不进 `writeUpdateCache`。
 * 现有读侧只取 `items`，去掉索引签名不影响任何调用点。
 */
export interface UpdateCacheValue {
  items: unknown[];
  supported?: boolean;
  checkedAt?: number;
}

/** 读更新结果缓存：没有 `items` 数组就当作无效缓存，返回 null。 */
export function readUpdateCache(): UpdateCacheValue | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(UPDATE_CACHE_KEY) || 'null');
    const value = asRecord(raw).value;
    if (value && Array.isArray(asRecord(value).items)) return value as UpdateCacheValue;
  } catch (error) {
    /* ignore */
  }
  return null;
}

/** 写更新结果缓存并带上写入时刻；`items` 不是数组时直接忽略。 */
export function writeUpdateCache(value: UpdateCacheValue | null | undefined): void {
  try {
    if (value && Array.isArray(value.items)) {
      window.localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), value }));
    }
  } catch (error) {
    /* ignore */
  }
}

/** 读界面偏好，损坏或不可用时返回空对象。 */
export function readUiPrefs(): Record<string, unknown> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return {};
    return asRecord(JSON.parse(raw));
  } catch (error) {
    return {};
  }
}

/** 合并写入界面偏好并返回合并后的全量；storage 不可用时返回 null。 */
export function writeUiPrefs(patch: Record<string, unknown>): Record<string, unknown> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const next = { ...readUiPrefs(), ...patch };
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next));
    return next;
  } catch (error) {
    return null;
  }
}

/** 抽屉默认宽度。 */
export const DRAWER_DEFAULT_WIDTH = 640;

/** 抽屉最小宽度。 */
export const DRAWER_MIN_WIDTH = 380;

/** 抽屉最大宽度。 */
export const DRAWER_MAX_WIDTH = 860;

/** 把抽屉宽度夹到窗格允许的范围内；窗格窄于 700 时直接占满窗格，当前宽度非法则用默认值。 */
export function clampDrawerWidth(width: unknown, paneWidth: unknown): number {
  const pane = Number(paneWidth) || 0;
  if (pane > 0 && pane < 700) return Math.max(0, Math.round(pane));
  const max = pane > 0 ? Math.min(DRAWER_MAX_WIDTH, Math.max(0, pane - 100)) : DRAWER_MAX_WIDTH;
  const min = Math.min(DRAWER_MIN_WIDTH, max);
  const value = Number(width);
  if (!Number.isFinite(value) || value <= 0) return Math.max(min, Math.min(max, DRAWER_DEFAULT_WIDTH));
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** 读界面偏好里的数组字段，不是数组时得空数组。 */
export function readPrefList(key: string): unknown[] {
  const value = readUiPrefs()[key];
  return Array.isArray(value) ? value : [];
}
