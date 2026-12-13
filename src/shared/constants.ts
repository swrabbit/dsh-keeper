/**
 * 共享常量：客户端与宿主都会用到的命名、入口 id、包名与导出格式。
 */
export const NS = 'dsh-keeper';
export const PANEL_ID = 'dsh-keeper';
export const API_PATH = '/dsh-keeper/api';
export const PLUGIN_VERSION = '0.4.2';
/** Pre-rename identifiers. Kept only so existing installs migrate in place. */
export const LEGACY_NS = 'sidebar-studio';
export const LEGACY_META_NAME = '.sidebar-studio-trash.json';
export const LEGACY_BUNDLE = 'dsh-sidebar-studio';
/** Bundle names the keeper may be installed under; every self-protection check must recognize all of them. */
export const SELF_BUNDLES = new Set(['dsh-keeper', 'dsh-keeper-plugin', LEGACY_BUNDLE]);
/* --------------------------------------------------------------- export */

export const EXPORT_FORMATS = ['jsonl', 'md', 'txt', 'html', 'zstd'];
export const EXPORT_MIME = {
  jsonl: 'application/jsonl;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
  html: 'text/html;charset=utf-8',
  zstd: 'application/octet-stream',
};
