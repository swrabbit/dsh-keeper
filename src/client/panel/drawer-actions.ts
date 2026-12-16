/**
 * 面板抽屉动作层：搜索/统计抽屉的开合与退场淡出、拖宽（指针拖动 + 方向键 + Home/End）、
 * 宽度提示气泡、抽屉定位与遮罩样式、正文搜索的防抖执行。
 *
 * 原先是 MainPanel 内约 300 行闭包；抽屉的开合状态仍由外壳持有，这里只接收 deps 并返回动作与样式，
 * 因而 useMemo/useEffect 依然留在外壳，调用顺序不变。
 */
import { DRAWER_DEFAULT_WIDTH, DRAWER_MAX_WIDTH, DRAWER_MIN_WIDTH, clampDrawerWidth, writeUiPrefs } from '../state/prefs.js';
import type { DrawerRect, DrawerTipState } from './panel-drawers.js';
import type { SessionListRow } from '../views/sessions/sessions-tab.js';
import type { ToastState } from '../ui/primitives.js';

/** 抽屉动作层入参：开合、宽度与拖拽相关的状态和 ref 由外壳注入。 */
export interface DrawerActionsDeps {
  t: (key: string) => string;
  bridge: { api(method: string, payload?: unknown): Promise<any> };
  sessions: SessionListRow[];
  paneRef: { current: HTMLElement | null };
  searchRect: DrawerRect | null;
  statsRect: DrawerRect | null;
  searchOpen: boolean;
  statsOpen: boolean;
  searchClosing: boolean;
  statsClosing: boolean;
  setSearchOpen: (value: boolean) => void;
  setStatsOpen: (value: boolean) => void;
  setSearchClosing: (value: boolean) => void;
  setStatsClosing: (value: boolean) => void;
  setSearchRect: (value: DrawerRect | null) => void;
  setStatsRect: (value: DrawerRect | null) => void;
  searchCloseTimerRef: { current: ReturnType<typeof setTimeout> | null };
  statsCloseTimerRef: { current: ReturnType<typeof setTimeout> | null };
  searchBtnRef: { current: HTMLElement | null };
  statsBtnRef: { current: HTMLElement | null };
  drawerWidth: number;
  setDrawerWidth: (value: number) => void;
  drawerTip: DrawerTipState | null;
  setDrawerTip: (value: DrawerTipState | null) => void;
  drawerTipTimerRef: { current: ReturnType<typeof setTimeout> | null };
  drawerTipPosRef: { current: DrawerTipState };
  searchQuery: string;
  searchWorkspace: string;
  searchDays: number;
  searchRoles: string;
  searchSigRef: { current: string };
  searchAbortRef: { current: number };
  searchBusy: boolean;
  setSearchTouched: (value: boolean) => void;
  setSearchMatches: (value: unknown[]) => void;
  setSearchScanned: (value: number) => void;
  setSearchTruncated: (value: boolean) => void;
  setSearchBusy: (value: boolean) => void;
  setToast: (value: ToastState | null) => void;
}

