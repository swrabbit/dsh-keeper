/**
 * DSH Keeper — host half.
 *
 * Serves the panel's data API and performs the destructive Work (moving a
 * session log into the plugin's own trash, restoring it, purging it) against
 * the DSH host services instead of touching the registry behind its back.
 *
 * The client half renders three slots: the sidebar panel launcher, the main
 * management panel, and a Settings→Plugins page.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-keeper';

/** Host services this plugin composes. */
export const inject = [
  'webServer',
  'connection',
  'sessionPersistence',
  'workspaceRegistry',
  'sessionController',
];

const NS = 'dsh-keeper';
const PANEL_ID = 'dsh-keeper';
const API_PATH = '/dsh-keeper/api';
const PLUGIN_VERSION = '0.4.2';
const META_NAME = '.dsh-keeper-trash.json';
/** Pre-rename identifiers. Kept only so existing installs migrate in place. */
const LEGACY_NS = 'sidebar-studio';
const LEGACY_META_NAME = '.sidebar-studio-trash.json';
const LEGACY_BUNDLE = 'dsh-sidebar-studio';
/** Bundle names the keeper may be installed under; every self-protection check must recognize all of them. */
const SELF_BUNDLES = new Set(['dsh-keeper', 'dsh-keeper-plugin', LEGACY_BUNDLE]);
const PACKAGE_META = readPackageMeta();
const ENGINE_RANGE = typeof PACKAGE_META?.engines?.dsh === 'string' ? PACKAGE_META.engines.dsh : '';

/**
 * 从当前文件所在目录向上找 package.json。
 * 入口既可能在包根（开发/测试），也可能在 dist/（构建产物），不能写死相对层级。
 */
function readPackageMeta() {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i += 1) {
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      if (meta && meta.name) return meta;
    } catch {
      /* 继续向上一层找 */
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return {};
}

function detectHostVersion() {
  const fromEnv = process.env.DSH_VERSION || process.env.DSH_DESKTOP_VERSION || '';
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  try {
    if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
      const manifestPath = path.join(process.resourcesPath, 'app.asar', 'dsh', 'package.json');
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (typeof manifest?.version === 'string') return manifest.version;
      }
    }
  } catch {
    /* host version detection is best effort */
  }
  return '';
}

function isSelfEntryId(value) {
  return typeof value === 'string' && (value.indexOf('dsh-keeper') !== -1 || value.indexOf(LEGACY_BUNDLE) !== -1);
}

const SOUND_KINDS = ['normal', 'interrupt'];
const SOUND_MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg' };
const SOUND_MAX_BYTES = 2 * 1024 * 1024;

const NOTIFY_DEFAULTS = {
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

const DEFAULT_SETTINGS = {
  deleteMode: 'trash',
  confirmPurge: true,
  defaultExportFormat: 'md',
  rowPreview: { enabled: true, delay: 400 },
  notifications: { ...NOTIFY_DEFAULTS },
  // Manual "auto clean" suggestions; the client only previews and executes
  // after an explicit confirmation, never on a background timer.
  autoClean: { enabled: false, idleDays: 30, sizeMb: 10, includeBlank: false, action: 'archive', excludedWorkspaces: [] },
};

function normalizeSoundEntry(value) {
  const raw = value && typeof value === 'object' ? value : {};
  return { name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '' };
}

function normalizeNotifyLastChannels(value, fallback) {
  const raw = value && typeof value === 'object' ? value : null;
  const banner = raw ? raw.banner !== false : fallback.banner;
  const sound = raw ? raw.sound !== false : fallback.sound;
  if (banner || sound) return { banner, sound };
  if (fallback.banner || fallback.sound) return { banner: fallback.banner, sound: fallback.sound };
  return { banner: true, sound: true };
}

function normalizeClock(value, fallback) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value.trim() : '');
  return match ? `${match[1]}:${match[2]}` : fallback;
}

function normalizeNotificationSettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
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
  const rawSounds = raw.sounds && typeof raw.sounds === 'object' ? raw.sounds : {};
  const sounds = {};
  for (const kind of SOUND_KINDS) sounds[kind] = normalizeSoundEntry(rawSounds[kind]);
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
      enabled: raw.quiet?.enabled === true,
      start: normalizeClock(raw.quiet?.start, '22:00'),
      end: normalizeClock(raw.quiet?.end, '08:00'),
    },
    muteDone: raw.muteDone === true,
    mutedWorkspaces: Array.isArray(raw.mutedWorkspaces)
      ? raw.mutedWorkspaces.filter((id) => typeof id === 'string' && id).slice(0, 100)
      : [],
    recordEnabled: raw.recordEnabled !== false,
    historyDays: [0, 7, 30, 90].includes(Number(raw.historyDays)) ? Number(raw.historyDays) : 30,
    openOnClick: raw.openOnClick !== false,
  };
}

const DEFAULT_STATE = {
  version: 1,
  hiddenPanels: [],
  settings: { ...DEFAULT_SETTINGS },
  updatedAt: 0,
};

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const infoCache = new Map();

/* ------------------------------------------------------------------ paths */

function dshHome() {
  const fromEnv = process.env.DSH_HOME;
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) return fromEnv;
  return path.join(os.homedir(), '.dsh');
}

function storagesDir() {
  return path.join(dshHome(), 'storages');
}

function dataDir() {
  return path.join(storagesDir(), NS);
}

function legacyDataDir() {
  return path.join(storagesDir(), LEGACY_NS);
}

function copyMissingTree(from, to) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) copyMissingTree(path.join(from, name), path.join(to, name));
    return;
  }
  if (!fs.existsSync(to)) fs.copyFileSync(from, to);
}

/**
 * Move an old `storages/sidebar-studio` tree into the new data directory without
 * overwriting anything the user already created under the new name. The old
 * directory is left in place as a one-version rollback.
 */
const MIGRATION_MARKER = '.dsh-keeper-migrated';

function migrateLegacyData() {
  const target = dataDir();
  const legacy = legacyDataDir();
  if (path.resolve(target) === path.resolve(legacy)) return false;
  try {
    if (!fs.existsSync(legacy)) return false;
    if (fs.existsSync(path.join(target, MIGRATION_MARKER))) return false;
    fs.mkdirSync(target, { recursive: true });
    for (const name of fs.readdirSync(legacy)) {
      copyMissingTree(path.join(legacy, name), path.join(target, name));
    }
    fs.writeFileSync(path.join(target, MIGRATION_MARKER), `${new Date().toISOString()}\n`, 'utf8');
    return true;
  } catch (error) {
    console.warn('[dsh-keeper] legacy data migration failed:', error?.message ?? error);
    return false;
  }
}

function stateFile() {
  return path.join(dataDir(), 'state.json');
}

function trashRoot() {
  return path.join(dataDir(), 'trash');
}

function soundsDir() {
  return path.join(dataDir(), 'sounds');
}

function workspaceFile() {
  return path.join(storagesDir(), 'workspace.json');
}

function sessionsRoot() {
  return path.join(dshHome(), 'sessions');
}

/* ------------------------------------------------------ profile patch layer */

function profileDir() {
  const fromEnv = process.env.DSH_PROFILE_DIR;
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) return fromEnv;
  return path.join(dshHome(), 'profiles', 'desktop');
}

function profilePatchFile() {
  return path.join(profileDir(), 'cordis.patch.yml');
}

const PATCH_BLOCK_START = /^\s*-\s/;
const PATCH_BLOCK_ID = /^\s*-?\s*id:\s*["']?([^"'\s#]+)/;
const PATCH_BLOCK_NAME = /^\s*name:\s*["']?([^"'\s#]+)/;
const PATCH_BLOCK_DISABLED = /^\s*disabled:\s*true\s*$/m;

/**
 * Rows this profile disables through a patch override (`- id: <x>` plus only
 * `disabled: true`). The Loader drops those rows from its live entry list, so
 * `pluginManager.listPlugins()` can neither show nor re-enable them any more;
 * the profile patch layer is the only surviving record.
 */
function readDisabledPatches() {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (const line of lines) {
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      if (current) blocks.push(current);
      current = { lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  const rows = [];
  for (const block of blocks) {
    const body = block.lines.join('\n');
    if (!PATCH_BLOCK_DISABLED.test(body)) continue;
    const idMatch = block.lines.map((line) => line.match(PATCH_BLOCK_ID)).find(Boolean);
    if (!idMatch) continue;
    const keys = block.lines
      .map((line) => line.match(/^\s{2,}([A-Za-z_][\w-]*):/))
      .filter(Boolean)
      .map((match) => match[1]);
    if (keys.some((key) => key !== 'id' && key !== 'name' && key !== 'disabled')) continue;
    const nameMatch = block.lines.map((line) => line.match(PATCH_BLOCK_NAME)).find(Boolean);
    rows.push({ id: idMatch[1], name: nameMatch ? nameMatch[1] : null });
  }
  return rows;
}

/**
 * Read every profile patch block that toggles one plugin with a literal boolean
 * `disabled`, so the UI can tell a manual override from the installation default.
 * Conditional (`!!js`) patches are reported as conditional and never guessed.
 */
function readProfileOverrides() {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (const line of lines) {
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      if (current) blocks.push(current);
      current = { lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  const rows = [];
  for (const block of blocks) {
    const body = block.lines.join('\n');
    const idMatch = block.lines.map((line) => line.match(PATCH_BLOCK_ID)).find(Boolean);
    if (!idMatch) continue;
    const literal = body.match(/^\s*disabled:\s*(true|false)\s*$/m);
    const conditional = /^\s*disabled:\s*!!js/m.test(body) || /!!js|!!str/.test(body);
    if (!literal && !conditional) continue;
    rows.push({
      id: idMatch[1],
      disabled: literal ? literal[1] === 'true' : null,
      conditional,
    });
  }
  return rows;
}

/** Remove one pure `- id / disabled: true` override so the Loader mounts it again. */
function enableDisabledPatch(patchId) {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return false;
  }
  const lines = text.split(/\r?\n/);
  let start = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(PATCH_BLOCK_ID);
    if (!match || match[1] !== patchId) continue;
    if (!(PATCH_BLOCK_START.test(lines[index]) || lines[index].trim() === '-')) continue;
    start = index;
    break;
  }
  if (start === -1) return false;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (PATCH_BLOCK_START.test(lines[index]) || lines[index].trim() === '-') {
      end = index;
      break;
    }
  }
  if (end >= lines.length) end = lines.length;
  while (end < lines.length && lines[end].trim() === '') end += 1;
  const blockText = lines.slice(start, end).join('\n');
  if (!PATCH_BLOCK_DISABLED.test(blockText)) return false;
  lines.splice(start, end - start);
  const next = `${lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '')}\n`;
  try {
    fs.writeFileSync(profilePatchFile(), next, 'utf8');
  } catch {
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------- json */

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/* ------------------------------------------------------------------ state */

function readState() {
  const raw = readJson(stateFile(), null);
  const state = raw && typeof raw === 'object' ? raw : {};
  const settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  const hidden = Array.isArray(state.hiddenPanels)
    ? state.hiddenPanels.filter((id) => typeof id === 'string' && id.length > 0 && id.length < 200)
    : [];
  return {
    version: 1,
    hiddenPanels: [...new Set(hidden)],
    settings: {
      deleteMode: settings.deleteMode === 'delete' ? 'delete' : 'trash',
      confirmPurge: settings.confirmPurge !== false,
      defaultExportFormat: normalizeExportFormat(settings.defaultExportFormat),
      rowPreview: normalizeRowPreview(settings.rowPreview),
      notifications: normalizeNotificationSettings(settings.notifications),
      autoClean: normalizeAutoCleanSettings(settings.autoClean),
    },
    updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : 0,
  };
}

function writeState(state) {
  const next = {
    version: 1,
    hiddenPanels: [...new Set(state.hiddenPanels ?? [])],
    settings: {
      deleteMode: state.settings?.deleteMode === 'delete' ? 'delete' : 'trash',
      confirmPurge: state.settings?.confirmPurge !== false,
      defaultExportFormat: normalizeExportFormat(state.settings?.defaultExportFormat),
      rowPreview: normalizeRowPreview(state.settings?.rowPreview),
      notifications: normalizeNotificationSettings(state.settings?.notifications),
      autoClean: normalizeAutoCleanSettings(state.settings?.autoClean),
    },
    updatedAt: Date.now(),
  };
  writeJson(stateFile(), next);
  return next;
}

function readRegistryState() {
  const raw = readJson(workspaceFile(), null);
  const global = raw && raw.global && typeof raw.global === 'object' ? raw.global : {};
  const toSet = (value) =>
    new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);
  return {
    archived: toSet(global.archivedSessionIds),
    pinned: toSet(global.pinnedSessionIds),
  };
}

/* --------------------------------------------------------------- sessions */

function assertSessionId(id) {
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9_-]{1,120}$/.test(id)) {
    throw fail('BAD_SESSION_ID', `Invalid session id: ${String(id)}`);
  }
  return id;
}

function listSessionDirs() {
  const root = sessionsRoot();
  const out = [];
  let groups = [];
  try {
    groups = fs.readdirSync(root);
  } catch {
    return out;
  }
  for (const group of groups) {
    const groupPath = path.join(root, group);
    let groupStat;
    try {
      groupStat = fs.statSync(groupPath);
    } catch {
      continue;
    }
    if (!groupStat.isDirectory()) continue;
    let names = [];
    try {
      names = fs.readdirSync(groupPath);
    } catch {
      continue;
    }
    for (const entry of names) {
      if (!entry.startsWith('session-')) continue;
      const dir = path.join(groupPath, entry);
      let stat;
      try {
        stat = fs.statSync(dir);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) continue;
      out.push({ id: entry, dir, group, mtimeMs: stat.mtimeMs });
    }
  }
  return out;
}

function sessionLogFile(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const log = names.find((n) => n.endsWith('.jsonl.zstd')) ?? names.find((n) => n.endsWith('.jsonl'));
  return log ? path.join(dir, log) : null;
}

function dirSize(dir) {
  let total = 0;
  let names = [];
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of names) {
    const full = path.join(dir, entry.name);
    try {
      if (entry.isDirectory()) total += dirSize(full);
      else total += fs.statSync(full).size;
    } catch {
      /* skip unreadable entries */
    }
  }
  return total;
}

function hasZstd() {
  return typeof zlib.zstdDecompressSync === 'function';
}

/**
 * Whether this runtime decodes back-to-back zstd frames in one call.
 *
 * A DSH 0.3 session log is a long run of small concatenated frames. Electron's
 * Node returns every frame after the given offset, while other Node builds stop
 * at the first frame. Probing once keeps both runtimes correct: decoding from
 * every frame start would otherwise decode the whole tail again each time,
 * which is quadratic in time and memory (a 30 MB log ballooned the host by
 * 10 GB+ and pinned a core until the desktop window could never handshake).
 */
let zstdMultiFrame;
function zstdDecodesAllFrames() {
  if (zstdMultiFrame !== undefined) return zstdMultiFrame;
  try {
    const frames = ['1\n', '2\n'].map((text) => zlib.zstdCompressSync(Buffer.from(text, 'utf8')));
    zstdMultiFrame = zlib.zstdDecompressSync(Buffer.concat(frames)).toString('utf8') === '1\n2\n';
  } catch {
    zstdMultiFrame = false;
  }
  return zstdMultiFrame;
}

/** Yield the decoded content of a log's frames, in file order, without overlap. */
function* zstdFrames(buffer) {
  const first = buffer.indexOf(ZSTD_MAGIC);
  if (first === -1) return;
  if (zstdDecodesAllFrames()) {
    try {
      yield zlib.zstdDecompressSync(buffer.subarray(first));
    } catch {
      /* an unreadable log decodes to nothing */
    }
    return;
  }
  let index = first;
  while (index !== -1) {
    try {
      yield zlib.zstdDecompressSync(buffer.subarray(index));
    } catch {
      /* not a frame start; ignore */
    }
    index = buffer.indexOf(ZSTD_MAGIC, index + 4);
  }
}

function decodeZstdLog(file) {
  const buffer = fs.readFileSync(file);
  const chunks = [];
  for (const frame of zstdFrames(buffer)) chunks.push(frame);
  const text = Buffer.concat(chunks).toString('utf8');
  const events = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') events.push(parsed);
    } catch {
      /* partial line in a frame boundary; ignore */
    }
  }
  return { text, events };
}

const LINE_START_BYTE = 123; /* { */
const NEWLINE_BYTE = 10;
const USER_MESSAGE_PREFIX = Buffer.from('{"type":"user/message"', 'utf8');
const ASSISTANT_MESSAGE_PREFIX = Buffer.from('{"type":"assistant/message"', 'utf8');
const SESSION_TITLE_PREFIX = Buffer.from('{"type":"session/title"', 'utf8');
const MAX_PENDING_BYTES = 1 << 20;

function bufferStartsWith(buffer, prefix) {
  return buffer.length >= prefix.length && buffer.compare(prefix, 0, prefix.length, 0, prefix.length) === 0;
}

