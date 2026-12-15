/**
 * 通知列表滚动加载：滚动到接近底部时追加 30 条，并在列表下沿弹 1.6 秒的「已加载 / 全部加载完」提示。
 *
 * 原先是 MainPanel 内的三只闭包；提示计时器与节流时间戳仍由外壳持有 ref。
 */
export type NotifyScrollTranslate = (key: string) => string;

/** 滚动事件只用到容器的三个尺寸字段，不依赖具体元素类型。 */
export interface NotifyScrollEventLike {
  currentTarget?: { scrollTop: number; clientHeight: number; scrollHeight: number } | null;
}

/** 滚动加载入参：列表状态与提示计时器 ref 由外壳注入。 */
export interface NotifyScrollDeps {
  t: NotifyScrollTranslate;
  notifyHintTimerRef: { current: ReturnType<typeof setTimeout> | null };
  notifyHintKeyRef: { current: number };
  setNotifyHint: (value: { text: string; key: number } | null) => void;
  notifyShown: number;
  notifyLog: readonly unknown[];
  notifyLoadAtRef: { current: number };
  setNotifyVisible: (next: number) => void;
}

/** 造滚动加载：接近底部时追加 30 条，并在列表下沿弹 1.6 秒的加载提示。 */
export function createNotifyScroll(deps: NotifyScrollDeps) {
  const {
    t,
    notifyHintTimerRef,
    notifyHintKeyRef,
    setNotifyHint,
    notifyShown,
    notifyLog,
    notifyLoadAtRef,
    setNotifyVisible,
  } = deps;

  const showNotifyHint = (text: string) => {
    if (notifyHintTimerRef.current) clearTimeout(notifyHintTimerRef.current);
    notifyHintKeyRef.current += 1;
    setNotifyHint({ text, key: notifyHintKeyRef.current });
    notifyHintTimerRef.current = setTimeout(() => {
      notifyHintTimerRef.current = null;
      setNotifyHint(null);
    }, 1600);
  };

  const loadMoreNotify = () => {
    if (notifyShown >= notifyLog.length) return;
    const now = Date.now();
    if (now - notifyLoadAtRef.current < 250) return;
    notifyLoadAtRef.current = now;
    const next = Math.min(notifyShown + 30, notifyLog.length);
    setNotifyVisible(next);
    showNotifyHint(
      next >= notifyLog.length ? t('notifyLoadedAll') : t('notifyLoadedN').replace('{n}', String(next - notifyShown)),
    );
  };

  const handleNotifyScroll = (event: NotifyScrollEventLike) => {
    const el = event.currentTarget;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadMoreNotify();
  };

  return { showNotifyHint, loadMoreNotify, handleNotifyScroll };
}
