import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSearchSessions } from './helpers.js';

const { searchSessions } = loadSearchSessions();

let snapshotSeq = 0;

function ctxWith(eventsById, options = {}) {
  const opened = [];
  const revision = options.revision ?? `r${(snapshotSeq += 1)}`;
  const sizeOf = options.sizeOf ?? (() => 1);
  return {
    opened,
    sessionPersistence: {
      stat: async (id) => (id in eventsById ? { sizeBytes: sizeOf(id), revision } : null),
      open: async (id) => {
        opened.push(id);
        if (!(id in eventsById)) throw new Error('missing session');
        return {
          read: async () => ({ events: eventsById[id] }),
          close: async () => {},
        };
      },
    },
  };
}

function userMessage(text, time) {
  return { type: 'user/message', time, data: { content: [{ type: 'text', text }] } };
}

function assistantMessage(text, time) {
  return { type: 'assistant/message', time, data: { message: { content: [{ type: 'text', text }] } } };
}

function titleEvent(title, time) {
  return { type: 'session/title', time, data: { title, messageSeqs: [], source: { kind: 'user' } } };
}

test('matches the session title even when the body never repeats it', async () => {
  const ctx = ctxWith({
    'session-aaaa': [titleEvent('鸿蒙7应用开发图标制作', 9), assistantMessage('图标已导出', 10)],
  });
  const result = await searchSessions(ctx, { query: '鸿蒙', sessionIds: ['session-aaaa'] });
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].role, 'title');
  assert.equal(result.matches[0].snippet, '鸿蒙7应用开发图标制作');
  assert.equal(result.matches[0].at, 9);
});

test('reports the title hit before body hits of the same session', async () => {
  const ctx = ctxWith({
    'session-aaaa': [userMessage('鸿蒙 的图标要重做', 1), titleEvent('鸿蒙7应用开发图标制作', 9)],
  });
  const result = await searchSessions(ctx, { query: '鸿蒙', sessionIds: ['session-aaaa'] });
  assert.deepEqual(result.matches.map((match) => match.role), ['title', 'user']);
});

test('uses the last title event when a session was renamed', async () => {
  const ctx = ctxWith({
    'session-aaaa': [titleEvent('鸿蒙 草稿', 1), titleEvent('图标制作', 5), assistantMessage('好', 6)],
  });
  const result = await searchSessions(ctx, { query: '鸿蒙', sessionIds: ['session-aaaa'] });
  assert.equal(result.matches.length, 0);
});

test('roles=user skips title hits', async () => {
  const ctx = ctxWith({
    'session-aaaa': [titleEvent('鸿蒙7应用开发图标制作', 9), assistantMessage('图标已导出', 10)],
  });
  const result = await searchSessions(ctx, {
    query: '鸿蒙',
    roles: 'user',
    sessionIds: ['session-aaaa'],
  });
  assert.equal(result.matches.length, 0);
});

test('matches user and assistant text and returns snippets', async () => {
  const ctx = ctxWith({
    'session-aaaa': [
      userMessage('帮我改一下自动整理的阈值', 1),
      assistantMessage('已改 DEFAULT_SETTINGS.autoClean.sizeMb', 2),
    ],
    'session-bbbb': [assistantMessage('完全无关的内容', 3)],
  });
  const result = await searchSessions(ctx, {
    query: '自动整理',
    sessionIds: ['session-aaaa', 'session-bbbb'],
  });
  assert.equal(result.scanned, 2);
  assert.equal(result.truncated, false);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].role, 'user');
  assert.equal(result.matches[0].sessionId, 'session-aaaa');
  assert.match(result.matches[0].snippet, /自动整理/);
});

test('roles=user filters assistant matches', async () => {
  const ctx = ctxWith({
    'session-aaaa': [
      userMessage('自动整理是什么', 1),
      assistantMessage('自动整理是会话清理功能', 2),
    ],
  });
  const result = await searchSessions(ctx, {
    query: '自动整理',
    roles: 'user',
    sessionIds: ['session-aaaa'],
  });
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].role, 'user');
});

test('caps matches per session', async () => {
  const ctx = ctxWith({
    'session-aaaa': Array.from({ length: 6 }, (_, index) =>
      userMessage(`自动整理 第 ${index + 1} 条`, index + 1)),
  });
  const result = await searchSessions(ctx, { query: '自动整理', sessionIds: ['session-aaaa'] });
  assert.equal(result.matches.length, 3);
});

test('skips invalid and duplicate session ids', async () => {
  const ctx = ctxWith({
    'session-aaaa': [userMessage('自动整理', 1)],
  });
  const result = await searchSessions(ctx, {
    query: '自动整理',
    sessionIds: ['not-a-session', 'session-aaaa', 'session-aaaa'],
  });
  assert.equal(result.scanned, 1);
  assert.deepEqual(ctx.opened, ['session-aaaa']);
});

test('reuses the decoded index while the snapshot is unchanged', async () => {
  const ctx = ctxWith({ 'session-aaaa': [userMessage('自动整理 阈值', 1)] });
  const first = await searchSessions(ctx, { query: '自动整理', sessionIds: ['session-aaaa'] });
  const second = await searchSessions(ctx, { query: '自动整理', sessionIds: ['session-aaaa'] });
  assert.deepEqual(second.matches, first.matches);
  assert.equal(ctx.opened.length, 1);
});

test('rebuilds the index after the log grows', async () => {
  let size = 1;
  const ctx = ctxWith(
    { 'session-aaaa': [userMessage('自动整理 阈值', 1)] },
    { sizeOf: () => size },
  );
  await searchSessions(ctx, { query: '自动整理', sessionIds: ['session-aaaa'] });
  size = 2;
  const result = await searchSessions(ctx, { query: '自动整理', sessionIds: ['session-aaaa'] });
  assert.equal(result.matches.length, 1);
  assert.equal(ctx.opened.length, 2);
});
