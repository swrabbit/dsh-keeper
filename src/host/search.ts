/**
 * 宿主侧跨会话内容搜索：按会话并发扫事件，返回命中片段。
 */
import { messageText, readEventsViaPersistence } from './sessions-read.js';
import { SEARCH_BUDGET_MS, SEARCH_CONCURRENCY, SEARCH_MAX_RESULTS, SEARCH_PER_SESSION } from './constants.js';
import { asRecord, assertSessionId } from './state.js';

/** 一条命中：会话、角色、片段与事件时间。 */
export interface SearchMatch {
  sessionId: string;
  role: 'user' | 'assistant';
  snippet: string;
  at: number;
}

/** 搜索返回：命中列表、实际扫描的会话数、是否因预算/上限提前停止。 */
export interface SearchSessionsResult {
  matches: SearchMatch[];
  scanned: number;
  truncated: boolean;
}

/**
 * Search conversation bodies on demand. No index is kept: each requested
 * session is decoded through the persistence seam, message text is matched
 * case-insensitively, and at most a few snippets per session are returned.
 * The client owns the session catalog and joins titles/workspaces afterwards.
 */
export async function searchSessions(ctx: DshHostCtx, payload: unknown): Promise<SearchSessionsResult> {
  const body = asRecord(payload);
  const query = String(body.query ?? '').trim();
  const roles: 'user' | 'all' = body.roles === 'user' ? 'user' : 'all';
  const rawIds: unknown[] = Array.isArray(body.sessionIds) ? body.sessionIds : [];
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
    if (ids.length >= 500) break;
  }
  if (!query || ids.length === 0) return { matches: [], scanned: 0, truncated: false };
  const needle = query.toLowerCase();
  const startedAt = Date.now();
  const queue = ids.slice();
  const matches: SearchMatch[] = [];
  let scanned = 0;
  let truncated = false;
  const worker = async (): Promise<void> => {
    while (queue.length > 0) {
      if (matches.length >= SEARCH_MAX_RESULTS || Date.now() - startedAt > SEARCH_BUDGET_MS) {
        truncated = true;
        return;
      }
      const id = queue.shift();
      if (id === undefined) return;
      scanned += 1;
      let events: unknown[];
      try {
        events = await readEventsViaPersistence(ctx, id);
      } catch {
        continue;
      }
      let found = 0;
      for (const event of events) {
        if (found >= SEARCH_PER_SESSION) break;
        const row = asRecord(event);
        const type = row.type;
        if (type !== 'user/message' && type !== 'assistant/message') continue;
        if (roles === 'user' && type !== 'user/message') continue;
        const text = messageText(row.data);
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
          at: Number(row.time) || 0,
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
