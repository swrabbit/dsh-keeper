/**
 * 宿主侧插件操作：启用/禁用、卸载、补丁节点 override。
 */
import { inventoryCache, readPluginInventory, scopeCache } from './plugins-inventory.js';
import { enableDisabledPatch, isSelfEntryId, readDisabledPatches } from './patch.js';
import { asRecord, fail } from './state.js';
import { SELF_BUNDLES } from '../shared/constants.js';

/** profile 插件管理器的写入面（读取面在 `plugins-inventory.ts`）。 */
interface PluginManagerActions {
  setPluginEnabled(entryId: string, enabled: boolean): Promise<unknown>;
  removeBundle(name: string): Promise<unknown>;
  listBundles(): Promise<unknown>;
}

/** 启用/禁用的结果：`application` 为宿主返回的生效方式（例如需重启）。 */
interface PluginToggleResult {
  changed: boolean;
  enabled: boolean;
  application: string | null;
  warnings: unknown[];
  error: unknown;
}

/** 卸载结果：带上被卸载包的版本，便于界面回显。 */
interface PluginUninstallResult {
  changed: boolean;
  application: string | null;
  bundle: string;
  version: string | null;
  warnings: unknown[];
  error: unknown;
}

/** 通过 profile 插件管理器启用或禁用一个 Loader 入口。 */
export async function setPluginEnabled(ctx: DshHostCtx, payload: unknown): Promise<PluginToggleResult> {
  const body = asRecord(payload);
  const manager = (typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined) as
    | Partial<PluginManagerActions>
    | undefined;
  if (!manager || typeof manager.setPluginEnabled !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持启用/禁用插件。');
  }
  const entryId = typeof body.entryId === 'string' ? body.entryId : '';
  if (!entryId) throw fail('BAD_ENTRY_ID', '缺少插件入口 id。');
  if (isSelfEntryId(entryId)) throw fail('PROTECTED', 'DSH 管家自身不能被禁用。');
  /*
   * 宿主给的入口 id 可能是复合形态（如 `<bundle>:<entry>` 或带来源前缀），
   * 只比对字符串会漏判；这里再按清单里该入口所属的包名兜一层。
   */
  const inventory = await readPluginInventory(ctx).catch(() => null);
  const target = (inventory?.items ?? []).find((item) => item.entryId === entryId);
  if (target && typeof target.bundle === 'string' && SELF_BUNDLES.has(target.bundle)) {
    throw fail('PROTECTED', 'DSH 管家自身不能被禁用。');
  }
  const enabled = body.enabled === true;
  const result = asRecord(await manager.setPluginEnabled(entryId, enabled));
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result.changed === true,
    enabled,
    application: typeof result.application === 'string' ? result.application : null,
    warnings: Array.isArray(result.warnings) ? (result.warnings as unknown[]) : [],
    error: result.error ?? null,
  };
}

/** 通过 profile 插件管理器卸载一个归 profile 所有的 bundle。 */
export async function uninstallPlugin(ctx: DshHostCtx, payload: unknown): Promise<PluginUninstallResult> {
  const body = asRecord(payload);
  const manager = (typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined) as
    | Partial<PluginManagerActions>
    | undefined;
  if (!manager || typeof manager.removeBundle !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持卸载插件。');
  }
  const name = typeof body.bundle === 'string' ? body.bundle.trim() : '';
  if (!name) throw fail('BAD_BUNDLE', '缺少插件包名。');
  if (body.confirm !== true) throw fail('CONFIRM_REQUIRED', '卸载操作需要二次确认。');
  if (SELF_BUNDLES.has(name)) throw fail('PROTECTED', '不能卸载 DSH 管家自身。');
  let bundle: Record<string, unknown> | null = null;
  try {
    if (typeof manager.listBundles === 'function') {
      const bundles = await manager.listBundles();
      bundle = (Array.isArray(bundles) ? bundles : []).map(asRecord).find((entry) => entry.name === name) ?? null;
    }
  } catch {
    bundle = null;
  }
  if (!bundle) throw fail('NOT_FOUND', '找不到该插件包。');
  if (bundle.removable !== true) throw fail('NOT_REMOVABLE', '该插件不能被卸载。');
  const result = asRecord(await manager.removeBundle(name));
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result.changed === true,
    application: typeof result.application === 'string' ? result.application : null,
    bundle: name,
    version: typeof bundle.version === 'string' ? bundle.version : null,
    warnings: Array.isArray(result.warnings) ? (result.warnings as unknown[]) : [],
    error: result.error ?? null,
  };
}

/**
* 重新启用本 profile 通过纯 patch 覆盖禁用的行。Loader 会把禁用行从
* listPlugins() 里摘掉，pluginManager 已经没有行可操作；删掉我们自己写的
* `disabled: true` 覆盖是唯一恢复途径，且 Loader 只在启动时读 patch。
*/
export async function enablePluginOverride(ctx: DshHostCtx, payload: unknown): Promise<{ changed: true; patchId: string; application: 'restart-required' }> {
  const rawPatchId = asRecord(payload).patchId;
  const patchId = typeof rawPatchId === 'string' ? rawPatchId.trim() : '';
  if (!patchId) throw fail('BAD_PATCH_ID', '缺少需要恢复的插件行 id。');
  if (isSelfEntryId(patchId)) throw fail('PROTECTED', 'DSH 管家自身不能被修改。');
  const known = readDisabledPatches().some((row) => row.id === patchId);
  if (!known) throw fail('NOT_FOUND', '找不到该插件的禁用记录，请在「设置 → 插件」中手动启用。');
  if (!enableDisabledPatch(patchId)) throw fail('WRITE_FAILED', '无法更新 profile 补丁文件，请手动启用该插件。');
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return { changed: true, patchId, application: 'restart-required' };
}
