/**
 * 插件面板辅助：状态徽标、阶段文案与节点、只读原因、补丁 override 查找、禁用原因、
 * 详情展开动画的定时器与关闭收尾。
 *
 * 原先是 MainPanel 内的一组闭包；搬成工厂后由 MainPanel 传入 deps 并解构返回值。
 * renderPanelInlineMeta 依赖行视图工厂的 updateRowOf，属于渲染层，仍留在 panel 外壳里。
 */
import { React } from '../core/react.js';

/** 详情块展开 / 收起的动画时长，与 CSS 过渡保持一致。 */
export const DETAIL_ANIM_MS = 280;

export function createPluginPanelHelpers(deps) {
  const {
    t,
    profileOverrides,
    detailTimersRef,
    detailNodeRefs,
    setExpandedPanels,
    setClosingDetails,
  } = deps;

  const panelStatus = (item) => {
    if (!item) return null;
    if (item.fiberPhase === 'failed') return { key: 'panelStateFailed', tone: 'error' };
    if (item.enabled !== true) return { key: 'panelStateDisabled', tone: 'muted' };
    if (item.readOnlyReason) return { key: 'panelStateReadOnly', tone: 'info' };
    return { key: 'panelStateActive', tone: 'ok' };
  };

  const panelPhaseText = (item) => {
    if (!item) return t('panelPhaseBuiltin');

    const phase = item && item.fiberPhase;
    if (!phase) {
      if (item && item.enabled === false) return t('panelPhaseNotLoaded');
      return '—';
    }
    if (phase === 'pending') return t('panelPhasePending');
    if (phase === 'loading') return t('panelPhaseLoading');
    if (phase === 'active') return t('panelPhaseActive');
    if (phase === 'failed') return t('panelPhaseFailed');
    if (phase === 'unloading') return t('panelPhaseUnloading');
    return String(phase);
  };

  const panelReadOnlyText = (item) => {
    const reason = item && item.readOnlyReason;
    if (!reason) return '—';
    if (reason === 'management-required') return t('panelStateReadOnly');
    if (reason === 'unaddressable') return t('panelStateUnaddressable');
    if (reason === 'preset-managed') return t('panelStatePresetManaged');
    return String(reason);
  };

  const panelPatchOverride = (item) => {
    if (!item || !profileOverrides.length) return null;

    const ids = new Set();

    const add = (value) => {
      if (typeof value === 'string' && value) ids.add(value);
    };

    add(item.entryId);
    add(item.key);
    add(item.id);

    let cursor = item.entryId || item.id || '';
    while (cursor.includes(':')) {
      cursor = cursor.slice(cursor.indexOf(':') + 1);
      add(cursor);
    }

    return profileOverrides.find((row) => row && ids.has(row.id)) || null;
  };

  const panelDisabledReasonText = (item) => {
    if (!item) return '—';

    const reason = item.readOnlyReason;
    if (reason === 'management-required') return t('panelReasonManaged');
    if (reason === 'preset-managed') return t('panelReasonPreset');
    if (reason === 'unaddressable') return t('panelReasonUnaddressable');

    const override = panelPatchOverride(item);
    if (override) {
      if (override.conditional) return t('panelReasonConditional');
      return override.disabled ? t('panelReasonManualDisabled') : t('panelReasonDefaultDisabled');
    }
    return t('panelReasonDefaultDisabled');
  };

  const panelPhaseNode = (item) => {
    const phase = item && item.fiberPhase;
    const known = ['pending', 'loading', 'active', 'failed', 'unloading'];
    const disabled = !!(item && item.enabled === false && !phase);

    const tone = !item
      ? 'builtin'
      : phase
        ? (known.includes(phase) ? phase : 'unknown')
        : disabled
          ? 'notloaded'
          : 'unknown';

    const state = React.createElement(
      'span',
      { key: 'state', className: `ss-phase ss-phase-${tone}` },
      panelPhaseText(item),
    );

    if (!disabled) return state;

    return React.createElement(
      'span',
      { className: 'ss-phasewrap' },
      state,
      React.createElement(
        'span',
        { key: 'reason', className: 'ss-phasereason' },
        `（${panelDisabledReasonText(item)}）`,
      ),
    );
  };

  const clearDetailTimer = (id) => {
    const timer = detailTimersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      detailTimersRef.current.delete(id);
    }
  };

  const finishDetailClose = (id) => {
    clearDetailTimer(id);

    // 只丢节点引用，行内高度故意留在 `0px` 直到 React 卸载该块：
    // 先清高度会让详情块恢复成全高跑一个布局帧，下面的行会明显闪一下。
    detailNodeRefs.current.delete(id);

    // 先收展开态：这两次 setState 若落在不同渲染里，
    // 行不能再次带上 `open` 类，否则零高度块会重放一次展开动画。
    setExpandedPanels((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });

    setClosingDetails((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  };

  return {
    panelStatus,
    panelPhaseText,
    panelPhaseNode,
    panelReadOnlyText,
    panelPatchOverride,
    panelDisabledReasonText,
    clearDetailTimer,
    finishDetailClose,
  };
}
