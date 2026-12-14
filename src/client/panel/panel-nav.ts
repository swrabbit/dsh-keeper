/**
 * 面板跳转层：打开工作区路径（宿主不支持时提示重启）、打开会话（失败提示）、
 * 打开宿主设置页（拿不到入口时提示位置）、通知点开会话、面板是否已注册侧栏入口。
 *
 * 原先是 MainPanel 内的几只闭包；panels 清单由外壳 useMemo 后传入。
 */
export function createPanelNav(deps) {
  const { t, bridge, panels, setToast, hideRowPreview } = deps;

  const openWorkspacePath = async (workspacePath) => {
    try {
      await bridge.api('openWorkspacePath', { path: workspacePath });
    } catch (error) {
      const message = error?.message || String(error);
      setToast({ text: /Unknown method|NOT_FOUND/i.test(message) ? t('openPathRestart') : message });
    }
  };

  const openSessionSafe = async (sessionId) => {
    hideRowPreview();
    const opened = await bridge.openSession(sessionId);
    if (!opened) setToast({ text: t('openSessionFailed') });
  };

  const openSettings = () => {
    /* The settings modal is owned by the host shell. The bridge resolves the
       owner store first and falls back to the host's own trigger button; only
       when both are unavailable do we point at the page instead. */
    if (bridge && typeof bridge.openSettings === 'function' && bridge.openSettings()) return;
    setToast({ text: t('settingsHint') });
  };

  const notifyOpenSession = (sessionId) => {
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

  const pluginHasSidebarPanel = (item) => {
    if (!item || !Array.isArray(panels)) return false;
    const keys = [item.moduleName, item.entryId, item.bundle, item.name].filter(Boolean);
    return panels.some((panel) => panel && (keys.includes(panel.registrant) || keys.includes(panel.id)));
  };

  return { openWorkspacePath, openSessionSafe, openSettings, notifyOpenSession, pluginHasSidebarPanel };
}
