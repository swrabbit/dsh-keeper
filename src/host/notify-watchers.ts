/**
 * 宿主侧通知监听：跟踪会话事件，产出完成/求助/审批摘要。
 */
import { debugLine, pushNotification } from './notify-queue.js';
import { decodeZstdLog, hasZstd, listSessionDirs, messageText, sessionLogFile, stripMarkdown, truncate } from './sessions-read.js';
import { workspaceLabelFor } from './workspace.js';

export const notificationMetaCache = new Map();
/** The last real user prompt, skipping the injected time-context snapshot. */
export function lastUserExcerpt(events) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'user/message') continue;
    const source = event.data && event.data.source;
    if (source && source.kind === 'time-context') continue;
    const text = messageText(event.data);
    if (text) return truncate(text, 20);
  }
  return '';
}
/** The last assistant answer, used as the task summary in a notification. */
export function lastAssistantExcerpt(events, max) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'assistant/message') continue;
    const text = messageText(event.data);
    if (text) return truncate(stripMarkdown(text), max);
  }
  return '';
}
export function notificationMetaFromEvents(events) {
  let title = '';
  let model = '';
  let cwd = '';
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (event.type === 'session/title' && event.data && typeof event.data.title === 'string') {
      const candidate = event.data.title.trim();
      if (candidate) title = candidate;
    } else if (event.type === 'model/selection' && event.data && typeof event.data.model === 'string') {
      model = event.data.model.trim();
    } else if (event.type === 'session' && typeof event.cwd === 'string' && !cwd) {
      cwd = event.cwd;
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
export function notificationMeta(ctx, session, sessionId) {
  const headerCwd =
    session && session.header && typeof session.header.cwd === 'string' ? session.header.cwd : '';
  let events = [];
  if (session && typeof session.snapshotEvents === 'function') {
    try {
      events = session.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  const cached = sessionId ? notificationMetaCache.get(sessionId) : undefined;
  if (!events.length && cached && Date.now() - cached.at < 15000) return cached.value;
  if (!events.length && sessionId) {
    try {
      const live = ctx.sessions && typeof ctx.sessions.get === 'function' ? ctx.sessions.get(sessionId) : undefined;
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
  const value = {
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
export const callSessionCache = new Map();
export function liveSessions(ctx) {
  try {
    const sessions = ctx && ctx.sessions;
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
export function sessionIdForCallId(ctx, callId) {
  if (!callId) return '';
  const cached = callSessionCache.get(callId);
  if (cached && Date.now() - cached.at < 60000) return cached.sessionId;
  let result = '';
  for (const session of liveSessions(ctx)) {
    try {
      const events = session && typeof session.snapshotEvents === 'function' ? session.snapshotEvents() || [] : [];
      const match = events.some(
        (event) => event && event.type === 'tool/call' && event.data && String(event.data.callId) === String(callId),
      );
      if (match) {
        result = String((session && session.id) || '');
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
export function questionSummary(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return '';
  const first = questions[0];
  const fields = ['question', 'text', 'prompt', 'header', 'title'];
  for (const field of fields) {
    const value = first && first[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}
export function approvalSummary(request) {
  const fields = ['prompt', 'title', 'description', 'message', 'reason'];
  for (const field of fields) {
    const value = request && request[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}
export function installNotificationWatchers(ctx) {
  const disposers = [];

  if (typeof ctx.on === 'function') {
    disposers.push(
      ctx.on('session/event', (session, event) => {
        try {
          const header = session && session.header;
          if (header && header.origin === 'subagent') return;
          if (event && event.type === 'tool/call') {
            // The user-question waterfall does not always reach an unscoped
            // listener (legacy asks carry no agent), so the tool call itself is
            // the reliable signal that the model is waiting for an answer.
            const toolName = event.data && event.data.name ? String(event.data.name) : '';
            if (/ask_user/i.test(toolName)) {
              debugLine(ctx, 'ask-toolcall', { toolName, sessionId: session && session.id });
              pushNotification(ctx, {
                kind: 'ask',
                sessionId: session && session.id,
                detail: 'question',
                questionCount: 0,
                session,
              });
            }
            return;
          }
          if (event && event.type === 'approval/asked') {
            // `approval/request` is a scoped waterfall that `dsh-api-remotes`
            // forwards to the Web client first. When the user answers, that
            // listener resolves the waterfall with a result and never calls
            // `next()`, so a later Host listener is never invoked. The durable
            // `approval/asked` audit event is the reliable "user is waiting" signal.
            const data = event.data || {};
            debugLine(ctx, 'approval-asked', {
              sessionId: session && session.id,
              approvalId: data.id ? String(data.id) : '',
              callId: data.callId ? String(data.callId) : '',
              toolName: data.toolName ? String(data.toolName) : '',
            });
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: session && session.id,
              detail: 'approval',
              approval: true,
              summary: approvalSummary({ prompt: data.reason, title: data.toolName }),
              session,
            });
            return;
          }
          if (!event || event.type !== 'turn/end') return;
          const reason = event.data && event.data.reason ? event.data.reason : { kind: 'completed' };
          if (reason.kind === 'forked') return;
          let kind = 'done';
          let detail = '';
          if (reason.kind === 'error') {
            kind = 'error';
            detail = reason.error && reason.error.message ? reason.error.message : '模型请求失败';
          } else if (reason.kind !== 'completed') {
            kind = 'stopped';
            detail = reason.kind;
          }
          pushNotification(ctx, { kind, sessionId: session.id, detail, session });
        } catch (error) {
          try {
            ctx.logger?.warn?.('[dsh-keeper] notification watcher failed', error);
          } catch {
            /* ignore logging failures */
          }
        }
      }),
    );

    disposers.push(
      ctx.on('user-questions/request', function (request, next) {
        try {
          // The scoped agent is passed as the listener receiver; the request
          // payload only carries `agent` on some paths, so accept both.
          const scoped = this && typeof this.id === 'string' ? this : null;
          const agent = (request && request.agent) || scoped;
          const callId = request && request.wait && request.wait.callId ? String(request.wait.callId) : '';
          debugLine(ctx, 'ask-event', {
            agentId: agent && agent.id ? String(agent.id) : '',
            thisId: this && typeof this.id === 'string' ? String(this.id) : '',
            callId,
            questionCount: Array.isArray(request && request.questions) ? request.questions.length : 0,
          });
          if (agent && agent.id) {
            const questions = Array.isArray(request.questions) ? request.questions : [];
            const first = questions[0];
            const intent = first && first.intent ? first.intent.kind : 'question';
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: agent.id,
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
              const questions = Array.isArray(request.questions) ? request.questions : [];
              const first = questions[0];
              const intent = first && first.intent ? first.intent.kind : 'question';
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

    disposers.push(
      ctx.on('approval/request', function (request, next) {
        try {
          const scoped = this && typeof this.id === 'string' ? this : null;
          const callId = request && request.callId ? String(request.callId) : '';
          debugLine(ctx, 'approval-event', {
            thisId: this && typeof this.id === 'string' ? String(this.id) : '',
            callId,
            sessionId: request && typeof request.sessionId === 'string' ? request.sessionId : '',
          });
          const sessionId =
            request && typeof request.sessionId === 'string'
              ? request.sessionId
              : request && request.agent && request.agent.id
                ? request.agent.id
                : scoped
                  ? scoped.id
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
        dispose();
      } catch {
        /* ignore disposal failures */
      }
    }
  };
}
