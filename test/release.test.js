import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyChangelog,
  applyClient,
  applyHostVersion,
  applyPackageJson,
  applyReadme,
  compareVersions,
} from '../scripts/release.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

test('root entry files have moved into src/', () => {
  // 迁移后根目录不再有 client.js / index.js：客户端入口是 src/client/main.ts，
  // 宿主入口是 src/index.ts（产物 dist/index.js）。防止有人把源码又写回根目录。
  for (const file of ['client.js', 'index.js']) {
    assert.equal(fs.existsSync(path.join(ROOT, file)), false, `根目录不应再有 ${file}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'src', 'client', 'main.ts')), '缺少 src/client/main.ts');
  assert.ok(fs.existsSync(path.join(ROOT, 'src', 'index.ts')), '缺少 src/index.ts');
});

test('release targets the version markers that actually exist in this repo', () => {
  // 迁移后版本号落在三处：package.json、src/shared/constants.ts、客户端 fallback（settings.ts）。
  // 这条测试盯住后两处的写法，避免 release.mjs 的正则与实际源码脱节（改了写法却静默不生效）。
  const settings = fs.readFileSync(path.join(ROOT, 'src', 'client', 'views', 'settings.ts'), 'utf8');
  assert.match(settings, /boot\?\.version \?\? '\d+\.\d+\.\d+'/, 'settings.ts 里应有 boot?.version ?? 版本号');

  const constants = fs.readFileSync(path.join(ROOT, 'src', 'shared', 'constants.ts'), 'utf8');
  const match = /export const PLUGIN_VERSION = '(\d+\.\d+\.\d+)';/.exec(constants);
  assert.ok(match, 'constants.ts 里应有 export const PLUGIN_VERSION');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(match[1], pkg.version, 'PLUGIN_VERSION 必须与 package.json version 一致');
});
