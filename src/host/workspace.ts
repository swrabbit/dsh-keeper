/**
 * 宿主侧工作区协作：会话挂载/卸载、运行态判断、路径打开。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { asRecord, errorMessage, fail } from './state.js';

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

/** 找出包含该会话的工作区；注册表不可用时返回 null。 */
export function workspaceContaining(ctx: DshHostCtx, sessionId: string): DshWorkspace | null {
  try {
    return ctx.workspaceRegistry.list().find((workspace) => workspace.sessionIds.includes(sessionId)) ?? null;
  } catch {
    return null;
  }
}

/** 把会话从它当前的工作区摘下来，返回该工作区 id；会话没挂在工作区时返回 null。 */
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

/**
 * 把会话挂到工作区：先按 id 取，再按路径找，都没有就用路径新建。
 * 三条路都走不通时报错。返回最终使用的工作区 id。
 */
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

/** 取当前运行中的会话 id 集合；控制器不可用或查询失败时返回空集（运行态只作展示用）。 */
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

/**
 * Absolute path of the platform's own file manager.
 *
 * Never spawn the bare command name here: on Windows `spawn` resolves through
 * PATH, and the Host process is often started by a launcher whose PATH has no
 * `C:\Windows` at all (so much as no `C:\Windows\System32`) — `explorer.exe`
 * then fails with ENOENT even though the exe obviously exists. `SystemRoot` is
 * a system-level variable and is the only reliable anchor.
 */
function systemFileManagerPath(): string {
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
    const explorer = path.join(root, 'explorer.exe');
    try {
      if (fs.existsSync(explorer)) return explorer;
    } catch {
      /* fall back to the bare name below */
    }
    return 'explorer.exe';
  }
  if (process.platform === 'darwin') {
    try {
      if (fs.existsSync('/usr/bin/open')) return '/usr/bin/open';
    } catch {
      /* fall back to the bare name below */
    }
    return 'open';
  }
  return 'xdg-open';
}

/** Last resort: ask the platform's own file manager, straight from the Host process. */
export function openWithSystemFileManager(target: string, action: OpenAction): Promise<void> {
  const command = systemFileManagerPath();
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
  /* No host service: the button is only meaningful if the exe really exists. */
  try {
    return fs.existsSync(systemFileManagerPath());
  } catch {
    return false;
  }
}

/** Open one workspace folder in the Host desktop file manager. */
export async function openWorkspacePath(ctx: DshHostCtx, payload: unknown): Promise<OpenPathResult> {
  const body = asRecord(payload);
  const raw = typeof body.path === 'string' ? body.path.trim() : '';
  if (!raw) throw fail('BAD_PATH', '缺少工作区路径。');
  const action: OpenAction = body.action === 'reveal' ? 'reveal' : 'open';
  let serviceError = '';
  const files = desktopFilesService(ctx);
  if (files) {
    try {
      const value = await files.open({ path: raw, action }, AbortSignal.timeout(15000));
      return { opened: value?.opened !== false, path: raw };
    } catch (error) {
      /* service present but refused this path; fall through to the file manager */
      serviceError = errorMessage(error, '未知错误');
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
    throw fail('OPEN_FAILED', serviceError ? `打开本地路径失败：${detail}（桌面服务返回：${serviceError}）` : `打开本地路径失败：${detail}`);
  }
}

/** 把工作目录翻成显示名：优先用注册表里的工作区标题，取不到就退回目录名。 */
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
