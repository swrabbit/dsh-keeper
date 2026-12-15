/**
 * 通知轮询与桌面通知（原先在 client.js 顶部的 notification loop 段）。
 *
 * 提醒循环必须活在主面板之外：主面板只在 DSH Keeper 页面打开时挂载，
 * 但用户在其他对话里聊天时提醒也要照常到达，所以整个页面生命周期只跑一个循环。
 */
import { asRecord } from '../../core/format.js';
import type { KeeperBridge } from '../../state/bridge.js';
import { readNotifyLog, markNotifyLogRead, readNotifyCursor, writeNotifyCursor, readNotifyEpoch, writeNotifyEpoch, notificationPermission, notifyDebug, normalizeNotifySettings, sweepNotifyLog, notifyItemMuted, truncateNotifyText, appendNotifyLog } from './notify-policy.js';
import { playNotificationSound } from './notify-audio.js';
import { showActionNote } from '../../ui/action-notes.js';

/** 文案取值函数（由视图注入，只用到「键 → 文本」这一层）。 */
type NotifyTranslate = (key: string) => string;

/** 提醒循环用到的宿主桥接：除基础 api 外，点击通知要能打开会话。 */
interface NotifierBridge extends KeeperBridge {
  openSession?(sessionId: string): void;
}

/** 弹一条桌面通知：未授权直接返回 false；系统原声关掉，避免和自播提示音撞成两声。 */
export function showDesktopNotification(
  title: string,
  body: unknown,
  tag: unknown,
  onClick: (() => void) | null | undefined,
): boolean {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    // Windows shows its own toast sound by default; we play our own cue, so the
    // native one must stay silent to avoid two sounds at once.
    const notification = new Notification(title, {
      body: typeof body === 'string' ? body : '',
      tag: typeof tag === 'string' ? tag : undefined,
      silent: true,
    });
    notification.onclick = () => {
      try {
        if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
      } catch (error) {
        /* ignore */
      }
      if (typeof onClick === 'function') onClick();
      try {
        notification.close();
      } catch (error) {
        /* ignore */
      }
    };
    return true;
  } catch (error) {
    return false;
  }
}/* ------------------------------------------------------- notification loop */

// The reminder loop has to live outside the main panel: that panel is only
// mounted while the DSH Keeper page is open, but notifications must arrive
// while the user is chatting in a conversation. One loop per page load.
let notifierStarted = false;/* --------------------------------------------- notification attention rules */

/**
 * The log tracks attention, not just events. A record is written as read only
 * when it is a completion event raised while this window is focused, in the
 * foreground, showing the conversation (not the Keeper panel) and on the
 * session that conversation displays. Everything else starts unread; whenever
 * a window has that session on screen it marks the session's unread records
 * read on the next poll, so background arrivals clear when the user returns.
 */

/** 宿主会话快照里通知判定要用到的字段（只声明用到的，其余保持原样）。 */
interface NotifySessionRow {
  id?: string;
  blank?: boolean;
  retainedBy?: { mainView?: number };
}

/** 通知判定用到的注意力快照。 */
interface NotifyAttention {
  focused: boolean;
  visible: boolean;
  conversation: boolean;
  sessionId: string;
}

function notifySessionRows(ctx: unknown): NotifySessionRow[] {
  try {
    const sessions = asRecord(asRecord(ctx).sessions);
    const list = asRecord(sessions.list);
    const getSnapshot = list.getSnapshot;
    const raw =
      sessions.list && typeof getSnapshot === 'function'
        ? asRecord(getSnapshot.call(list))
        : null;
    return raw && raw.byId ? (Object.values(asRecord(raw.byId)) as NotifySessionRow[]) : [];
  } catch (error) {
    return [];
  }
}

/** Session currently displayed by the main-view conversation, if any. */
function notifyActiveSessionId(ctx: unknown): string {
  const row = notifySessionRows(ctx).find(
    (item) => item && item.retainedBy && (item.retainedBy.mainView ?? 0) > 0,
  );
  return row && row.id ? String(row.id) : '';
}