/**
 * Summarize a zstd session log for the catalog without materializing it.
 *
 * The catalog only needs the title, the message count, the event count and the
 * last timestamp. Every event line starts with `{"type":"<type>"`, so the type
 * is a byte-prefix test on a Buffer; only title events and the first user
 * message are parsed at all, and the text is scanned in place instead of being
 * split into hundreds of thousands of strings.
 */
function summarizeZstdLog(file) {
  const buffer = fs.readFileSync(file);
  let title = '';
  let firstUser = '';
  let messages = 0;
  let eventCount = 0;
  let lastLine = null;
  let pending = Buffer.alloc(0);

  const handleLine = (line) => {
    if (line.length === 0 || line[0] !== LINE_START_BYTE) return;
    eventCount += 1;
    lastLine = line;
    if (bufferStartsWith(line, SESSION_TITLE_PREFIX)) {
      try {
        const parsed = JSON.parse(line.toString('utf8'));
        if (parsed && typeof parsed.data?.title === 'string' && parsed.data.title.trim()) {
          title = parsed.data.title.trim();
        }
      } catch {
        /* ignore a torn line */
      }
      return;
    }
    if (bufferStartsWith(line, USER_MESSAGE_PREFIX)) {
      messages += 1;
      if (!firstUser) {
        try {
          firstUser = messageText(JSON.parse(line.toString('utf8'))?.data);
        } catch {
          /* ignore a torn line */
        }
      }
      return;
    }
    if (bufferStartsWith(line, ASSISTANT_MESSAGE_PREFIX)) messages += 1;
  };

  for (const frame of zstdFrames(buffer)) {
    if (!frame || frame.length === 0) continue;
    const joined = pending.length > 0 ? Buffer.concat([pending, frame]) : frame;
    let start = 0;
    for (;;) {
      const newline = joined.indexOf(NEWLINE_BYTE, start);
      if (newline === -1) break;
      handleLine(joined.subarray(start, newline));
      start = newline + 1;
    }
    // Keep only the unfinished tail line; a frame that never breaks a line must
    // not grow the pending buffer without bound.
    pending = start === 0 ? joined : Buffer.from(joined.subarray(start));
    if (pending.length > MAX_PENDING_BYTES) {
      handleLine(pending);
      pending = Buffer.alloc(0);
    }
  }
  if (pending.length > 0) handleLine(pending);

  let lastTime = 0;
  if (lastLine) {
    try {
      const parsed = JSON.parse(lastLine.toString('utf8'));
      if (parsed && typeof parsed.time === 'number') lastTime = parsed.time;
    } catch {
      /* ignore a torn last line */
    }
  }
  return {
    title: title || truncate(firstUser, 80) || '',
    messageCount: messages,
    eventCount,
    lastTime,
  };
}

async function readEventsViaPersistence(ctx, id) {
  let handle;
  try {
    handle = await ctx.sessionPersistence.open(id, 'read');
  } catch {
    return [];
  }
  try {
    const result = await handle.read();
    return Array.isArray(result?.events) ? result.events : [];
  } catch {
    return [];
  } finally {
    try {
      await handle.close();
    } catch {
      /* ignore */
    }
  }
}

function messageText(data) {
  const direct = contentTextOf(data?.content);
  if (direct) return direct;
  // Assistant events keep the model message under `data.message`.
  const nested = contentTextOf(data?.message?.content);
  if (nested) return nested;
  if (typeof data?.text === 'string' && data.text.trim()) return data.text.trim();
  return '';
}

function truncate(text, max) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Toast bodies are plain text: strip the Markdown the model writes so that
 * `**bold**` / `` `code` `` never leak into a Windows notification.
 */
function stripMarkdown(text) {
  return String(text ?? '')
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, ' $1 ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}(?:[-*+]|\d{1,3}[.)])\s+/gm, '')
    .replace(/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/gm, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(^|[^\w])_([^_\n]+)_(?![\w])/g, '$1$2')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/\|/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

function deriveFromEvents(events, fallbackTitle) {
  let title = '';
  let firstUser = '';
  let messages = 0;
  let lastTime = 0;
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (typeof event.time === 'number' && event.time > lastTime) lastTime = event.time;
    if (event.type === 'session/title' && typeof event.data?.title === 'string') {
      const candidate = event.data.title.trim();
      if (candidate) title = candidate;
    }
    if (event.type === 'user/message') {
      messages += 1;
      if (!firstUser) firstUser = messageText(event.data);
    } else if (event.type === 'assistant/message') {
      messages += 1;
    }
  }
  return {
    title: title || truncate(firstUser, 80) || truncate(fallbackTitle ?? '', 80) || '',
    messageCount: messages,
    lastTime,
  };
}

async function sessionInfo(ctx, id, snapshot, dirMap, runningSet, registry) {
  const found = dirMap.get(id);
  const dir = found?.dir ?? null;
  const logFile = dir ? sessionLogFile(dir) : null;
  let sizeBytes = snapshot?.sizeBytes;
  if (typeof sizeBytes !== 'number') {
    try {
      sizeBytes = logFile ? fs.statSync(logFile).size : dirSize(dir ?? '');
    } catch {
      sizeBytes = 0;
    }
  }
  const revision = snapshot?.revision;
  const cached = infoCache.get(id);
  let base;
  if (cached && cached.revision === revision && cached.sizeBytes === sizeBytes && cached.dir === dir) {
    base = cached.info;
  } else {
    let events = [];
    let summary = null;
    if (logFile && hasZstd()) {
      try {
        summary = summarizeZstdLog(logFile);
      } catch {
        summary = null;
      }
    }
    if (!summary) {
      events = await readEventsViaPersistence(ctx, id);
    }
    const derived = summary
      ? { title: summary.title, messageCount: summary.messageCount, lastTime: summary.lastTime }
      : deriveFromEvents(events, '');
    const eventCount = summary ? summary.eventCount : events.length;
    const createdAt = snapshot?.header?.createdAt;
    base = {
      id,
      title: derived.title || snapshot?.header?.id || id,
      sizeBytes,
      eventCount: eventCount > 0 ? eventCount : snapshot?.eventCount ?? 0,
      messageCount: derived.messageCount,
      blank: derived.messageCount === 0,
      createdAt: typeof createdAt === 'number' ? createdAt : (dir ? safeMtime(logFile) : Date.now()),
      updatedAt: derived.lastTime || safeMtime(logFile) || Date.now(),
      formatStatus: snapshot?.formatStatus ?? 'current',
      missingLog: !logFile,
      hasTitle: Boolean(derived.title),
    };
    infoCache.set(id, { revision, sizeBytes, dir, info: base });
  }
  return {
    ...base,
    running: runningSet.has(id),
    archived: registry.archived.has(id),
    pinned: registry.pinned.has(id),
    origin: typeof snapshot?.header?.origin === 'string' ? snapshot.header.origin : '',
    parentSession: typeof snapshot?.header?.parentSession === 'string' ? snapshot.header.parentSession : '',
  };
}

function safeMtime(file) {
  try {
    return file ? Math.round(fs.statSync(file).mtimeMs) : 0;
  } catch {
    return 0;
  }
}

/* ------------------------------------------------------------------ trash */

function sanitizeTrashId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(id)) {
    throw fail('BAD_TRASH_ID', `Invalid trash id: ${String(id)}`);
  }
  return id;
}

function trashDirOf(trashId) {
  return path.join(trashRoot(), sanitizeTrashId(trashId));
}

function readTrash() {
  const root = trashRoot();
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {
    return [];
  }
  const entries = [];
  for (const name of names) {
    const dir = path.join(root, name);
    let stat;
    try {
      stat = fs.statSync(dir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    const meta = readJson(path.join(dir, META_NAME), null) ?? readJson(path.join(dir, LEGACY_META_NAME), null);
    if (!meta || typeof meta !== 'object' || typeof meta.sessionId !== 'string') continue;
    entries.push({
      trashId: name,
      sessionId: meta.sessionId,
      title: typeof meta.title === 'string' && meta.title ? meta.title : meta.sessionId,
      workspaceId: typeof meta.workspaceId === 'string' ? meta.workspaceId : null,
      workspaceTitle: typeof meta.workspaceTitle === 'string' ? meta.workspaceTitle : '',
      workspacePath: typeof meta.workspacePath === 'string' ? meta.workspacePath : '',
      deletedAt: typeof meta.deletedAt === 'number' ? meta.deletedAt : Math.round(stat.mtimeMs),
      sizeBytes: dirSize(dir),
      wasArchived: meta.wasArchived === true,
    });
  }
  entries.sort((a, b) => b.deletedAt - a.deletedAt);
  return entries;
}

/* --------------------------------------------------------------- registry */

function workspaceContaining(ctx, sessionId) {
  try {
    return ctx.workspaceRegistry.list().find((workspace) => workspace.sessionIds.includes(sessionId)) ?? null;
  } catch {
    return null;
  }
}

async function detachSession(ctx, sessionId) {
  const workspace = workspaceContaining(ctx, sessionId);
  if (!workspace) return null;
  try {
    await workspace.detachSession(sessionId);
    return workspace.id;
  } catch {
    return null;
  }
}

async function attachSession(ctx, sessionId, workspaceId, workspacePath, workspaceTitle) {
  let workspace = null;
  try {
    if (workspaceId) workspace = ctx.workspaceRegistry.get(workspaceId) ?? null;
  } catch {
    workspace = null;
  }
  if (!workspace && workspacePath) {
    try {
      workspace = ctx.workspaceRegistry.resolveByPath(workspacePath) ?? null;
    } catch {
      workspace = null;
    }
  }
  if (!workspace && workspacePath) {
    try {
      workspace = ctx.workspaceRegistry.create(workspacePath, workspaceTitle || undefined);
    } catch {
      workspace = null;
    }
  }
  if (!workspace) throw fail('WORKSPACE_MISSING', '会话所属工作区已不存在，无法恢复。');
  await workspace.attachSession(sessionId);
  return workspace.id;
}

/* -------------------------------------------------------------- API types */

async function runningSet(ctx) {
  const set = new Set();
  try {
    const result = await ctx.sessionController.list({}, new AbortController().signal);
    const items = Array.isArray(result?.items) ? result.items : [];
    for (const item of items) {
      if (item && item.running === true && typeof item.sessionId === 'string') set.add(item.sessionId);
    }
  } catch {
    /* running detection is best effort */
  }
  return set;
}

async function buildBootstrap(ctx) {
  const state = readState();
  const registry = readRegistryState();
  const running = await runningSet(ctx);

  let snapshots = [];
  try {
    snapshots = await ctx.sessionPersistence.list();
  } catch {
    snapshots = [];
  }
  const snapshotMap = new Map();
  for (const snapshot of snapshots) {
    if (snapshot?.header?.id) snapshotMap.set(snapshot.header.id, snapshot);
  }

  const dirMap = new Map(listSessionDirs().map((entry) => [entry.id, entry]));

  let registryWorkspaces = [];
  try {
    registryWorkspaces = ctx.workspaceRegistry.list();
  } catch {
    registryWorkspaces = [];
  }
  const cache = new Map();
  const workspaces = [];
  for (const workspace of registryWorkspaces) {
    const sessions = [];
    for (const id of workspace.sessionIds) {
      let info = cache.get(id);
      if (!info) {
        info = await sessionInfo(ctx, id, snapshotMap.get(id), dirMap, running, registry);
        cache.set(id, info);
      }
      sessions.push(info);
    }
    sessions.sort((a, b) => b.updatedAt - a.updatedAt);
    workspaces.push({
      id: workspace.id,
      title: workspace.title,
      path: workspace.path,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
      sessions,
    });
  }

  return {
    version: PLUGIN_VERSION,
    engineRange: ENGINE_RANGE,
    dshVersion: detectHostVersion(),
    panelId: PANEL_ID,
    state,
    workspaces,
    trash: readTrash(),
    canOpenPath: canOpenWorkspacePath(ctx),
    exportFormats: EXPORT_FORMATS,
    paths: { sessionsRoot: sessionsRoot(), dataDir: dataDir(), trashDir: trashRoot() },
  };
}

/** Small read for the settings page: no session catalog, no log decoding. */
function buildSettingsBootstrap(ctx) {
  return {
    version: PLUGIN_VERSION,
    engineRange: ENGINE_RANGE,
    dshVersion: detectHostVersion(),
    panelId: PANEL_ID,
    state: readState(),
    trash: readTrash(),
    canOpenPath: canOpenWorkspacePath(ctx),
    exportFormats: EXPORT_FORMATS,
    paths: { sessionsRoot: sessionsRoot(), dataDir: dataDir(), trashDir: trashRoot() },
  };
}

let bootstrapMemo = { at: 0, value: null, pending: null };
const BOOTSTRAP_MEMO_TTL = 2000;
function invalidateBootstrap() {
  bootstrapMemo.at = 0;
}
async function bootstrapCached(ctx) {
  const now = Date.now();
  if (bootstrapMemo.value && now - bootstrapMemo.at < BOOTSTRAP_MEMO_TTL) return bootstrapMemo.value;
  if (bootstrapMemo.pending) return bootstrapMemo.pending;
  bootstrapMemo.pending = buildBootstrap(ctx)
    .then((value) => {
      bootstrapMemo.value = value;
      bootstrapMemo.at = Date.now();
      return value;
    })
    .finally(() => {
      bootstrapMemo.pending = null;
    });
  return bootstrapMemo.pending;
}

/**
 * Refresh display metadata for a small set of sessions. The client already
 * owns the session catalog (membership, running, title), so only the fields
 * that need storage access are computed here: `stat()` reads the header and
 * revision without decoding the log, and `sessionInfo` reuses its per-session
 * cache for quiet sessions. This keeps live refresh at roughly one header read
 * per changed session instead of a full bootstrap scan.
 */
async function sessionDetails(ctx, payload) {
  const rawIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  const ids = [];
  const seen = new Set();
  for (const rawId of rawIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 200) break;
  }
  if (ids.length === 0) return { sessions: [] };

  let registry;
  try {
    registry = readRegistryState();
  } catch {
    registry = { archived: new Set(), pinned: new Set() };
  }

  const snapshots = new Map();
  const dirMap = new Map();
  const missing = [];
  for (const id of ids) {
    let snapshot = null;
    try {
      snapshot = await ctx.sessionPersistence.stat(id);
    } catch {
      snapshot = null;
    }
    if (!snapshot) {
      missing.push(id);
      continue;
    }
    snapshots.set(id, snapshot);
    const logPath = snapshot?.location?.kind === 'jsonl' && typeof snapshot.location.path === 'string'
      ? snapshot.location.path
      : '';
    if (logPath) dirMap.set(id, { id, dir: path.dirname(logPath) });
  }
  if (missing.length > 0) {
    const missingIds = new Set(missing);
    try {
      for (const entry of listSessionDirs()) {
        if (missingIds.has(entry.id) && !dirMap.has(entry.id)) dirMap.set(entry.id, entry);
      }
    } catch {
      /* directory scan is best effort */
    }
  }

  const sessions = [];
  for (const id of ids) {
    try {
      const info = await sessionInfo(ctx, id, snapshots.get(id), dirMap, new Set(), registry);
      sessions.push(info);
    } catch {
      /* unreadable sessions keep their last known row on the client */
    }
  }
  return { sessions };
}

/**
 * The service that hands Host paths to the native desktop.
 *
 * DSH 0.3 moved this off the session controller onto its own `desktopFiles`
 * service (`canOpen`/`open`/`applications`); 0.2 exposed the same operations as
 * `sessionController.openWorkspacePath`. Look it up by name so one build works
 * on both.
 */
function desktopFilesService(ctx) {
  if (typeof ctx.get !== 'function') return null;
  for (const serviceName of ['desktopFiles', 'workspaceFiles']) {
    let service;
    try {
      service = ctx.get(serviceName);
    } catch {
      service = undefined;
    }
    if (service && typeof service.open === 'function') return service;
  }
  return null;
}

/** Last resort: ask the platform's own file manager, straight from the Host process. */
function openWithSystemFileManager(target, action) {
  const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args =
    process.platform === 'win32' && action === 'reveal'
      ? [`/select,${target}`]
      : process.platform === 'darwin' && action === 'reveal'
        ? ['-R', target]
        : [target];
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, { detached: true, stdio: 'ignore' });
    } catch (error) {
      reject(error);
      return;
    }
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

/** Whether this deployment can hand a workspace folder to the native desktop. */
function canOpenWorkspacePath(ctx) {
  const files = desktopFilesService(ctx);
  if (files) {
    if (typeof files.canOpen !== 'function') return true;
    try {
      return files.canOpen() === true;
    } catch {
      return false;
    }
  }
  const controller = ctx.sessionController;
  if (controller && typeof controller.openWorkspacePath === 'function') {
    if (typeof controller.canOpenWorkspacePath !== 'function') return true;
    try {
      return controller.canOpenWorkspacePath() === true;
    } catch {
      return false;
    }
  }
  return typeof spawn === 'function';
}

