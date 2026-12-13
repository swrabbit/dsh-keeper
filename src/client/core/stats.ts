/**
 * 会话统计：消息数、体积、活跃时间与排行。
 */
export function computeSessionStats(sessions, options) {
  const opts = options || {};
  const range = opts.range === 7 || opts.range === 30 ? opts.range : 0;
  const workspaceId =
    opts.workspaceId && opts.workspaceId !== 'all' ? String(opts.workspaceId) : '';
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const cutoff = range > 0 ? now - range * 24 * 60 * 60 * 1000 : 0;
  const filtered = (Array.isArray(sessions) ? sessions : []).filter((session) => {
    if (!session) return false;
    if (workspaceId && String(session.workspaceId || '') !== workspaceId) return false;
    if (cutoff && !(Number(session.updatedAt) >= cutoff)) return false;
    return true;
  });
  let size = 0;
  let messages = 0;
  let running = 0;
  let blank = 0;
  let archived = 0;
  const workspaceMap = new Map();
  for (const session of filtered) {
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
        title: session.workspaceTitle || key,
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
  const top = (field) =>
    filtered
      .slice()
      .sort(
        (a, b) =>
          (Number(b[field]) || 0) - (Number(a[field]) || 0) ||
          (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0),
      )
      .slice(0, 10);
  return {
    total: filtered.length,
    running,
    blank,
    archived,
    size,
    messages,
    workspaces,
    topBySize: top('sizeBytes'),
    topByMessages: top('messageCount'),
    filtered,
  };
}
