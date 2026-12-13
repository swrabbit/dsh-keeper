/**
 * 宿主侧插件清单：读取已装插件、作用域分组、名称本地化。
 */
import { BUILTIN_TITLES_ZH, CJK_TEXT } from './constants.js';
import { readDisabledPatches } from './patch.js';

/* --------------------------------------------------------- plugin inventory */

export const inventoryCache = { at: 0, value: null };
export const INVENTORY_TTL = 30_000;
export function normalizeModuleName(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}
/** `@deepseek-ai/cordis-plugin-timer` → `timer`；`@deepseek-ai/dsh-llm` → `llm`。 */
export function shortModuleName(value) {
  let name = String(value ?? '').trim();
  if (!name) return '';
  if (name.startsWith('@')) {
    const slash = name.indexOf('/');
    if (slash !== -1) name = name.slice(slash + 1);
  }
  return name.replace(/^cordis-plugin-/, '').replace(/^dsh-/, '');
}
/** 取本地化标题：`language` 只是调用方的偏好，缺省时按默认顺序取。 */
export function pickLocalized(value, language?) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value !== 'object') return null;
  const pick = (key) =>
    key && typeof value[key] === 'string' && value[key] !== '' ? value[key] : null;
  if (language) {
    const base = String(language).split('-')[0];
    const direct = pick(language) ?? pick(base) ?? pick(base.toLowerCase());
    if (direct) return direct;
  }
  return (
    pick('en') ??
    Object.values(value).find((entry) => typeof entry === 'string' && entry !== '') ??
    null
  );
}
export function pickChinese(value) {
  if (!value) return null;
  if (typeof value === 'string') return CJK_TEXT.test(value) ? value : null;
  if (typeof value !== 'object') return null;
  for (const key of ['zh', 'zh-CN', 'zh-Hans', 'zh-Hant', 'zh-TW']) {
    const text = value[key];
    if (typeof text === 'string' && text !== '') return text;
  }
  const first = Object.values(value).find(
    (entry) => typeof entry === 'string' && entry !== '' && CJK_TEXT.test(entry),
  );
  return typeof first === 'string' ? first : null;
}
export function builtinTitleZh(moduleName) {
  if (typeof moduleName !== 'string' || moduleName === '') return null;
  return (
    BUILTIN_TITLES_ZH[moduleName] ??
    BUILTIN_TITLES_ZH[moduleName.toLowerCase()] ??
    (moduleName.startsWith('cordis:')
      ? BUILTIN_TITLES_ZH['cordis:' + moduleName.slice('cordis:'.length)]
      : null) ??
    null
  );
}
export function uniqueSuffixTitle(index, key) {
  if (!key || key.length < 3) return null;
  const matches = new Map();
  for (const row of index) {
    if (!row.zh || row.norm === key) continue;
    if (!row.norm.endsWith(key) && !key.endsWith(row.norm)) continue;
    if (!matches.has(row.zh)) matches.set(row.zh, row.en ?? null);
  }
  if (matches.size !== 1) return null;
  const [zh, en] = [...matches.entries()][0];
  return { zh, en };
}
/**
 * Read the host plugin inventory and join it with the profile's bundle rows so
 * the panel page can show versions, origins and load state next to each entry.
 * Read-only: nothing here changes enablement.
 */
