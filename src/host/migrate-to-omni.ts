/**
 * 0.5.3 一次性迁移器：把数据与安装从 `dsh-keeper` 迁到 `dsh-omni-keeper`。
 *
 * 顺序是硬要求：复制数据 → 安装新包 → 禁用旧条目 → 写标记。
 * HMR 开启时 `installBundle` 会立即激活新包，数据必须先到位，否则新包会先写出
 * 默认 `state.json`，让「只补不覆盖」跳过用户的真实设置。
 *
 * 旧标识一律不改：本文件只存在于 0.5.x，0.6.0 起整份删除。
 */
import fs from 'node:fs';
import path from 'node:path';
import { copyMissingTree, dataDir, storagesDir } from './paths.js';
import { appendDisabledPatch } from './patch.js';
import { asRecord, errorCode, errorMessage, fail } from './state.js';
import { debugLine } from './notify-queue.js';
import { NS } from '../shared/constants.js';

/** 迁移完成标记，写在旧数据目录内；存在即视为已迁移。 */
const MARKER = '.migrated-to-omni';

/** 新包名：不带版本号，由 npm 解析到 latest。 */
const TARGET_BUNDLE = 'dsh-omni-keeper';

/** 新包的数据目录名。 */
const TARGET_NS = 'dsh-omni-keeper';

/** 回收站元文件：复制时从旧名改成新名。 */
const LEGACY_TRASH_META = '.dsh-keeper-trash.json';
const TARGET_TRASH_META = '.dsh-omni-keeper-trash.json';

/** 迁移状态：界面据此决定显示提示条还是错误。 */
export type MigrationStatus = 'pending' | 'running' | 'done' | 'failed';

/** 一次迁移的进度快照，前端按 requestId 轮询。 */
export interface MigrationProgress {
  requestId: string;
  status: MigrationStatus;
  /** 当前步骤：starting / copy / install / disable / marker / restart / done。 */
  step: string;
  error?: { code: string; message: string };
  startedAt: number;
  finishedAt?: number;
}

/** 进程内进度表；宿主重启后清空，但标记文件仍在，界面读到 done。 */
const progress = new Map<string, MigrationProgress>();

/** 最近一次请求的 id：页面刷新后没有 requestId 时用它继续轮询。 */
let lastRequestId = '';

/** 同一时刻只允许一次迁移。 */
let running = false;

/* ------------------------------------------------------------------ state */

/** 标记文件路径。 */
function markerFile(): string {
  return path.join(dataDir(), MARKER);
}

/** 是否已经迁移过。 */
export function isMigrated(): boolean {
  try {
    return fs.existsSync(markerFile());
  } catch {
    return false;
  }
}

/** 最近一次进度；没有则返回 null。 */
function lastProgress(): MigrationProgress | null {
  return lastRequestId ? progress.get(lastRequestId) ?? null : null;
}

/** 迁移状态：优先看标记文件，其次看内存里的进行中/失败记录。 */
export function migrationState(): { status: MigrationStatus; progress: MigrationProgress | null } {
  const last = lastProgress();
  if (isMigrated()) return { status: 'done', progress: last };
  if (running) return { status: 'running', progress: last };
  if (last?.status === 'failed') return { status: 'failed', progress: last };
  return { status: 'pending', progress: last };
}

/** 按 requestId 取进度；id 为空时取最近一次。 */
export function migrationProgressOf(requestId: unknown): MigrationProgress | null {
  const id = typeof requestId === 'string' ? requestId.trim() : '';
  if (id) return progress.get(id) ?? null;
  return lastProgress();
}

/* ------------------------------------------------------------------- copy */

/**
 * 把旧数据目录复制到新目录，只补缺失文件，已有的一律不覆盖。
 * 回收站元文件在复制后改名，让新包能直接识别它的回收站。
 */
function copyData(): void {
  const from = dataDir();
  const to = path.join(storagesDir(), TARGET_NS);
  if (path.resolve(from) === path.resolve(to)) return;
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    if (name === MARKER) continue;
    copyMissingTree(path.join(from, name), path.join(to, name));
  }
  const oldMeta = path.join(to, LEGACY_TRASH_META);
  const newMeta = path.join(to, TARGET_TRASH_META);
  if (fs.existsSync(oldMeta) && !fs.existsSync(newMeta)) {
    try {
      fs.renameSync(oldMeta, newMeta);
    } catch {
      /* 改名失败不影响数据本身的可用性 */
    }
  }
}

