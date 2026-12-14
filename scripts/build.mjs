#!/usr/bin/env node
/**
 * 构建脚本。
 *
 * 客户端：esbuild 打包成单文件 IIFE（DSH 客户端只加载一个 client.js）；
 * 宿主：tsc 按 tsconfig.json 编译到 dist/。
 *
 * 产物一律放 dist/，不提交仓库；发布由 prepack 触发一次构建。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

/** 宿主 Electron 内嵌的 Chromium 下限；不依赖 esbuild 默认 target。 */
const CLIENT_TARGET = 'chrome120';

function log(...args) {
  console.log('[build]', ...args);
}

function fail(label, result) {
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
  if (output) console.error(output);
  console.error(`[build] ${label} 失败（exit ${result.status ?? result.error?.message ?? '?'}）`);
  process.exit(1);
}

function run(label, command, args) {
  log(label);
  const result = spawnSync(command, args, { cwd: root, stdio: 'pipe', encoding: 'utf8' });
  if (result.status !== 0) fail(label, result);
}

function size(file) {
  const bytes = statSync(file).size;
  return `${(bytes / 1024).toFixed(1)} kB`;
}

// dist 每次重建，避免残留上一次的产物。
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// 1. 客户端
const clientEntry = path.join(root, 'src/client/main.ts');
if (!existsSync(clientEntry)) {
  console.error('[build] 找不到客户端入口 src/client/main.ts');
  process.exit(1);
}
log(`客户端入口：${path.relative(root, clientEntry)}`);

const esbuild = await import('esbuild');
await esbuild.build({
  entryPoints: [clientEntry],
  outfile: path.join(dist, 'client.js'),
  bundle: true,
  format: 'iife',
  target: CLIENT_TARGET,
  minify: false,
  legalComments: 'none',
  loader: { '.css': 'text' },
  logLevel: 'warning',
});

// 2. 宿主
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
if (!existsSync(tsc)) {
  console.error('[build] 找不到 typescript，先跑 npm install');
  process.exit(1);
}
run('编译宿主（tsc）', process.execPath, [tsc, '-p', 'tsconfig.json']);

// 3. 语法自检
for (const file of ['index.js', 'client.js']) {
  const target = path.join(dist, file);
  if (!existsSync(target)) {
    console.error(`[build] 缺少产物：dist/${file}`);
    process.exit(1);
  }
  const check = spawnSync(process.execPath, ['--check', target], { cwd: root, encoding: 'utf8' });
  if (check.status !== 0) fail(`语法检查 dist/${file}`, check);
  log(`dist/${file}  ${size(target)}`);
}

// 4. 客户端产物必须仍带 ModuleLoader 注册块
const clientOut = readFileSync(path.join(dist, 'client.js'), 'utf8');
if (!clientOut.includes('__ModuleLoader__')) {
  console.error('[build] dist/client.js 缺少 __ModuleLoader__ 注册块');
  process.exit(1);
}
if (!clientOut.includes('dsh-keeper-plugin')) {
  console.error('[build] dist/client.js 缺少模块 id dsh-keeper-plugin');
  process.exit(1);
}

log('完成');