/** Open one workspace folder in the Host desktop file manager. */
async function openWorkspacePath(ctx, payload) {
  const raw = typeof payload?.path === 'string' ? payload.path.trim() : '';
  if (!raw) throw fail('BAD_PATH', '缺少工作区路径。');
  const action = payload?.action === 'reveal' ? 'reveal' : 'open';
  const files = desktopFilesService(ctx);
  if (files) {
    try {
      const value = await files.open({ path: raw, action }, AbortSignal.timeout(15000));
      return { opened: value?.opened !== false, path: raw };
    } catch {
      /* service present but refused this path; fall through to the file manager */
    }
  }
  const controller = ctx.sessionController;
  if (controller && typeof controller.openWorkspacePath === 'function') {
    const value = await controller.openWorkspacePath({ path: raw }, AbortSignal.timeout(15000));
    return { opened: value?.opened === true, path: raw };
  }
  try {
    await openWithSystemFileManager(raw, action);
    return { opened: true, path: raw };
  } catch (error) {
    throw fail('OPEN_FAILED', `打开本地路径失败：${error?.message ?? String(error)}`);
  }
}

/** Enable or disable one Loader entry through the profile plugin manager. */
async function setPluginEnabled(ctx, payload) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.setPluginEnabled !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持启用/禁用插件。');
  }
  const entryId = typeof payload?.entryId === 'string' ? payload.entryId : '';
  if (!entryId) throw fail('BAD_ENTRY_ID', '缺少插件入口 id。');
  if (isSelfEntryId(entryId)) throw fail('PROTECTED', 'DSH 管家自身不能被禁用。');
  const enabled = payload?.enabled === true;
  const result = await manager.setPluginEnabled(entryId, enabled);
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result?.changed === true,
    enabled,
    application: typeof result?.application === 'string' ? result.application : null,
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    error: result?.error ?? null,
  };
}

/** Uninstall one profile-owned bundle through the profile plugin manager. */
async function uninstallPlugin(ctx, payload) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.removeBundle !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持卸载插件。');
  }
  const name = typeof payload?.bundle === 'string' ? payload.bundle.trim() : '';
  if (!name) throw fail('BAD_BUNDLE', '缺少插件包名。');
  if (payload?.confirm !== true) throw fail('CONFIRM_REQUIRED', '卸载操作需要二次确认。');
  if (SELF_BUNDLES.has(name)) throw fail('PROTECTED', '不能卸载 DSH 管家自身。');
  let bundle = null;
  try {
    const bundles = await manager.listBundles();
    bundle = (Array.isArray(bundles) ? bundles : []).find((entry) => entry && entry.name === name) ?? null;
  } catch {
    bundle = null;
  }
  if (!bundle) throw fail('NOT_FOUND', '找不到该插件包。');
  if (bundle.removable !== true) throw fail('NOT_REMOVABLE', '该插件不能被卸载。');
  const result = await manager.removeBundle(name);
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result?.changed === true,
    application: typeof result?.application === 'string' ? result.application : null,
    bundle: name,
    version: typeof bundle.version === 'string' ? bundle.version : null,
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    error: result?.error ?? null,
  };
}

/**
 * Re-enable a row this profile disabled through a pure patch override. The
 * Loader drops disabled rows from listPlugins(), so pluginManager has no row to
 * address any more; removing our own `disabled: true` override is the only
 * recovery path, and the Loader only reads the patch at startup.
 */
async function enablePluginOverride(ctx, payload) {
  const patchId = typeof payload?.patchId === 'string' ? payload.patchId.trim() : '';
  if (!patchId) throw fail('BAD_PATCH_ID', '缺少需要恢复的插件行 id。');
  if (isSelfEntryId(patchId)) throw fail('PROTECTED', 'DSH 管家自身不能被修改。');
  const known = readDisabledPatches().some((row) => row.id === patchId);
  if (!known) throw fail('NOT_FOUND', '找不到该插件的禁用记录，请在「设置 → 插件」中手动启用。');
  if (!enableDisabledPatch(patchId)) throw fail('WRITE_FAILED', '无法更新 profile 补丁文件，请手动启用该插件。');
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return { changed: true, patchId, application: 'restart-required' };
}

/* ------------------------------------------------------------ translation */

const TRANSLATIONS_FILE = 'translations.json';
const TRANSLATION_TTL_MS = 1000 * 60 * 60 * 24 * 90;
const TRANSLATION_MAX_ENTRIES = 400;

function translationsFile() {
  return path.join(dataDir(), TRANSLATIONS_FILE);
}

let translationCache = null;

function readTranslations() {
  if (translationCache) return translationCache;
  const raw = readJson(translationsFile(), null);
  const entries = raw && typeof raw === 'object' && raw.entries && typeof raw.entries === 'object' ? raw.entries : {};
  translationCache = entries;
  return translationCache;
}

function writeTranslations(map) {
  try {
    const keys = Object.keys(map);
    let next = map;
    if (keys.length > TRANSLATION_MAX_ENTRIES) {
      keys.sort((a, b) => (map[b]?.at ?? 0) - (map[a]?.at ?? 0));
      next = {};
      for (const key of keys.slice(0, TRANSLATION_MAX_ENTRIES)) next[key] = map[key];
    }
    translationCache = next;
    writeJson(translationsFile(), { version: 1, entries: next });
  } catch {
    /* the translation cache is best effort */
  }
}

/** Translate one short English text into Simplified Chinese with the Host model. */
async function translateWithLlm(llm, text) {
  const providers = typeof llm.listProviders === 'function' ? llm.listProviders() : [];
  const order = [];
  for (const provider of Array.isArray(providers) ? providers : []) {
    const id = typeof provider === 'string' ? provider : provider && provider.id;
    if (typeof id === 'string' && id && !order.includes(id)) order.push(id);
  }
  order.sort((a, b) => Number(b.includes('deepseek')) - Number(a.includes('deepseek')));
  for (const providerId of order) {
    let model = null;
    try {
      const models = await llm.listModels(providerId);
      const list = (Array.isArray(models) ? models : []).filter((entry) => entry && typeof entry.id === 'string' && entry.id);
      model = list.find((entry) => /chat|flash|pro|v\d/i.test(entry.id)) || list[0] || null;
    } catch {
      model = null;
    }
    if (!model) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let out = '';
    try {
      const stream = llm.stream({
        provider: providerId,
        model: model.id,
        system:
          '你是一名专业的技术翻译。把用户给出的英文软件或插件描述翻译成简体中文，只输出译文本身，保留产品名与专有名词，不添加解释。',
        messages: [{ role: 'user', content: [{ type: 'text', text }] }],
        temperature: 0.2,
        maxTokens: 600,
        signal: controller.signal,
      });
      for await (const chunk of stream) {
        if (!chunk || typeof chunk !== 'object') continue;
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
          out += chunk.text;
          if (out.length > 4000) break;
        }
        if (chunk.type === 'finish' && chunk.reason && (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')) break;
      }
    } catch {
      /* try the next provider route */
    } finally {
      clearTimeout(timer);
    }
    const trimmed = out.trim().replace(/\s+/g, ' ');
    if (trimmed) return trimmed;
  }
  throw fail('TRANSLATE_FAILED', '翻译失败，请稍后重试。');
}

/** Translate plugin description text to Simplified Chinese, with a local cache. */
async function translateText(ctx, payload) {
  const raw = typeof payload?.text === 'string' ? payload.text.trim() : '';
  if (!raw) throw fail('BAD_TEXT', '缺少需要翻译的文本。');
  const text = raw.slice(0, 2000);
  const key = crypto.createHash('sha1').update(text).digest('hex');
  const cache = readTranslations();
  const cached = cache[key];
  if (cached && typeof cached.text === 'string' && cached.text && Date.now() - (cached.at ?? 0) < TRANSLATION_TTL_MS) {
    return { text: cached.text, cached: true };
  }
  const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined;
  if (!llm || typeof llm.stream !== 'function' || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持模型翻译。');
  }
  const translated = await translateWithLlm(llm, text);
  cache[key] = { text: translated, at: Date.now() };
  writeTranslations(cache);
  return { text: translated, cached: false };
}

/** Drop every cached plugin-description translation. */
function clearTranslationCache() {
  translationCache = {};
  try {
    fs.rmSync(translationsFile(), { force: true });
  } catch {
    /* removing the file is best effort: the in-memory cache is already empty */
  }
  return { cleared: true };
}

/* --------------------------------------------------------------- mutations */

function moveToTrash(sessionId, dir, meta) {
  const trashId = `${Date.now().toString(36)}-${sessionId.replace(/^session-/, '')}`;
  const target = path.join(trashRoot(), trashId);
  fs.mkdirSync(trashRoot(), { recursive: true });
  if (fs.existsSync(target)) throw fail('TRASH_CONFLICT', '回收站条目重名，请重试。');
  let moved = false;
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      fs.renameSync(dir, target);
      moved = true;
      break;
    } catch (error) {
      lastError = error;
      const transient = error?.code === 'EBUSY' || error?.code === 'EPERM' || error?.code === 'EACCES';
      if (!transient) break;
      const until = Date.now() + 200 * (attempt + 1);
      while (Date.now() < until) {
        /* brief synchronous backoff; the API is a short request */
      }
    }
  }
  if (!moved) {
    throw fail(
      'SESSION_BUSY',
      `无法移动会话日志（${lastError?.code ?? 'UNKNOWN'}），它可能仍被当前进程占用，请稍后重试。`,
    );
  }
  try {
    writeJson(path.join(target, META_NAME), { ...meta, sessionId, deletedAt: Date.now(), trashId });
  } catch (error) {
    try {
      fs.renameSync(target, dir);
    } catch {
      /* best effort rollback */
    }
    throw fail('TRASH_WRITE_FAILED', `无法写入回收站元数据：${error?.message ?? error}`);
  }
  return { trashId, target };
}

async function deleteSessions(ctx, payload) {
  const mode = payload?.mode === 'archive' ? 'archive' : 'trash';
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择会话。');
  if (sessionIds.length > 100) throw fail('BAD_REQUEST', '一次最多处理 100 个会话。');
  const running = await runningSet(ctx);
  const registry = readRegistryState();
  const dirMap = new Map(listSessionDirs().map((entry) => [entry.id, entry]));

  const done = [];
  const errors = [];
  for (const rawId of sessionIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    if (running.has(id)) {
      errors.push({ sessionId: id, code: 'SESSION_RUNNING', message: '会话正在运行，无法删除。' });
      continue;
    }
    if (mode === 'archive') {
      try {
        await ctx.workspaceRegistry.archiveSession(id, { stopActivity: true });
        done.push({ sessionId: id, mode: 'archive' });
      } catch (error) {
        errors.push({ sessionId: id, code: 'ARCHIVE_FAILED', message: error?.message ?? '归档失败' });
      }
      continue;
    }

    const found = dirMap.get(id);
    if (!found) {
      /* No log on disk: just detach the dangling reference. */
      const workspaceId = await detachSession(ctx, id);
      done.push({ sessionId: id, mode: 'trash', detachedOnly: true, workspaceId });
      continue;
    }
    let info;
    try {
      info = await sessionInfo(
        ctx,
        id,
        undefined,
        dirMap,
        running,
        registry,
      );
    } catch {
      info = { title: id, sizeBytes: dirSize(found.dir) };
    }
    const workspace = workspaceContaining(ctx, id);
    try {
      const moved = moveToTrash(id, found.dir, {
        title: info.title,
        workspaceId: workspace?.id ?? null,
        workspaceTitle: workspace?.title ?? '',
        workspacePath: workspace?.path ?? '',
        originalDir: found.dir,
        wasArchived: registry.archived.has(id),
      });
      await detachSession(ctx, id);
      done.push({ sessionId: id, mode: 'trash', trashId: moved.trashId });
    } catch (error) {
      errors.push({ sessionId: id, code: error.code ?? 'DELETE_FAILED', message: error.message });
    }
  }
  return { done, errors };
}

async function restoreSessions(ctx, payload) {
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择回收站条目。');
  const trash = readTrash();
  const bySession = new Map(trash.map((entry) => [entry.sessionId, entry]));
  const done = [];
  const errors = [];
  for (const rawId of sessionIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    const entry = bySession.get(id);
    if (!entry) {
      errors.push({ sessionId: id, code: 'NOT_IN_TRASH', message: '回收站中没有这个会话。' });
      continue;
    }
    const trashDir = path.join(trashRoot(), entry.trashId);
    const meta = readJson(path.join(trashDir, META_NAME), null) ?? readJson(path.join(trashDir, LEGACY_META_NAME), null);
    const originalDir = typeof meta?.originalDir === 'string' ? meta.originalDir : '';
    const root = sessionsRoot();
    if (!originalDir || !path.resolve(originalDir).startsWith(path.resolve(root) + path.sep)) {
      errors.push({ sessionId: id, code: 'BAD_ORIGINAL_DIR', message: '回收站元数据的原始路径无效。' });
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(originalDir), { recursive: true });
      if (fs.existsSync(originalDir)) {
        errors.push({ sessionId: id, code: 'TARGET_EXISTS', message: '原路径已存在同名会话目录。' });
        continue;
      }
      fs.renameSync(trashDir, originalDir);
    } catch (error) {
      errors.push({ sessionId: id, code: 'RESTORE_FAILED', message: error?.message ?? '恢复失败' });
      continue;
    }
    let attached = false;
    try {
      await attachSession(ctx, id, entry.workspaceId, entry.workspacePath, entry.workspaceTitle);
      attached = true;
      done.push({ sessionId: id });
    } catch (error) {
      /*
       * The directory was already moved back before attaching. If the host
       * cannot attach it (workspace gone, attach rejected, …), move it back
       * into the trash so the entry stays recoverable instead of leaving a
       * half-restored directory that the user cannot retry from the UI.
       */
      let rolledBack = false;
      try {
        if (!fs.existsSync(trashDir)) {
          fs.mkdirSync(path.dirname(trashDir), { recursive: true });
          fs.renameSync(originalDir, trashDir);
          rolledBack = true;
        }
      } catch {
        rolledBack = false;
      }
      const reason = error?.message ?? '恢复后无法挂回工作区';
      errors.push({
        sessionId: id,
        code: 'ATTACH_FAILED',
        message: rolledBack ? `${reason}（已放回回收站，可稍后重试）` : `${reason}（文件已回到原路径，但未能挂回工作区）`,
      });
    }
  }
  return { done, errors };
}

async function purgeSessions(ctx, payload) {
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择回收站条目。');
  const trash = readTrash();
  const bySession = new Map(trash.map((entry) => [entry.sessionId, entry]));
  const done = [];
  const errors = [];
  for (const rawId of sessionIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    const entry = bySession.get(id);
    if (!entry) {
      errors.push({ sessionId: id, code: 'NOT_IN_TRASH', message: '回收站中没有这个会话。' });
      continue;
    }
    const trashDir = path.join(trashRoot(), entry.trashId);
    if (!path.resolve(trashDir).startsWith(path.resolve(trashRoot()) + path.sep)) {
      errors.push({ sessionId: id, code: 'BAD_TRASH_PATH', message: '回收站路径无效。' });
      continue;
    }
    try {
      fs.rmSync(trashDir, { recursive: true, force: true });
    } catch (error) {
      errors.push({ sessionId: id, code: 'PURGE_FAILED', message: error?.message ?? '彻底删除失败' });
      continue;
    }
    try {
      await ctx.workspaceRegistry.unarchiveSession(id);
    } catch {
      /* stale archive flag is harmless */
    }
    try {
      await ctx.workspaceRegistry.unpinSession(id);
    } catch {
      /* ignore */
    }
    await forgetSessionProjection(ctx, id);
    await cleanSessionSpill(ctx, id);
    emitSessionRemoved(ctx, id);
    done.push({ sessionId: id });
  }
  return { done, errors };
}

/* ------------------------------------------------------ permanent delete */

function sessionService(ctx) {
  try {
    if (ctx && typeof ctx.get === 'function') {
      const service = ctx.get('sessions');
      if (service !== undefined) return service;
    }
  } catch {
    /* service lookup is best effort */
  }
  try {
    return ctx ? ctx.sessions : undefined;
  } catch {
    return undefined;
  }
}

function insideDirectory(root, target) {
  const base = path.resolve(root);
  const resolved = path.resolve(target);
  return resolved === base || resolved.startsWith(base + path.sep);
}

async function forgetSessionProjection(ctx, sessionId) {
  try {
    if (!ctx || typeof ctx.get !== 'function') return;
    const cache = ctx.get('sessionProjectionCache');
    if (cache && typeof cache.requireTable === 'function') {
      await cache.requireTable().delete(sessionId);
    }
  } catch {
    /* projection cache cleanup is best effort */
  }
}

async function cleanSessionSpill(ctx, sessionId) {
  try {
    if (!ctx || typeof ctx.get !== 'function') return;
    const store = ctx.get('spillStore');
    const root = store && typeof store.root === 'string' ? store.root : '';
    if (!root) return;
    const target = path.join(root, sessionId);
    if (!insideDirectory(root, target) || !fs.existsSync(target)) return;
    fs.rmSync(target, { recursive: true, force: true });
  } catch {
    /* spill cleanup is best effort */
  }
}

