import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSearchSessions } from './helpers.js';

const { searchSessions } = loadSearchSessions();

function ctxWith(eventsById) {
  const opened = [];
  return {
    opened,
    sessionPersistence: {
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
