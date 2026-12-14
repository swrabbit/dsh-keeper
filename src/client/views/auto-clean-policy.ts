/**
 * 自动整理策略：动作枚举、设置归一化、候选筛选与范围摘要。
 */
export const AUTO_CLEAN_ACTIONS = ['archive', 'trash'];
export function normalizeAutoCleanSettings(value) {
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
export function buildAutoCleanCandidates(sessions, activeSessionId, draft, now = Date.now()) {
  const mode = draft && draft.action === 'trash' ? 'trash' : 'archive';
  const excluded = draft && Array.isArray(draft.excludedWorkspaces) ? draft.excludedWorkspaces : [];
  const idleDays = draft ? Number(draft.idleDays) || 0 : 0;
  const sizeMb = draft ? Number(draft.sizeMb) || 0 : 0;
  const includeBlank = !!(draft && draft.includeBlank);
  const out = [];
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || !session.id) continue;
    if (session.running || session.archived) continue;
    if (session.pinned) continue;
    if (activeSessionId && session.id === activeSessionId) continue;
    if (session.workspaceId && excluded.includes(session.workspaceId)) continue;
    const reasons = [];
    const updatedAt = Number(session.updatedAt) || 0;
    if (
      mode === 'archive' &&
      !session.blank &&
      idleDays > 0 &&
      updatedAt > 0 &&
      now - updatedAt >= idleDays * 86400000
    ) {
      reasons.push({ kind: 'idle', days: idleDays });
    }
    const sizeBytes = Number(session.sizeBytes) || 0;
    if (sizeMb > 0 && sizeBytes >= sizeMb * 1024 * 1024) {
      reasons.push({ kind: 'size', sizeBytes });
    }
    if (includeBlank && session.blank) reasons.push({ kind: 'blank' });
    if (reasons.length === 0) continue;
    out.push({
      id: session.id,
      title: session.title || '',
      sizeBytes,
      updatedAt,
      workspaceId: session.workspaceId || '',
      workspaceLabel: session.workspaceTitle || session.workspaceId || '',
      reasons,
    });
  }
  out.sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
  return out;
}
export function summarizeAutoCleanScope(sessions, activeSessionId, draft) {
  const excluded = new Set(draft && Array.isArray(draft.excludedWorkspaces) ? draft.excludedWorkspaces : []);
  const stats = { scanned: 0, running: 0, archived: 0, pinned: 0, current: 0, workspace: 0 };
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || !session.id) continue;
    stats.scanned += 1;
    if (session.running) stats.running += 1;
    else if (session.archived) stats.archived += 1;
    else if (session.pinned) stats.pinned += 1;
    else if (activeSessionId && session.id === activeSessionId) stats.current += 1;
    else if (session.workspaceId && excluded.has(session.workspaceId)) stats.workspace += 1;
  }
  return stats;
}
