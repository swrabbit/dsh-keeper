/**
 * 宿主侧翻译：调用模型把插件描述译成中文，并落盘缓存。
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { TRANSLATION_MAX_ENTRIES, TRANSLATION_TTL_MS } from './constants.js';
import { translationsFile } from './paths.js';
import { fail, readJson, writeJson } from './state.js';

export let translationCache = null;
export function readTranslations() {
  if (translationCache) return translationCache;
  const raw = readJson(translationsFile(), null);
  const entries = raw && typeof raw === 'object' && raw.entries && typeof raw.entries === 'object' ? raw.entries : {};
  translationCache = entries;
  return translationCache;
}
export function writeTranslations(map) {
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
export async function translateWithLlm(llm, text) {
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
export async function translateText(ctx, payload) {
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
export function clearTranslationCache() {
  translationCache = {};
  try {
    fs.rmSync(translationsFile(), { force: true });
  } catch {
    /* removing the file is best effort: the in-memory cache is already empty */
  }
  return { cleared: true };
}
