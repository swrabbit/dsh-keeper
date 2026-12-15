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
      window.dispatchEvent(new CustomEvent('dsh-keeper:settings', { detail: patch }));
    }
  } catch (error) {
    /* cross-instance sync is best effort */
  }
}

/** 首屏数据缓存：面板多处直接读它，避免重复请求 bootstrap。 */
export let bootstrapCache: Bootstrap | null = null;

/** 进行中的 bootstrap 请求，用于合并并发首屏请求。 */
export let bootstrapInflight: Promise<Bootstrap> | null = null;

/** 读首屏缓存；没有则返回 null，不发起请求。 */
export function readBootstrapCache(): Bootstrap | null {
  return bootstrapCache;
}

/** 取首屏数据：有缓存直接返回，并发调用共用同一个请求，`force` 时重新拉取。 */
export function loadBootstrap(bridge: KeeperBridge, options?: { force?: boolean }): Promise<Bootstrap> {
  const force = options?.force === true;
  if (!force && bootstrapCache) return Promise.resolve(bootstrapCache);
  if (bootstrapInflight) return bootstrapInflight;
  bootstrapInflight = bridge
    .api('bootstrap', {})
    .then((value) => {
      const boot = value as Bootstrap;
      bootstrapCache = boot;
      bootstrapInflight = null;
      return boot;
    })
    .catch((error: unknown) => {
      bootstrapInflight = null;
      throw error;
    });
  return bootstrapInflight;
}