export async function readPluginInventory(ctx) {
  const now = Date.now();
  if (inventoryCache.value && now - inventoryCache.at < INVENTORY_TTL) return inventoryCache.value;
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.listPlugins !== 'function') {
    const unsupported = { supported: false, reason: 'manager-missing', items: [] };
    inventoryCache.at = now;
    inventoryCache.value = unsupported;
    return unsupported;
  }
  let plugins = [];
  let bundles = [];
  let failure = null;
  try {
    plugins = await manager.listPlugins();
  } catch (error) {
    plugins = [];
    failure = error instanceof Error ? error.message : String(error);
  }
  try {
    if (typeof manager.listBundles === 'function') bundles = await manager.listBundles();
  } catch (error) {
    bundles = [];
    if (!failure) failure = error instanceof Error ? error.message : String(error);
  }
  const byModule = new Map();
  const rowsByRowId = new Map();
  const suffixIndex = [];
  for (const bundle of Array.isArray(bundles) ? bundles : []) {
    const rows = Array.isArray(bundle?.rows) ? bundle.rows : [];
    const bundleZh = pickChinese(bundle?.meta?.title);
    const bundleNorm = normalizeModuleName(bundle?.name);
    if (bundleZh && bundleNorm) suffixIndex.push({ norm: bundleNorm, zh: bundleZh, en: pickLocalized(bundle?.meta?.title) });
    for (const row of rows) {
      const key = normalizeModuleName(row?.moduleName);
      if (!key) continue;
      const shortKey = normalizeModuleName(shortModuleName(row?.moduleName));
      const titleValue = row?.meta?.title ?? bundle?.meta?.title ?? null;
      const descriptionValue = row?.meta?.description ?? bundle?.meta?.description ?? null;
      const zhTitle = pickChinese(titleValue) ?? bundleZh;
      const info = {
        version: typeof bundle.version === 'string' ? bundle.version : null,
        official: bundle.official === true,
        availability: typeof bundle.availability === 'string' ? bundle.availability : null,
        removable: bundle.removable === true,
        source: typeof bundle.source === 'string' ? bundle.source : null,
        bundle: typeof bundle.name === 'string' ? bundle.name : null,
        title: titleValue,
        titleEn: pickLocalized(titleValue),
        titleZh: zhTitle,
        description: descriptionValue,
        icon: typeof row.meta?.icon === 'string' ? row.meta.icon : typeof bundle.meta?.icon === 'string' ? bundle.meta.icon : null,
      };
      byModule.set(key, info);
      if (shortKey && shortKey !== key && !byModule.has(shortKey)) byModule.set(shortKey, info);
      if (typeof row?.rowId === 'string' && row.rowId) rowsByRowId.set(row.rowId, { info, moduleName: row.moduleName });
      if (zhTitle) {
        suffixIndex.push({ norm: key, zh: zhTitle, en: pickLocalized(titleValue) });
        if (shortKey && shortKey !== key) {
          suffixIndex.push({ norm: shortKey, zh: zhTitle, en: pickLocalized(titleValue) });
        }
      }
    }
  }
  const items = (Array.isArray(plugins) ? plugins : []).map((entry) => {
    const key = normalizeModuleName(entry?.moduleName);
    const shortName = shortModuleName(entry?.moduleName) || String(entry?.moduleName ?? '');
    const shortKey = normalizeModuleName(shortName);
    const info = byModule.get(key) ?? (shortKey ? byModule.get(shortKey) : null) ?? null;
    const suffixTitle = uniqueSuffixTitle(suffixIndex, key) ?? uniqueSuffixTitle(suffixIndex, shortKey);
    const zhTitle =
      info?.titleZh ??
      builtinTitleZh(shortName) ??
      builtinTitleZh(entry?.moduleName) ??
      suffixTitle?.zh ??
      null;
    return {
      entryId: typeof entry?.entryId === 'string' ? entry.entryId : null,
      moduleName: typeof entry?.moduleName === 'string' ? entry.moduleName : null,
      shortName,
      key,
      enabled: entry?.enabled === true,
      fiberPhase: typeof entry?.fiberPhase === 'string' ? entry.fiberPhase : null,
      readOnlyReason: typeof entry?.readOnlyReason === 'string' ? entry.readOnlyReason : null,
      patchId: typeof entry?.patchId === 'string' ? entry.patchId : null,
      version: info?.version ?? null,
      official: info?.official ?? null,
      availability: info?.availability ?? null,
      removable: info?.removable ?? null,
      source: info?.source ?? null,
      bundle: info?.bundle ?? null,
      title: info?.title ?? suffixTitle?.en ?? zhTitle ?? null,
      titleZh: zhTitle,
      description: info?.description ?? null,
      icon: info?.icon ?? null,
    };
  });
  const presentIds = new Set(items.map((item) => normalizeModuleName(item.entryId)).filter(Boolean));
  const presentModules = new Set(items.map((item) => normalizeModuleName(item.moduleName)).filter(Boolean));
  const ghosts = [];
  for (const patch of readDisabledPatches()) {
    const idKey = normalizeModuleName(patch.id);
    if (!idKey || presentIds.has(idKey)) continue;
    const matched = rowsByRowId.get(patch.id);
    const moduleName = patch.name || matched?.moduleName || patch.id;
    const key = normalizeModuleName(moduleName);
    if (!key || presentModules.has(key)) continue;
    const shortName = shortModuleName(moduleName) || String(moduleName);
    const shortKey = normalizeModuleName(shortName);
    const info = matched?.info ?? byModule.get(key) ?? (shortKey ? byModule.get(shortKey) : null) ?? null;
    const suffixTitle = uniqueSuffixTitle(suffixIndex, key) ?? uniqueSuffixTitle(suffixIndex, shortKey);
    const zhTitle =
      info?.titleZh ??
      builtinTitleZh(shortName) ??
      builtinTitleZh(moduleName) ??
      suffixTitle?.zh ??
      null;
    ghosts.push({
      entryId: patch.id,
      moduleName,
      shortName,
      key,
      enabled: false,
      fiberPhase: null,
      readOnlyReason: null,
      patchId: patch.id,
      disabledByProfile: true,
      version: info?.version ?? null,
      official: info?.official ?? null,
      availability: info?.availability ?? null,
      removable: info?.removable ?? null,
      source: info?.source ?? null,
      bundle: info?.bundle ?? null,
      title: info?.title ?? suffixTitle?.en ?? zhTitle ?? null,
      titleZh: zhTitle,
      description: info?.description ?? null,
      icon: info?.icon ?? null,
    });
  }
  const allItems = items.concat(ghosts);
  const value = failure
    ? { supported: true, items: allItems, warning: failure }
    : { supported: true, items: allItems };
  inventoryCache.at = now;
  inventoryCache.value = value;
  return value;
}
/**
 * Split every inventory row into its composition plane(s): rows mounted by the
 * host Loader are global, rows declared by an Agent preset are session-scoped,
 * and the same module can be both (the base composition mounts many tools that
 * presets also declare). Read-only: preset rows are managed by the preset, not
 * by this plugin.
 */
