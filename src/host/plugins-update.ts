/**
 * 宿主侧插件更新：查 npm 最新版、算更新计划、执行更新与进度。
 */
import { inventoryCache, readPluginInventory, scopeCache } from './plugins-inventory.js';
import {
  UPDATE_CHECK_BUDGET_MS,
  UPDATE_CHECK_CONCURRENCY,
  UPDATE_CHECK_RETRY_DELAY_MS,
  UPDATE_CHECK_TIMEOUT_MS,
} from './constants.js';
import { fetchLatestVersion, isRetriableFailure, registrySources } from './registry.js';
import { debugLine } from './notify-queue.js';
import { asRecord } from './state.js';
import type { PluginInventory } from '../types/plugin.js';

/**
 * 单个包的终态：可更新、已最新、未查到。
 *
 * `updateAvailable` 只能表达前两者，查询失败时会退化成 `false`——正是这个退化让界面
 * 把「没查到」说成「已是最新」。所以另给一个显式状态，界面按它分别处理。
 */
export type UpdateCheckState = 'outdated' | 'current' | 'unavailable';

/** 单个包的更新检查结果：当前版本、最新版本与是否可更新。 */
export interface UpdateCheckItem {
  entryId: string | null;
  moduleName: string;
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  state: UpdateCheckState;
  error?: string;
}

/** 一次「检查更新」的聚合结果。 */
export interface UpdateCheckResult {
  supported: boolean;
  checkedAt: number;
  items: UpdateCheckItem[];
}

/** 检查结果的内存缓存（10 分钟）。 */
export interface UpdateCheckCache {
  at: number;
  value: UpdateCheckResult | null;
}

/** 宿主 `listVersions` 给的一条版本记录。 */
export interface VersionEntry {
  version: string;
  incompatible?: boolean;
  reason?: string;
  problem?: string;
  message?: string;
}

/** `listVersions` 的返回。`status` 不是 `listed` 时用 `problem` / `reason` 说明原因。 */
export interface PluginManagerVersions {
  status?: string;
  problem?: string;
  reason?: string;
  versions?: VersionEntry[];
}

/** 因不兼容而被挡下的最新版本。 */
export interface IncompatibleVersion {
  version: string;
  reason: string;
}

/** 宿主插件管理服务的最小读面。 */
export interface PluginManagerService {
  listBundles(): Promise<unknown>;
  listVersions(name: string): Promise<PluginManagerVersions | null | undefined>;
  updateBundle(name: string, version: string, options?: { requestId: string }): Promise<unknown>;
}

/** 一次可执行的更新计划。 */
export interface UpdatePlan {
  name: string;
  from: string;
  to: string;
  hmr: boolean;
  versions: string[];
}

/** 进度表里的一行。 */
export interface UpdateProgressEntry {
  step: string;
  startedAt: number;
  updatedAt: number;
}

/** 给客户端轮询的进度。 */
export interface UpdateProgress extends UpdateProgressEntry {
  requestId: string;
}

/** 更新失败的报错体。 */
export interface UpdateError {
  message: string;
  code: unknown;
}

/** 更新成功。 */
export interface UpdateResultOk extends UpdatePlan {
  ok: true;
  installed: string | null;
  result: unknown;
}

/** 更新失败（含计划本身失败）。 */
export interface UpdateResultFail extends UpdatePlan {
  ok: false;
  installed?: string | null;
  result?: unknown;
  error: UpdateError;
}

/**
 * Compare two semver strings without pulling a dependency. Prerelease versions
 * sort before their release and are compared segment by segment.
 */
export function compareVersionStrings(a: unknown, b: unknown): number {
  const parsed = (value: unknown): { core: number[]; pre: string[] } => {
    const clean = String(value || '').trim().replace(/^v/i, '').split('+')[0] ?? '';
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

/** 查一个包的最新版本；源选择、连接复用与降级都交给 registry 层。 */
export async function fetchLatestPackageVersion(name: string, timeoutMs: number): Promise<string | null> {
  const lookup = await fetchLatestVersion(name, timeoutMs);
  return lookup.version;
}

/** 更新检查结果缓存，有效期内复用；安装或更新成功后由调用方把 `at` 置 0 失效。 */
export const updateCheckCache: UpdateCheckCache = { at: 0, value: null };

/** 更新检查缓存 10 分钟：查 npm registry 是网络请求，不能每次开面板都打一轮。 */
export const UPDATE_CHECK_TTL = 10 * 60 * 1000;

/** 非 npm 来源：这些 `source` 去 registry 查注定失败，直接不列入候选。 */
const NON_REGISTRY_SOURCE = /^(link:|file:|workspace:|portal:|patch:|git\+|github:|https?:|\.\.?[\\/]|[a-z]:[\\/])/i;

/** 正在进行的一轮全量检查：静默检查与手动检查共用，避免同时打两遍 registry。 */
let inFlightCheck: Promise<UpdateCheckResult> | null = null;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer.unref === 'function') timer.unref();
  });

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 一个包的一次查询结果。 */
interface PackageLookup {
  latest: string | null;
  error?: string;
}

