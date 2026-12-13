/**
 * 宿主侧工作区协作：会话挂载/卸载、运行态判断、路径打开。
 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fail } from './state.js';

/* --------------------------------------------------------------- registry */

export function workspaceContaining(ctx, sessionId) {
  try {
    return ctx.workspaceRegistry.list().find((workspace) => workspace.sessionIds.includes(sessionId)) ?? null;
  } catch {
    return null;
  }
}
export async function detachSession(ctx, sessionId) {
  const workspace = workspaceContaining(ctx, sessionId);
  if (!workspace) return null;
  try {
    await workspace.detachSession(sessionId);
    return workspace.id;
  } catch {
    return null;
  }
}
export async function attachSession(ctx, sessionId, workspaceId, workspacePath, workspaceTitle) {
  let workspace = null;
  try {
    if (workspaceId) workspace = ctx.workspaceRegistry.get(workspaceId) ?? null;
  } catch {
    workspace = null;
  }
  if (!workspace && workspacePath) {
    try {
      workspace = ctx.workspaceRegistry.resolveByPath(workspacePath) ?? null;
    } catch {
      workspace = null;
    }
  }
  if (!workspace && workspacePath) {
    try {
      workspace = ctx.workspaceRegistry.create(workspacePath, workspaceTitle || undefined);
    } catch {
      workspace = null;
    }
  }
  if (!workspace) throw fail('WORKSPACE_MISSING', '会话所属工作区已不存在，无法恢复。');
  await workspace.attachSession(sessionId);
  return workspace.id;
}
/* -------------------------------------------------------------- API types */

export async function runningSet(ctx) {
  const set = new Set();
  try {
    const result = await ctx.sessionController.list({}, new AbortController().signal);
    const items = Array.isArray(result?.items) ? result.items : [];
    for (const item of items) {
      if (item && item.running === true && typeof item.sessionId === 'string') set.add(item.sessionId);
    }
  } catch {
    /* running detection is best effort */
  }
  return set;
}
/**
 * The service that hands Host paths to the native desktop.
 *
 * DSH 0.3 moved this off the session controller onto its own `desktopFiles`
 * service (`canOpen`/`open`/`applications`); 0.2 exposed the same operations as
 * `sessionController.openWorkspacePath`. Look it up by name so one build works
 * on both.
 */
export function desktopFilesService(ctx) {
  if (typeof ctx.get !== 'function') return null;
  for (const serviceName of ['desktopFiles', 'workspaceFiles']) {
    let service;
    try {
      service = ctx.get(serviceName);
    } catch {
      service = undefined;
    }
    if (service && typeof service.open === 'function') return service;
  }
  return null;
}
/** Last resort: ask the platform's own file manager, straight from the Host process. */
export function openWithSystemFileManager(target, action) {
  const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args =
    process.platform === 'win32' && action === 'reveal'
      ? [`/select,${target}`]
      : process.platform === 'darwin' && action === 'reveal'
        ? ['-R', target]
        : [target];
  return new Promise<void>((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, { detached: true, stdio: 'ignore' });
    } catch (error) {
      reject(error);
      return;
    }
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}
/** Whether this deployment can hand a workspace folder to the native desktop. */
export function canOpenWorkspacePath(ctx) {
  const files = desktopFilesService(ctx);
  if (files) {
    if (typeof files.canOpen !== 'function') return true;
    try {
      return files.canOpen() === true;
    } catch {
      return false;
    }
  }
  const controller = ctx.sessionController;
  if (controller && typeof controller.openWorkspacePath === 'function') {
    if (typeof controller.canOpenWorkspacePath !== 'function') return true;
    try {
      return controller.canOpenWorkspacePath() === true;
    } catch {
      return false;
    }
  }
  return typeof spawn === 'function';
}
/** Open one workspace folder in the Host desktop file manager. */
export async function openWorkspacePath(ctx, payload) {
  const raw = typeof payload?.path === 'string' ? payload.path.trim() : '';
  if (!raw) throw fail('BAD_PATH', '缺少工作区路径。');
  const action = payload?.action === 'reveal' ? 'reveal' : 'open';
  const files = desktopFilesService(ctx);
  if (files) {
    try {
      const value = await files.open({ path: raw, action }, AbortSignal.timeout(15000));
      return { opened: value?.opened !== false, path: raw };
    } catch {
      /* service present but refused this path; fall through to the file manager */
    }
  }
  const controller = ctx.sessionController;
  if (controller && typeof controller.openWorkspacePath === 'function') {
    const value = await controller.openWorkspacePath({ path: raw }, AbortSignal.timeout(15000));
    return { opened: value?.opened === true, path: raw };
  }
  try {
    await openWithSystemFileManager(raw, action);
    return { opened: true, path: raw };
  } catch (error) {
    throw fail('OPEN_FAILED', `打开本地路径失败：${error?.message ?? String(error)}`);
  }
}
export function workspaceLabelFor(ctx, cwd) {
  if (!cwd) return '';
  try {
    const registry = ctx.workspaceRegistry;
    if (registry && typeof registry.resolveByPath === 'function') {
      const workspace = registry.resolveByPath(cwd);
      if (workspace && typeof workspace.title === 'string' && workspace.title) return workspace.title;
    }
  } catch {
    /* fall back to the folder name */
  }
  try {
    return path.basename(cwd);
  } catch {
    return '';
  }
}
