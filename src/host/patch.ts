/**
 * 宿主侧 cordis.patch 读写：识别被禁用的插件条目并在需要时重新启用。
 */
import fs from 'node:fs';
import { LEGACY_BUNDLE } from '../shared/constants.js';
import { profilePatchFile } from './paths.js';

export function isSelfEntryId(value) {
  return typeof value === 'string' && (value.indexOf('dsh-keeper') !== -1 || value.indexOf(LEGACY_BUNDLE) !== -1);
}
export const PATCH_BLOCK_START = /^\s*-\s/;
export const PATCH_BLOCK_ID = /^\s*-?\s*id:\s*["']?([^"'\s#]+)/;
export const PATCH_BLOCK_NAME = /^\s*name:\s*["']?([^"'\s#]+)/;
export const PATCH_BLOCK_DISABLED = /^\s*disabled:\s*true\s*$/m;
/**
 * Rows this profile disables through a patch override (`- id: <x>` plus only
 * `disabled: true`). The Loader drops those rows from its live entry list, so
 * `pluginManager.listPlugins()` can neither show nor re-enable them any more;
 * the profile patch layer is the only surviving record.
 */
export function readDisabledPatches() {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (const line of lines) {
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      if (current) blocks.push(current);
      current = { lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  const rows = [];
  for (const block of blocks) {
    const body = block.lines.join('\n');
    if (!PATCH_BLOCK_DISABLED.test(body)) continue;
    const idMatch = block.lines.map((line) => line.match(PATCH_BLOCK_ID)).find(Boolean);
    if (!idMatch) continue;
    const keys = block.lines
      .map((line) => line.match(/^\s{2,}([A-Za-z_][\w-]*):/))
      .filter(Boolean)
      .map((match) => match[1]);
    if (keys.some((key) => key !== 'id' && key !== 'name' && key !== 'disabled')) continue;
    const nameMatch = block.lines.map((line) => line.match(PATCH_BLOCK_NAME)).find(Boolean);
    rows.push({ id: idMatch[1], name: nameMatch ? nameMatch[1] : null });
  }
  return rows;
}
/**
 * Read every profile patch block that toggles one plugin with a literal boolean
 * `disabled`, so the UI can tell a manual override from the installation default.
 * Conditional (`!!js`) patches are reported as conditional and never guessed.
 */
export function readProfileOverrides() {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (const line of lines) {
    if (PATCH_BLOCK_START.test(line) || line.trim() === '-') {
      if (current) blocks.push(current);
      current = { lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  const rows = [];
  for (const block of blocks) {
    const body = block.lines.join('\n');
    const idMatch = block.lines.map((line) => line.match(PATCH_BLOCK_ID)).find(Boolean);
    if (!idMatch) continue;
    const literal = body.match(/^\s*disabled:\s*(true|false)\s*$/m);
    const conditional = /^\s*disabled:\s*!!js/m.test(body) || /!!js|!!str/.test(body);
    if (!literal && !conditional) continue;
    rows.push({
      id: idMatch[1],
      disabled: literal ? literal[1] === 'true' : null,
      conditional,
    });
  }
  return rows;
}
/** Remove one pure `- id / disabled: true` override so the Loader mounts it again. */
export function enableDisabledPatch(patchId) {
  let text = '';
  try {
    text = fs.readFileSync(profilePatchFile(), 'utf8');
  } catch {
    return false;
  }
  const lines = text.split(/\r?\n/);
  let start = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(PATCH_BLOCK_ID);
    if (!match || match[1] !== patchId) continue;
    if (!(PATCH_BLOCK_START.test(lines[index]) || lines[index].trim() === '-')) continue;
    start = index;
    break;
  }
  if (start === -1) return false;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (PATCH_BLOCK_START.test(lines[index]) || lines[index].trim() === '-') {
      end = index;
      break;
    }
  }
  if (end >= lines.length) end = lines.length;
  while (end < lines.length && lines[end].trim() === '') end += 1;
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
