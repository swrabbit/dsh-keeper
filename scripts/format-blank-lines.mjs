#!/usr/bin/env node
/**
 * 顶层声明空行检查器（P7 阶段 C 用）。
 *
 * 按 TODO-MIGRATION 5.4 第 9 条执行：`function` / `class` / `interface` 这类有体量的声明之间
 * 空一行；连续短类型别名（`export type A = …`）属于同一组，统一不隔空行；
 * 同组 `import` 与同组 `const` / `let` 不检查（保留作者原本的分段意图）。
 *
 * 只处理「顶层声明块之间」的空行，不重排缩进、不动注释、不改任何代码字符：
 * `--check` 只出报告（有差异时退出码 1），`--write` 才落盘。
 * 注释、模板字符串、多行字符串内部的行一律跳过，避免把其中的文字误判成声明。
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 单个顶层声明块：声明起始行、文档注释起始行、结束行、块后空行数。行号从 0 起。 */
function collectBlocks(lines) {
  const state = scanStates(lines);
  const blocks = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === '' || /^\s/.test(line)) continue;
    if (state.comment[i] || state.template[i]) continue;
    // 只认括号深度为 0 的行：函数体里漏缩进的语句也算体内容，不当顶层声明。
    if (state.depth[i] !== 0) continue;
    const kind = classify(line);
    if (!kind) continue;
    blocks.push({ start: i, docStart: i, end: i, kind, emptyAfter: 0 });
  }
  for (const block of blocks) block.docStart = docStartOf(lines, state, block.start);
  for (const block of blocks) block.hasDoc = block.docStart < block.start;
  for (let k = 0; k < blocks.length; k += 1) {
    const next = blocks[k + 1];
    const limit = next ? next.docStart : lines.length;
    let end = limit - 1;
    while (end > blocks[k].start && lines[end].trim() === '') end -= 1;
    blocks[k].end = end;
    blocks[k].emptyAfter = next ? next.docStart - end - 1 : 0;
  }
  return blocks;
}

/**
 * 找出紧贴声明的文档注释起始行。
 *
 * 紧贴在声明上方的块注释或连续 `//` 注释都视作该声明的一部分，所以空行要求加在
 * 注释之前——这也是唯一合理的位置：注释与它解释的声明之间不该有空行。
 */
function docStartOf(lines, state, start) {
  let i = start - 1;
  if (i < 0) return start;
  const text = (n) => lines[n].trim();
  if (text(i).startsWith('//')) {
    while (i >= 0 && text(i).startsWith('//')) i -= 1;
    return state.depth[i + 1] === 0 ? i + 1 : start;
  }
  const isBlockLine = (n) => {
    const value = text(n);
    return state.comment[n] || value.startsWith('*') || value.startsWith('/*') || value.startsWith('*/');
  };
  if (!isBlockLine(i)) return start;
  while (i >= 0 && isBlockLine(i) && !text(i).startsWith('/*')) i -= 1;
  if (i < 0 || !text(i).startsWith('/*') || state.depth[i] !== 0) return start;
  return i;
}

/**
 * 顶层声明类型；`export {}` / `export type {}` 归到 export-list，不参与空行要求。
 * `type` 别名单列一类：几行短别名常是「同一个结果的几种形态」，连着写比拆开更好读。
 */
