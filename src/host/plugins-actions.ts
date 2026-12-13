/**
 * 宿主侧插件操作：启用/禁用、卸载、补丁节点 override。
 */
import { inventoryCache, scopeCache } from './plugins-inventory.js';
import { enableDisabledPatch, isSelfEntryId, readDisabledPatches } from './patch.js';
import { fail } from './state.js';
import { SELF_BUNDLES } from '../shared/constants.js';

/** Enable or disable one Loader entry through the profile plugin manager. */
export async function setPluginEnabled(ctx, payload) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.setPluginEnabled !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持启用/禁用插件。');
  }
  const entryId = typeof payload?.entryId === 'string' ? payload.entryId : '';
  if (!entryId) throw fail('BAD_ENTRY_ID', '缺少插件入口 id。');
  if (isSelfEntryId(entryId)) throw fail('PROTECTED', 'DSH 管家自身不能被禁用。');
  const enabled = payload?.enabled === true;
  const result = await manager.setPluginEnabled(entryId, enabled);
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result?.changed === true,
    enabled,
    application: typeof result?.application === 'string' ? result.application : null,
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    error: result?.error ?? null,
  };
}
/** Uninstall one profile-owned bundle through the profile plugin manager. */
export async function uninstallPlugin(ctx, payload) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.removeBundle !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持卸载插件。');
  }
  const name = typeof payload?.bundle === 'string' ? payload.bundle.trim() : '';
  if (!name) throw fail('BAD_BUNDLE', '缺少插件包名。');
  if (payload?.confirm !== true) throw fail('CONFIRM_REQUIRED', '卸载操作需要二次确认。');
  if (SELF_BUNDLES.has(name)) throw fail('PROTECTED', '不能卸载 DSH 管家自身。');
  let bundle = null;
  try {
    const bundles = await manager.listBundles();
    bundle = (Array.isArray(bundles) ? bundles : []).find((entry) => entry && entry.name === name) ?? null;
  } catch {
    bundle = null;
  }
  if (!bundle) throw fail('NOT_FOUND', '找不到该插件包。');
  if (bundle.removable !== true) throw fail('NOT_REMOVABLE', '该插件不能被卸载。');
  const result = await manager.removeBundle(name);
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result?.changed === true,
    application: typeof result?.application === 'string' ? result.application : null,
    bundle: name,
    version: typeof bundle.version === 'string' ? bundle.version : null,
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    error: result?.error ?? null,
  };
}
/**
 * Re-enable a row this profile disabled through a pure patch override. The
 * Loader drops disabled rows from listPlugins(), so pluginManager has no row to
 * address any more; removing our own `disabled: true` override is the only
 * recovery path, and the Loader only reads the patch at startup.
 */
export async function enablePluginOverride(ctx, payload) {
  const patchId = typeof payload?.patchId === 'string' ? payload.patchId.trim() : '';
  if (!patchId) throw fail('BAD_PATCH_ID', '缺少需要恢复的插件行 id。');
  if (isSelfEntryId(patchId)) throw fail('PROTECTED', 'DSH 管家自身不能被修改。');
  const known = readDisabledPatches().some((row) => row.id === patchId);
  if (!known) throw fail('NOT_FOUND', '找不到该插件的禁用记录，请在「设置 → 插件」中手动启用。');
  if (!enableDisabledPatch(patchId)) throw fail('WRITE_FAILED', '无法更新 profile 补丁文件，请手动启用该插件。');
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return { changed: true, patchId, application: 'restart-required' };
}
