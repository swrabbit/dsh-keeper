/**
 * DSH Keeper 宿主入口：注册数据 API，并实现插件、通知、备份等剩余逻辑。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import https from 'node:https';
import { bootstrapCached, buildSettingsBootstrap, decodeZstdLog, hasZstd, invalidateBootstrap, listSessionDirs, messageText, sessionDetails, sessionInfo, sessionLogFile, stripMarkdown, truncate } from './sessions-read.js';
import { cleanBlankSessions, deleteSessions, deleteSessionsPermanently, purgeSessions, readTrash, restoreSessions, sanitizeTrashId, trashDirOf } from './sessions-write.js';
import { openWorkspacePath, workspaceContaining, workspaceLabelFor } from './workspace.js';
import { exportSession } from './export.js';
import { searchSessions } from './search.js';
import { BACKUP_FORMAT, BUILTIN_TITLES_ZH, CJK_TEXT, NOTIFY_DEBUG_CAP, NOTIFY_LIMIT, TRANSLATION_MAX_ENTRIES, TRANSLATION_TTL_MS } from './constants.js';
import { enableDisabledPatch, isSelfEntryId, readDisabledPatches, readProfileOverrides } from './patch.js';
import { NOTIFY_DEBUG_PATH, backupDir, detectHostVersion, dshHome, migrateLegacyData, soundsDir, translationsFile, trashRoot } from './paths.js';
import { assertSessionId, fail, readJson, readState, writeJson, writeState } from './state.js';
import { API_PATH, EXPORT_FORMATS, NS, PANEL_ID, PLUGIN_VERSION, SELF_BUNDLES } from '../shared/constants.js';
import { DEFAULT_SETTINGS, SOUND_KINDS, SOUND_MAX_BYTES, SOUND_MIME, normalizeAutoCleanSettings, normalizeNotificationSettings, normalizeRowPreview } from '../shared/defaults.js';

export const name = 'dsh-keeper';
/** Host services this plugin composes. */
export const inject = [
  'webServer',
  'connection',
  'sessionPersistence',
  'workspaceRegistry',
  'sessionController',
];
/** Enable or disable one Loader entry through the profile plugin manager. */
async function setPluginEnabled(ctx, payload) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.setPluginEnabled !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持启用/禁用插件。');
  }
  const entryId = typeof payload?.entryId === 'string' ? payload.entryId : '';
  if (!entryId) throw fail('BAD_ENTRY_ID', '缺少插件入口 id。');
  if (isSelfEntryId(entryId)) throw fail('PROTECTED', 'DSH 管家自身不能被禁用。');
  const enabled = payload?.enabled === true;
  const result = await manager.setPluginEnabled(entryId, enabled);
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result?.changed === true,
    enabled,
    application: typeof result?.application === 'string' ? result.application : null,
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    error: result?.error ?? null,
  };
}
/** Uninstall one profile-owned bundle through the profile plugin manager. */
async function uninstallPlugin(ctx, payload) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.removeBundle !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持卸载插件。');
  }
  const name = typeof payload?.bundle === 'string' ? payload.bundle.trim() : '';
  if (!name) throw fail('BAD_BUNDLE', '缺少插件包名。');
  if (payload?.confirm !== true) throw fail('CONFIRM_REQUIRED', '卸载操作需要二次确认。');
  if (SELF_BUNDLES.has(name)) throw fail('PROTECTED', '不能卸载 DSH 管家自身。');
  let bundle = null;
  try {
    const bundles = await manager.listBundles();
    bundle = (Array.isArray(bundles) ? bundles : []).find((entry) => entry && entry.name === name) ?? null;
  } catch {
    bundle = null;
  }
  if (!bundle) throw fail('NOT_FOUND', '找不到该插件包。');
  if (bundle.removable !== true) throw fail('NOT_REMOVABLE', '该插件不能被卸载。');
  const result = await manager.removeBundle(name);
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return {
    changed: result?.changed === true,
    application: typeof result?.application === 'string' ? result.application : null,
    bundle: name,
    version: typeof bundle.version === 'string' ? bundle.version : null,
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    error: result?.error ?? null,
  };
}
/**
 * Re-enable a row this profile disabled through a pure patch override. The
 * Loader drops disabled rows from listPlugins(), so pluginManager has no row to
 * address any more; removing our own `disabled: true` override is the only
 * recovery path, and the Loader only reads the patch at startup.
 */
