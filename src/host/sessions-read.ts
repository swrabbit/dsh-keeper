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
import { asRecord, assertSessionId, readRegistryState, readState, type RegistryState } from './state.js';
import { EXPORT_FORMATS, PANEL_ID, PLUGIN_VERSION } from '../shared/constants.js';
import type { Bootstrap, SettingsBootstrap } from '../types/api-types.js';
import type { SessionFormatStatus, SessionInfo } from '../types/session.js';

/** 磁盘上发现的一个会话目录（按 `session-` 前缀与目录类型筛过）。 */
export interface SessionDirEntry {
  id: string;
  dir: string;
  group?: string;
  mtimeMs?: number;
}

/** `sessionInfo()` 里不含注册表状态的那半截，缓存的就是它。 */
type SessionBase = Omit<SessionInfo, 'running' | 'archived' | 'pinned' | 'origin' | 'parentSession'>;

interface CachedSessionInfo {
  revision: DshSessionSnapshot['revision'];
  sizeBytes: number;
  dir: string | null;
  info: SessionBase;
}

interface LogSummary {
  title: string;
  messageCount: number;
  eventCount: number;
  lastTime: number;
}

/** 会话信息缓存，键为会话 id；比对 revision、sizeBytes、所在目录三项，任一变化才重算。 */
export const infoCache = new Map<string, CachedSessionInfo>();

