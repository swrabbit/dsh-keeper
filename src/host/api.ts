/**
 * 宿主侧 API 路由：请求体解析、JSON 响应，按方法名分发到各模块。
 */
import { enablePluginOverride, setPluginEnabled, uninstallPlugin } from './plugins-actions.js';
import { clearTranslationCache, translateText } from './translate.js';
import { inventoryCache, readPluginInventory, readPluginScopes, scopeCache } from './plugins-inventory.js';
import { checkPluginUpdates, planPluginUpdate, updateCheckCache, updatePlugin, updateProgressOf } from './plugins-update.js';
import { debugLine, readNotifications } from './notify-queue.js';
import { clearNotificationSound, readNotificationSound, saveNotificationSound } from './notify-sound.js';
import { backupCreate, backupDelete, backupImport, backupInspect, backupPreview, backupRestore, installPluginForRestore, listBackupFiles } from './backup.js';
import { exportSession } from './export.js';
import { readProfileOverrides } from './patch.js';
import { dshHome } from './paths.js';
import { searchSessions } from './search.js';
import { bootstrapCached, buildSettingsBootstrap, invalidateBootstrap, sessionDetails } from './sessions-read.js';
import { cleanBlankSessions, deleteSessions, deleteSessionsPermanently, purgeSessions, readTrash, restoreSessions } from './sessions-write.js';
import { assertSessionId, fail, readState, writeState } from './state.js';
import { openWorkspacePath } from './workspace.js';
import { EXPORT_FORMATS, PLUGIN_VERSION } from '../shared/constants.js';
import { DEFAULT_SETTINGS, normalizeAutoCleanSettings, normalizeNotificationSettings, normalizeRowPreview } from '../shared/defaults.js';

/* ------------------------------------------------------------------- http */

