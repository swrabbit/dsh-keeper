/**
 * 自动整理动作层：规则即时落盘、打开预览时重建候选与勾选、规则字段补丁、单项/全选切换、
 * 真正执行整理（按 action 归档或移入回收站，并写通知日志）。
 *
 * 原先是 MainPanel 内约 110 行闭包；草稿与勾选状态仍由外壳持有，这里只收 deps 返回动作。
 */
import { buildAutoCleanCandidates, normalizeAutoCleanSettings } from '../views/auto-clean-policy.js';
import { appendNotifyLog, readNotifyLog } from '../views/notify/notify-policy.js';

export function createAutoCleanActions(deps) {
  const {
    t,
    bridge,
    sessions,
    settings,
    activeSessionId,
    autoCleanDraft,
    autoCleanPreview,
    autoCleanSelected,
    autoCleanBusy,
    notifySettings,
    setBoot,
    setAutoCleanDraft,
    setAutoCleanSelected,
    setAutoCleanResult,
    setAutoCleanOpen,
    setAutoCleanBusy,
    setNotifyLog,
    notifyNote,
    showActionNote,
    refresh,
  } = deps;

  // 规则修改即时保存到 host 的 state.json（与设置页一致，跨浏览器生效）。
  const saveAutoClean = async (patch) => {
    try {
      const value = await bridge.api('saveSettings', { settings: { autoClean: patch } });
      if (value?.state?.settings) {
        setBoot((current) => (current ? { ...current, state: value.state } : current));
      }
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    }
  };

  const openAutoClean = () => {
    const normalized = normalizeAutoCleanSettings(settings.autoClean);
    // Excluded workspaces are a per-run choice; every open starts with none checked.
    const next = { ...normalized, excludedWorkspaces: [] };
    const candidates = buildAutoCleanCandidates(sessions, activeSessionId, next);
    setAutoCleanDraft(next);
    setAutoCleanSelected(new Set(candidates.map((item) => item.id)));
    setAutoCleanResult(null);
    setAutoCleanOpen(true);
  };

  const patchAutoClean = (patch) => {
    setAutoCleanDraft((current) => {
      const base = current || normalizeAutoCleanSettings(settings.autoClean);
      const next = {
        ...base,
        ...patch,
        excludedWorkspaces: patch.excludedWorkspaces ? [...patch.excludedWorkspaces] : [...base.excludedWorkspaces],
      };
      const persist = { ...next, excludedWorkspaces: [] };
      void saveAutoClean(persist);
      return next;
    });
  };

  const toggleAutoCleanItem = (id) => {
    setAutoCleanSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllAutoClean = () => {
    const all = autoCleanPreview.length > 0 && autoCleanPreview.every((item) => autoCleanSelected.has(item.id));
    setAutoCleanSelected(all ? new Set() : new Set(autoCleanPreview.map((item) => item.id)));
  };

  const runAutoClean = async () => {
    if (autoCleanBusy || autoCleanSelected.size === 0) return;
    if (!autoCleanDraft || !autoCleanDraft.enabled) return;
    const rows = autoCleanPreview.filter((item) => autoCleanSelected.has(item.id));
    const mode = autoCleanDraft?.action === 'trash' ? 'trash' : 'archive';
    if (rows.length > 100) {
      showActionNote(null, t('autoCleanTooMany'), true);
      return;
    }
    setAutoCleanBusy(true);
    try {
      const value = await bridge.api('deleteSessions', { sessionIds: rows.map((row) => row.id), mode });
      const doneRows = Array.isArray(value?.done) ? value.done : [];
      const done = doneRows.length;
      const errors = (Array.isArray(value?.errors) ? value.errors : []).map((error) => {
        const row = rows.find((item) => item.id === error.sessionId);
        return { ...error, title: row ? row.title : '' };
      });
      setAutoCleanResult({ done, errors });
      const message =
        done > 0
          ? t(mode === 'trash' ? 'autoCleanDoneTrashed' : 'autoCleanDoneArchived').replace('{n}', String(done))
          : t('autoCleanFailed');
      notifyNote(null, message, errors.length > 0 ? (done > 0 ? 'warning' : 'error') : 'success');
      if (notifySettings.recordEnabled !== false) {
        const summary = [
          done > 0 ? message : '',
          errors.length > 0 ? t('autoCleanResultFailed').replace('{n}', String(errors.length)) : '',
        ]
          .filter(Boolean)
          .join(' · ');
        appendNotifyLog(
          {
            id: 'cleanup-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
            kind: 'cleanup',
            sessionId: null,
            workspaceId: null,
            workspace: '',
            title: t('autoCleanTitle'),
            summary: summary || t('autoCleanFailed'),
            at: Date.now(),
            read: true,
            muted: false,
          },
          notifySettings.historyDays,
        );
        setNotifyLog(readNotifyLog());
      }
      refresh();
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    } finally {
      setAutoCleanBusy(false);
    }
  };

  return {
    saveAutoClean,
    openAutoClean,
    patchAutoClean,
    toggleAutoCleanItem,
    toggleAllAutoClean,
    runAutoClean,
  };
}
