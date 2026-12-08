import test from 'node:test';
import assert from 'node:assert/strict';

import { loadPluginUpdatePlan } from './helpers.js';

const { latestCompatibleVersion } = loadPluginUpdatePlan();

test('picks the highest compatible version and skips incompatible ones', () => {
  assert.equal(
    latestCompatibleVersion([
      { version: '0.34.0-alpha.4', incompatible: true },
      { version: '0.33.2' },
      { version: '0.33.10' },
    ]),
    '0.33.10',
  );
});

test('ignores malformed entries and returns empty when nothing is compatible', () => {
  assert.equal(latestCompatibleVersion([null, {}, { version: 1 }, { version: '1.0.0', incompatible: true }]), '');
  assert.equal(latestCompatibleVersion(null), '');
});

test('orders versions by semver, not by string length', () => {
  assert.equal(latestCompatibleVersion([{ version: '1.9.0' }, { version: '1.10.0' }]), '1.10.0');
});
