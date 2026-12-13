/**
 * 宿主侧跨会话内容搜索：按会话并发扫事件，返回命中片段。
 */
import { messageText, readEventsViaPersistence } from './sessions-read.js';
import { SEARCH_BUDGET_MS, SEARCH_CONCURRENCY, SEARCH_MAX_RESULTS, SEARCH_PER_SESSION } from './constants.js';
import { assertSessionId } from './state.js';

/**
 * Search conversation bodies on demand. No index is kept: each requested
 * session is decoded through the persistence seam, message text is matched
 * case-insensitively, and at most a few snippets per session are returned.
 * The client owns the session catalog and joins titles/workspaces afterwards.
 */
export async function searchSessions(ctx, payload) {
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
