/**
 * DSH Keeper 宿主入口：导出插件元信息与 apply，其余逻辑按模块拆在 src/host 下。
 */
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApi, readBody, writeError, writeOk, type KeeperApi } from './api.js';
import { pendingUpdateProgress } from './plugins-update.js';
import { installNotificationWatchers } from './notify-watchers.js';
import { migrateLegacyData, trashRoot } from './paths.js';
import { sessionDetails, sessionInfo } from './sessions-read.js';
import { asRecord, errorCode, errorMessage } from './state.js';
import { API_PATH, NS, PANEL_ID, PLUGIN_VERSION } from '../shared/constants.js';

/** 插件名：宿主的注册标识，改名会让已有配置与自更新判定一起失效。 */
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
export function apply(ctx: DshHostCtx): void {
  // 分发层按方法名从 `api` 上取函数，索引签名由 `KeeperApi` 补上。
  const api: KeeperApi = createApi(ctx);

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: API_PATH,
        handler: async (req: IncomingMessage, res: ServerResponse) => {
          // DSH 0.3 removed the old connection service. Its routes already
          // require an authenticated peer, so skip the legacy fence there.
          let requestRejection: unknown;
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
            writeError(res, errorCode(error, 'INTERNAL'), errorMessage(error, String(error)));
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
    let root: DshRootEvents | null = null;
    try {
      root = ctx.root ?? null;
    } catch {
      root = null;
    }
    const dispose = root && typeof root.on === 'function'
      ? root.on('plugin-manager/update-state', (payload: unknown) => {
          const message = asRecord(payload);
          const requestId = message.requestId;
          const step = message.step;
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
