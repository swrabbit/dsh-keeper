/**
 * 通知策略层：设置归一化、免打扰与静音判定、通知日志与游标的读写、浏览器授权查询。
 */
export const NOTIFY_CURSOR_KEY = 'dsh-keeper:notify-cursor';
export function truncateNotifyText(value, max) {
  const text = String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
export const NOTIFY_SOUND_KINDS = ['normal', 'interrupt'];
export function normalizeNotifySoundEntry(value) {
  const raw = value && typeof value === 'object' ? value : {};
  return { name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '' };
}
export function normalizeNotifyLastChannels(value, fallback) {
  const raw = value && typeof value === 'object' ? value : null;
  const banner = raw ? raw.banner !== false : fallback.banner;
  const sound = raw ? raw.sound !== false : fallback.sound;
  if (banner || sound) return { banner, sound };
  if (fallback.banner || fallback.sound) return { banner: fallback.banner, sound: fallback.sound };
  return { banner: true, sound: true };
}
export function normalizeNotifyClock(value, fallback) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value.trim() : '');
  return match ? `${match[1]}:${match[2]}` : fallback;
}
export function normalizeNotifySettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const volume = Number(raw.volume);
  const rawSounds = raw.sounds && typeof raw.sounds === 'object' ? raw.sounds : {};
  const sounds = {};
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
      enabled: raw.quiet?.enabled === true,
      start: normalizeNotifyClock(raw.quiet?.start, '22:00'),
      end: normalizeNotifyClock(raw.quiet?.end, '08:00'),
    },
    muteDone: raw.muteDone === true,
    mutedWorkspaces: Array.isArray(raw.mutedWorkspaces)
      ? raw.mutedWorkspaces.filter((id) => typeof id === 'string' && id).slice(0, 100)
      : [],
    // History is stored in this browser, but the switch and retention live in
    // the shared notification settings so every browser behaves the same.
    recordEnabled: raw.recordEnabled !== false,
    historyDays: [0, 7, 30, 90].includes(Number(raw.historyDays)) ? Number(raw.historyDays) : 30,
    openOnClick: raw.openOnClick !== false,
  };
}
export function notifySettingsAreDefault(value) {
  return JSON.stringify(normalizeNotifySettings(value)) === JSON.stringify(normalizeNotifySettings(null));
}
export const NOTIFY_LOG_KEY = 'dsh-keeper:notify-log';
export const NOTIFY_LOG_LIMIT = 500;
export function readNotifyLog() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(NOTIFY_LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}
export function publishNotifyLog(list) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(NOTIFY_LOG_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('dsh-keeper:notify-log', { detail: list }));
  } catch (error) {
    /* best effort */
  }
}
export function notifyRetentionCutoff(days) {
  const value = Number(days);
  return Number.isFinite(value) && value > 0 ? Date.now() - value * 86400000 : 0;
}
export function pruneNotifyLogEntries(list, days) {
  const cutoff = notifyRetentionCutoff(days);
  const kept = [];
  let changed = false;
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const at = Number(item.at);
    if (cutoff > 0 && Number.isFinite(at) && at > 0 && at < cutoff) {
      changed = true;
      continue;
    }
    kept.push(item);
  }
  return { list: kept, changed };
}
export function sweepNotifyLog(days) {
  const current = readNotifyLog();
  const { list, changed } = pruneNotifyLogEntries(current, days);
  if (!changed) return current;
  const next = list.slice(0, NOTIFY_LOG_LIMIT);
  publishNotifyLog(next);
  return next;
}
export function appendNotifyLog(entry, days) {
  const id = String((entry && entry.id) || '');
  const current = readNotifyLog();
  const existingAt = id ? current.findIndex((item) => item && String(item.id) === id) : -1;
  let next;
  if (existingAt >= 0) {
    const previous = current[existingAt];
    next = current.slice();
    next[existingAt] = {
      ...previous,
      ...entry,
      read: previous.read === true || entry.read === true,
      muted: previous.muted === true || entry.muted === true,
    };
  } else {
    next = [entry, ...current];
  }
  const { list: kept } = pruneNotifyLogEntries(next, days);
  publishNotifyLog(kept.slice(0, NOTIFY_LOG_LIMIT));
}
export function markNotifyLogRead(ids?) {
  const wanted = ids ? new Set(ids.map(String)) : null;
  const next = readNotifyLog().map((item) =>
    wanted && !wanted.has(String(item.id)) ? item : { ...item, read: true },
  );
  publishNotifyLog(next);
  return next;
}
export function clearNotifyLog() {
  publishNotifyLog([]);
}
export function notifyUnreadCount(list) {
  return (Array.isArray(list) ? list : []).filter((item) => item && item.read !== true).length;
}
export function notifyMarker(list) {
  const unread = (Array.isArray(list) ? list : []).filter((item) => item && item.read !== true);
  if (unread.length === 0) return { count: 0, state: 'done' };
  if (unread.some((item) => item.kind === 'error' || item.kind === 'stopped')) {
    return { count: unread.length, state: 'error' };
  }
  if (unread.some((item) => item.kind === 'ask')) {
    return { count: unread.length, state: 'warning' };
  }
  return { count: unread.length, state: 'done' };
}
export function notifyClockMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value : '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
export function notifyQuietActive(quiet) {
  if (!quiet || quiet.enabled !== true) return false;
  const start = notifyClockMinutes(quiet.start);
  const end = notifyClockMinutes(quiet.end);
  if (start === null || end === null || start === end) return false;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
export function notifyItemMuted(item, settings) {
  if (!item) return false;
  if (settings.muteDone && item.kind === 'done') return true;
  const muted = Array.isArray(settings.mutedWorkspaces) ? settings.mutedWorkspaces : [];
  if (item.workspaceId && muted.includes(item.workspaceId)) return true;
  return notifyQuietActive(settings.quiet);
}
export function notifySoundGroup(kind) {
  return kind === 'error' || kind === 'stopped' ? 'interrupt' : 'normal';
}
export function notificationPermission() {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default';
  } catch (error) {
    return 'unsupported';
  }
}
export function requestNotificationPermission() {
  try {
    if (typeof Notification === 'undefined') return Promise.resolve('unsupported');
    if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
    return Promise.resolve(Notification.requestPermission());
  } catch (error) {
    return Promise.resolve('unsupported');
  }
}
export function readNotifyCursor() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_CURSOR_KEY) || '';
  } catch (error) {
    return '';
  }
}
export function writeNotifyCursor(value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_CURSOR_KEY, String(value));
  } catch (error) {
    /* best effort */
  }
}
export const NOTIFY_EPOCH_KEY = 'dsh-keeper:notify-epoch';
export function readNotifyEpoch() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_EPOCH_KEY) || '';
  } catch (error) {
    return '';
  }
}
export function writeNotifyEpoch(value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_EPOCH_KEY, String(value || ''));
  } catch (error) {
    /* best effort */
  }
}
export function notifyDebug(bridge, message, data) {
  try {
    if (!bridge || typeof bridge.api !== 'function') return;
    const pending = bridge.api('debugLog', { message, data });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch (error) {
    /* ignore */
  }
}
