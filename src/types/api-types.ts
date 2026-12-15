/**
 * 宿主 API 的请求/响应契约。
 *
 * 客户端统一经 `${API_BASE}${method}` 调用，响应恒为 HTTP 200 + `{ ok, value }` 或
 * `{ ok, error }`；错误用 code 区分（`BAD_REQUEST`、`BODY_TOO_LARGE` 等），文案直接展示给用户。
 * 只覆盖 `src/host/api.ts` 里已明确的动作；其余动作的 payload 由 P7 的 host 批次补齐。
 */
import type { AutoCleanSettings, DeleteMode, ExportFormat, KeeperState, NotifySettings, RowPreviewSettings } from './state.js';
import type { SessionInfo, TrashEntry } from './session.js';

/** 失败时的错误体，`code` 供代码分支判断，`message` 直接展示。 */
export interface ApiErrorBody {
  code: string;
  message: string;
}

/** 统一响应包：成功取 `value`、失败取 `error`，调用方按 `ok` 收窄。 */
export type ApiSuccess<T> = { ok: true; value: T };
export type ApiFailure = { ok: false; error: ApiErrorBody };
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

/**
 * 设置补丁：客户端只发改动过的字段，宿主与现有设置合并后再跑归一化。
 * 嵌套对象允许部分字段，因为 `saveSettings` 是逐块 merge 的。
 */
export interface SettingsPatch {
  deleteMode?: DeleteMode;
  confirmPurge?: boolean;
  defaultExportFormat?: ExportFormat;
  rowPreview?: Partial<RowPreviewSettings>;
  notifications?: Partial<NotifySettings>;
  autoClean?: Partial<AutoCleanSettings>;
}

/** saveSettings 的入参：只带改动过的补丁，宿主与现有设置合并。 */
export interface SaveSettingsPayload {
  settings: SettingsPatch;
}

/** saveHiddenPanels 的入参：完整的隐藏面板 id 清单。 */
export interface HiddenPanelsPayload {
  hiddenPanels: string[];
}

/** 保存设置、重置设置、重置侧栏入口都返回最新的完整状态。 */
export interface StatePayload {
  state: KeeperState;
}

/** 批量操作（删除 / 归档 / 取消归档 / 恢复 / 彻底删除）共用的会话 id 列表。 */
export interface SessionIdsPayload {
  sessionIds: string[];
}

/** 首屏里的一个工作区：带它的会话行，行按更新时间内排序。 */
export interface BootstrapWorkspace {
  id: string;
  title: string;
  path: string;
  createdAt: number;
  updatedAt: number;
  sessions: SessionInfo[];
}

/** 宿主三个目录的绝对路径，设置页「打开路径」直接用。 */
export interface BootstrapPaths {
  sessionsRoot: string;
  dataDir: string;
  trashDir: string;
}

/** 面板首屏：版本信息、设置、工作区会话目录、回收站与路径。 */
export interface Bootstrap {
  version: string;
  engineRange: string;
  dshVersion: string;
  panelId: string;
  state: KeeperState;
  workspaces: BootstrapWorkspace[];
  trash: TrashEntry[];
  canOpenPath: boolean;
  exportFormats: ExportFormat[];
  paths: BootstrapPaths;
}

/** 设置页首屏：只要设置与路径，不带会话目录。 */
export type SettingsBootstrap = Omit<Bootstrap, 'workspaces'>;
