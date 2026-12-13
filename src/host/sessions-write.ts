/**
 * 宿主侧会话写操作：移入回收站、恢复、彻底删除与空会话清理。
 */
import fs from 'node:fs';
import path from 'node:path';
import { dirSize, listSessionDirs, sessionInfo } from './sessions-read.js';
import { attachSession, detachSession, runningSet, workspaceContaining } from './workspace.js';
import { META_NAME } from './constants.js';
import { sessionsRoot, trashRoot } from './paths.js';
import { assertSessionId, fail, readJson, readRegistryState, writeJson } from './state.js';
import { LEGACY_META_NAME } from '../shared/constants.js';

/* ------------------------------------------------------------------ trash */

export function sanitizeTrashId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(id)) {
    throw fail('BAD_TRASH_ID', `Invalid trash id: ${String(id)}`);
  }
  return id;
}
export function trashDirOf(trashId) {
  return path.join(trashRoot(), sanitizeTrashId(trashId));
}
export function readTrash() {
  const root = trashRoot();
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {
    return [];
  }
  const entries = [];
  for (const name of names) {
    const dir = path.join(root, name);
    let stat;
    try {
      stat = fs.statSync(dir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    const meta = readJson(path.join(dir, META_NAME), null) ?? readJson(path.join(dir, LEGACY_META_NAME), null);
    if (!meta || typeof meta !== 'object' || typeof meta.sessionId !== 'string') continue;
    entries.push({
      trashId: name,
      sessionId: meta.sessionId,
      title: typeof meta.title === 'string' && meta.title ? meta.title : meta.sessionId,
      workspaceId: typeof meta.workspaceId === 'string' ? meta.workspaceId : null,
      workspaceTitle: typeof meta.workspaceTitle === 'string' ? meta.workspaceTitle : '',
      workspacePath: typeof meta.workspacePath === 'string' ? meta.workspacePath : '',
      deletedAt: typeof meta.deletedAt === 'number' ? meta.deletedAt : Math.round(stat.mtimeMs),
      sizeBytes: dirSize(dir),
      wasArchived: meta.wasArchived === true,
    });
  }
  entries.sort((a, b) => b.deletedAt - a.deletedAt);
  return entries;
}
/* --------------------------------------------------------------- mutations */

export function moveToTrash(sessionId, dir, meta) {
  const trashId = `${Date.now().toString(36)}-${sessionId.replace(/^session-/, '')}`;
  const target = path.join(trashRoot(), trashId);
  fs.mkdirSync(trashRoot(), { recursive: true });
  if (fs.existsSync(target)) throw fail('TRASH_CONFLICT', '回收站条目重名，请重试。');
  let moved = false;
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      fs.renameSync(dir, target);
      moved = true;
      break;
    } catch (error) {
      lastError = error;
      const transient = error?.code === 'EBUSY' || error?.code === 'EPERM' || error?.code === 'EACCES';
      if (!transient) break;
      const until = Date.now() + 200 * (attempt + 1);
      while (Date.now() < until) {
        /* brief synchronous backoff; the API is a short request */
      }
    }
  }
  if (!moved) {
    throw fail(
      'SESSION_BUSY',
      `无法移动会话日志（${lastError?.code ?? 'UNKNOWN'}），它可能仍被当前进程占用，请稍后重试。`,
    );
  }
  try {
    writeJson(path.join(target, META_NAME), { ...meta, sessionId, deletedAt: Date.now(), trashId });
  } catch (error) {
    try {
      fs.renameSync(target, dir);
    } catch {
      /* best effort rollback */
    }
    throw fail('TRASH_WRITE_FAILED', `无法写入回收站元数据：${error?.message ?? error}`);
  }
  return { trashId, target };
}
export async function deleteSessions(ctx, payload) {
  const mode = payload?.mode === 'archive' ? 'archive' : 'trash';
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择会话。');
  if (sessionIds.length > 100) throw fail('BAD_REQUEST', '一次最多处理 100 个会话。');
  const running = await runningSet(ctx);
  const registry = readRegistryState();
  const dirMap = new Map(listSessionDirs().map((entry) => [entry.id, entry]));

  const done = [];
  const errors = [];
  for (const rawId of sessionIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    if (running.has(id)) {
      errors.push({ sessionId: id, code: 'SESSION_RUNNING', message: '会话正在运行，无法删除。' });
      continue;
    }
    if (mode === 'archive') {
      try {
        await ctx.workspaceRegistry.archiveSession(id, { stopActivity: true });
        done.push({ sessionId: id, mode: 'archive' });
      } catch (error) {
        errors.push({ sessionId: id, code: 'ARCHIVE_FAILED', message: error?.message ?? '归档失败' });
      }
      continue;
    }

    const found = dirMap.get(id);
    if (!found) {
      /* No log on disk: just detach the dangling reference. */
      const workspaceId = await detachSession(ctx, id);
      done.push({ sessionId: id, mode: 'trash', detachedOnly: true, workspaceId });
      continue;
    }
    let info;
    try {
      info = await sessionInfo(
        ctx,
        id,
        undefined,
        dirMap,
        running,
        registry,
      );
    } catch {
      info = { title: id, sizeBytes: dirSize(found.dir) };
    }
    const workspace = workspaceContaining(ctx, id);
    try {
      const moved = moveToTrash(id, found.dir, {
        title: info.title,
        workspaceId: workspace?.id ?? null,
        workspaceTitle: workspace?.title ?? '',
        workspacePath: workspace?.path ?? '',
        originalDir: found.dir,
        wasArchived: registry.archived.has(id),
      });
      await detachSession(ctx, id);
      done.push({ sessionId: id, mode: 'trash', trashId: moved.trashId });
    } catch (error) {
      errors.push({ sessionId: id, code: error.code ?? 'DELETE_FAILED', message: error.message });
    }
  }
  return { done, errors };
}
export async function restoreSessions(ctx, payload) {
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择回收站条目。');
  const trash = readTrash();
  const bySession = new Map(trash.map((entry) => [entry.sessionId, entry]));
  const done = [];
  const errors = [];
  for (const rawId of sessionIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    const entry = bySession.get(id);
    if (!entry) {
      errors.push({ sessionId: id, code: 'NOT_IN_TRASH', message: '回收站中没有这个会话。' });
      continue;
    }
    const trashDir = path.join(trashRoot(), entry.trashId);
    const meta = readJson(path.join(trashDir, META_NAME), null) ?? readJson(path.join(trashDir, LEGACY_META_NAME), null);
    const originalDir = typeof meta?.originalDir === 'string' ? meta.originalDir : '';
    const root = sessionsRoot();
    if (!originalDir || !path.resolve(originalDir).startsWith(path.resolve(root) + path.sep)) {
      errors.push({ sessionId: id, code: 'BAD_ORIGINAL_DIR', message: '回收站元数据的原始路径无效。' });
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(originalDir), { recursive: true });
      if (fs.existsSync(originalDir)) {
        errors.push({ sessionId: id, code: 'TARGET_EXISTS', message: '原路径已存在同名会话目录。' });
        continue;
      }
      fs.renameSync(trashDir, originalDir);
    } catch (error) {
      errors.push({ sessionId: id, code: 'RESTORE_FAILED', message: error?.message ?? '恢复失败' });
      continue;
    }
    let attached = false;
    try {
      await attachSession(ctx, id, entry.workspaceId, entry.workspacePath, entry.workspaceTitle);
      attached = true;
      done.push({ sessionId: id });
    } catch (error) {
      /*
       * The directory was already moved back before attaching. If the host
       * cannot attach it (workspace gone, attach rejected, …), move it back
       * into the trash so the entry stays recoverable instead of leaving a
       * half-restored directory that the user cannot retry from the UI.
       */
      let rolledBack = false;
      try {
        if (!fs.existsSync(trashDir)) {
          fs.mkdirSync(path.dirname(trashDir), { recursive: true });
          fs.renameSync(originalDir, trashDir);
          rolledBack = true;
        }
      } catch {
        rolledBack = false;
      }
      const reason = error?.message ?? '恢复后无法挂回工作区';
      errors.push({
        sessionId: id,
        code: 'ATTACH_FAILED',
        message: rolledBack ? `${reason}（已放回回收站，可稍后重试）` : `${reason}（文件已回到原路径，但未能挂回工作区）`,
      });
    }
  }
  return { done, errors };
}
export async function purgeSessions(ctx, payload) {
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择回收站条目。');
  const trash = readTrash();
  const bySession = new Map(trash.map((entry) => [entry.sessionId, entry]));
  const done = [];
  const errors = [];
  for (const rawId of sessionIds) {
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    const entry = bySession.get(id);
    if (!entry) {
      errors.push({ sessionId: id, code: 'NOT_IN_TRASH', message: '回收站中没有这个会话。' });
      continue;
    }
    const trashDir = path.join(trashRoot(), entry.trashId);
    if (!path.resolve(trashDir).startsWith(path.resolve(trashRoot()) + path.sep)) {
      errors.push({ sessionId: id, code: 'BAD_TRASH_PATH', message: '回收站路径无效。' });
      continue;
    }
    try {
      fs.rmSync(trashDir, { recursive: true, force: true });
    } catch (error) {
      errors.push({ sessionId: id, code: 'PURGE_FAILED', message: error?.message ?? '彻底删除失败' });
      continue;
    }
    try {
      await ctx.workspaceRegistry.unarchiveSession(id);
    } catch {
      /* stale archive flag is harmless */
    }
    try {
      await ctx.workspaceRegistry.unpinSession(id);
    } catch {
      /* ignore */
    }
    await forgetSessionProjection(ctx, id);
    await cleanSessionSpill(ctx, id);
    emitSessionRemoved(ctx, id);
    done.push({ sessionId: id });
  }
  return { done, errors };
}
/* ------------------------------------------------------ permanent delete */

