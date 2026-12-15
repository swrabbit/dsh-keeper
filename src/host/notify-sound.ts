/**
 * 宿主侧提示音：读写声音文件、识别格式。
 */
import fs from 'node:fs';
import path from 'node:path';
import type { KeeperState, SoundKind } from '../types/state.js';
import { soundsDir } from './paths.js';
import { asRecord, fail, readState, writeState } from './state.js';
import { SOUND_KINDS, SOUND_MAX_BYTES, SOUND_MIME, normalizeNotificationSettings } from '../shared/defaults.js';

/** 提示音文件后缀；与 `SOUND_MIME` 的键一一对应。 */
export type SoundExt = keyof typeof SOUND_MIME;

/** 保存 / 清空提示音后的返回：当前类型、显示名与落盘后的状态。 */
export interface SoundSaveResult {
  kind: SoundKind;
  name: string;
  state: KeeperState;
}

/** 读取提示音的返回：base64 内容与 MIME，找不到时两者都为空串。 */
export interface SoundReadResult {
  kind: SoundKind;
  name: string;
  mime: string;
  data: string;
}

const KIND_SET: ReadonlySet<string> = new Set(SOUND_KINDS);

function isSoundKind(value: string): value is SoundKind {
  return KIND_SET.has(value);
}

/** 从请求体里取出提示音类型；不认识的值直接报错，不做兜底。 */
function soundKindOf(payload: unknown): SoundKind {
  const value = asRecord(payload).kind;
  if (typeof value !== 'string' || !isSoundKind(value)) {
    throw fail('BAD_REQUEST', '不支持的提示音类型。');
  }
  return value;
}
/* ------------------------------------------------------ notification sounds */

/** 按文件头识别容器格式：`RIFF` → wav、`OggS` → ogg，其余一律按 mp3 处理。 */
export function soundExtFor(buffer: Buffer): SoundExt {
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'RIFF') return 'wav';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  return 'mp3';
}

/** 在提示音目录里按 mp3 / wav / ogg 顺序找该类型的文件，找不到返回 null。 */
export function findSoundFile(kind: SoundKind): { file: string; ext: SoundExt } | null {
  for (const ext of Object.keys(SOUND_MIME) as SoundExt[]) {
    const file = path.join(soundsDir(), `${kind}.${ext}`);
    try {
      if (fs.existsSync(file)) return { file, ext };
    } catch {
      /* keep looking */
    }
  }
  return null;
}

/**
 * 保存自定义提示音：校验 base64 与 2 MB 上限，按文件头定后缀（同时清掉同类的其他后缀），
 * 再把文件名写进设置。返回落盘后的设置，前端据此刷新。
 */
export function saveNotificationSound(_ctx: DshHostCtx, payload: unknown): SoundSaveResult {
  const kind = soundKindOf(payload);
  const body = asRecord(payload);
  const rawName = typeof body.name === 'string' ? path.basename(body.name).slice(0, 120) : '';
  let base64 = typeof body.data === 'string' ? body.data : '';
  if (base64.startsWith('data:')) {
    const comma = base64.indexOf(',');
    if (comma !== -1) base64 = base64.slice(comma + 1);
  }
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, 'base64');
  } catch {
    throw fail('BAD_REQUEST', '音频内容不是有效的 base64。');
  }
  if (!buffer || buffer.length === 0) throw fail('BAD_REQUEST', '音频文件为空。');
  if (buffer.length > SOUND_MAX_BYTES) throw fail('TOO_LARGE', '音频文件不能超过 2 MB。');
  const ext = soundExtFor(buffer);
  const dir = soundsDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const other of Object.keys(SOUND_MIME) as SoundExt[]) {
      if (other === ext) continue;
      fs.rmSync(path.join(dir, `${kind}.${other}`), { force: true });
    }
    fs.writeFileSync(path.join(dir, `${kind}.${ext}`), buffer);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw fail('IO_ERROR', `写入提示音失败：${detail}`);
  }
  const state = readState();
  const sounds = { ...state.settings.notifications.sounds, [kind]: { name: rawName || `${kind}.${ext}` } };
  state.settings.notifications = normalizeNotificationSettings({ ...state.settings.notifications, sounds });
  const saved = writeState(state);
  return { kind, name: state.settings.notifications.sounds[kind].name, state: saved };
}

/** 读提示音：返回 base64 与 MIME；文件或设置缺失时给空串，由前端回落到内置音。 */
export function readNotificationSound(payload: unknown): SoundReadResult {
  const kind = soundKindOf(payload);
  const found = findSoundFile(kind);
  if (!found) return { kind, name: '', mime: '', data: '' };
  let buffer: Buffer;
  try {
    buffer = fs.readFileSync(found.file);
  } catch {
    return { kind, name: '', mime: '', data: '' };
  }
  const state = readState();
  const stored = state.settings.notifications.sounds[kind];
  return {
    kind,
    name: stored && stored.name ? stored.name : path.basename(found.file),
    mime: SOUND_MIME[found.ext] || 'audio/mpeg',
    data: buffer.toString('base64'),
  };
}

/** 清空自定义提示音：删掉该类型所有后缀的文件，把设置里的文件名置空（回到内置音）。 */
export function clearNotificationSound(payload: unknown): SoundSaveResult {
  const kind = soundKindOf(payload);
  for (const ext of Object.keys(SOUND_MIME) as SoundExt[]) {
    try {
      fs.rmSync(path.join(soundsDir(), `${kind}.${ext}`), { force: true });
    } catch {
      /* ignore cleanup failures */
    }
  }
  const state = readState();
  const sounds = { ...state.settings.notifications.sounds, [kind]: { name: '' } };
  state.settings.notifications = normalizeNotificationSettings({ ...state.settings.notifications, sounds });
  const saved = writeState(state);
  return { kind, name: '', state: saved };
}