export const scopeCache = { at: 0, value: null };
export const SCOPE_TTL = 30_000;
export async function readPluginScopes(ctx) {
  const now = Date.now();
  if (scopeCache.value && now - scopeCache.at < SCOPE_TTL) return scopeCache.value;
  const inventory = await readPluginInventory(ctx);
  const items = (Array.isArray(inventory.items) ? inventory.items : []).map((item) => ({
    ...item,
    scopes: ['global'],
    presets: [],
  }));
  const presetsService = typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined;
  const supported = Boolean(
    presetsService && typeof presetsService.compositionInventory === 'function',
  );
  let warning = typeof inventory.warning === 'string' ? inventory.warning : null;
  const presets = [];
  const presetRows = [];
  if (supported) {
    let compositions = [];
    let registry = [];
    try {
      compositions = await presetsService.compositionInventory();
    } catch (error) {
      warning = warning ?? (error instanceof Error ? error.message : String(error));
      compositions = [];
    }
    try {
      if (typeof presetsService.list === 'function') registry = await presetsService.list();
    } catch {
      registry = [];
    }
    const registryNames = new Map();
    for (const row of Array.isArray(registry) ? registry : []) {
      if (!row || typeof row.id !== 'string') continue;
      registryNames.set(row.id, typeof row.name === 'string' && row.name ? row.name : row.id);
    }
    for (const composition of Array.isArray(compositions) ? compositions : []) {
      const id = typeof composition?.id === 'string' ? composition.id : null;
      if (!id) continue;
      const name =
        typeof composition?.name === 'string' && composition.name
          ? composition.name
          : (registryNames.get(id) ?? id);
      const preset = {
        id,
        name,
        default: composition?.isDefault === true,
        broken: composition?.broken === true,
      };
      presets.push(preset);
      for (const row of Array.isArray(composition?.rows) ? composition.rows : []) {
        const moduleName = typeof row?.moduleName === 'string' ? row.moduleName : '';
        if (!moduleName) continue;
        presetRows.push({
          preset,
          entryId: typeof row?.entryId === 'string' ? row.entryId : null,
          moduleName,
          enabled: row?.enabled === true ? true : row?.enabled === 'conditional' ? 'conditional' : false,
          condition: typeof row?.condition === 'string' ? row.condition : null,
          fiberState: typeof row?.fiberState === 'string' ? row.fiberState : null,
        });
      }
    }
  }
  const byKey = new Map();
  for (const item of items) {
    if (item.key) byKey.set(item.key, item);
    const shortKey = normalizeModuleName(item.shortName);
    if (shortKey && !byKey.has(shortKey)) byKey.set(shortKey, item);
  }
  const presetInfo = (row) => ({
    id: row.preset.id,
    name: row.preset.name,
    default: row.preset.default === true,
    enabled: row.enabled,
    condition: row.condition,
  });
  const seenModules = new Set();
  for (const row of presetRows) {
    const key = normalizeModuleName(row.moduleName);
    if (!key) continue;
    const target = byKey.get(key) ?? byKey.get(normalizeModuleName(shortModuleName(row.moduleName)));
    if (!target) continue;
    if (!target.presets.some((preset) => preset.id === row.preset.id)) {
      target.presets.push(presetInfo(row));
    }
    if (target.scopes.indexOf('session') === -1) target.scopes.push('session');
    seenModules.add(key);
  }
  // Preset-only rows (e.g. `persona`): synthesize inventory entries so the
  // list can label and filter them, marked read-only and unremovable.
  const synthetic = new Map();
  for (const row of presetRows) {
    const key = normalizeModuleName(row.moduleName);
    if (!key || seenModules.has(key)) continue;
    if (byKey.has(key) || byKey.has(normalizeModuleName(shortModuleName(row.moduleName)))) continue;
    let item = synthetic.get(key);
    if (!item) {
      item = {
        entryId: row.entryId,
        moduleName: row.moduleName,
        shortName: shortModuleName(row.moduleName) || row.moduleName,
        key,
        enabled: true,
        fiberPhase: row.fiberState ?? null,
        readOnlyReason: 'preset-managed',
        patchId: null,
        version: null,
        official: null,
        availability: null,
        removable: false,
        source: null,
        bundle: null,
        title: row.moduleName,
        titleZh: null,
        description: null,
        icon: null,
        scopes: ['session'],
        presets: [],
      };
      synthetic.set(key, item);
    }
    if (!item.presets.some((preset) => preset.id === row.preset.id)) {
      item.presets.push(presetInfo(row));
    }
    if (typeof row.entryId === 'string' && row.entryId && !item.entryId) item.entryId = row.entryId;
    seenModules.add(key);
  }
  const value = {
    supported,
    presets,
    items: [...items, ...synthetic.values()],
    ...(warning ? { warning } : {}),
  };
  scopeCache.at = now;
  scopeCache.value = value;
  return value;
}
