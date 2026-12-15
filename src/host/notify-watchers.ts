/**
 * 宿主侧通知监听：跟踪会话事件，产出完成/求助/审批摘要。
 */
import { debugLine, pushNotification } from './notify-queue.js';
import { decodeZstdLog, hasZstd, listSessionDirs, messageText, sessionLogFile, stripMarkdown, truncate } from './sessions-read.js';
import { workspaceLabelFor } from './workspace.js';
import { asRecord } from './state.js';

/** 通知里展示的会话元信息；缺字段时一律空串，界面直接回退。 */
export interface NotificationMetaInfo {
  title: string;
  model: string;
  workspace: string;
  summary: string;
}

/** 运行中会话对象的最小读面（宿主没有公开类型，这里只声明用到的成员）。 */
interface LiveSessionLike {
  id?: string;
  header?: unknown;
  snapshotEvents?(): unknown[];
}

/** 会话元信息缓存，15 秒内命中直接复用；条目超过 200 条时整体清空。 */
export const notificationMetaCache = new Map<string, { at: number; value: NotificationMetaInfo }>();

/** The last real user prompt, skipping the injected time-context snapshot. */
export function lastUserExcerpt(events: unknown[]): string {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const row = asRecord(events[i]);
    if (row.type !== 'user/message') continue;
    const source = asRecord(asRecord(row.data).source);
    if (source.kind === 'time-context') continue;
    const text = messageText(row.data);
    if (text) return truncate(text, 20);
  }
  return '';
}

/** The last assistant answer, used as the task summary in a notification. */
export function lastAssistantExcerpt(events: unknown[], max: number): string {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const row = asRecord(events[i]);
    if (row.type !== 'assistant/message') continue;
    const text = messageText(row.data);
    if (text) return truncate(stripMarkdown(text), max);
  }
  return '';
}

/** 从事件流里提标题、模型、工作目录与最后一段回答；没有标题时用最后一条用户提问顶上。 */
export function notificationMetaFromEvents(events: unknown[]): { title: string; model: string; cwd: string; summary: string } {
  let title = '';
  let model = '';
  let cwd = '';
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    const row = asRecord(event);
    const data = asRecord(row.data);
    if (row.type === 'session/title' && typeof data.title === 'string') {
      const candidate = data.title.trim();
      if (candidate) title = candidate;
    } else if (row.type === 'model/selection' && typeof data.model === 'string') {
      model = data.model.trim();
    } else if (row.type === 'session' && typeof row.cwd === 'string' && !cwd) {
      cwd = row.cwd;
    }
  }
  return {
    title: title || lastUserExcerpt(events),
    model,
    cwd,
    summary: lastAssistantExcerpt(events, 100),
  };
}

/**
 * Resolve the friendly bits of a notification: the session title with a
 * message-excerpt fallback (never the raw session id), the workspace label and
 * the selected model. Prefers live events, then the persisted log.
 */
