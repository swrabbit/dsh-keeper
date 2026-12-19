#!/usr/bin/env node
/**
 * dist 产物冒烟测试。
 *
 * 迁移后仓库里没有「可对比的旧产物」，所以 CI 与本地都不比字节，只验四件事：
 * 1. 三个产物文件都在（dist/index.js、dist/client.js、dist/host/index.js）；
 * 2. 都能通过 `node --check`；
 * 3. 客户端产物仍带 ModuleLoader 注册块与模块 id（DSH 靠它加载）；
 * 4. 宿主产物能被真正 import，且导出 name / apply / plugin 三个入口。
 *
 * 用法：node scripts/smoke-dist.mjs（或 npm run check）
 */
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const fail = (message) => {
  console.error(`[smoke] ${message}`);
  process.exit(1);
};

const files = ['index.js', 'client.js', path.join('host', 'index.js')];
for (const name of files) {
  const file = path.join(dist, name);
  if (!existsSync(file)) fail(`缺少产物 dist/${name}，先跑 npm run build`);
  const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (check.status !== 0) {
    console.error([check.stdout, check.stderr].filter(Boolean).join('\n'));
    fail(`dist/${name} 语法检查失败`);
  }
}

const client = readFileSync(path.join(dist, 'client.js'), 'utf8');
if (!client.includes('__ModuleLoader__')) fail('dist/client.js 缺少 __ModuleLoader__ 注册块');
if (!client.includes('dsh-omni-keeper')) fail('dist/client.js 缺少模块 id dsh-omni-keeper');

const host = await import(pathToFileURL(path.join(dist, 'index.js')).href);
if (host.name !== 'dsh-omni-keeper') fail(`dist/index.js 导出的 name 应为 dsh-omni-keeper，实际 ${String(host.name)}`);
if (typeof host.apply !== 'function') fail('dist/index.js 未导出 apply 函数');
if (!host.plugin || host.plugin.name !== 'dsh-omni-keeper') fail('dist/index.js 未导出 plugin 元数据');
if (typeof host.plugin.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(host.plugin.version)) {
  fail(`plugin.version 不是合法 semver：${String(host.plugin && host.plugin.version)}`);
}

console.log(`[smoke] ok（宿主 ${host.plugin.version}，客户端 ${(client.length / 1024).toFixed(1)} kB）`);
