/**
 * 宿主侧常量：文件与目录名、日志解析标记、检索/备份/通知的阈值。
 */

/** 回收站目录内的删除记录文件名，每个被删会话目录里放一份。 */
export const META_NAME = '.dsh-omni-keeper-trash.json';

/** 改名前的删除记录文件名，供旧回收站目录读取一次。 */
export const LEGACY_META_NAME = '.dsh-keeper-trash.json';

/** zstd 帧魔数 `28 b5 2f fd`，用来判断日志是否压缩存储。 */
export const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

/** 行首字符 `{` 的字节值：日志是 JSON Lines，按行首判断记录边界。 */
export const LINE_START_BYTE = 123;

/** 换行字节 `\n`。 */
export const NEWLINE_BYTE = 10;

/** 用户消息事件的前缀（`{"type":"user/message"`）。 */
export const USER_MESSAGE_PREFIX = Buffer.from('{"type":"user/message"', 'utf8');

/** 助手消息事件的前缀。 */
export const ASSISTANT_MESSAGE_PREFIX = Buffer.from('{"type":"assistant/message"', 'utf8');

/** 会话标题事件的前缀。 */
export const SESSION_TITLE_PREFIX = Buffer.from('{"type":"session/title"', 'utf8');

/** 读日志时最多缓冲 1 MB 未解析的尾部数据，超过就放弃等待。 */
export const MAX_PENDING_BYTES = 1 << 20;
/* ------------------------------------------------------------ translation */

/** 译文缓存文件名，落在插件数据目录。 */
export const TRANSLATIONS_FILE = 'translations.json';

/** 译文有效期 90 天，过期后重新请求模型。 */
export const TRANSLATION_TTL_MS = 1000 * 60 * 60 * 24 * 90;

/** 缓存条目上限 400 条，超出时按写入时间淘汰最旧的。 */
export const TRANSLATION_MAX_ENTRIES = 400;

/** 判断文本是否含中日韩字符：已经是中文就不必再翻译。 */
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

/** 通知历史保留条数上限。 */
export const NOTIFY_LIMIT = 100;

/** `diagnostics.log` 的体积上限 512 KB，超过后裁掉前面、只留末尾。 */
export const DIAGNOSTICS_CAP = 512 * 1024;

/** 超限裁剪时保留的末尾字节数：128 KB，约 1100 行，够看清最近几小时。 */
export const DIAGNOSTICS_KEEP = 128 * 1024;

/** 一次内容搜索最多返回的结果条数。 */
export const SEARCH_MAX_RESULTS = 100;

/** 单个会话内最多取几条命中，避免一个大会话占满结果。 */
export const SEARCH_PER_SESSION = 3;

/** 搜索的总时间预算（毫秒），超时先返回已找到的部分。 */
export const SEARCH_BUDGET_MS = 10000;

/** 同时读取的会话数，用于控制 IO 并发。 */
export const SEARCH_CONCURRENCY = 4;
/* ------------------------------------------------------------ 插件更新 */

/** 检查更新时的并发请求数：实测 12 会被源限流，6 是耗时与稳定的平衡点。 */
export const UPDATE_CHECK_CONCURRENCY = 6;

/** 单个包的查询超时：实测最慢的冷门包 1.9 秒，3 秒留出余量。 */
export const UPDATE_CHECK_TIMEOUT_MS = 3000;

/** 整批检查的总预算：超出的包直接标「未查到」，不拖住界面。 */
export const UPDATE_CHECK_BUDGET_MS = 8000;

/** 可重试失败的重试间隔。 */
export const UPDATE_CHECK_RETRY_DELAY_MS = 300;
/* -------------------------------------------------------------- backups */

/** 备份清单的格式版本，写在 tar 包的 manifest 里，用于识别旧包。 */
export const BACKUP_FORMAT = 1;
