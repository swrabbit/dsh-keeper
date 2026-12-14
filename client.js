/**
 * DSH Keeper — client half.
 *
 * Registers the sidebar panel launcher, the main management panel, a
 * Settings → Plugins page and a row in the panel list's More menu. The UI is
 * built from plain React elements and host theme tokens only: no harness
 * client packages are required.
 */
import { LEGACY_BUNDLE, MORE_PANEL_ID, MORE_ROW_BROWSE, MORE_ROW_CREATE, PANEL_ID, PLUGINS_PANEL_ID, SELF_BUNDLES } from './src/shared/constants.js';
import { applyPlugin } from './src/client/apply.js';

import { normalizeNotifySettings, readNotifyLog, notifyUnreadCount, notifyMarker } from './src/client/views/notify/notify-policy.js';

import { TrashTab } from './src/client/views/trash/trash-tab.js';

import { createExportActions, EXPORT_FORMATS } from './src/client/panel/export-actions.js';

import { SessionsTab, GROUP_ANIM_MS } from './src/client/views/sessions/sessions-tab.js';
import { NotifyTab } from './src/client/views/notify/notify-tab.js';
import { createPluginsTab } from './src/client/views/plugins/plugins-tab.js';
import { buildTabs } from './src/client/panel/panel-tabs.js';
import { createPanelActions } from './src/client/panel/panel-actions.js';
import { createNotifyActions } from './src/client/panel/notify-actions.js';
import { createPluginPanelHelpers, DETAIL_ANIM_MS } from './src/client/panel/plugin-helpers.js';
import { PanelHead } from './src/client/panel/panel-head.js';
import { PanelFooter } from './src/client/panel/panel-footer.js';
import { useNotifyEffects } from './src/client/panel/use-notify-effects.js';
import { useLiveSync } from './src/client/panel/use-live-sync.js';
import { PanelDialogs } from './src/client/panel/panel-overlays.js';
import { useBackToTop } from './src/client/panel/panel-scroll.js';
import { createDrawerActions } from './src/client/panel/drawer-actions.js';
import { createGroupCollapse } from './src/client/panel/group-collapse.js';
import { createAutoCleanActions } from './src/client/panel/auto-clean-actions.js';
import { createNotifyScroll } from './src/client/panel/notify-scroll.js';
import { createPanelNav } from './src/client/panel/panel-nav.js';
import { createPanelInlineMeta } from './src/client/views/plugins/panel-inline-meta.js';
import {
  filterVisibleSessions,
  groupSessionsByWorkspace,
  sortSessionsBySize,
  pickBlankSessions,
  toggleSelectedId,
  addSelectedIds,
  removeSelectedIds,
  isGroupFullySelected,
} from './src/client/panel/session-model.js';
import { useKeeperStore } from './src/client/state/keeper-store.js';
import { createPluginRowViews } from './src/client/views/plugins/row-view.js';
import { createPluginCatalog } from './src/client/views/plugins/catalog.js';
import { normalizeAutoCleanSettings, buildAutoCleanCandidates, summarizeAutoCleanScope } from './src/client/views/auto-clean-policy.js';

import { UPDATE_CHECK_INTERVAL, readLastUpdateCheck, writeLastUpdateCheck, writeUpdateCache, writeUiPrefs } from './src/client/state/prefs.js';
import { getIconBoundary, BootstrapSkeleton } from './src/client/ui/skeleton.js';

import { showActionNote } from './src/client/ui/action-notes.js';

import { fmtBytes, fmtStamp } from './src/client/core/format.js';

import { computeSessionStats } from './src/client/core/stats.js';
import { React, setReact } from './src/client/core/react.js';
import { BanIcon, PanelIcon } from './src/client/ui/icons.js';

