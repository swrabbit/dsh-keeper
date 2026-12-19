/**
 * 宿主侧通知队列：入队、去重、按会话读取历史。
 */
import fs from 'node:fs';
import path from 'node:path';
import { notificationMeta, type NotificationMetaInfo } from './notify-watchers.js';
import { DIAGNOSTICS_CAP, DIAGNOSTICS_KEEP, NOTIFY_LIMIT } from './constants.js';
import { DIAGNOSTICS_PATH } from './paths.js';
import { stripMarkdown, truncate } from './sessions-read.js';
import { asRecord, readState } from './state.js';
import { workspaceContaining } from './workspace.js';
import { normalizeNotificationSettings } from '../shared/defaults.js';

/** 入队请求：调用方（监听器）给的最小信息，标题等由 `notificationMeta` 补。 */
export interface NotificationEntry {
  kind: string;
  sessionId?: string | null;
  detail?: string;
  summary?: string;
  /** 运行中的会话对象；拿不到时可缺，此时按 id 去读日志。 */
  session?: unknown;
  approval?: boolean;
  questionCount?: number;
}

/** 队列里的一条通知（客户端按 id 增量拉取）。 */
export interface NotificationItem {
  id: string;
  kind: string;
  sessionId: string;
  title: string;
  workspace: string;
  workspaceId: string;
  model: string;
  summary: string;
  detail: string;
  at: number;
  approval?: boolean;
  questionCount?: number;
}

/** 读通知的返回：增量条目 + 游标 + 纪元 + 当前生效的通知设置。 */
export interface NotificationReadResult {
  items: NotificationItem[];
  latest: string;
  epoch: string;
  settings: ReturnType<typeof normalizeNotificationSettings>;
}

/** 进程内的通知队列，按入队顺序追加，超过 `NOTIFY_LIMIT` 从头部裁剪。 */
export const notificationQueue: NotificationItem[] = [];

/** 去重表：键为 `kind|sessionId|detail`，值为上次入队时间，同一键 3 秒内只留一条。 */
export const recentNotificationKeys = new Map<string, number>();

/** 自增序号，也就是通知 id；随进程重启归零，前端靠 `notificationEpoch` 判断游标是否失效。 */
export let notificationSeq = 0;

// 标识当前宿主进程：客户端的游标跨页面刷新保留，但内存里的序号随进程重启
// 归零；epoch 一变，客户端就知道该丢掉过期游标，否则会漏掉新条目。
export const notificationEpoch = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
* 给通知链路追加一行诊断。桌面端隐藏了宿主控制台，所以宿主事件和客户端步骤
* 都写进一个有上限的小文件，提醒没弹出时用户可以直接把它发回来。
*
* 超过上限时丢头部而不是整个文件：保留末尾 `DIAGNOSTICS_KEEP` 字节，
* 在换行处截断，不留半行。整文件重写会把用户正要反馈的那段轨迹一起丢掉。
*/
export function debugLine(ctx: DshHostCtx, tag: string, data?: unknown): void {
  try {
    const file = DIAGNOSTICS_PATH();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const stamp = new Date().toISOString();
    const payload = data === undefined ? '' : ` ${JSON.stringify(data)}`;
    fs.appendFileSync(file, `${stamp} [${tag}]${payload}\n`, 'utf8');
    const stat = fs.statSync(file);
    if (stat.size > DIAGNOSTICS_CAP) {
      const buffer = fs.readFileSync(file);
      let start = Math.max(0, buffer.length - DIAGNOSTICS_KEEP);
      if (start > 0) {
        const nextLine = buffer.indexOf(0x0a, start);
        if (nextLine !== -1) start = nextLine + 1;
      }
      fs.writeFileSync(file, buffer.subarray(start));
    }
  } catch (error) {
    try {
      ctx?.logger?.warn?.('[dsh-omni-keeper] debug log failed', error);
    } catch {
      /* ignore */
    }
  }
}

