/**
 * 面板级宿主事件订阅与轻提示计时：快捷键键位、切标签/刷新广播、待切标签、
 * 设置补丁广播、面板列表变更计数、轻提示自动消失。
 *
 * 都是「挂上就一直在」的订阅，不持有状态；由 MainPanel 在对应位置各调一次。
 */
import { React } from '../core/react.js';
import { asRecord } from '../core/format.js';
import type { Bootstrap } from '../../types/api-types.js';
import type { KeeperState } from '../../types/state.js';

/** 本层只用到快捷键订阅与待切标签两个宿主入口。 */
export interface PanelWindowEventsBridge {
  subscribeShortcutKeys?(handler: (keys: unknown) => void): () => void;
  takePendingTab?(): { tab?: unknown; query?: unknown; panelQuery?: unknown } | null;
}

/** 窗口事件订阅入参：bridge 与各回调由外壳注入。 */
export interface PanelWindowEventsDeps {
  bridge: PanelWindowEventsBridge;
  setQjKeys: (keys: unknown[]) => void;
  setTab: (value: string) => void;
  setQuery: (value: string) => void;
  setPanelQuery: (value: string) => void;
  setReloadKey: (updater: (key: number) => number) => void;
}

/** 设置补丁广播的订阅入参。 */
export interface SettingsPatchDeps {
  setBoot: (updater: (previous: Bootstrap | null) => Bootstrap | null) => void;
}

/** 面板列表变更计数的订阅入参。 */
export interface PanelsTickDeps {
  bridge: { subscribePanels(handler: () => void): unknown };
  setTick: (updater: (value: number) => number) => void;
}

/** 轻提示自动消失的入参。 */
export interface ToastAutoHideDeps {
  toast: { undoValue?: unknown } | null;
  toastHovered: boolean;
  toastTimer: { current: ReturnType<typeof setTimeout> | null };
  setToast: (value: null) => void;
  setToastHovered: (value: boolean) => void;
}

/** 快捷键键位、面板内切标签/刷新广播、打开前预留的待切标签。 */
export function usePanelWindowEvents({ bridge, setQjKeys, setTab, setQuery, setPanelQuery, setReloadKey }: PanelWindowEventsDeps) {
  React.useEffect(() => {
    if (typeof bridge?.subscribeShortcutKeys !== 'function') return undefined;
    return bridge.subscribeShortcutKeys((keys) => setQjKeys(Array.isArray(keys) ? keys : []));
  }, []);
  React.useEffect(() => {
    const onSwitchTab = (event: Event) => {
      const detail = asRecord((event as CustomEvent).detail);
      if (typeof detail.tab === 'string') setTab(detail.tab);
      if (typeof detail.query === 'string') setQuery(detail.query);
      if (typeof detail.panelQuery === 'string') setPanelQuery(detail.panelQuery);
      if (typeof bridge?.takePendingTab === 'function') bridge.takePendingTab();
    };
    const onRefresh = () => setReloadKey((key) => key + 1);
    window.addEventListener('dsh-omni-keeper:switch-tab', onSwitchTab);
    window.addEventListener('dsh-omni-keeper:refresh', onRefresh);
    return () => {
      window.removeEventListener('dsh-omni-keeper:switch-tab', onSwitchTab);
      window.removeEventListener('dsh-omni-keeper:refresh', onRefresh);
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
export function useSettingsPatch({ setBoot }: SettingsPatchDeps) {
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const onSettings = (event: Event) => {
      const raw = (event as CustomEvent).detail;
      if (!raw || typeof raw !== 'object') return;
      const patch = raw as Record<string, unknown>;
      setBoot((previous) => {
        if (!previous) return previous;
        // state / settings 在类型上必填，这里保留原先的兜底写法，运行时形状不变。
        const state = (previous.state ?? {}) as unknown as Record<string, unknown>;
        const current = (state.settings ?? {}) as Record<string, unknown>;
        const next: Record<string, unknown> = { ...current, ...patch };
        if (patch.notifications) {
          next.notifications = {
            ...((current.notifications as Record<string, unknown> | undefined) ?? {}),
            ...(patch.notifications as Record<string, unknown>),
          };
        }
        return { ...previous, state: { ...state, settings: next } as unknown as KeeperState };
      });
    };
    window.addEventListener('dsh-omni-keeper:settings', onSettings);
    return () => {
      window.removeEventListener('dsh-omni-keeper:settings', onSettings);
    };
  }, []);
}

/** 面板列表增删时递增 tick，驱动 listPanels 的 useMemo 重算。 */
export function usePanelsTick({ bridge, setTick }: PanelsTickDeps) {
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
export function useToastAutoHide({ toast, toastHovered, toastTimer, setToast, setToastHovered }: ToastAutoHideDeps) {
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