(function dshKeeperModule() {


/* ------------------------------------------------ session row hover preview */

const ROW_PREVIEW_DELAY = 400;
let rowPreviewEl = null;
let rowPreviewTimer = 0;
let rowPreviewPointer = { x: 0, y: 0 };
let rowPreviewRow = null;
let rowPreviewSession = null;
let rowPreviewGroup = '';

function ensureRowPreviewEl() {
  if (rowPreviewEl && typeof document !== 'undefined' && document.body && document.body.contains(rowPreviewEl)) return rowPreviewEl;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.className = 'ss-rowpreview';
  el.setAttribute('role', 'tooltip');
  el.style.visibility = 'hidden';
  document.body.appendChild(el);
  rowPreviewEl = el;
  const hideOnViewport = () => hideRowPreview();
  window.addEventListener('scroll', hideOnViewport, true);
  window.addEventListener('resize', hideOnViewport);
  return el;
}

function hideRowPreview() {
  if (rowPreviewTimer) {
    clearTimeout(rowPreviewTimer);
    rowPreviewTimer = 0;
  }
  rowPreviewRow = null;
  rowPreviewSession = null;
  rowPreviewGroup = '';
  if (rowPreviewEl) rowPreviewEl.style.visibility = 'hidden';
}

function rowPreviewActionsLeft(rowEl) {
  try {
    const actions = rowEl && rowEl.querySelector('.ss-rowactions');
    if (actions) return actions.getBoundingClientRect().left - 8;
  } catch {
    /* ignore */
  }
  return typeof window !== 'undefined' ? window.innerWidth - 8 : 0;
}

function placeRowPreview(pointer) {
  if (!rowPreviewEl) return;
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const vh = (typeof window !== 'undefined' && window.innerHeight) || 0;
  const bw = rowPreviewEl.offsetWidth || 0;
  const bh = rowPreviewEl.offsetHeight || 0;
  const actionsLeft = rowPreviewActionsLeft(rowPreviewRow);
  const rowRect =
    rowPreviewRow && typeof rowPreviewRow.getBoundingClientRect === 'function'
      ? rowPreviewRow.getBoundingClientRect()
      : null;
  /* 窄屏：按钮区左侧放不下整张卡片时，改为锚定在行的下方/上方，避免压住右侧按钮 */
  if (rowRect && actionsLeft - 8 < bw + 8) {
    let left = Math.max(8, Math.min(rowRect.left, Math.max(8, vw - bw - 8)));
    let top = rowRect.bottom + 6;
    if (top + bh > vh - 8) top = Math.max(8, rowRect.top - bh - 6);
    top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
    rowPreviewEl.style.left = `${Math.round(left)}px`;
    rowPreviewEl.style.top = `${Math.round(top)}px`;
    rowPreviewEl.style.visibility = 'visible';
    return;
  }
  let left = (pointer.x || 0) - bw / 2;
  left = Math.min(left, actionsLeft - bw);
  left = Math.max(8, Math.min(left, Math.max(8, vw - bw - 8)));
  let top = (pointer.y || 0) - bh - 10;
  if (top < 8) top = (pointer.y || 0) + 10;
  top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
  rowPreviewEl.style.left = `${Math.round(left)}px`;
  rowPreviewEl.style.top = `${Math.round(top)}px`;
  rowPreviewEl.style.visibility = 'visible';
}

function fillRowPreview(session, t, groupTitle, actionsText) {
  const el = ensureRowPreviewEl();
  if (!el) return;
  el.textContent = '';
  const title = document.createElement('div');
  title.className = 'ss-rp-title';
  title.textContent = session.title || session.id || '';
  el.appendChild(title);
  const pathText = [groupTitle, session.workspacePath].filter(Boolean).join(' · ');
  if (pathText) {
    const path = document.createElement('div');
    path.className = 'ss-rp-path';
    path.textContent = pathText;
    el.appendChild(path);
  }
  const line = document.createElement('div');
  line.className = 'ss-rp-line';
  const msgs = document.createElement('span');
  msgs.textContent = t('messagesN').replace('{n}', String(session.messageCount ?? 0));
  line.appendChild(msgs);
  const size = document.createElement('span');
  size.textContent = fmtBytes(session.sizeBytes);
  line.appendChild(size);
  if (session.updatedAt) {
    const when = document.createElement('span');
    when.textContent = t('rowPreviewUpdated').replace('{time}', fmtStamp(session.updatedAt));
    line.appendChild(when);
  }
  if (session.running) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge running';
    badge.textContent = t('running');
    line.appendChild(badge);
  }
  if (session.archived) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge archived';
    badge.textContent = t('archived');
    line.appendChild(badge);
  }
  if (session.blank) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge blank';
    badge.textContent = t('blank');
    line.appendChild(badge);
  }
  el.appendChild(line);
  const sep = document.createElement('div');
  sep.className = 'ss-rp-sep';
  el.appendChild(sep);
  const foot = document.createElement('div');
  foot.className = 'ss-rp-foot';
  foot.textContent = t('rowPreviewFoot').replace(
    '{actions}',
    actionsText || [t('open'), t('archive'), t('deleteSession'), t('exportAction')].join(' / '),
  );
  el.appendChild(foot);
}

function scheduleRowPreview(event, session, t, groupTitle, actionsText, delay) {
  if (!event || typeof document === 'undefined') return;
  hideRowPreview();
  if (!ensureRowPreviewEl()) return;
  rowPreviewSession = session;
  rowPreviewGroup = groupTitle || '';
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  rowPreviewRow = event.currentTarget && event.currentTarget.closest ? event.currentTarget.closest('.ss-row') : null;
  const wait = Number.isFinite(delay) ? delay : ROW_PREVIEW_DELAY;
  rowPreviewTimer = setTimeout(() => {
    rowPreviewTimer = 0;
    if (!rowPreviewSession || !rowPreviewRow || rowPreviewRow.isConnected === false) {
      hideRowPreview();
      return;
    }
    fillRowPreview(rowPreviewSession, t, rowPreviewGroup, actionsText);
    placeRowPreview(rowPreviewPointer);
  }, wait);
}

function moveRowPreview(event) {
  if (!event) return;
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  if (rowPreviewEl && rowPreviewEl.style.visibility === 'visible' && rowPreviewRow) {
    placeRowPreview(rowPreviewPointer);
  }
}/**
 * Sidebar launcher: the panel mark plus a small unread dot. `sidebar.panellist`
 * has no badge channel, so the dot is drawn inside our own icon component.
 */
