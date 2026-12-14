/**
 * 宿主 bridge 访问：bootstrap 缓存与设置补丁广播。
 */
export function publishSettingsPatch(patch) {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('dsh-keeper:settings', { detail: patch }));
    }
  } catch (error) {
    /* cross-instance sync is best effort */
  }
}
export let bootstrapCache = null;
export let bootstrapInflight = null;
export function readBootstrapCache() {
  return bootstrapCache;
}
export function loadBootstrap(bridge, options?: { force?: boolean }) {
  const force = options?.force === true;
  if (!force && bootstrapCache) return Promise.resolve(bootstrapCache);
  if (bootstrapInflight) return bootstrapInflight;
  bootstrapInflight = bridge
    .api('bootstrap', {})
    .then((value) => {
      bootstrapCache = value;
      bootstrapInflight = null;
      return value;
    })
    .catch((error) => {
      bootstrapInflight = null;
      throw error;
    });
  return bootstrapInflight;
}
