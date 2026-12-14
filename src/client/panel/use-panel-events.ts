/**
 * 面板级宿主事件订阅与轻提示计时：快捷键键位、切标签/刷新广播、待切标签、
 * 设置补丁广播、面板列表变更计数、轻提示自动消失。
 *
 * 都是「挂上就一直在」的订阅，不持有状态；由 MainPanel 在对应位置各调一次。
 */
import { React } from '../core/react.js';

/** 快捷键键位、面板内切标签/刷新广播、打开前预留的待切标签。 */
export function usePanelWindowEvents({ bridge, setQjKeys, setTab, setQuery, setPanelQuery, setReloadKey }) {
  React.useEffect(() => {
    if (typeof bridge?.subscribeShortcutKeys !== 'function') return undefined;
    return bridge.subscribeShortcutKeys((keys) => setQjKeys(Array.isArray(keys) ? keys : []));
  }, []);
  React.useEffect(() => {
    const onSwitchTab = (event) => {
      const detail = event && event.detail ? event.detail : {};
      if (typeof detail.tab === 'string') setTab(detail.tab);
      if (typeof detail.query === 'string') setQuery(detail.query);
      if (typeof detail.panelQuery === 'string') setPanelQuery(detail.panelQuery);
      if (typeof bridge?.takePendingTab === 'function') bridge.takePendingTab();
    };
    const onRefresh = () => setReloadKey((key) => key + 1);
    window.addEventListener('dsh-keeper:switch-tab', onSwitchTab);
    window.addEventListener('dsh-keeper:refresh', onRefresh);
    return () => {
      window.removeEventListener('dsh-keeper:switch-tab', onSwitchTab);
      window.removeEventListener('dsh-keeper:refresh', onRefresh);
    };
  }, []);
  React.useEffect(() => {
    const pending = typeof bridge?.takePendingTab === 'function' ? bridge.takePendingTab() : null;
    if (!pending) return;
    if (typeof pending.tab === 'string') setTab(pending.tab);
    if (typeof pending.query === 'string') setQuery(pending.query);
    if (typeof pending.panelQuery === 'string') setPanelQuery(pending.panelQuery);
  }, []);
}

/** 设置页改动广播：把补丁并入 boot.state.settings（通知子对象做浅合并）。 */
export function useSettingsPatch({ setBoot }) {
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const onSettings = (event) => {
      const patch = event && event.detail;
      if (!patch || typeof patch !== 'object') return;
      setBoot((previous) => {
        if (!previous) return previous;
        const state = previous.state ?? {};
        const current = state.settings ?? {};
        const next = { ...current, ...patch };
        if (patch.notifications) {
          next.notifications = { ...(current.notifications ?? {}), ...patch.notifications };
        }
        return { ...previous, state: { ...state, settings: next } };
      });
    };
    window.addEventListener('dsh-keeper:settings', onSettings);
    return () => {
      window.removeEventListener('dsh-keeper:settings', onSettings);
    };
  }, []);
}

/** 面板列表增删时递增 tick，驱动 listPanels 的 useMemo 重算。 */
export function usePanelsTick({ bridge, setTick }) {
  React.useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    const off = bridge.subscribePanels(bump);
    return () => {
      try {
        if (typeof off === 'function') off();
      } catch {
        /* ignore */
      }
    };
  }, []);
}

/** 轻提示自动消失：有撤销项停 5 秒，其余 4.2 秒；鼠标悬停时不倒计时。 */
export function useToastAutoHide({ toast, toastHovered, toastTimer, setToast, setToastHovered }) {
  React.useEffect(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (!toast) {
      if (toastHovered) setToastHovered(false);
      return undefined;
    }
    if (toastHovered) return undefined;
    toastTimer.current = setTimeout(() => setToast(null), toast.undoValue ? 5000 : 4200);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [toast, toastHovered]);
}
