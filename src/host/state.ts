/**
 * 宿主侧状态：JSON 读写、插件状态、注册表状态与输入校验。
 */
import fs from 'node:fs';
import path from 'node:path';
import { stateFile, workspaceFile } from './paths.js';
import { normalizeAutoCleanSettings, normalizeExportFormat, normalizeNotificationSettings, normalizeRowPreview } from '../shared/defaults.js';

/* ------------------------------------------------------------------- json */

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}
/** 抛出带 code 的错误：宿主 API 靠这个 code 让客户端分辨失败原因。 */
export function fail(code, message) {
  const error = new Error(message) as Error & { code?: string };
  error.code = code;
  return error;
}
/* ------------------------------------------------------------------ state */

export function readState() {
  const raw = readJson(stateFile(), null);
  const state = raw && typeof raw === 'object' ? raw : {};
  const settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  const hidden = Array.isArray(state.hiddenPanels)
    ? state.hiddenPanels.filter((id) => typeof id === 'string' && id.length > 0 && id.length < 200)
    : [];
  return {
    version: 1,
    hiddenPanels: [...new Set(hidden)],
    settings: {
      deleteMode: settings.deleteMode === 'delete' ? 'delete' : 'trash',
      confirmPurge: settings.confirmPurge !== false,
      defaultExportFormat: normalizeExportFormat(settings.defaultExportFormat),
      rowPreview: normalizeRowPreview(settings.rowPreview),
      notifications: normalizeNotificationSettings(settings.notifications),
      autoClean: normalizeAutoCleanSettings(settings.autoClean),
    },
    updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : 0,
  };
}
export function writeState(state) {
  const next = {
    version: 1,
    hiddenPanels: [...new Set(state.hiddenPanels ?? [])],
    settings: {
      deleteMode: state.settings?.deleteMode === 'delete' ? 'delete' : 'trash',
      confirmPurge: state.settings?.confirmPurge !== false,
      defaultExportFormat: normalizeExportFormat(state.settings?.defaultExportFormat),
      rowPreview: normalizeRowPreview(state.settings?.rowPreview),
      notifications: normalizeNotificationSettings(state.settings?.notifications),
      autoClean: normalizeAutoCleanSettings(state.settings?.autoClean),
    },
    updatedAt: Date.now(),
  };
  writeJson(stateFile(), next);
  return next;
}
export function readRegistryState() {
  const raw = readJson(workspaceFile(), null);
  const global = raw && raw.global && typeof raw.global === 'object' ? raw.global : {};
  const toSet = (value) =>
    new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);
  return {
    archived: toSet(global.archivedSessionIds),
    pinned: toSet(global.pinnedSessionIds),
  };
}
/* --------------------------------------------------------------- sessions */

export function assertSessionId(id) {
  if (typeof id !== 'string' || !/^session-[A-Za-z0-9_-]{1,120}$/.test(id)) {
    throw fail('BAD_SESSION_ID', `Invalid session id: ${String(id)}`);
  }
  return id;
}