/** Focus/foreground/panel state plus the session the conversation shows. */
function notifyAttentionState(ctx: unknown): NotifyAttention {
  let focused = false;
  let visible = false;
  try {
    if (typeof document !== 'undefined') {
      focused = typeof document.hasFocus === 'function' && document.hasFocus();
      visible = document.visibilityState !== 'hidden';
    }
  } catch (error) {
    focused = false;
    visible = false;
  }
  let conversation = true;
  try {
    const layout = asRecord(asRecord(ctx).layout);
    const panelInfo = asRecord(layout.panelInfo);
    const getSnapshot = panelInfo.getSnapshot;
    const info =
      layout.panelInfo && typeof getSnapshot === 'function' ? asRecord(getSnapshot.call(panelInfo)) : null;
    // `activePanelId === null` means the main view is showing the conversation;
    // any open panel (including DSH Keeper) covers it.
    if (info && info.activePanelId != null) conversation = false;
  } catch (error) {
    conversation = true;
  }
  return { focused, visible, conversation, sessionId: notifyActiveSessionId(ctx) };
}

function notifyAttentionHere(state: NotifyAttention, sessionId: unknown) {
  return Boolean(
    state &&
      state.focused &&
      state.visible &&
      state.conversation &&
      state.sessionId &&
      String(sessionId || '') === state.sessionId,
  );
}

/** Blank sessions have no conversation content, so they never get a record. */
function notifySessionBlank(ctx: unknown, sessionId: unknown) {
  if (!sessionId) return false;
  const row = notifySessionRows(ctx).find((item) => item && String(item.id) === String(sessionId));
  return Boolean(row && row.blank === true);
}

/** Marks every unread record of the session on screen as read. */
function markAttentionSessionRead(ctx: unknown, sessionId: unknown) {
  if (!sessionId) return;
  const ids = readNotifyLog()
    .filter(
      (item) =>
        item && item.read !== true && String(item.sessionId || '') === String(sessionId),
    )
    .map((item) => String(item.id));
  if (ids.length === 0) return;
  markNotifyLogRead(ids);
}

