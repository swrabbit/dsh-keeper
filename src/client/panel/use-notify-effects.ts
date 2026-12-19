/**
 * 通知域副作用：日志订阅、系统权限刷新、权限帮助卡片、通知列表布局保持
 * 与滚动提示计时器清理。
 *
 * 迁出外壳只为让 MainPanel 专注装配；依赖数组与执行顺序与原实现逐条一致，
 * 任何一条被合并或移动都会改变「新记录不跳动」「右侧动作列不遮挡」等细节。
 */
import { React } from '../core/react.js';
import { copyPlainText } from '../ui/clipboard.js';
import { NOTIFY_LOG_KEY, readNotifyLog, notificationPermission } from '../views/notify/notify-policy.js';
import { UI_PREFS_KEY, readUiPrefs } from '../state/prefs.js';
import { notifyHelpPlatform, openNotifyHelpCard } from './notify-help.js';
import type { NotifyHelpAction } from './notify-help.js';
import type { ActionNoteTone } from '../ui/action-notes.js';

/** 日志事件是自定义事件，detail 里放的是新日志数组。 */
export interface NotifyEffectsDeps {
  t: (key: string) => string;
  notifyNote: (target: unknown, text: unknown, tone?: ActionNoteTone | null) => void;
  setNotifyLog: (rows: Array<Record<string, unknown>>) => void;
  setNotifyCollapsed: (value: boolean) => void;
  setNotifyPermission: (value: string) => void;
  notifyHelpOpen: boolean;
  setNotifyHelpOpen: (value: boolean) => void;
  notifyPermission: string;
  notifyHelpAnchorRef: { current: HTMLElement | null };
  notifyLog: Array<Record<string, unknown>>;
  notifyVisible: number;
  tab: string;
  notifyCollapsed: boolean;
  notifyLogRef: { current: HTMLElement | null };
  notifyActionsRef: { current: HTMLElement | null };
  notifyLogLayoutRef: { current: { firstId: unknown; scrollHeight: number } };
  notifyHintTimerRef: { current: ReturnType<typeof setTimeout> | null };
}

