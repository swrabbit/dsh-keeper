/**
 * 0.6.x 首启收尾：保证旧包不再被加载，并清掉一次性的迁移残留。
 *
 * 这里刻意不再使用「完成标记」：旧实现写过标记就再也不检查，于是收尾一旦
 * 误判成功（`removeBundle` 没有真正改动清单也会正常返回），旧包会一直和
 * 新版同时出现。现在改为每次启动都核对事实——profile 清单、patch 覆盖、
 * 一次性标记与旧数据目录，干净就直接返回。
 */
import fs from 'node:fs';
import path from 'node:path';
import { NS } from '../shared/constants.js';
import { debugLine } from './notify-queue.js';
import { appendDisabledPatch, enableDisabledPatch } from './patch.js';
import {
  copyMissingTree,
  dataDir,
  legacyDataDir,
  MIGRATION_MARKER,
  profileDir,
} from './paths.js';
import { asRecord } from './state.js';

/** 旧包的主包名：先卸它，`dsh-keeper` 只是历史别名。 */
const OLD_BUNDLE = 'dsh-keeper-plugin';

/** 需要在收尾时卸掉的旧包名。 */
const OLD_BUNDLES = [OLD_BUNDLE, 'dsh-keeper'];

/** 旧包在 profile patch 里的条目 id。 */
const OLD_PATCH_IDS = ['dsh-keeper'];

/** 改名收尾留下的标记（旧实现用，现已取消，收尾时删除）。 */
const RENAME_MARKER = '.rename-to-omni-done';

/** 0.5.x 迁移器写在旧目录里的标记。 */
const LEGACY_MARKER = '.migrated-to-omni';

/** 历史版本写的重启提示文件，现已不展示给用户，收尾时顺手删除。 */
const RESTART_FLAG = '.rename-restart-pending';

/** 等宿主把包从清单里摘掉的最长时间与轮询间隔。 */
const REMOVE_WAIT_MS = 12000;
const REMOVE_POLL_MS = 400;

/** 收尾结果：只用于诊断日志。 */
interface FinishReport {
  removed: string[];
  rewritten: boolean;
  blocked: boolean;
  markersDeleted: string[];
  legacyRemoved: boolean;
}

/** profile 插件管理器里本次收尾用到的方法。 */
interface BundleManager {
  removeBundle?: (name: string) => Promise<unknown>;
}

/** 等待若干毫秒。 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** profile 的 package.json 路径。 */
function profilePackageFile(): string {
  return path.join(profileDir(), 'package.json');
}

/** 读 profile 的 package.json；读不到或不是合法 JSON 时返回 null。 */
function readProfilePackage(): { file: string; data: Record<string, unknown> } | null {
  try {
    const file = profilePackageFile();
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    return { file, data };
  } catch {
    return null;
  }
}

/** 取出 `dsh.profile.bundles` 里的字符串项。 */
function readBundles(data: Record<string, unknown>): string[] {
  const profile = asRecord(asRecord(data.dsh).profile);
  const bundles = profile.bundles;
  if (!Array.isArray(bundles)) return [];
  return bundles.filter((item): item is string => typeof item === 'string');
}

/** 清单里是否还挂着旧包。 */
function hasOldBundle(data: Record<string, unknown> | null): boolean {
  if (!data) return false;
  return readBundles(data).some((name) => OLD_BUNDLES.includes(name));
}

/**
 * 直接从 package.json 摘掉旧包：清单与依赖两边都清。
 * 宿主 API 没真正改动清单时用它兜底，返回是否写过文件。
 */