async function enablePluginOverride(ctx, payload) {
  const patchId = typeof payload?.patchId === 'string' ? payload.patchId.trim() : '';
  if (!patchId) throw fail('BAD_PATCH_ID', '缺少需要恢复的插件行 id。');
  if (isSelfEntryId(patchId)) throw fail('PROTECTED', 'DSH 管家自身不能被修改。');
  const known = readDisabledPatches().some((row) => row.id === patchId);
  if (!known) throw fail('NOT_FOUND', '找不到该插件的禁用记录，请在「设置 → 插件」中手动启用。');
  if (!enableDisabledPatch(patchId)) throw fail('WRITE_FAILED', '无法更新 profile 补丁文件，请手动启用该插件。');
  inventoryCache.at = 0;
  scopeCache.at = 0;
  return { changed: true, patchId, application: 'restart-required' };
}
let translationCache = null;
function readTranslations() {
  if (translationCache) return translationCache;
  const raw = readJson(translationsFile(), null);
  const entries = raw && typeof raw === 'object' && raw.entries && typeof raw.entries === 'object' ? raw.entries : {};
  translationCache = entries;
  return translationCache;
}
function writeTranslations(map) {
  try {
    const keys = Object.keys(map);
    let next = map;
    if (keys.length > TRANSLATION_MAX_ENTRIES) {
      keys.sort((a, b) => (map[b]?.at ?? 0) - (map[a]?.at ?? 0));
      next = {};
      for (const key of keys.slice(0, TRANSLATION_MAX_ENTRIES)) next[key] = map[key];
    }
    translationCache = next;
    writeJson(translationsFile(), { version: 1, entries: next });
  } catch {
    /* the translation cache is best effort */
  }
}
/** Translate one short English text into Simplified Chinese with the Host model. */
async function translateWithLlm(llm, text) {
  const providers = typeof llm.listProviders === 'function' ? llm.listProviders() : [];
  const order = [];
  for (const provider of Array.isArray(providers) ? providers : []) {
    const id = typeof provider === 'string' ? provider : provider && provider.id;
    if (typeof id === 'string' && id && !order.includes(id)) order.push(id);
  }
  order.sort((a, b) => Number(b.includes('deepseek')) - Number(a.includes('deepseek')));
  for (const providerId of order) {
    let model = null;
    try {
      const models = await llm.listModels(providerId);
      const list = (Array.isArray(models) ? models : []).filter((entry) => entry && typeof entry.id === 'string' && entry.id);
      model = list.find((entry) => /chat|flash|pro|v\d/i.test(entry.id)) || list[0] || null;
    } catch {
      model = null;
    }
    if (!model) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let out = '';
    try {
      const stream = llm.stream({
        provider: providerId,
        model: model.id,
        system:
          '你是一名专业的技术翻译。把用户给出的英文软件或插件描述翻译成简体中文，只输出译文本身，保留产品名与专有名词，不添加解释。',
        messages: [{ role: 'user', content: [{ type: 'text', text }] }],
        temperature: 0.2,
        maxTokens: 600,
        signal: controller.signal,
      });
      for await (const chunk of stream) {
        if (!chunk || typeof chunk !== 'object') continue;
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
          out += chunk.text;
          if (out.length > 4000) break;
        }
        if (chunk.type === 'finish' && chunk.reason && (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')) break;
      }
    } catch {
      /* try the next provider route */
    } finally {
      clearTimeout(timer);
    }
    const trimmed = out.trim().replace(/\s+/g, ' ');
    if (trimmed) return trimmed;
  }
  throw fail('TRANSLATE_FAILED', '翻译失败，请稍后重试。');
}
/** Translate plugin description text to Simplified Chinese, with a local cache. */
async function translateText(ctx, payload) {
  const raw = typeof payload?.text === 'string' ? payload.text.trim() : '';
  if (!raw) throw fail('BAD_TEXT', '缺少需要翻译的文本。');
  const text = raw.slice(0, 2000);
  const key = crypto.createHash('sha1').update(text).digest('hex');
  const cache = readTranslations();
  const cached = cache[key];
  if (cached && typeof cached.text === 'string' && cached.text && Date.now() - (cached.at ?? 0) < TRANSLATION_TTL_MS) {
    return { text: cached.text, cached: true };
  }
  const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined;
  if (!llm || typeof llm.stream !== 'function' || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
    throw fail('UNSUPPORTED', '当前环境不支持模型翻译。');
  }
  const translated = await translateWithLlm(llm, text);
  cache[key] = { text: translated, at: Date.now() };
  writeTranslations(cache);
  return { text: translated, cached: false };
}
/** Drop every cached plugin-description translation. */
function clearTranslationCache() {
  translationCache = {};
  try {
    fs.rmSync(translationsFile(), { force: true });
  } catch {
    /* removing the file is best effort: the in-memory cache is already empty */
  }
  return { cleared: true };
}
/* ------------------------------------------------------------------- http */

function writeJsonResponse(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}
function writeOk(res, value) {
  writeJsonResponse(res, 200, { ok: true, value });
}
function writeError(res, code, message) {
  writeJsonResponse(res, 200, { ok: false, error: { code, message } });
}
async function readBody(req) {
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
/* --------------------------------------------------------- plugin inventory */

const inventoryCache = { at: 0, value: null };
const INVENTORY_TTL = 30_000;
function normalizeModuleName(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}
/** `@deepseek-ai/cordis-plugin-timer` → `timer`；`@deepseek-ai/dsh-llm` → `llm`。 */
function shortModuleName(value) {
  let name = String(value ?? '').trim();
  if (!name) return '';
  if (name.startsWith('@')) {
    const slash = name.indexOf('/');
    if (slash !== -1) name = name.slice(slash + 1);
  }
  return name.replace(/^cordis-plugin-/, '').replace(/^dsh-/, '');
}
/** 取本地化标题：`language` 只是调用方的偏好，缺省时按默认顺序取。 */
function pickLocalized(value, language?) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value !== 'object') return null;
  const pick = (key) =>
    key && typeof value[key] === 'string' && value[key] !== '' ? value[key] : null;
  if (language) {
    const base = String(language).split('-')[0];
    const direct = pick(language) ?? pick(base) ?? pick(base.toLowerCase());
    if (direct) return direct;
  }
  return (
    pick('en') ??
    Object.values(value).find((entry) => typeof entry === 'string' && entry !== '') ??
    null
  );
}
function pickChinese(value) {
  if (!value) return null;
  if (typeof value === 'string') return CJK_TEXT.test(value) ? value : null;
  if (typeof value !== 'object') return null;
  for (const key of ['zh', 'zh-CN', 'zh-Hans', 'zh-Hant', 'zh-TW']) {
    const text = value[key];
    if (typeof text === 'string' && text !== '') return text;
  }
  const first = Object.values(value).find(
    (entry) => typeof entry === 'string' && entry !== '' && CJK_TEXT.test(entry),
  );
  return typeof first === 'string' ? first : null;
}
function builtinTitleZh(moduleName) {
  if (typeof moduleName !== 'string' || moduleName === '') return null;
  return (
    BUILTIN_TITLES_ZH[moduleName] ??
    BUILTIN_TITLES_ZH[moduleName.toLowerCase()] ??
    (moduleName.startsWith('cordis:')
      ? BUILTIN_TITLES_ZH['cordis:' + moduleName.slice('cordis:'.length)]
      : null) ??
    null
  );
}
function uniqueSuffixTitle(index, key) {
  if (!key || key.length < 3) return null;
  const matches = new Map();
  for (const row of index) {
    if (!row.zh || row.norm === key) continue;
    if (!row.norm.endsWith(key) && !key.endsWith(row.norm)) continue;
    if (!matches.has(row.zh)) matches.set(row.zh, row.en ?? null);
  }
  if (matches.size !== 1) return null;
  const [zh, en] = [...matches.entries()][0];
  return { zh, en };
}
/**
 * Read the host plugin inventory and join it with the profile's bundle rows so
 * the panel page can show versions, origins and load state next to each entry.
 * Read-only: nothing here changes enablement.
 */
