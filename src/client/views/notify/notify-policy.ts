/**
 * 通知策略层：设置归一化、免打扰与静音判定、通知日志与游标的读写、浏览器授权查询。
 */
import { asRecord } from '../../core/format.js';
import type {
  NotifyLastChannels,
  NotifySettings,
  NotifySoundEntry,
  SoundKind,
} from '../../../types/state.js';

/** 通知游标键：记住上次读到的位置，避免重放。 */
export const NOTIFY_CURSOR_KEY = 'dsh-keeper:notify-cursor';

/** 压掉空白后按长度截断，超长用省略号收尾。 */
export function truncateNotifyText(value: unknown, max: number): string {
  const text = String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** 提示音分组：普通与打断两类。 */
export const NOTIFY_SOUND_KINDS: SoundKind[] = ['normal', 'interrupt'];

/** 归一化单个提示音条目，名字截到 120 字。 */
export function normalizeNotifySoundEntry(value: unknown): NotifySoundEntry {
  const raw = asRecord(value);
  return { name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '' };
}

/** 归一化上次的通道开关：缺省取 fallback；两个都关了也回落 fallback，仍不行则全开。 */
export function normalizeNotifyLastChannels(value: unknown, fallback: NotifyLastChannels): NotifyLastChannels {
  const present = value !== null && typeof value === 'object';
  const raw = asRecord(value);
  const banner = present ? raw.banner !== false : fallback.banner;
  const sound = present ? raw.sound !== false : fallback.sound;
  if (banner || sound) return { banner, sound };
  if (fallback.banner || fallback.sound) return { banner: fallback.banner, sound: fallback.sound };
  return { banner: true, sound: true };
}

/** 归一化 HH:mm，不合法就用 fallback。 */
export function normalizeNotifyClock(value: unknown, fallback: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value.trim() : '');
  return match ? `${match[1]}:${match[2]}` : fallback;
}

/** 归一化通知设置：主开关由两个通道合成，音量夹到 0–100，静音工作区去空并限 100 条，保留天数只认 0/7/30/90。 */
export function normalizeNotifySettings(value: unknown): NotifySettings {
  const raw = asRecord(value);
  const volume = Number(raw.volume);
  const rawSounds = asRecord(raw.sounds);
  const sounds: Record<string, NotifySoundEntry> = {};
  NOTIFY_SOUND_KINDS.forEach((kind) => {
    sounds[kind] = normalizeNotifySoundEntry(rawSounds[kind]);
  });
  const rawBanner = raw.system !== false;
  const rawSoundOn = raw.sound !== 'none';
  const lastChannels = normalizeNotifyLastChannels(raw.lastChannels, {
    banner: rawBanner,
    sound: rawSoundOn,
  });
  // The master switch aggregates the two channels: muting it clears both, and
  // turning the last channel off flips it off, so the UI never claims "enabled"
  // while every channel is silent.
  const enabled = raw.enabled !== false;
  const banner = enabled && rawBanner;
  const soundOn = enabled && rawSoundOn;
  const quiet = asRecord(raw.quiet);
  return {
    enabled: banner || soundOn,
    // The 提醒事件 card is gone: every task-state event always reminds, the
    // remaining switches only decide the channels and tones.
    onDone: true,
    onError: true,
    onAsk: true,
    system: banner,
    // Banners stay background-only and the in-app toast is just a fallback, so
    // these two are fixed on now that the "提醒方式" card is gone.
    inApp: true,
    unfocusedOnly: true,
    // Older builds stored 'custom' for the synthetic tone; audio is now
    // on/off and the per-group files live under `sounds`.
    sound: soundOn ? 'system' : 'none',
    lastChannels,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, Math.round(volume))) : 100,
    sounds,
    quiet: {
      enabled: quiet.enabled === true,
      start: normalizeNotifyClock(quiet.start, '22:00'),
      end: normalizeNotifyClock(quiet.end, '08:00'),
    },
    muteDone: raw.muteDone === true,
    mutedWorkspaces: Array.isArray(raw.mutedWorkspaces)
      ? raw.mutedWorkspaces
          .filter((id): id is string => typeof id === 'string' && id !== '')
          .slice(0, 100)
      : [],
    // History is stored in this browser, but the switch and retention live in
    // the shared notification settings so every browser behaves the same.
    recordEnabled: raw.recordEnabled !== false,
    historyDays: [0, 7, 30, 90].includes(Number(raw.historyDays)) ? Number(raw.historyDays) : 30,
    openOnClick: raw.openOnClick !== false,
  };
}