/**
 * 入队一条通知：同一 `kind|sessionId|detail` 3 秒内只留一条，被去重时返回 null。
 * 标题、工作区、模型由 `notificationMeta` 补齐，一时读不到的字段先留空，
 * 等 `readNotifications` 首次读取时再补。
 */
export function pushNotification(ctx: DshHostCtx, entry: NotificationEntry): NotificationItem | null {
  const now = Date.now();
  const dedupeKey = `${entry.kind}|${entry.sessionId ?? ''}|${entry.detail ?? ''}`;
  const previous = recentNotificationKeys.get(dedupeKey);
  if (previous !== undefined && now - previous < 3000) {
    debugLine(ctx, 'push-skip', { kind: entry.kind, sessionId: entry.sessionId ?? '', detail: entry.detail ?? '' });
    return null;
  }
  recentNotificationKeys.set(dedupeKey, now);
  if (recentNotificationKeys.size > 200) recentNotificationKeys.clear();

  notificationSeq += 1;
  const sessionId = entry.sessionId ?? '';
  const meta: NotificationMetaInfo = sessionId
    ? notificationMeta(ctx, entry.session, sessionId)
    : { title: '', model: '', workspace: '', summary: '' };
  const rawSummary =
    entry.summary || (entry.kind === 'error' ? entry.detail : '') || meta.summary || '';
  const summary = truncate(stripMarkdown(String(rawSummary)), 100);
  const owner = sessionId ? workspaceContaining(ctx, sessionId) : null;
  const notification: NotificationItem = {
    id: String(notificationSeq),
    kind: entry.kind,
    sessionId,
    title: meta.title,
    workspace: meta.workspace,
    workspaceId: owner?.id ?? '',
    model: meta.model,
    summary,
    detail: entry.detail ?? '',
    at: now,
  };
  if (entry.approval) notification.approval = true;
  const questionCount = entry.questionCount;
  if (typeof questionCount === 'number' && Number.isFinite(questionCount)) notification.questionCount = questionCount;
  notificationQueue.push(notification);
  if (notificationQueue.length > NOTIFY_LIMIT) {
    notificationQueue.splice(0, notificationQueue.length - NOTIFY_LIMIT);
  }
  debugLine(ctx, 'push', {
    id: notification.id,
    kind: notification.kind,
    sessionId: notification.sessionId,
    title: notification.title,
    detail: notification.detail,
  });
  return notification;
}

/**
 * 读通知：`after` 有效时只回比它新的增量，否则回全量；一并返回游标 `latest`、
 * 进程纪元 `epoch` 和当前生效的通知设置（通知器在面板外运行，需要每次拉最新值）。
 */
export function readNotifications(ctx: DshHostCtx, payload: unknown): NotificationReadResult {
  const after = Number(asRecord(payload).after);
  const items: NotificationItem[] =
    Number.isFinite(after) && after > 0
      ? notificationQueue.filter((item) => Number(item.id) > after)
      : notificationQueue.slice();
  // 元数据延迟补齐：通知入队时标题或模型可能还没拿到，
  // 首次读取时再把缺的补上。
  for (const item of items) {
    if (!item.sessionId) continue;
    if (!item.workspaceId) {
      const owner = workspaceContaining(ctx, item.sessionId);
      if (owner) item.workspaceId = owner.id;
    }
    if (item.title && item.workspace && item.model && item.summary) continue;
    const meta = notificationMeta(ctx, null, item.sessionId);
    if (!item.title && meta.title) item.title = meta.title;
    if (!item.workspace && meta.workspace) item.workspace = meta.workspace;
    if (!item.model && meta.model) item.model = meta.model;
    if (!item.summary && meta.summary) item.summary = meta.summary;
  }
  const state = readState();
  if (items.length > 0) {
    debugLine(ctx, 'read', { after, count: items.length, latest: String(notificationSeq) });
  }
  return {
    items,
    latest: String(notificationSeq),
    epoch: notificationEpoch,
    // 通知器在插件面板之外运行，每次轮询都要取实时设置，
    // 不能用可能过期的启动快照。
    settings: normalizeNotificationSettings(state.settings && state.settings.notifications),
  };
}
