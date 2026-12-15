/**
 * createPluginCatalog：从 client.js 的 MainPanel 里整体搬出的工厂，保持原来的闭包语义。
 *
 * 由 script 生成后手工整理过；调用方在每次渲染时传入当前状态，函数体内逻辑与原实现一致。
 *
 * P7-11：本文件是插件页的行数据契约落点——清单行统一用 `types/plugin.ts` 的
 * `PluginInventoryItem`，页面里所有「拿一行」的函数都收 `PluginInventoryItem | null`。
 */

import { compatibilityLabel, compatibilityReasonLabel, compatibilityState } from '../../core/semver.js';
import { asRecord } from '../../core/format.js';
import { React } from '../../core/react.js';
import type {
  CompatTone,
  PluginInventory,
  PluginInventoryItem,
  PluginOriginKey,
} from '../../../types/plugin.js';

/** 文案函数：给一个 key，返回已翻译好的字符串。 */
export type PluginTranslate = (key: string) => string;

/** 侧栏面板行（宿主 panellist 的一条），插件行靠它反查清单。 */
export interface PluginPanelRow {
  id: string;
  registrant?: string | null;
  label?: string | null;
  component?: unknown;
}

/** 记住的侧栏面板：插件被运行时禁用后，仍能就地显示「启用」。 */
export interface PluginPanelMemory {
  panelId: string;
  label: string;
  component?: unknown;
}

/** 只做成员判断的集合；参数收宽，免得每个调用点都先判空。 */
export interface PluginMembershipSet {
  has(value: unknown): boolean;
}

/** 作用域徽标：`key` 是文案键，`tone` 是 CSS 后缀。 */
export interface PluginScopeTag {
  key: string;
  tone: string;
  title?: string;
}

/** 兼容性徽标：文字 + 悬浮原因 + 色调 + 声明范围。 */
export interface PluginCompatInfo {
  text: string;
  reason: string;
  tone: CompatTone;
  range: string;
}

/** 目录工厂入参：面板 id、首屏数据、语言、插件清单与三个筛选值。 */
export interface PluginCatalogDeps {
  PANEL_ID: string;
  boot: unknown;
  bridge: { getLocaleId(): unknown };
  inventory: PluginInventory | null | undefined;
  originFilter: string;
  scopeFilter: string;
  statusFilter: string;
  t: PluginTranslate;
}

