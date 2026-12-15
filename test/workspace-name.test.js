import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWorkspaceName } from './helpers.js';

const workspaceName = loadWorkspaceName();

const zh = (key) => (key === 'defaultWorkspace' ? '默认工作区' : key);
const en = (key) => (key === 'defaultWorkspace' ? 'Default workspace' : key);

test('localizes the built-in default workspace in both languages', () => {
  assert.equal(workspaceName(zh, 'default-workspace'), '默认工作区');
  assert.equal(workspaceName(en, 'default-workspace'), 'Default workspace');
});

test('keeps a user-defined workspace title as-is', () => {
  assert.equal(workspaceName(zh, 'dsh-plugin-dev'), 'dsh-plugin-dev');
  assert.equal(workspaceName(en, 'dsh-plugin-dev'), 'dsh-plugin-dev');
});

test('falls back to the id when the title is missing', () => {
  assert.equal(workspaceName(zh, '', 'ws-1'), 'ws-1');
  assert.equal(workspaceName(zh, undefined, 'ws-1'), 'ws-1');
});

test('localizes the fallback when it is the default workspace id', () => {
  assert.equal(workspaceName(zh, '', 'default-workspace'), '默认工作区');
  assert.equal(workspaceName(en, null, 'default-workspace'), 'Default workspace');
});

test('trims surrounding whitespace and tolerates non-string input', () => {
  assert.equal(workspaceName(zh, '  work  '), 'work');
  assert.equal(workspaceName(zh, '', ''), '');
  assert.equal(workspaceName(zh, 42, ''), '');
});
