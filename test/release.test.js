import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChangelog,
  applyClient,
  applyHostVersion,
  applyPackageJson,
  applyReadme,
  compareVersions,
} from '../scripts/release.mjs';

test('release helpers bump package, host and client versions', () => {
  const pkg = applyPackageJson('{"name":"x","version":"0.0.1"}', '0.0.2');
  assert.match(pkg, /"version": "0.0.2"/);
  assert.match(applyHostVersion("const PLUGIN_VERSION = '0.0.1';\n", '0.0.2'), /PLUGIN_VERSION = '0.0.2'/);
  assert.match(applyClient("const version = boot?.version ?? '0.0.1';\n", '0.0.2'), /boot\?\.version \?\? '0.0.2'/);
});

test('release helpers promote README unreleased section and screenshot cache version', () => {
  const readme = applyReadme('### 未发布\n\n- change\n\n![a](x.png?v=0.0.1)\n', '0.0.2', '2026-01-02');
  assert.match(readme, /### 0\.0\.2 - 2026-01-02/);
  assert.match(readme, /\?v=0\.0\.2/);
  assert.doesNotMatch(readme, /### 未发布/);
});

test('release helpers promote CHANGELOG unreleased section', () => {
  const changelog = applyChangelog('## [未发布]\n\n- change\n', '0.0.2', '2026-01-02');
  assert.match(changelog, /## \[0\.0\.2\] - 2026-01-02/);
});

test('release helpers compare versions', () => {
  assert.equal(compareVersions('0.0.2', '0.0.1'), 1);
  assert.equal(compareVersions('0.1.0', '0.0.9'), 1);
  assert.equal(compareVersions('0.0.1', '0.0.1'), 0);
  assert.equal(compareVersions('0.0.0', '0.0.1'), -1);
});
