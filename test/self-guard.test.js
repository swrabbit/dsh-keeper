import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSelfEntryGuard } from './helpers.js';

const isOwnEntryId = loadSelfEntryGuard();

/* 自保护：界面「禁用/卸载」按钮与宿主写接口都靠它判断「这是不是管家自己」。 */

test('recognizes the exact bundle name with and without renaming history', () => {
  assert.equal(isOwnEntryId('dsh-omni-keeper'), true);
  assert.equal(isOwnEntryId('dsh-keeper'), true);
  assert.equal(isOwnEntryId('dsh-keeper-plugin'), true);
});

test('recognizes entry ids that append a child after a separator', () => {
  assert.equal(isOwnEntryId('dsh-omni-keeper:client'), true);
  assert.equal(isOwnEntryId('dsh-omni-keeper.main'), true);
  assert.equal(isOwnEntryId('dsh-omni-keeper/sub'), true);
});

test('keeps look-alike ids from other plugins out of the guard', () => {
  assert.equal(isOwnEntryId('dsh-omni-keeper-extra'), false);
  assert.equal(isOwnEntryId('dsh-keeper-toolbox'), false);
  assert.equal(isOwnEntryId('xdsh-keeper'), false);
  assert.equal(isOwnEntryId(''), false);
});

test('tolerates non-string input', () => {
  assert.equal(isOwnEntryId(null), false);
  assert.equal(isOwnEntryId(undefined), false);
  assert.equal(isOwnEntryId(42), false);
  assert.equal(isOwnEntryId({ id: 'dsh-omni-keeper' }), false);
});
