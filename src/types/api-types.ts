/**
 * 宿主 API 的请求/响应契约。
 *
 * 客户端统一经 `${API_BASE}${method}` 调用，响应恒为 HTTP 200 + `{ ok, value }` 或
 * `{ ok, error }`；错误用 code 区分（`BAD_REQUEST`、`BODY_TOO_LARGE` 等），文案直接展示给用户。
 * 只覆盖 `src/host/api.ts` 里已明确的动作；其余动作的 payload 由 P7 的 host 批次补齐。
 */
import type { AutoCleanSettings, DeleteMode, ExportFormat, KeeperState, NotifySettings, RowPreviewSettings } from './state.js';

/** 失败时的错误体，`code` 供代码分支判断，`message` 直接展示。 */
export interface ApiErrorBody {
  code: string;
  message: string;
}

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

export interface SaveSettingsPayload {
  settings: SettingsPatch;
}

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