/** 通知域副作用：订阅日志、刷新权限、维护帮助卡片、保持列表布局、清理滚动提示计时器。 */
export function useNotifyEffects(deps: NotifyEffectsDeps) {
  const {
    t,
    notifyNote,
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
  } = deps;

  // 订阅宿主写入的新日志，并跟随本地存储变化同步折叠态
  React.useEffect(() => {
    const onLog = (event: Event) => {
      const detail = event ? (event as CustomEvent).detail : undefined;
      setNotifyLog(Array.isArray(detail) ? (detail as Array<Record<string, unknown>>) : readNotifyLog());
    };
    const onStorage = (event: StorageEvent) => {
      if (!event || event.key === NOTIFY_LOG_KEY) setNotifyLog(readNotifyLog());
      if (event && event.key === UI_PREFS_KEY) {
        setNotifyCollapsed(readUiPrefs().notifyCollapsed === true);
      }
    };
    window.addEventListener('dsh-omni-keeper:notify-log', onLog);
    window.addEventListener('storage', onStorage);
    setNotifyLog(readNotifyLog());
    return () => {
      window.removeEventListener('dsh-omni-keeper:notify-log', onLog);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // 权限是在系统/站点设置里授予的，窗口重新获得焦点或标签页恢复可见时重读一次
  React.useEffect(() => {
    const refresh = () => setNotifyPermission(notificationPermission());
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // 权限已不是 denied 时，帮助卡片自动收起
  React.useEffect(() => {
    if (notifyHelpOpen && notifyPermission !== 'denied') setNotifyHelpOpen(false);
  }, [notifyHelpOpen, notifyPermission]);

  // 帮助卡片跟随锚点：平台文案、复制设置路径、重新检测、Esc/点外部关闭
  React.useEffect(() => {
    if (!notifyHelpOpen) return undefined;
    const anchor = notifyHelpAnchorRef.current;
    if (!anchor) {
      setNotifyHelpOpen(false);
      return undefined;
    }
    const platform = notifyHelpPlatform();
    const steps =
      platform === 'win'
        ? [t('notifyHelpWinStep1'), t('notifyHelpWinStep2'), t('notifyHelpWinStep3')]
        : platform === 'mac'
          ? [t('notifyHelpMacStep1'), t('notifyHelpMacStep2'), t('notifyHelpMacStep3')]
          : [t('notifyHelpWebStep1'), t('notifyHelpWebStep2'), t('notifyHelpWebStep3')];
    const actions: NotifyHelpAction[] = [];
    if (platform === 'win') {
      actions.push({
        label: t('notifyHelpCopyPath'),
        onClick: () => {
          copyPlainText('ms-settings:notifications').then((ok) => {
            if (ok) notifyNote(anchor, t('notifyHelpCopied'));
          });
        },
      });
    }
    actions.push({
      label: t('notifyRecheck'),
      primary: true,
      onClick: () => {
        const next = notificationPermission();
        setNotifyPermission(next);
        if (next === 'granted') {
          notifyNote(anchor, t('notifyPermissionGrantedToast'), 'success');
          help.close();
          setNotifyHelpOpen(false);
        } else {
          notifyNote(anchor, t('notifyRecheckHelp'), 'warning');
        }
      },
    });
    const help = openNotifyHelpCard({
      anchor,
      title: t('notifyHelpTitle'),
      steps,
      actions,
      closeLabel: t('close'),
      onClose: () => setNotifyHelpOpen(false),
    });
    return () => help.close();
  }, [notifyHelpOpen]);

  // 新记录插到顶部时补足滚动偏移，避免列表内容整体跳动
  React.useEffect(() => {
    const el = notifyLogRef.current;
    const prev = notifyLogLayoutRef.current;
    const firstId = notifyLog.length > 0 ? notifyLog[0]?.id ?? null : null;
    if (!el) {
      notifyLogLayoutRef.current = { firstId, scrollHeight: 0 };
      return;
    }
    if (prev.firstId !== null && prev.scrollHeight > 0 && firstId !== prev.firstId && el.scrollTop > 0) {
      el.scrollTop += el.scrollHeight - prev.scrollHeight;
    }
    notifyLogLayoutRef.current = { firstId, scrollHeight: el.scrollHeight };
  }, [notifyLog, notifyVisible]);

  // 右侧动作列按首行宽度回推内边距，保证不压住通知正文
  React.useEffect(() => {
    const logEl = notifyLogRef.current;
    const actionsEl = notifyActionsRef.current;
    if (!logEl || !actionsEl) return undefined;
    const sync = () => {
      const row = logEl.querySelector('.ss-notifylogrow');
      if (!row || notifyCollapsed || !row.getClientRects().length) {
        actionsEl.style.paddingRight = '';
        return;
      }
      actionsEl.style.paddingRight = '';
      const delta = actionsEl.getBoundingClientRect().right - row.getBoundingClientRect().right;
      actionsEl.style.paddingRight = delta > 0 ? `${Math.round(delta)}px` : '';
    };
    sync();
    const delays = [0, 60, 180, 400, 800].map((ms) => setTimeout(sync, ms));
    const interval = setInterval(sync, 250);
    const stopInterval = setTimeout(() => clearInterval(interval), 3000);
    let frame = 0;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      frame = window.requestAnimationFrame(sync);
    }
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(sync);
      observer.observe(logEl);
    }
    logEl.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      delays.forEach((id) => clearTimeout(id));
      clearInterval(interval);
      clearTimeout(stopInterval);
      if (frame) window.cancelAnimationFrame(frame);
      if (observer) observer.disconnect();
      logEl.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [notifyLog, notifyVisible, tab, notifyCollapsed]);

  // 卸载时清掉滚动加载提示的计时器
  React.useEffect(
    () => () => {
      if (notifyHintTimerRef.current) clearTimeout(notifyHintTimerRef.current);
    },
    [],
  );
}