function classify(line) {
  if (/^export\s+(type\s+)?\{/.test(line)) return 'export-list';
  if (/^import\b/.test(line)) return 'import';
  if (/^(export\s+(default\s+)?)?(async\s+)?function\b/.test(line)) return 'function';
  if (/^(export\s+)?(default\s+)?(abstract\s+)?class\b/.test(line)) return 'class';
  if (/^(export\s+)?(declare\s+)?type\s+[\w$]/.test(line)) return 'type-alias';
  if (/^(export\s+)?(declare\s+)?(interface|enum|namespace)\b/.test(line)) return 'type';
  if (/^(export\s+)?(const|let|var)\b/.test(line)) return 'binding';
  return '';
}

/**
 * 标记每一行是否落在块注释或模板字符串里，并记下每行开始时的括号深度。
 *
 * 只需要「这一行开头是否在注释/模板内」「是否位于顶层」这两个判断，所以按行推进、
 * 跨行保留状态；行内字符串做跳过处理，避免 `//`、`}` 出现在字符串里被算错。
 */
function scanStates(lines) {
  const comment = new Array(lines.length).fill(false);
  const template = new Array(lines.length).fill(false);
  const depth = new Array(lines.length).fill(0);
  let inComment = false;
  let inTemplate = false;
  let level = 0;
  // 行内上一个有意义的字符，用来区分正则字面量与除号（`= /…/` 是正则，`a / b` 是除号）。
  let last = '';
  for (let i = 0; i < lines.length; i += 1) {
    comment[i] = inComment;
    template[i] = inTemplate;
    depth[i] = level;
    const line = lines[i];
    let j = 0;
    while (j < line.length) {
      if (inTemplate) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === '`') inTemplate = false;
        j += 1;
        continue;
      }
      if (inComment) {
        const end = line.indexOf('*/', j);
        if (end < 0) {
          j = line.length;
          break;
        }
        inComment = false;
        j = end + 2;
        continue;
      }
      const ch = line[j];
      if (ch === '/' && line[j + 1] === '*') {
        inComment = true;
        j += 2;
        continue;
      }
      // 正则字面量整段跳过：里面的 `(`、`[`、引号会把括号深度算歪，进而把后面的顶层声明误判成函数体。
      if (ch === '/' && line[j + 1] !== '/' && line[j + 1] !== '*') {
        const canStart = last === '' || /[=(,:;[!&|?{}+\-*%<>~^]/.test(last);
        if (canStart) {
          j += 1;
          let inClass = false;
          while (j < line.length) {
            const c = line[j];
            if (c === '\\') {
              j += 2;
              continue;
            }
            if (c === '[') inClass = true;
            else if (c === ']') inClass = false;
            else if (c === '/' && !inClass) {
              j += 1;
              break;
            }
            j += 1;
          }
          last = '/';
          continue;
        }
      }
      if (ch === '/' && line[j + 1] === '/') break;
      if (ch === '`') {
        inTemplate = true;
        j += 1;
        last = '`';
        continue;
      }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        j += 1;
        while (j < line.length) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === quote) {
            j += 1;
            break;
          }
          j += 1;
        }
        last = quote;
        continue;
      }
      if (ch === '{' || ch === '(' || ch === '[') level += 1;
      else if (ch === '}' || ch === ')' || ch === ']') level -= 1;
      if (!/\s/.test(ch)) last = ch;
      j += 1;
    }
  }
  return { comment, template, depth };
}

/**
 * 相邻声明之间要求几个空行。
 * `must` 恰好一个：有体量的声明之间；`never` 恰好零个：连续短类型别名（同一组成员）；
 * `free` 不检查：同组 import、同组 const/let、文件尾导出列表——加与不加都不算错。
 */
function blankRule(prev, next) {
  if (prev.kind === 'export-list' || next.kind === 'export-list') return 'free';
  // 注释上方必须是空行：否则这段注释会被上一行的代码夹住，看不出它解释的是谁。
  // 这条不分声明类型，`const` 也适用。
  if (next.hasDoc) return 'must';
  if (prev.kind === 'import' && next.kind === 'import') return 'free';
  if (prev.kind === 'binding' && next.kind === 'binding') return 'free';
  if (prev.kind === 'type-alias' && next.kind === 'type-alias') {
    // 只剩「都没带注释」的情况：都在一行里写的短别名紧贴，签名展开成多行的块之间保留空行。
    const singleLine = (block) => block.start === block.end;
    return singleLine(prev) && singleLine(next) ? 'never' : 'must';
  }
  return 'must';
}

/** 报告里用的声明摘要：去掉多余空格，超长截断。 */
function label(line) {
  const text = line.trim().replace(/\s+/g, ' ');
  return text.length > 64 ? `${text.slice(0, 61)}…` : text;
}

/** 文件头注释与第一个顶层声明之间同样要空一行。 */
function headerGapIssue(lines, blocks) {
  if (blocks.length === 0) return null;
  const first = lines[0] || '';
  if (!/^\/\*\*?/.test(first.trim())) return null;
  let end = 0;
  while (end < lines.length && !lines[end].includes('*/')) end += 1;
  if (end >= lines.length) return null;
  const next = blocks[0];
  if (next.docStart <= end) return null;
  const gap = next.docStart - end - 1;
  if (gap === 1) return null;
  return { at: next.docStart, from: end + 1, gap, want: 1, prev: lines[end], next: lines[next.docStart] };
}

