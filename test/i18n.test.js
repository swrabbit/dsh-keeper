import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8');

function extractDict(source) {
  const lines = source.split('\n');
  const zhStart = lines.findIndex((line) => /^  zh: \{$/.test(line));
  const enStart = lines.findIndex((line) => /^  en: \{$/.test(line));
  const zhEnd = lines.findIndex((line, index) => index > zhStart && /^  \},$/.test(line));
  const enEnd = lines.findIndex((line, index) => index > enStart && /^  \},$/.test(line));
  assert.ok(zhStart > -1 && enStart > -1, 'DICT zh/en blocks not found');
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
  return { zh: parse(zhStart, zhEnd), en: parse(enStart, enEnd) };
}

const dict = extractDict(SRC);
const used = [...new Set([...SRC.matchAll(/\bt\(\s*'([^']+)'|"([^"]+)"\s*\)/g)].map((m) => m[1] || m[2]))];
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
      if (!SRC.includes(`'{${token.slice(1, -1)}}'`)) missingReplacement.add(token);
    }
  }
  assert.deepEqual(mismatched, [], `placeholder count mismatch: ${mismatched.join(', ')}`);
  assert.deepEqual([...missingReplacement], [], `placeholder not replaced in code: ${[...missingReplacement].join(', ')}`);
});
