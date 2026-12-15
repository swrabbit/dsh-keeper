/**
 * 宿主侧翻译：调用模型把插件描述译成中文，并落盘缓存。
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { TRANSLATION_MAX_ENTRIES, TRANSLATION_TTL_MS } from './constants.js';
import { translationsFile } from './paths.js';
import { asRecord, fail, readJson, writeJson } from './state.js';

/** 缓存里的一条译文：`at` 是写入时间戳，用于 TTL 判定。 */
export interface TranslationEntry {
  text: string;
  at: number;
}

/** 缓存表：`sha1(原文)` → 译文条目。 */
export type TranslationMap = Record<string, TranslationEntry>;

/** 翻译接口的返回。 */
export interface TranslateResult {
  text: string;
  cached: boolean;
}

/** 进程内缓存：`sha1(原文)` → 译文条目；首次读盘后常驻，写入时才落盘。 */
export let translationCache: TranslationMap | null = null;

/** 读译文缓存：首次调用读盘并常驻内存，之后返回同一份对象。 */
export function readTranslations(): TranslationMap {
  if (translationCache) return translationCache;
  const raw = asRecord(readJson<unknown>(translationsFile(), null));
  const entries = raw.entries && typeof raw.entries === 'object' ? (raw.entries as TranslationMap) : {};
  translationCache = entries;
  return translationCache;
}

/** 写译文缓存：超过 400 条时按写入时间保留最新，落盘失败只忽略（缓存属尽力而为）。 */
export function writeTranslations(map: TranslationMap): void {
  try {
    const keys = Object.keys(map);
    let next = map;
    if (keys.length > TRANSLATION_MAX_ENTRIES) {
      keys.sort((a, b) => (map[b]?.at ?? 0) - (map[a]?.at ?? 0));
      next = {};
      for (const key of keys.slice(0, TRANSLATION_MAX_ENTRIES)) {
        const entry = map[key];
        if (entry) next[key] = entry;
      }
    }
    translationCache = next;
    writeJson(translationsFile(), { version: 1, entries: next });
  } catch {
    /* the translation cache is best effort */
  }
}

/** 请求体里的文本是否够格调用模型翻译。 */
function isLlmService(value: unknown): value is DshLlmService {
  const service = asRecord(value);
  return (
    typeof service.stream === 'function' &&
    typeof service.listProviders === 'function' &&
    typeof service.listModels === 'function'
  );
}

/** Translate one short English text into Simplified Chinese with the Host model. */
export async function translateWithLlm(llm: DshLlmService, text: string): Promise<string> {
  const providers = typeof llm.listProviders === 'function' ? llm.listProviders() : [];
  const order: string[] = [];
  for (const provider of Array.isArray(providers) ? providers : []) {
    const row = asRecord(provider);
    const id = typeof provider === 'string' ? provider : typeof row.id === 'string' ? row.id : '';
    if (id && !order.includes(id)) order.push(id);
  }
  order.sort((a, b) => Number(b.includes('deepseek')) - Number(a.includes('deepseek')));
  for (const providerId of order) {
    let model: { id: string } | null = null;
    try {
      const models = await llm.listModels(providerId);
      const list = (Array.isArray(models) ? models : []).filter((entry: unknown): entry is { id: string } => {
        const row = asRecord(entry);
        return typeof row.id === 'string' && row.id !== '';
      });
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
        const row = asRecord(chunk);
        if (row.type === 'text-delta' && typeof row.text === 'string') {
          out += row.text;
          if (out.length > 4000) break;
        }
        const reason = asRecord(row.reason);
        if (row.type === 'finish' && row.reason && (reason.kind === 'error' || reason.kind === 'aborted')) break;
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
export async function translateText(ctx: DshHostCtx, payload: unknown): Promise<TranslateResult> {
  const rawText = asRecord(payload).text;
  const raw = typeof rawText === 'string' ? rawText.trim() : '';
  if (!raw) throw fail('BAD_TEXT', '缺少需要翻译的文本。');
  const text = raw.slice(0, 2000);
  const key = crypto.createHash('sha1').update(text).digest('hex');
  const cache = readTranslations();
  const cached = cache[key];
  if (cached && typeof cached.text === 'string' && cached.text && Date.now() - (cached.at ?? 0) < TRANSLATION_TTL_MS) {
    return { text: cached.text, cached: true };
  }
  const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined;
  if (!isLlmService(llm)) {
    throw fail('UNSUPPORTED', '当前环境不支持模型翻译。');
  }
  const translated = await translateWithLlm(llm, text);
  cache[key] = { text: translated, at: Date.now() };
  writeTranslations(cache);
  return { text: translated, cached: false };
}

/** Drop every cached plugin-description translation. */
export function clearTranslationCache(): { cleared: boolean } {
  translationCache = {};
  try {
    fs.rmSync(translationsFile(), { force: true });
  } catch {
    /* removing the file is best effort: the in-memory cache is already empty */
  }
  return { cleared: true };
}
