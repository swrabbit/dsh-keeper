/**
 * 宿主侧会话读取：枚举会话目录、解析 zstd 帧与事件流，产出面板要的会话信息。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { readTrash } from './sessions-write.js';
import { runningSet, canOpenWorkspacePath } from './workspace.js';
import { ASSISTANT_MESSAGE_PREFIX, LINE_START_BYTE, MAX_PENDING_BYTES, NEWLINE_BYTE, SESSION_TITLE_PREFIX, USER_MESSAGE_PREFIX, ZSTD_MAGIC } from './constants.js';
import { ENGINE_RANGE, dataDir, detectHostVersion, sessionsRoot, trashRoot } from './paths.js';
import { assertSessionId, readRegistryState, readState } from './state.js';
import { EXPORT_FORMATS, PANEL_ID, PLUGIN_VERSION } from '../shared/constants.js';

export const infoCache = new Map();
export function listSessionDirs() {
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
export function sessionLogFile(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const log = names.find((n) => n.endsWith('.jsonl.zstd')) ?? names.find((n) => n.endsWith('.jsonl'));
  return log ? path.join(dir, log) : null;
}
export function dirSize(dir) {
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
export function hasZstd() {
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
export let zstdMultiFrame;
export function zstdDecodesAllFrames() {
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
export function decodeZstdLog(file) {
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
export function bufferStartsWith(buffer, prefix) {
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
export function summarizeZstdLog(file) {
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
export async function readEventsViaPersistence(ctx, id) {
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
export function messageText(data) {
  const direct = contentTextOf(data?.content);
  if (direct) return direct;
  // Assistant events keep the model message under `data.message`.
  const nested = contentTextOf(data?.message?.content);
  if (nested) return nested;
  if (typeof data?.text === 'string' && data.text.trim()) return data.text.trim();
  return '';
}
export function truncate(text, max) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}
/**
 * Toast bodies are plain text: strip the Markdown the model writes so that
 * `**bold**` / `` `code` `` never leak into a Windows notification.
 */
export function stripMarkdown(text) {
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
export function deriveFromEvents(events, fallbackTitle) {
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
export async function sessionInfo(ctx, id, snapshot, dirMap, runningSet, registry) {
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
export function safeMtime(file) {
  try {
    return file ? Math.round(fs.statSync(file).mtimeMs) : 0;
  } catch {
    return 0;
  }
}
export async function buildBootstrap(ctx) {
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
export function buildSettingsBootstrap(ctx) {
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
export let bootstrapMemo = { at: 0, value: null, pending: null };
export const BOOTSTRAP_MEMO_TTL = 2000;
export function invalidateBootstrap() {
  bootstrapMemo.at = 0;
}
export async function bootstrapCached(ctx) {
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
export async function sessionDetails(ctx, payload) {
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
export function contentTextOf(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const part of content) {
    if (part && part.type === 'text' && typeof part.text === 'string' && part.text.trim() !== '') {
      parts.push(part.text);
    }
  }
  return parts.join('\n\n').trim();
}
export function contentReasoningOf(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const part of content) {
    if (part && part.type === 'reasoning' && typeof part.text === 'string' && part.text.trim() !== '') {
      parts.push(part.text);
    }
  }
  return parts.join('\n\n').trim();
}
