/**
 * 宿主侧跨会话内容搜索：按会话并发扫事件，返回命中片段。
 */
import { readSessionTextIndex, type SessionTextIndex } from './session-text-cache.js';
import { SEARCH_BUDGET_MS, SEARCH_CONCURRENCY, SEARCH_MAX_RESULTS, SEARCH_PER_SESSION } from './constants.js';
import { asRecord, assertSessionId } from './state.js';

/** 一条命中：会话、来源（标题或某一侧消息）、片段与事件时间。 */
export interface SearchMatch {
  sessionId: string;
  /** title = 命中会话标题本身，不占正文配额，也不受「仅用户消息」约束之外的过滤。 */
  role: 'user' | 'assistant' | 'title';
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
* 按需搜索对话正文。不建索引：每个被请求的会话都经持久化接口实时解码，
* 消息文本大小写不敏感匹配，每个会话最多返回几段摘录。会话标题也参与匹配
* 且优先返回，这样即使正文从未出现关键词，按它命名的会话也能找到。
* 会话目录由客户端持有，标题和工作区在返回后由客户端补上。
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
      let index: SessionTextIndex;
      try {
        index = await readSessionTextIndex(ctx, id);
      } catch {
        continue;
      }
      /* 标题也参与匹配：取改名后的最后一次标题，命中就排在正文结果之前，且不占正文配额。 */
      if (roles === 'all') {
        const title = index.title;
        const titleAt = index.titleAt;
        if (title && title.toLowerCase().includes(needle)) {
          matches.push({ sessionId: id, role: 'title', snippet: title, at: titleAt });
          if (matches.length >= SEARCH_MAX_RESULTS) {
            truncated = true;
            return;
          }
        }
      }
      let found = 0;
      for (const entry of index.entries) {
        if (found >= SEARCH_PER_SESSION) break;
        if (roles === 'user' && entry.role !== 'user') continue;
        const at = entry.lower.indexOf(needle);
        if (at < 0) continue;
        const text = entry.text;
        const start = Math.max(0, at - 32);
        const end = Math.min(text.length, at + needle.length + 56);
        const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
        matches.push({
          sessionId: id,
          role: entry.role,
          snippet,
          at: entry.at,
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
