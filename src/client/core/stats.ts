/**
 * 会话统计：消息数、体积、活跃时间与排行。
 */
import { asRecord } from './format.js';

/** 统计只读这些字段；`sizeBytes` / `messageCount` 允许宿主给字符串，取值时统一 `Number()`。 */
export interface StatsSessionLike {
  workspaceId?: unknown;
  workspaceTitle?: unknown;
  updatedAt?: unknown;
  sizeBytes?: unknown;
  messageCount?: unknown;
  running?: unknown;
  blank?: unknown;
  archived?: unknown;
  [key: string]: unknown;
}

/** 统计选项：`range` 只认 7 / 30 / 其它（其它按不限时间）。 */
export interface StatsOptions {
  range?: unknown;
  workspaceId?: unknown;
  now?: unknown;
}

/** 按工作区聚合的一行。 */
export interface WorkspaceStatRow {
  id: string;
  title: string;
  total: number;
  running: number;
  size: number;
  messages: number;
  lastAt: number;
}

/** 统计结果：总量 + 按工作区聚合 + 两个 Top10。 */
export interface SessionStatsResult {
  total: number;
  running: number;
  blank: number;
  archived: number;
  size: number;
  messages: number;
  workspaces: WorkspaceStatRow[];
  topBySize: StatsSessionLike[];
  topByMessages: StatsSessionLike[];
  filtered: StatsSessionLike[];
}

/**
 * 汇总会话统计：先按工作区与时间范围筛选，再累计总量、按工作区聚合，并取体积与消息数 Top10。
 * 体积排序相同则按标题排；Top10 同值则按更新时间新的在前。
 */
export function computeSessionStats(sessions: unknown, options: unknown): SessionStatsResult {
  const opts = asRecord(options);
  const range = opts.range === 7 || opts.range === 30 ? opts.range : 0;
  const workspaceId = opts.workspaceId && opts.workspaceId !== 'all' ? String(opts.workspaceId) : '';
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const cutoff = range > 0 ? now - range * 24 * 60 * 60 * 1000 : 0;
  const filtered = (Array.isArray(sessions) ? (sessions as unknown[]) : []).filter(
    (item): item is StatsSessionLike => Boolean(item) && typeof item === 'object',
  );
  const scoped = workspaceId || cutoff
    ? filtered.filter((session) => {
        if (workspaceId && String(session.workspaceId || '') !== workspaceId) return false;
        if (cutoff && !(Number(session.updatedAt) >= cutoff)) return false;
        return true;
      })
    : filtered;
  let size = 0;
  let messages = 0;
  let running = 0;
  let blank = 0;
  let archived = 0;
  const workspaceMap = new Map<string, WorkspaceStatRow>();
  for (const session of scoped) {
    const sessionSize = Number(session.sizeBytes) || 0;
    const sessionMessages = Number(session.messageCount) || 0;
    size += sessionSize;
    messages += sessionMessages;
    if (session.running) running += 1;
    if (session.blank) blank += 1;
    if (session.archived) archived += 1;
    const key = String(session.workspaceId || session.workspaceTitle || '');
    let row = workspaceMap.get(key);
    if (!row) {
      row = {
        id: key,
        title: (session.workspaceTitle || key) as string,
        total: 0,
        running: 0,
        size: 0,
        messages: 0,
        lastAt: 0,
      };
      workspaceMap.set(key, row);
    }
    row.total += 1;
    if (session.running) row.running += 1;
    row.size += sessionSize;
    row.messages += sessionMessages;
    const at = Number(session.updatedAt) || 0;
    if (at > row.lastAt) row.lastAt = at;
  }
  const workspaces = [...workspaceMap.values()].sort(
    (a, b) => b.size - a.size || String(a.title).localeCompare(String(b.title)),
  );
  const top = (field: string): StatsSessionLike[] =>
    scoped
      .slice()
      .sort(
        (a, b) =>
          (Number(b[field]) || 0) - (Number(a[field]) || 0) ||
          (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0),
      )
      .slice(0, 10);
  return {
    total: scoped.length,
    running,
    blank,
    archived,
    size,
    messages,
    workspaces,
    topBySize: top('sizeBytes'),
    topByMessages: top('messageCount'),
    filtered: scoped,
  };
}