export function writeJsonResponse(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}
export function writeOk(res, value) {
  writeJsonResponse(res, 200, { ok: true, value });
}
export function writeError(res, code, message) {
  writeJsonResponse(res, 200, { ok: false, error: { code, message } });
}
export async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw fail('BODY_TOO_LARGE', '请求体过大。');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw fail('BAD_JSON', '请求体不是合法 JSON。');
  }
}
export function createApi(ctx) {
  return {
    bootstrap: () => bootstrapCached(ctx),
    settingsBootstrap: () => buildSettingsBootstrap(ctx),
    sessionDetails: (payload) => sessionDetails(ctx, payload),
    searchSessions: (payload) => searchSessions(ctx, payload),
    backupPreview: () => backupPreview(ctx),
    backupCreate: (payload) => backupCreate(ctx, payload),
    backupList: () => listBackupFiles(),
    backupDelete: (payload) => backupDelete(payload),
    backupImport: (payload) => backupImport(ctx, payload),
    backupInspect: (payload) => backupInspect(ctx, payload),
    backupRestore: (payload) => backupRestore(ctx, payload),
    installPlugin: (payload) => installPluginForRestore(ctx, payload),
    deleteSessions: (payload) => deleteSessions(ctx, payload),
    deleteSessionsPermanently: (payload) => deleteSessionsPermanently(ctx, payload),
    restoreSessions: (payload) => restoreSessions(ctx, payload),
    purgeSessions: (payload) => purgeSessions(ctx, payload),
    archiveSessions: (payload) => deleteSessions(ctx, { ...payload, mode: 'archive' }),
    unarchiveSessions: async (payload) => {
      const ids = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
      const done = [];
      const errors = [];
      for (const rawId of ids) {
        let id;
        try {
          id = assertSessionId(rawId);
        } catch (error) {
          errors.push({ sessionId: String(rawId), code: error.code, message: error.message });
          continue;
        }
        try {
          await ctx.workspaceRegistry.unarchiveSession(id);
          done.push({ sessionId: id });
        } catch (error) {
          errors.push({ sessionId: id, code: 'UNARCHIVE_FAILED', message: error?.message ?? '取消归档失败' });
        }
      }
      return { done, errors };
    },
    cleanBlankSessions: () => cleanBlankSessions(ctx),
    openWorkspacePath: (payload) => openWorkspacePath(ctx, payload),
    pluginInventory: async (payload) => {
      if (payload && payload.refresh === true) inventoryCache.at = 0;
      return readPluginInventory(ctx);
    },
    pluginScopes: async (payload) => {
      if (payload && payload.refresh === true) {
        inventoryCache.at = 0;
        scopeCache.at = 0;
      }
      return readPluginScopes(ctx);
    },
    checkPluginUpdates: (payload) => {
      if (payload && payload.refresh === true) updateCheckCache.at = 0;
      return checkPluginUpdates(ctx);
    },
    planPluginUpdate: (payload) => planPluginUpdate(ctx, payload),
    updatePlugin: (payload) => updatePlugin(ctx, payload),
    updateProgress: async (payload) => updateProgressOf(payload?.requestId),
    profileOverrides: () => ({ overrides: readProfileOverrides() }),
    notifications: async (payload) => readNotifications(ctx, payload),
    debugLog: async (payload) => {
      if (payload && typeof payload.message === 'string') {
        debugLine(ctx, `client:${payload.message}`, payload.data);
      }
      return true;
    },
    saveNotificationSound: (payload) => saveNotificationSound(ctx, payload),
    readNotificationSound: (payload) => readNotificationSound(payload),
    clearNotificationSound: (payload) => clearNotificationSound(payload),
    setPluginEnabled: (payload) => setPluginEnabled(ctx, payload),
    uninstallPlugin: (payload) => uninstallPlugin(ctx, payload),
    enablePluginOverride: (payload) => enablePluginOverride(ctx, payload),
    translateText: (payload) => translateText(ctx, payload),
    clearTranslationCache: () => clearTranslationCache(),
    exportSession: (payload) => exportSession(ctx, payload),
    setHiddenPanels: async (payload) => {
      const hiddenRaw: unknown[] = Array.isArray(payload?.hiddenPanels) ? (payload.hiddenPanels as unknown[]) : [];
      const ids: string[] = hiddenRaw.filter(
        (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length < 200,
      );
      const state = readState();
      state.hiddenPanels = [...new Set(ids)];
      const saved = writeState(state);
      return { state: saved };
    },
    saveSettings: async (payload) => {
      const patch = payload?.settings;
      if (!patch || typeof patch !== 'object') throw fail('BAD_REQUEST', '缺少设置内容。');
      const state = readState();
      if (patch.deleteMode === 'trash' || patch.deleteMode === 'delete') {
        state.settings.deleteMode = patch.deleteMode;
      }
      if (typeof patch.confirmPurge === 'boolean') state.settings.confirmPurge = patch.confirmPurge;
      if (EXPORT_FORMATS.includes(patch.defaultExportFormat)) {
        state.settings.defaultExportFormat = patch.defaultExportFormat;
      }
      if (patch.rowPreview && typeof patch.rowPreview === 'object') {
        state.settings.rowPreview = normalizeRowPreview({
          ...state.settings.rowPreview,
          ...patch.rowPreview,
        });
      }
      if (patch.notifications && typeof patch.notifications === 'object') {
        state.settings.notifications = normalizeNotificationSettings({
          ...state.settings.notifications,
          ...patch.notifications,
        });
      }
      if (patch.autoClean && typeof patch.autoClean === 'object') {
        state.settings.autoClean = normalizeAutoCleanSettings({
          ...state.settings.autoClean,
          ...patch.autoClean,
        });
      }
      const saved = writeState(state);
      invalidateBootstrap();
      return { state: saved };
    },
    resetSettings: async () => {
      const state = readState();
      state.settings = { ...DEFAULT_SETTINGS };
      const saved = writeState(state);
      return { state: saved };
    },
    resetPanels: async () => {
      const state = readState();
      state.hiddenPanels = [];
      const saved = writeState(state);
      return { state: saved };
    },
    emptyTrash: async () => {
      const entries = readTrash();
      return purgeSessions(ctx, { sessionIds: entries.map((entry) => entry.sessionId) });
    },
    ping: async () => ({ pong: true, version: PLUGIN_VERSION, root: dshHome() }),
  };
}