function removeSessionTranscriptDir(dir) {
  if (!insideDirectory(sessionsRoot(), dir)) {
    throw fail('BAD_SESSION_DIR', '会话目录不在 sessions 根目录下，拒绝删除。');
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

async function subagentDescendantIds(ctx, parentId) {
  const ids = [];
  try {
    const snapshots = await ctx.sessionPersistence.list();
    for (const snapshot of snapshots) {
      const header = snapshot && snapshot.header;
      if (!header || typeof header.id !== 'string' || header.id === parentId) continue;
      if (header.origin === 'subagent' && header.parentSession === parentId) ids.push(header.id);
    }
  } catch {
    /* descendant lookup is best effort */
  }
  return ids;
}

function emitSessionRemoved(ctx, sessionId) {
  try {
    if (ctx && typeof ctx.emit === 'function') ctx.emit('api-session/removed', sessionId);
  } catch {
    /* listeners are best effort */
  }
}

async function detachLiveSession(ctx, sessionId) {
  const sessions = sessionService(ctx);
  if (!sessions || typeof sessions.get !== 'function') return;
  let live;
  try {
    live = sessions.get(sessionId);
  } catch {
    live = undefined;
  }
  if (!live) return;
  try {
    if (typeof sessions.flush === 'function') await sessions.flush(live);
  } catch {
    /* flush is best effort */
  }
  try {
    if (typeof sessions.liveEntryFor === 'function' && typeof sessions.detachEntered === 'function') {
      await sessions.detachEntered(sessions.liveEntryFor(live));
    }
  } catch {
    /* detach is best effort */
  }
}

async function deleteSessionsPermanently(ctx, payload) {
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择会话。');
  if (sessionIds.length > 100) throw fail('BAD_REQUEST', '一次最多处理 100 个会话。');
  const running = await runningSet(ctx);
  const done = [];
  const errors = [];
  const pending = [...sessionIds];
  const seen = new Set();
  while (pending.length > 0) {
    const rawId = pending.shift();
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (running.has(id)) {
      errors.push({ sessionId: id, code: 'SESSION_RUNNING', message: '会话正在运行，无法删除。' });
      continue;
    }
    try {
      const found = listSessionDirs().find((entry) => entry.id === id);
      await detachLiveSession(ctx, id);
      await detachSession(ctx, id);
      await forgetSessionProjection(ctx, id);
      await cleanSessionSpill(ctx, id);
      try {
        await ctx.workspaceRegistry.unarchiveSession(id);
      } catch {
        /* stale archive flag is harmless */
      }
      try {
        await ctx.workspaceRegistry.unpinSession(id);
      } catch {
        /* stale pin flag is harmless */
      }
      if (found) removeSessionTranscriptDir(found.dir);
      emitSessionRemoved(ctx, id);
      done.push({ sessionId: id, mode: 'delete' });
      for (const childId of await subagentDescendantIds(ctx, id)) {
        if (!seen.has(childId) && !running.has(childId)) pending.push(childId);
      }
    } catch (error) {
      errors.push({ sessionId: id, code: error.code ?? 'DELETE_FAILED', message: error?.message ?? '删除失败' });
    }
  }
  return { done, errors };
}

/* --------------------------------------------------------------- export */

const EXPORT_FORMATS = ['jsonl', 'md', 'txt', 'html', 'zstd'];
const EXPORT_MIME = {
  jsonl: 'application/jsonl;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
  html: 'text/html;charset=utf-8',
  zstd: 'application/octet-stream',
};

function normalizeExportFormat(value) {
  return EXPORT_FORMATS.includes(value) ? value : 'md';
}

const ROW_PREVIEW_DELAYS = [300, 400, 600, 800];

function normalizeRowPreview(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const delay = ROW_PREVIEW_DELAYS.includes(raw.delay) ? raw.delay : 400;
  return { enabled: raw.enabled !== false, delay };
}

const AUTO_CLEAN_ACTIONS = ['archive', 'trash'];

function normalizeAutoCleanSettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const clampInt = (input, min, max, fallback) => {
    const number = Number(input);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  };
  return {
    enabled: raw.enabled === true,
    idleDays: clampInt(raw.idleDays, 0, 3650, 30),
    sizeMb: clampInt(raw.sizeMb, 0, 102400, 10),
    includeBlank: raw.includeBlank === true,
    action: AUTO_CLEAN_ACTIONS.includes(raw.action) ? raw.action : 'archive',
    excludedWorkspaces: Array.isArray(raw.excludedWorkspaces)
      ? [
          ...new Set(
            raw.excludedWorkspaces.filter(
              (id) => typeof id === 'string' && id.length > 0 && id.length < 200,
            ),
          ),
        ]
      : [],
  };
}

function contentTextOf(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const part of content) {
    if (part && part.type === 'text' && typeof part.text === 'string' && part.text.trim() !== '') {
      parts.push(part.text);
    }
  }
  return parts.join('\n\n').trim();
}

function contentReasoningOf(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const part of content) {
    if (part && part.type === 'reasoning' && typeof part.text === 'string' && part.text.trim() !== '') {
      parts.push(part.text);
    }
  }
  return parts.join('\n\n').trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatExportTime(value) {
  const ms = typeof value === 'number' && Number.isFinite(value) ? value : Date.now();
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function transcriptBlocks(events) {
  const blocks = [];
  let pending = null;
  const flush = () => {
    if (!pending) return;
    blocks.push(pending);
    pending = null;
  };
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    const data = event.data && typeof event.data === 'object' ? event.data : {};
    if (event.type === 'user/message') {
      flush();
      const text = contentTextOf(data.content);
      if (text) blocks.push({ kind: 'user', text, reasoning: '', tools: [] });
      continue;
    }
    if (event.type !== 'assistant/message') continue;
    const content = data.message && Array.isArray(data.message.content) ? data.message.content : [];
    const tools = [];
    for (const part of content) {
      if (!part || part.type !== 'tool-call') continue;
      const toolName = typeof part.name === 'string'
        ? part.name
        : typeof part.toolName === 'string' ? part.toolName : 'tool';
      tools.push(toolName);
    }
    const text = contentTextOf(content);
    const reasoning = contentReasoningOf(content);
    if (!text && !reasoning && tools.length === 0) continue;
    if (!pending) pending = { kind: 'assistant', text: '', reasoning: '', tools: [] };
    if (text) pending.text = pending.text ? `${pending.text}\n\n${text}` : text;
    if (reasoning) pending.reasoning = pending.reasoning ? `${pending.reasoning}\n\n${reasoning}` : reasoning;
    for (const toolName of tools) pending.tools.push(toolName);
  }
  flush();
  return blocks;
}

function exportMetaLines(meta, count) {
  return [
    `会话 ID：${meta.sessionId}`,
    `工作区：${meta.cwd || '—'}`,
    `最后活动：${formatExportTime(meta.updatedAt)}`,
    `消息数：${count}`,
  ];
}

