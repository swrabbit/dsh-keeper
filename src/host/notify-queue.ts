/**
 * 宿主侧通知队列：入队、去重、按会话读取历史。
 */
import fs from 'node:fs';
import path from 'node:path';
import { notificationMeta } from './notify-watchers.js';
import { NOTIFY_DEBUG_CAP, NOTIFY_LIMIT } from './constants.js';
import { NOTIFY_DEBUG_PATH } from './paths.js';
import { stripMarkdown, truncate } from './sessions-read.js';
import { readState } from './state.js';
import { workspaceContaining } from './workspace.js';
import { normalizeNotificationSettings } from '../shared/defaults.js';

export const notificationQueue = [];
export const recentNotificationKeys = new Map();
export let notificationSeq = 0;
// Identifies this host process: the client keeps its cursor across page reloads
// but the in-memory sequence restarts with the process, so a changed epoch
// tells the client to discard a stale cursor instead of missing new items.
export const notificationEpoch = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/**
 * Append one diagnostic line for the notification pipeline. The desktop app
 * hides the host console, so both host events and client-side steps are
 * written to a small capped file the user can hand back when a reminder does
 * not appear.
 */
export function debugLine(ctx, tag, data) {
  try {
    const file = NOTIFY_DEBUG_PATH();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const stamp = new Date().toISOString();
    const payload = data === undefined ? '' : ` ${JSON.stringify(data)}`;
    fs.appendFileSync(file, `${stamp} [${tag}]${payload}\n`, 'utf8');
    const stat = fs.statSync(file);
    if (stat.size > NOTIFY_DEBUG_CAP) {
      fs.writeFileSync(file, `${stamp} [debug] log rotated\n`, 'utf8');
    }
  } catch (error) {
    try {
      ctx?.logger?.warn?.('[dsh-keeper] debug log failed', error);
    } catch {
      /* ignore */
    }
  }
}
export function pushNotification(ctx, entry) {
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
  const meta = sessionId
    ? notificationMeta(ctx, entry.session, sessionId)
    : { title: '', model: '', workspace: '', summary: '' };
  const rawSummary =
    entry.summary || (entry.kind === 'error' ? entry.detail : '') || meta.summary || '';
  const summary = truncate(stripMarkdown(String(rawSummary)), 100);
  const owner = sessionId ? workspaceContaining(ctx, sessionId) : null;
  const notification = {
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
    ...(entry.approval ? { approval: true } : {}),
    ...(Number.isFinite(entry.questionCount) ? { questionCount: entry.questionCount } : {}),
  };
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
export function readNotifications(ctx, payload) {
  const after = Number(payload && payload.after);
  const items =
    Number.isFinite(after) && after > 0
      ? notificationQueue.filter((item) => Number(item.id) > after)
      : notificationQueue.slice();
  // Late metadata resolution: a notification may be queued before the title or
  // model is available, so fill the gaps the first time it is read.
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
    // The notifier runs outside the plugin panel, so it needs the live settings
    // with every poll instead of a bootstrap snapshot that may be stale.
    settings: normalizeNotificationSettings(state.settings && state.settings.notifications),
  };
}
