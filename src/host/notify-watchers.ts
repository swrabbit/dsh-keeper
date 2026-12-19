/**
 * 宿主侧通知监听：跟踪会话事件，产出完成/求助/审批摘要。
 */
import { debugLine, pushNotification } from './notify-queue.js';
import { hasZstd, listSessionDirs, messageText, readZstdEvents, sessionLogFile, stripMarkdown, truncate } from './sessions-read.js';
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

/** 最后一条真实用户输入，跳过注入的时间上下文快照。 */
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

/** 最后一条助手回答，用作通知里的任务摘要。 */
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
* 解析通知里给人看的几项：会话标题（取不到就用消息摘录兜底，绝不直接露
* 原始会话 id）、工作区名和所选模型。优先用实时事件，其次用持久化日志。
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
    // 读通知时实时会话可能已经没了；退回去查持久化日志，
    // 避免提示里露出原始会话 id。
    try {
      const found = listSessionDirs().find((entry) => entry.id === sessionId);
      const logFile = found ? sessionLogFile(found.dir) : null;
      if (logFile && hasZstd()) events = readZstdEvents(logFile);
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

// 旧式（非 timed）提问不带 agent，只有会话流里的 tool call id。
// 反查所属会话，提醒里才说得清是谁在等。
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
      /* 继续扫描 */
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

// 给「等你处理」提醒用的简短摘要。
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
            // 用户提问的 waterfall 不一定能到达未限定作用域的监听器（旧式提问不带
            // agent），所以 tool call 本身才是「模型在等回答」的可靠信号。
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
            // `approval/request` 是带作用域的 waterfall，`dsh-api-remotes` 会先转给
            // Web 客户端。用户作答后那个监听器直接以结果结束 waterfall、不再调用
            // `next()`，排在后面的宿主监听器就收不到。可靠的「用户正在等」信号
            // 是持久的 `approval/asked` 审计事件。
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
            ctx.logger?.warn?.('[dsh-omni-keeper] notification watcher failed', error);
          } catch {
            /* 忽略写日志失败 */
          }
        }
      }),
    );

    add(
      ctx.on('user-questions/request', function (this: unknown, ...args: unknown[]) {
        const request = args[0];
        const next = args[1] as () => unknown;
        try {
          // 限定作用域的 agent 通过监听器 receiver 传入；请求 payload 只在部分路径
          // 上带 `agent`，两种来源都要认。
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
            // 旧式提问到达监听器时没有 agent；用 tool call 反查所属会话，
            // 而不是把提醒丢掉。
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
          /* 忽略通知失败，提问照常发出 */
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
          /* 忽略通知失败，审批照常发出 */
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
        /* 忽略释放失败 */
      }
    }
  };
}