/* ---------------------------------------------------------------- install */

/** 宿主插件管理器的写入面（与 plugins-actions 的声明保持一致）。 */
interface InstallManager {
  installBundle?(spec: string, options: Record<string, unknown>): Promise<unknown>;
}

/** 安装结果：生效方式与失败信息。 */
export interface InstallOutcome {
  /** 宿主返回的 application；缺失时为空串。 */
  application: string;
  /** 是否什么都没变（已装过同版本）。 */
  unchanged: boolean;
  error?: { code: string; message: string };
}

/**
 * 安装新包。spec 不带版本号，交给 npm 解析到 latest。
 * 老宿主没有 installBundle 时抛 `PLUGIN_MANAGER_UNAVAILABLE`，由调用方降级为手动安装提示。
 */
async function installTarget(ctx: DshHostCtx): Promise<InstallOutcome> {
  const manager = asRecord(typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined) as InstallManager;
  const installBundle = manager.installBundle;
  if (typeof installBundle !== 'function') {
    throw fail('PLUGIN_MANAGER_UNAVAILABLE', '当前 DSH 没有提供插件安装服务，请手动安装 dsh-omni-keeper。');
  }
  const result = asRecord(
    await installBundle.call(manager, TARGET_BUNDLE, { enabled: true, saveExact: true }),
  );
  const application = typeof result.application === 'string' ? result.application : '';
  const error = asRecord(result.error);
  return {
    application,
    unchanged: result.changed === false,
    error: error.message || error.code
      ? {
          code: typeof error.code === 'string' ? error.code : 'INSTALL_FAILED',
          message: typeof error.message === 'string' ? error.message : '安装 dsh-omni-keeper 失败。',
        }
      : undefined,
  };
}

/* -------------------------------------------------------------------- run */

/** 写诊断日志，失败不影响迁移本身。 */
function log(ctx: DshHostCtx, tag: string, data?: unknown): void {
  try {
    debugLine(ctx, tag, data);
  } catch {
    /* 诊断日志只作尽力记录 */
  }
}

/** 执行一次迁移，全程更新进度表。 */
async function runMigration(ctx: DshHostCtx, requestId: string): Promise<void> {
  const item = progress.get(requestId);
  if (!item) {
    running = false;
    return;
  }
  const startedAt = Date.now();
  try {
    item.step = 'copy';
    copyData();
    log(ctx, 'migration', { step: 'copy', ms: Date.now() - startedAt });

    item.step = 'install';
    const outcome = await installTarget(ctx);
    if (outcome.error) throw fail(outcome.error.code, outcome.error.message);
    log(ctx, 'migration', { step: 'install', application: outcome.application, unchanged: outcome.unchanged });

    item.step = 'disable';
    appendDisabledPatch(NS);

    item.step = 'marker';
    fs.mkdirSync(path.dirname(markerFile()), { recursive: true });
    fs.writeFileSync(markerFile(), `${new Date().toISOString()} ${requestId}\n`, 'utf8');

    item.step = 'restart';
    item.status = 'done';
    item.finishedAt = Date.now();
    log(ctx, 'migration', { step: 'done', totalMs: item.finishedAt - startedAt });
  } catch (error) {
    item.status = 'failed';
    item.step = 'failed';
    item.error = {
      code: errorCode(error, 'MIGRATION_FAILED'),
      message: errorMessage(error, '迁移失败，旧版本仍可正常使用。'),
    };
    item.finishedAt = Date.now();
    log(ctx, 'migration', { step: 'failed', code: item.error.code });
  } finally {
    running = false;
  }
}

/** 启动迁移；已在跑则返回当前进度，已完成则直接给 done。 */
export function startMigration(ctx: DshHostCtx): MigrationProgress {
  const current = lastProgress();
  if (isMigrated()) {
    return current ?? {
      requestId: 'done',
      status: 'done',
      step: 'done',
      startedAt: Date.now(),
      finishedAt: Date.now(),
    };
  }
  if (running && current) return current;

  const requestId = `mig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const item: MigrationProgress = {
    requestId,
    status: 'running',
    step: 'starting',
    startedAt: Date.now(),
  };
  progress.set(requestId, item);
  lastRequestId = requestId;
  running = true;
  void runMigration(ctx, requestId);
  return item;
}