function buildMarkdownExport(meta, blocks) {
  const lines = [
    `# ${meta.title}`,
    '',
    ...exportMetaLines(meta, blocks.length).map((line) => `> ${line}`),
    '',
    '---',
    '',
  ];
  blocks.forEach((block, index) => {
    const role = block.kind === 'user' ? '用户' : '助手';
    lines.push(`**${role}**`, '');
    if (block.text) lines.push(block.text, '');
    if (block.reasoning) {
      lines.push('<details>', '<summary>思考过程</summary>', '', block.reasoning, '', '</details>', '');
    }
    if (block.tools.length > 0) {
      lines.push('<details>', `<summary>工具调用（${block.tools.length} 次）</summary>`, '');
      for (const toolName of block.tools) lines.push(`- ${toolName}`);
      lines.push('', '</details>', '');
    }
    if (index < blocks.length - 1) lines.push('---', '');
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function buildTextExport(meta, blocks) {
  const lines = [meta.title, '', ...exportMetaLines(meta, blocks.length), '', '----------', ''];
  for (const block of blocks) {
    lines.push(`[${block.kind === 'user' ? '用户' : '助手'}]`, '');
    if (block.text) lines.push(block.text, '');
    if (block.reasoning) {
      lines.push('〔思考〕');
      for (const line of block.reasoning.split('\n')) lines.push(`  ${line}`);
      lines.push('');
    }
    if (block.tools.length > 0) lines.push(`（工具调用：${block.tools.join('、')}）`, '');
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function buildHtmlExport(meta, blocks) {
  const sections = blocks.map((block) => {
    const reasoning = block.reasoning
      ? `\n      <details class="reasoning"><summary>思考过程</summary><pre>${escapeHtml(block.reasoning)}</pre></details>`
      : '';
    const tools = block.tools.length > 0
      ? `\n      <details class="tools"><summary>工具调用（${block.tools.length} 次）</summary><ul>${block.tools.map((toolName) => `<li>${escapeHtml(toolName)}</li>`).join('')}</ul></details>`
      : '';
    return `    <section class="msg ${block.kind}">
      <div class="role">${block.kind === 'user' ? '用户' : '助手'}</div>
      <div class="text">${escapeHtml(block.text)}</div>${reasoning}${tools}
    </section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(meta.title)}</title>
<style>
:root{color-scheme:light dark;--bg:#f7f7f8;--card:#ffffff;--text:#1c1c1e;--muted:#6b6b70;--border:#e3e3e6;--user:#eef2ff;--assistant:#f3f7f3}
@media (prefers-color-scheme:dark){:root{--bg:#141416;--card:#1c1c1f;--text:#e6e6ea;--muted:#9a9aa2;--border:#33333a;--user:#23283a;--assistant:#1f2a22}}
*{box-sizing:border-box}
body{margin:0;padding:32px 18px 56px;background:var(--bg);color:var(--text);font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:860px;margin:0 auto}
h1{font-size:22px;line-height:1.35;margin:0 0 10px}
.meta{color:var(--muted);font-size:12px;line-height:1.7;margin:0 0 26px;white-space:pre-line}
.msg{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px 16px;margin:0 0 14px}
.msg.user{background:var(--user)}
.msg.assistant{background:var(--assistant)}
.role{font-size:12px;font-weight:600;color:var(--muted);margin-bottom:6px}
.text{white-space:pre-wrap;word-break:break-word}
.reasoning pre, .tools pre{margin:8px 0 0;white-space:pre-wrap;word-break:break-word;font:12px/1.6 ui-monospace,Consolas,monospace;background:rgba(127,127,127,.08);padding:10px;border-radius:8px}
details{margin-top:10px;font-size:13px;color:var(--muted)}
summary{cursor:pointer;font-weight:600}
details ul{margin:8px 0 0;padding-left:20px}
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(meta.title)}</h1>
  <p class="meta">${escapeHtml(exportMetaLines(meta, blocks.length).join('\n'))}</p>
${sections}
</main>
</body>
</html>
`;
}

async function exportSession(ctx, payload) {
  const id = assertSessionId(payload?.sessionId);
  const format = normalizeExportFormat(payload?.format);
  const dir = listSessionDirs().find((entry) => entry.id === id);
  const logFile = dir ? sessionLogFile(dir.dir) : null;

  if (format === 'zstd') {
    if (!logFile) throw fail('EXPORT_UNAVAILABLE', '找不到这个会话的原始日志文件。');
    const buffer = fs.readFileSync(logFile);
    return {
      sessionId: id,
      format,
      mime: EXPORT_MIME[format],
      encoding: 'base64',
      fileName: `${id}.jsonl.zstd`,
      content: buffer.toString('base64'),
      bytes: buffer.length,
    };
  }

  let text = '';
  if (logFile && hasZstd()) {
    try {
      text = decodeZstdLog(logFile).text;
    } catch {
      text = '';
    }
  }
  if (!text) {
    const events = await readEventsViaPersistence(ctx, id);
    text = events.map((event) => JSON.stringify(event)).join('\n');
  }
  if (!text) throw fail('EXPORT_EMPTY', '这个会话没有可导出的日志。');

  if (format === 'jsonl') {
    return {
      sessionId: id,
      format,
      mime: EXPORT_MIME[format],
      encoding: 'utf8',
      fileName: `${id}.jsonl`,
      content: text,
      bytes: Buffer.byteLength(text, 'utf8'),
    };
  }

  const events = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      /* skip a malformed line instead of failing the whole export */
    }
  }
  const header = events.find((event) => event && event.type === 'session') ?? {};
  let derivedTitle = '';
  for (const event of events) {
    if (event && event.type === 'session/title' && event.data && typeof event.data.title === 'string') {
      derivedTitle = event.data.title;
    }
  }
  const blocks = transcriptBlocks(events);
  const meta = {
    title: String(payload?.title ?? '').trim() || derivedTitle || `会话 ${id}`,
    sessionId: id,
    cwd: typeof header.cwd === 'string' ? header.cwd : '',
    updatedAt: typeof payload?.updatedAt === 'number' ? payload.updatedAt : Date.now(),
  };
  const body = format === 'md'
    ? buildMarkdownExport(meta, blocks)
    : format === 'txt'
      ? buildTextExport(meta, blocks)
      : buildHtmlExport(meta, blocks);
  return {
    sessionId: id,
    format,
    mime: EXPORT_MIME[format],
    encoding: 'utf8',
    fileName: `${id}.${format}`,
    content: body,
    bytes: Buffer.byteLength(body, 'utf8'),
  };
}

async function cleanBlankSessions(ctx) {
  const running = await runningSet(ctx);
  const registry = readRegistryState();
  const dirMap = new Map(listSessionDirs().map((entry) => [entry.id, entry]));
  const snapshotMap = new Map();
  try {
    for (const snapshot of await ctx.sessionPersistence.list()) {
      if (snapshot?.header?.id) snapshotMap.set(snapshot.header.id, snapshot);
    }
  } catch {
    /* ignore */
  }
  const blank = [];
  for (const workspace of ctx.workspaceRegistry.list()) {
    for (const id of workspace.sessionIds) {
      if (running.has(id)) continue;
      try {
        const info = await sessionInfo(ctx, id, snapshotMap.get(id), dirMap, running, registry);
        if (info.blank && !info.missingLog) blank.push(id);
      } catch {
        /* skip */
      }
    }
  }
  if (blank.length === 0) return { done: [], errors: [] };
  return deleteSessions(ctx, { sessionIds: blank, mode: 'trash' });
}

/* ------------------------------------------------------------------- http */

function writeJsonResponse(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function writeOk(res, value) {
  writeJsonResponse(res, 200, { ok: true, value });
}

function writeError(res, code, message) {
  writeJsonResponse(res, 200, { ok: false, error: { code, message } });
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw fail('BODY_TOO_LARGE', '请求体过大。');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw fail('BAD_JSON', '请求体不是合法 JSON。');
  }
}

/* --------------------------------------------------------- plugin inventory */

const inventoryCache = { at: 0, value: null };
const INVENTORY_TTL = 30_000;

function normalizeModuleName(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** `@deepseek-ai/cordis-plugin-timer` → `timer`；`@deepseek-ai/dsh-llm` → `llm`。 */
function shortModuleName(value) {
  let name = String(value ?? '').trim();
  if (!name) return '';
  if (name.startsWith('@')) {
    const slash = name.indexOf('/');
    if (slash !== -1) name = name.slice(slash + 1);
  }
  return name.replace(/^cordis-plugin-/, '').replace(/^dsh-/, '');
}

function pickLocalized(value, language) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value !== 'object') return null;
  const pick = (key) =>
    key && typeof value[key] === 'string' && value[key] !== '' ? value[key] : null;
  if (language) {
    const base = String(language).split('-')[0];
    const direct = pick(language) ?? pick(base) ?? pick(base.toLowerCase());
    if (direct) return direct;
  }
  return (
    pick('en') ??
    Object.values(value).find((entry) => typeof entry === 'string' && entry !== '') ??
    null
  );
}

const CJK_TEXT = /[\u3400-\u9fff]/;

function pickChinese(value) {
  if (!value) return null;
  if (typeof value === 'string') return CJK_TEXT.test(value) ? value : null;
  if (typeof value !== 'object') return null;
  for (const key of ['zh', 'zh-CN', 'zh-Hans', 'zh-Hant', 'zh-TW']) {
    const text = value[key];
    if (typeof text === 'string' && text !== '') return text;
  }
  const first = Object.values(value).find(
    (entry) => typeof entry === 'string' && entry !== '' && CJK_TEXT.test(entry),
  );
  return typeof first === 'string' ? first : null;
}

/**
 * DSH 内置模块与结构节点的中文名。模块名或官方中文名有变动时同步更新这里，
 * 未命中时Inventory 会回退到模块名本身。
 */
const BUILTIN_TITLES_ZH = {
  'cordis:include': '插件包含节点',
  'cordis:group': '插件分组',
  'timer': '计时服务',
  'hmr': 'Web 客户端热更新',
  'plugin-manager': '插件管理',
  'plugin-manager/tools': '插件管理·工具',
};

function builtinTitleZh(moduleName) {
  if (typeof moduleName !== 'string' || moduleName === '') return null;
  return (
    BUILTIN_TITLES_ZH[moduleName] ??
    BUILTIN_TITLES_ZH[moduleName.toLowerCase()] ??
    (moduleName.startsWith('cordis:')
      ? BUILTIN_TITLES_ZH['cordis:' + moduleName.slice('cordis:'.length)]
      : null) ??
    null
  );
}

function uniqueSuffixTitle(index, key) {
  if (!key || key.length < 3) return null;
  const matches = new Map();
  for (const row of index) {
    if (!row.zh || row.norm === key) continue;
    if (!row.norm.endsWith(key) && !key.endsWith(row.norm)) continue;
    if (!matches.has(row.zh)) matches.set(row.zh, row.en ?? null);
  }
  if (matches.size !== 1) return null;
  const [zh, en] = [...matches.entries()][0];
  return { zh, en };
}

/**
 * Read the host plugin inventory and join it with the profile's bundle rows so
 * the panel page can show versions, origins and load state next to each entry.
 * Read-only: nothing here changes enablement.
 */
async function readPluginInventory(ctx) {
  const now = Date.now();
  if (inventoryCache.value && now - inventoryCache.at < INVENTORY_TTL) return inventoryCache.value;
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.listPlugins !== 'function') {
    const unsupported = { supported: false, reason: 'manager-missing', items: [] };
    inventoryCache.at = now;
    inventoryCache.value = unsupported;
    return unsupported;
  }
  let plugins = [];
  let bundles = [];
  let failure = null;
  try {
    plugins = await manager.listPlugins();
  } catch (error) {
    plugins = [];
    failure = error instanceof Error ? error.message : String(error);
  }
  try {
    if (typeof manager.listBundles === 'function') bundles = await manager.listBundles();
  } catch (error) {
    bundles = [];
    if (!failure) failure = error instanceof Error ? error.message : String(error);
  }
  const byModule = new Map();
  const rowsByRowId = new Map();
  const suffixIndex = [];
  for (const bundle of Array.isArray(bundles) ? bundles : []) {
    const rows = Array.isArray(bundle?.rows) ? bundle.rows : [];
    const bundleZh = pickChinese(bundle?.meta?.title);
    const bundleNorm = normalizeModuleName(bundle?.name);
    if (bundleZh && bundleNorm) suffixIndex.push({ norm: bundleNorm, zh: bundleZh, en: pickLocalized(bundle?.meta?.title) });
    for (const row of rows) {
      const key = normalizeModuleName(row?.moduleName);
      if (!key) continue;
      const shortKey = normalizeModuleName(shortModuleName(row?.moduleName));
      const titleValue = row?.meta?.title ?? bundle?.meta?.title ?? null;
      const descriptionValue = row?.meta?.description ?? bundle?.meta?.description ?? null;
      const zhTitle = pickChinese(titleValue) ?? bundleZh;
      const info = {
        version: typeof bundle.version === 'string' ? bundle.version : null,
        official: bundle.official === true,
        availability: typeof bundle.availability === 'string' ? bundle.availability : null,
        removable: bundle.removable === true,
        source: typeof bundle.source === 'string' ? bundle.source : null,
        bundle: typeof bundle.name === 'string' ? bundle.name : null,
        title: titleValue,
        titleEn: pickLocalized(titleValue),
        titleZh: zhTitle,
        description: descriptionValue,
        icon: typeof row.meta?.icon === 'string' ? row.meta.icon : typeof bundle.meta?.icon === 'string' ? bundle.meta.icon : null,
      };
      byModule.set(key, info);
      if (shortKey && shortKey !== key && !byModule.has(shortKey)) byModule.set(shortKey, info);
      if (typeof row?.rowId === 'string' && row.rowId) rowsByRowId.set(row.rowId, { info, moduleName: row.moduleName });
      if (zhTitle) {
        suffixIndex.push({ norm: key, zh: zhTitle, en: pickLocalized(titleValue) });
        if (shortKey && shortKey !== key) {
          suffixIndex.push({ norm: shortKey, zh: zhTitle, en: pickLocalized(titleValue) });
        }
      }
    }
  }
  const items = (Array.isArray(plugins) ? plugins : []).map((entry) => {
    const key = normalizeModuleName(entry?.moduleName);
    const shortName = shortModuleName(entry?.moduleName) || String(entry?.moduleName ?? '');
    const shortKey = normalizeModuleName(shortName);
    const info = byModule.get(key) ?? (shortKey ? byModule.get(shortKey) : null) ?? null;
    const suffixTitle = uniqueSuffixTitle(suffixIndex, key) ?? uniqueSuffixTitle(suffixIndex, shortKey);
    const zhTitle =
      info?.titleZh ??
      builtinTitleZh(shortName) ??
      builtinTitleZh(entry?.moduleName) ??
      suffixTitle?.zh ??
      null;
    return {
      entryId: typeof entry?.entryId === 'string' ? entry.entryId : null,
      moduleName: typeof entry?.moduleName === 'string' ? entry.moduleName : null,
      shortName,
      key,
      enabled: entry?.enabled === true,
      fiberPhase: typeof entry?.fiberPhase === 'string' ? entry.fiberPhase : null,
      readOnlyReason: typeof entry?.readOnlyReason === 'string' ? entry.readOnlyReason : null,
      patchId: typeof entry?.patchId === 'string' ? entry.patchId : null,
      version: info?.version ?? null,
      official: info?.official ?? null,
      availability: info?.availability ?? null,
      removable: info?.removable ?? null,
      source: info?.source ?? null,
      bundle: info?.bundle ?? null,
      title: info?.title ?? suffixTitle?.en ?? zhTitle ?? null,
      titleZh: zhTitle,
      description: info?.description ?? null,
      icon: info?.icon ?? null,
    };
  });
  const presentIds = new Set(items.map((item) => normalizeModuleName(item.entryId)).filter(Boolean));
  const presentModules = new Set(items.map((item) => normalizeModuleName(item.moduleName)).filter(Boolean));
  const ghosts = [];
  for (const patch of readDisabledPatches()) {
    const idKey = normalizeModuleName(patch.id);
    if (!idKey || presentIds.has(idKey)) continue;
    const matched = rowsByRowId.get(patch.id);
    const moduleName = patch.name || matched?.moduleName || patch.id;
    const key = normalizeModuleName(moduleName);
    if (!key || presentModules.has(key)) continue;
    const shortName = shortModuleName(moduleName) || String(moduleName);
    const shortKey = normalizeModuleName(shortName);
    const info = matched?.info ?? byModule.get(key) ?? (shortKey ? byModule.get(shortKey) : null) ?? null;
    const suffixTitle = uniqueSuffixTitle(suffixIndex, key) ?? uniqueSuffixTitle(suffixIndex, shortKey);
    const zhTitle =
      info?.titleZh ??
      builtinTitleZh(shortName) ??
      builtinTitleZh(moduleName) ??
      suffixTitle?.zh ??
      null;
    ghosts.push({
      entryId: patch.id,
      moduleName,
      shortName,
      key,
      enabled: false,
      fiberPhase: null,
      readOnlyReason: null,
      patchId: patch.id,
      disabledByProfile: true,
      version: info?.version ?? null,
      official: info?.official ?? null,
      availability: info?.availability ?? null,
      removable: info?.removable ?? null,
      source: info?.source ?? null,
      bundle: info?.bundle ?? null,
      title: info?.title ?? suffixTitle?.en ?? zhTitle ?? null,
      titleZh: zhTitle,
      description: info?.description ?? null,
      icon: info?.icon ?? null,
    });
  }
  const allItems = items.concat(ghosts);
  const value = failure
    ? { supported: true, items: allItems, warning: failure }
    : { supported: true, items: allItems };
  inventoryCache.at = now;
  inventoryCache.value = value;
  return value;
}

/**
 * Compare two semver strings without pulling a dependency. Prerelease versions
 * sort before their release and are compared segment by segment.
 */
function compareVersionStrings(a, b) {
  const parsed = (value) => {
    const clean = String(value || '').trim().replace(/^v/i, '').split('+')[0];
    const dash = clean.indexOf('-');
    const core = (dash === -1 ? clean : clean.slice(0, dash)).split('.');
    const pre = dash === -1 ? [] : clean.slice(dash + 1).split('.');
    return { core: core.map((part) => Number.parseInt(part, 10) || 0), pre };
  };
  const left = parsed(a);
  const right = parsed(b);
  const count = Math.max(left.core.length, right.core.length);
  for (let i = 0; i < count; i += 1) {
    const x = left.core[i] || 0;
    const y = right.core[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0;
  if (left.pre.length === 0) return 1;
  if (right.pre.length === 0) return -1;
  const preCount = Math.max(left.pre.length, right.pre.length);
  for (let i = 0; i < preCount; i += 1) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      const dx = Number.parseInt(x, 10);
      const dy = Number.parseInt(y, 10);
      if (dx !== dy) return dx > dy ? 1 : -1;
    } else if (nx !== ny) {
      return nx ? -1 : 1;
    } else if (x !== y) {
      return x > y ? 1 : -1;
    }
  }
  return 0;
}

/** Fetch one package's latest dist-tag from the npm registry. */
function fetchLatestPackageVersion(name, timeoutMs) {
  return new Promise((resolve, reject) => {
    const encoded = encodeURIComponent(name).replace(/^%40/i, '@');
    const url = `https://registry.npmjs.org/${encoded}/latest`;
    const request = https.get(url, { headers: { accept: 'application/json', 'user-agent': `dsh-keeper/${PLUGIN_VERSION}` } }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 200_000) request.destroy(new Error('registry response too large'));
      });
      response.on('end', () => {
        if (response.statusCode !== 200) {
          reject(new Error(`registry HTTP ${response.statusCode}`));
          return;
        }
        try {
          const parsed = JSON.parse(body);
          resolve(typeof parsed?.version === 'string' ? parsed.version : null);
        } catch {
          reject(new Error('invalid registry response'));
        }
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('registry timeout')));
    request.on('error', reject);
  });
}

const updateCheckCache = { at: 0, value: null };
const UPDATE_CHECK_TTL = 10 * 60 * 1000;

/**
 * Ask npm for the latest published version of every npm-managed third-party
 * plugin in the profile. Read-only and manual: nothing installs or updates.
 */
async function checkPluginUpdates(ctx) {
  const now = Date.now();
  if (updateCheckCache.value && now - updateCheckCache.at < UPDATE_CHECK_TTL) return updateCheckCache.value;
  const inventory = await readPluginInventory(ctx);
  const candidates = (inventory.items || []).filter((item) => {
    if (!item || typeof item.moduleName !== 'string' || !item.moduleName) return false;
    if (typeof item.version !== 'string' || !item.version) return false;
    if (item.official === true) return false;
    if (/^@deepseek-ai\//i.test(item.moduleName)) return false;
    if (item.readOnlyReason === 'management-required' || item.readOnlyReason === 'preset-managed') return false;
    if (typeof item.source === 'string' && /^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(item.source)) return false;
    return true;
  });
  const results = new Array(candidates.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < candidates.length) {
      const index = cursor;
      cursor += 1;
      const item = candidates[index];
      try {
        const latest = await fetchLatestPackageVersion(item.moduleName, 7000);
        results[index] = {
          entryId: item.entryId,
          moduleName: item.moduleName,
          current: item.version,
          latest,
          updateAvailable: Boolean(latest) && compareVersionStrings(latest, item.version) > 0,
        };
      } catch (error) {
        results[index] = {
          entryId: item.entryId,
          moduleName: item.moduleName,
          current: item.version,
          latest: null,
          updateAvailable: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker));
  const value = {
    supported: inventory.supported !== false,
    checkedAt: Date.now(),
    items: results.filter(Boolean),
  };
  updateCheckCache.at = value.checkedAt;
  updateCheckCache.value = value;
  return value;
}

/** Highest semver among versions the host can install; listVersions may include incompatible prereleases. */
function latestCompatibleVersion(versions) {
  if (!Array.isArray(versions)) return '';
  const list = versions
    .filter((entry) => entry && typeof entry.version === 'string' && entry.version && entry.incompatible !== true)
    .map((entry) => entry.version);
  list.sort((a, b) => compareVersionStrings(b, a));
  return list[0] || '';
}

function newestIncompatibleVersion(versions, currentVersion) {
  if (!Array.isArray(versions)) return null;
  const blocked = versions
    .filter((entry) => entry && entry.incompatible === true && typeof entry.version === 'string')
    .filter((entry) => compareVersionStrings(entry.version, currentVersion) > 0)
    .sort((a, b) => compareVersionStrings(b.version, a.version))[0];
  if (!blocked) return null;
  return {
    version: blocked.version,
    reason: [blocked.reason, blocked.problem, blocked.message].find(
      (value) => typeof value === 'string' && value.trim(),
    )?.trim() || '',
  };
}

function pluginManagerService(ctx) {
  const pm = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!pm || typeof pm.listBundles !== 'function' || typeof pm.listVersions !== 'function' || typeof pm.updateBundle !== 'function') {
    throw new Error('当前 DSH 未提供插件管理服务');
  }
  return pm;
}

async function planPluginUpdate(ctx, payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  if (!name) throw new Error('缺少插件包名');
  const pm = pluginManagerService(ctx);
  const bundles = await pm.listBundles();
  const target = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle && bundle.name === name);
  if (!target) throw new Error('未找到该插件');
  if (target.official === true) throw new Error('官方插件不能在这里更新');
  if (target.update !== 'registry') throw new Error('该插件不是从 npm 安装，无法在这里更新');
  const list = await pm.listVersions(name);
  if (!list || list.status !== 'listed') {
    throw new Error(list?.problem || list?.reason || '无法获取可用版本');
  }
  const to = latestCompatibleVersion(list.versions);
  if (!to) {
    const blocked = newestIncompatibleVersion(list.versions, target.version);
    throw new Error(
      blocked
        ? `最新版本 v${blocked.version} 与当前 DSH 不兼容${blocked.reason ? `：${blocked.reason}` : ''}`
        : '没有兼容的更新版本',
    );
  }
  if (compareVersionStrings(to, target.version) <= 0) {
    const blocked = newestIncompatibleVersion(list.versions, target.version);
    if (blocked) {
      throw new Error(`最新版本 v${blocked.version} 与当前 DSH 不兼容${blocked.reason ? `：${blocked.reason}` : ''}`);
    }
    throw new Error(`当前已是最新的兼容版本 v${target.version}`);
  }
  return {
    name,
    from: typeof target.version === 'string' ? target.version : '',
    to,
    hmr: Boolean(ctx.get('hmr')),
    versions: (list.versions || [])
      .filter((entry) => entry && typeof entry.version === 'string' && entry.version && entry.incompatible !== true)
      .map((entry) => entry.version)
      .slice(0, 8),
  };
}

const pendingUpdateProgress = new Map();

function updateProgressOf(requestId) {
  if (typeof requestId !== 'string' || requestId.length === 0 || requestId.length > 80) return null;
  const entry = pendingUpdateProgress.get(requestId);
  if (!entry) return null;
  return { requestId, step: entry.step, startedAt: entry.startedAt, updatedAt: entry.updatedAt };
}

async function updatePlugin(ctx, payload) {
  const plan = await planPluginUpdate(ctx, payload);
  const pm = pluginManagerService(ctx);
  const requestId =
    typeof payload?.requestId === 'string' && payload.requestId.length > 0 && payload.requestId.length <= 80
      ? payload.requestId
      : '';
  if (requestId) {
    pendingUpdateProgress.set(requestId, { step: 'checking', startedAt: Date.now(), updatedAt: Date.now() });
  }
  let result = null;
  try {
    result = await pm.updateBundle(plan.name, plan.to, requestId ? { requestId } : undefined);
  } catch (error) {
    return {
      ok: false,
      ...plan,
      error: { message: error instanceof Error ? error.message : String(error), code: error?.code ?? null },
    };
  } finally {
    if (requestId) {
      const timer = setTimeout(() => pendingUpdateProgress.delete(requestId), 5000);
      if (typeof timer.unref === 'function') timer.unref();
    }
  }
  let installed = '';
  try {
    const bundles = await pm.listBundles();
    installed = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle && bundle.name === plan.name)?.version || '';
  } catch {
    /* best effort */
  }
  inventoryCache.at = 0;
  scopeCache.at = 0;
  updateCheckCache.at = 0;
  if (installed !== plan.to) {
    debugLine(ctx, 'plugin-update-failed', {
      name: plan.name,
      from: plan.from,
      to: plan.to,
      installed,
      result,
    });
    return {
      ok: false,
      ...plan,
      installed: installed || null,
      result,
      error: {
        message: updateFailureMessage(plan, installed, result),
        code: (result && typeof result === 'object' && result.code) || null,
      },
    };
  }
  return {
    ok: true,
    ...plan,
    installed: installed || null,
    result,
  };
}