async function readPluginInventory(ctx) {
  const now = Date.now();
  if (inventoryCache.value && now - inventoryCache.at < INVENTORY_TTL) return inventoryCache.value;
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!manager || typeof manager.listPlugins !== 'function') {
    const unsupported = { supported: false, reason: 'manager-missing', items: [] };
    inventoryCache.at = now;
    inventoryCache.value = unsupported;
    return unsupported;
  }
  let plugins = [];
  let bundles = [];
  let failure = null;
  try {
    plugins = await manager.listPlugins();
  } catch (error) {
    plugins = [];
    failure = error instanceof Error ? error.message : String(error);
  }
  try {
    if (typeof manager.listBundles === 'function') bundles = await manager.listBundles();
  } catch (error) {
    bundles = [];
    if (!failure) failure = error instanceof Error ? error.message : String(error);
  }
  const byModule = new Map();
  const rowsByRowId = new Map();
  const suffixIndex = [];
  for (const bundle of Array.isArray(bundles) ? bundles : []) {
    const rows = Array.isArray(bundle?.rows) ? bundle.rows : [];
    const bundleZh = pickChinese(bundle?.meta?.title);
    const bundleNorm = normalizeModuleName(bundle?.name);
    if (bundleZh && bundleNorm) suffixIndex.push({ norm: bundleNorm, zh: bundleZh, en: pickLocalized(bundle?.meta?.title) });
    for (const row of rows) {
      const key = normalizeModuleName(row?.moduleName);
      if (!key) continue;
      const shortKey = normalizeModuleName(shortModuleName(row?.moduleName));
      const titleValue = row?.meta?.title ?? bundle?.meta?.title ?? null;
      const descriptionValue = row?.meta?.description ?? bundle?.meta?.description ?? null;
      const zhTitle = pickChinese(titleValue) ?? bundleZh;
      const info = {
        version: typeof bundle.version === 'string' ? bundle.version : null,
        official: bundle.official === true,
        availability: typeof bundle.availability === 'string' ? bundle.availability : null,
        removable: bundle.removable === true,
        source: typeof bundle.source === 'string' ? bundle.source : null,
        bundle: typeof bundle.name === 'string' ? bundle.name : null,
        title: titleValue,
        titleEn: pickLocalized(titleValue),
        titleZh: zhTitle,
        description: descriptionValue,
        icon: typeof row.meta?.icon === 'string' ? row.meta.icon : typeof bundle.meta?.icon === 'string' ? bundle.meta.icon : null,
      };
      byModule.set(key, info);
      if (shortKey && shortKey !== key && !byModule.has(shortKey)) byModule.set(shortKey, info);
      if (typeof row?.rowId === 'string' && row.rowId) rowsByRowId.set(row.rowId, { info, moduleName: row.moduleName });
      if (zhTitle) {
        suffixIndex.push({ norm: key, zh: zhTitle, en: pickLocalized(titleValue) });
        if (shortKey && shortKey !== key) {
          suffixIndex.push({ norm: shortKey, zh: zhTitle, en: pickLocalized(titleValue) });
        }
      }
    }
  }
  const items = (Array.isArray(plugins) ? plugins : []).map((entry) => {
    const key = normalizeModuleName(entry?.moduleName);
    const shortName = shortModuleName(entry?.moduleName) || String(entry?.moduleName ?? '');
    const shortKey = normalizeModuleName(shortName);
    const info = byModule.get(key) ?? (shortKey ? byModule.get(shortKey) : null) ?? null;
    const suffixTitle = uniqueSuffixTitle(suffixIndex, key) ?? uniqueSuffixTitle(suffixIndex, shortKey);
    const zhTitle =
      info?.titleZh ??
      builtinTitleZh(shortName) ??
      builtinTitleZh(entry?.moduleName) ??
      suffixTitle?.zh ??
      null;
    return {
      entryId: typeof entry?.entryId === 'string' ? entry.entryId : null,
      moduleName: typeof entry?.moduleName === 'string' ? entry.moduleName : null,
      shortName,
      key,
      enabled: entry?.enabled === true,
      fiberPhase: typeof entry?.fiberPhase === 'string' ? entry.fiberPhase : null,
      readOnlyReason: typeof entry?.readOnlyReason === 'string' ? entry.readOnlyReason : null,
      patchId: typeof entry?.patchId === 'string' ? entry.patchId : null,
      version: info?.version ?? null,
      official: info?.official ?? null,
      availability: info?.availability ?? null,
      removable: info?.removable ?? null,
      source: info?.source ?? null,
      bundle: info?.bundle ?? null,
      title: info?.title ?? suffixTitle?.en ?? zhTitle ?? null,
      titleZh: zhTitle,
      description: info?.description ?? null,
      icon: info?.icon ?? null,
    };
  });
  const presentIds = new Set(items.map((item) => normalizeModuleName(item.entryId)).filter(Boolean));
  const presentModules = new Set(items.map((item) => normalizeModuleName(item.moduleName)).filter(Boolean));
  const ghosts = [];
  for (const patch of readDisabledPatches()) {
    const idKey = normalizeModuleName(patch.id);
    if (!idKey || presentIds.has(idKey)) continue;
    const matched = rowsByRowId.get(patch.id);
    const moduleName = patch.name || matched?.moduleName || patch.id;
    const key = normalizeModuleName(moduleName);
    if (!key || presentModules.has(key)) continue;
    const shortName = shortModuleName(moduleName) || String(moduleName);
    const shortKey = normalizeModuleName(shortName);
    const info = matched?.info ?? byModule.get(key) ?? (shortKey ? byModule.get(shortKey) : null) ?? null;
    const suffixTitle = uniqueSuffixTitle(suffixIndex, key) ?? uniqueSuffixTitle(suffixIndex, shortKey);
    const zhTitle =
      info?.titleZh ??
      builtinTitleZh(shortName) ??
      builtinTitleZh(moduleName) ??
      suffixTitle?.zh ??
      null;
    ghosts.push({
      entryId: patch.id,
      moduleName,
      shortName,
      key,
      enabled: false,
      fiberPhase: null,
      readOnlyReason: null,
      patchId: patch.id,
      disabledByProfile: true,
      version: info?.version ?? null,
      official: info?.official ?? null,
      availability: info?.availability ?? null,
      removable: info?.removable ?? null,
      source: info?.source ?? null,
      bundle: info?.bundle ?? null,
      title: info?.title ?? suffixTitle?.en ?? zhTitle ?? null,
      titleZh: zhTitle,
      description: info?.description ?? null,
      icon: info?.icon ?? null,
    });
  }
  const allItems = items.concat(ghosts);
  const value = failure
    ? { supported: true, items: allItems, warning: failure }
    : { supported: true, items: allItems };
  inventoryCache.at = now;
  inventoryCache.value = value;
  return value;
}
/**
 * Compare two semver strings without pulling a dependency. Prerelease versions
 * sort before their release and are compared segment by segment.
 */
