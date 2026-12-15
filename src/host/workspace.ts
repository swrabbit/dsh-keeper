/**
 * 宿主侧工作区协作：会话挂载/卸载、运行态判断、路径打开。
 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { asRecord, fail } from './state.js';

/** 打开路径的两种动作：直接打开目录，或在文件管理器里选中它。 */
export type OpenAction = 'open' | 'reveal';

/** 路径打开结果：`opened` 表示宿主是否确认已经交给文件管理器。 */
export interface OpenPathResult {
  opened: boolean;
  path: string;
}

/** 已确认可用的桌面文件服务（`open` 一定存在）。 */
type DesktopFilesReady = DshDesktopFiles & { open: NonNullable<DshDesktopFiles['open']> };

/* --------------------------------------------------------------- registry */

export function workspaceContaining(ctx: DshHostCtx, sessionId: string): DshWorkspace | null {
  try {
    return ctx.workspaceRegistry.list().find((workspace) => workspace.sessionIds.includes(sessionId)) ?? null;
  } catch {
    return null;
  }
}
export async function detachSession(ctx: DshHostCtx, sessionId: string): Promise<string | null> {
  const workspace = workspaceContaining(ctx, sessionId);
  if (!workspace) return null;
  try {
    await workspace.detachSession(sessionId);
    return workspace.id;
  } catch {
    return null;
  }
}
export async function attachSession(
  ctx: DshHostCtx,
  sessionId: string,
  workspaceId: string | null | undefined,
  workspacePath: string | null | undefined,
  workspaceTitle: string | null | undefined,
): Promise<string> {
  let workspace: DshWorkspace | null = null;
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

export async function runningSet(ctx: DshHostCtx): Promise<Set<string>> {
  const set = new Set<string>();
  try {
    const controller = ctx.sessionController;
    if (!controller) return set;
    const result = await controller.list({}, new AbortController().signal);
    const items = Array.isArray(result?.items) ? result.items : [];
    for (const item of items) {
      const row = asRecord(item);
      if (row.running === true && typeof row.sessionId === 'string') set.add(row.sessionId);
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
export function desktopFilesService(ctx: DshHostCtx): DesktopFilesReady | null {
  if (typeof ctx.get !== 'function') return null;
  for (const serviceName of ['desktopFiles', 'workspaceFiles']) {
    let service: unknown;
    try {
      service = ctx.get(serviceName);
    } catch {
      service = undefined;
    }
    if (service && typeof (service as { open?: unknown }).open === 'function') return service as DesktopFilesReady;
  }
  return null;
}
/** Last resort: ask the platform's own file manager, straight from the Host process. */
export function openWithSystemFileManager(target: string, action: OpenAction): Promise<void> {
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
export function canOpenWorkspacePath(ctx: DshHostCtx): boolean {
  const files = desktopFilesService(ctx);
  if (files) {
    const canOpen = files.canOpen;
    if (typeof canOpen !== 'function') return true;
    try {
      return canOpen.call(files) === true;
    } catch {
      return false;
    }
  }
  const controller = ctx.sessionController;
  if (controller && typeof controller.openWorkspacePath === 'function') {
    const canOpen = controller.canOpenWorkspacePath;
    if (typeof canOpen !== 'function') return true;
    try {
      return canOpen.call(controller) === true;
    } catch {
      return false;
    }
  }
  return typeof spawn === 'function';
}
/** Open one workspace folder in the Host desktop file manager. */
export async function openWorkspacePath(ctx: DshHostCtx, payload: unknown): Promise<OpenPathResult> {
  const body = asRecord(payload);
  const raw = typeof body.path === 'string' ? body.path.trim() : '';
  if (!raw) throw fail('BAD_PATH', '缺少工作区路径。');
  const action: OpenAction = body.action === 'reveal' ? 'reveal' : 'open';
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
  const opener = controller?.openWorkspacePath;
  if (controller && typeof opener === 'function') {
    const value = await opener.call(controller, { path: raw }, AbortSignal.timeout(15000));
    return { opened: value?.opened === true, path: raw };
  }
  try {
    await openWithSystemFileManager(raw, action);
    return { opened: true, path: raw };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw fail('OPEN_FAILED', `打开本地路径失败：${detail}`);
  }
}
export function workspaceLabelFor(ctx: DshHostCtx, cwd: string | null | undefined): string {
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
