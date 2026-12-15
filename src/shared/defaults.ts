/**
 * 共享默认值与归一化：设置项默认值、通知默认配置、以及各类取值收敛函数。
 */
import { EXPORT_FORMATS } from './constants.js';
import type {
  AutoCleanAction,
  AutoCleanSettings,
  ExportFormat,
  KeeperSettings,
  KeeperState,
  NotifyLastChannels,
  NotifySettings,
  NotifySoundEntry,
  RowPreviewSettings,
  SoundKind,
} from '../types/state.js';

/**
 * 归一化函数统一收 `unknown`：入参来自磁盘上的 JSON，任何形状都可能出现。
 * 这里只做一次断言把「对象」收成可索引的记录，后续字段全部按实际类型逐项判断。
 */
function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** 提示音分组：`normal` 是完成音，`interrupt` 是需要用户介入时的提醒音；音色文件与开关都按这个键分组。 */
export const SOUND_KINDS: SoundKind[] = ['normal', 'interrupt'];

/** 自定义音上传时按扩展名取 MIME，只接受这三种格式。 */
export const SOUND_MIME: Record<'mp3' | 'wav' | 'ogg', string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
};

/** 自定义音文件上限 2 MB：客户端上传前先判，宿主保存时再兜一次。 */
export const SOUND_MAX_BYTES = 2 * 1024 * 1024;

/**
 * 通知默认值。
 * `enabled` 不是独立开关，而是横幅（`system`）与声音（`sound`）聚合出来的结果，见 `normalizeNotificationSettings`。
 */
export const NOTIFY_DEFAULTS: NotifySettings = {
  enabled: true,
  onDone: true,
  onError: true,
  onAsk: true,
  system: true,
  inApp: true,
  unfocusedOnly: true,
  // `sound` is the on/off audio channel: 'none' mutes the tones, everything
  // else keeps them on. `sounds` carries the per-group file names.
  sound: 'system',
  // The master switch is derived from the two channels; this remembers the last
  // non-empty combination so turning it back on restores what the user had.
  lastChannels: { banner: true, sound: true },
  volume: 100,
  sounds: { normal: { name: '' }, interrupt: { name: '' } },
  openOnClick: true,
  // Quiet hours (DND): within the local-time window banners and tones are
  // held back, but the notification center still records the entry.
  quiet: { enabled: false, start: '22:00', end: '08:00' },
  // Mute completion reminders only; failures and pending questions still pass.
  muteDone: false,
  // Workspace ids whose notifications are held back (history unaffected).
  mutedWorkspaces: [],
  // Notification-center history is stored per browser, but this setting lives
  // with the other notification options so every browser follows the same rule.
  // 0 = keep forever; otherwise entries older than N days are pruned.
  recordEnabled: true,
  historyDays: 30,
};

/** 设置默认值：与 `state.json` 的 `settings` 同形，`DEFAULT_STATE` 直接展开它。 */
export const DEFAULT_SETTINGS: KeeperSettings = {
  deleteMode: 'trash',
  confirmPurge: true,
  defaultExportFormat: 'md',
  rowPreview: { enabled: true, delay: 400 },
  notifications: { ...NOTIFY_DEFAULTS },
  // Manual "auto clean" suggestions; the client only previews and executes
  // after an explicit confirmation, never on a background timer.
  autoClean: { enabled: false, idleDays: 30, sizeMb: 10, includeBlank: false, action: 'archive', excludedWorkspaces: [] },
};

/** 归一化单条自定义音：只取 `name` 并截到 120 字符，取不到就是空串（表示用内置音）。 */
export function normalizeSoundEntry(value: unknown): NotifySoundEntry {
  const raw = asRecord(value);
  return { name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '' };
}

/**
 * 归一化「上次的通道组合」：字段缺失时沿用传入的 `fallback`；
 * 两个通道都关过则视为没有可复原的组合，回到「两个都开」。
 */
export function normalizeNotifyLastChannels(value: unknown, fallback: NotifyLastChannels): NotifyLastChannels {
  const raw = value !== null && typeof value === 'object' ? asRecord(value) : null;
  const banner = raw ? raw.banner !== false : fallback.banner;
  const sound = raw ? raw.sound !== false : fallback.sound;
  if (banner || sound) return { banner, sound };
  if (fallback.banner || fallback.sound) return { banner: fallback.banner, sound: fallback.sound };
  return { banner: true, sound: true };
}

/** 归一化 `HH:mm` 时钟串：格式不合法就回落 `fallback`，不尝试纠正越界时间。 */
export function normalizeClock(value: unknown, fallback: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value.trim() : '');
  return match ? `${match[1]}:${match[2]}` : fallback;
}

/**
 * 归一化通知设置：入参是磁盘上的任意 JSON，缺字段按默认、脏字段逐项回落。
 * 总开关 `enabled` 由两个通道聚合，不会出现「开着但通道全关」的状态；
 * 音量夹在 0–100，历史保留天数只认 0/7/30/90，`custom` 已并入内置音。
 */
