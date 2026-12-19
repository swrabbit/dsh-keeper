#!/usr/bin/env node
// Release preparation for dsh-omni-keeper-plugin.
// Usage: node scripts/release.mjs <x.y.z> [--date YYYY-MM-DD] [--dry-run] [--skip-checks] [--root DIR]
// It bumps versions (package.json + src/shared/constants.ts + the client fallback in
// src/client/views/settings.ts), promotes README/CHANGELOG "未发布" sections, updates
// screenshot cache versions, and runs typecheck/tests/pack checks. Publishing is still
// manual (npm 2FA). 迁移后源码在 src/ 下，根目录不再有 client.js / index.js。

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '..');

function usage() {
  console.log(`Usage: node scripts/release.mjs <x.y.z> [options]

Options:
  --date YYYY-MM-DD   release date (default: today, local time)
  --dry-run           validate and show what would change, write nothing
  --skip-checks       skip node --check / npm test / npm pack
  --root DIR          repo root (default: dsh-omni-keeper directory)
  --help              show this help`);
}

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const out = { root: DEFAULT_ROOT, dryRun: false, skipChecks: false, date: '' };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { out.help = true; continue; }
    if (arg === '--dry-run') { out.dryRun = true; continue; }
    if (arg === '--skip-checks') { out.skipChecks = true; continue; }
    if (arg === '--date') { out.date = argv[++i] || ''; continue; }
    if (arg === '--root') { out.root = path.resolve(argv[++i] || ''); continue; }
    rest.push(arg);
  }
  out.version = rest[0] || '';
  return out;
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const TODAY = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function compareVersions(a, b) {
  const pa = SEMVER.exec(a);
  const pb = SEMVER.exec(b);
  if (!pa || !pb) return 0;
  for (let i = 1; i <= 3; i += 1) {
    const da = Number(pa[i]);
    const db = Number(pb[i]);
    if (da !== db) return da - db;
  }
  return 0;
}

function read(root, name) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) fail(`missing ${name} in ${root}`);
  return fs.readFileSync(file, 'utf8');
}

function applyPackageJson(text, version) {
  const data = JSON.parse(text);
  data.version = version;
  return `${JSON.stringify(data, null, 2)}\n`;
}

function applyHostVersion(text, version) {
  const next = text.replace(/const PLUGIN_VERSION = '[^']+';/, `const PLUGIN_VERSION = '${version}';`);
  if (next === text) fail('src/shared/constants.ts: PLUGIN_VERSION not found');
  return next;
}

function applyClient(text, version) {
  const next = text.replace(/boot\?\.version \?\? '[^']+'/, `boot?.version ?? '${version}'`);
  if (next === text) fail('src/client/views/settings.ts: fallback version not found');
  return next;
}

function applyReadme(text, version, date) {
  if (!/^### 未发布\s*$/m.test(text)) fail('README.md: "### 未发布" section not found');
  let next = text.replace(/^### 未发布\s*$/m, `### ${version} - ${date}`);
  next = next.replace(/\?v=\d+\.\d+\.\d+/g, `?v=${version}`);
  return next;
}

function applyChangelog(text, version, date) {
  if (!/^## \[未发布\]/m.test(text)) fail('CHANGELOG.md: "## [未发布]" section not found');
  return text.replace(/^## \[未发布\]/m, `## [${version}] - ${date}`);
}

function run(label, command, args, cwd) {
  console.log(`\n$ ${label}`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && /\.cmd$/i.test(command),
    env: process.env,
  });
  if (result.error) fail(`${label} failed to start: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} failed with exit code ${result.status}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return; }
  if (!SEMVER.test(args.version)) fail(`invalid version "${args.version}" (expected x.y.z)`);

  const date = args.date || TODAY();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`invalid --date "${date}" (expected YYYY-MM-DD)`);

  const root = args.root;
  const names = [
    'package.json',
    'src/shared/constants.ts',
    'src/client/views/settings.ts',
    'README.md',
    'CHANGELOG.md',
  ];
  const before = Object.fromEntries(names.map((name) => [name, read(root, name)]));

  const current = JSON.parse(before['package.json']).version;
  if (SEMVER.test(current) && compareVersions(args.version, current) <= 0) {
    fail(`new version ${args.version} must be greater than current ${current}`);
  }

  const after = {
    'package.json': applyPackageJson(before['package.json'], args.version),
    'src/shared/constants.ts': applyHostVersion(before['src/shared/constants.ts'], args.version),
    'src/client/views/settings.ts': applyClient(before['src/client/views/settings.ts'], args.version),
    'README.md': applyReadme(before['README.md'], args.version, date),
    'CHANGELOG.md': applyChangelog(before['CHANGELOG.md'], args.version, date),
  };

  const changed = names.filter((name) => before[name] !== after[name]);
  console.log(`release: ${args.version} (${date})`);
  console.log(`changed: ${changed.join(', ')}`);
  if (args.dryRun) {
    console.log('\n[dry-run] nothing written.');
    return;
  }

  for (const name of changed) fs.writeFileSync(path.join(root, name), after[name], 'utf8');
  try {
    if (!args.skipChecks) {
      const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      // 迁移后根目录没有 client.js / index.js，语法自检改为「类型检查 + 构建 + 产物冒烟」；
      // npm test 内部已经先跑一次 npm run build。
      run('npm run typecheck', npm, ['run', 'typecheck'], root);
      run('npm test', npm, ['test'], root);
      run('npm pack --dry-run', npm, ['pack', '--dry-run'], root);
    }
  } catch (error) {
    console.error('release: checks failed, restoring original files');
    for (const name of changed) fs.writeFileSync(path.join(root, name), before[name], 'utf8');
    throw error;
  }

  console.log(`\nOK: ${args.version} prepared. Next steps (manual):`);
  console.log(`  git add package.json src/shared/constants.ts src/client/views/settings.ts README.md CHANGELOG.md`);
  console.log(`  git commit -m "chore: release ${args.version}"`);
  console.log(`  git tag v${args.version}`);
  console.log(`  git -c http.version=HTTP/1.1 -c http.sslBackend=openssl push origin main v${args.version}`);
  console.log(`  npm publish --access public --registry=https://registry.npmjs.org   # requires OTP`);
  console.log(`  GitHub Release: v${args.version} (body from CHANGELOG)`);
}

export {
  applyChangelog,
  applyClient,
  applyHostVersion,
  applyPackageJson,
  applyReadme,
  compareVersions,
};

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