/** 扫 `sessions/<分组>/session-*`，列出所有会话目录及其 mtime；根目录读不到时返回空表。 */
export function listSessionDirs(): SessionDirEntry[] {
  const root = sessionsRoot();
  const out: SessionDirEntry[] = [];
  let groups: string[] = [];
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
    let names: string[] = [];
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

/** 在会话目录里找日志文件：优先 `.jsonl.zstd`，其次 `.jsonl`，都没有返回 null。 */
export function sessionLogFile(dir: string): string | null {
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const log = names.find((n) => n.endsWith('.jsonl.zstd')) ?? names.find((n) => n.endsWith('.jsonl'));
  return log ? path.join(dir, log) : null;
}

/** 递归统计目录占用的字节数，读不出的项直接跳过。 */
export function dirSize(dir: string): number {
  let total = 0;
  let names: fs.Dirent[] = [];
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

/** 当前 Node 是否自带 zstd 解压能力（0.3 起的会话日志是拼接的 zstd 帧）。 */
export function hasZstd(): boolean {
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
export let zstdMultiFrame: boolean | undefined;

/** 探测运行时能否一次解出连续多个 zstd 帧，结论缓存在 `zstdMultiFrame` 里只探一次。 */
export function zstdDecodesAllFrames(): boolean {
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
function* zstdFrames(buffer: Buffer): Generator<Buffer> {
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

/** 解整个 zstd 日志：按帧拼接文本，再逐行解析成事件，跨帧截断的坏行跳过。 */
export function decodeZstdLog(file: string): { text: string; events: Record<string, unknown>[] } {
  const buffer = fs.readFileSync(file);
  const chunks: Buffer[] = [];
  for (const frame of zstdFrames(buffer)) chunks.push(frame);
  const text = Buffer.concat(chunks).toString('utf8');
  const events: Record<string, unknown>[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object') events.push(parsed as Record<string, unknown>);
    } catch {
      /* partial line in a frame boundary; ignore */
    }
  }
  return { text, events };
}

/** 判断 Buffer 是否以指定字节序列开头，避免为此先把整段转成字符串。 */
export function bufferStartsWith(buffer: Buffer, prefix: Buffer): boolean {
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
export function summarizeZstdLog(file: string): LogSummary {
  const buffer = fs.readFileSync(file);
  let title = '';
  let firstUser = '';
  let messages = 0;
  let eventCount = 0;
  // 放在对象里，避免 TS 对「闭包内赋值、外部读取」的变量把类型窄化成初始值 null。
  const scan: { lastLine: Buffer | null } = { lastLine: null };
  let pending: Buffer = Buffer.alloc(0);

  const handleLine = (line: Buffer): void => {
    if (line.length === 0 || line[0] !== LINE_START_BYTE) return;
    eventCount += 1;
    scan.lastLine = line;
    if (bufferStartsWith(line, SESSION_TITLE_PREFIX)) {
      try {
        const parsed = asRecord(JSON.parse(line.toString('utf8')));
        const data = asRecord(parsed.data);
        if (typeof data.title === 'string' && data.title.trim()) {
          title = data.title.trim();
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
          firstUser = messageText(asRecord(JSON.parse(line.toString('utf8'))).data);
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
  const lastLine = scan.lastLine;
  if (lastLine) {
    try {
      const parsed = asRecord(JSON.parse(lastLine.toString('utf8')));
      if (typeof parsed.time === 'number') lastTime = parsed.time;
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

/** 走宿主的 sessionPersistence 打开会话读事件，打不开或读失败都返回空数组；句柄必定关闭。 */
export async function readEventsViaPersistence(ctx: DshHostCtx, id: string): Promise<unknown[]> {
  let handle: DshSessionHandle;
  try {
    handle = await ctx.sessionPersistence.open(id, 'read');
  } catch {
    return [];
  }
  try {
    const result = await handle.read();
    return Array.isArray(result?.events) ? (result.events as unknown[]) : [];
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

/** 从一条消息里取正文：先看 `content`，再看 `message.content`，最后退到 `text` 字段。 */
export function messageText(data: unknown): string {
  const row = asRecord(data);
  const direct = contentTextOf(row.content);
  if (direct) return direct;
  // Assistant events keep the model message under `data.message`.
  const nested = contentTextOf(asRecord(row.message).content);
  if (nested) return nested;
  if (typeof row.text === 'string' && row.text.trim()) return row.text.trim();
  return '';
}

/** 压掉换行与多余空白后截到指定长度，超出时以省略号收尾。 */
export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Toast bodies are plain text: strip the Markdown the model writes so that
 * `**bold**` / `` `code` `` never leak into a Windows notification.
 */
export function stripMarkdown(text: unknown): string {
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

/**
 * 直接遍历事件算标题、消息数与最后时间，作为读不到 zstd 摘要时的兜底。
 * 标题按「标题事件 → 首条用户消息 → 传入的兜底标题」依次回退。
 */
export function deriveFromEvents(
  events: unknown[],
  fallbackTitle: string | null | undefined,
): { title: string; messageCount: number; lastTime: number } {
  let title = '';
  let firstUser = '';
  let messages = 0;
  let lastTime = 0;
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    const row = asRecord(event);
    if (typeof row.time === 'number' && row.time > lastTime) lastTime = row.time;
    if (row.type === 'session/title') {
      const data = asRecord(row.data);
      if (typeof data.title === 'string') {
        const candidate = data.title.trim();
        if (candidate) title = candidate;
      }
    }
    if (row.type === 'user/message') {
      messages += 1;
      if (!firstUser) firstUser = messageText(row.data);
    } else if (row.type === 'assistant/message') {
      messages += 1;
    }
  }
  return {
    title: title || truncate(firstUser, 80) || truncate(fallbackTitle ?? '', 80) || '',
    messageCount: messages,
    lastTime,
  };
}

/**
 * 组装单个会话的完整信息：缓存命中就不读盘，否则用 zstd 摘要（读不到再退回事件流）重算，
 * 最后叠加注册表里的运行、归档、置顶与来源字段。
 */
export async function sessionInfo(
  ctx: DshHostCtx,
  id: string,
  snapshot: DshSessionSnapshot | null | undefined,
  dirMap: Map<string, SessionDirEntry>,
  runningSet: Set<string>,
  registry: RegistryState,
): Promise<SessionInfo> {
  const found = dirMap.get(id);
  const dir = found?.dir ?? null;
  const logFile = dir ? sessionLogFile(dir) : null;
  let sizeBytes = typeof snapshot?.sizeBytes === 'number' ? snapshot.sizeBytes : -1;
  if (sizeBytes < 0) {
    try {
      sizeBytes = logFile ? fs.statSync(logFile).size : dirSize(dir ?? '');
    } catch {
      sizeBytes = 0;
    }
  }
  const revision = snapshot?.revision;
  const cached = infoCache.get(id);
  let base: SessionBase;
  if (cached && cached.revision === revision && cached.sizeBytes === sizeBytes && cached.dir === dir) {
    base = cached.info;
  } else {
    let events: unknown[] = [];
    let summary: LogSummary | null = null;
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
      formatStatus: (snapshot?.formatStatus ?? 'current') as SessionFormatStatus,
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

/** 取文件 mtime（毫秒取整），文件为空或读不到时返回 0。 */
export function safeMtime(file: string | null): number {
  try {
    return file ? Math.round(fs.statSync(file).mtimeMs) : 0;
  } catch {
    return 0;
  }
}

/** 全量构建首屏数据：状态、注册表、运行态、快照与目录一并读入，再按工作区归类会话。 */
export async function buildBootstrap(ctx: DshHostCtx): Promise<Bootstrap> {
  const state = readState();
  const registry = readRegistryState();
  const running = await runningSet(ctx);

  let snapshots: DshSessionSnapshot[] = [];
  try {
    snapshots = await ctx.sessionPersistence.list();
  } catch {
    snapshots = [];
  }
  const snapshotMap = new Map<string, DshSessionSnapshot>();
  for (const snapshot of snapshots) {
    const headerId = snapshot?.header?.id;
    if (typeof headerId === 'string' && headerId) snapshotMap.set(headerId, snapshot);
  }

  const dirMap = new Map(listSessionDirs().map((entry): [string, SessionDirEntry] => [entry.id, entry]));

  let registryWorkspaces: DshWorkspace[] = [];
  try {
    registryWorkspaces = ctx.workspaceRegistry.list();
  } catch {
    registryWorkspaces = [];
  }
  const cache = new Map<string, SessionInfo>();
  const workspaces: Bootstrap['workspaces'] = [];
  for (const workspace of registryWorkspaces) {
    const sessions: SessionInfo[] = [];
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
      title: workspace.title ?? '',
      path: workspace.path ?? '',
      createdAt: workspace.createdAt ?? 0,
      updatedAt: workspace.updatedAt ?? 0,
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
export function buildSettingsBootstrap(ctx: DshHostCtx): SettingsBootstrap {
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

interface BootstrapMemo {
  at: number;
  value: Bootstrap | null;
  pending: Promise<Bootstrap> | null;
}

/** 首屏数据的内存缓存：`pending` 用来合并并发请求，避免同一时刻重复全量扫描。 */
export const bootstrapMemo: BootstrapMemo = { at: 0, value: null, pending: null };

/** 首屏缓存 2 秒：足以挡住同一帧内的多次请求，又不至于让界面看到明显过期的数据。 */
export const BOOTSTRAP_MEMO_TTL = 2000;

/** 让首屏缓存立刻失效，写操作之后调用。 */
export function invalidateBootstrap(): void {
  bootstrapMemo.at = 0;
}

/** 带缓存的首屏读取：缓存新鲜时直接返回，正在构建时复用同一个 Promise。 */
export async function bootstrapCached(ctx: DshHostCtx): Promise<Bootstrap> {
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
export async function sessionDetails(ctx: DshHostCtx, payload: unknown): Promise<{ sessions: SessionInfo[] }> {
  const raw = asRecord(payload).sessionIds;
  const rawIds: unknown[] = Array.isArray(raw) ? raw : [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const rawId of rawIds) {
    let id: string;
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

  let registry: RegistryState;
  try {
    registry = readRegistryState();
  } catch {
    registry = { archived: new Set<string>(), pinned: new Set<string>() };
  }

  const snapshots = new Map<string, DshSessionSnapshot>();
  const dirMap = new Map<string, SessionDirEntry>();
  const missing: string[] = [];
  for (const id of ids) {
    let snapshot: DshSessionSnapshot | null = null;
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
    const location = asRecord(snapshot.location);
    const logPath = location.kind === 'jsonl' && typeof location.path === 'string' ? location.path : '';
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

  const sessions: SessionInfo[] = [];
  for (const id of ids) {
    try {
      const info = await sessionInfo(ctx, id, snapshots.get(id), dirMap, new Set<string>(), registry);
      sessions.push(info);
    } catch {
      /* unreadable sessions keep their last known row on the client */
    }
  }
  return { sessions };
}

/** 从 content 数组里拼出所有 text 块，块间空一行。 */
export function contentTextOf(content: unknown): string {
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const part of content) {
    const row = asRecord(part);
    if (row.type === 'text' && typeof row.text === 'string' && row.text.trim() !== '') {
      parts.push(row.text);
    }
  }
  return parts.join('\n\n').trim();
}

/** 从 content 数组里拼出所有 reasoning 块，块间空一行。 */
export function contentReasoningOf(content: unknown): string {
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const part of content) {
    const row = asRecord(part);
    if (row.type === 'reasoning' && typeof row.text === 'string' && row.text.trim() !== '') {
      parts.push(row.text);
    }
  }
  return parts.join('\n\n').trim();
}