function compareVersionStrings(a, b) {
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
function fetchLatestPackageVersion(name, timeoutMs) {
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
const updateCheckCache = { at: 0, value: null };
const UPDATE_CHECK_TTL = 10 * 60 * 1000;
/**
 * Ask npm for the latest published version of every npm-managed third-party
 * plugin in the profile. Read-only and manual: nothing installs or updates.
 */
async function checkPluginUpdates(ctx) {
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
function latestCompatibleVersion(versions) {
  if (!Array.isArray(versions)) return '';
  const list = versions
    .filter((entry) => entry && typeof entry.version === 'string' && entry.version && entry.incompatible !== true)
    .map((entry) => entry.version);
  list.sort((a, b) => compareVersionStrings(b, a));
  return list[0] || '';
}
function newestIncompatibleVersion(versions, currentVersion) {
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
function pluginManagerService(ctx) {
  const pm = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  if (!pm || typeof pm.listBundles !== 'function' || typeof pm.listVersions !== 'function' || typeof pm.updateBundle !== 'function') {
    throw new Error('当前 DSH 未提供插件管理服务');
  }
  return pm;
}
async function planPluginUpdate(ctx, payload) {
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
const pendingUpdateProgress = new Map();
function updateProgressOf(requestId) {
  if (typeof requestId !== 'string' || requestId.length === 0 || requestId.length > 80) return null;
  const entry = pendingUpdateProgress.get(requestId);
  if (!entry) return null;
  return { requestId, step: entry.step, startedAt: entry.startedAt, updatedAt: entry.updatedAt };
}
async function updatePlugin(ctx, payload) {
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
function updateFailureMessage(plan, installed, result) {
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
/**
 * Split every inventory row into its composition plane(s): rows mounted by the
 * host Loader are global, rows declared by an Agent preset are session-scoped,
 * and the same module can be both (the base composition mounts many tools that
 * presets also declare). Read-only: preset rows are managed by the preset, not
 * by this plugin.
 */
const scopeCache = { at: 0, value: null };
const SCOPE_TTL = 30_000;
async function readPluginScopes(ctx) {
  const now = Date.now();
  if (scopeCache.value && now - scopeCache.at < SCOPE_TTL) return scopeCache.value;
  const inventory = await readPluginInventory(ctx);
  const items = (Array.isArray(inventory.items) ? inventory.items : []).map((item) => ({
    ...item,
    scopes: ['global'],
    presets: [],
  }));
  const presetsService = typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined;
  const supported = Boolean(
    presetsService && typeof presetsService.compositionInventory === 'function',
  );
  let warning = typeof inventory.warning === 'string' ? inventory.warning : null;
  const presets = [];
  const presetRows = [];
  if (supported) {
    let compositions = [];
    let registry = [];
    try {
      compositions = await presetsService.compositionInventory();
    } catch (error) {
      warning = warning ?? (error instanceof Error ? error.message : String(error));
      compositions = [];
    }
    try {
      if (typeof presetsService.list === 'function') registry = await presetsService.list();
    } catch {
      registry = [];
    }
    const registryNames = new Map();
    for (const row of Array.isArray(registry) ? registry : []) {
      if (!row || typeof row.id !== 'string') continue;
      registryNames.set(row.id, typeof row.name === 'string' && row.name ? row.name : row.id);
    }
    for (const composition of Array.isArray(compositions) ? compositions : []) {
      const id = typeof composition?.id === 'string' ? composition.id : null;
      if (!id) continue;
      const name =
        typeof composition?.name === 'string' && composition.name
          ? composition.name
          : (registryNames.get(id) ?? id);
      const preset = {
        id,
        name,
        default: composition?.isDefault === true,
        broken: composition?.broken === true,
      };
      presets.push(preset);
      for (const row of Array.isArray(composition?.rows) ? composition.rows : []) {
        const moduleName = typeof row?.moduleName === 'string' ? row.moduleName : '';
        if (!moduleName) continue;
        presetRows.push({
          preset,
          entryId: typeof row?.entryId === 'string' ? row.entryId : null,
          moduleName,
          enabled: row?.enabled === true ? true : row?.enabled === 'conditional' ? 'conditional' : false,
          condition: typeof row?.condition === 'string' ? row.condition : null,
          fiberState: typeof row?.fiberState === 'string' ? row.fiberState : null,
        });
      }
    }
  }
  const byKey = new Map();
  for (const item of items) {
    if (item.key) byKey.set(item.key, item);
    const shortKey = normalizeModuleName(item.shortName);
    if (shortKey && !byKey.has(shortKey)) byKey.set(shortKey, item);
  }
  const presetInfo = (row) => ({
    id: row.preset.id,
    name: row.preset.name,
    default: row.preset.default === true,
    enabled: row.enabled,
    condition: row.condition,
  });
  const seenModules = new Set();
  for (const row of presetRows) {
    const key = normalizeModuleName(row.moduleName);
    if (!key) continue;
    const target = byKey.get(key) ?? byKey.get(normalizeModuleName(shortModuleName(row.moduleName)));
    if (!target) continue;
    if (!target.presets.some((preset) => preset.id === row.preset.id)) {
      target.presets.push(presetInfo(row));
    }
    if (target.scopes.indexOf('session') === -1) target.scopes.push('session');
    seenModules.add(key);
  }
  // Preset-only rows (e.g. `persona`): synthesize inventory entries so the
  // list can label and filter them, marked read-only and unremovable.
  const synthetic = new Map();
  for (const row of presetRows) {
    const key = normalizeModuleName(row.moduleName);
    if (!key || seenModules.has(key)) continue;
    if (byKey.has(key) || byKey.has(normalizeModuleName(shortModuleName(row.moduleName)))) continue;
    let item = synthetic.get(key);
    if (!item) {
      item = {
        entryId: row.entryId,
        moduleName: row.moduleName,
        shortName: shortModuleName(row.moduleName) || row.moduleName,
        key,
        enabled: true,
        fiberPhase: row.fiberState ?? null,
        readOnlyReason: 'preset-managed',
        patchId: null,
        version: null,
        official: null,
        availability: null,
        removable: false,
        source: null,
        bundle: null,
        title: row.moduleName,
        titleZh: null,
        description: null,
        icon: null,
        scopes: ['session'],
        presets: [],
      };
      synthetic.set(key, item);
    }
    if (!item.presets.some((preset) => preset.id === row.preset.id)) {
      item.presets.push(presetInfo(row));
    }
    if (typeof row.entryId === 'string' && row.entryId && !item.entryId) item.entryId = row.entryId;
    seenModules.add(key);
  }
  const value = {
    supported,
    presets,
    items: [...items, ...synthetic.values()],
    ...(warning ? { warning } : {}),
  };
  scopeCache.at = now;
  scopeCache.value = value;
  return value;
}
const notificationQueue = [];
const recentNotificationKeys = new Map();
let notificationSeq = 0;
// Identifies this host process: the client keeps its cursor across page reloads
// but the in-memory sequence restarts with the process, so a changed epoch
// tells the client to discard a stale cursor instead of missing new items.
const notificationEpoch = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/**
 * Append one diagnostic line for the notification pipeline. The desktop app
 * hides the host console, so both host events and client-side steps are
 * written to a small capped file the user can hand back when a reminder does
 * not appear.
 */
function debugLine(ctx, tag, data) {
  try {
    const file = NOTIFY_DEBUG_PATH();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const stamp = new Date().toISOString();
    const payload = data === undefined ? '' : ` ${JSON.stringify(data)}`;
    fs.appendFileSync(file, `${stamp} [${tag}]${payload}\n`, 'utf8');
    const stat = fs.statSync(file);
    if (stat.size > NOTIFY_DEBUG_CAP) {
      fs.writeFileSync(file, `${stamp} [debug] log rotated\n`, 'utf8');
    }
  } catch (error) {
    try {
      ctx?.logger?.warn?.('[dsh-keeper] debug log failed', error);
    } catch {
      /* ignore */
    }
  }
}
const notificationMetaCache = new Map();
/** The last real user prompt, skipping the injected time-context snapshot. */
function lastUserExcerpt(events) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'user/message') continue;
    const source = event.data && event.data.source;
    if (source && source.kind === 'time-context') continue;
    const text = messageText(event.data);
    if (text) return truncate(text, 20);
  }
  return '';
}
/** The last assistant answer, used as the task summary in a notification. */
function lastAssistantExcerpt(events, max) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'assistant/message') continue;
    const text = messageText(event.data);
    if (text) return truncate(stripMarkdown(text), max);
  }
  return '';
}
function notificationMetaFromEvents(events) {
  let title = '';
  let model = '';
  let cwd = '';
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (event.type === 'session/title' && event.data && typeof event.data.title === 'string') {
      const candidate = event.data.title.trim();
      if (candidate) title = candidate;
    } else if (event.type === 'model/selection' && event.data && typeof event.data.model === 'string') {
      model = event.data.model.trim();
    } else if (event.type === 'session' && typeof event.cwd === 'string' && !cwd) {
      cwd = event.cwd;
    }
  }
  return {
    title: title || lastUserExcerpt(events),
    model,
    cwd,
    summary: lastAssistantExcerpt(events, 100),
  };
}
/**
 * Resolve the friendly bits of a notification: the session title with a
 * message-excerpt fallback (never the raw session id), the workspace label and
 * the selected model. Prefers live events, then the persisted log.
 */
