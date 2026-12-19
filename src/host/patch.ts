/**
 * 宿主侧 cordis.patch 读写：识别被禁用的插件条目并在需要时重新启用。
 */
import fs from 'node:fs';
import { LEGACY_BUNDLE } from '../shared/constants.js';
import { profilePatchFile } from './paths.js';

/** profile patch 里一条「纯 id + disabled: true」的禁用记录；`name` 缺省时为 null。 */
export interface DisabledPatchRow {
  id: string;
  name: string | null;
}

/** profile patch 里一条把某插件置为 disabled 的记录，区分字面量开关与条件表达式。 */
export interface ProfileOverrideRow {
  id: string;
  /** 字面量 `disabled: true/false` 的取值；条件表达式时为 null。 */
  disabled: boolean | null;
  /** 该块用 `!!js` 条件判断，取值只能在宿主侧求值，UI 不猜。 */
  conditional: boolean;
}

/** 判断某个条目 id 是否属于本插件（含改名前的旧 bundle 名），自保护判断统一走这里。 */
export function isSelfEntryId(value: unknown): boolean {
  return typeof value === 'string' && (value.indexOf('dsh-keeper') !== -1 || value.indexOf(LEGACY_BUNDLE) !== -1);
}

/** 一条 patch 记录的起始行（`- ` 开头，或单独一行 `-`）。 */
export const PATCH_BLOCK_START = /^\s*-\s/;

/** 块内 `id:` 的取值，兼容 `- id:` 与带引号写法。 */
export const PATCH_BLOCK_ID = /^\s*-?\s*id:\s*["']?([^"'\s#]+)/;

/** 块内 `name:` 的取值；缺省时调用方按 null 处理。 */
export const PATCH_BLOCK_NAME = /^\s*name:\s*["']?([^"'\s#]+)/;

/** 判断整块里是否有字面量 `disabled: true`（不接受表达式）。 */
export const PATCH_BLOCK_DISABLED = /^\s*disabled:\s*true\s*$/m;

/**
* 本 profile 通过 patch 覆盖禁用的行（`- id: <x>` 且仅 `disabled: true`）。
* Loader 会把这些行从实时入口列表里摘掉，`pluginManager.listPlugins()`
* 既看不到也再启用不了；profile 的 patch 层是唯一还在的记录。
*/
export function readDisabledPatches(): DisabledPatchRow[] {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const blocks: { lines: string[] }[] = [];
  let current: { lines: string[] } | null = null;
  for (const line of lines) {
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      if (current) blocks.push(current);
      current = { lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  const rows: DisabledPatchRow[] = [];
  for (const block of blocks) {
    const body = block.lines.join('\n');
    if (!PATCH_BLOCK_DISABLED.test(body)) continue;
    const idMatch = block.lines.map((line) => line.match(PATCH_BLOCK_ID)).find(Boolean);
    if (!idMatch) continue;
    const keys = block.lines
      .map((line) => line.match(/^\s{2,}([A-Za-z_][\w-]*):/))
      .filter((match): match is RegExpMatchArray => match !== null)
      .map((match) => match[1]);
    if (keys.some((key) => key !== 'id' && key !== 'name' && key !== 'disabled')) continue;
    const id = idMatch[1];
    if (!id) continue;
    const nameMatch = block.lines.map((line) => line.match(PATCH_BLOCK_NAME)).find(Boolean);
    rows.push({ id, name: nameMatch ? nameMatch[1] ?? null : null });
  }
  return rows;
}

/**
* 读取每个用字面量布尔 `disabled` 开关单个插件的 profile patch 块，
* 让界面能区分手动覆盖和安装默认。条件式（`!!js`）patch 只标为条件式，
* 不做猜测。
*/
export function readProfileOverrides(): ProfileOverrideRow[] {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const blocks: { lines: string[] }[] = [];
  let current: { lines: string[] } | null = null;
  for (const line of lines) {
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      if (current) blocks.push(current);
      current = { lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  const rows: ProfileOverrideRow[] = [];
  for (const block of blocks) {
    const body = block.lines.join('\n');
    const idMatch = block.lines.map((line) => line.match(PATCH_BLOCK_ID)).find(Boolean);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (!id) continue;
    const literal = body.match(/^\s*disabled:\s*(true|false)\s*$/m);
    const conditional = /^\s*disabled:\s*!!js/m.test(body) || /!!js|!!str/.test(body);
    if (!literal && !conditional) continue;
    rows.push({
      id,
      disabled: literal ? literal[1] === 'true' : null,
      conditional,
    });
  }
  return rows;
}

/** 删掉一条纯 `- id / disabled: true` 覆盖，让 Loader 重新挂载它。 */
export function enableDisabledPatch(patchId: string): boolean {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return false;
  }
  const lines = text.split(/\r?\n/);
  let start = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    const match = line.match(PATCH_BLOCK_ID);
    if (!match || match[1] !== patchId) continue;
    if (!(PATCH_BLOCK_START.test(line) || line.trim() === '-')) continue;
    start = index;
    break;
  }
  if (start === -1) return false;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      end = index;
      break;
    }
  }
  if (end >= lines.length) end = lines.length;
  while (end < lines.length) {
    const line = lines[end];
    if (line === undefined || line.trim() !== '') break;
    end += 1;
  }
  const blockText = lines.slice(start, end).join('\n');
  if (!PATCH_BLOCK_DISABLED.test(blockText)) return false;
  lines.splice(start, end - start);
  const next = `${lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '')}\n`;
  try {
    fs.writeFileSync(profilePatchFile(), next, 'utf8');
  } catch {
    return false;
  }
  return true;
}

/** 允许写入 patch 的条目 id 形状，挡掉换行与 YAML 特殊字符。 */
const PATCH_ID_SAFE = /^[A-Za-z0-9._@/-]{1,200}$/;

/**
 * 追加一条「禁用某个 Loader 入口」的覆盖。
 * Loader 只在启动时读 patch，所以这条不会立刻停掉当前运行中的插件；
 * 已有同 id 的禁用记录时直接返回 true，保证重复调用幂等。
 */
export function appendDisabledPatch(patchId: string): boolean {
  if (!PATCH_ID_SAFE.test(patchId)) return false;
  if (readDisabledPatches().some((row) => row.id === patchId)) return true;
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    /* 文件不存在时从空内容开始写 */
  }
  const head = text.replace(/\s+$/, '');
  const block = `- id: ${patchId}\n  disabled: true\n`;
  const next = head ? `${head}\n${block}` : block;
  try {
    fs.writeFileSync(profilePatchFile(), next, 'utf8');
  } catch {
    return false;
  }
  return true;
}
