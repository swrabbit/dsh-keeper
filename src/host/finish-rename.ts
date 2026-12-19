/**
 * 0.6.0 首启收尾：卸载旧包、清掉旧条目的禁用覆盖与市场缓存里的旧引用。
 *
 * 迁移的顺序在 0.5.3 的迁移器里已经做完（复制数据 → 装新包 → 禁用旧条目），
 * 这里只把剩下的收尾做干净；任何一步失败都只记诊断日志，不让新版本起不来。
 */
import fs from 'node:fs';
import path from 'node:path';
import { NS } from '../shared/constants.js';
import { debugLine } from './notify-queue.js';
import { enableDisabledPatch } from './patch.js';
import { dataDir, dshHome } from './paths.js';
import { asRecord } from './state.js';

/** 收尾完成的标记，写在数据目录里；存在即视为收尾已做过。 */
const DONE_MARKER = '.rename-to-omni-done';

/** 需要在收尾时卸掉的旧包名。 */
const OLD_BUNDLES = ['dsh-keeper-plugin', 'dsh-keeper'];

/** 收尾状态：给诊断日志用的结构化描述。 */
interface FinishReport {
  removed: string[];
  failed: string[];
  patchCleared: boolean;
  marketCleaned: boolean;
}

/** profile 插件管理器里本次收尾用到的两个方法。 */
interface BundleManager {
  removeBundle?: (name: string) => Promise<unknown>;
  listBundles?: () => Promise<unknown>;
}

/** 卸载仍在清单里的旧包；失败只记日志。 */
async function removeOldBundles(ctx: DshHostCtx, report: FinishReport): Promise<void> {
  const manager = (typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined) as
    | Partial<BundleManager>
    | undefined;
  if (!manager || typeof manager.removeBundle !== 'function') return;
  let installed: string[] = [];
  try {
    const list = typeof manager.listBundles === 'function' ? await manager.listBundles() : [];
    installed = (Array.isArray(list) ? list : [])
      .map(asRecord)
      .map((entry) => (typeof entry.name === 'string' ? entry.name : ''))
      .filter((name) => name.length > 0);
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'list-bundles-failed', error: String(error) });
    return;
  }
  for (const name of OLD_BUNDLES) {
    if (!installed.includes(name)) continue;
    try {
      await manager.removeBundle(name);
      report.removed.push(name);
      debugLine(ctx, 'rename', { step: 'removed-bundle', name });
    } catch (error) {
      report.failed.push(name);
      debugLine(ctx, 'rename', { step: 'remove-bundle-failed', name, error: String(error) });
    }
  }
}

/** 递归删掉市场缓存里指向旧名的条目，形状不认识就原样保留。 */
function pruneMarketValue(value: unknown, names: Set<string>, depth = 0): { value: unknown; changed: boolean } {
  if (depth > 6) return { value, changed: false };
  if (Array.isArray(value)) {
    let changed = false;
    const next: unknown[] = [];
    for (const item of value) {
      const row = asRecord(item);
      const label = [row.name, row.bundle, row.id].find((field): field is string => typeof field === 'string');
      if (label && names.has(label)) {
        changed = true;
        continue;
      }
      const pruned = pruneMarketValue(item, names, depth + 1);
      changed = changed || pruned.changed;
      next.push(pruned.value);
    }
    return { value: next, changed };
  }
  if (value && typeof value === 'object') {
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const pruned = pruneMarketValue(item, names, depth + 1);
      changed = changed || pruned.changed;
      next[key] = pruned.value;
    }
    return { value: next, changed };
  }
  return { value, changed: false };
}

/** 清掉市场缓存里的旧包条目；文件不存在或不是 JSON 时跳过。 */
function cleanMarketState(ctx: DshHostCtx, report: FinishReport): void {
  const file = path.join(dshHome(), '.dsh-market', 'state.json');
  if (!fs.existsSync(file)) return;
  try {
    const before = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    const pruned = pruneMarketValue(before, new Set(OLD_BUNDLES));
    if (!pruned.changed) return;
    fs.writeFileSync(file, JSON.stringify(pruned.value), 'utf8');
    report.marketCleaned = true;
    debugLine(ctx, 'rename', { step: 'market-state-cleaned', file });
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'market-state-failed', error: String(error) });
  }
}

/** 清掉 `- id: dsh-keeper` 的禁用覆盖，让新条目不再被旧规则挡住。 */
function clearOldPatch(ctx: DshHostCtx, report: FinishReport): void {
  try {
    for (const name of OLD_BUNDLES) {
      if (enableDisabledPatch(name)) {
        report.patchCleared = true;
        debugLine(ctx, 'rename', { step: 'patch-cleared', name });
      }
    }
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'patch-clear-failed', error: String(error) });
  }
}

/**
 * 执行首启收尾：已做过就直接返回，否则异步跑完再写标记。
 * @param ctx 宿主上下文，用来取插件管理器。
 */
export function finishRename(ctx: DshHostCtx): void {
  let marker = '';
  try {
    marker = path.join(dataDir(), DONE_MARKER);
    if (fs.existsSync(marker)) return;
  } catch (error) {
    debugLine(ctx, 'rename', { step: 'marker-check-failed', error: String(error) });
    return;
  }
  const report: FinishReport = { removed: [], failed: [], patchCleared: false, marketCleaned: false };
  void (async () => {
    await removeOldBundles(ctx, report);
    clearOldPatch(ctx, report);
    cleanMarketState(ctx, report);
    try {
      fs.writeFileSync(marker, `${new Date().toISOString()}\n`, 'utf8');
    } catch (error) {
      debugLine(ctx, 'rename', { step: 'marker-write-failed', error: String(error) });
    }
    debugLine(ctx, 'rename', { step: 'done', ns: NS, ...report });
  })();
}