/**
 * 一个条目名对应的 registry 包名。
 * bundle 内部导出的子模块（如 `billion-context/dsh-compaction-gate`）在 registry 上没有
 * 独立包，查它只会拿到 405/404，所以统一归到顶层包。
 */
export function registryPackageName(moduleName: string): string {
  const parts = moduleName.split('/');
  if (moduleName.startsWith('@')) return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : moduleName;
  return parts[0] ?? moduleName;
}

/** 按包名聚合候选：同一个包暴露多个入口时只查一次。 */
function collectCandidates(inventory: PluginInventory, only: string[]): Map<string, string> {
  const wanted = only.length > 0 ? new Set(only) : null;
  const candidates = new Map<string, string>();
  for (const item of inventory.items) {
    if (!item) continue;
    const moduleName = typeof item.moduleName === 'string' ? item.moduleName : '';
    const version = typeof item.version === 'string' ? item.version : '';
    if (!moduleName || !version) continue;
    const pkg = registryPackageName(moduleName);
    if (wanted && !wanted.has(moduleName) && !wanted.has(pkg)) continue;
    if (candidates.has(pkg)) continue;
    if (item.official === true) continue;
    if (/^@deepseek-ai\//i.test(moduleName)) continue;
    if (item.readOnlyReason === 'management-required' || item.readOnlyReason === 'preset-managed') continue;
    const source = typeof item.source === 'string' ? item.source : '';
    if (NON_REGISTRY_SOURCE.test(source)) continue;
    candidates.set(pkg, version);
  }
  return candidates;
}

/**
 * 查一批包：并发 6、单包 3 秒、整批 8 秒预算，网络类失败重试一次。
 * 超预算的包直接记「未查到」，不让一个慢包拖住整张表。
 */
async function lookupPackages(names: string[]): Promise<Map<string, PackageLookup>> {
  const lookups = new Map<string, PackageLookup>();
  const deadline = Date.now() + UPDATE_CHECK_BUDGET_MS;
  const budgetOf = (): number => Math.max(400, Math.min(UPDATE_CHECK_TIMEOUT_MS, deadline - Date.now()));
  const usable = (): boolean => deadline - Date.now() > UPDATE_CHECK_RETRY_DELAY_MS + 400;
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < names.length) {
      const index = cursor;
      cursor += 1;
      const name = names[index];
      if (!name) continue;
      if (Date.now() >= deadline) {
        lookups.set(name, { latest: null, error: '检查超时' });
        continue;
      }
      try {
        const found = await fetchLatestVersion(name, budgetOf());
        lookups.set(name, { latest: found.version });
        continue;
      } catch (error) {
        if (!isRetriableFailure(error) || !usable()) {
          lookups.set(name, { latest: null, error: messageOf(error) });
          continue;
        }
        await sleep(UPDATE_CHECK_RETRY_DELAY_MS);
        try {
          const retried = await fetchLatestVersion(name, budgetOf());
          lookups.set(name, { latest: retried.version });
        } catch (retryError) {
          lookups.set(name, { latest: null, error: messageOf(retryError) });
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(UPDATE_CHECK_CONCURRENCY, names.length) }, worker));
  return lookups;
}

/** 真正干活的一轮检查：读清单、查版本、组装三态结果并打点。 */
async function runUpdateCheck(ctx: DshHostCtx, only: string[]): Promise<UpdateCheckResult> {
  const startedAt = Date.now();
  const inventory = await readPluginInventory(ctx);
  const inventoryMs = Date.now() - startedAt;
  const candidates = collectCandidates(inventory, only);
  const names = [...candidates.keys()];
  const lookups = await lookupPackages(names);

  const items: UpdateCheckItem[] = [];
  for (const item of inventory.items) {
    if (!item) continue;
    const moduleName = typeof item.moduleName === 'string' ? item.moduleName : '';
    const pkg = registryPackageName(moduleName);
    if (!candidates.has(pkg)) continue;
    const current =
      typeof item.version === 'string' && item.version ? item.version : (candidates.get(pkg) ?? '');
    if (!current) continue;
    const found = lookups.get(pkg);
    const latest = found?.latest ?? null;
    const outdated = Boolean(latest) && compareVersionStrings(latest, current) > 0;
    items.push({
      entryId: item.entryId,
      moduleName,
      current,
      latest,
      updateAvailable: outdated,
      state: found?.error ? 'unavailable' : outdated ? 'outdated' : 'current',
      ...(found?.error ? { error: found.error } : {}),
    });
  }

  const value: UpdateCheckResult = {
    supported: inventory.supported !== false,
    checkedAt: Date.now(),
    items,
  };
  const failedEntries = items.filter((entry) => entry.state === 'unavailable');
  const failed = failedEntries.length;
  debugLine(ctx, 'update-check', {
    candidates: names.length,
    rows: items.length,
    found: items.length - failed,
    failed,
    failedNames: failedEntries.map((entry) => `${entry.moduleName}: ${entry.error ?? '未知原因'}`),
    inventoryMs,
    totalMs: value.checkedAt - startedAt,
    sources: registrySources(),
  });
  if (only.length === 0) {
    updateCheckCache.at = value.checkedAt;
    updateCheckCache.value = value;
  }
  return value;
}

