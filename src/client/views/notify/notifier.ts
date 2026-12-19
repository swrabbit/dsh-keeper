/**
 * 通知轮询与桌面通知（原先在 client.js 顶部的 notification loop 段）。
 *
 * 提醒循环必须活在主面板之外：主面板只在 DSH Omni Keeper 页面打开时挂载，
 * 但用户在其他对话里聊天时提醒也要照常到达，所以整个页面生命周期只跑一个循环。
 */
import { asRecord } from '../../core/format.js';
import type { KeeperBridge } from '../../state/bridge.js';
import { readNotifyLog, markNotifyLogRead, readNotifyCursor, writeNotifyCursor, readNotifyEpoch, writeNotifyEpoch, notificationPermission, notifyDebug, normalizeNotifySettings, sweepNotifyLog, notifyItemMuted, truncateNotifyText, appendNotifyLog } from './notify-policy.js';
import { playNotificationSound } from './notify-audio.js';
import { showActionNote } from '../../ui/action-notes.js';
import { showGlobalToast } from '../../ui/global-toast.js';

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
    // Windows 默认自带提示音，我们放自己的音效，所以原生音效必须静音，
    // 否则会同时响两声。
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

// 提醒循环必须放在主面板之外：主面板只在打开管家页时挂载，而用户聊天时
// 也要收到通知。每次页面加载只跑一个循环。
let notifierStarted = false;/* --------------------------------------------- notification attention rules */

/**
* 这份日志记的是「有没有被看到」，不只是事件本身。只有完成事件发生在本窗口
* 聚焦、处于前台、显示的是对话（而非管家面板）、且正是对话所展示的那个会话时，
* 记录才写成已读。其余一律从未读开始；任一窗口一旦把该会话显示出来，下一次
* 轮询就把该会话的未读记录标为已读，后台到达的通知等用户回来时自然清掉。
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

/** 主视图对话当前展示的会话，可能为空。 */
function notifyActiveSessionId(ctx: unknown): string {
  const row = notifySessionRows(ctx).find(
    (item) => item && item.retainedBy && (item.retainedBy.mainView ?? 0) > 0,
  );
  return row && row.id ? String(row.id) : '';
}

/** 聚焦、前台、面板状态，以及对话当前展示的会话。 */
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
    // `activePanelId === null` 表示主视图正显示对话；任何打开的面板
    // （包括管家自己的）都会把它盖住。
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

/** 空会话没有对话内容，不会产生记录。 */
function notifySessionBlank(ctx: unknown, sessionId: unknown) {
  if (!sessionId) return false;
  const row = notifySessionRows(ctx).find((item) => item && String(item.id) === String(sessionId));
  return Boolean(row && row.blank === true);
}

/** 把屏幕所示会话的未读记录全部标为已读。 */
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
  // 已写入通知中心的 id：游标重置或宿主重启后重放，都不会出现重复行。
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
    showGlobalToast(text);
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
      // 存下来的游标没有 epoch 说明来自旧版本：宿主可能已经重启过，
      // 按过期处理，不直接信任。
      const epochChanged = hostEpoch !== '' && (epoch ? hostEpoch !== epoch : Boolean(cursor));
      if (epochChanged) {
        // 宿主重启了，通知序号又从零开始；沿用上个进程的游标会把新条目全挡住。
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
        // 首次连接：只记住游标，不重放历史。
        seen = true;
        cursor = latest;
        writeNotifyCursor(latest);
        return;
      }
      seen = true;
      const settings = normalizeNotifySettings(value.settings);
      // 每次轮询都套用保留期；`sweepNotifyLog` 只在真有变化时才写盘。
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
        // 记录开关只管历史；下面的静音规则只决定这一条是否还弹横幅或放音效。
        // 已读与否由上方的「有没有被看到」规则决定。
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
                // 只有用户真正看到的完成才算已读；后台到达的一律保持未读。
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
        // 被中断的回合归「任务失败」开关管：两者用同一个低沉下行音，
        // 提示文案也一样（出错或中断时提醒）。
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
        // 正文取任务摘要（最多 100 字）。只有会话还没有助手回答时，
        // 才退回用动作提示。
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
        // 窗口聚焦时只放声音：在用户正看的窗口上再弹提示纯属打扰，
        // 桌面横幅留给未聚焦或后台的情况。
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
      // 宿主可能还是旧版本（没有通知接口）。要明确提示一次，不能静默失败，
      // 否则用户会以为「提醒没生效」。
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