/** 判断设置是否等于默认值：两边都先归一化再比。 */
export function notifySettingsAreDefault(value: unknown): boolean {
  return JSON.stringify(normalizeNotifySettings(value)) === JSON.stringify(normalizeNotifySettings(null));
}

/** 通知历史的存储键。 */
export const NOTIFY_LOG_KEY = 'dsh-keeper:notify-log';

/** 历史条数上限。 */
export const NOTIFY_LOG_LIMIT = 500;

/** 一条通知历史记录；字段由通知视图写入，这里只保证是可索引的对象。 */
export type NotifyLogRow = Record<string, unknown>;

/** 读历史，损坏或不可用时返回空数组。 */
export function readNotifyLog(): NotifyLogRow[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(NOTIFY_LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

/** 写历史并广播，让同窗口内的其他通知视图跟着刷新。 */
export function publishNotifyLog(list: unknown): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(NOTIFY_LOG_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('dsh-keeper:notify-log', { detail: list }));
  } catch (error) {
    /* best effort */
  }
}

/** 保留天数为 0 时返回 0（不按时间淘汰），否则返回时间戳下界。 */
export function notifyRetentionCutoff(days: unknown): number {
  const value = Number(days);
  return Number.isFinite(value) && value > 0 ? Date.now() - value * 86400000 : 0;
}

/** 按保留期裁剪：过期与非法条目一并清掉，返回新列表和是否发生变化。 */
export function pruneNotifyLogEntries(
  list: unknown,
  days: unknown,
): { list: NotifyLogRow[]; changed: boolean } {
  const cutoff = notifyRetentionCutoff(days);
  const kept: NotifyLogRow[] = [];
  let changed = false;
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const row = asRecord(item);
    const at = Number(row.at);
    if (cutoff > 0 && Number.isFinite(at) && at > 0 && at < cutoff) {
      changed = true;
      continue;
    }
    kept.push(row);
  }
  return { list: kept, changed };
}

/** 按保留期扫一遍历史：有变化才写回并截到上限，没变化原样返回。 */
export function sweepNotifyLog(days: unknown): NotifyLogRow[] {
  const current = readNotifyLog();
  const { list, changed } = pruneNotifyLogEntries(current, days);
  if (!changed) return current;
  const next = list.slice(0, NOTIFY_LOG_LIMIT);
  publishNotifyLog(next);
  return next;
}

/** 追加一条历史：同 id 就地合并（read 与 muted 只从 false 升到 true），新条目插到最前，最后按保留期裁剪并截到上限。 */
export function appendNotifyLog(entry: NotifyLogRow, days: unknown): void {
  const id = String(entry.id || '');
  const current = readNotifyLog();
  const existingAt = id ? current.findIndex((item) => item && String(item.id) === id) : -1;
  let next: NotifyLogRow[];
  if (existingAt >= 0) {
    const previous = current[existingAt];
    next = current.slice();
    next[existingAt] = {
      ...previous,
      ...entry,
      read: previous?.read === true || entry.read === true,
      muted: previous?.muted === true || entry.muted === true,
    };
  } else {
    next = [entry, ...current];
  }
  const { list: kept } = pruneNotifyLogEntries(next, days);
  publishNotifyLog(kept.slice(0, NOTIFY_LOG_LIMIT));
}

/** 标记已读：不传 ids 就全标，返回新列表。 */
export function markNotifyLogRead(ids?: unknown[]): NotifyLogRow[] {
  const wanted = ids ? new Set(ids.map(String)) : null;
  const next = readNotifyLog().map((item) =>
    wanted && !wanted.has(String(item.id)) ? item : { ...item, read: true },
  );
  publishNotifyLog(next);
  return next;
}

/** 清空历史。 */
export function clearNotifyLog(): void {
  publishNotifyLog([]);
}

/** 未读条数。 */
export function notifyUnreadCount(list: unknown): number {
  return (Array.isArray(list) ? list : []).filter((item) => !!item && asRecord(item).read !== true).length;
}