/**
 * Ask npm for the latest published version of every npm-managed third-party
 * plugin in the profile. Read-only and manual: nothing installs or updates.
 *
 * `only` 给单项重试用：只查指定包，且不写共享缓存。
 */
export async function checkPluginUpdates(
  ctx: DshHostCtx,
  options?: { only?: string[] },
): Promise<UpdateCheckResult> {
  const only = (options?.only ?? [])
    .filter((name): name is string => typeof name === 'string' && name.trim() !== '')
    .map((name) => name.trim());
  if (only.length > 0) return runUpdateCheck(ctx, only);
  const cached = updateCheckCache.value;
  if (cached && Date.now() - updateCheckCache.at < UPDATE_CHECK_TTL) return cached;
  if (inFlightCheck) return inFlightCheck;
  const task = runUpdateCheck(ctx, only);
  inFlightCheck = task;
  try {
    return await task;
  } finally {
    inFlightCheck = null;
  }
}

/** Highest semver among versions the host can install; listVersions may include incompatible prereleases. */
export function latestCompatibleVersion(versions: unknown): string {
  if (!Array.isArray(versions)) return '';
  const list = (versions as unknown[])
    .filter((entry): entry is VersionEntry => {
      const row = asRecord(entry);
      return typeof row.version === 'string' && Boolean(row.version) && row.incompatible !== true;
    })
    .map((entry) => entry.version);
  list.sort((a, b) => compareVersionStrings(b, a));
  return list[0] || '';
}

/** 找出版本列表里比当前更高、却被宿主判为不兼容的最新一版，用来解释「为什么升不上去」。 */
export function newestIncompatibleVersion(versions: unknown, currentVersion: string): IncompatibleVersion | null {
  if (!Array.isArray(versions)) return null;
  const blocked = (versions as unknown[])
    .filter((entry) => asRecord(entry).incompatible === true && typeof asRecord(entry).version === 'string')
    .filter((entry) => compareVersionStrings(asRecord(entry).version, currentVersion) > 0)
    .sort((a, b) => compareVersionStrings(asRecord(b).version, asRecord(a).version))[0];
  if (!blocked) return null;
  const row = asRecord(blocked);
  const version = typeof row.version === 'string' ? row.version : '';
  const reason = [row.reason, row.problem, row.message].find(
    (value) => typeof value === 'string' && value.trim(),
  );
  return {
    version,
    reason: typeof reason === 'string' ? reason.trim() : '',
  };
}

/** 取宿主的 pluginManager，并确认列包、列版本、更新三项能力齐全；缺一项直接报错。 */
export function pluginManagerService(ctx: DshHostCtx): PluginManagerService {
  const pm = asRecord(typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined);
  if (typeof pm.listBundles !== 'function' || typeof pm.listVersions !== 'function' || typeof pm.updateBundle !== 'function') {
    throw new Error('当前 DSH 未提供插件管理服务');
  }
  return pm as unknown as PluginManagerService;
}

/**
 * 预演一次更新，不写任何东西：校验包名存在、来源必须是 npm / registry、官方插件不放行，
 * 再按版本列表算出最高兼容版本，并附上最近 8 个可用版本供界面展示。
 */
