/**
 * 面板跳转层：打开工作区路径（宿主不支持时提示重启）、打开会话（失败提示）、
 * 打开宿主设置页（拿不到入口时提示位置）、通知点开会话、面板是否已注册侧栏入口。
 *
 * 原先是 MainPanel 内的几只闭包；panels 清单由外壳 useMemo 后传入。
 */
import { asRecord } from '../core/format.js';
import type { ToastState } from '../ui/primitives.js';

/** 文案取值函数，只用到「键 → 文本」这一层。 */
export type PanelNavTranslate = (key: string) => string;

/** 本层只用 api / openSession / openSettings 三个入口，其余 SPI 由外壳负责。 */
export interface PanelNavBridge {
  api(method: string, payload?: unknown): Promise<unknown>;
  openSession(sessionId: string): boolean | Promise<boolean>;
  openSettings?(): boolean;
}

/** 跳转层入参：bridge 与 panels 清单由外壳注入。 */
export interface PanelNavDeps {
  t: PanelNavTranslate;
  bridge: PanelNavBridge;
  panels: unknown[];
  setToast: (value: ToastState | null) => void;
  hideRowPreview: () => void;
}

/** 造跳转动作：打开工作区路径与会话、打开宿主设置页、通知点开会话，以及查侧栏入口是否已注册。 */
export function createPanelNav(deps: PanelNavDeps) {
  const { t, bridge, panels, setToast, hideRowPreview } = deps;

  const openWorkspacePath = async (workspacePath: string) => {
    try {
      await bridge.api('openWorkspacePath', { path: workspacePath });
    } catch (error) {
      const boxed = asRecord(error);
      const reason = typeof boxed.message === 'string' ? boxed.message : '';
      const message = reason || String(error);
      setToast({ text: /Unknown method|NOT_FOUND/i.test(message) ? t('openPathRestart') : message, tone: 'error' });
    }
  };

  const openSessionSafe = async (sessionId: string) => {
    hideRowPreview();
    const opened = await bridge.openSession(sessionId);
    if (!opened) setToast({ text: t('openSessionFailed'), tone: 'error' });
  };

  const openSettings = () => {
    /* The settings modal is owned by the host shell. The bridge resolves the
       owner store first and falls back to the host's own trigger button; only
       when both are unavailable do we point at the page instead. */
    if (bridge && typeof bridge.openSettings === 'function' && bridge.openSettings()) return;
    setToast({ text: t('settingsHint') });
  };

  const notifyOpenSession = (sessionId: string | null | undefined) => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
    } catch (error) {
      /* ignore */
    }
    if (sessionId && bridge && typeof bridge.openSession === 'function') {
      try {
        bridge.openSession(sessionId);
      } catch (error) {
        /* ignore */
      }
    }
  };

  const pluginHasSidebarPanel = (item: unknown) => {
    if (!item || !Array.isArray(panels)) return false;
    const row = asRecord(item);
    const keys: unknown[] = [row.moduleName, row.entryId, row.bundle, row.name].filter(Boolean);
    return panels.some((panel) => {
      const entry = asRecord(panel);
      return keys.includes(entry.registrant) || keys.includes(entry.id);
    });
  };

  return { openWorkspacePath, openSessionSafe, openSettings, notifyOpenSession, pluginHasSidebarPanel };
}
