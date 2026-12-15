/**
 * 会话域契约类型：宿主读到的一行会话、回收站条目与统计汇总。
 *
 * 形状取自 `src/host/sessions-read.ts` 的 `sessionInfo()` 与 `src/host/sessions-write.ts`
 * 的 `readTrash()`；这里是「契约」而非实现，任何字段变动先改这里再改两侧。
 * 字段未覆盖到的地方由 P7 的 host / views 批次补齐，补的时候不要顺手删注释。
 */

/** 会话日志格式：当前格式可直接读，旧格式待迁移，无法识别时会退回目录扫描。 */
export type SessionFormatStatus = 'current' | 'legacy' | 'unknown';

/** 会话列表与详情共用的一行数据（含运行中、归档、固定等注册表状态）。 */
export interface SessionInfo {
  id: string;
  /** 标题缺失时宿主会退回首条用户消息或会话 id，所以这里始终是字符串。 */
  title: string;
  sizeBytes: number;
  eventCount: number;
  messageCount: number;
  /** 消息数为 0 即空会话，筛选「空会话」与自动整理都靠这个标记。 */
  blank: boolean;
  createdAt: number;
  updatedAt: number;
  formatStatus: SessionFormatStatus;
  /** 只剩目录、日志文件缺失的会话。 */
  missingLog: boolean;
  hasTitle: boolean;
  running: boolean;
  archived: boolean;
  pinned: boolean;
  origin: string;
  parentSession: string;
}

/** 会话所属工作区；`path` 用于「打开路径」动作。 */
export interface WorkspaceInfo {
  id: string;
  name: string;
  path: string;
}

/** 回收站条目：移入时写入的最小快照，恢复时据此还原归档状态。 */
export interface TrashEntry {
  /** 回收站目录名，不是会话 id。 */
  trashId: string;
  sessionId: string;
  title: string;
  /** 旧条目可能没有记录工作区，读到 null。 */
  workspaceId: string | null;
  workspaceTitle: string;
  workspacePath: string;
  deletedAt: number;
  sizeBytes: number;
  wasArchived: boolean;
}

/** 面板顶部与统计抽屉共用的总量汇总。 */
export interface SessionTotals {
  total: number;
  running: number;
  blank: number;
  archived: number;
  sizeBytes: number;
  messageCount: number;
}
