import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/*
 * Restore-session smoke at the real host API level: the plugin module is
 * imported against a temporary DSH_HOME and a stub Cordis context, so the
 * tests exercise the same delete/restore code the running host uses.
 */

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keeper-restore-'));
process.env.DSH_HOME = home;
process.env.DSH_PROFILE_DIR = path.join(home, 'profiles', 'desktop');

const mod = await import(new URL('../dist/index.js', import.meta.url).href);

let handler = null;
const workspaces = new Map();
const ctx = {
  webServer: {
    register(config) {
      handler = config.handler;
      return () => {};
    },
  },
  connection: { requestRejection: () => undefined },
  effect(fn) {
    fn();
    return () => {};
  },
  sessionPersistence: {
    list: async () => [],
    stat: async () => null,
    open: async () => {
      throw new Error('no persistence in tests');
    },
  },
  sessionController: { list: async () => ({ items: [] }) },
  workspaceRegistry: {
    get: (id) => workspaces.get(id) ?? null,
    list: () => [...workspaces.values()],
    resolveByPath: () => null,
    create: () => null,
  },
};
mod.apply(ctx);
assert.equal(typeof handler, 'function');

const trashRoot = path.join(home, 'storages', 'dsh-omni-keeper', 'trash');

async function api(method, payload) {
  let status = 0;
  let body = '';
  const req = {
    method: 'POST',
    url: `/dsh-omni-keeper/api/${method}`,
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify(payload));
    },
  };
  const res = {
    writeHead(next) {
      status = next;
    },
    end(chunk = '') {
      body = String(chunk);
    },
  };
  await handler(req, res);
  return { status, body: body ? JSON.parse(body) : null };
}

function reset() {
  fs.rmSync(path.join(home, 'sessions'), { recursive: true, force: true });
  fs.rmSync(trashRoot, { recursive: true, force: true });
  fs.mkdirSync(trashRoot, { recursive: true });
  workspaces.clear();
}

function fixture(id, { attachThrows = false } = {}) {
  const trashId = `t-${id.replace(/^session-/, '')}`;
  const dir = path.join(trashRoot, trashId);
  const originalDir = path.join(home, 'sessions', 'g', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'session.v4.jsonl'), 'x');
  fs.writeFileSync(
    path.join(dir, '.dsh-omni-keeper-trash.json'),
    JSON.stringify({
      sessionId: id,
      trashId,
      title: `Title ${id}`,
      workspaceId: 'ws-1',
      workspacePath: '/tmp/ws',
      workspaceTitle: 'WS',
      originalDir,
      deletedAt: Date.now(),
      wasArchived: false,
    }),
  );
  workspaces.set('ws-1', {
    id: 'ws-1',
    title: 'WS',
    path: '/tmp/ws',
    sessionIds: [],
    attachSession: async () => {
      if (attachThrows) throw new Error('attach boom');
    },
    detachSession: async () => {},
  });
  return { dir, originalDir };
}

test('restore moves the directory back and attaches it', async () => {
  reset();
  const { dir, originalDir } = fixture('session-restore-ok');
  const result = await api('restoreSessions', { sessionIds: ['session-restore-ok'] });
  assert.equal(result.body.ok, true);
  assert.equal(result.body.value.done.length, 1);
  assert.equal(result.body.value.errors.length, 0);
  assert.equal(fs.existsSync(originalDir), true);
  assert.equal(fs.existsSync(dir), false);
});

test('attach failure rolls the directory back into the trash', async () => {
  reset();
  const { dir, originalDir } = fixture('session-restore-fail', { attachThrows: true });
  const result = await api('restoreSessions', { sessionIds: ['session-restore-fail'] });
  assert.equal(result.body.ok, true);
  assert.equal(result.body.value.done.length, 0);
  assert.equal(result.body.value.errors.length, 1);
  assert.equal(result.body.value.errors[0].code, 'ATTACH_FAILED');
  assert.match(result.body.value.errors[0].message, /已放回回收站/);
  assert.equal(fs.existsSync(originalDir), false);
  assert.equal(fs.existsSync(dir), true);
  assert.equal(fs.existsSync(path.join(dir, '.dsh-omni-keeper-trash.json')), true);
});

test('missing trash entry is reported, not silently ignored', async () => {
  reset();
  const result = await api('restoreSessions', { sessionIds: ['session-not-in-trash'] });
  assert.equal(result.body.ok, true);
  assert.equal(result.body.value.done.length, 0);
  assert.equal(result.body.value.errors[0].code, 'NOT_IN_TRASH');
});
