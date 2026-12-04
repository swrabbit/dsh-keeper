import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNotify } from './helpers.js';

const DAY = 86400000;

function fresh() {
  const notify = loadNotify();
  notify.storage.clear();
  notify.events.length = 0;
  return notify;
}

test('append merges by id and preserves read flag', () => {
  const notify = fresh();
  const at = Date.now();
  notify.appendNotifyLog({ id: 'a', at, read: false, kind: 'done' }, 30);
  notify.appendNotifyLog({ id: 'a', at, read: true, kind: 'done', summary: 'merged' }, 30);
  const list = notify.readNotifyLog();
  assert.equal(list.length, 1);
  assert.equal(list[0].read, true);
  assert.equal(list[0].summary, 'merged');
});

test('retention prunes expired entries, forever keeps them', () => {
  const notify = fresh();
  notify.appendNotifyLog({ id: 'old', at: Date.now() - 40 * DAY, read: true }, 30);
  assert.equal(notify.readNotifyLog().length, 0);

  const forever = fresh();
  forever.appendNotifyLog({ id: 'old', at: Date.now() - 400 * DAY, read: true }, 0);
  assert.equal(forever.readNotifyLog().length, 1);
});

test('append caps the log at the limit', () => {
  const notify = fresh();
  const base = Date.now();
  for (let i = 0; i < notify.NOTIFY_LOG_LIMIT + 120; i += 1) {
    notify.appendNotifyLog({ id: 'id-' + i, at: base + i, read: true }, 30);
  }
  const list = notify.readNotifyLog();
  assert.equal(list.length, notify.NOTIFY_LOG_LIMIT);
  assert.equal(list[0].id, 'id-' + (notify.NOTIFY_LOG_LIMIT + 119));
});

test('sweep removes old entries and publishes the result', () => {
  const notify = fresh();
  const now = Date.now();
  notify.storage.set(
    notify.NOTIFY_LOG_KEY,
    JSON.stringify([
      { id: 'old', at: now - 40 * DAY, read: true },
      { id: 'new', at: now, read: false },
    ]),
  );
  const next = notify.sweepNotifyLog(30);
  assert.deepEqual(next.map((item) => item.id), ['new']);
  assert.deepEqual(notify.readNotifyLog().map((item) => item.id), ['new']);
  assert.equal(notify.events.length, 1);
});

test('markNotifyLogRead only touches the requested ids', () => {
  const notify = fresh();
  const at = Date.now();
  notify.appendNotifyLog({ id: 'b', at, read: false }, 30);
  notify.appendNotifyLog({ id: 'c', at, read: false }, 30);
  notify.markNotifyLogRead(['b']);
  const list = notify.readNotifyLog();
  assert.equal(list.find((item) => item.id === 'b').read, true);
  assert.equal(list.find((item) => item.id === 'c').read, false);
});

test('cleanup records stay read and have no session id', () => {
  const notify = fresh();
  notify.appendNotifyLog(
    {
      id: 'cleanup-1',
      kind: 'cleanup',
      sessionId: null,
      workspaceId: null,
      title: '会话自动整理',
      summary: '已归档 2 个会话',
      at: Date.now(),
      read: true,
      muted: false,
    },
    30,
  );
  const entry = notify.readNotifyLog()[0];
  assert.equal(entry.kind, 'cleanup');
  assert.equal(entry.read, true);
  assert.equal(entry.sessionId, null);
});
