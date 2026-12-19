/**
 * 备份与恢复卡片：设置页与面板顶部弹窗共用同一份 UI 与数据流。
 *
 * 卡片自己持有备份预览与导出/恢复对话框的开合；写回之后由 `onChanged` 通知宿主
 * 刷新它关心的其它缓存（设置页要清设置草稿、面板要重取 bootstrap）。
 *
 * 两种排布：
 * - 设置页（默认）：卡片形式，标题 + 格式徽章一行，说明、按钮，状态条贴底。
 * - 弹窗（`flat`）：状态前置（标签 / 圆点 + 时间 + 打开文件夹同一行）→ 分割线 →
 *   说明（`.tar.gz` 徽章并入句尾）→ 右对齐按钮。高度随内容走，不撑满。
 */
import { cx, fmtBytes } from '../core/format.js';
import { React } from '../core/react.js';
import type { KeeperBridge } from '../state/bridge.js';
import { BackupDialog } from './backup.js';

/** 卡片入参：文案、桥接、可选目录选择器、数据目录与写回回调。 */
export interface BackupCardProps {
  t: (key: string) => string;
  bridge: KeeperBridge;
  pickDirectory?: (() => Promise<unknown>) | null;
  paths: { dataDir?: string };
  busy?: boolean;
  /** 弹窗里由窗口标题栏承担标题，卡片自身不再重复一遍。 */
  showTitle?: boolean;
  /** 弹窗里改用「状态前置」排布，并去掉自身的描边与底色。 */
  flat?: boolean;
  /** 宿主缓存的上一份预览：二次打开弹窗时直接复用，避免先闪一次空态。 */
  initialInfo?: unknown;
  /** 预览拉取成功后回传，供宿主缓存。 */
  onInfo?: (value: unknown) => void;
  onChanged?: () => void;
}

/** 备份与恢复卡片：导出入口、最近一次备份状态与两个对话框。 */
export function BackupCard(props: BackupCardProps) {
  const { t, bridge, pickDirectory, paths, busy, showTitle, flat, initialInfo, onInfo, onChanged } = props;
  const [info, setInfo] = React.useState(initialInfo ?? null);
  const [open, setOpen] = React.useState(null);
  const [tick, setTick] = React.useState(0);

  // 备份预览立刻拉：状态区在拿到结果前只显示中性占位，不先报「还没做过备份」。
  // 弹窗（flat）不参与首屏请求，延迟为 0；设置页仍错开 80ms。
  React.useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const value = await bridge.api('backupPreview', {});
        if (alive) {
          setInfo(value);
          if (onInfo) onInfo(value);
        }
      } catch {
        /* 备份预览可选 */
      }
    }, flat ? 0 : 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tick]);

  const openFolder = () => {
    const dir = info?.backupDir || (paths.dataDir ? paths.dataDir + '\\backups' : '');
    if (!dir) return;
    bridge.api('openWorkspacePath', { path: dir }).catch(() => {});
  };

  const dialogs = open
    ? React.createElement(BackupDialog, {
        t,
        bridge,
        pickDirectory,
        mode: open,
        preview: info,
        fallbackDir: paths.dataDir ? paths.dataDir + '\\backups' : '',
        onClose: () => setOpen(null),
        onChanged: () => {
          setTick((value: number) => value + 1);
          if (onChanged) onChanged();
        },
      })
    : null;

  /* --- 弹窗排布：状态前置 --- */
  if (flat) {
    const stateLabel =
      info === null ? '\u00A0' : info.lastBackup ? t('backupStateLast') : t('backupStateNone');
    const stateRow =
      info === null
        ? React.createElement(
            'div',
            { className: 'ss-bkstate-row', 'aria-busy': 'true' },
            React.createElement('span', { className: 'ss-bkdot pending' }),
            React.createElement('span', { className: 'ss-bkskel w1' }),
            React.createElement('span', { className: 'ss-bkskel w2' }),
          )
        : info.lastBackup
          ? React.createElement(
              'div',
              { className: 'ss-bkstate-row' },
              React.createElement('span', { className: 'ss-bkdot ok' }),
              React.createElement(
                'span',
                { className: 'ss-bkstate-main' },
                t('backupLastValue')
                  .replace('{time}', new Date(info.lastBackup.mtime).toLocaleString())
                  .replace('{size}', fmtBytes(info.lastBackup.size)),
              ),
              React.createElement('span', { className: 'ss-link', onClick: openFolder }, t('backupOpenFolder')),
            )
          : React.createElement(
              'div',
              { className: 'ss-bkstate-row' },
              React.createElement('span', { className: 'ss-bkdot warn' }),
              React.createElement('span', { className: 'ss-bkstate-main' }, t('backupNone')),
              React.createElement('span', { className: 'ss-link', onClick: () => setOpen('export') }, t('backupExportNow')),
            );

    return React.createElement(
      'div',
      { className: cx('ss-backupcard', 'flat') },
      React.createElement('div', { className: 'ss-bkstate-label' }, stateLabel),
      stateRow,
      React.createElement('div', { className: 'ss-bkrule' }),
      React.createElement(
        'p',
        { className: 'ss-bkhint' },
        t('backupHint'),
        React.createElement(
          'span',
          { className: 'ss-bkbmk' },
          React.createElement('span', { className: 'ss-bkchip inline' }, '.tar.gz'),
          t('backupCardMeta'),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-bkactions right' },
        React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => setOpen('restore') }, t('backupRestore')),
        React.createElement('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: () => setOpen('export') }, t('backupExportButton')),
      ),
      dialogs,
    );
  }

  /* --- 设置页排布：卡片 + 状态条贴底 --- */
  return React.createElement(
    'div',
    { className: 'ss-backupcard' },
    React.createElement(
      'div',
      { className: 'ss-bkcardhead' },
      showTitle === false ? null : React.createElement('h4', null, t('backupTitle')),
      React.createElement(
        'div',
        { className: 'ss-bkcardmeta' },
        React.createElement('span', { className: 'ss-bkchip' }, '.tar.gz'),
        React.createElement('span', null, t('backupCardMeta')),
      ),
    ),
    React.createElement('div', { className: 'ss-bkhint' }, t('backupHint')),
    React.createElement(
      'div',
      { className: 'ss-bkactions' },
      React.createElement('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: () => setOpen('export') }, t('backupExportButton')),
      React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => setOpen('restore') }, t('backupRestore')),
    ),
    info === null
      ? React.createElement(
          'div',
          { className: 'ss-bkbar pending', 'aria-busy': 'true' },
          React.createElement('span', { className: 'ss-bkdotline' }),
          React.createElement('span', { className: 'ss-bkskel w1' }),
          React.createElement('span', { className: 'ss-bkskel w2' }),
        )
      : info?.lastBackup
        ? React.createElement(
            'div',
            { className: 'ss-bkbar ok' },
            React.createElement('span', { className: 'ss-bkdotline' }),
            React.createElement(
              'span',
              null,
              t('backupLast').replace('{time}', new Date(info.lastBackup.mtime).toLocaleString()).replace('{size}', fmtBytes(info.lastBackup.size)),
            ),
            React.createElement('span', { className: 'ss-link', onClick: openFolder }, t('backupOpenFolder')),
          )
        : React.createElement(
            'div',
            { className: 'ss-bkbar warn' },
            React.createElement('span', { className: 'ss-bkdotline' }),
            React.createElement('span', null, t('backupNever')),
            React.createElement('span', { className: 'ss-link', onClick: () => setOpen('export') }, t('backupExportNow')),
          ),
    dialogs,
  );
}
