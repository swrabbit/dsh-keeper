/**
 * 搜索用的会话正文索引：把一次读到的事件流提炼成「最后一次标题 + 按事件顺序排好的消息正文」，
 * 按宿主 `stat()` 给出的快照（sizeBytes / revision / eventCount）校验新鲜度。
 * 快照没变就直接复用，重复搜索同一个会话不必再解码日志。
 */
import { messageText, readEventsViaPersistence } from './sessions-read.js';
import { asRecord } from './state.js';

/** 一条可搜索的正文：角色、事件时间、原文与小写副本（小写只在建索引时算一次）。 */
export interface SessionTextEntry {
  role: 'user' | 'assistant';
  at: number;
  text: string;
  lower: string;
}

/** 单个会话的可搜索正文：最后一次非空标题 + 按事件顺序排好的消息。 */
export interface SessionTextIndex {
  title: string;
  titleAt: number;
  entries: SessionTextEntry[];
}

interface CachedTextIndex {
  key: string;
  index: SessionTextIndex;
  chars: number;
}

interface PendingTextIndex {
  key: string;
  task: Promise<SessionTextIndex>;
}

/** 会话数上限与正文总字符上限，任一超出就按最久未用的顺序丢弃。 */
const MAX_CACHED_SESSIONS = 200;
const MAX_CACHED_CHARS = 8 * 1024 * 1024;

const textIndexCache = new Map<string, CachedTextIndex>();
const textIndexPending = new Map<string, PendingTextIndex>();
let textIndexChars = 0;

/**
 * 把事件流提炼成可搜索正文。取值规则与原先的搜索循环完全一致：
 * 标题取最后一个非空值，正文只收 user/assistant 两类消息，空正文跳过，顺序不变。
 */
export function buildSessionTextIndex(events: unknown[]): SessionTextIndex {
  let title = '';
  let titleAt = 0;
  const entries: SessionTextEntry[] = [];
  for (const event of events) {
    const row = asRecord(event);
    const type = row.type;
    if (type === 'session/title') {
      const value = String(asRecord(row.data).title ?? '').trim();
      if (!value) continue;
      title = value;
      titleAt = Number(row.time) || 0;
      continue;
    }
    if (type !== 'user/message' && type !== 'assistant/message') continue;
    const text = messageText(row.data);
    if (!text) continue;
    entries.push({
      role: type === 'user/message' ? 'user' : 'assistant',
      at: Number(row.time) || 0,
      text,
      lower: text.toLowerCase(),
    });
  }
  return { title, titleAt, entries };
}

/** 快照的校验键；三个字段全都没有时返回空串，表示这份数据无法判定新鲜度、不进缓存。 */
function snapshotKey(snapshot: DshSessionSnapshot | null | undefined): string {
  if (!snapshot) return '';
  const { sizeBytes, revision, eventCount } = snapshot;
  if (sizeBytes === undefined && revision === undefined && eventCount === undefined) return '';
  return `${sizeBytes ?? ''}|${revision ?? ''}|${eventCount ?? ''}`;
}

/** 写缓存并维持上限：同一个会话先扣掉旧账，超限时从最久未用的一端丢。 */
function storeTextIndex(id: string, key: string, index: SessionTextIndex): void {
  const previous = textIndexCache.get(id);
  if (previous) {
    textIndexChars -= previous.chars;
    textIndexCache.delete(id);
  }
  if (!key) return;
  let chars = 0;
  for (const entry of index.entries) chars += entry.text.length;
  if (chars > MAX_CACHED_CHARS) return;
  textIndexCache.set(id, { key, index, chars });
  textIndexChars += chars;
  while (textIndexCache.size > MAX_CACHED_SESSIONS || textIndexChars > MAX_CACHED_CHARS) {
    const oldest = textIndexCache.keys().next();
    if (oldest.done) break;
    const dropped = textIndexCache.get(oldest.value);
    textIndexCache.delete(oldest.value);
    if (dropped) textIndexChars -= dropped.chars;
  }
}

/** 清空缓存，供测试与基准脚本从冷态开始。 */
export function resetSessionTextCache(): void {
  textIndexCache.clear();
  textIndexPending.clear();
  textIndexChars = 0;
}

/**
 * 取会话的可搜索正文：快照命中缓存就直接返回，否则读一次事件流建索引再存入。
 * 同一会话的并发请求只解码一次。读失败按空索引处理，与原搜索读到空事件流等价。
 */
export async function readSessionTextIndex(ctx: DshHostCtx, id: string): Promise<SessionTextIndex> {
  let key = '';
  try {
    key = snapshotKey(await ctx.sessionPersistence.stat(id));
  } catch {
    key = '';
  }
  if (key) {
    const hit = textIndexCache.get(id);
    if (hit && hit.key === key) {
      textIndexCache.delete(id);
      textIndexCache.set(id, hit);
      return hit.index;
    }
  }
  const running = textIndexPending.get(id);
  if (running && running.key === key) return running.task;
  const task = (async (): Promise<SessionTextIndex> => {
    const index = buildSessionTextIndex(await readEventsViaPersistence(ctx, id));
    storeTextIndex(id, key, index);
    return index;
  })().finally(() => {
    const current = textIndexPending.get(id);
    if (current && current.key === key) textIndexPending.delete(id);
  });
  textIndexPending.set(id, { key, task });
  return task;
}