function updateFailureMessage(plan, installed, result) {
  const parts = [];
  const seen = new Set();
  const add = (value) => {
    if (typeof value === 'string') {
      const text = value.trim();
      if (text && !seen.has(text) && parts.join('；').length < 240) {
        seen.add(text);
        parts.push(text);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.slice(0, 5).forEach(add);
      return;
    }
    if (value && typeof value === 'object') {
      if (Array.isArray(value.incompatible)) {
        const rows = value.incompatible
          .slice(0, 4)
          .map((entry) => {
            if (!entry || typeof entry !== 'object') return typeof entry === 'string' ? entry : '';
            const bits = [entry.name, entry.version ? `v${entry.version}` : '', entry.reason || entry.requires || entry.range || entry.current, entry.problem]
              .filter((part) => typeof part === 'string' && part.trim());
            return bits.length ? bits.join(' ') : JSON.stringify(entry).slice(0, 120);
          })
          .filter(Boolean);
        const text = rows.length ? `与当前 DSH 不兼容：${rows.join('；')}` : '';
        if (text && !seen.has(text)) {
          seen.add(text);
          parts.push(text);
        }
      }
      for (const key of ['reason', 'problem', 'message', 'detail', 'details', 'errors', 'reasons', 'error', 'check', 'engines', 'diagnostics', 'issues', 'cause', 'refusal', 'warnings', 'result']) {
        if (Object.prototype.hasOwnProperty.call(value, key)) add(value[key]);
      }
    }
  };
  add(result);
  if (parts.length === 0 && result && typeof result === 'object') {
    try {
      const raw = JSON.stringify(result);
      if (raw && raw !== '{}') parts.push(`服务返回 ${raw.slice(0, 240)}`);
    } catch {
      /* ignore */
    }
  }
  const current = installed ? `当前 v${installed}` : '未检测到新版本';
  const detail = parts.length ? '：' + parts.join('；') : '';
  return `未能安装到 v${plan.to}（${current}）${detail}`;
}

/**
 * Split every inventory row into its composition plane(s): rows mounted by the
 * host Loader are global, rows declared by an Agent preset are session-scoped,
 * and the same module can be both (the base composition mounts many tools that
 * presets also declare). Read-only: preset rows are managed by the preset, not
 * by this plugin.
 */
const scopeCache = { at: 0, value: null };
const SCOPE_TTL = 30_000;

async function readPluginScopes(ctx) {
  const now = Date.now();
  if (scopeCache.value && now - scopeCache.at < SCOPE_TTL) return scopeCache.value;
  const inventory = await readPluginInventory(ctx);
  const items = (Array.isArray(inventory.items) ? inventory.items : []).map((item) => ({
    ...item,
    scopes: ['global'],
    presets: [],
  }));
  const presetsService = typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined;
  const supported = Boolean(
    presetsService && typeof presetsService.compositionInventory === 'function',
  );
  let warning = typeof inventory.warning === 'string' ? inventory.warning : null;
  const presets = [];
  const presetRows = [];
  if (supported) {
    let compositions = [];
    let registry = [];
    try {
      compositions = await presetsService.compositionInventory();
    } catch (error) {
      warning = warning ?? (error instanceof Error ? error.message : String(error));
      compositions = [];
    }
    try {
      if (typeof presetsService.list === 'function') registry = await presetsService.list();
    } catch {
      registry = [];
    }
    const registryNames = new Map();
    for (const row of Array.isArray(registry) ? registry : []) {
      if (!row || typeof row.id !== 'string') continue;
      registryNames.set(row.id, typeof row.name === 'string' && row.name ? row.name : row.id);
    }
    for (const composition of Array.isArray(compositions) ? compositions : []) {
      const id = typeof composition?.id === 'string' ? composition.id : null;
      if (!id) continue;
      const name =
        typeof composition?.name === 'string' && composition.name
          ? composition.name
          : (registryNames.get(id) ?? id);
      const preset = {
        id,
        name,
        default: composition?.isDefault === true,
        broken: composition?.broken === true,
      };
      presets.push(preset);
      for (const row of Array.isArray(composition?.rows) ? composition.rows : []) {
        const moduleName = typeof row?.moduleName === 'string' ? row.moduleName : '';
        if (!moduleName) continue;
        presetRows.push({
          preset,
          entryId: typeof row?.entryId === 'string' ? row.entryId : null,
          moduleName,
          enabled: row?.enabled === true ? true : row?.enabled === 'conditional' ? 'conditional' : false,
          condition: typeof row?.condition === 'string' ? row.condition : null,
          fiberState: typeof row?.fiberState === 'string' ? row.fiberState : null,
        });
      }
    }
  }
  const byKey = new Map();
  for (const item of items) {
    if (item.key) byKey.set(item.key, item);
    const shortKey = normalizeModuleName(item.shortName);
    if (shortKey && !byKey.has(shortKey)) byKey.set(shortKey, item);
  }
  const presetInfo = (row) => ({
    id: row.preset.id,
    name: row.preset.name,
    default: row.preset.default === true,
    enabled: row.enabled,
    condition: row.condition,
  });
  const seenModules = new Set();
  for (const row of presetRows) {
    const key = normalizeModuleName(row.moduleName);
    if (!key) continue;
    const target = byKey.get(key) ?? byKey.get(normalizeModuleName(shortModuleName(row.moduleName)));
    if (!target) continue;
    if (!target.presets.some((preset) => preset.id === row.preset.id)) {
      target.presets.push(presetInfo(row));
    }
    if (target.scopes.indexOf('session') === -1) target.scopes.push('session');
    seenModules.add(key);
  }
  // Preset-only rows (e.g. `persona`): synthesize inventory entries so the
  // list can label and filter them, marked read-only and unremovable.
  const synthetic = new Map();
  for (const row of presetRows) {
    const key = normalizeModuleName(row.moduleName);
    if (!key || seenModules.has(key)) continue;
    if (byKey.has(key) || byKey.has(normalizeModuleName(shortModuleName(row.moduleName)))) continue;
    let item = synthetic.get(key);
    if (!item) {
      item = {
        entryId: row.entryId,
        moduleName: row.moduleName,
        shortName: shortModuleName(row.moduleName) || row.moduleName,
        key,
        enabled: true,
        fiberPhase: row.fiberState ?? null,
        readOnlyReason: 'preset-managed',
        patchId: null,
        version: null,
        official: null,
        availability: null,
        removable: false,
        source: null,
        bundle: null,
        title: row.moduleName,
        titleZh: null,
        description: null,
        icon: null,
        scopes: ['session'],
        presets: [],
      };
      synthetic.set(key, item);
    }
    if (!item.presets.some((preset) => preset.id === row.preset.id)) {
      item.presets.push(presetInfo(row));
    }
    if (typeof row.entryId === 'string' && row.entryId && !item.entryId) item.entryId = row.entryId;
    seenModules.add(key);
  }
  const value = {
    supported,
    presets,
    items: [...items, ...synthetic.values()],
    ...(warning ? { warning } : {}),
  };
  scopeCache.at = now;
  scopeCache.value = value;
  return value;
}

/* ------------------------------------------------------------ notifications */

const NOTIFY_LIMIT = 100;
const notificationQueue = [];
const recentNotificationKeys = new Map();
let notificationSeq = 0;
// Identifies this host process: the client keeps its cursor across page reloads
// but the in-memory sequence restarts with the process, so a changed epoch
// tells the client to discard a stale cursor instead of missing new items.
const notificationEpoch = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const NOTIFY_DEBUG_PATH = () => path.join(dataDir(), 'notify-debug.log');
const NOTIFY_DEBUG_CAP = 512 * 1024;

/**
 * Append one diagnostic line for the notification pipeline. The desktop app
 * hides the host console, so both host events and client-side steps are
 * written to a small capped file the user can hand back when a reminder does
 * not appear.
 */
function debugLine(ctx, tag, data) {
  try {
    const file = NOTIFY_DEBUG_PATH();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const stamp = new Date().toISOString();
    const payload = data === undefined ? '' : ` ${JSON.stringify(data)}`;
    fs.appendFileSync(file, `${stamp} [${tag}]${payload}\n`, 'utf8');
    const stat = fs.statSync(file);
    if (stat.size > NOTIFY_DEBUG_CAP) {
      fs.writeFileSync(file, `${stamp} [debug] log rotated\n`, 'utf8');
    }
  } catch (error) {
    try {
      ctx?.logger?.warn?.('[dsh-keeper] debug log failed', error);
    } catch {
      /* ignore */
    }
  }
}

const notificationMetaCache = new Map();

/** The last real user prompt, skipping the injected time-context snapshot. */
function lastUserExcerpt(events) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'user/message') continue;
    const source = event.data && event.data.source;
    if (source && source.kind === 'time-context') continue;
    const text = messageText(event.data);
    if (text) return truncate(text, 20);
  }
  return '';
}

/** The last assistant answer, used as the task summary in a notification. */
function lastAssistantExcerpt(events, max) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'assistant/message') continue;
    const text = messageText(event.data);
    if (text) return truncate(stripMarkdown(text), max);
  }
  return '';
}

function notificationMetaFromEvents(events) {
  let title = '';
  let model = '';
  let cwd = '';
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (event.type === 'session/title' && event.data && typeof event.data.title === 'string') {
      const candidate = event.data.title.trim();
      if (candidate) title = candidate;
    } else if (event.type === 'model/selection' && event.data && typeof event.data.model === 'string') {
      model = event.data.model.trim();
    } else if (event.type === 'session' && typeof event.cwd === 'string' && !cwd) {
      cwd = event.cwd;
    }
  }
  return {
    title: title || lastUserExcerpt(events),
    model,
    cwd,
    summary: lastAssistantExcerpt(events, 100),
  };
}

function workspaceLabelFor(ctx, cwd) {
  if (!cwd) return '';
  try {
    const registry = ctx.workspaceRegistry;
    if (registry && typeof registry.resolveByPath === 'function') {
      const workspace = registry.resolveByPath(cwd);
      if (workspace && typeof workspace.title === 'string' && workspace.title) return workspace.title;
    }
  } catch {
    /* fall back to the folder name */
  }
  try {
    return path.basename(cwd);
  } catch {
    return '';
  }
}

/**
 * Resolve the friendly bits of a notification: the session title with a
 * message-excerpt fallback (never the raw session id), the workspace label and
 * the selected model. Prefers live events, then the persisted log.
 */
function notificationMeta(ctx, session, sessionId) {
  const headerCwd =
    session && session.header && typeof session.header.cwd === 'string' ? session.header.cwd : '';
  let events = [];
  if (session && typeof session.snapshotEvents === 'function') {
    try {
      events = session.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  const cached = sessionId ? notificationMetaCache.get(sessionId) : undefined;
  if (!events.length && cached && Date.now() - cached.at < 15000) return cached.value;
  if (!events.length && sessionId) {
    try {
      const live = ctx.sessions && typeof ctx.sessions.get === 'function' ? ctx.sessions.get(sessionId) : undefined;
      if (live && typeof live.snapshotEvents === 'function') events = live.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  if (!events.length && sessionId) {
    // The live session may already be gone when the notification is read; fall
    // back to the persisted log so the toast never shows a raw session id.
    try {
      const found = listSessionDirs().find((entry) => entry.id === sessionId);
      const logFile = found ? sessionLogFile(found.dir) : null;
      if (logFile && hasZstd()) events = decodeZstdLog(logFile).events;
    } catch {
      events = [];
    }
  }
  const derived = events.length
    ? notificationMetaFromEvents(events)
    : { title: '', model: '', cwd: '', summary: '' };
  const value = {
    title: derived.title,
    model: derived.model,
    workspace: workspaceLabelFor(ctx, derived.cwd || headerCwd),
    summary: derived.summary || '',
  };
  if (sessionId) {
    notificationMetaCache.set(sessionId, { at: Date.now(), value });
    if (notificationMetaCache.size > 200) notificationMetaCache.clear();
  }
  return value;
}

function pushNotification(ctx, entry) {
  const now = Date.now();
  const dedupeKey = `${entry.kind}|${entry.sessionId ?? ''}|${entry.detail ?? ''}`;
  const previous = recentNotificationKeys.get(dedupeKey);
  if (previous !== undefined && now - previous < 3000) {
    debugLine(ctx, 'push-skip', { kind: entry.kind, sessionId: entry.sessionId ?? '', detail: entry.detail ?? '' });
    return null;
  }
  recentNotificationKeys.set(dedupeKey, now);
  if (recentNotificationKeys.size > 200) recentNotificationKeys.clear();

  notificationSeq += 1;
  const sessionId = entry.sessionId ?? '';
  const meta = sessionId
    ? notificationMeta(ctx, entry.session, sessionId)
    : { title: '', model: '', workspace: '', summary: '' };
  const rawSummary =
    entry.summary || (entry.kind === 'error' ? entry.detail : '') || meta.summary || '';
  const summary = truncate(stripMarkdown(String(rawSummary)), 100);
  const owner = sessionId ? workspaceContaining(ctx, sessionId) : null;
  const notification = {
    id: String(notificationSeq),
    kind: entry.kind,
    sessionId,
    title: meta.title,
    workspace: meta.workspace,
    workspaceId: owner?.id ?? '',
    model: meta.model,
    summary,
    detail: entry.detail ?? '',
    at: now,
    ...(entry.approval ? { approval: true } : {}),
    ...(Number.isFinite(entry.questionCount) ? { questionCount: entry.questionCount } : {}),
  };
  notificationQueue.push(notification);
  if (notificationQueue.length > NOTIFY_LIMIT) {
    notificationQueue.splice(0, notificationQueue.length - NOTIFY_LIMIT);
  }
  debugLine(ctx, 'push', {
    id: notification.id,
    kind: notification.kind,
    sessionId: notification.sessionId,
    title: notification.title,
    detail: notification.detail,
  });
  return notification;
}

function readNotifications(ctx, payload) {
  const after = Number(payload && payload.after);
  const items =
    Number.isFinite(after) && after > 0
      ? notificationQueue.filter((item) => Number(item.id) > after)
      : notificationQueue.slice();
  // Late metadata resolution: a notification may be queued before the title or
  // model is available, so fill the gaps the first time it is read.
  for (const item of items) {
    if (!item.sessionId) continue;
    if (!item.workspaceId) {
      const owner = workspaceContaining(ctx, item.sessionId);
      if (owner) item.workspaceId = owner.id;
    }
    if (item.title && item.workspace && item.model && item.summary) continue;
    const meta = notificationMeta(ctx, null, item.sessionId);
    if (!item.title && meta.title) item.title = meta.title;
    if (!item.workspace && meta.workspace) item.workspace = meta.workspace;
    if (!item.model && meta.model) item.model = meta.model;
    if (!item.summary && meta.summary) item.summary = meta.summary;
  }
  const state = readState();
  if (items.length > 0) {
    debugLine(ctx, 'read', { after, count: items.length, latest: String(notificationSeq) });
  }
  return {
    items,
    latest: String(notificationSeq),
    epoch: notificationEpoch,
    // The notifier runs outside the plugin panel, so it needs the live settings
    // with every poll instead of a bootstrap snapshot that may be stale.
    settings: normalizeNotificationSettings(state.settings && state.settings.notifications),
  };
}

const callSessionCache = new Map();

function liveSessions(ctx) {
  try {
    const sessions = ctx && ctx.sessions;
    if (!sessions) return [];
    if (typeof sessions.list === 'function') {
      const listed = sessions.list();
      if (Array.isArray(listed)) return listed;
    }
    if (typeof sessions.values === 'function') {
      const values = sessions.values();
      if (Array.isArray(values)) return values;
    }
  } catch {
    /* ignore */
  }
  return [];
}

// Legacy (non-timed) questions carry no agent, only the tool call id from the
// session stream. Find the owning session so the reminder still names it.
function sessionIdForCallId(ctx, callId) {
  if (!callId) return '';
  const cached = callSessionCache.get(callId);
  if (cached && Date.now() - cached.at < 60000) return cached.sessionId;
  let result = '';
  for (const session of liveSessions(ctx)) {
    try {
      const events = session && typeof session.snapshotEvents === 'function' ? session.snapshotEvents() || [] : [];
      const match = events.some(
        (event) => event && event.type === 'tool/call' && event.data && String(event.data.callId) === String(callId),
      );
      if (match) {
        result = String((session && session.id) || '');
        break;
      }
    } catch {
      /* keep scanning */
    }
  }
  if (result) {
    if (callSessionCache.size > 200) callSessionCache.clear();
    callSessionCache.set(callId, { sessionId: result, at: Date.now() });
  } else {
    debugLine(ctx, 'callid-miss', { callId, live: liveSessions(ctx).length });
  }
  return result;
}

// Short, human-readable summaries for the "waiting for you" reminders.
function questionSummary(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return '';
  const first = questions[0];
  const fields = ['question', 'text', 'prompt', 'header', 'title'];
  for (const field of fields) {
    const value = first && first[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}

function approvalSummary(request) {
  const fields = ['prompt', 'title', 'description', 'message', 'reason'];
  for (const field of fields) {
    const value = request && request[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}

function installNotificationWatchers(ctx) {
  const disposers = [];

  if (typeof ctx.on === 'function') {
    disposers.push(
      ctx.on('session/event', (session, event) => {
        try {
          const header = session && session.header;
          if (header && header.origin === 'subagent') return;
          if (event && event.type === 'tool/call') {
            // The user-question waterfall does not always reach an unscoped
            // listener (legacy asks carry no agent), so the tool call itself is
            // the reliable signal that the model is waiting for an answer.
            const toolName = event.data && event.data.name ? String(event.data.name) : '';
            if (/ask_user/i.test(toolName)) {
              debugLine(ctx, 'ask-toolcall', { toolName, sessionId: session && session.id });
              pushNotification(ctx, {
                kind: 'ask',
                sessionId: session && session.id,
                detail: 'question',
                questionCount: 0,
                session,
              });
            }
            return;
          }
          if (event && event.type === 'approval/asked') {
            // `approval/request` is a scoped waterfall that `dsh-api-remotes`
            // forwards to the Web client first. When the user answers, that
            // listener resolves the waterfall with a result and never calls
            // `next()`, so a later Host listener is never invoked. The durable
            // `approval/asked` audit event is the reliable "user is waiting" signal.
            const data = event.data || {};
            debugLine(ctx, 'approval-asked', {
              sessionId: session && session.id,
              approvalId: data.id ? String(data.id) : '',
              callId: data.callId ? String(data.callId) : '',
              toolName: data.toolName ? String(data.toolName) : '',
            });
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: session && session.id,
              detail: 'approval',
              approval: true,
              summary: approvalSummary({ prompt: data.reason, title: data.toolName }),
              session,
            });
            return;
          }
          if (!event || event.type !== 'turn/end') return;
          const reason = event.data && event.data.reason ? event.data.reason : { kind: 'completed' };
          if (reason.kind === 'forked') return;
          let kind = 'done';
          let detail = '';
          if (reason.kind === 'error') {
            kind = 'error';
            detail = reason.error && reason.error.message ? reason.error.message : '模型请求失败';
          } else if (reason.kind !== 'completed') {
            kind = 'stopped';
            detail = reason.kind;
          }
          pushNotification(ctx, { kind, sessionId: session.id, detail, session });
        } catch (error) {
          try {
            ctx.logger?.warn?.('[dsh-keeper] notification watcher failed', error);
          } catch {
            /* ignore logging failures */
          }
        }
      }),
    );

    disposers.push(
      ctx.on('user-questions/request', function (request, next) {
        try {
          // The scoped agent is passed as the listener receiver; the request
          // payload only carries `agent` on some paths, so accept both.
          const scoped = this && typeof this.id === 'string' ? this : null;
          const agent = (request && request.agent) || scoped;
          const callId = request && request.wait && request.wait.callId ? String(request.wait.callId) : '';
          debugLine(ctx, 'ask-event', {
            agentId: agent && agent.id ? String(agent.id) : '',
            thisId: this && typeof this.id === 'string' ? String(this.id) : '',
            callId,
            questionCount: Array.isArray(request && request.questions) ? request.questions.length : 0,
          });
          if (agent && agent.id) {
            const questions = Array.isArray(request.questions) ? request.questions : [];
            const first = questions[0];
            const intent = first && first.intent ? first.intent.kind : 'question';
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: agent.id,
              detail: intent,
              approval: intent === 'approval',
              questionCount: questions.length,
              summary: questionSummary(questions),
            });
          } else {
            // Legacy asks reach listeners without an agent; map the tool call
            // back to its session instead of dropping the reminder.
            const sessionId = callId ? sessionIdForCallId(ctx, callId) : '';
            if (sessionId) {
              const questions = Array.isArray(request.questions) ? request.questions : [];
              const first = questions[0];
              const intent = first && first.intent ? first.intent.kind : 'question';
              pushNotification(ctx, {
                kind: 'ask',
                sessionId,
                detail: intent,
                approval: intent === 'approval',
                questionCount: questions.length,
                summary: questionSummary(questions),
              });
            }
          }
        } catch {
          /* ignore notification failures; the question must still be asked */
        }
        return next();
      }),
    );

    disposers.push(
      ctx.on('approval/request', function (request, next) {
        try {
          const scoped = this && typeof this.id === 'string' ? this : null;
          const callId = request && request.callId ? String(request.callId) : '';
          debugLine(ctx, 'approval-event', {
            thisId: this && typeof this.id === 'string' ? String(this.id) : '',
            callId,
            sessionId: request && typeof request.sessionId === 'string' ? request.sessionId : '',
          });
          const sessionId =
            request && typeof request.sessionId === 'string'
              ? request.sessionId
              : request && request.agent && request.agent.id
                ? request.agent.id
                : scoped
                  ? scoped.id
                  : callId
                    ? sessionIdForCallId(ctx, callId)
                    : '';
          if (sessionId) {
            pushNotification(ctx, {
              kind: 'ask',
              sessionId,
              detail: 'approval',
              approval: true,
              summary: approvalSummary(request),
            });
          }
        } catch {
          /* ignore notification failures; approval must still be asked */
        }
        return next();
      }),
    );
  }

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        /* ignore disposal failures */
      }
    }
  };
}

/* ------------------------------------------------------ notification sounds */

function soundExtFor(buffer) {
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'RIFF') return 'wav';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  return 'mp3';
}

