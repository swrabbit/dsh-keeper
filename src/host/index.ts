/**
 * DSH Keeper 宿主入口：导出插件元信息与 apply，其余逻辑按模块拆在 src/host 下。
 */
import fs from 'node:fs';
import { createApi, readBody, writeError, writeOk } from './api.js';
import { pendingUpdateProgress } from './plugins-update.js';
import { installNotificationWatchers } from './notify-watchers.js';
import { migrateLegacyData, trashRoot } from './paths.js';
import { sessionDetails, sessionInfo } from './sessions-read.js';
import { API_PATH, NS, PANEL_ID, PLUGIN_VERSION } from '../shared/constants.js';

export const name = 'dsh-keeper';
/** Host services this plugin composes. */
export const inject = [
  'webServer',
  'connection',
  'sessionPersistence',
  'workspaceRegistry',
  'sessionController',
];
/* ------------------------------------------------------------------- apply */

/**
 * Mount the plugin against the host context.
 * @param ctx - Host context carrying the web server, connection fence and the
 *   session persistence/workspace services.
 */
export function apply(ctx) {
  const api = createApi(ctx);

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: API_PATH,
        handler: async (req, res) => {
          // DSH 0.3 removed the old connection service. Its routes already
          // require an authenticated peer, so skip the legacy fence there.
          let requestRejection;
          try {
            requestRejection =
              typeof ctx.connection?.requestRejection === 'function'
                ? ctx.connection.requestRejection(req)
                : undefined;
          } catch {
            requestRejection = undefined;
          }
          if (requestRejection !== undefined) {
            res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('forbidden');
            return;
          }
          if (req.method !== 'POST') {
            res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'POST' });
            res.end('method not allowed');
            return;
          }
          const method = new URL(req.url ?? '/', 'http://dsh.internal').pathname
            .slice(API_PATH.length)
            .replace(/^\/+/, '');
          const fn = Object.hasOwn(api, method) ? api[method] : undefined;
          if (method.length === 0 || method.includes('/') || typeof fn !== 'function') {
            writeError(res, 'NOT_FOUND', `Unknown method: ${method}`);
            return;
          }
          try {
            const payload = await readBody(req);
            const value = await fn(payload);
            writeOk(res, value);
          } catch (error) {
            writeError(res, error?.code ?? 'INTERNAL', error?.message ?? String(error));
          }
        },
      }),
    'dsh-keeper: data API',
  );

  ctx.effect(() => {
    migrateLegacyData();
    fs.mkdirSync(trashRoot(), { recursive: true });
    return () => {};
  }, 'dsh-keeper: storage directories');

  ctx.effect(() => installNotificationWatchers(ctx), 'dsh-keeper: notification watchers');

  ctx.effect(() => {
    // DSH 0.3+ enforces `inject` on the root context; treat the progress
    // subscription as best-effort so the plugin still loads without it.
    let root = null;
    try {
      root = ctx.root;
    } catch {
      root = null;
    }
    const dispose = root && typeof root.on === 'function'
      ? root.on('plugin-manager/update-state', (payload) => {
          const requestId = payload && payload.requestId;
          const step = payload && payload.step;
          if (typeof requestId !== 'string' || typeof step !== 'string') return;
          const entry = pendingUpdateProgress.get(requestId);
          if (!entry) return;
          entry.step = step;
          entry.updatedAt = Date.now();
        })
      : undefined;
    return () => {
      if (typeof dispose === 'function') dispose();
    };
  }, 'dsh-keeper: plugin update progress');
}
/** Exported for tests and for the host package metadata. */
export const plugin = { name, NS, PANEL_ID, version: PLUGIN_VERSION };
export { sessionInfo as _sessionInfo, sessionDetails as _sessionDetails };
