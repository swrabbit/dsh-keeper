import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMergeExport } from './helpers.js';

const { mergeExportBodies } = loadMergeExport();

test('merge export joins markdown with separators', () => {
  assert.equal(
    mergeExportBodies(['# A\n\ntext a', '# B\n\ntext b'], 'md'),
    '# A\n\ntext a\n\n---\n\n# B\n\ntext b',
  );
});

test('merge export joins plain text with a divider', () => {
  assert.equal(
    mergeExportBodies(['A', 'B'], 'txt'),
    `A\n\n${'='.repeat(64)}\n\nB`,
  );
});

test('merge export joins jsonl lines', () => {
  assert.equal(mergeExportBodies(['{"a":1}\n{"a":2}', '{"b":3}'], 'jsonl'), '{"a":1}\n{"a":2}\n{"b":3}');
});

test('merge export ignores empty bodies and defaults to markdown', () => {
  assert.equal(mergeExportBodies([], 'md'), '');
  assert.equal(mergeExportBodies([null, '', 'x'], 'md'), 'x');
  assert.equal(mergeExportBodies(['x'], 'zstd'), 'x');
});

test('merge export adds a table of contents and anchors when labels are provided', () => {
  const out = mergeExportBodies(['# A\n\ntext a', '# B\n\ntext b'], 'md', ['A', 'B']);
  assert.match(out, /^# 合并导出（2 个会话）/);
  assert.match(out, /- \[A\]\(#dsh-omni-keeper-session-1\)/);
  assert.match(out, /- \[B\]\(#dsh-omni-keeper-session-2\)/);
  assert.match(out, /<h1 id="dsh-omni-keeper-session-1">A<\/h1>/);
  assert.match(out, /<h1 id="dsh-omni-keeper-session-2">B<\/h1>/);
});
