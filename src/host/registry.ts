/**
 * npm registry 访问层：解析可用源、复用连接、用 dist-tags 取最新版。
 *
 * 检查更新原先直接打 `https://registry.npmjs.org/<pkg>/latest`：一是拿整份 manifest
 * （4–11 KB），二是每个请求新建 TLS 连接，三是完全无视用户 npm 配的源。这里把三件事
 * 收在一处：源链（用户配置源 → 官方兜底）、共享 keep-alive Agent、只读 dist-tags。
 */
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { PLUGIN_VERSION } from '../shared/constants.js';

/** 官方源，始终作为源链的最后一环。 */
export const OFFICIAL_REGISTRY = 'https://registry.npmjs.org';

/** 源链缓存 5 分钟：改 .npmrc 后不必重启插件。 */
export const REGISTRY_CHAIN_TTL = 5 * 60 * 1000;

/** 单次请求的超时（毫秒）。实测最慢的冷门包 1.9 秒，3 秒留足余量。 */
export const REGISTRY_TIMEOUT_MS = 3000;

/** registry 响应体的安全上限，超过即断开。dist-tags 只有几十字节，正常远达不到。 */
const MAX_BODY_BYTES = 400_000;

interface ChainCache {
  at: number;
  sources: string[];
}

let chainCache: ChainCache = { at: 0, sources: [] };

/** 一次查版本的结果：拿到的版本号与真正响应的源。 */
export interface LatestLookup {
  version: string;
  source: string;
}

/** 请求失败的分类，决定是换源还是同源降级。 */
export type RegistryFailureKind = 'network' | 'timeout' | 'http' | 'shape';

/** 带分类的失败原因。 */
export interface RegistryFailure extends Error {
  kind: RegistryFailureKind;
  status?: number;
}

function failure(kind: RegistryFailureKind, message: string, status?: number): RegistryFailure {
  const error = new Error(message) as RegistryFailure;
  error.kind = kind;
  if (typeof status === 'number') error.status = status;
  return error;
}

/** 规范化源地址：只接受 http(s)、去掉尾部斜杠；其余返回 null。 */
export function normalizeRegistry(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || !/^https?:\/\//i.test(text)) return null;
  return text.replace(/\/+$/, '');
}

/** 从 `~/.npmrc` 取 `registry=` 那一行；读不到或格式不对返回 null。 */
function registryFromNpmrc(): string | null {
  try {
    const file = path.join(os.homedir(), '.npmrc');
    if (!fs.existsSync(file)) return null;
    const text = fs.readFileSync(file, 'utf8');
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const match = /^registry\s*=\s*(.+)$/i.exec(line);
      if (match) return normalizeRegistry(match[1]);
    }
  } catch {
    /* 读不到就当没配，回退官方源 */
  }
  return null;
}

/**
 * 组装源链：`DSH_KEEPER_REGISTRY` → `npm_config_registry` → `~/.npmrc` → 官方。
 * 去重后保持顺序，第一个是首选源。
 */
export function resolveRegistrySources(): string[] {
  const sources: string[] = [];
  const push = (value: unknown): void => {
    const normalized = normalizeRegistry(value);
    if (normalized && !sources.includes(normalized)) sources.push(normalized);
  };
  push(process.env.DSH_KEEPER_REGISTRY);
  push(process.env.npm_config_registry);
  push(registryFromNpmrc());
  push(OFFICIAL_REGISTRY);
  return sources;
}

/** 带缓存的源链。 */
export function registrySources(): string[] {
  const now = Date.now();
  if (chainCache.sources.length > 0 && now - chainCache.at < REGISTRY_CHAIN_TTL) return chainCache.sources;
  const sources = resolveRegistrySources();
  chainCache = { at: now, sources };
  return sources;
}

/** 清掉源链缓存，测试或用户改完配置后调用。 */
export function resetRegistryCache(): void {
  chainCache = { at: 0, sources: [] };
}

let sharedAgent: https.Agent | null = null;

/**
 * 共享的 keep-alive Agent：一批检查只握手一次，而不是每个包各来一次。
 * `unref()` 让空闲 socket 不拖住进程退出。
 */