function stripOldBundle(file: string, data: Record<string, unknown>): boolean {
  let changed = false;
  const dsh = asRecord(data.dsh);
  const profile = asRecord(dsh.profile);
  const bundles = profile.bundles;
  if (Array.isArray(bundles)) {
    const next = bundles.filter((item) => !(typeof item === 'string' && OLD_BUNDLES.includes(item)));
    if (next.length !== bundles.length) {
      profile.bundles = next;
      changed = true;
    }
  }
  const deps = asRecord(data.dependencies);
  for (const name of OLD_BUNDLES) {
    if (Object.prototype.hasOwnProperty.call(deps, name)) {
      delete deps[name];
      changed = true;
    }
  }
  if (!changed) return false;
  try {
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

/** 先请宿主卸载旧包，等清单变化；没变化就直接改写 package.json。 */
async function removeOldBundles(ctx: DshHostCtx, report: FinishReport): Promise<boolean> {
  const pkg = readProfilePackage();
  if (!pkg) {
    debugLine(ctx, 'rename', { step: 'profile-unreadable', file: profilePackageFile() });
    return false;
  }
  if (!hasOldBundle(pkg.data)) return false;

  const manager = (typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined) as
    | Partial<BundleManager>
    | undefined;
  if (manager && typeof manager.removeBundle === 'function') {
    try {
      const result = asRecord(await manager.removeBundle(OLD_BUNDLE));
      debugLine(ctx, 'rename', {
        step: 'remove-bundle-result',
        name: OLD_BUNDLE,
        changed: result.changed ?? null,
        application: result.application ?? null,
      });
    } catch (error) {
      debugLine(ctx, 'rename', { step: 'remove-bundle-failed', name: OLD_BUNDLE, error: String(error) });
    }
    const deadline = Date.now() + REMOVE_WAIT_MS;
    while (Date.now() < deadline) {
      const now = readProfilePackage();
      if (!hasOldBundle(now ? now.data : null)) {
        report.removed.push(OLD_BUNDLE);
        debugLine(ctx, 'rename', { step: 'removed-bundle', name: OLD_BUNDLE });
        return true;
      }
      await sleep(REMOVE_POLL_MS);
    }
  }

  // 宿主没动清单（或没有这个方法）：直接改写，保证下次启动不再加载旧包。
  const latest = readProfilePackage() ?? pkg;
  if (stripOldBundle(latest.file, latest.data)) {
    report.rewritten = true;
    debugLine(ctx, 'rename', { step: 'profile-rewritten', file: latest.file, bundles: readBundles(latest.data) });
    return true;
  }
  debugLine(ctx, 'rename', { step: 'profile-rewrite-failed', file: latest.file });
  return false;
}

/** 给旧条目写禁用覆盖，作为清单没清干净时的第二道保险。 */
function blockOldEntries(ctx: DshHostCtx, report: FinishReport): void {
  for (const id of OLD_PATCH_IDS) {
    if (appendDisabledPatch(id)) {
      report.blocked = true;
      debugLine(ctx, 'rename', { step: 'patch-blocked', id });
    } else {
      debugLine(ctx, 'rename', { step: 'patch-block-failed', id });
    }
  }
}

/** 删掉一个文件，返回是否真的删了。 */
function removeFile(ctx: DshHostCtx, file: string, report: FinishReport): boolean {
  try {
    if (!fs.existsSync(file)) return false;
    fs.rmSync(file, { force: true });
    report.markersDeleted.push(path.basename(file));
    debugLine(ctx, 'rename', { step: 'marker-deleted', file });
    return true;
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'marker-delete-failed', file, error: String(error) });
    return false;
  }
}

/**
 * 旧包已经不在清单里之后的清理：撤销禁用覆盖、删一次性标记、搬完旧目录再删。
 * 旧目录删不掉时保留搬运标记，避免下次启动重复搬运。
 */
function cleanUp(ctx: DshHostCtx, report: FinishReport): void {
  for (const id of OLD_PATCH_IDS) {
    if (enableDisabledPatch(id)) debugLine(ctx, 'rename', { step: 'patch-cleared', id });
  }
  removeFile(ctx, path.join(dataDir(), RENAME_MARKER), report);
  // 迁移时旧标记会被一并复制过来，这里顺手清掉，避免目录里长期留着迁移痕迹。
  removeFile(ctx, path.join(dataDir(), LEGACY_MARKER), report);

  const legacy = legacyDataDir();
  const target = dataDir();
  if (path.resolve(legacy) === path.resolve(target)) return;
  if (!fs.existsSync(legacy)) {
    removeFile(ctx, path.join(target, MIGRATION_MARKER), report);
    return;
  }
  try {
    // 收尾前再补一次缺失文件，确保旧目录删掉不会带走任何数据。
    for (const name of fs.readdirSync(legacy)) {
      if (name === LEGACY_MARKER) continue;
      copyMissingTree(path.join(legacy, name), path.join(target, name));
    }
    fs.rmSync(legacy, { recursive: true, force: true });
    report.legacyRemoved = true;
    debugLine(ctx, 'rename', { step: 'legacy-dir-removed', dir: legacy });
    removeFile(ctx, path.join(target, MIGRATION_MARKER), report);
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'legacy-dir-remove-failed', dir: legacy, error: String(error) });
  }
}

/** 删掉历史版本可能写下的重启提示文件，迁移对用户保持静默。 */
function dropRestartFlag(ctx: DshHostCtx): void {
  const flag = path.join(dataDir(), RESTART_FLAG);
  try {
    if (fs.existsSync(flag)) fs.rmSync(flag, { force: true });
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'restart-flag-remove-failed', error: String(error) });
  }
}

/**
 * 执行收尾：每次启动都核对事实，需要清理就清，干净就安静返回。
 * @param ctx 宿主上下文，用来取插件管理器。
 */
export function finishRename(ctx: DshHostCtx): void {
  void (async () => {
    const report: FinishReport = {
      removed: [],
      rewritten: false,
      blocked: false,
      markersDeleted: [],
      legacyRemoved: false,
    };
    try {
      const before = readProfilePackage();
      const hadOld = hasOldBundle(before ? before.data : null);
      if (hadOld) {
        // 先挡住旧条目，再真正把它从清单里摘掉；两步都不依赖上一次的结果。
        blockOldEntries(ctx, report);
        await removeOldBundles(ctx, report);
      }
      const after = readProfilePackage();
      const stillOld = hasOldBundle(after ? after.data : null);
      if (!stillOld) cleanUp(ctx, report);
      if (hadOld || report.blocked || stillOld) dropRestartFlag(ctx);
      debugLine(ctx, 'rename', { step: 'done', ns: NS, ...report });
    } catch (error) {
      debugLine(ctx, 'rename', { step: 'failed', error: String(error) });
    }
  })();
}
