/**
 * 迁移提示的状态：读取宿主迁移状态、启动迁移并按 requestId 轮询进度。
 *
 * 迁移本身在宿主里跑（复制 → 安装 → 禁用旧条目 → 写标记），客户端只负责
 * 展示与重试；面板关掉再打开会重新拉一次状态，已完成就不再提示。
 */
import { React } from '../core/react.js';

/** 与宿主 `MigrationStatus` 保持一致。 */
export type MigrationStatus = 'pending' | 'running' | 'done' | 'failed';

/** 界面用的迁移快照。 */
export interface MigrationView {
  status: MigrationStatus;
  step: string;
  requestId: string;
  error: string;
}

/** 轮询间隔：安装可能要一两分钟，1.2s 足够跟上步骤变化。 */
const POLL_MS = 1200;

/** 把宿主返回值收成界面快照；形状不对时返回 null。 */
function toView(raw: unknown): MigrationView | null {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!row) return null;
  const status = row.status;
  if (status !== 'pending' && status !== 'running' && status !== 'done' && status !== 'failed') return null;
  const errorRow = row.error && typeof row.error === 'object' ? (row.error as Record<string, unknown>) : null;
  return {
    status,
    step: typeof row.step === 'string' ? row.step : '',
    requestId: typeof row.requestId === 'string' ? row.requestId : '',
    error: typeof errorRow?.message === 'string' ? errorRow.message : '',
  };
}

/** `migrationState` 把进度包在 `progress` 里，`migrationProgress` 直接返回进度。 */
function readState(raw: unknown): MigrationView | null {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!row) return null;
  return toView(row.progress ?? row);
}

/** 迁移提示的状态与动作。 */
export function useMigration(bridge: any): {
  view: MigrationView | null;
  busy: boolean;
  dismissed: boolean;
  start: () => void;
  dismiss: () => void;
} {
  // React 句柄是 any，泛型参数不生效，这里用断言收窄状态类型。
  const [view, setView] = React.useState(null) as [
    MigrationView | null,
    (next: MigrationView | null) => void,
  ];
  const [busy, setBusy] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const requestId = view?.status === 'running' ? view.requestId : '';

  React.useEffect(() => {
    let alive = true;
    bridge
      .api('migrationState', {})
      .then((raw: unknown) => {
        if (!alive) return;
        const next = readState(raw);
        if (next) setView(next);
      })
      .catch(() => {
        /* 状态读不到就不提示，不影响面板其他功能 */
      });
    return () => {
      alive = false;
    };
  }, [bridge]);

  React.useEffect(() => {
    if (!requestId) return;
    let alive = true;
    const timer = window.setInterval(() => {
      bridge
        .api('migrationProgress', { requestId })
        .then((raw: unknown) => {
          if (!alive) return;
          const next = toView(raw);
          if (!next) return;
          setView(next);
          if (next.status === 'done' || next.status === 'failed') window.clearInterval(timer);
        })
        .catch(() => {
          /* 单次轮询失败留待下一次 */
        });
    }, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [bridge, requestId]);

  const start = React.useCallback(() => {
    setBusy(true);
    setDismissed(false);
    bridge
      .api('startMigration', {})
      .then((raw: unknown) => {
        const next = toView(raw);
        if (next) setView(next);
      })
      .catch((error: unknown) => {
        setView({
          status: 'failed',
          step: '',
          requestId: '',
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => setBusy(false));
  }, [bridge]);

  const dismiss = React.useCallback(() => setDismissed(true), []);

  return { view, busy, dismissed, start, dismiss };
}