/** 递归收集 src 下的 TS 文件（含 .d.ts）。 */
function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (name.endsWith('.ts')) out.push(full);
  }
  return out.sort();
}

const args = process.argv.slice(2);
const write = args.includes('--write');
const dirFilter = (args.find((arg) => arg.startsWith('--dir=')) || '').slice('--dir='.length);
const srcArg = args.find((arg) => arg.startsWith('--src='));
const srcDir = srcArg ? path.resolve(root, srcArg.slice('--src='.length)) : path.join(root, 'src');
const detailArg = args.find((arg) => arg.startsWith('--detail='));
const detailLimit = detailArg ? Number(detailArg.slice('--detail='.length)) : 60;
const detailShown = Number.isFinite(detailLimit) ? detailLimit : 60;

const files = listFiles(srcDir).filter((file) => {
  if (!dirFilter) return true;
  const relDir = path.relative(srcDir, file).split(path.sep).join('/');
  const prefix = dirFilter.endsWith('/') ? dirFilter : `${dirFilter}/`;
  return relDir.startsWith(prefix);
});
const byDir = new Map();
const details = [];
let blockCount = 0;
let issueCount = 0;
let missingCount = 0;
let extraCount = 0;
let touched = 0;

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const blocks = collectBlocks(lines);
  blockCount += blocks.length;
  const rel = path.relative(root, file).split(path.sep).join('/');
  const issues = [];
  const header = headerGapIssue(lines, blocks);
  if (header) issues.push(header);
  for (let k = 0; k < blocks.length - 1; k += 1) {
    const prev = blocks[k];
    const next = blocks[k + 1];
    const rule = blankRule(prev, next);
    if (rule === 'free') continue;
    const want = rule === 'must' ? 1 : 0;
    if (prev.emptyAfter === want) continue;
    issues.push({
      at: next.docStart,
      from: prev.end + 1,
      gap: prev.emptyAfter,
      want,
      prev: lines[prev.end],
      next: lines[next.docStart],
    });
  }
  if (issues.length === 0) continue;
  touched += 1;
  issueCount += issues.length;
  for (const issue of issues) {
    if (issue.gap < issue.want) missingCount += 1;
    else extraCount += 1;
  }
  const dirName = path.relative(srcDir, file).split(path.sep)[0];
  byDir.set(dirName, (byDir.get(dirName) || 0) + issues.length);
  issues.sort((a, b) => a.at - b.at);
  details.push({ file: rel, issues });
  if (write) {
    // 从后往前改，前面的行号不受影响；少的补到 want，多的删到 want。
    const sorted = [...issues].sort((a, b) => b.at - a.at);
    for (const issue of sorted) {
      if (issue.gap < issue.want) {
        lines.splice(issue.at, 0, ...new Array(issue.want - issue.gap).fill(''));
      } else {
        lines.splice(issue.from, issue.gap - issue.want);
      }
    }
    writeFileSync(file, lines.join(eol), 'utf8');
  }
}

console.log(`[blank-lines] 扫描 ${files.length} 个文件、${blockCount} 处顶层声明`);
if (issueCount === 0) {
  console.log('[blank-lines] 全部符合：声明之间都只有一个空行');
  process.exit(0);
}
console.log(`[blank-lines] 需补空行 ${missingCount} 处、多余空行 ${extraCount} 处，涉及 ${touched} 个文件`);
for (const [dir, count] of [...byDir.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`[blank-lines]   ${dir.padEnd(12)} ${String(count).padStart(3)} 处`);
}
if (detailLimit > 0) {
  console.log('[blank-lines] 明细（行号 → 类型 → 相邻声明）：');
  let shown = 0;
  for (const { file, issues } of details) {
    if (shown >= detailLimit) break;
    console.log(`[blank-lines] ${file}`);
    for (const issue of issues) {
      if (shown >= detailLimit) {
        console.log('[blank-lines]   …（明细已达上限，用 --detail=N 展开）');
        break;
      }
      const tag = issue.gap < issue.want ? '缺空行' : `多 ${issue.gap - issue.want} 行`;
      console.log(`[blank-lines]   ${String(issue.at + 1).padStart(4)}  ${tag}  ${label(issue.prev)} ⇢ ${label(issue.next)}`);
      shown += 1;
    }
  }
}
if (write) console.log('[blank-lines] 已写入（--write）');
else console.log('[blank-lines] 未改动文件（加 --write 才落盘）');
process.exit(write ? 0 : 1);