export function normalizeNotificationSettings(value: unknown): NotifySettings {
  const raw = asRecord(value);
  // Older builds stored 'custom'; that synthetic tone is now the built-in
  // default, so only 'none' still means silent.
  const sound = raw.sound === 'none' ? 'none' : 'system';
  const rawBanner = raw.system !== false;
  const rawSoundOn = sound !== 'none';
  const lastChannels = normalizeNotifyLastChannels(raw.lastChannels, {
    banner: rawBanner,
    sound: rawSoundOn,
  });
  // The master switch aggregates the two channels: muting it clears both, and
  // turning the last channel off flips it off, so the persisted state can never
  // claim "enabled" while every channel is silent.
  const enabled = raw.enabled !== false;
  const banner = enabled && rawBanner;
  const soundOn = enabled && rawSoundOn;
  const volume = Number(raw.volume);
  const rawSounds = asRecord(raw.sounds);
  const quiet = asRecord(raw.quiet);
  // 新增 SoundKind 时这里要同步补一行，否则该组会退回默认音。
  const sounds: Record<SoundKind, NotifySoundEntry> = {
    normal: normalizeSoundEntry(rawSounds.normal),
    interrupt: normalizeSoundEntry(rawSounds.interrupt),
  };
  return {
    enabled: banner || soundOn,
    onDone: raw.onDone !== false,
    onError: raw.onError !== false,
    onAsk: raw.onAsk !== false,
    system: banner,
    // The "提醒方式" card was folded into the banner switch: an in-app toast
    // is only a fallback and banners stay background-only, so both are fixed on.
    inApp: true,
    unfocusedOnly: true,
    sound: soundOn ? 'system' : 'none',
    lastChannels,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, Math.round(volume))) : 100,
    sounds,
    quiet: {
      enabled: quiet.enabled === true,
      start: normalizeClock(quiet.start, '22:00'),
      end: normalizeClock(quiet.end, '08:00'),
    },
    muteDone: raw.muteDone === true,
    mutedWorkspaces: Array.isArray(raw.mutedWorkspaces)
      ? raw.mutedWorkspaces.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 100)
      : [],
    recordEnabled: raw.recordEnabled !== false,
    historyDays: [0, 7, 30, 90].includes(Number(raw.historyDays)) ? Number(raw.historyDays) : 30,
    openOnClick: raw.openOnClick !== false,
  };
}

/** `state.json` 的初始值：版本 1、无隐藏面板、`updatedAt` 为 0（首次写入时由宿主刷新）。 */
export const DEFAULT_STATE: KeeperState = {
  version: 1,
  hiddenPanels: [],
  settings: { ...DEFAULT_SETTINGS },
  updatedAt: 0,
};

/** 归一化导出格式：不在 `EXPORT_FORMATS` 里的值统一回落 `md`。 */
export function normalizeExportFormat(value: unknown): ExportFormat {
  return EXPORT_FORMATS.find((item) => item === value) ?? 'md';
}

/** 悬停预览的延迟候选（毫秒），设置页下拉只列这四档。 */
export const ROW_PREVIEW_DELAYS: number[] = [300, 400, 600, 800];

/** 归一化行预览设置：`delay` 只接受 `ROW_PREVIEW_DELAYS` 里的档位，其余回落 400 ms。 */
export function normalizeRowPreview(value: unknown): RowPreviewSettings {
  const raw = asRecord(value);
  const delay = typeof raw.delay === 'number' && ROW_PREVIEW_DELAYS.includes(raw.delay) ? raw.delay : 400;
  return { enabled: raw.enabled !== false, delay };
}

/** 自动整理只有两种动作，默认 `archive`（进回收站的是 `trash`）。 */
export const AUTO_CLEAN_ACTIONS: AutoCleanAction[] = ['archive', 'trash'];

/**
 * 归一化自动整理设置：数值项各自按区间取整收敛（闲置天数 ≤3650、体积 ≤100 MB），
 * 动作不在枚举内回落 `archive`，排除列表只留 1–199 字符的字符串并去重。
 */
export function normalizeAutoCleanSettings(value: unknown): AutoCleanSettings {
  const raw = asRecord(value);
  const clampInt = (input: unknown, min: number, max: number, fallback: number): number => {
    const number = Number(input);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  };
  const action = AUTO_CLEAN_ACTIONS.find((item) => item === raw.action) ?? 'archive';
  return {
    enabled: raw.enabled === true,
    idleDays: clampInt(raw.idleDays, 0, 3650, 30),
    sizeMb: clampInt(raw.sizeMb, 0, 102400, 10),
    includeBlank: raw.includeBlank === true,
    action,
    excludedWorkspaces: Array.isArray(raw.excludedWorkspaces)
      ? [
          ...new Set(
            raw.excludedWorkspaces.filter(
              (id): id is string => typeof id === 'string' && id.length > 0 && id.length < 200,
            ),
          ),
        ]
      : [],
  };
}