function notificationMeta(ctx, session, sessionId) {
  const headerCwd =
    session && session.header && typeof session.header.cwd === 'string' ? session.header.cwd : '';
  let events = [];
  if (session && typeof session.snapshotEvents === 'function') {
    try {
      events = session.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  const cached = sessionId ? notificationMetaCache.get(sessionId) : undefined;
  if (!events.length && cached && Date.now() - cached.at < 15000) return cached.value;
  if (!events.length && sessionId) {
    try {
      const live = ctx.sessions && typeof ctx.sessions.get === 'function' ? ctx.sessions.get(sessionId) : undefined;
      if (live && typeof live.snapshotEvents === 'function') events = live.snapshotEvents() || [];
    } catch {
      events = [];
    }
  }
  if (!events.length && sessionId) {
    // The live session may already be gone when the notification is read; fall
    // back to the persisted log so the toast never shows a raw session id.
    try {
      const found = listSessionDirs().find((entry) => entry.id === sessionId);
      const logFile = found ? sessionLogFile(found.dir) : null;
      if (logFile && hasZstd()) events = decodeZstdLog(logFile).events;
    } catch {
      events = [];
    }
  }
  const derived = events.length
    ? notificationMetaFromEvents(events)
    : { title: '', model: '', cwd: '', summary: '' };
  const value = {
    title: derived.title,
    model: derived.model,
    workspace: workspaceLabelFor(ctx, derived.cwd || headerCwd),
    summary: derived.summary || '',
  };
  if (sessionId) {
    notificationMetaCache.set(sessionId, { at: Date.now(), value });
    if (notificationMetaCache.size > 200) notificationMetaCache.clear();
  }
  return value;
}
function pushNotification(ctx, entry) {
  const now = Date.now();
  const dedupeKey = `${entry.kind}|${entry.sessionId ?? ''}|${entry.detail ?? ''}`;
  const previous = recentNotificationKeys.get(dedupeKey);
  if (previous !== undefined && now - previous < 3000) {
    debugLine(ctx, 'push-skip', { kind: entry.kind, sessionId: entry.sessionId ?? '', detail: entry.detail ?? '' });
    return null;
  }
  recentNotificationKeys.set(dedupeKey, now);
  if (recentNotificationKeys.size > 200) recentNotificationKeys.clear();

  notificationSeq += 1;
  const sessionId = entry.sessionId ?? '';
  const meta = sessionId
    ? notificationMeta(ctx, entry.session, sessionId)
    : { title: '', model: '', workspace: '', summary: '' };
  const rawSummary =
    entry.summary || (entry.kind === 'error' ? entry.detail : '') || meta.summary || '';
  const summary = truncate(stripMarkdown(String(rawSummary)), 100);
  const owner = sessionId ? workspaceContaining(ctx, sessionId) : null;
  const notification = {
    id: String(notificationSeq),
    kind: entry.kind,
    sessionId,
    title: meta.title,
    workspace: meta.workspace,
    workspaceId: owner?.id ?? '',
    model: meta.model,
    summary,
    detail: entry.detail ?? '',
    at: now,
    ...(entry.approval ? { approval: true } : {}),
    ...(Number.isFinite(entry.questionCount) ? { questionCount: entry.questionCount } : {}),
  };
  notificationQueue.push(notification);
  if (notificationQueue.length > NOTIFY_LIMIT) {
    notificationQueue.splice(0, notificationQueue.length - NOTIFY_LIMIT);
  }
  debugLine(ctx, 'push', {
    id: notification.id,
    kind: notification.kind,
    sessionId: notification.sessionId,
    title: notification.title,
    detail: notification.detail,
  });
  return notification;
}
function readNotifications(ctx, payload) {
  const after = Number(payload && payload.after);
  const items =
    Number.isFinite(after) && after > 0
      ? notificationQueue.filter((item) => Number(item.id) > after)
      : notificationQueue.slice();
  // Late metadata resolution: a notification may be queued before the title or
  // model is available, so fill the gaps the first time it is read.
  for (const item of items) {
    if (!item.sessionId) continue;
    if (!item.workspaceId) {
      const owner = workspaceContaining(ctx, item.sessionId);
      if (owner) item.workspaceId = owner.id;
    }
    if (item.title && item.workspace && item.model && item.summary) continue;
    const meta = notificationMeta(ctx, null, item.sessionId);
    if (!item.title && meta.title) item.title = meta.title;
    if (!item.workspace && meta.workspace) item.workspace = meta.workspace;
    if (!item.model && meta.model) item.model = meta.model;
    if (!item.summary && meta.summary) item.summary = meta.summary;
  }
  const state = readState();
  if (items.length > 0) {
    debugLine(ctx, 'read', { after, count: items.length, latest: String(notificationSeq) });
  }
  return {
    items,
    latest: String(notificationSeq),
    epoch: notificationEpoch,
    // The notifier runs outside the plugin panel, so it needs the live settings
    // with every poll instead of a bootstrap snapshot that may be stale.
    settings: normalizeNotificationSettings(state.settings && state.settings.notifications),
  };
}
const callSessionCache = new Map();
function liveSessions(ctx) {
  try {
    const sessions = ctx && ctx.sessions;
    if (!sessions) return [];
    if (typeof sessions.list === 'function') {
      const listed = sessions.list();
      if (Array.isArray(listed)) return listed;
    }
    if (typeof sessions.values === 'function') {
      const values = sessions.values();
      if (Array.isArray(values)) return values;
    }
  } catch {
    /* ignore */
  }
  return [];
}
// Legacy (non-timed) questions carry no agent, only the tool call id from the
// session stream. Find the owning session so the reminder still names it.
function sessionIdForCallId(ctx, callId) {
  if (!callId) return '';
  const cached = callSessionCache.get(callId);
  if (cached && Date.now() - cached.at < 60000) return cached.sessionId;
  let result = '';
  for (const session of liveSessions(ctx)) {
    try {
      const events = session && typeof session.snapshotEvents === 'function' ? session.snapshotEvents() || [] : [];
      const match = events.some(
        (event) => event && event.type === 'tool/call' && event.data && String(event.data.callId) === String(callId),
      );
      if (match) {
        result = String((session && session.id) || '');
        break;
      }
    } catch {
      /* keep scanning */
    }
  }
  if (result) {
    if (callSessionCache.size > 200) callSessionCache.clear();
    callSessionCache.set(callId, { sessionId: result, at: Date.now() });
  } else {
    debugLine(ctx, 'callid-miss', { callId, live: liveSessions(ctx).length });
  }
  return result;
}
// Short, human-readable summaries for the "waiting for you" reminders.
function questionSummary(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return '';
  const first = questions[0];
  const fields = ['question', 'text', 'prompt', 'header', 'title'];
  for (const field of fields) {
    const value = first && first[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}
function approvalSummary(request) {
  const fields = ['prompt', 'title', 'description', 'message', 'reason'];
  for (const field of fields) {
    const value = request && request[field];
    if (typeof value === 'string' && value.trim()) return truncate(value, 100);
  }
  return '';
}
function installNotificationWatchers(ctx) {
  const disposers = [];

  if (typeof ctx.on === 'function') {
    disposers.push(
      ctx.on('session/event', (session, event) => {
        try {
          const header = session && session.header;
          if (header && header.origin === 'subagent') return;
          if (event && event.type === 'tool/call') {
            // The user-question waterfall does not always reach an unscoped
            // listener (legacy asks carry no agent), so the tool call itself is
            // the reliable signal that the model is waiting for an answer.
            const toolName = event.data && event.data.name ? String(event.data.name) : '';
            if (/ask_user/i.test(toolName)) {
              debugLine(ctx, 'ask-toolcall', { toolName, sessionId: session && session.id });
              pushNotification(ctx, {
                kind: 'ask',
                sessionId: session && session.id,
                detail: 'question',
                questionCount: 0,
                session,
              });
            }
            return;
          }
          if (event && event.type === 'approval/asked') {
            // `approval/request` is a scoped waterfall that `dsh-api-remotes`
            // forwards to the Web client first. When the user answers, that
            // listener resolves the waterfall with a result and never calls
            // `next()`, so a later Host listener is never invoked. The durable
            // `approval/asked` audit event is the reliable "user is waiting" signal.
            const data = event.data || {};
            debugLine(ctx, 'approval-asked', {
              sessionId: session && session.id,
              approvalId: data.id ? String(data.id) : '',
              callId: data.callId ? String(data.callId) : '',
              toolName: data.toolName ? String(data.toolName) : '',
            });
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: session && session.id,
              detail: 'approval',
              approval: true,
              summary: approvalSummary({ prompt: data.reason, title: data.toolName }),
              session,
            });
            return;
          }
          if (!event || event.type !== 'turn/end') return;
          const reason = event.data && event.data.reason ? event.data.reason : { kind: 'completed' };
          if (reason.kind === 'forked') return;
          let kind = 'done';
          let detail = '';
          if (reason.kind === 'error') {
            kind = 'error';
            detail = reason.error && reason.error.message ? reason.error.message : '模型请求失败';
          } else if (reason.kind !== 'completed') {
            kind = 'stopped';
            detail = reason.kind;
          }
          pushNotification(ctx, { kind, sessionId: session.id, detail, session });
        } catch (error) {
          try {
            ctx.logger?.warn?.('[dsh-keeper] notification watcher failed', error);
          } catch {
            /* ignore logging failures */
          }
        }
      }),
    );

    disposers.push(
      ctx.on('user-questions/request', function (request, next) {
        try {
          // The scoped agent is passed as the listener receiver; the request
          // payload only carries `agent` on some paths, so accept both.
          const scoped = this && typeof this.id === 'string' ? this : null;
          const agent = (request && request.agent) || scoped;
          const callId = request && request.wait && request.wait.callId ? String(request.wait.callId) : '';
          debugLine(ctx, 'ask-event', {
            agentId: agent && agent.id ? String(agent.id) : '',
            thisId: this && typeof this.id === 'string' ? String(this.id) : '',
            callId,
            questionCount: Array.isArray(request && request.questions) ? request.questions.length : 0,
          });
          if (agent && agent.id) {
            const questions = Array.isArray(request.questions) ? request.questions : [];
            const first = questions[0];
            const intent = first && first.intent ? first.intent.kind : 'question';
            pushNotification(ctx, {
              kind: 'ask',
              sessionId: agent.id,
              detail: intent,
              approval: intent === 'approval',
              questionCount: questions.length,
              summary: questionSummary(questions),
            });
          } else {
            // Legacy asks reach listeners without an agent; map the tool call
            // back to its session instead of dropping the reminder.
            const sessionId = callId ? sessionIdForCallId(ctx, callId) : '';
            if (sessionId) {
              const questions = Array.isArray(request.questions) ? request.questions : [];
              const first = questions[0];
              const intent = first && first.intent ? first.intent.kind : 'question';
              pushNotification(ctx, {
                kind: 'ask',
                sessionId,
                detail: intent,
                approval: intent === 'approval',
                questionCount: questions.length,
                summary: questionSummary(questions),
              });
            }
          }
        } catch {
          /* ignore notification failures; the question must still be asked */
        }
        return next();
      }),
    );

    disposers.push(
      ctx.on('approval/request', function (request, next) {
        try {
          const scoped = this && typeof this.id === 'string' ? this : null;
          const callId = request && request.callId ? String(request.callId) : '';
          debugLine(ctx, 'approval-event', {
            thisId: this && typeof this.id === 'string' ? String(this.id) : '',
            callId,
            sessionId: request && typeof request.sessionId === 'string' ? request.sessionId : '',
          });
          const sessionId =
            request && typeof request.sessionId === 'string'
              ? request.sessionId
              : request && request.agent && request.agent.id
                ? request.agent.id
                : scoped
                  ? scoped.id
                  : callId
                    ? sessionIdForCallId(ctx, callId)
                    : '';
          if (sessionId) {
            pushNotification(ctx, {
              kind: 'ask',
              sessionId,
              detail: 'approval',
              approval: true,
              summary: approvalSummary(request),
            });
          }
        } catch {
          /* ignore notification failures; approval must still be asked */
        }
        return next();
      }),
    );
  }

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        /* ignore disposal failures */
      }
    }
  };
}
/* ------------------------------------------------------ notification sounds */

