/**
 * 会话列表模型：状态筛选、搜索+排序后的可见会话、按工作区分组、按体积排序、多选状态集合操作。
 *
 * 原先是 MainPanel 内散落的一串派生函数与两个 useMemo 的函数体，
 * 搬成纯函数后外壳只负责把它们塞进 useMemo，依赖数组与命中条件保持不变。
 */
import type { SessionGroup, SessionListRow } from '../views/sessions/sessions-tab.js';

/** 状态判断只看三个布尔位。 */
export interface StatusFilterSessionLike {
  running?: unknown;
  archived?: unknown;
  blank?: unknown;
}

/** 可见会话的筛选入参：状态筛选、搜索词与排序方式。 */
export interface FilterVisibleOptions {
  query?: unknown;
  sort?: string;
  statusFilter?: string;
  t: (key: string) => string;
}

/** 状态标签是否命中：一个 chip 只收窄列表，不改变会话本身。 */
export function sessionMatchesStatus(session: StatusFilterSessionLike, statusFilter?: string) {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'running') return session.running === true;
  if (statusFilter === 'archived') return session.archived === true;
  return session.blank === true;
}

/** 关键字（标题/工作区标题/工作区别名/路径）+ 状态筛选，再按当前排序规则排好。 */
export function filterVisibleSessions(sessions: SessionListRow[], options: FilterVisibleOptions) {
  const { query, sort, statusFilter, t } = options;
  const needle = String(query || '').trim().toLowerCase();
  const searched = needle
    ? sessions.filter((session) => {
        // Search both the raw workspace title and the localized alias, so
        // typing 默认 works even though the host title is default-workspace.
        const workspaceAlias = session.workspaceTitle === 'default-workspace' ? t('defaultWorkspace') : '';
        const haystack =
          `${session.title} ${session.workspaceTitle} ${workspaceAlias} ${session.workspacePath}`.toLowerCase();
        return haystack.includes(needle);
      })
    : sessions.slice();
  const filtered = searched.filter((session) => sessionMatchesStatus(session, statusFilter));
  filtered.sort((a, b) => {
    if (sort === 'size') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
    if (sort === 'title') return String(a.title).localeCompare(String(b.title));
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  return filtered;
}

/** 按工作区把可见会话归组，保持首次出现顺序。 */
export function groupSessionsByWorkspace(visible: SessionListRow[], t: (key: string) => string): SessionGroup[] {
  const map = new Map<string, SessionGroup>();
  for (const session of visible) {
    const key = String(session.workspaceId || session.workspaceTitle || '');
    if (!map.has(key)) {
      map.set(key, {
        id: String(session.workspaceId || ''),
        title: session.workspaceTitle || t('unknownWorkspace'),
        path: session.workspacePath || '',
        sessions: [],
      });
    }
    const bucket = map.get(key);
    if (bucket) bucket.sessions.push(session);
  }
  return [...map.values()];
}

// Every session, largest log first; the card scrolls once the list outgrows
// its visible height, so nothing is silently dropped at five items.
export function sortSessionsBySize(sessions: SessionListRow[]) {
  return sessions.slice().sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
}

/** 可清理的空会话：未归档、未在运行。 */
export function pickBlankSessions(sessions: SessionListRow[]) {
  return sessions.filter((session) => session.blank && !session.archived && !session.running);
}

/** 切换单条选中，返回新集合。 */
export function toggleSelectedId(prev: Set<string>, id: string) {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** 批量加入选中，返回新集合。 */
export function addSelectedIds(prev: Set<string>, ids: Iterable<string>) {
  const next = new Set(prev);
  for (const id of ids) next.add(id);
  return next;
}

/** 批量取消选中，返回新集合。 */
export function removeSelectedIds(prev: Set<string>, ids: Iterable<string>) {
  const next = new Set(prev);
  for (const id of ids) next.delete(id);
  return next;
}

/** 分组内是否全选（空分组不算全选）。 */
export function isGroupFullySelected(group: SessionGroup, selected: Set<string>) {
  return group.sessions.length > 0 && group.sessions.every((session) => selected.has(session.id));
}