export function notificationMeta(ctx: DshHostCtx, session: unknown, sessionId: string | null | undefined): NotificationMetaInfo {
  const liveSession = session as LiveSessionLike | null | undefined;
  const header = asRecord(liveSession?.header);
  const headerCwd = typeof header.cwd === 'string' ? header.cwd : '';
  let events: unknown[] = [];
  if (liveSession && typeof liveSession.snapshotEvents === 'function') {
    try {
      events = liveSession.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  const cached = sessionId ? notificationMetaCache.get(sessionId) : undefined;
  if (!events.length && cached && Date.now() - cached.at < 15000) return cached.value;
  if (!events.length && sessionId) {
    try {
      const sessions = ctx.sessions as { get?(id: string): unknown } | undefined;
      const live = sessions && typeof sessions.get === 'function' ? (sessions.get(sessionId) as LiveSessionLike | undefined) : undefined;
      if (live && typeof live.snapshotEvents === 'function') events = live.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  if (!events.length && sessionId) {
    // The live session may already be gone when the notification is read; fall
    // back to the persisted log so the toast never shows a raw session id.
    try {
      const found = listSessionDirs().find((entry) => entry.id === sessionId);
      const logFile = found ? sessionLogFile(found.dir) : null;
      if (logFile && hasZstd()) events = decodeZstdLog(logFile).events;
    } catch {
      events = [];
    }
  }
  const derived = events.length
    ? notificationMetaFromEvents(events)
    : { title: '', model: '', cwd: '', summary: '' };
  const value: NotificationMetaInfo = {
    title: derived.title,
    model: derived.model,
    workspace: workspaceLabelFor(ctx, derived.cwd || headerCwd),
    summary: derived.summary || '',
  };
  if (sessionId) {
    notificationMetaCache.set(sessionId, { at: Date.now(), value });
    if (notificationMetaCache.size > 200) notificationMetaCache.clear();
  }
  return value;
}

/** `callId → 会话 id` 的映射缓存，60 秒有效，供旧版不带 agent 的提问与审批回溯会话。 */
export const callSessionCache = new Map<string, { at: number; sessionId: string }>();

/** 取宿主当前的运行中会话列表；接口缺失或抛错时返回空数组。 */
export function liveSessions(ctx: DshHostCtx): unknown[] {
  try {
    const sessions = ctx.sessions as { list?(): unknown; values?(): unknown } | undefined;
    if (!sessions) return [];
    if (typeof sessions.list === 'function') {
      const listed = sessions.list();
      if (Array.isArray(listed)) return listed;
    }
    if (typeof sessions.values === 'function') {
      const values = sessions.values();
      if (Array.isArray(values)) return values;
    }
  } catch {
    /* ignore */
  }
  return [];
}

// Legacy (non-timed) questions carry no agent, only the tool call id from the
// session stream. Find the owning session so the reminder still names it.
export function sessionIdForCallId(ctx: DshHostCtx, callId: string): string {
  if (!callId) return '';
  const cached = callSessionCache.get(callId);
  if (cached && Date.now() - cached.at < 60000) return cached.sessionId;
  let result = '';
  for (const session of liveSessions(ctx)) {
    const live = session as LiveSessionLike | null | undefined;
    try {
      const events = live && typeof live.snapshotEvents === 'function' ? live.snapshotEvents() || [] : [];
      const match = events.some((event) => {
        const row = asRecord(event);
        return row.type === 'tool/call' && Boolean(row.data) && String(asRecord(row.data).callId) === String(callId);
      });
      if (match) {
        result = String((live && live.id) || '');
        break;
      }
    } catch {
      /* keep scanning */
    }
  }
  if (result) {
    if (callSessionCache.size > 200) callSessionCache.clear();
    callSessionCache.set(callId, { sessionId: result, at: Date.now() });
  } else {
    debugLine(ctx, 'callid-miss', { callId, live: liveSessions(ctx).length });
  }
  return result;
}

// Short, human-readable summaries for the "waiting for you" reminders.
export function questionSummary(questions: unknown): string {
  const list: unknown[] = Array.isArray(questions) ? questions : [];
  if (list.length === 0) return '';
  const first = asRecord(list[0]);
  const fields = ['question', 'text', 'prompt', 'header', 'title'];
  for (const field of fields) {
    const value = first[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}

/** 审批请求压成一句话：按 prompt/title/description/message/reason 取第一个非空字段，最多 100 字。 */
export function approvalSummary(request: unknown): string {
  const row = asRecord(request);
  const fields = ['prompt', 'title', 'description', 'message', 'reason'];
  for (const field of fields) {
    const value = row[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}

/**
 * 挂三类监听产出通知：会话事件（提问工具调用、审批审计事件、轮次结束）、
 * 用户提问瀑布、审批瀑布。返回解绑函数，插件卸载时一次全部摘掉。
 */
export function installNotificationWatchers(ctx: DshHostCtx): () => void {
  const disposers: Array<() => void> = [];
  const add = (dispose: (() => void) | void): void => {
    if (typeof dispose === 'function') disposers.push(dispose);
  };

  if (typeof ctx.on === 'function') {
    add(
      ctx.on('session/event', function (this: unknown, session: unknown, event: unknown) {
        try {
          const live = session as LiveSessionLike | null | undefined;
          const header = asRecord(live?.header);
          const row = asRecord(event);
          if (header.origin === 'subagent') return;
          if (row.type === 'tool/call') {
            // The user-question waterfall does not always reach an unscoped
            // listener (legacy asks carry no agent), so the tool call itself is
            // the reliable signal that the model is waiting for an answer.
            const data = asRecord(row.data);
            const toolName = data.name ? String(data.name) : '';
            if (/ask_user/i.test(toolName)) {
              debugLine(ctx, 'ask-toolcall', { toolName, sessionId: live?.id });
              pushNotification(ctx, {
                kind: 'ask',
                sessionId: live?.id,
                detail: 'question',
                questionCount: 0,
                session,
              });
            }
            return;
          }
          if (row.type === 'approval/asked') {
            // `approval/request` is a scoped waterfall that `dsh-api-remotes`
            // forwards to the Web client first. When the user answers, that
            // listener resolves the waterfall with a result and never calls
            // `next()`, so a later Host listener is never invoked. The durable
            // `approval/asked` audit event is the reliable "user is waiting" signal.
            const data = asRecord(row.data);
            debugLine(ctx, 'approval-asked', {
              sessionId: live?.id,
              approvalId: data.id ? String(data.id) : '',
              callId: data.callId ? String(data.callId) : '',
              toolName: data.toolName ? String(data.toolName) : '',
            });
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: live?.id,
              detail: 'approval',
              approval: true,
              summary: approvalSummary({ prompt: data.reason, title: data.toolName }),
              session,
            });
            return;
          }
          if (row.type !== 'turn/end') return;
          const data = asRecord(row.data);
          const reason = data.reason ? asRecord(data.reason) : { kind: 'completed' };
          if (reason.kind === 'forked') return;
          let kind = 'done';
          let detail = '';
          if (reason.kind === 'error') {
            kind = 'error';
            const errorRow = asRecord(reason.error);
            detail = typeof errorRow.message === 'string' && errorRow.message ? errorRow.message : '模型请求失败';
          } else if (reason.kind !== 'completed') {
            kind = 'stopped';
            detail = String(reason.kind);
          }
          pushNotification(ctx, { kind, sessionId: live?.id, detail, session });
        } catch (error) {
          try {
            ctx.logger?.warn?.('[dsh-keeper] notification watcher failed', error);
          } catch {
            /* ignore logging failures */
          }
        }
      }),
    );

    add(
      ctx.on('user-questions/request', function (this: unknown, ...args: unknown[]) {
        const request = args[0];
        const next = args[1] as () => unknown;
        try {
          // The scoped agent is passed as the listener receiver; the request
          // payload only carries `agent` on some paths, so accept both.
          const selfRow = asRecord(this);
          const scopedId = typeof selfRow.id === 'string' ? selfRow.id : '';
          const requestRow = asRecord(request);
          const agentRow = asRecord(requestRow.agent);
          const agentId =
            typeof agentRow.id === 'string' && agentRow.id
              ? agentRow.id
              : scopedId;
          const waitRow = asRecord(requestRow.wait);
          const callId = waitRow.callId ? String(waitRow.callId) : '';
          const questions: unknown[] = Array.isArray(requestRow.questions) ? requestRow.questions : [];
          debugLine(ctx, 'ask-event', {
            agentId,
            thisId: scopedId,
            callId,
            questionCount: questions.length,
          });
          if (agentId) {
            const first = asRecord(questions[0]);
            const intent = typeof asRecord(first.intent).kind === 'string' ? (asRecord(first.intent).kind as string) : 'question';
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: agentId,
              detail: intent,
              approval: intent === 'approval',
              questionCount: questions.length,
              summary: questionSummary(questions),
            });
          } else {
            // Legacy asks reach listeners without an agent; map the tool call
            // back to its session instead of dropping the reminder.
            const sessionId = callId ? sessionIdForCallId(ctx, callId) : '';
            if (sessionId) {
              const first = asRecord(questions[0]);
              const intent = typeof asRecord(first.intent).kind === 'string' ? (asRecord(first.intent).kind as string) : 'question';
              pushNotification(ctx, {
                kind: 'ask',
                sessionId,
                detail: intent,
                approval: intent === 'approval',
                questionCount: questions.length,
                summary: questionSummary(questions),
              });
            }
          }
        } catch {
          /* ignore notification failures; the question must still be asked */
        }
        return next();
      }),
    );

    add(
      ctx.on('approval/request', function (this: unknown, ...args: unknown[]) {
        const request = args[0];
        const next = args[1] as () => unknown;
        try {
          const selfRow = asRecord(this);
          const scopedId = typeof selfRow.id === 'string' ? selfRow.id : '';
          const requestRow = asRecord(request);
          const callId = requestRow.callId ? String(requestRow.callId) : '';
          debugLine(ctx, 'approval-event', {
            thisId: scopedId,
            callId,
            sessionId: typeof requestRow.sessionId === 'string' ? requestRow.sessionId : '',
          });
          const agentRow = asRecord(requestRow.agent);
          const sessionId =
            typeof requestRow.sessionId === 'string'
              ? requestRow.sessionId
              : typeof agentRow.id === 'string' && agentRow.id
                ? agentRow.id
                : scopedId
                  ? scopedId
                  : callId
                    ? sessionIdForCallId(ctx, callId)
                    : '';
          if (sessionId) {
            pushNotification(ctx, {
              kind: 'ask',
              sessionId,
              detail: 'approval',
              approval: true,
              summary: approvalSummary(request),
            });
          }
        } catch {
          /* ignore notification failures; approval must still be asked */
        }
        return next();
      }),
    );
  }

  return () => {
    for (const dispose of disposers) {
      try {
        if (typeof dispose === 'function') dispose();
      } catch {
        /* ignore disposal failures */
      }
    }
  };
}