function SidebarLauncher(props) {
  const size = Number(props?.size) || 16;
  const t = props?.t;
  const [marker, setMarker] = React.useState(() => notifyMarker(readNotifyLog()));
  React.useEffect(() => {
    const sync = () => setMarker(notifyMarker(readNotifyLog()));
    sync();
    window.addEventListener('dsh-keeper:notify-log', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('dsh-keeper:notify-log', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const label = typeof t === 'function' ? t('unreadDotAria') : 'Unread notifications';
  return React.createElement(
    'span',
    { className: 'ss-launcherwrap', style: { width: size, height: size } },
    React.createElement(PanelIcon, { size, active: Boolean(props?.active) }),
    marker.count > 0
      ? React.createElement('span', {
          className: 'ss-dot ss-launcherdot',
          'data-state': marker.state,
          role: 'status',
          'aria-label': label,
          title: label,
        })
      : null,
  );
}/**
 * Renders another sidebar entry's own glyph from its stored Slot entry: the
 * icon component is the exact function the sidebar itself renders with
 * {size, active}. A local boundary keeps one bad glyph from blanking the page.
 */function PanelGlyph(props) {
  const size = Number(props?.size) || 16;
  const component = props?.component;
  const fallback = React.createElement(PanelIcon, { size });
  const renderable =
    typeof component === 'function' ||
    (component !== null && typeof component === 'object' && Boolean(component.$$typeof));
  if (!renderable) return fallback;
  const Boundary = getIconBoundary();
  return React.createElement(Boundary, { fallback }, React.createElement(component, { size, active: false }));
}/* ---------------------------------------------------------------- dialogs */

/* --- quick jump palette (vanilla DOM; react-dom is not available in the plugin bundle) --- */

function MainPanel(props) {
  const { t, bridge, getSessions } = props;
  // 面板壳层共享状态收在 keeper-store：首帧先画上次的快照（stale-while-revalidate），
  // 因为 bootstrap 会在宿主首轮调用时解码全部会话日志。
  const {
    boot,
    setBoot,
    loadError,
    setLoadError,
    busy,
    setBusy,
    tab,
    setTab,
    selected,
    setSelected,
    toast,
    setToast,
    toastHovered,
    setToastHovered,
    confirm,
    setConfirm,
    outcome,
    setOutcome,
    tick,
    setTick,
    reloadKey,
    setReloadKey,
    query,
    setQuery,
    sort,
    setSort,
    sortOpen,
    setSortOpen,
    visiblePaths,
    setVisiblePaths,
    collapsedGroups,
    setCollapsedGroups,
    closingGroups,
    setClosingGroups,
    groupTimersRef,
    groupNodeRefs,
    openingGroupsRef,
    sessionStatusFilter,
    setSessionStatusFilter,
    panelQuery,
    setPanelQuery,
    scopeFilter,
    setScopeFilter,
    statusFilter,
    setStatusFilter,
    originFilter,
    setOriginFilter,
    copiedId,
    setCopiedId,
    othersOpen,
    setOthersOpen,
    hidden,
    setHidden,
    inventory,
    setInventory,
    pluginUpdates,
    setPluginUpdates,
    updatesBannerClosed,
    setUpdatesBannerClosed,
    updatesOnly,
    setUpdatesOnly,
    updatesOnlySnapshotRef,
    updatesBusy,
    setUpdatesBusy,
    updatesError,
    setUpdatesError,
    updatingKey,
    setUpdatingKey,
    updateTagHoverKey,
    setUpdateTagHoverKey,
    pendingEffect,
    setPendingEffect,
    updatePhase,
    setUpdatePhase,
    updateElapsed,
    setUpdateElapsed,
    profileOverrides,
    setProfileOverrides,
    expandedPanels,
    setExpandedPanels,
    closingDetails,
    setClosingDetails,
    translations,
    setTranslations,
    drawerWidth,
    setDrawerWidth,
    drawerTip,
    setDrawerTip,
    notifyPermission,
    setNotifyPermission,
    notifyHelpOpen,
    setNotifyHelpOpen,
    notifyBusy,
    setNotifyBusy,
    notifyLog,
    setNotifyLog,
    notifyVisible,
    setNotifyVisible,
    notifyCollapsed,
    setNotifyCollapsed,
    notifyHint,
    setNotifyHint,
    qjKeys,
    setQjKeys,
    exportTarget,
    setExportTarget,
    exportMerge,
    setExportMerge,
    exportFormat,
    setExportFormat,
    autoCleanOpen,
    setAutoCleanOpen,
    autoCleanDraft,
    setAutoCleanDraft,
    autoCleanSelected,
    setAutoCleanSelected,
    autoCleanBusy,
    setAutoCleanBusy,
    autoCleanResult,
    setAutoCleanResult,
    statsRange,
    setStatsRange,
    statsWorkspace,
    setStatsWorkspace,
    statsMetric,
    setStatsMetric,
    statsOpen,
    setStatsOpen,
    statsClosing,
    setStatsClosing,
    statsRect,
    setStatsRect,
    searchOpen,
    setSearchOpen,
    searchClosing,
    setSearchClosing,
    searchRect,
    setSearchRect,
    searchQuery,
    setSearchQuery,
    searchWorkspace,
    setSearchWorkspace,
    searchDays,
    setSearchDays,
    searchRoles,
    setSearchRoles,
    searchBusy,
    setSearchBusy,
    searchTouched,
    setSearchTouched,
    searchMatches,
    setSearchMatches,
    searchScanned,
    setSearchScanned,
    searchTruncated,
    setSearchTruncated,
    searchAbortRef,
    searchSigRef,
  } = useKeeperStore(bridge);
  const statsBtnRef = React.useRef(null);
  const statsCloseTimerRef = React.useRef(null);
  const drawerTipTimerRef = React.useRef(null);
  const drawerTipPosRef = React.useRef({ x: 0, y: 0 });
  const searchBtnRef = React.useRef(null);
  const searchCloseTimerRef = React.useRef(null);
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
  const {
    show: showBackTop,
    handleScroll: handleRootScroll,
    backToTop,
    reset: resetBackTop,
  } = useBackToTop(() => (tab === 'panels' ? panelsListRef.current : paneRef.current || rootRef.current));
  const rootRef = React.useRef(null);
  const exportAnchorRef = React.useRef(null);
  const panelsListRef = React.useRef(null);
  const paneRef = React.useRef(null);
  const bootJsonRef = React.useRef('');
  const pendingEffectTimerRef = React.useRef(null);
  React.useEffect(
    () => () => {
      if (pendingEffectTimerRef.current) clearTimeout(pendingEffectTimerRef.current);
      pendingEffectTimerRef.current = null;
    },
    [],
  );
  const detailTimersRef = React.useRef(new Map());
  const detailNodeRefs = React.useRef(new Map());
  // Sidebar panels that were seen while enabled: when a plugin is disabled at
  // runtime its sidebar registration disappears, so we remember the row and
  // keep offering "Enable" right where the user disabled it.
  const panelMemoryRef = React.useRef(
    new Map(Object.entries((bridge && bridge.panelMemory) || {})),
  );
  const panelMemoryJsonRef = React.useRef('');
  const toastTimer = React.useRef(null);
  const notifyHelpAnchorRef = React.useRef(null);
  const notifyFileRef = React.useRef(null);
  const pendingSoundGroupRef = React.useRef('normal');
  const notifySaveTimerRef = React.useRef(null);
  const notifyLogRef = React.useRef(null);
  const notifyActionsRef = React.useRef(null);
  const notifyLogLayoutRef = React.useRef({ firstId: null, scrollHeight: 0 });
  const notifyShown = Math.min(notifyVisible, notifyLog.length);
  const notifyHintTimerRef = React.useRef(null);
  const notifyHintKeyRef = React.useRef(0);
  const notifyLoadAtRef = React.useRef(0);

  // 通知域副作用（日志订阅、权限刷新、帮助卡片、列表布局与提示清理）收在 use-notify-effects。
  useNotifyEffects({
    t,
    notifyNote: (...args) => notifyNote(...args),
    setNotifyLog,
    setNotifyCollapsed,
    setNotifyPermission,
    notifyHelpOpen,
    setNotifyHelpOpen,
    notifyPermission,
    notifyHelpAnchorRef,
    notifyLog,
    notifyVisible,
    tab,
    notifyCollapsed,
    notifyLogRef,
    notifyActionsRef,
    notifyLogLayoutRef,
    notifyHintTimerRef,
  });

  // 通知列表滚动加载与「已加载 / 全部加载完」提示收在 notify-scroll。
  const { handleNotifyScroll } = createNotifyScroll({
    t,
    notifyHintTimerRef,
    notifyHintKeyRef,
    setNotifyHint,
    notifyShown,
    notifyLog,
    notifyLoadAtRef,
    setNotifyVisible,
  });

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

  const refresh = () => setReloadKey((key) => key + 1);

  React.useEffect(() => {
    writeUiPrefs({ sort });
  }, [sort]);

  React.useEffect(() => {
    writeUiPrefs({ visiblePaths: [...visiblePaths] });
  }, [visiblePaths]);

  React.useEffect(() => {
    writeUiPrefs({ collapsedGroups: [...collapsedGroups] });
  }, [collapsedGroups]);

  React.useEffect(() => {
    writeUiPrefs({ sessionStatusFilter });
  }, [sessionStatusFilter]);

  // 会话目录实时同步（目录订阅、详情队列、兜底轮询）收在 use-live-sync。
  useLiveSync({
    bridge,
    getSessions,
    bootJsonRef,
    setBoot,
    setHidden,
    setLoadError,
    reloadKey,
  });

  const notifySettings = normalizeNotifySettings(
    boot && boot.state && boot.state.settings ? boot.state.settings.notifications : null,
  );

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

  const panels = React.useMemo(() => bridge.listPanels(), [tick]);

  // 面板跳转（打开路径 / 会话 / 设置页 / 通知点开会话 / 侧栏入口判定）收在 panel-nav。
  const { openWorkspacePath, openSessionSafe, openSettings, notifyOpenSession, pluginHasSidebarPanel } =
    createPanelNav({
      t,
      bridge,
      panels,
      setToast,
      hideRowPreview,
    });

  React.useEffect(() => {
    if (tab !== 'panels') return undefined;
    let alive = true;
    const fallback = () => bridge.api('pluginInventory', {});
    bridge
      .api('pluginScopes', {})
      .catch(fallback)
      .then((value) => {
        if (alive) setInventory(value && Array.isArray(value.items) ? value : { supported: false, items: [] });
      })
      .catch(() => {
        if (alive) setInventory({ supported: false, items: [] });
      });
    bridge
      .api('profileOverrides', {})
      .then((value) => {
        if (alive) setProfileOverrides(value && Array.isArray(value.overrides) ? value.overrides : []);
      })
      .catch(() => {
        if (alive) setProfileOverrides([]);
      });
    return () => {
      alive = false;
    };
  }, [tab, reloadKey, tick]);

  // Silent check on entering the plugin tab: coalesced to one per minute. The
  // result is cached so tags survive remounts and can render before this check
  // comes back. Manual checks always refresh.
  React.useEffect(() => {
    if (tab !== 'panels') return undefined;
    if (Date.now() - readLastUpdateCheck() < UPDATE_CHECK_INTERVAL) return undefined;
    let alive = true;
    bridge
      .api('checkPluginUpdates', { refresh: false })
      .then((value) => {
        if (!alive || !value || !Array.isArray(value.items)) return;
        writeLastUpdateCheck(Date.now());
        writeUpdateCache(value);
        setPluginUpdates(value);
        setUpdatesBannerClosed(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab]);

  React.useEffect(() => {
    bridge.applyHide([...hidden], panels);
  }, [hidden, panels, tick]);

  const settings = boot?.state?.settings ?? { deleteMode: 'trash', confirmPurge: true };
  const deleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const rowPreviewPref = settings.rowPreview ?? { enabled: true, delay: 400 };
  const rowPreviewEnabled = rowPreviewPref.enabled !== false;

  const sessions = React.useMemo(() => {
    const out = [];
    for (const workspace of boot?.workspaces ?? []) {
      for (const session of workspace.sessions ?? []) {
        out.push({
          ...session,
          workspaceId: workspace.id,
          workspaceTitle: workspace.title,
          workspacePath: workspace.path,
        });
      }
    }
    return out;
  }, [boot]);

  const stats = computeSessionStats(sessions, {
    range: statsRange,
    workspaceId: statsWorkspace,
    now: Date.now(),
  });

  // 抽屉开合 / 拖宽 / 提示气泡 / 定位样式 / 正文搜索收在 drawer-actions。
  const drawerActions = createDrawerActions({
    t,
    bridge,
    sessions,
    paneRef,
    searchRect,
    statsRect,
    searchOpen,
    statsOpen,
    searchClosing,
    statsClosing,
    setSearchOpen,
    setStatsOpen,
    setSearchClosing,
    setStatsClosing,
    setSearchRect,
    setStatsRect,
    searchCloseTimerRef,
    statsCloseTimerRef,
    searchBtnRef,
    statsBtnRef,
    drawerWidth,
    setDrawerWidth,
    drawerTip,
    setDrawerTip,
    drawerTipTimerRef,
    drawerTipPosRef,
    searchQuery,
    searchWorkspace,
    searchDays,
    searchRoles,
    searchSigRef,
    searchAbortRef,
    searchBusy,
    setSearchTouched,
    setSearchMatches,
    setSearchScanned,
    setSearchTruncated,
    setSearchBusy,
    setToast,
  });
  const {
    openStats,
    closeStats,
    openSearch,
    closeSearch,
    runSearch,
    cancelSearch,
    startDrawerResize,
    resetDrawerWidth,
    onDrawerResizeKeyDown,
    hideDrawerTip,
    showDrawerTip,
    moveDrawerTip,
    searchDrawerWidth,
    statsDrawerWidth,
    searchScrimStyle,
    searchDrawerStyle,
    statsScrimStyle,
    statsDrawerStyle,
    measurePaneRect,
  } = drawerActions;

  React.useEffect(() => () => {
    if (statsCloseTimerRef.current) clearTimeout(statsCloseTimerRef.current);
  }, []);

  React.useEffect(() => {
    if (!statsOpen) return undefined;
    const onResize = () => setStatsRect(measurePaneRect());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeStats();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [statsOpen]);

  React.useEffect(() => {
    if (statsOpen) closeStats();
  }, [tab]);

  React.useEffect(() => () => {
    if (searchCloseTimerRef.current) clearTimeout(searchCloseTimerRef.current);
  }, []);

  React.useEffect(() => {
    if (!searchOpen) return undefined;
    const onResize = () => setSearchRect(measurePaneRect());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSearch();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [searchOpen]);

  React.useEffect(() => {
    if (searchOpen) closeSearch();
  }, [tab]);

  React.useEffect(() => {
    if (!searchOpen) return undefined;
    const value = searchQuery.trim();
    if (value.length === 0) {
      searchSigRef.current = '';
      setSearchTouched(false);
      setSearchMatches([]);
      setSearchScanned(0);
      setSearchTruncated(false);
      return undefined;
    }
    if (value.length < 2) return undefined;
    const signature = [value, searchWorkspace, searchDays, searchRoles].join('|');
    if (signature === searchSigRef.current) return undefined;
    if (searchBusy) return undefined;
    const timer = setTimeout(() => {
      void runSearch();
    }, 450);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery, searchWorkspace, searchDays, searchRoles, searchBusy]);

  const totalSize = sessions.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
  const runningCount = sessions.filter((session) => session.running).length;

  const trash = boot?.trash ?? [];
  const trashSize = trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);

  const listDeleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const listDeleteLabel = listDeleteMode === 'delete' ? t('deleteSession') : t('moveToTrash');
  const listDeleteHint = listDeleteMode === 'delete' ? t('deleteSessionHint') : t('trashSessionHint');

  // 会话列表模型（状态筛选 / 搜索排序 / 工作区分组 / 体积排序 / 多选集合操作）收在 session-model。
  const visible = React.useMemo(
    () => filterVisibleSessions(sessions, { query, sort, statusFilter: sessionStatusFilter, t }),
    [sessions, query, sort, sessionStatusFilter],
  );

  const groups = React.useMemo(() => groupSessionsByWorkspace(visible, t), [visible]);

  const topSizes = React.useMemo(() => sortSessionsBySize(sessions), [sessions]);

  const toggleSelect = (id) => setSelected((prev) => toggleSelectedId(prev, id));

  const selectMany = (ids) => setSelected((prev) => addSelectedIds(prev, ids));

  const unselectMany = (ids) => setSelected((prev) => removeSelectedIds(prev, ids));

  const groupAllSelected = (group) => isGroupFullySelected(group, selected);

  const blankSessions = React.useMemo(() => pickBlankSessions(sessions), [sessions]);

  // 面板动作（执行器 / 会话删除归档 / 撤销 / 回收站 / 空会话清理）收在 panel-actions。
  const {
    saveHidden,
    run,
    runNote,
    deleteSessionsFromList,
    archiveSessions,
    undo,
    restoreFromTrash,
    purgeFromTrash,
    emptyTrash,
    cleanBlank,
    askCleanBlank,
  } = createPanelActions({
    t,
    bridge,
    sessions,
    trash,
    trashSize,
    blankSessions,
    settings,
    panels,
    toast,
    busy,
    setHidden,
    setSelected,
    setConfirm,
    setOutcome,
    setToast,
    setBusy,
    setBoot,
    refresh,
    showActionNote,
  });

  // ---- 自动整理 ----
  const autoCleanSettings = React.useMemo(
    () => normalizeAutoCleanSettings(settings.autoClean),
    [settings.autoClean],
  );

  const autoCleanWorkspaces = React.useMemo(() => {
    const list = Array.isArray(boot?.workspaces) ? boot.workspaces : [];
    const seen = new Set();
    const out = [];
    const language = String((bridge && bridge.getLocaleId && bridge.getLocaleId()) || '').toLowerCase();
    const chinese = language.indexOf('zh') === 0;
    for (const workspace of list) {
      const id = String(workspace?.id ?? '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const title = String(workspace?.title || id);
      const label = title === 'default-workspace' && chinese ? t('defaultWorkspace') : title;
      out.push({ id, label });
    }
    return out;
  }, [boot, t]);

  const activeSessionId = React.useMemo(() => {
    const snapshot = getSessions && typeof getSessions === 'function' ? getSessions() : null;
    const list = snapshot && typeof snapshot.getSnapshot === 'function' ? snapshot.getSnapshot() : null;
    const byId = list && list.byId ? list.byId : {};
    const found = Object.values(byId).find((row) => row && (row.retainedBy?.mainView ?? 0) > 0);
    return found ? found.id : null;
  }, [sessions, getSessions]);

  const autoCleanScope = React.useMemo(
    () => summarizeAutoCleanScope(sessions, activeSessionId, autoCleanDraft || autoCleanSettings),
    [sessions, activeSessionId, autoCleanDraft, autoCleanSettings],
  );

  // 规则修改即时保存、打开预览重建候选、规则补丁、勾选切换、执行整理收在 auto-clean-actions。
  const autoCleanPreview = autoCleanDraft
    ? buildAutoCleanCandidates(sessions, activeSessionId, autoCleanDraft)
    : [];
  const autoCleanBadgeCount = autoCleanSettings.enabled
    ? buildAutoCleanCandidates(sessions, activeSessionId, autoCleanSettings).length
    : 0;

  // 规则即时落盘、打开预览重建候选、规则补丁、勾选切换、执行整理收在 auto-clean-actions。
  const {
    openAutoClean,
    patchAutoClean,
    toggleAutoCleanItem,
    toggleAllAutoClean,
    runAutoClean,
  } = createAutoCleanActions({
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
    notifyNote: (...args) => notifyNote(...args), // 通知动作工厂在本文件更靠后，用箭头包一层避免初始化前取值
    showActionNote,
    refresh,
  });

  // 分组折叠（分组键 / 工作区显示名 / 路径展开 / 展开收起动画）收在 group-collapse。
  const {
    groupKeyOf,
    workspaceDisplayName,
    toggleGroupPath,
    finishGroupClose,
    toggleGroupCollapsed,
  } = createGroupCollapse({
    t,
    bridge,
    GROUP_ANIM_MS,
    collapsedGroups,
    closingGroups,
    setClosingGroups,
    setCollapsedGroups,
    setVisiblePaths,
    groupTimersRef,
    groupNodeRefs,
    openingGroupsRef,
  });

  const workspaceIds = (workspace) => (workspace.sessions ?? []).map((session) => session.id);

  const { normalizeName, localeId, localizeText, inventoryItems, inventoryByKey, findInventory, scopesOf, isSessionOnly, scopeTag, scopeMatches, statusMatches, isInternalNode, originKeyOf, originMatches, scopeDetail, presetsDetail, shortSource, ORIGIN_LABELS, panelOrigin, isHostBundle, compatInfo, panelCompatChip, compatDetailNode, updatePhaseLabelKey, updateTagKeyOf } = createPluginCatalog({
    PANEL_ID,
    boot,
    bridge,
    inventory,
    originFilter,
    scopeFilter,
    statusFilter,
    t,
  });

  // 面板行内元信息收在 panel-inline-meta；徽标要用行视图工厂的 updateRowOf / planUpdatePlugin，
  // 所以用 getRowView 延迟取值，避免与 row-view 成环。
  const { renderPanelInlineMeta } = createPanelInlineMeta({
    t,
    panelOrigin,
    updateTagKeyOf,
    updatePhaseLabelKey,
    updatePhase,
    updatingKey,
    setUpdateTagHoverKey,
    getRowView: () => rowView,
  });

  // 插件面板辅助（阶段节点 / 只读原因 / 禁用原因 / 详情动画）收在 plugin-helpers。
  const {
    panelPhaseNode,
    panelReadOnlyText,
    clearDetailTimer,
    finishDetailClose,
  } = createPluginPanelHelpers({
    t,
    profileOverrides,
    detailTimersRef,
    detailNodeRefs,
    setExpandedPanels,
    setClosingDetails,
  });

  const rowView = createPluginRowViews({
    BanIcon,
    DETAIL_ANIM_MS,
    LEGACY_BUNDLE,
    SELF_BUNDLES,
    bridge,
    busy,
    clearDetailTimer,
    closingDetails,
    compatDetailNode,
    compatInfo,
    copiedId,
    detailNodeRefs,
    detailTimersRef,
    expandedPanels,
    finishDetailClose,
    isSessionOnly,
    localizeText,
    originFilter,
    othersOpen,
    panelOrigin,
    panelPhaseNode,
    panelQuery,
    panelReadOnlyText,
    pendingEffect,
    pendingEffectTimerRef,
    pluginHasSidebarPanel,
    pluginUpdates,
    presetsDetail,
    runNote,
    scopeDetail,
    scopeFilter,
    scopeTag,
    setClosingDetails,
    setConfirm,
    setCopiedId,
    setExpandedPanels,
    setInventory,
    setOriginFilter,
    setOthersOpen,
    setOutcome,
    setPanelQuery,
    setPendingEffect,
    setPluginUpdates,
    setScopeFilter,
    setStatusFilter,
    setToast,
    setTranslations,
    setUpdateElapsed,
    setUpdatePhase,
    setUpdatesBannerClosed,
    setUpdatesBusy,
    setUpdatesError,
    setUpdatesOnly,
    setUpdatingKey,
    shortSource,
    statusFilter,
    t,
    tab,
    translations,
    updatesBusy,
    updatesOnly,
    updatesOnlySnapshotRef,
    updatingKey,
  });

  const {
    expandDetail,
    collapseDetail,
    togglePanelDetails,
    renderDetailBlock,
    safeDetails,
    CJK_TEXT,
    descriptionKeyOf,
    translateDescription,
    descriptionNode,
    copiedTimer,
    copyIdNode,
    updateMap,
    updateRowOf,
    effectTagOf,
    exitUpdatesOnly,
    runUpdateCheck,
    planUpdatePlugin,
    runUpdatePlugin,
    panelDetails,
    pluginDisplayName,
    pluginDetails,
    pluginTag,
    isSelfEntry,
    canTogglePlugin,
    canUninstallPlugin,
    uninstallReason,
    removableDetail,
    togglePluginEnabled,
    askUninstallPlugin,
    managementControls,
  } = rowView;

  const { renderPanelsTab } = createPluginsTab({
    DETAIL_ANIM_MS,
    MORE_PANEL_ID,
    MORE_ROW_BROWSE,
    MORE_ROW_CREATE,
    PANEL_ID,
    PLUGINS_PANEL_ID,
    PanelGlyph,
    bridge,
    busy,
    clearDetailTimer,
    collapseDetail,
    detailNodeRefs,
    detailTimersRef,
    effectTagOf,
    exitUpdatesOnly,
    expandedPanels,
    findInventory,
    handleRootScroll: (...args) => handleRootScroll(...args), // 声明在本文件更靠后，用箭头包一层避免初始化前取值
    hidden,
    inventory,
    inventoryItems,
    localizeText,
    managementControls,
    normalizeName,
    originFilter,
    originMatches,
    othersOpen,
    panelDetails,
    panelMemoryJsonRef,
    panelMemoryRef,
    panelQuery,
    panels,
    panelsListRef,
    pluginDetails,
    pluginDisplayName,
    pluginUpdates,
    renderDetailBlock,
    renderPanelInlineMeta,
    runUpdateCheck,
    saveHidden,
    scopeFilter,
    scopeMatches,
    setClosingDetails,
    setExpandedPanels,
    setOriginFilter,
    setOthersOpen,
    setPanelQuery,
    setScopeFilter,
    setStatusFilter,
    setUpdatesBannerClosed,
    statusFilter,
    statusMatches,
    t,
    togglePanelDetails,
    updateTagHoverKey,
    updateTagKeyOf,
    updatesBannerClosed,
    updatesBusy,
    updatesError,
    updatesOnly,
  });

  // 通知动作（设置补丁与防抖保存 / 恢复默认 / 顶部提示 / 权限 / 测试通知 / 提示音）收在 notify-actions。
  const {
    notifyNote,
    updateNotify,
    resetNotify,
    grantNotifications,
    recheckNotifications,
    sendTestNotification,
    previewNotifySound,
    pickNotifySound,
    uploadNotifySound,
    clearNotifySound,
  } = createNotifyActions({
    t,
    bridge,
    boot,
    notifySettings,
    setBoot,
    setToast,
    setNotifyBusy,
    setNotifyPermission,
    notifyOpenSession,
    notifySaveTimerRef,
    notifyFileRef,
    pendingSoundGroupRef,
  });

  // 导出动作（单会话 / 合并 / 统计 CSV）收在 export-actions，工厂每次渲染重建以读到最新 state。
  const {
    mergeExportFormats,
    defaultExportFormat,
    exportExtension,
    exportFileNameFor,
    hostExportFormats,
    hostExportReady,
    openExport,
    saveExportDefault,
    runExport,
    mergeExportFileName,
    openMergeExport,
    runMergeExport,
    exportStatsCsv,
  } = createExportActions({
    t,
    bridge,
    boot,
    sessions,
    selected,
    exportAnchorRef,
    exportFormat,
    exportTarget,
    exportMerge,
    setExportTarget,
    setExportFormat,
    setExportMerge,
    setBusy,
    setToast,
    setBoot,
    notifyNote,
    stats,
  });

  const tabs = buildTabs({ t, sessions, trash, notifyLog, notifyUnreadCount });

  if (loadError && !boot) {
    return React.createElement(
      'div',
      { className: 'ss-root' },
      React.createElement(
        'div',
        { className: 'ss-page' },
        React.createElement('div', { className: 'ss-error' }, t('loadFailed').replace('{msg}', loadError)),
        React.createElement('button', { type: 'button', className: 'ss-btn', onClick: refresh }, t('retry')),
      ),
    );
  }

  return React.createElement(
    'div',
    { className: 'ss-root ss-main', ref: rootRef, onScroll: handleRootScroll },
    React.createElement(
      'div',
      { className: 'ss-page ss-page-main' },
      React.createElement(PanelHead, {
        t,
        runningCount,
        busy,
        openSettings,
        hidden,
        panelId: PANEL_ID,
        saveHidden,
        tabs,
        tab,
        setTab,
        hideRowPreview,
        resetBackTop,
      }),
      !boot
        ? React.createElement(BootstrapSkeleton)
        : React.createElement(
            'div',
            { key: tab, className: 'ss-pane ss-pane-main ss-fade' },
            tab === 'panels'
              ? React.createElement('div', { className: 'ss-panelswrap' }, renderPanelsTab())
              : React.createElement(
                  'div',
                  { className: 'ss-tabscroll', ref: paneRef, onScroll: handleRootScroll },
                  React.createElement(
                    'div',
                    { className: 'ss-tabinner' },
                    tab === 'sessions'
                      ? React.createElement(SessionsTab, {
                          t,
                          bridge,
                          sessions,
                          selected,
                          busy,
                          listDeleteLabel,
                          listDeleteHint,
                          toggleSelect,
                          openSessionSafe,
                          rowPreviewEnabled,
                          scheduleRowPreview,
                          moveRowPreview,
                          hideRowPreview,
                          rowPreviewPref,
                          run,
                          archiveSessions,
                          deleteSessionsFromList,
                          openExport,
                          query,
                          setQuery,
                          sort,
                          setSort,
                          sortOpen,
                          setSortOpen,
                          refresh,
                          notifyNote,
                          searchBtnRef,
                          searchOpen,
                          closeSearch,
                          openSearch,
                          statsBtnRef,
                          statsOpen,
                          closeStats,
                          openStats,
                          qjKeys,
                          openAutoClean,
                          autoCleanBadgeCount,
                          sessionStatusFilter,
                          setSessionStatusFilter,
                          blankSessions,
                          totalSize,
                          openMergeExport,
                          groups,
                          groupKeyOf,
                          workspaceDisplayName,
                          openWorkspacePath,
                          toggleGroupPath,
                          visiblePaths,
                          groupAllSelected,
                          selectMany,
                          unselectMany,
                          toggleGroupCollapsed,
                          collapsedGroups,
                          closingGroups,
                          finishGroupClose,
                          groupNodeRefs,
                          openingGroupsRef,
                          groupTimersRef,
                        })
                      : tab === 'trash'
                        ? React.createElement(TrashTab, {
                            busy,
                            emptyTrash,
                            purgeFromTrash,
                            restoreFromTrash,
                            selected,
                            setSelected,
                            t,
                            toggleSelect,
                            trash,
                            trashSize,
                          })
                        : React.createElement(NotifyTab, {
                            boot,
                            clearNotifySound,
                            grantNotifications,
                            handleNotifyScroll,
                            notifyActionsRef,
                            notifyBusy,
                            notifyCollapsed,
                            notifyFileRef,
                            notifyHelpAnchorRef,
                            notifyHelpOpen,
                            notifyHint,
                            notifyLog,
                            notifyLogRef,
                            notifyPermission,
                            notifySettings,
                            notifyShown,
                            openSessionSafe,
                            pendingSoundGroupRef,
                            pickNotifySound,
                            previewNotifySound,
                            recheckNotifications,
                            resetNotify,
                            sendTestNotification,
                            setConfirm,
                            setNotifyCollapsed,
                            setNotifyHelpOpen,
                            setNotifyLog,
                            setNotifyVisible,
                            t,
                            updateNotify,
                            uploadNotifySound,
                          })
                  ),
                ),
          ),
    ),
    React.createElement(PanelDialogs, {
      t,
      confirm,
      setConfirm,
      outcome,
      setOutcome,
      updatePhase,
      updatePhaseLabelKey,
      updateElapsed,
      exportTarget,
      exportMerge,
      mergeExportFormats,
      exportFormats: EXPORT_FORMATS,
      exportFormat,
      mergeExportFileName,
      exportFileNameFor,
      busy,
      setExportFormat,
      setExportTarget,
      setExportMerge,
      runMergeExport,
      runExport,
      saveExportDefault,
      autoCleanOpen,
      autoCleanDraft,
      autoCleanWorkspaces,
      autoCleanScope,
      autoCleanPreview,
      autoCleanSelected,
      blankCount: blankSessions.length,
      autoCleanBusy,
      autoCleanResult,
      toggleAutoCleanItem,
      toggleAllAutoClean,
      patchAutoClean,
      runAutoClean,
      setAutoCleanOpen,
      setAutoCleanResult,
      askCleanBlank,
    }),
    React.createElement(PanelFooter, {
      t,
      showBackTop,
      backToTop,
      searchOpen,
      searchClosing,
      searchScrimStyle,
      searchDrawerStyle,
      searchRect,
      searchDrawerWidth,
      drawerWidth,
      closeSearch,
      showDrawerTip,
      moveDrawerTip,
      hideDrawerTip,
      startDrawerResize,
      resetDrawerWidth,
      onDrawerResizeKeyDown,
      sessions,
      searchQuery,
      setSearchQuery,
      runSearch,
      searchBusy,
      searchWorkspace,
      setSearchWorkspace,
      searchDays,
      setSearchDays,
      searchRoles,
      setSearchRoles,
      searchScanned,
      cancelSearch,
      searchTouched,
      searchMatches,
      searchTruncated,
      openSessionSafe,
      statsOpen,
      statsClosing,
      statsScrimStyle,
      statsDrawerStyle,
      statsRect,
      statsDrawerWidth,
      closeStats,
      exportStatsCsv,
      stats,
      statsRange,
      setStatsRange,
      statsWorkspace,
      setStatsWorkspace,
      statsMetric,
      setStatsMetric,
      drawerTip,
      toast,
      setToastHovered,
      undo,
    }),
  );
}/* --------------------------------------------------------------- apply */

function apply(ctx) {
  return applyPlugin(ctx, { MainPanel, SidebarLauncher });
}

window.__ModuleLoader__.load({
  id: 'dsh-keeper-plugin',
  factory(require) {
    setReact(require('react'));
    return { name: 'dsh-keeper', inject: ['slots', 'locale', 'theme', 'layout', 'sessions', 'uiWorkspace'], apply };
  },
});
})();