export async function planPluginUpdate(ctx: DshHostCtx, payload: unknown): Promise<UpdatePlan> {
  const body = asRecord(payload);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new Error('缺少插件包名');
  const pm = pluginManagerService(ctx);
  const bundles = await pm.listBundles();
  const found = (Array.isArray(bundles) ? (bundles as unknown[]) : []).find(
    (bundle) => asRecord(bundle).name === name,
  );
  if (!found) throw new Error('未找到该插件');
  const target = asRecord(found);
  if (target.official === true) throw new Error('官方插件不能在这里更新');
  if (target.update !== 'registry') throw new Error('该插件不是从 npm 安装，无法在这里更新');
  const list = await pm.listVersions(name);
  if (!list || list.status !== 'listed') {
    const problem = typeof list?.problem === 'string' && list.problem ? list.problem : '';
    const reason = typeof list?.reason === 'string' && list.reason ? list.reason : '';
    throw new Error(problem || reason || '无法获取可用版本');
  }
  const currentVersion = typeof target.version === 'string' ? target.version : '';
  const to = latestCompatibleVersion(list.versions);
  if (!to) {
    const blocked = newestIncompatibleVersion(list.versions, currentVersion);
    throw new Error(
      blocked
        ? `最新版本 v${blocked.version} 与当前 DSH 不兼容${blocked.reason ? `：${blocked.reason}` : ''}`
        : '没有兼容的更新版本',
    );
  }
  if (compareVersionStrings(to, currentVersion) <= 0) {
    const blocked = newestIncompatibleVersion(list.versions, currentVersion);
    if (blocked) {
      throw new Error(`最新版本 v${blocked.version} 与当前 DSH 不兼容${blocked.reason ? `：${blocked.reason}` : ''}`);
    }
    throw new Error(`当前已是最新的兼容版本 v${currentVersion}`);
  }
  return {
    name,
    from: currentVersion,
    to,
    hmr: typeof ctx.get === 'function' && Boolean(ctx.get('hmr')),
    versions: (list.versions || [])
      .filter((entry) => Boolean(entry) && typeof entry.version === 'string' && Boolean(entry.version) && entry.incompatible !== true)
      .map((entry) => entry.version)
      .slice(0, 8),
  };
}

/** 更新进度表：`requestId → 当前步骤`，供前端轮询；完成后延迟 5 秒自动清理。 */
export const pendingUpdateProgress = new Map<string, UpdateProgressEntry>();

/** 查某个 requestId 的更新进度；id 非法、空串或已被清理时返回 null。 */
export function updateProgressOf(requestId: unknown): UpdateProgress | null {
  if (typeof requestId !== 'string' || requestId.length === 0 || requestId.length > 80) return null;
  const entry = pendingUpdateProgress.get(requestId);
  if (!entry) return null;
  return { requestId, step: entry.step, startedAt: entry.startedAt, updatedAt: entry.updatedAt };
}

/**
 * 执行更新：先走 `planPluginUpdate` 校验，再调 `updateBundle`，完成后回读已装版本核对。
 * 版本与预期不符即视为失败，带上已装版本与底层结果便于排查；成功时同时失效三处缓存。
 */
export async function updatePlugin(ctx: DshHostCtx, payload: unknown): Promise<UpdateResultOk | UpdateResultFail> {
  const plan = await planPluginUpdate(ctx, payload);
  const pm = pluginManagerService(ctx);
  const body = asRecord(payload);
  const requestId =
    typeof body.requestId === 'string' && body.requestId.length > 0 && body.requestId.length <= 80
      ? body.requestId
      : '';
  if (requestId) {
    pendingUpdateProgress.set(requestId, { step: 'checking', startedAt: Date.now(), updatedAt: Date.now() });
  }
  let result: unknown = null;
  try {
    result = await pm.updateBundle(plan.name, plan.to, requestId ? { requestId } : undefined);
  } catch (error) {
    return {
      ok: false,
      ...plan,
      error: {
        message: error instanceof Error ? error.message : String(error),
        code: asRecord(error).code ?? null,
      },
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
    const found = (Array.isArray(bundles) ? (bundles as unknown[]) : []).find(
      (bundle) => asRecord(bundle).name === plan.name,
    );
    const version = asRecord(found).version;
    installed = typeof version === 'string' ? version : '';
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
        code: asRecord(result).code ?? null,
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

/** 拼失败原因：把结果里各处的错误文案去重后串成一句，总长控制在 240 字内。 */
export function updateFailureMessage(plan: UpdatePlan, installed: string, result: unknown): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown): void => {
    if (typeof value === 'string') {
      const text = value.trim();
      if (text && !seen.has(text) && parts.join('；').length < 240) {
        seen.add(text);
        parts.push(text);
      }
      return;
    }
    if (Array.isArray(value)) {
      (value as unknown[]).slice(0, 5).forEach(add);
      return;
    }
    if (value && typeof value === 'object') {
      const row = asRecord(value);
      if (Array.isArray(row.incompatible)) {
        const rows = (row.incompatible as unknown[])
          .slice(0, 4)
          .map((entry) => {
            if (!entry || typeof entry !== 'object') return typeof entry === 'string' ? entry : '';
            const item = asRecord(entry);
            const bits = [item.name, item.version ? `v${String(item.version)}` : '', item.reason || item.requires || item.range || item.current, item.problem]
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
        if (Object.prototype.hasOwnProperty.call(row, key)) add(row[key]);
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