function findSoundFile(kind) {
  for (const ext of Object.keys(SOUND_MIME)) {
    const file = path.join(soundsDir(), `${kind}.${ext}`);
    try {
      if (fs.existsSync(file)) return { file, ext };
    } catch {
      /* keep looking */
    }
  }
  return null;
}

function saveNotificationSound(ctx, payload) {
  const kind = payload && payload.kind;
  if (!SOUND_KINDS.includes(kind)) throw fail('BAD_REQUEST', '不支持的提示音类型。');
  const rawName = typeof payload?.name === 'string' ? path.basename(payload.name).slice(0, 120) : '';
  let base64 = typeof payload?.data === 'string' ? payload.data : '';
  if (base64.startsWith('data:')) {
    const comma = base64.indexOf(',');
    if (comma !== -1) base64 = base64.slice(comma + 1);
  }
  let buffer;
  try {
    buffer = Buffer.from(base64, 'base64');
  } catch {
    throw fail('BAD_REQUEST', '音频内容不是有效的 base64。');
  }
  if (!buffer || buffer.length === 0) throw fail('BAD_REQUEST', '音频文件为空。');
  if (buffer.length > SOUND_MAX_BYTES) throw fail('TOO_LARGE', '音频文件不能超过 2 MB。');
  const ext = soundExtFor(buffer);
  const dir = soundsDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const other of Object.keys(SOUND_MIME)) {
      if (other === ext) continue;
      fs.rmSync(path.join(dir, `${kind}.${other}`), { force: true });
    }
    fs.writeFileSync(path.join(dir, `${kind}.${ext}`), buffer);
  } catch (error) {
    throw fail('IO_ERROR', `写入提示音失败：${error && error.message ? error.message : String(error)}`);
  }
  const state = readState();
  const sounds = { ...state.settings.notifications.sounds, [kind]: { name: rawName || `${kind}.${ext}` } };
  state.settings.notifications = normalizeNotificationSettings({ ...state.settings.notifications, sounds });
  const saved = writeState(state);
  return { kind, name: state.settings.notifications.sounds[kind].name, state: saved };
}

function readNotificationSound(payload) {
  const kind = payload && payload.kind;
  if (!SOUND_KINDS.includes(kind)) throw fail('BAD_REQUEST', '不支持的提示音类型。');
  const found = findSoundFile(kind);
  if (!found) return { kind, name: '', mime: '', data: '' };
  let buffer;
  try {
    buffer = fs.readFileSync(found.file);
  } catch {
    return { kind, name: '', mime: '', data: '' };
  }
  const state = readState();
  const stored = state.settings.notifications.sounds[kind];
  return {
    kind,
    name: stored && stored.name ? stored.name : path.basename(found.file),
    mime: SOUND_MIME[found.ext] || 'audio/mpeg',
    data: buffer.toString('base64'),
  };
}

function clearNotificationSound(payload) {
  const kind = payload && payload.kind;
  if (!SOUND_KINDS.includes(kind)) throw fail('BAD_REQUEST', '不支持的提示音类型。');
  for (const ext of Object.keys(SOUND_MIME)) {
    try {
      fs.rmSync(path.join(soundsDir(), `${kind}.${ext}`), { force: true });
    } catch {
      /* ignore cleanup failures */
    }
  }
  const state = readState();
  const sounds = { ...state.settings.notifications.sounds, [kind]: { name: '' } };
  state.settings.notifications = normalizeNotificationSettings({ ...state.settings.notifications, sounds });
  const saved = writeState(state);
  return { kind, name: '', state: saved };
}

const SEARCH_MAX_RESULTS = 100;
const SEARCH_PER_SESSION = 3;
const SEARCH_BUDGET_MS = 10000;
const SEARCH_CONCURRENCY = 4;

/**
 * Search conversation bodies on demand. No index is kept: each requested
 * session is decoded through the persistence seam, message text is matched
 * case-insensitively, and at most a few snippets per session are returned.
 * The client owns the session catalog and joins titles/workspaces afterwards.
 */
async function searchSessions(ctx, payload) {
  const query = String(payload?.query ?? '').trim();
  const roles = payload?.roles === 'user' ? 'user' : 'all';
  const rawIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  const ids = [];
  const seen = new Set();
  for (const rawId of rawIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 500) break;
  }
  if (!query || ids.length === 0) return { matches: [], scanned: 0, truncated: false };
  const needle = query.toLowerCase();
  const startedAt = Date.now();
  const queue = ids.slice();
  const matches = [];
  let scanned = 0;
  let truncated = false;
  const worker = async () => {
    while (queue.length > 0) {
      if (matches.length >= SEARCH_MAX_RESULTS || Date.now() - startedAt > SEARCH_BUDGET_MS) {
        truncated = true;
        return;
      }
      const id = queue.shift();
      scanned += 1;
      let events;
      try {
        events = await readEventsViaPersistence(ctx, id);
      } catch {
        continue;
      }
      let found = 0;
      for (const event of events) {
        if (found >= SEARCH_PER_SESSION) break;
        const type = event && event.type;
        if (type !== 'user/message' && type !== 'assistant/message') continue;
        if (roles === 'user' && type !== 'user/message') continue;
        const text = messageText(event.data);
        if (!text) continue;
        const at = text.toLowerCase().indexOf(needle);
        if (at < 0) continue;
        const start = Math.max(0, at - 32);
        const end = Math.min(text.length, at + needle.length + 56);
        const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
        matches.push({
          sessionId: id,
          role: type === 'user/message' ? 'user' : 'assistant',
          snippet,
          at: Number(event.time) || 0,
        });
        found += 1;
        if (matches.length >= SEARCH_MAX_RESULTS) {
          truncated = true;
          break;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SEARCH_CONCURRENCY, ids.length) }, worker));
  return { matches, scanned, truncated };
}

/* -------------------------------------------------------------- backups */

const BACKUP_FORMAT = 1;

function backupDir() {
  return path.join(dataDir(), 'backups');
}

function backupStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function backupFileName(date = new Date()) {
  return `dsh-keeper-backup-${backupStamp(date)}.tar.gz`;
}

function backupPathOf(name) {
  if (typeof name !== 'string' || !/^dsh-keeper-backup-[A-Za-z0-9_-]+\.tar\.gz$/.test(name)) {
    throw fail('BAD_BACKUP_NAME', 'Invalid backup file name');
  }
  return path.join(backupDir(), name);
}

function listBackupFiles() {
  let names = [];
  try {
    names = fs.readdirSync(backupDir());
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.tar.gz')) continue;
    try {
      const stat = fs.statSync(path.join(backupDir(), name));
      if (stat.isFile()) files.push({ name, size: stat.size, mtime: Math.round(stat.mtimeMs) });
    } catch {
      /* skip unreadable entries */
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files;
}

function backupDelete(payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const file = backupPathOf(name);
  const root = path.resolve(backupDir());
  const resolved = path.resolve(file);
  if (resolved !== path.join(root, name)) throw fail('BAD_BACKUP_NAME', 'Invalid backup file name');
  try {
    fs.unlinkSync(resolved);
  } catch (error) {
    if (error && error.code === 'ENOENT') throw fail('BACKUP_NOT_FOUND', 'Backup file not found');
    throw error;
  }
  return { ok: true, name };
}

async function backupImport(ctx, payload) {
  const rawName = typeof payload?.name === 'string' ? path.basename(payload.name.trim()) : '';
  const data = typeof payload?.data === 'string' ? payload.data : '';
  if (!data) throw fail('BAD_BACKUP_DATA', 'Empty backup data');
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length < 2 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) throw fail('BAD_BACKUP_DATA', 'Not a gzip backup');
  if (buffer.length > 64 * 1024 * 1024) throw fail('BACKUP_TOO_LARGE', 'Backup file is too large');
  let name = rawName;
  if (!/^dsh-keeper-backup-[A-Za-z0-9_.-]+\.tar\.gz$/.test(name)) name = `dsh-keeper-backup-import-${backupStamp()}.tar.gz`;
  fs.mkdirSync(backupDir(), { recursive: true });
  let file = path.join(backupDir(), name);
  let suffix = 1;
  while (fs.existsSync(file)) {
    name = name.replace(/\.tar\.gz$/, `-${suffix}.tar.gz`);
    file = path.join(backupDir(), name);
    suffix += 1;
  }
  fs.writeFileSync(file, buffer);
  return { ok: true, name, size: buffer.length };
}

function tarOctal(value, width) {
  return `${Math.max(0, Math.floor(value)).toString(8).padStart(width - 1, '0')}\0`;
}

function tarHeader(name, size, mtime, type = '0') {
  const header = Buffer.alloc(512);
  let prefix = '';
  if (Buffer.byteLength(name, 'utf8') > 100) {
    const cut = name.lastIndexOf('/', 100);
    if (cut <= 0) throw fail('BACKUP_PATH_TOO_LONG', `Backup path is too long: ${name}`);
    prefix = name.slice(0, cut);
    name = name.slice(cut + 1);
    if (Buffer.byteLength(prefix, 'utf8') > 155 || Buffer.byteLength(name, 'utf8') > 100) {
      throw fail('BACKUP_PATH_TOO_LONG', `Backup path is too long: ${name}`);
    }
  }
  header.write(name, 0, 100, 'utf8');
  header.write(tarOctal(0o644, 8), 100, 8, 'ascii');
  header.write(tarOctal(0, 8), 108, 8, 'ascii');
  header.write(tarOctal(0, 8), 116, 8, 'ascii');
  header.write(tarOctal(size, 12), 124, 12, 'ascii');
  header.write(tarOctal(mtime, 12), 136, 12, 'ascii');
  header.fill(0x20, 148, 156);
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  if (prefix) header.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return header;
}

function tarPack(entries) {
  const chunks = [];
  for (const entry of entries) {
    const data = entry.data;
    chunks.push(tarHeader(entry.name, data.length, Math.floor((entry.mtime ?? Date.now()) / 1000)));
    chunks.push(data);
    const padding = (512 - (data.length % 512)) % 512;
    if (padding > 0) chunks.push(Buffer.alloc(padding));
  }
  chunks.push(Buffer.alloc(1024));
  return Buffer.concat(chunks);
}

function tarUnpack(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0+$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0+$/, '');
    const name = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = sizeText ? parseInt(sizeText, 8) : 0;
    const type = String.fromCharCode(header[156] || 0x30);
    offset += 512;
    if (!Number.isFinite(size) || size < 0) break;
    if (type === '0' || type === '\0' || type === ' ') {
      entries.push({ name, data: buffer.subarray(offset, offset + size) });
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return entries;
}

function backupFileOf(payload) {
  const raw = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
  if (raw) {
    const file = path.resolve(raw);
    if (!/\.tar\.gz$/i.test(file)) throw fail('BAD_BACKUP_PATH', 'Invalid backup file path');
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      throw fail('BAD_BACKUP_PATH', 'Backup file not found');
    }
    if (!stat.isFile()) throw fail('BAD_BACKUP_PATH', 'Backup path is not a file');
    if (stat.size > 200 * 1024 * 1024) throw fail('BAD_BACKUP_PATH', 'Backup file is too large');
    return file;
  }
  return backupPathOf(payload?.name);
}

function readBackupArchive(payload) {
  const file = backupFileOf(payload);
  const compressed = fs.readFileSync(file);
  const buffer = zlib.gunzipSync(compressed);
  const entries = tarUnpack(buffer);
  const map = new Map(entries.map((entry) => [entry.name, entry.data]));
  const manifest = JSON.parse(map.get('manifest.json')?.toString('utf8') ?? 'null');
  if (!manifest || manifest.format !== BACKUP_FORMAT) throw fail('BAD_BACKUP', 'Backup manifest is missing or unsupported');
  return { file, entries, map, manifest };
}

function walkTrashFiles(root, relative = '') {
  const out = [];
  const dir = relative ? path.join(root, relative) : root;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const rel = relative ? `${relative}/${name}` : name;
    const full = path.join(root, rel);
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) out.push(...walkTrashFiles(root, rel));
    else if (stat.isFile()) out.push({ rel, size: stat.size, mtime: Math.round(stat.mtimeMs) });
  }
  return out;
}

function isBackupPlugin(item) {
  if (!item || typeof item.moduleName !== 'string' || !item.moduleName) return false;
  if (item.official === true || item.removable === false) return false;
  if (item.source === 'local') return false;
  if (item.moduleName.startsWith('@deepseek-ai/')) return false;
  return true;
}

function inventoryItemsOf(value) {
  if (Array.isArray(value)) return value;
  return Array.isArray(value?.items) ? value.items : [];
}

