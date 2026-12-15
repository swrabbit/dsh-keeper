/**
 * 共享常量：客户端与宿主都会用到的命名、入口 id、包名与导出格式。
 */
import type { ExportFormat } from '../types/state.js';

/** 命名空间：本地化字典的命名空间，也是 `storages/` 下的目录名；改名会让已有配置与文案一起失效。 */
export const NS = 'dsh-keeper';

/** 面板 id：客户端注册面板、侧栏入口与「打开本插件面板」都按它匹配。 */
export const PANEL_ID = 'dsh-keeper';

/** API 路径前缀，宿主用 `webServer.register` 挂在这一条上。 */
export const API_PATH = '/dsh-keeper/api';

/** 客户端调用宿主接口的前缀，带尾斜杠（`${API_BASE}${method}`）。 */
export const API_BASE = `${API_PATH}/`;

/** 插件版本：发版由 `scripts/release.mjs` 按 `package.json` 改写，`test/release.test.js` 断言两者一致。 */
export const PLUGIN_VERSION = '0.4.2';

/** 面板列表里常驻的「更多」入口，以及它下面两行的 id。 */
export const MORE_PANEL_ID = 'more';
export const MORE_ROW_BROWSE = 'more.browse';
export const MORE_ROW_CREATE = 'more.create';

/** 打在「更多」菜单行上的标记属性，用于隐藏规则与样式定位。 */
export const MORE_ROW_MARKER = 'data-dsh-keeper-more-row';

/** 宿主内置的插件页入口 id，硬绑定，界面里用 CSS 隐藏。 */
export const PLUGINS_PANEL_ID = 'plugins';

/** Pre-rename identifiers. Kept only so existing installs migrate in place. */
export const LEGACY_NS = 'sidebar-studio';
export const LEGACY_META_NAME = '.sidebar-studio-trash.json';
export const LEGACY_BUNDLE = 'dsh-sidebar-studio';

/** Bundle names the keeper may be installed under; every self-protection check must recognize all of them. */
export const SELF_BUNDLES = new Set(['dsh-keeper', 'dsh-keeper-plugin', LEGACY_BUNDLE]);
/* --------------------------------------------------------------- export */

/** 导出格式全集：`normalizeExportFormat` 只认这里面的值，界面下拉按此渲染。 */
export const EXPORT_FORMATS: ExportFormat[] = ['jsonl', 'md', 'txt', 'html', 'zstd'];

/** 各导出格式的下载 MIME，`Blob` 构造时使用。 */
export const EXPORT_MIME: Record<ExportFormat, string> = {
  jsonl: 'application/jsonl;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
  html: 'text/html;charset=utf-8',
  zstd: 'application/octet-stream',
};