function soundExtFor(buffer) {
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'RIFF') return 'wav';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  return 'mp3';
}
function findSoundFile(kind) {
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
function saveNotificationSound(ctx, payload) {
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
function readNotificationSound(payload) {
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
function clearNotificationSound(payload) {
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
function backupStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
function backupFileName(date = new Date()) {
  return `dsh-keeper-backup-${backupStamp(date)}.tar.gz`;
}
function backupPathOf(name) {
  if (typeof name !== 'string' || !/^dsh-keeper-backup-[A-Za-z0-9_-]+\.tar\.gz$/.test(name)) {
    throw fail('BAD_BACKUP_NAME', 'Invalid backup file name');
  }
  return path.join(backupDir(), name);
}
function listBackupFiles() {
  let names = [];
  try {
    names = fs.readdirSync(backupDir());
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.tar.gz')) continue;
    try {
      const stat = fs.statSync(path.join(backupDir(), name));
      if (stat.isFile()) files.push({ name, size: stat.size, mtime: Math.round(stat.mtimeMs) });
    } catch {
      /* skip unreadable entries */
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files;
}
function backupDelete(payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const file = backupPathOf(name);
  const root = path.resolve(backupDir());
  const resolved = path.resolve(file);
  if (resolved !== path.join(root, name)) throw fail('BAD_BACKUP_NAME', 'Invalid backup file name');
  try {
    fs.unlinkSync(resolved);
  } catch (error) {
    if (error && error.code === 'ENOENT') throw fail('BACKUP_NOT_FOUND', 'Backup file not found');
    throw error;
  }
  return { ok: true, name };
}
async function backupImport(ctx, payload) {
  const rawName = typeof payload?.name === 'string' ? path.basename(payload.name.trim()) : '';
  const data = typeof payload?.data === 'string' ? payload.data : '';
  if (!data) throw fail('BAD_BACKUP_DATA', 'Empty backup data');
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length < 2 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) throw fail('BAD_BACKUP_DATA', 'Not a gzip backup');
  if (buffer.length > 64 * 1024 * 1024) throw fail('BACKUP_TOO_LARGE', 'Backup file is too large');
  let name = rawName;
  if (!/^dsh-keeper-backup-[A-Za-z0-9_.-]+\.tar\.gz$/.test(name)) name = `dsh-keeper-backup-import-${backupStamp()}.tar.gz`;
  fs.mkdirSync(backupDir(), { recursive: true });
  let file = path.join(backupDir(), name);
  let suffix = 1;
  while (fs.existsSync(file)) {
    name = name.replace(/\.tar\.gz$/, `-${suffix}.tar.gz`);
    file = path.join(backupDir(), name);
    suffix += 1;
  }
  fs.writeFileSync(file, buffer);
  return { ok: true, name, size: buffer.length };
}
function tarOctal(value, width) {
  return `${Math.max(0, Math.floor(value)).toString(8).padStart(width - 1, '0')}\0`;
}
function tarHeader(name, size, mtime, type = '0') {
  const header = Buffer.alloc(512);
  let prefix = '';
  if (Buffer.byteLength(name, 'utf8') > 100) {
    const cut = name.lastIndexOf('/', 100);
    if (cut <= 0) throw fail('BACKUP_PATH_TOO_LONG', `Backup path is too long: ${name}`);
    prefix = name.slice(0, cut);
    name = name.slice(cut + 1);
    if (Buffer.byteLength(prefix, 'utf8') > 155 || Buffer.byteLength(name, 'utf8') > 100) {
      throw fail('BACKUP_PATH_TOO_LONG', `Backup path is too long: ${name}`);
    }
  }
  header.write(name, 0, 100, 'utf8');
  header.write(tarOctal(0o644, 8), 100, 8, 'ascii');
  header.write(tarOctal(0, 8), 108, 8, 'ascii');
  header.write(tarOctal(0, 8), 116, 8, 'ascii');
  header.write(tarOctal(size, 12), 124, 12, 'ascii');
  header.write(tarOctal(mtime, 12), 136, 12, 'ascii');
  header.fill(0x20, 148, 156);
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  if (prefix) header.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return header;
}
function tarPack(entries) {
  const chunks = [];
  for (const entry of entries) {
    const data = entry.data;
    chunks.push(tarHeader(entry.name, data.length, Math.floor((entry.mtime ?? Date.now()) / 1000)));
    chunks.push(data);
    const padding = (512 - (data.length % 512)) % 512;
    if (padding > 0) chunks.push(Buffer.alloc(padding));
  }
  chunks.push(Buffer.alloc(1024));
  return Buffer.concat(chunks);
}
function tarUnpack(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0+$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0+$/, '');
    const name = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = sizeText ? parseInt(sizeText, 8) : 0;
    const type = String.fromCharCode(header[156] || 0x30);
    offset += 512;
    if (!Number.isFinite(size) || size < 0) break;
    if (type === '0' || type === '\0' || type === ' ') {
      entries.push({ name, data: buffer.subarray(offset, offset + size) });
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return entries;
}
function backupFileOf(payload) {
  const raw = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
  if (raw) {
    const file = path.resolve(raw);
    if (!/\.tar\.gz$/i.test(file)) throw fail('BAD_BACKUP_PATH', 'Invalid backup file path');
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      throw fail('BAD_BACKUP_PATH', 'Backup file not found');
    }
    if (!stat.isFile()) throw fail('BAD_BACKUP_PATH', 'Backup path is not a file');
    if (stat.size > 200 * 1024 * 1024) throw fail('BAD_BACKUP_PATH', 'Backup file is too large');
    return file;
  }
  return backupPathOf(payload?.name);
}
function readBackupArchive(payload) {
  const file = backupFileOf(payload);
  const compressed = fs.readFileSync(file);
  const buffer = zlib.gunzipSync(compressed);
  const entries = tarUnpack(buffer);
  const map = new Map(entries.map((entry) => [entry.name, entry.data]));
  const manifest = JSON.parse(map.get('manifest.json')?.toString('utf8') ?? 'null');
  if (!manifest || manifest.format !== BACKUP_FORMAT) throw fail('BAD_BACKUP', 'Backup manifest is missing or unsupported');
  return { file, entries, map, manifest };
}
function walkTrashFiles(root, relative = '') {
  const out = [];
  const dir = relative ? path.join(root, relative) : root;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const rel = relative ? `${relative}/${name}` : name;
    const full = path.join(root, rel);
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) out.push(...walkTrashFiles(root, rel));
    else if (stat.isFile()) out.push({ rel, size: stat.size, mtime: Math.round(stat.mtimeMs) });
  }
  return out;
}
function isBackupPlugin(item) {
  if (!item || typeof item.moduleName !== 'string' || !item.moduleName) return false;
  if (item.official === true || item.removable === false) return false;
  if (item.source === 'local') return false;
  if (item.moduleName.startsWith('@deepseek-ai/')) return false;
  return true;
}
function inventoryItemsOf(value) {
  if (Array.isArray(value)) return value;
  return Array.isArray(value?.items) ? value.items : [];
}
async function backupPreview(ctx) {
  const trash = readTrash();
  const inventory = await readPluginInventory(ctx);
  const plugins = inventoryItemsOf(inventory).filter(isBackupPlugin).map((item) => ({
    name: item.moduleName,
    version: typeof item.version === 'string' ? item.version : '',
    enabled: item.enabled === true,
  }));
  fs.mkdirSync(backupDir(), { recursive: true });
  const backups = listBackupFiles();
  return {
    backupDir: backupDir(),
    trash: { count: trash.length, size: trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0) },
    plugins,
    lastBackup: backups[0] ?? null,
  };
}
async function backupCreate(ctx, payload) {
  const includeTrash = payload?.trash !== false;
  const includeNotifications = payload?.notifications === true;
  const includePlugins = payload?.plugins === true;
  const notifications = Array.isArray(payload?.notificationLog)
    ? payload.notificationLog.filter((item) => item && typeof item === 'object').slice(0, 500)
    : [];
  const state = readState();
  const inventory = await readPluginInventory(ctx);
  const plugins = includePlugins ? inventoryItemsOf(inventory).filter(isBackupPlugin).map((item) => ({
    name: item.moduleName,
    version: typeof item.version === 'string' ? item.version : '',
    enabled: item.enabled === true,
    titleZh: typeof item.titleZh === 'string' ? item.titleZh : '',
    titleEn: pickLocalized(item.title) || '',
  })) : [];
  const trash = includeTrash ? readTrash() : [];
  const entries = [];
  const trashFiles = [];
  let trashBytes = 0;
  if (includeTrash) {
    for (const entry of trash) {
      const dir = trashDirOf(entry.trashId);
      for (const file of walkTrashFiles(dir)) {
        trashFiles.push(file);
        trashBytes += file.size;
        entries.push({
          name: `trash/${entry.trashId}/${file.rel}`,
          data: fs.readFileSync(path.join(dir, file.rel)),
          mtime: file.mtime,
        });
      }
    }
  }
  const now = Date.now();
  const manifest = {
    format: BACKUP_FORMAT,
    createdAt: now,
    pluginVersion: PLUGIN_VERSION,
    dshVersion: detectHostVersion(),
    contents: {
      settings: true,
      trash: { count: trash.length, size: trashBytes },
      notifications: { count: includeNotifications ? notifications.length : 0 },
      plugins: { count: plugins.length },
    },
  };
  entries.unshift({ name: 'manifest.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'), mtime: now });
  entries.splice(1, 0, { name: 'state.json', data: Buffer.from(`${JSON.stringify(state, null, 2)}\n`, 'utf8'), mtime: now });
  if (includeNotifications) entries.push({ name: 'notifications.json', data: Buffer.from(JSON.stringify(notifications), 'utf8'), mtime: now });
  if (includePlugins) entries.push({ name: 'plugins.json', data: Buffer.from(JSON.stringify(plugins), 'utf8'), mtime: now });
  fs.mkdirSync(backupDir(), { recursive: true });
  const requestedName = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const name = /^dsh-keeper-backup-[A-Za-z0-9_.-]+\.tar\.gz$/.test(requestedName) ? requestedName : backupFileName(new Date(now));
  const dir = typeof payload?.dir === 'string' && payload.dir.trim() ? path.resolve(payload.dir.trim()) : backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const gz = zlib.gzipSync(tarPack(entries), { level: 9 });
  fs.writeFileSync(file, gz);
  return { ok: true, name, path: file, size: gz.length, manifest, plugins, trash: manifest.contents.trash };
}
async function backupInspect(ctx, payload) {
  const archive = readBackupArchive(payload);
  const { entries, map, manifest } = archive;
  const plugins = JSON.parse(map.get('plugins.json')?.toString('utf8') ?? '[]');
  const notifications = JSON.parse(map.get('notifications.json')?.toString('utf8') ?? '[]');
  const inventory = await readPluginInventory(ctx);
  const installed = new Map<string, any>(inventoryItemsOf(inventory).map((item) => [item.moduleName, item]));
  const pluginStatus = (Array.isArray(plugins) ? plugins : []).map((item) => {
    const current = installed.get(item.name);
    return {
      ...item,
      installed: Boolean(current),
      currentVersion: typeof current?.version === 'string' ? current.version : '',
      currentEnabled: current?.enabled === true,
    };
  });
  return {
    name: path.basename(archive.file),
    source: archive.file,
    size: fs.statSync(archive.file).size,
    manifest,
    plugins: pluginStatus,
    notificationCount: Array.isArray(notifications) ? notifications.length : 0,
    entryCount: entries.length,
  };
}
async function backupRestore(ctx, payload) {
  const { map, manifest } = readBackupArchive(payload);
  const state = JSON.parse(map.get('state.json')?.toString('utf8') ?? 'null');
  const notifications = JSON.parse(map.get('notifications.json')?.toString('utf8') ?? '[]');
  const plugins = JSON.parse(map.get('plugins.json')?.toString('utf8') ?? '[]');
  const conflict = payload?.conflict === 'overwrite' || payload?.conflict === 'rename' ? payload.conflict : 'skip';
  const result = {
    ok: true,
    manifest,
    settings: false,
    trash: { added: 0, skipped: 0, overwritten: 0, renamed: 0 },
    notifications: [],
    plugins: [],
    errors: [],
  };
  const step = typeof payload?.step === 'string' ? payload.step : '';
  const want = (name) => !step || step === name;
  if (want('settings') && payload?.settings !== false) {
    if (!state || typeof state !== 'object') throw fail('BAD_BACKUP', 'Backup state is missing');
    writeState(state);
    result.settings = true;
  }
  if (want('trash') && payload?.trash !== false) {
    const groups = new Map();
    for (const entry of map.keys()) {
      if (!entry.startsWith('trash/')) continue;
      const rest = entry.slice('trash/'.length);
      const slash = rest.indexOf('/');
      if (slash <= 0) continue;
      const id = rest.slice(0, slash);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push({ rel: rest.slice(slash + 1), entry });
    }
    for (const [id, files] of groups) {
      let trashId;
      try {
        trashId = sanitizeTrashId(id);
      } catch {
        result.errors.push({ id, message: 'invalid trash id' });
        continue;
      }
      let target = path.join(trashRoot(), trashId);
      const exists = fs.existsSync(target);
      if (exists && conflict === 'skip') {
        result.trash.skipped += 1;
        continue;
      }
      if (exists && conflict === 'rename') {
        let suffix = 1;
        let candidate = `${trashId}-restored`;
        while (fs.existsSync(path.join(trashRoot(), candidate))) {
          suffix += 1;
          candidate = `${trashId}-restored-${suffix}`;
        }
        trashId = candidate;
        target = path.join(trashRoot(), trashId);
        result.trash.renamed += 1;
      } else if (exists && conflict === 'overwrite') {
        fs.rmSync(target, { recursive: true, force: true });
        result.trash.overwritten += 1;
      } else {
        result.trash.added += 1;
      }
      fs.mkdirSync(target, { recursive: true });
      for (const file of files) {
        const dest = path.resolve(target, file.rel);
        if (!dest.startsWith(path.resolve(target) + path.sep)) {
          result.errors.push({ id: trashId, message: `invalid path ${file.rel}` });
          continue;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, map.get(file.entry));
      }
    }
  }
  if (want('notifications') && payload?.notifications !== false) {
    result.notifications = Array.isArray(notifications) ? notifications : [];
  }
  if (want('plugins') && payload?.plugins !== false) {
    const list = Array.isArray(plugins) ? plugins : [];
    const inventory = await readPluginInventory(ctx);
    const installed = new Map<string, any>(inventoryItemsOf(inventory).map((item) => [item.moduleName, item]));
    result.plugins = list.map((item) => {
      const current = installed.get(item.name);
      return {
        ...item,
        installed: Boolean(current),
        currentVersion: typeof current?.version === 'string' ? current.version : '',
        currentEnabled: current?.enabled === true,
      };
    });
  }
  return result;
}
async function installPluginForRestore(ctx, payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const version = typeof payload?.version === 'string' ? payload.version.trim() : '';
  if (!name || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) throw fail('BAD_PLUGIN_NAME', 'Invalid plugin package name');
  const manager = ctx.get('pluginManager');
  if (!manager || typeof manager.installBundle !== 'function') throw fail('PLUGIN_MANAGER_UNAVAILABLE', '正在运行的 DSH 没有提供插件安装服务');
  const spec = version ? `${name}@${version}` : name;
  const result = await manager.installBundle(spec, { enabled: payload?.enabled !== false });
  const failed = result?.application === 'failed' || result?.application === 'cancelled';
  return { ok: !failed, spec, result };
}
function createApi(ctx) {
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
      const ids = Array.isArray(payload?.hiddenPanels)
        ? payload.hiddenPanels.filter((id) => typeof id === 'string' && id.length > 0 && id.length < 200)
        : [];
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
