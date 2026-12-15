/**
 * 客户端本地偏好：localStorage 键、抽屉宽度、更新缓存与旧键迁移。
 */
import { asRecord } from '../core/format.js';

export const STORAGE_PREFIX = 'dsh-keeper:';
export const LEGACY_STORAGE_PREFIX = 'dsh-sidebar-studio:';

export function migrateLegacyStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const suffix of ['ui-prefs', 'notify-cursor', 'notify-epoch', 'panel-memory']) {
      const newKey = STORAGE_PREFIX + suffix;
      if (window.localStorage.getItem(newKey) !== null) continue;
      const oldValue = window.localStorage.getItem(LEGACY_STORAGE_PREFIX + suffix);
      if (oldValue !== null) window.localStorage.setItem(newKey, oldValue);
    }
  } catch {
    /* best effort: a blocked localStorage must not stop the plugin */
  }
}

export const UI_PREFS_KEY = 'dsh-keeper:ui-prefs';
export const UPDATE_CHECK_KEY = 'dsh-keeper:last-update-check';
export const UPDATE_CHECK_INTERVAL = 60 * 1000;
export const UPDATE_CACHE_KEY = 'dsh-keeper:update-cache';

export function readLastUpdateCheck(): number {
  try {
    return Number(window.localStorage.getItem(UPDATE_CHECK_KEY)) || 0;
  } catch (error) {
    return 0;
  }
}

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

export function writeUpdateCache(value: UpdateCacheValue | null | undefined): void {
  try {
    if (value && Array.isArray(value.items)) {
      window.localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), value }));
    }
  } catch (error) {
    /* ignore */
  }
}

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

export const DRAWER_DEFAULT_WIDTH = 640;
export const DRAWER_MIN_WIDTH = 380;
export const DRAWER_MAX_WIDTH = 860;

export function clampDrawerWidth(width: unknown, paneWidth: unknown): number {
  const pane = Number(paneWidth) || 0;
  if (pane > 0 && pane < 700) return Math.max(0, Math.round(pane));
  const max = pane > 0 ? Math.min(DRAWER_MAX_WIDTH, Math.max(0, pane - 100)) : DRAWER_MAX_WIDTH;
  const min = Math.min(DRAWER_MIN_WIDTH, max);
  const value = Number(width);
  if (!Number.isFinite(value) || value <= 0) return Math.max(min, Math.min(max, DRAWER_DEFAULT_WIDTH));
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function readPrefList(key: string): unknown[] {
  const value = readUiPrefs()[key];
  return Array.isArray(value) ? value : [];
}