export function registryAgent(): https.Agent {
  if (!sharedAgent) {
    sharedAgent = new https.Agent({
      keepAlive: true,
      maxSockets: 6,
      maxFreeSockets: 6,
      timeout: REGISTRY_TIMEOUT_MS,
    });
    const unref = (sharedAgent as unknown as { unref?: () => void }).unref;
    if (typeof unref === 'function') unref.call(sharedAgent);
  }
  return sharedAgent;
}

/** 释放连接池，供测试与插件卸载时调用。 */
export function closeRegistryAgent(): void {
  if (!sharedAgent) return;
  sharedAgent.destroy();
  sharedAgent = null;
}

/** 发一个 GET 拿 JSON 文本，统一挂上 Agent、超时与体积上限。 */
function requestJson(url: string, timeoutMs: number): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      { agent: registryAgent(), headers: { accept: 'application/json', 'user-agent': `dsh-omni-keeper/${PLUGIN_VERSION}` } },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          body += chunk;
          if (body.length > MAX_BODY_BYTES) {
            request.destroy(failure('shape', 'registry response too large'));
          }
        });
        response.on('end', () => resolve({ status: response.statusCode || 0, body }));
        response.on('error', (error: Error) => reject(failure('network', error.message)));
      },
    );
    request.setTimeout(timeoutMs, () => request.destroy(failure('timeout', 'registry timeout')));
    request.on('error', (error: Error) => {
      const kind = (error as RegistryFailure).kind;
      reject(kind ? error : failure('network', error.message));
    });
  });
}

/** 只读 `/-/package/<name>/dist-tags`，取 `latest` 字段（几十字节）。 */
async function lookupDistTags(name: string, base: string, timeoutMs: number): Promise<string> {
  const url = `${base}/-/package/${encodeURIComponent(name)}/dist-tags`;
  const { status, body } = await requestJson(url, timeoutMs);
  if (status !== 200) throw failure('http', `registry HTTP ${status}`, status);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw failure('shape', 'invalid dist-tags response');
  }
  const latest = (parsed as { latest?: unknown } | null)?.latest;
  if (typeof latest !== 'string' || !latest.trim()) throw failure('shape', 'dist-tags missing latest');
  return latest.trim();
}

/** 老源可能不支持 dist-tags，退回完整 manifest 的 `/latest`。 */
async function lookupManifest(name: string, base: string, timeoutMs: number): Promise<string> {
  const encoded = encodeURIComponent(name).replace(/^%40/i, '@');
  const { status, body } = await requestJson(`${base}/${encoded}/latest`, timeoutMs);
  if (status !== 200) throw failure('http', `registry HTTP ${status}`, status);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw failure('shape', 'invalid registry response');
  }
  const version = (parsed as { version?: unknown } | null)?.version;
  if (typeof version !== 'string' || !version.trim()) throw failure('shape', 'manifest missing version');
  return version.trim();
}

/**
 * 查一个包的最新版本：沿源链逐个尝试，同一源内 dist-tags 失败时降级到 `/latest`。
 *
 * 网络错误与超时不降级——换个端点救不回断网，直接换下一个源；HTTP 4xx/5xx 与响应
 * 形状异常才认为是「这个源不支持 dist-tags」，在原源上退一次。
 */
export async function fetchLatestVersion(
  name: string,
  timeoutMs: number = REGISTRY_TIMEOUT_MS,
): Promise<LatestLookup> {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw failure('shape', 'empty package name');
  const sources = registrySources();
  let lastError: unknown = null;
  for (const base of sources) {
    try {
      return { version: await lookupDistTags(trimmed, base, timeoutMs), source: base };
    } catch (error) {
      lastError = error;
      const kind = (error as RegistryFailure).kind;
      if (kind !== 'http' && kind !== 'shape') continue;
      try {
        return { version: await lookupManifest(trimmed, base, timeoutMs), source: base };
      } catch (fallbackError) {
        lastError = fallbackError;
      }
    }
  }
  throw lastError instanceof Error ? lastError : failure('network', 'no registry available');
}

/** 失败是否可以重试一次：网络抖动与超时值得重试，4xx 不值得。 */
export function isRetriableFailure(error: unknown): boolean {
  const kind = (error as RegistryFailure | null)?.kind;
  if (kind === 'network' || kind === 'timeout') return true;
  if (kind === 'http') {
    const status = (error as RegistryFailure).status || 0;
    return status >= 500 || status === 429;
  }
  return false;
}
