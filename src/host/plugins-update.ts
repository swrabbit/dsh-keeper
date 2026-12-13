/**
 * 宿主侧插件更新：查 npm 最新版、算更新计划、执行更新与进度。
 */
import https from 'node:https';
import { inventoryCache, readPluginInventory, scopeCache } from './plugins-inventory.js';
import { debugLine } from './notify-queue.js';
import { PLUGIN_VERSION } from '../shared/constants.js';

/**
 * Compare two semver strings without pulling a dependency. Prerelease versions
 * sort before their release and are compared segment by segment.
 */
export function compareVersionStrings(a, b) {
  const parsed = (value) => {
    const clean = String(value || '').trim().replace(/^v/i, '').split('+')[0];
    const dash = clean.indexOf('-');
    const core = (dash === -1 ? clean : clean.slice(0, dash)).split('.');
    const pre = dash === -1 ? [] : clean.slice(dash + 1).split('.');
    return { core: core.map((part) => Number.parseInt(part, 10) || 0), pre };
  };
  const left = parsed(a);
  const right = parsed(b);
  const count = Math.max(left.core.length, right.core.length);
  for (let i = 0; i < count; i += 1) {
    const x = left.core[i] || 0;
    const y = right.core[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0;
  if (left.pre.length === 0) return 1;
  if (right.pre.length === 0) return -1;
  const preCount = Math.max(left.pre.length, right.pre.length);
  for (let i = 0; i < preCount; i += 1) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      const dx = Number.parseInt(x, 10);
      const dy = Number.parseInt(y, 10);
      if (dx !== dy) return dx > dy ? 1 : -1;
    } else if (nx !== ny) {
      return nx ? -1 : 1;
    } else if (x !== y) {
      return x > y ? 1 : -1;
    }
  }
  return 0;
}
/** Fetch one package's latest dist-tag from the npm registry. */
export function fetchLatestPackageVersion(name, timeoutMs) {
  return new Promise((resolve, reject) => {
    const encoded = encodeURIComponent(name).replace(/^%40/i, '@');
    const url = `https://registry.npmjs.org/${encoded}/latest`;
    const request = https.get(url, { headers: { accept: 'application/json', 'user-agent': `dsh-keeper/${PLUGIN_VERSION}` } }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 200_000) request.destroy(new Error('registry response too large'));
      });
      response.on('end', () => {
        if (response.statusCode !== 200) {
          reject(new Error(`registry HTTP ${response.statusCode}`));
          return;
        }
        try {
          const parsed = JSON.parse(body);
          resolve(typeof parsed?.version === 'string' ? parsed.version : null);
        } catch {
          reject(new Error('invalid registry response'));
        }
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('registry timeout')));
    request.on('error', reject);
  });
}
export const updateCheckCache = { at: 0, value: null };
export const UPDATE_CHECK_TTL = 10 * 60 * 1000;
/**
 * Ask npm for the latest published version of every npm-managed third-party
 * plugin in the profile. Read-only and manual: nothing installs or updates.
 */