export function sessionService(ctx) {
  try {
    if (ctx && typeof ctx.get === 'function') {
      const service = ctx.get('sessions');
      if (service !== undefined) return service;
    }
  } catch {
    /* service lookup is best effort */
  }
  try {
    return ctx ? ctx.sessions : undefined;
  } catch {
    return undefined;
  }
}
export function insideDirectory(root, target) {
  const base = path.resolve(root);
  const resolved = path.resolve(target);
  return resolved === base || resolved.startsWith(base + path.sep);
}
export async function forgetSessionProjection(ctx, sessionId) {
  try {
    if (!ctx || typeof ctx.get !== 'function') return;
    const cache = ctx.get('sessionProjectionCache');
    if (cache && typeof cache.requireTable === 'function') {
      await cache.requireTable().delete(sessionId);
    }
  } catch {
    /* projection cache cleanup is best effort */
  }
}
export async function cleanSessionSpill(ctx, sessionId) {
  try {
    if (!ctx || typeof ctx.get !== 'function') return;
    const store = ctx.get('spillStore');
    const root = store && typeof store.root === 'string' ? store.root : '';
    if (!root) return;
    const target = path.join(root, sessionId);
    if (!insideDirectory(root, target) || !fs.existsSync(target)) return;
    fs.rmSync(target, { recursive: true, force: true });
  } catch {
    /* spill cleanup is best effort */
  }
}
export function removeSessionTranscriptDir(dir) {
  if (!insideDirectory(sessionsRoot(), dir)) {
    throw fail('BAD_SESSION_DIR', '会话目录不在 sessions 根目录下，拒绝删除。');
  }
  fs.rmSync(dir, { recursive: true, force: true });
}
export async function subagentDescendantIds(ctx, parentId) {
  const ids = [];
  try {
    const snapshots = await ctx.sessionPersistence.list();
    for (const snapshot of snapshots) {
      const header = snapshot && snapshot.header;
      if (!header || typeof header.id !== 'string' || header.id === parentId) continue;
      if (header.origin === 'subagent' && header.parentSession === parentId) ids.push(header.id);
    }
  } catch {
    /* descendant lookup is best effort */
  }
  return ids;
}
export function emitSessionRemoved(ctx, sessionId) {
  try {
    if (ctx && typeof ctx.emit === 'function') ctx.emit('api-session/removed', sessionId);
  } catch {
    /* listeners are best effort */
  }
}
export async function detachLiveSession(ctx, sessionId) {
  const sessions = sessionService(ctx);
  if (!sessions || typeof sessions.get !== 'function') return;
  let live;
  try {
    live = sessions.get(sessionId);
  } catch {
    live = undefined;
  }
  if (!live) return;
  try {
    if (typeof sessions.flush === 'function') await sessions.flush(live);
  } catch {
    /* flush is best effort */
  }
  try {
    if (typeof sessions.liveEntryFor === 'function' && typeof sessions.detachEntered === 'function') {
      await sessions.detachEntered(sessions.liveEntryFor(live));
    }
  } catch {
    /* detach is best effort */
  }
}
export async function deleteSessionsPermanently(ctx, payload) {
  const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
  if (sessionIds.length === 0) throw fail('BAD_REQUEST', '没有选择会话。');
  if (sessionIds.length > 100) throw fail('BAD_REQUEST', '一次最多处理 100 个会话。');
  const running = await runningSet(ctx);
  const done = [];
  const errors = [];
  const pending = [...sessionIds];
  const seen = new Set();
  while (pending.length > 0) {
    const rawId = pending.shift();
    let id;
    try {
      id = assertSessionId(rawId);
    } catch (error) {
      errors.push({ sessionId: String(rawId), code: error.code ?? 'BAD_SESSION_ID', message: error.message });
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (running.has(id)) {
      errors.push({ sessionId: id, code: 'SESSION_RUNNING', message: '会话正在运行，无法删除。' });
      continue;
    }
    try {
      const found = listSessionDirs().find((entry) => entry.id === id);
      await detachLiveSession(ctx, id);
      await detachSession(ctx, id);
      await forgetSessionProjection(ctx, id);
      await cleanSessionSpill(ctx, id);
      try {
        await ctx.workspaceRegistry.unarchiveSession(id);
      } catch {
        /* stale archive flag is harmless */
      }
      try {
        await ctx.workspaceRegistry.unpinSession(id);
      } catch {
        /* stale pin flag is harmless */
      }
      if (found) removeSessionTranscriptDir(found.dir);
      emitSessionRemoved(ctx, id);
      done.push({ sessionId: id, mode: 'delete' });
      for (const childId of await subagentDescendantIds(ctx, id)) {
        if (!seen.has(childId) && !running.has(childId)) pending.push(childId);
      }
    } catch (error) {
      errors.push({ sessionId: id, code: error.code ?? 'DELETE_FAILED', message: error?.message ?? '删除失败' });
    }
  }
  return { done, errors };
}
export async function cleanBlankSessions(ctx) {
  const running = await runningSet(ctx);
  const registry = readRegistryState();
  const dirMap = new Map(listSessionDirs().map((entry) => [entry.id, entry]));
  const snapshotMap = new Map();
  try {
    for (const snapshot of await ctx.sessionPersistence.list()) {
      if (snapshot?.header?.id) snapshotMap.set(snapshot.header.id, snapshot);
    }
  } catch {
    /* ignore */
  }
  const blank = [];
  for (const workspace of ctx.workspaceRegistry.list()) {
    for (const id of workspace.sessionIds) {
      if (running.has(id)) continue;
      try {
        const info = await sessionInfo(ctx, id, snapshotMap.get(id), dirMap, running, registry);
        if (info.blank && !info.missingLog) blank.push(id);
      } catch {
        /* skip */
      }
    }
  }
  if (blank.length === 0) return { done: [], errors: [] };
  return deleteSessions(ctx, { sessionIds: blank, mode: 'trash' });
}
