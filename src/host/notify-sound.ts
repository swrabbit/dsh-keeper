/**
 * 宿主侧提示音：读写声音文件、识别格式。
 */
import fs from 'node:fs';
import path from 'node:path';
import { soundsDir } from './paths.js';
import { fail, readState, writeState } from './state.js';
import { SOUND_KINDS, SOUND_MAX_BYTES, SOUND_MIME, normalizeNotificationSettings } from '../shared/defaults.js';

/* ------------------------------------------------------ notification sounds */

export function soundExtFor(buffer) {
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'RIFF') return 'wav';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  return 'mp3';
}
export function findSoundFile(kind) {
  for (const ext of Object.keys(SOUND_MIME)) {
    const file = path.join(soundsDir(), `${kind}.${ext}`);
    try {
      if (fs.existsSync(file)) return { file, ext };
    } catch {
      /* keep looking */
    }
  }
  return null;
}
export function saveNotificationSound(ctx, payload) {
  const kind = payload && payload.kind;
  if (!SOUND_KINDS.includes(kind)) throw fail('BAD_REQUEST', '不支持的提示音类型。');
  const rawName = typeof payload?.name === 'string' ? path.basename(payload.name).slice(0, 120) : '';
  let base64 = typeof payload?.data === 'string' ? payload.data : '';
  if (base64.startsWith('data:')) {
    const comma = base64.indexOf(',');
    if (comma !== -1) base64 = base64.slice(comma + 1);
  }
  let buffer;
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
    for (const other of Object.keys(SOUND_MIME)) {
      if (other === ext) continue;
      fs.rmSync(path.join(dir, `${kind}.${other}`), { force: true });
    }
    fs.writeFileSync(path.join(dir, `${kind}.${ext}`), buffer);
  } catch (error) {
    throw fail('IO_ERROR', `写入提示音失败：${error && error.message ? error.message : String(error)}`);
  }
  const state = readState();
  const sounds = { ...state.settings.notifications.sounds, [kind]: { name: rawName || `${kind}.${ext}` } };
  state.settings.notifications = normalizeNotificationSettings({ ...state.settings.notifications, sounds });
  const saved = writeState(state);
  return { kind, name: state.settings.notifications.sounds[kind].name, state: saved };
}
export function readNotificationSound(payload) {
  const kind = payload && payload.kind;
  if (!SOUND_KINDS.includes(kind)) throw fail('BAD_REQUEST', '不支持的提示音类型。');
  const found = findSoundFile(kind);
  if (!found) return { kind, name: '', mime: '', data: '' };
  let buffer;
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
export function clearNotificationSound(payload) {
  const kind = payload && payload.kind;
  if (!SOUND_KINDS.includes(kind)) throw fail('BAD_REQUEST', '不支持的提示音类型。');
  for (const ext of Object.keys(SOUND_MIME)) {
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
