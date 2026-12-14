import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 字典已搬到 src/client/core/dict.ts：字典本身读源码（保留原有缩进与引号），
// t() 的调用点读构建产物（esbuild 不压缩，调用点仍在）。
const DICT_SRC = fs.readFileSync(path.join(ROOT, 'src', 'client', 'core', 'dict.ts'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'dist', 'client.js'), 'utf8');

function extractDict(source) {
  // 按 \r?\n 切分：Windows 上 core.autocrlf=true 的 clone 会把源码 checkout 成 CRLF，
  // 只按 \n 切分行尾会留下 \r，导致 `zh: {` / `},` 的整行匹配失败。
  const lines = source.split(/\r?\n/);
  const findBlock = (key) => {
    const start = lines.findIndex((line) => new RegExp(`^(\\s+)${key}: \\{$`).test(line));
    if (start < 0) return { start: -1, end: -1 };
    const indent = /^(\s+)/.exec(lines[start])[1];
    const end = lines.findIndex((line, index) => index > start && line === `${indent}},`);
    return { start, end };
  };
  const zhBlock = findBlock('zh');
  const enBlock = findBlock('en');
  assert.ok(zhBlock.start > -1 && enBlock.start > -1, 'DICT zh/en blocks not found');
  const parse = (start, end) => {
    const entries = new Map();
    const duplicates = [];
    for (let i = start + 1; i < end; i += 1) {
      const match = /^\s+([A-Za-z0-9_]+):\s?(.*)$/.exec(lines[i]);
      if (!match) continue;
      if (entries.has(match[1])) duplicates.push(match[1]);
      entries.set(match[1], match[2]);
    }
    return { entries, duplicates };
  };
  return { zh: parse(zhBlock.start, zhBlock.end), en: parse(enBlock.start, enBlock.end) };
}

const dict = extractDict(DICT_SRC);
const used = [...new Set([...SRC.matchAll(/\bt\(\s*'([^']+)'|\bt\(\s*"([^"]+)"/g)].map((m) => m[1] || m[2]))];
const quoted = new Set([...SRC.matchAll(/['"]([A-Za-z][A-Za-z0-9_]*)['"]/g)].map((m) => m[1]));

test('every t() key exists in zh and en dictionaries', () => {
  const missingZh = used.filter((key) => !dict.zh.entries.has(key));
  const missingEn = used.filter((key) => !dict.en.entries.has(key));
  assert.deepEqual(missingZh, [], `missing zh keys: ${missingZh.join(', ')}`);
  assert.deepEqual(missingEn, [], `missing en keys: ${missingEn.join(', ')}`);
});

test('zh and en dictionaries have the same keys', () => {
  const onlyZh = [...dict.zh.entries.keys()].filter((key) => !dict.en.entries.has(key));
  const onlyEn = [...dict.en.entries.keys()].filter((key) => !dict.zh.entries.has(key));
  assert.deepEqual(onlyZh, [], `keys only in zh: ${onlyZh.join(', ')}`);
  assert.deepEqual(onlyEn, [], `keys only in en: ${onlyEn.join(', ')}`);
});

test('dictionary keys are unique', () => {
  assert.deepEqual(dict.zh.duplicates, [], `duplicate zh keys: ${dict.zh.duplicates.join(', ')}`);
  assert.deepEqual(dict.en.duplicates, [], `duplicate en keys: ${dict.en.duplicates.join(', ')}`);
});

test('every dictionary key is referenced in the source', () => {
  const unused = [...dict.zh.entries.keys()].filter((key) => !quoted.has(key));
  assert.deepEqual(unused, [], `unused keys: ${unused.join(', ')}`);
});

test('zh and en entries use the same number of placeholders, and every placeholder is replaced in code', () => {
  const placeholders = (text) => [...String(text).matchAll(/\{[A-Za-z0-9_]+\}/g)].map((m) => m[0]).sort();
  const mismatched = [];
  const missingReplacement = new Set();
  for (const key of dict.zh.entries.keys()) {
    const zh = placeholders(dict.zh.entries.get(key));
    const en = placeholders(dict.en.entries.get(key));
    if (zh.length !== en.length) mismatched.push(`${key}: zh=${zh.join('')} en=${en.join('')}`);
    for (const token of [...new Set([...zh, ...en])]) {
      if (!SRC.includes(`'{${token.slice(1, -1)}}'`) && !SRC.includes(`"{${token.slice(1, -1)}}"`)) missingReplacement.add(token);
    }
  }
  assert.deepEqual(mismatched, [], `placeholder count mismatch: ${mismatched.join(', ')}`);
  assert.deepEqual([...missingReplacement], [], `placeholder not replaced in code: ${[...missingReplacement].join(', ')}`);
});

function dictString(dictionary, key) {
  const raw = dictionary.entries.get(key) ?? '';
  const match = /^\s*'([^']*)'|^\s*"([^"]*)"/.exec(raw);
  return match ? (match[1] ?? match[2]) : '';
}

function readLocale(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', name), 'utf8'));
}

const localeZh = readLocale('zh.json');
const localeEn = readLocale('en.json');

test('locale meta files are valid and have the same shape', () => {
  for (const [name, locale] of [['zh', localeZh], ['en', localeEn]]) {
    assert.deepEqual(Object.keys(locale), ['meta'], `${name} locale top-level keys`);
    assert.deepEqual(Object.keys(locale.meta).sort(), ['description', 'title'], `${name} meta keys`);
    assert.equal(typeof locale.meta.title, 'string', `${name} meta.title type`);
    assert.ok(locale.meta.title.trim(), `${name} meta.title is empty`);
    assert.equal(typeof locale.meta.description, 'string', `${name} meta.description type`);
    assert.ok(locale.meta.description.trim(), `${name} meta.description is empty`);
  }
});

test('locale meta title matches the panel name used by the plugin', () => {
  assert.equal(localeZh.meta.title, dictString(dict.zh, 'panelName'), 'zh locale title must match DICT.zh.panelName');
  assert.equal(localeEn.meta.title, dictString(dict.en, 'panelName'), 'en locale title must match DICT.en.panelName');
});

test('locale meta descriptions are single-line and reasonably short', () => {
  for (const [name, locale] of [['zh', localeZh], ['en', localeEn]]) {
    const description = locale.meta.description;
    assert.ok(!description.includes('\n'), `${name} meta.description must be a single line`);
    assert.equal(description, description.trim(), `${name} meta.description must not have surrounding whitespace`);
    assert.ok(description.length <= 300, `${name} meta.description is too long (${description.length} chars)`);
  }
});
