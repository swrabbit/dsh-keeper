/**
 * 宿主 bridge 访问：bootstrap 缓存与设置补丁广播。
 */
import type { Bootstrap } from '../../types/api-types.js';

/** 客户端这层真正用到的 bridge 能力：调宿主 api、读当前快捷键文案。 */
export interface KeeperBridge {
  api(method: string, payload?: Record<string, unknown>): Promise<unknown>;
  /** 快速跳转键位文案，宿主未注入时缺省。 */
  shortcutKeys?(): string[];
}

/** 广播设置补丁事件，让同窗口的其他面板实例跟着刷新；派发失败不影响调用方。 */
export function publishSettingsPatch(patch: unknown): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('dsh-omni-keeper:settings', { detail: patch }));
    }
  } catch (error) {
    /* 跨实例同步只作尽力处理 */
  }
}

/** 首屏数据缓存：面板多处直接读它，避免重复请求 bootstrap。 */
export let bootstrapCache: Bootstrap | null = null;

/** 进行中的 bootstrap 请求，用于合并并发首屏请求。 */
export let bootstrapInflight: Promise<Bootstrap> | null = null;

/** 请求序号：只有最新一次请求的结果可以写缓存，迟到的旧快照不得覆盖新状态。 */
let bootstrapSeq = 0;

/** 读首屏缓存；没有则返回 null，不发起请求。 */
export function readBootstrapCache(): Bootstrap | null {
  return bootstrapCache;
}

/**
 * 取首屏数据：有缓存直接返回，非 force 时并发调用共用同一个请求。
 * `force` 一定重新拉取——不能复用正在进行的请求，否则刚改完状态的刷新会拿回
 * 改动之前的旧快照（大会话的 bootstrap 慢，这个窗口会明显到能点到）。
 */
export function loadBootstrap(bridge: KeeperBridge, options?: { force?: boolean }): Promise<Bootstrap> {
  const force = options?.force === true;
  if (!force && bootstrapCache) return Promise.resolve(bootstrapCache);
  if (!force && bootstrapInflight) return bootstrapInflight;
  const seq = ++bootstrapSeq;
  const request = bridge
    .api('bootstrap', {})
    .then((value) => {
      const boot = value as Bootstrap;
      if (seq === bootstrapSeq) {
        bootstrapCache = boot;
        bootstrapInflight = null;
      }
      return boot;
    })
    .catch((error: unknown) => {
      if (seq === bootstrapSeq) bootstrapInflight = null;
      throw error;
    });
  bootstrapInflight = request;
  return request;
}