export async function checkPluginUpdates(ctx) {
  const now = Date.now();
  if (updateCheckCache.value && now - updateCheckCache.at < UPDATE_CHECK_TTL) return updateCheckCache.value;
  const inventory = await readPluginInventory(ctx);
  const candidates = (inventory.items || []).filter((item) => {
    if (!item || typeof item.moduleName !== 'string' || !item.moduleName) return false;
    if (typeof item.version !== 'string' || !item.version) return false;
    if (item.official === true) return false;
    if (/^@deepseek-ai\//i.test(item.moduleName)) return false;
    if (item.readOnlyReason === 'management-required' || item.readOnlyReason === 'preset-managed') return false;
    if (typeof item.source === 'string' && /^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(item.source)) return false;
    return true;
  });
  const results = new Array(candidates.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < candidates.length) {
      const index = cursor;
      cursor += 1;
      const item = candidates[index];
      try {
        const latest = await fetchLatestPackageVersion(item.moduleName, 7000);
        results[index] = {
          entryId: item.entryId,
          moduleName: item.moduleName,
          current: item.version,
          latest,
          updateAvailable: Boolean(latest) && compareVersionStrings(latest, item.version) > 0,
        };
      } catch (error) {
        results[index] = {
          entryId: item.entryId,
          moduleName: item.moduleName,
          current: item.version,
          latest: null,
          updateAvailable: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker));
  const value = {
    supported: inventory.supported !== false,
    checkedAt: Date.now(),
    items: results.filter(Boolean),
  };
  updateCheckCache.at = value.checkedAt;
  updateCheckCache.value = value;
  return value;
}
/** Highest semver among versions the host can install; listVersions may include incompatible prereleases. */
export function latestCompatibleVersion(versions) {
  if (!Array.isArray(versions)) return '';
  const list = versions
    .filter((entry) => entry && typeof entry.version === 'string' && entry.version && entry.incompatible !== true)
    .map((entry) => entry.version);
  list.sort((a, b) => compareVersionStrings(b, a));
  return list[0] || '';
}
export function newestIncompatibleVersion(versions, currentVersion) {
  if (!Array.isArray(versions)) return null;
  const blocked = versions
    .filter((entry) => entry && entry.incompatible === true && typeof entry.version === 'string')
    .filter((entry) => compareVersionStrings(entry.version, currentVersion) > 0)
    .sort((a, b) => compareVersionStrings(b.version, a.version))[0];
  if (!blocked) return null;
  return {
    version: blocked.version,
    reason: [blocked.reason, blocked.problem, blocked.message].find(
      (value) => typeof value === 'string' && value.trim(),
    )?.trim() || '',
  };
}
export function pluginManagerService(ctx) {
  const pm = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!pm || typeof pm.listBundles !== 'function' || typeof pm.listVersions !== 'function' || typeof pm.updateBundle !== 'function') {
    throw new Error('当前 DSH 未提供插件管理服务');
  }
  return pm;
}
export async function planPluginUpdate(ctx, payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  if (!name) throw new Error('缺少插件包名');
  const pm = pluginManagerService(ctx);
  const bundles = await pm.listBundles();
  const target = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle && bundle.name === name);
  if (!target) throw new Error('未找到该插件');
  if (target.official === true) throw new Error('官方插件不能在这里更新');
  if (target.update !== 'registry') throw new Error('该插件不是从 npm 安装，无法在这里更新');
  const list = await pm.listVersions(name);
  if (!list || list.status !== 'listed') {
    throw new Error(list?.problem || list?.reason || '无法获取可用版本');
  }
  const to = latestCompatibleVersion(list.versions);
  if (!to) {
    const blocked = newestIncompatibleVersion(list.versions, target.version);
    throw new Error(
      blocked
        ? `最新版本 v${blocked.version} 与当前 DSH 不兼容${blocked.reason ? `：${blocked.reason}` : ''}`
        : '没有兼容的更新版本',
    );
  }
  if (compareVersionStrings(to, target.version) <= 0) {
    const blocked = newestIncompatibleVersion(list.versions, target.version);
    if (blocked) {
      throw new Error(`最新版本 v${blocked.version} 与当前 DSH 不兼容${blocked.reason ? `：${blocked.reason}` : ''}`);
    }
    throw new Error(`当前已是最新的兼容版本 v${target.version}`);
  }
  return {
    name,
    from: typeof target.version === 'string' ? target.version : '',
    to,
    hmr: Boolean(ctx.get('hmr')),
    versions: (list.versions || [])
      .filter((entry) => entry && typeof entry.version === 'string' && entry.version && entry.incompatible !== true)
      .map((entry) => entry.version)
      .slice(0, 8),
  };
}
export const pendingUpdateProgress = new Map();
export function updateProgressOf(requestId) {
  if (typeof requestId !== 'string' || requestId.length === 0 || requestId.length > 80) return null;
  const entry = pendingUpdateProgress.get(requestId);
  if (!entry) return null;
  return { requestId, step: entry.step, startedAt: entry.startedAt, updatedAt: entry.updatedAt };
}
export async function updatePlugin(ctx, payload) {
  const plan = await planPluginUpdate(ctx, payload);
  const pm = pluginManagerService(ctx);
  const requestId =
    typeof payload?.requestId === 'string' && payload.requestId.length > 0 && payload.requestId.length <= 80
      ? payload.requestId
      : '';
  if (requestId) {
    pendingUpdateProgress.set(requestId, { step: 'checking', startedAt: Date.now(), updatedAt: Date.now() });
  }
  let result = null;
  try {
    result = await pm.updateBundle(plan.name, plan.to, requestId ? { requestId } : undefined);
  } catch (error) {
    return {
      ok: false,
      ...plan,
      error: { message: error instanceof Error ? error.message : String(error), code: error?.code ?? null },
    };
  } finally {
    if (requestId) {
      const timer = setTimeout(() => pendingUpdateProgress.delete(requestId), 5000);
      if (typeof timer.unref === 'function') timer.unref();
    }
  }
  let installed = '';
  try {
    const bundles = await pm.listBundles();
    installed = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle && bundle.name === plan.name)?.version || '';
  } catch {
    /* best effort */
  }
  inventoryCache.at = 0;
  scopeCache.at = 0;
  updateCheckCache.at = 0;
  if (installed !== plan.to) {
    debugLine(ctx, 'plugin-update-failed', {
      name: plan.name,
      from: plan.from,
      to: plan.to,
      installed,
      result,
    });
    return {
      ok: false,
      ...plan,
      installed: installed || null,
      result,
      error: {
        message: updateFailureMessage(plan, installed, result),
        code: (result && typeof result === 'object' && result.code) || null,
      },
    };
  }
  return {
    ok: true,
    ...plan,
    installed: installed || null,
    result,
  };
}
export function updateFailureMessage(plan, installed, result) {
  const parts = [];
  const seen = new Set();
  const add = (value) => {
    if (typeof value === 'string') {
      const text = value.trim();
      if (text && !seen.has(text) && parts.join('；').length < 240) {
        seen.add(text);
        parts.push(text);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.slice(0, 5).forEach(add);
      return;
    }
    if (value && typeof value === 'object') {
      if (Array.isArray(value.incompatible)) {
        const rows = value.incompatible
          .slice(0, 4)
          .map((entry) => {
            if (!entry || typeof entry !== 'object') return typeof entry === 'string' ? entry : '';
            const bits = [entry.name, entry.version ? `v${entry.version}` : '', entry.reason || entry.requires || entry.range || entry.current, entry.problem]
              .filter((part) => typeof part === 'string' && part.trim());
            return bits.length ? bits.join(' ') : JSON.stringify(entry).slice(0, 120);
          })
          .filter(Boolean);
        const text = rows.length ? `与当前 DSH 不兼容：${rows.join('；')}` : '';
        if (text && !seen.has(text)) {
          seen.add(text);
          parts.push(text);
        }
      }
      for (const key of ['reason', 'problem', 'message', 'detail', 'details', 'errors', 'reasons', 'error', 'check', 'engines', 'diagnostics', 'issues', 'cause', 'refusal', 'warnings', 'result']) {
        if (Object.prototype.hasOwnProperty.call(value, key)) add(value[key]);
      }
    }
  };
  add(result);
  if (parts.length === 0 && result && typeof result === 'object') {
    try {
      const raw = JSON.stringify(result);
      if (raw && raw !== '{}') parts.push(`服务返回 ${raw.slice(0, 240)}`);
    } catch {
      /* ignore */
    }
  }
  const current = installed ? `当前 v${installed}` : '未检测到新版本';
  const detail = parts.length ? '：' + parts.join('；') : '';
  return `未能安装到 v${plan.to}（${current}）${detail}`;
}