/** 造一份插件目录：解析清单、归一化名字、按作用域与来源判定，并给出兼容徽标与更新阶段文案。 */
export function createPluginCatalog(deps: PluginCatalogDeps) {
  const {
    PANEL_ID,
    boot,
    bridge,
    inventory,
    originFilter,
    scopeFilter,
    statusFilter,
    t,
  } = deps;
  const normalizeName = (value: unknown): string =>
    String(value ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const localeId = bridge.getLocaleId();

  const localizeText = (value: unknown): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value !== 'object') return '';
    // 多语言表是 `{ zh: '…', en: '…' }`；收紧成 Record 后逐键取值。
    const table = asRecord(value);
    const candidates = [localeId, String(localeId || '').split('-')[0], 'en'];
    for (const key of candidates) {
      if (!key) continue;
      const entry = table[String(key)];
      if (typeof entry === 'string') return entry;
    }
    const first = Object.values(table).find((entry) => typeof entry === 'string');
    return typeof first === 'string' ? first : '';
  };

  const inventoryItems: PluginInventoryItem[] = Array.isArray(inventory?.items) ? inventory.items : [];
  const inventoryByKey = new Map<string, PluginInventoryItem>();
  for (const item of inventoryItems) {
    const key = item?.key || normalizeName(item?.moduleName);
    if (key && !inventoryByKey.has(key)) inventoryByKey.set(key, item);
  }

  const findInventory = (panel: PluginPanelRow | null | undefined): PluginInventoryItem | null => {
    const registrant = normalizeName(panel?.registrant);
    if (!registrant) return null;
    const direct = inventoryByKey.get(registrant);
    if (direct) return direct;
    for (const [key, item] of inventoryByKey) {
      if (key && (key.includes(registrant) || registrant.includes(key))) return item;
    }
    return null;
  };

  /* ---- composition plane (global host loader vs Agent preset session) ---- */

  const scopesOf = (item: PluginInventoryItem | null | undefined): string[] => {
    const scopes = item && Array.isArray(item.scopes) ? item.scopes : [];
    return scopes.length > 0 ? scopes : ['global'];
  };

  const isSessionOnly = (item: PluginInventoryItem | null | undefined): boolean => {
    const scopes = scopesOf(item);
    return scopes.indexOf('session') !== -1 && scopes.indexOf('global') === -1;
  };

  const scopeTag = (item: PluginInventoryItem | null | undefined): PluginScopeTag => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) {
      return { key: 'scopeBoth', tone: 'scope-both', title: t('scopeBothHint') };
    }
    if (scopes.indexOf('session') !== -1) {
      return { key: 'scopeSession', tone: 'scope-session', title: t('scopeSessionHint') };
    }
    return { key: 'scopeGlobal', tone: 'scope-global', title: t('scopeGlobalHint') };
  };

  const scopeMatches = (item: PluginInventoryItem | null | undefined): boolean => {
    if (scopeFilter === 'all') return true;
    const scopes = scopesOf(item);
    return scopeFilter === 'global' ? scopes.indexOf('global') !== -1 : scopes.indexOf('session') !== -1;
  };

  // The inventory row is the source of truth for "enabled"; rows that are not
  // part of the inventory (the built-in Plugins entry) count as enabled.
  const statusMatches = (item: PluginInventoryItem | null | undefined): boolean => {
    if (statusFilter === 'all') return true;
    const enabled = item ? item.enabled !== false : true;
    return statusFilter === 'enabled' ? enabled : !enabled;
  };

  // DSH-internal virtual nodes (for example cordis:include) have no bundle
  // metadata and use a loader-builtin module name prefix; the third-party
  // fallback must not claim them. readOnlyReason alone says nothing about
  // provenance, so it is not used here.
  const isInternalNode = (item: PluginInventoryItem | null | undefined): boolean =>
    Boolean(
      item &&
        item.official !== true &&
        !item.availability &&
        !item.source &&
        !item.bundle &&
        /^(?:cordis|dsh|plugin):/i.test(String(item.moduleName || '')),
    );

  const isHostBundle = (item: PluginInventoryItem | null | undefined): boolean =>
    Boolean(item && item.availability === 'installation');

  const originKeyOf = (item: PluginInventoryItem | null | undefined): PluginOriginKey => {
    if (!item) return 'builtin';
    if (item.readOnlyReason === 'preset-managed') return 'preset';
    if (isHostBundle(item)) return 'builtin';
    if (isInternalNode(item)) return 'builtin';
    if (item.official === true) return 'official';
    if (/^@deepseek-ai\//i.test(String(item.moduleName || ''))) return 'official';
    if (item.source && /^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(item.source)) return 'local';
    if (Array.isArray(item.presets) && item.presets.length > 0) return 'preset';
    return 'thirdparty';
  };

  const originMatches = (item: PluginInventoryItem | null | undefined): boolean =>
    originFilter === 'all' || originKeyOf(item) === originFilter;

  const scopeDetail = (item: PluginInventoryItem | null | undefined): string => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) return t('scopeAll');
    return scopes.indexOf('session') !== -1 ? t('scopeSession') : t('scopeGlobal');
  };

  const presetsDetail = (item: PluginInventoryItem | null | undefined): string => {
    const presets = item && Array.isArray(item.presets) ? item.presets : [];
    if (presets.length === 0) return '—';
    return presets
      .map((preset) => {
        let text = preset.name || preset.id || '';
        if (preset.default === true) text += '（' + t('scopeDefaultPreset') + '）';
        if (preset.enabled === 'conditional') text += '（' + t('scopeConditional') + '）';
        return text;
      })
      .join('、');
  };

  const shortSource = (source: string | null | undefined): string => {
    if (!source) return '';
    if (/^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(source)) return t('panelLocal');
    if (/^git|^https?:.*\.git$/i.test(source)) return 'Git';
    return source;
  };

  const ORIGIN_LABELS: Record<string, string> = {
    builtin: 'panelBuiltin',
    official: 'panelOfficial',
    local: 'panelLocal',
    preset: 'panelPreset',
    thirdparty: 'panelThirdParty',
  };

  const panelOrigin = (item: PluginInventoryItem | null | undefined): string =>
    t(ORIGIN_LABELS[originKeyOf(item)] || 'panelThirdParty');

  const compatInfo = (
    panelId: string | null | undefined,
    item: PluginInventoryItem | null | undefined,
  ): PluginCompatInfo => {
    const own = panelId === PANEL_ID || (item && item.bundle === 'dsh-keeper-plugin');
    if (own) {
      const state = compatibilityState(boot);
      const tone: CompatTone =
        state.satisfied === true ? 'on' : state.satisfied === false ? 'failed' : 'warn';
      const reason = state.satisfied === true ? '' : compatibilityReasonLabel(boot, t);
      return { text: compatibilityLabel(boot, t), reason, tone, range: state.range || '' };
    }
    if (!item || isHostBundle(item) || isInternalNode(item)) {
      return { text: t('compatOk'), reason: t('compatHostHint'), tone: 'on', range: '' };
    }
    const preset = item.readOnlyReason === 'preset-managed';
    return {
      text: t('compatUndeclared'),
      reason: preset ? t('compatPresetHint') : t('compatUndeclaredHint'),
      tone: 'off',
      range: '',
    };
  };

  const panelCompatChip = (panelId: string | null | undefined, item: PluginInventoryItem | null | undefined): unknown => {
    const info = compatInfo(panelId, item);
    return React.createElement('span', { className: 'ss-tag ' + info.tone, title: info.reason }, info.text);
  };

  const compatDetailNode = (compat: PluginCompatInfo): unknown => {
    const reason = compat.reason ? String(compat.reason).replace(/[。.]$/u, '') : '';
    return React.createElement(
      'span',
      { className: 'ss-compatval ss-compat-' + compat.tone },
      React.createElement(
        'span',
        { className: 'ss-compattext' },
        React.createElement('span', { className: 'ss-compatlabel' }, compat.text),
        reason ? React.createElement('span', { className: 'ss-compatreason' }, '（' + reason + '）') : null,
      ),
    );
  };

  const updatePhaseLabelKey = (step: unknown): string =>
    step === 'removing'
      ? 'panelUpdatePhaseRemoving'
      : step === 'installing'
        ? 'panelUpdatePhaseInstalling'
        : step === 'restoring'
          ? 'panelUpdatePhaseRestoring'
          : 'panelUpdatePhaseChecking';

  const updateTagKeyOf = (
    panelId: string | null | undefined,
    item: PluginInventoryItem | null | undefined,
  ): string => (item && (item.entryId || item.moduleName)) || panelId || '';


  return { normalizeName, localeId, localizeText, inventoryItems, inventoryByKey, findInventory, scopesOf, isSessionOnly, scopeTag, scopeMatches, statusMatches, isInternalNode, originKeyOf, originMatches, scopeDetail, presetsDetail, shortSource, ORIGIN_LABELS, panelOrigin, isHostBundle, compatInfo, panelCompatChip, compatDetailNode, updatePhaseLabelKey, updateTagKeyOf };
}

/** 目录工厂的返回值，供行视图与清单页按需取函数类型。 */
export type PluginCatalog = ReturnType<typeof createPluginCatalog>;