/** 侧栏角标：无未读为 done，含错误或停止为 error，含提问为 warning。 */
export function notifyMarker(list: unknown): { count: number; state: 'done' | 'error' | 'warning' } {
  const unread = (Array.isArray(list) ? list : [])
    .filter((item) => !!item && asRecord(item).read !== true)
    .map((item) => asRecord(item));
  if (unread.length === 0) return { count: 0, state: 'done' };
  if (unread.some((item) => item.kind === 'error' || item.kind === 'stopped')) {
    return { count: unread.length, state: 'error' };
  }
  if (unread.some((item) => item.kind === 'ask')) {
    return { count: unread.length, state: 'warning' };
  }
  return { count: unread.length, state: 'done' };
}

/** HH:mm 换算成当天分钟数，不合法返回 null。 */
export function notifyClockMinutes(value: unknown): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value : '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 免打扰是否生效：未开启、时间不合法或起止相同都不算，跨零点的区间按「或」判断。 */
export function notifyQuietActive(quiet: unknown): boolean {
  const settings = asRecord(quiet);
  if (settings.enabled !== true) return false;
  const start = notifyClockMinutes(settings.start);
  const end = notifyClockMinutes(settings.end);
  if (start === null || end === null || start === end) return false;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

/** 单条通知是否静音：完成类静音、工作区静音或免打扰时段任一命中即为静音。 */
export function notifyItemMuted(item: unknown, settings: NotifySettings): boolean {
  if (!item) return false;
  const row = asRecord(item);
  if (settings.muteDone && row.kind === 'done') return true;
  const muted = Array.isArray(settings.mutedWorkspaces) ? settings.mutedWorkspaces : [];
  if (typeof row.workspaceId === 'string' && muted.includes(row.workspaceId)) return true;
  return notifyQuietActive(settings.quiet);
}

/** 事件类型映射到提示音分组：错误与停止走打断音，其余走普通音。 */
export function notifySoundGroup(kind: unknown): SoundKind {
  return kind === 'error' || kind === 'stopped' ? 'interrupt' : 'normal';
}

/** 读浏览器通知授权状态，环境不支持时返回 unsupported。 */
export function notificationPermission(): string {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default';
  } catch (error) {
    return 'unsupported';
  }
}

/** 申请通知授权：已决过的直接回现状，不支持时回 unsupported。 */
export function requestNotificationPermission(): Promise<string> {
  try {
    if (typeof Notification === 'undefined') return Promise.resolve('unsupported');
    if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
    return Promise.resolve(Notification.requestPermission());
  } catch (error) {
    return Promise.resolve('unsupported');
  }
}

/** 读通知游标，读不到返回空串。 */
export function readNotifyCursor(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_CURSOR_KEY) || '';
  } catch (error) {
    return '';
  }
}

/** 写通知游标，storage 不可用时静默跳过。 */
export function writeNotifyCursor(value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_CURSOR_KEY, String(value));
  } catch (error) {
    /* best effort */
  }
}

/** 通知纪元键：换纪元会让旧游标失效。 */
export const NOTIFY_EPOCH_KEY = 'dsh-keeper:notify-epoch';

/** 读通知纪元，读不到返回空串。 */
export function readNotifyEpoch(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_EPOCH_KEY) || '';
  } catch (error) {
    return '';
  }
}

/** 写通知纪元，空值也照写。 */
export function writeNotifyEpoch(value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_EPOCH_KEY, String(value || ''));
  } catch (error) {
    /* best effort */
  }
}

/** 调试上报用到的 bridge 片段：`api` 可能缺省，返回值只要求可挂 `catch`。 */
interface NotifyBridgeLike {
  api?(method: string, payload: unknown): { catch?: (onRejected: () => void) => unknown } | undefined;
}

/** 往宿主打一条调试日志：bridge 不支持或调用失败都静默。 */
export function notifyDebug(
  bridge: NotifyBridgeLike | null | undefined,
  message: string,
  data: unknown,
): void {
  try {
    if (!bridge || typeof bridge.api !== 'function') return;
    const pending = bridge.api('debugLog', { message, data });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch (error) {
    /* ignore */
  }
}
