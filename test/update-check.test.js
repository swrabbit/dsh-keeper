import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCompareVersions } from './helpers.js';

const compare = loadCompareVersions();

test('compares release versions numerically', () => {
  assert.equal(compare('1.0.0', '1.0.1'), -1);
  assert.equal(compare('2.0.0', '1.9.9'), 1);
  assert.equal(compare('1.0.0', '1.0.0'), 0);
  assert.equal(compare('0.1.9', '0.1.10'), -1);
});

test('prerelease sorts before its release and segments compare', () => {
  assert.equal(compare('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(compare('1.0.0', '1.0.0-rc.1'), 1);
  assert.equal(compare('1.0.0-rc.2', '1.0.0-rc.1'), 1);
  assert.equal(compare('1.0.0-beta', '1.0.0-alpha'), 1);
});

test('handles v prefix and build metadata', () => {
  assert.equal(compare('v0.2.0', '0.2.0'), 0);
  assert.equal(compare('1.2.3+build.5', '1.2.3'), 0);
});