/** 造抽屉动作：开合与退场淡出、指针和键盘拖宽、宽度提示、定位样式，以及正文搜索的防抖执行。 */
export function createDrawerActions(deps: DrawerActionsDeps) {
  const {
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
  } = deps;

  const measurePaneRect = () => {
    const node = paneRef.current;
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
  };

  // 关闭后把焦点交回触发按钮，并临时静音该按钮的 Tip，避免刚关就冒出气泡。
  const focusAfterClose = (node: HTMLElement | null | undefined) => {
    if (!node || typeof node.focus !== 'function') return;
    node.dataset.tipSilent = 'true';
    node.focus();
    setTimeout(() => {
      delete node.dataset.tipSilent;
    }, 500);
  };

  function openStats() {
    if (searchOpen) closeSearch();
    if (statsCloseTimerRef.current) {
      clearTimeout(statsCloseTimerRef.current);
      statsCloseTimerRef.current = null;
    }
    setStatsClosing(false);
    setStatsRect(measurePaneRect());
    setStatsOpen(true);
  }

  function closeStats() {
    if (!statsOpen || statsClosing) return;
    setStatsClosing(true);
    if (statsCloseTimerRef.current) clearTimeout(statsCloseTimerRef.current);
    statsCloseTimerRef.current = setTimeout(() => {
      statsCloseTimerRef.current = null;
      setStatsOpen(false);
      setStatsClosing(false);
      focusAfterClose(statsBtnRef.current);
    }, 240);
  }

  function openSearch() {
    if (statsOpen) closeStats();
    if (searchCloseTimerRef.current) {
      clearTimeout(searchCloseTimerRef.current);
      searchCloseTimerRef.current = null;
    }
    setSearchClosing(false);
    setSearchRect(measurePaneRect());
    setSearchOpen(true);
  }

  function closeSearch() {
    if (!searchOpen || searchClosing) return;
    setSearchClosing(true);
    if (searchCloseTimerRef.current) clearTimeout(searchCloseTimerRef.current);
    searchCloseTimerRef.current = setTimeout(() => {
      searchCloseTimerRef.current = null;
      setSearchOpen(false);
      setSearchClosing(false);
      focusAfterClose(searchBtnRef.current);
    }, 240);
  }

  const searchDrawerWidth = searchRect ? clampDrawerWidth(drawerWidth, searchRect.width) : 0;
  const statsDrawerWidth = statsRect ? clampDrawerWidth(drawerWidth, statsRect.width) : 0;

  const searchScrimStyle = searchRect
    ? { top: searchRect.top, left: searchRect.left, width: searchRect.width, height: searchRect.height }
    : null;
  const searchDrawerStyle = searchRect
    ? {
        top: searchRect.top,
        left: searchRect.left + searchRect.width - searchDrawerWidth,
        height: searchRect.height,
        width: searchDrawerWidth,
      }
    : null;

  const statsScrimStyle = statsRect
    ? { top: statsRect.top, left: statsRect.left, width: statsRect.width, height: statsRect.height }
    : null;
  const statsDrawerStyle = statsRect
    ? {
        top: statsRect.top,
        left: statsRect.left + statsRect.width - statsDrawerWidth,
        height: statsRect.height,
        width: statsDrawerWidth,
      }
    : null;

  const runSearch = async () => {
    const value = searchQuery.trim();
    if (!value) return;
    searchSigRef.current = [value, searchWorkspace, searchDays, searchRoles].join('|');
    const run = searchAbortRef.current + 1;
    searchAbortRef.current = run;
    setSearchTouched(true);
    setSearchBusy(true);
    setSearchMatches([]);
    setSearchScanned(0);
    setSearchTruncated(false);
    const ids = sessions
      .filter((session) => session && typeof session.id === 'string')
      .filter((session) => searchWorkspace === 'all' || session.workspaceId === searchWorkspace)
      .filter((session) => {
        if (!searchDays) return true;
        const at = Number(session.updatedAt) || 0;
        return at >= Date.now() - searchDays * 86400000;
      })
      .map((session) => session.id);
    try {
      const result = await bridge.api('searchSessions', { query: value, roles: searchRoles, sessionIds: ids });
      if (run !== searchAbortRef.current) return;
      setSearchMatches(Array.isArray(result?.matches) ? result.matches : []);
      setSearchScanned(Number(result?.scanned) || 0);
      setSearchTruncated(result?.truncated === true);
    } catch {
      if (run !== searchAbortRef.current) return;
      setSearchMatches([]);
      setSearchScanned(0);
      setSearchTruncated(false);
      setToast({ text: t('searchFailed'), tone: 'error' });
    } finally {
      if (run === searchAbortRef.current) setSearchBusy(false);
    }
  };

  const cancelSearch = () => {
    searchAbortRef.current += 1;
    setSearchBusy(false);
  };

  const applyDrawerWidth = (width: number) => {
    const next = Math.max(DRAWER_MIN_WIDTH, Math.round(width));
    if (next === drawerWidth) return;
    setDrawerWidth(next);
    writeUiPrefs({ drawerWidth: next });
  };

  const resetDrawerWidth = () => {
    setDrawerWidth(DRAWER_DEFAULT_WIDTH);
    writeUiPrefs({ drawerWidth: DRAWER_DEFAULT_WIDTH });
  };

  const startDrawerResize = (event: PointerEvent, rect: DrawerRect | null) => {
    if (!rect) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = clampDrawerWidth(drawerWidth, rect.width);
    const aside = (event.currentTarget as HTMLElement | null)?.parentElement;
    let live = startWidth;
    try {
      (event.currentTarget as Element).setPointerCapture(event.pointerId);
    } catch (error) {
      /* pointer capture is best effort */
    }
    const move = (moveEvent: PointerEvent) => {
      live = clampDrawerWidth(startWidth - (moveEvent.clientX - startX), rect.width);
      if (aside) {
        aside.style.width = live + 'px';
        aside.style.left = rect.left + rect.width - live + 'px';
      }
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      const next = Math.round(live);
      if (next !== drawerWidth) {
        setDrawerWidth(next);
        writeUiPrefs({ drawerWidth: next });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const onDrawerResizeKeyDown = (event: KeyboardEvent, rect: DrawerRect | null) => {
    if (!rect) return;
    const current = clampDrawerWidth(drawerWidth, rect.width);
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(current + 24, rect.width));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(current - 24, rect.width));
    } else if (event.key === 'Home') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(DRAWER_MIN_WIDTH, rect.width));
    } else if (event.key === 'End') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(DRAWER_MAX_WIDTH, rect.width));
    }
  };

  const hideDrawerTip = () => {
    if (drawerTipTimerRef.current) {
      clearTimeout(drawerTipTimerRef.current);
      drawerTipTimerRef.current = null;
    }
    setDrawerTip(null);
  };

  const showDrawerTip = (event: PointerEvent) => {
    drawerTipPosRef.current = { x: event.clientX, y: event.clientY };
    if (drawerTipTimerRef.current) clearTimeout(drawerTipTimerRef.current);
    drawerTipTimerRef.current = setTimeout(() => {
      drawerTipTimerRef.current = null;
      setDrawerTip({ ...drawerTipPosRef.current });
    }, 320);
  };

  const moveDrawerTip = (event: PointerEvent) => {
    drawerTipPosRef.current = { x: event.clientX, y: event.clientY };
    if (drawerTip) setDrawerTip({ x: event.clientX, y: event.clientY });
  };

  return {
    openStats,
    closeStats,
    openSearch,
    closeSearch,
    runSearch,
    cancelSearch,
    applyDrawerWidth,
    resetDrawerWidth,
    startDrawerResize,
    onDrawerResizeKeyDown,
    hideDrawerTip,
    showDrawerTip,
    moveDrawerTip,
    measurePaneRect,
    searchDrawerWidth,
    statsDrawerWidth,
    searchScrimStyle,
    searchDrawerStyle,
    statsScrimStyle,
    statsDrawerStyle,
  };
}
