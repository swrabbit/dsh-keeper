/**
 * createPluginCatalog：从 client.js 的 MainPanel 里整体搬出的工厂，保持原来的闭包语义。
 *
 * 由 script 生成后手工整理过；调用方在每次渲染时传入当前状态，函数体内逻辑与原实现一致。
 */

import { compatibilityLabel, compatibilityReasonLabel, compatibilityState } from '../../core/semver.js';
import { React } from '../../core/react.js';

export function createPluginCatalog(deps) {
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
  const normalizeName = (value) =>
    String(value ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const localeId = bridge.getLocaleId();

  const localizeText = (value) => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value !== 'object') return '';
    const candidates = [localeId, String(localeId || '').split('-')[0], 'en'];
    for (const key of candidates) {
      if (key && typeof value[key] === 'string') return value[key];
    }
    const first = Object.values(value).find((entry) => typeof entry === 'string');
    return typeof first === 'string' ? first : '';
  };

  const inventoryItems = Array.isArray(inventory?.items) ? inventory.items : [];
  const inventoryByKey = new Map();
  for (const item of inventoryItems) {
    const key = item?.key || normalizeName(item?.moduleName);
    if (key && !inventoryByKey.has(key)) inventoryByKey.set(key, item);
  }

  const findInventory = (panel) => {
    const registrant = normalizeName(panel.registrant);
    if (!registrant) return null;
    if (inventoryByKey.has(registrant)) return inventoryByKey.get(registrant);
    for (const [key, item] of inventoryByKey) {
      if (key && (key.includes(registrant) || registrant.includes(key))) return item;
    }
    return null;
  };

  /* ---- composition plane (global host loader vs Agent preset session) ---- */

  const scopesOf = (item) => {
    const scopes = item && Array.isArray(item.scopes) ? item.scopes : [];
    return scopes.length > 0 ? scopes : ['global'];
  };

  const isSessionOnly = (item) => {
    const scopes = scopesOf(item);
    return scopes.indexOf('session') !== -1 && scopes.indexOf('global') === -1;
  };

  const scopeTag = (item) => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) {
      return { key: 'scopeBoth', tone: 'scope-both', title: t('scopeBothHint') };
    }
    if (scopes.indexOf('session') !== -1) {
      return { key: 'scopeSession', tone: 'scope-session', title: t('scopeSessionHint') };
    }
    return { key: 'scopeGlobal', tone: 'scope-global', title: t('scopeGlobalHint') };
  };

  const scopeMatches = (item) => {
    if (scopeFilter === 'all') return true;
    const scopes = scopesOf(item);
    return scopeFilter === 'global' ? scopes.indexOf('global') !== -1 : scopes.indexOf('session') !== -1;
  };

  // The inventory row is the source of truth for "enabled"; rows that are not
  // part of the inventory (the built-in Plugins entry) count as enabled.
  const statusMatches = (item) => {
    if (statusFilter === 'all') return true;
    const enabled = item ? item.enabled !== false : true;
    return statusFilter === 'enabled' ? enabled : !enabled;
  };

  // DSH-internal virtual nodes (for example cordis:include) have no bundle
  // metadata and use a loader-builtin module name prefix; the third-party
  // fallback must not claim them. readOnlyReason alone says nothing about
  // provenance, so it is not used here.
  const isInternalNode = (item) =>
    Boolean(
      item &&
        item.official !== true &&
        !item.availability &&
        !item.source &&
        !item.bundle &&
        /^(?:cordis|dsh|plugin):/i.test(String(item.moduleName || '')),
    );

  const originKeyOf = (item) => {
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

  const originMatches = (item) => originFilter === 'all' || originKeyOf(item) === originFilter;

  const scopeDetail = (item) => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) return t('scopeAll');
    return scopes.indexOf('session') !== -1 ? t('scopeSession') : t('scopeGlobal');
  };

  const presetsDetail = (item) => {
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

  const shortSource = (source) => {
    if (!source) return '';
    if (/^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(source)) return t('panelLocal');
    if (/^git|^https?:.*\.git$/i.test(source)) return 'Git';
    return source;
  };

  const ORIGIN_LABELS = {
    builtin: 'panelBuiltin',
    official: 'panelOfficial',
    local: 'panelLocal',
    preset: 'panelPreset',
    thirdparty: 'panelThirdParty',
  };

  const panelOrigin = (item) => t(ORIGIN_LABELS[originKeyOf(item)] || 'panelThirdParty');

  // Bundles the installation itself ships (core tools, services and built-in
  // panels) all carry the DSH version; that stays as the inline meta version.
  const isHostBundle = (item) => Boolean(item && item.availability === 'installation');

  const compatInfo = (panelId, item) => {
    const own = panelId === PANEL_ID || (item && item.bundle === 'dsh-keeper-plugin');
    if (own) {
      const state = compatibilityState(boot);
      const tone = state.satisfied === true ? 'on' : state.satisfied === false ? 'failed' : 'warn';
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

  const panelCompatChip = (panelId, item) => {
    const info = compatInfo(panelId, item);
    return React.createElement('span', { className: 'ss-tag ' + info.tone, title: info.reason }, info.text);
  };

  const compatDetailNode = (compat) => {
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

  const updatePhaseLabelKey = (step) =>
    step === 'removing'
      ? 'panelUpdatePhaseRemoving'
      : step === 'installing'
        ? 'panelUpdatePhaseInstalling'
        : step === 'restoring'
          ? 'panelUpdatePhaseRestoring'
          : 'panelUpdatePhaseChecking';

  const updateTagKeyOf = (panelId, item) => (item && (item.entryId || item.moduleName)) || panelId || '';


  return { normalizeName, localeId, localizeText, inventoryItems, inventoryByKey, findInventory, scopesOf, isSessionOnly, scopeTag, scopeMatches, statusMatches, isInternalNode, originKeyOf, originMatches, scopeDetail, presetsDetail, shortSource, ORIGIN_LABELS, panelOrigin, isHostBundle, compatInfo, panelCompatChip, compatDetailNode, updatePhaseLabelKey, updateTagKeyOf };
}
