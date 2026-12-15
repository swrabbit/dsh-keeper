/**
 * 宿主侧常量：文件与目录名、日志解析标记、检索/备份/通知的阈值。
 */
export const META_NAME = '.dsh-keeper-trash.json';
export const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
export const LINE_START_BYTE = 123;
/* { */
export const NEWLINE_BYTE = 10;
export const USER_MESSAGE_PREFIX = Buffer.from('{"type":"user/message"', 'utf8');
export const ASSISTANT_MESSAGE_PREFIX = Buffer.from('{"type":"assistant/message"', 'utf8');
export const SESSION_TITLE_PREFIX = Buffer.from('{"type":"session/title"', 'utf8');
export const MAX_PENDING_BYTES = 1 << 20;
/* ------------------------------------------------------------ translation */

export const TRANSLATIONS_FILE = 'translations.json';
export const TRANSLATION_TTL_MS = 1000 * 60 * 60 * 24 * 90;
export const TRANSLATION_MAX_ENTRIES = 400;
export const CJK_TEXT = /[\u3400-\u9fff]/;
/**
 * DSH 内置模块与结构节点的中文名。模块名或官方中文名有变动时同步更新这里，
 * 未命中时Inventory 会回退到模块名本身。
 */
export const BUILTIN_TITLES_ZH: Record<string, string> = {
  'cordis:include': '插件包含节点',
  'cordis:group': '插件分组',
  'timer': '计时服务',
  'hmr': 'Web 客户端热更新',
  'plugin-manager': '插件管理',
  'plugin-manager/tools': '插件管理·工具',
};
/* ------------------------------------------------------------ notifications */

export const NOTIFY_LIMIT = 100;
export const NOTIFY_DEBUG_CAP = 512 * 1024;
export const SEARCH_MAX_RESULTS = 100;
export const SEARCH_PER_SESSION = 3;
export const SEARCH_BUDGET_MS = 10000;
export const SEARCH_CONCURRENCY = 4;
/* -------------------------------------------------------------- backups */

export const BACKUP_FORMAT = 1;