async function backupPreview(ctx) {
  const trash = readTrash();
  const inventory = await readPluginInventory(ctx);
  const plugins = inventoryItemsOf(inventory).filter(isBackupPlugin).map((item) => ({
    name: item.moduleName,
    version: typeof item.version === 'string' ? item.version : '',
    enabled: item.enabled === true,
  }));
  fs.mkdirSync(backupDir(), { recursive: true });
  const backups = listBackupFiles();
  return {
    backupDir: backupDir(),
    trash: { count: trash.length, size: trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0) },
    plugins,
    lastBackup: backups[0] ?? null,
  };
}

async function backupCreate(ctx, payload) {
  const includeTrash = payload?.trash !== false;
  const includeNotifications = payload?.notifications === true;
  const includePlugins = payload?.plugins === true;
  const notifications = Array.isArray(payload?.notificationLog)
    ? payload.notificationLog.filter((item) => item && typeof item === 'object').slice(0, 500)
    : [];
  const state = readState();
  const inventory = await readPluginInventory(ctx);
  const plugins = includePlugins ? inventoryItemsOf(inventory).filter(isBackupPlugin).map((item) => ({
    name: item.moduleName,
    version: typeof item.version === 'string' ? item.version : '',
    enabled: item.enabled === true,
    titleZh: typeof item.titleZh === 'string' ? item.titleZh : '',
    titleEn: pickLocalized(item.title) || '',
  })) : [];
  const trash = includeTrash ? readTrash() : [];
  const entries = [];
  const trashFiles = [];
  let trashBytes = 0;
  if (includeTrash) {
    for (const entry of trash) {
      const dir = trashDirOf(entry.trashId);
      for (const file of walkTrashFiles(dir)) {
        trashFiles.push(file);
        trashBytes += file.size;
        entries.push({
          name: `trash/${entry.trashId}/${file.rel}`,
          data: fs.readFileSync(path.join(dir, file.rel)),
          mtime: file.mtime,
        });
      }
    }
  }
  const now = Date.now();
  const manifest = {
    format: BACKUP_FORMAT,
    createdAt: now,
    pluginVersion: PLUGIN_VERSION,
    dshVersion: detectHostVersion(),
    contents: {
      settings: true,
      trash: { count: trash.length, size: trashBytes },
      notifications: { count: includeNotifications ? notifications.length : 0 },
      plugins: { count: plugins.length },
    },
  };
  entries.unshift({ name: 'manifest.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'), mtime: now });
  entries.splice(1, 0, { name: 'state.json', data: Buffer.from(`${JSON.stringify(state, null, 2)}\n`, 'utf8'), mtime: now });
  if (includeNotifications) entries.push({ name: 'notifications.json', data: Buffer.from(JSON.stringify(notifications), 'utf8'), mtime: now });
  if (includePlugins) entries.push({ name: 'plugins.json', data: Buffer.from(JSON.stringify(plugins), 'utf8'), mtime: now });
  fs.mkdirSync(backupDir(), { recursive: true });
  const requestedName = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const name = /^dsh-keeper-backup-[A-Za-z0-9_.-]+\.tar\.gz$/.test(requestedName) ? requestedName : backupFileName(new Date(now));
  const dir = typeof payload?.dir === 'string' && payload.dir.trim() ? path.resolve(payload.dir.trim()) : backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const gz = zlib.gzipSync(tarPack(entries), { level: 9 });
  fs.writeFileSync(file, gz);
  return { ok: true, name, path: file, size: gz.length, manifest, plugins, trash: manifest.contents.trash };
}

async function backupInspect(ctx, payload) {
  const archive = readBackupArchive(payload);
  const { entries, map, manifest } = archive;
  const plugins = JSON.parse(map.get('plugins.json')?.toString('utf8') ?? '[]');
  const notifications = JSON.parse(map.get('notifications.json')?.toString('utf8') ?? '[]');
  const inventory = await readPluginInventory(ctx);
  const installed = new Map(inventoryItemsOf(inventory).map((item) => [item.moduleName, item]));
  const pluginStatus = (Array.isArray(plugins) ? plugins : []).map((item) => {
    const current = installed.get(item.name);
    return {
      ...item,
      installed: Boolean(current),
      currentVersion: typeof current?.version === 'string' ? current.version : '',
      currentEnabled: current?.enabled === true,
    };
  });
  return {
    name: path.basename(archive.file),
    source: archive.file,
    size: fs.statSync(archive.file).size,
    manifest,
    plugins: pluginStatus,
    notificationCount: Array.isArray(notifications) ? notifications.length : 0,
    entryCount: entries.length,
  };
}

async function backupRestore(ctx, payload) {
  const { map, manifest } = readBackupArchive(payload);
  const state = JSON.parse(map.get('state.json')?.toString('utf8') ?? 'null');
  const notifications = JSON.parse(map.get('notifications.json')?.toString('utf8') ?? '[]');
  const plugins = JSON.parse(map.get('plugins.json')?.toString('utf8') ?? '[]');
  const conflict = payload?.conflict === 'overwrite' || payload?.conflict === 'rename' ? payload.conflict : 'skip';
  const result = {
    ok: true,
    manifest,
    settings: false,
    trash: { added: 0, skipped: 0, overwritten: 0, renamed: 0 },
    notifications: [],
    plugins: [],
    errors: [],
  };
  const step = typeof payload?.step === 'string' ? payload.step : '';
  const want = (name) => !step || step === name;
  if (want('settings') && payload?.settings !== false) {
    if (!state || typeof state !== 'object') throw fail('BAD_BACKUP', 'Backup state is missing');
    writeState(state);
    result.settings = true;
  }
  if (want('trash') && payload?.trash !== false) {
    const groups = new Map();
    for (const entry of map.keys()) {
      if (!entry.startsWith('trash/')) continue;
      const rest = entry.slice('trash/'.length);
      const slash = rest.indexOf('/');
      if (slash <= 0) continue;
      const id = rest.slice(0, slash);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push({ rel: rest.slice(slash + 1), entry });
    }
    for (const [id, files] of groups) {
      let trashId;
      try {
        trashId = sanitizeTrashId(id);
      } catch {
        result.errors.push({ id, message: 'invalid trash id' });
        continue;
      }
      let target = path.join(trashRoot(), trashId);
      const exists = fs.existsSync(target);
      if (exists && conflict === 'skip') {
        result.trash.skipped += 1;
        continue;
      }
      if (exists && conflict === 'rename') {
        let suffix = 1;
        let candidate = `${trashId}-restored`;
        while (fs.existsSync(path.join(trashRoot(), candidate))) {
          suffix += 1;
          candidate = `${trashId}-restored-${suffix}`;
        }
        trashId = candidate;
        target = path.join(trashRoot(), trashId);
        result.trash.renamed += 1;
      } else if (exists && conflict === 'overwrite') {
        fs.rmSync(target, { recursive: true, force: true });
        result.trash.overwritten += 1;
      } else {
        result.trash.added += 1;
      }
      fs.mkdirSync(target, { recursive: true });
      for (const file of files) {
        const dest = path.resolve(target, file.rel);
        if (!dest.startsWith(path.resolve(target) + path.sep)) {
          result.errors.push({ id: trashId, message: `invalid path ${file.rel}` });
          continue;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, map.get(file.entry));
      }
    }
  }
  if (want('notifications') && payload?.notifications !== false) {
    result.notifications = Array.isArray(notifications) ? notifications : [];
  }
  if (want('plugins') && payload?.plugins !== false) {
    const list = Array.isArray(plugins) ? plugins : [];
    const inventory = await readPluginInventory(ctx);
    const installed = new Map(inventoryItemsOf(inventory).map((item) => [item.moduleName, item]));
    result.plugins = list.map((item) => {
      const current = installed.get(item.name);
      return {
        ...item,
        installed: Boolean(current),
        currentVersion: typeof current?.version === 'string' ? current.version : '',
        currentEnabled: current?.enabled === true,
      };
    });
  }
  return result;
}

async function installPluginForRestore(ctx, payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const version = typeof payload?.version === 'string' ? payload.version.trim() : '';
  if (!name || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) throw fail('BAD_PLUGIN_NAME', 'Invalid plugin package name');
  const manager = ctx.get('pluginManager');
  if (!manager || typeof manager.installBundle !== 'function') throw fail('PLUGIN_MANAGER_UNAVAILABLE', '正在运行的 DSH 没有提供插件安装服务');
  const spec = version ? `${name}@${version}` : name;
  const result = await manager.installBundle(spec, { enabled: payload?.enabled !== false });
  const failed = result?.application === 'failed' || result?.application === 'cancelled';
  return { ok: !failed, spec, result };
}

function createApi(ctx) {
  return {
    bootstrap: () => bootstrapCached(ctx),
    settingsBootstrap: () => buildSettingsBootstrap(ctx),
    sessionDetails: (payload) => sessionDetails(ctx, payload),
    searchSessions: (payload) => searchSessions(ctx, payload),
    backupPreview: () => backupPreview(ctx),
    backupCreate: (payload) => backupCreate(ctx, payload),
    backupList: () => listBackupFiles(),
    backupDelete: (payload) => backupDelete(payload),
    backupImport: (payload) => backupImport(ctx, payload),
    backupInspect: (payload) => backupInspect(ctx, payload),
    backupRestore: (payload) => backupRestore(ctx, payload),
    installPlugin: (payload) => installPluginForRestore(ctx, payload),
    deleteSessions: (payload) => deleteSessions(ctx, payload),
    deleteSessionsPermanently: (payload) => deleteSessionsPermanently(ctx, payload),
    restoreSessions: (payload) => restoreSessions(ctx, payload),
    purgeSessions: (payload) => purgeSessions(ctx, payload),
    archiveSessions: (payload) => deleteSessions(ctx, { ...payload, mode: 'archive' }),
    unarchiveSessions: async (payload) => {
      const ids = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
      const done = [];
      const errors = [];
      for (const rawId of ids) {
        let id;
        try {
          id = assertSessionId(rawId);
        } catch (error) {
          errors.push({ sessionId: String(rawId), code: error.code, message: error.message });
          continue;
        }
        try {
          await ctx.workspaceRegistry.unarchiveSession(id);
          done.push({ sessionId: id });
        } catch (error) {
          errors.push({ sessionId: id, code: 'UNARCHIVE_FAILED', message: error?.message ?? '取消归档失败' });
        }
      }
      return { done, errors };
    },
    cleanBlankSessions: () => cleanBlankSessions(ctx),
    openWorkspacePath: (payload) => openWorkspacePath(ctx, payload),
    pluginInventory: async (payload) => {
      if (payload && payload.refresh === true) inventoryCache.at = 0;
      return readPluginInventory(ctx);
    },
    pluginScopes: async (payload) => {
      if (payload && payload.refresh === true) {
        inventoryCache.at = 0;
        scopeCache.at = 0;
      }
      return readPluginScopes(ctx);
    },
    checkPluginUpdates: (payload) => {
      if (payload && payload.refresh === true) updateCheckCache.at = 0;
      return checkPluginUpdates(ctx);
    },
    planPluginUpdate: (payload) => planPluginUpdate(ctx, payload),
    updatePlugin: (payload) => updatePlugin(ctx, payload),
    updateProgress: async (payload) => updateProgressOf(payload?.requestId),
    profileOverrides: () => ({ overrides: readProfileOverrides() }),
    notifications: async (payload) => readNotifications(ctx, payload),
    debugLog: async (payload) => {
      if (payload && typeof payload.message === 'string') {
        debugLine(ctx, `client:${payload.message}`, payload.data);
      }
      return true;
    },
    saveNotificationSound: (payload) => saveNotificationSound(ctx, payload),
    readNotificationSound: (payload) => readNotificationSound(payload),
    clearNotificationSound: (payload) => clearNotificationSound(payload),
    setPluginEnabled: (payload) => setPluginEnabled(ctx, payload),
    uninstallPlugin: (payload) => uninstallPlugin(ctx, payload),
    enablePluginOverride: (payload) => enablePluginOverride(ctx, payload),
    translateText: (payload) => translateText(ctx, payload),
    clearTranslationCache: () => clearTranslationCache(),
    exportSession: (payload) => exportSession(ctx, payload),
    setHiddenPanels: async (payload) => {
      const ids = Array.isArray(payload?.hiddenPanels)
        ? payload.hiddenPanels.filter((id) => typeof id === 'string' && id.length > 0 && id.length < 200)
        : [];
      const state = readState();
      state.hiddenPanels = [...new Set(ids)];
      const saved = writeState(state);
      return { state: saved };
    },
    saveSettings: async (payload) => {
      const patch = payload?.settings;
      if (!patch || typeof patch !== 'object') throw fail('BAD_REQUEST', '缺少设置内容。');
      const state = readState();
      if (patch.deleteMode === 'trash' || patch.deleteMode === 'delete') {
        state.settings.deleteMode = patch.deleteMode;
      }
      if (typeof patch.confirmPurge === 'boolean') state.settings.confirmPurge = patch.confirmPurge;
      if (EXPORT_FORMATS.includes(patch.defaultExportFormat)) {
        state.settings.defaultExportFormat = patch.defaultExportFormat;
      }
      if (patch.rowPreview && typeof patch.rowPreview === 'object') {
        state.settings.rowPreview = normalizeRowPreview({
          ...state.settings.rowPreview,
          ...patch.rowPreview,
        });
      }
      if (patch.notifications && typeof patch.notifications === 'object') {
        state.settings.notifications = normalizeNotificationSettings({
          ...state.settings.notifications,
          ...patch.notifications,
        });
      }
      if (patch.autoClean && typeof patch.autoClean === 'object') {
        state.settings.autoClean = normalizeAutoCleanSettings({
          ...state.settings.autoClean,
          ...patch.autoClean,
        });
      }
      const saved = writeState(state);
      invalidateBootstrap();
      return { state: saved };
    },
    resetSettings: async () => {
      const state = readState();
      state.settings = { ...DEFAULT_SETTINGS };
      const saved = writeState(state);
      return { state: saved };
    },
    resetPanels: async () => {
      const state = readState();
      state.hiddenPanels = [];
      const saved = writeState(state);
      return { state: saved };
    },
    emptyTrash: async () => {
      const entries = readTrash();
      return purgeSessions(ctx, { sessionIds: entries.map((entry) => entry.sessionId) });
    },
    ping: async () => ({ pong: true, version: PLUGIN_VERSION, root: dshHome() }),
  };
}

/* ------------------------------------------------------------------- apply */

/**
 * Mount the plugin against the host context.
 * @param ctx - Host context carrying the web server, connection fence and the
 *   session persistence/workspace services.
 */
export function apply(ctx) {
  const api = createApi(ctx);

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: API_PATH,
        handler: async (req, res) => {
          // DSH 0.3 removed the old connection service. Its routes already
          // require an authenticated peer, so skip the legacy fence there.
          let requestRejection;
          try {
            requestRejection =
              typeof ctx.connection?.requestRejection === 'function'
                ? ctx.connection.requestRejection(req)
                : undefined;
          } catch {
            requestRejection = undefined;
          }
          if (requestRejection !== undefined) {
            res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('forbidden');
            return;
          }
          if (req.method !== 'POST') {
            res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'POST' });
            res.end('method not allowed');
            return;
          }
          const method = new URL(req.url ?? '/', 'http://dsh.internal').pathname
            .slice(API_PATH.length)
            .replace(/^\/+/, '');
          const fn = Object.hasOwn(api, method) ? api[method] : undefined;
          if (method.length === 0 || method.includes('/') || typeof fn !== 'function') {
            writeError(res, 'NOT_FOUND', `Unknown method: ${method}`);
            return;
          }
          try {
            const payload = await readBody(req);
            const value = await fn(payload);
            writeOk(res, value);
          } catch (error) {
            writeError(res, error?.code ?? 'INTERNAL', error?.message ?? String(error));
          }
        },
      }),
    'dsh-keeper: data API',
  );

  ctx.effect(() => {
    migrateLegacyData();
    fs.mkdirSync(trashRoot(), { recursive: true });
    return () => {};
  }, 'dsh-keeper: storage directories');

  ctx.effect(() => installNotificationWatchers(ctx), 'dsh-keeper: notification watchers');

  ctx.effect(() => {
    // DSH 0.3+ enforces `inject` on the root context; treat the progress
    // subscription as best-effort so the plugin still loads without it.
    let root = null;
    try {
      root = ctx.root;
    } catch {
      root = null;
    }
    const dispose = root && typeof root.on === 'function'
      ? root.on('plugin-manager/update-state', (payload) => {
          const requestId = payload && payload.requestId;
          const step = payload && payload.step;
          if (typeof requestId !== 'string' || typeof step !== 'string') return;
          const entry = pendingUpdateProgress.get(requestId);
          if (!entry) return;
          entry.step = step;
          entry.updatedAt = Date.now();
        })
      : undefined;
    return () => {
      if (typeof dispose === 'function') dispose();
    };
  }, 'dsh-keeper: plugin update progress');
}

/** Exported for tests and for the host package metadata. */
export const plugin = { name, NS, PANEL_ID, version: PLUGIN_VERSION };
export { sessionInfo as _sessionInfo, sessionDetails as _sessionDetails };