/** 起全局提醒循环（整个页面只跑一个）：轮询事件、按设置决定桌面通知、应用内提示与提示音，并去重写入历史。 */
export function startNotifier(bridge: NotifierBridge, t: NotifyTranslate, ctx: unknown) {
  if (notifierStarted) return () => {};
  notifierStarted = true;
  let alive = true;
  let timer: ReturnType<typeof setInterval> | null = null;
  let cursor = readNotifyCursor();
  let epoch = readNotifyEpoch();
  let seen = epoch !== '';
  let staleWarned = false;
  let staleFailures = 0;
  let pollCount = 0;
  // Ids already written to the notification center, so a cursor reset or a
  // replay after a host restart cannot duplicate rows.
  const loggedIds = new Set<string>();
  notifyDebug(bridge, 'notifier-start', {
    cursor,
    epoch,
    permission: notificationPermission(),
  });

  const openSession = (sessionId: unknown) => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
    } catch (error) {
      /* ignore */
    }
    if (sessionId && bridge && typeof bridge.openSession === 'function') {
      try {
        bridge.openSession(String(sessionId));
      } catch (error) {
        /* ignore */
      }
    }
  };

  const showInApp = (text: string) => {
    try {
      if (typeof document === 'undefined' || !document.body) return;
      let node = document.getElementById('ss-global-toast');
      if (!node) {
        node = document.createElement('div');
        node.id = 'ss-global-toast';
        node.className = 'ss-global-toast';
        node.setAttribute('role', 'status');
        document.body.appendChild(node);
      }
      node.textContent = text;
      node.classList.add('ss-global-toast-open');
      clearTimeout(node.__ssTimer);
      node.__ssTimer = setTimeout(() => node.classList.remove('ss-global-toast-open'), 4600);
    } catch (error) {
      /* ignore */
    }
  };

  const poll = async () => {
    if (!alive) return;
    try {
      let rawValue = await bridge.api('notifications', { after: cursor || '0' });
      if (!alive || !rawValue) return;
      let value = asRecord(rawValue);
      pollCount += 1;
      if (pollCount === 1) {
        notifyDebug(bridge, 'poll-first', {
          after: cursor || '0',
          latest: String(value.latest || ''),
          epoch: String(value.epoch || ''),
          count: Array.isArray(value.items) ? value.items.length : 0,
        });
      }
      const hostEpoch = String(value.epoch || '');
      // A stored cursor without an epoch came from an older build: the host may
      // have restarted since, so treat it as stale instead of trusting it.
      const epochChanged = hostEpoch !== '' && (epoch ? hostEpoch !== epoch : Boolean(cursor));
      if (epochChanged) {
        // The host restarted: its notification sequence starts at zero again,
        // so a cursor kept from the previous process would hide every new item.
        seen = true;
        cursor = '';
        writeNotifyCursor('');
        rawValue = await bridge.api('notifications', { after: '0' });
        if (!alive || !rawValue) return;
        value = asRecord(rawValue);
      }
      if (hostEpoch) {
        if (epoch !== hostEpoch) writeNotifyEpoch(hostEpoch);
        epoch = hostEpoch;
      }
      const latest = String(value.latest || '0');
      const items: unknown[] = Array.isArray(value.items) ? value.items : [];
      if (!cursor && !seen) {
        // First connection: remember the cursor without replaying history.
        seen = true;
        cursor = latest;
        writeNotifyCursor(latest);
        return;
      }
      seen = true;
      const settings = normalizeNotifySettings(value.settings);
      // Apply the retention window on every poll; `sweepNotifyLog` only writes
      // when something actually changed.
      sweepNotifyLog(settings.historyDays);
      const attention = notifyAttentionState(ctx);
      const focused = attention.focused;
      if (items.length > 0) {
        notifyDebug(bridge, 'poll-items', {
          count: items.length,
          ids: items.map((item) => String(asRecord(item).id || '')),
          kinds: items.map((item) => String(asRecord(item).kind || '')),
          enabled: settings.enabled,
          onAsk: settings.onAsk,
          onDone: settings.onDone,
          sound: settings.sound,
          focused,
        });
      }
      let newest = cursor;
      for (const rawItem of items) {
        if (!rawItem) continue;
        const item = asRecord(rawItem);
        if (!item.id) continue;
        if (Number(item.id) > Number(newest)) newest = String(item.id);
        // The record switch only controls the history; the mute rules below only
        // decide whether this one also raises a banner or a tone. Read state is
        // decided by the attention rule above.
        const recordKey = String(item.id);
        const muted = notifyItemMuted(item, settings);
        if (!loggedIds.has(recordKey)) {
          loggedIds.add(recordKey);
          const recordSessionId = String(item.sessionId || '');
          if (
            settings.recordEnabled !== false &&
            !notifySessionBlank(ctx, recordSessionId)
          ) {
            appendNotifyLog(
              {
                id: recordKey,
                kind: String(item.kind || ''),
                sessionId: recordSessionId,
                workspaceId: String(item.workspaceId || ''),
                title: truncateNotifyText(item.title, 80),
                workspace: truncateNotifyText(item.workspace, 60),
                summary: truncateNotifyText(item.summary, 140),
                at: Number(item.at) || Date.now(),
                muted,
                // Only a completion that the user actually watched counts as
                // read; anything arriving in the background stays unread.
                read: item.kind === 'done' && notifyAttentionHere(attention, recordSessionId),
              },
              settings.historyDays,
            );
          }
        }
        if (muted) continue;
        if (!settings.enabled) continue;
        const kind = item.kind;
        if (kind === 'done' && !settings.onDone) continue;
        // Interrupted turns belong to the "task failed" switch: both use the same
        // low falling tone and the same hint（出错或中断时提醒）.
        if ((kind === 'error' || kind === 'stopped') && !settings.onError) continue;
        if (kind === 'ask' && !settings.onAsk) continue;
        if (kind !== 'done' && kind !== 'error' && kind !== 'ask' && kind !== 'stopped') continue;
        const metaTitle = truncateNotifyText(item.title, 60) || t('notifyUntitled');
        const suffix =
          kind === 'done'
            ? t('notifyDoneSuffix')
            : kind === 'error'
              ? t('notifyErrorSuffix')
              : kind === 'stopped'
                ? t('notifyStoppedSuffix')
                : t('notifyAskSuffix');
        const title = truncateNotifyText(`${suffix} · ${metaTitle}`, 48);
        const detail = String(item.detail || '').trim();
        // Body = task summary (max 100 chars). Only when a session has no
        // assistant answer yet do we fall back to the action hint.
        const summary = truncateNotifyText(item.summary, 100);
        let body = summary;
        if (!body) {
          if (kind === 'error') {
            const detailSummary = truncateNotifyText(detail, 80);
            body = detailSummary
              ? t('notifyErrorBody').replace('{detail}', detailSummary)
              : t('notifyErrorBodyPlain');
          } else if (kind === 'ask') {
            const questionCount = Number(item.questionCount) || 0;
            if (item.approval || detail === 'approval') {
              body = t('notifyAskApprovalBody');
            } else if (questionCount > 0) {
              body = t('notifyAskQuestionsBody').replace('{n}', String(questionCount));
            } else {
              body = t('notifyAskGenericBody');
            }
          } else if (kind === 'stopped') {
            body = t('notifyStoppedBody');
          } else {
            body = t('notifyDoneBody');
          }
        }
        // Focused window: sound only. A toast on top of the window the user is
        // already looking at is noise; the desktop banner is reserved for the
        // unfocused / background case.
        const allowDesktop = settings.system && (!settings.unfocusedOnly || !focused);
        const delivered =
          allowDesktop &&
          showDesktopNotification(title, body, item.sessionId || item.id, () => {
            if (settings.openOnClick) openSession(item.sessionId);
          });
        notifyDebug(bridge, 'deliver', {
          id: item.id,
          kind,
          allowDesktop,
          delivered,
          inApp: settings.inApp,
          focused,
          unfocusedOnly: settings.unfocusedOnly,
          system: settings.system,
          title,
        });
        if (!delivered && settings.inApp && !focused) showInApp(title + (body ? '：' + body : ''));
        if (settings.sound !== 'none') void playNotificationSound(bridge, kind, settings);
      }
      if (attention.focused && attention.visible && attention.conversation && attention.sessionId) {
        markAttentionSessionRead(ctx, attention.sessionId);
      }
      if (newest !== cursor) {
        cursor = newest;
        writeNotifyCursor(newest);
      }
      staleFailures = 0;
    } catch (error) {
      notifyDebug(bridge, 'poll-error', {
        message: String(error instanceof Error ? error.message : error),
      });
      // The host may still be the previous build (no notifications API). Say so
      // once instead of failing silently, because that looks like "no reminders".
      staleFailures += 1;
      // 刚启动时客户端可能先于宿主就绪，连续失败几次再提示，避免误报。
      if (!staleWarned && staleFailures >= 3) {
        staleWarned = true;
        // 顶部居中的操作提示，而不是窗口右下角的常驻 toast。
        showActionNote(null, t('notifyHostStale'), 'warning');
      }
    }
  };
  void poll();
  timer = setInterval(poll, 2000);
  return () => {
    alive = false;
    notifierStarted = false;
    if (timer) clearInterval(timer);
  };
}
