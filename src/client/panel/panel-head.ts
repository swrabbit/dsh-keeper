/**
 * 面板头部：标题区、右侧状态徽标与设置入口、隐藏入口提示条、标签栏。
 *
 * 原先是 MainPanel 返回树最外层的一段布局；搬成组件后只吃展示所需的数据与回调。
 */
import { React } from '../core/react.js';
import { cx } from '../core/format.js';
import { GearIcon } from '../ui/icons.js';
import { Logo } from '../ui/skeleton.js';

/** 头部标签：id、文案与角标。 */
export interface PanelHeadTab {
  id: string;
  label?: unknown;
}

/** 迁移提示的数据与动作：由 `useMigration` 提供。 */
export interface MigrationNoticeProps {
  view: { status: string; step: string; error: string } | null;
  busy: boolean;
  dismissed: boolean;
  start: () => void;
  dismiss: () => void;
}

/** 迁移步骤到文案键的映射；未知步骤直接显示原始值。 */
const MIGRATION_STEP_KEY: Record<string, string> = {
  copy: 'migrationStepCopy',
  install: 'migrationStepInstall',
  disable: 'migrationStepDisable',
  marker: 'migrationStepMarker',
  restart: 'migrationStepRestart',
};

/** 顶部迁移提示条：待迁移、迁移中、失败三种状态共用一条。 */
function MigrationNotice(props: { t: (key: string) => string; migration: MigrationNoticeProps }) {
  const { t, migration } = props;
  const { view, busy, dismissed, start, dismiss } = migration;
  if (!view || dismissed) return null;
  const stepKey = MIGRATION_STEP_KEY[view.step];
  const stepLabel = stepKey ? t(stepKey) : view.step;
  const message =
    view.status === 'running'
      ? t('migrationRunning').replace('{step}', stepLabel)
      : view.status === 'failed'
        ? t('migrationFailed').replace('{message}', view.error || '')
        : view.status === 'done'
          ? ''
          : t('migrationBody');
  const actions =
    view.status === 'running'
      ? null
      : view.status === 'done'
        ? React.createElement(
            'span',
            { className: 'ss-banner-actions' },
            React.createElement('button', { type: 'button', className: 'ss-btn', onClick: dismiss }, t('close')),
          )
        : React.createElement(
            'span',
            { className: 'ss-banner-actions' },
            React.createElement(
              'button',
              { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: start },
              view.status === 'failed' ? t('migrationRetry') : t('migrationStart'),
            ),
            React.createElement('button', { type: 'button', className: 'ss-btn', onClick: dismiss }, t('migrationLater')),
          );
  return React.createElement(
    'div',
    { className: 'ss-banner ss-banner-migration' },
    React.createElement(
      'span',
      null,
      React.createElement('strong', null, view.status === 'done' ? t('migrationDone') : t('migrationTitle')),
      message ? ` ${message}` : '',
    ),
    actions,
  );
}

/** 头部入参：标题、状态徽标、设置入口与标签栏数据。 */
export interface PanelHeadProps {
  t: (key: string) => string;
  runningCount: number;
  busy: boolean;
  openSettings: () => void;
  hidden: Set<string>;
  panelId: string;
  saveHidden: (next: Set<string>) => void;
  tabs: PanelHeadTab[];
  tab: string;
  setTab: (id: string) => void;
  hideRowPreview: () => void;
  resetBackTop: () => void;
  /** 迁移提示：不传或传 null 时不显示。 */
  migration?: MigrationNoticeProps | null;
}

/** 面板头部：标题区、右侧徽标与设置入口、隐藏入口提示条、标签栏。 */
export function PanelHead(props: PanelHeadProps) {
  const {
    t,
    runningCount,
    busy,
    openSettings,
    hidden,
    panelId,
    saveHidden,
    tabs,
    tab,
    setTab,
    hideRowPreview,
    resetBackTop,
    migration,
  } = props;

  return React.createElement(
    React.Fragment,
    null,
    React.createElement(
      'div',
      { className: 'ss-head' },
      React.createElement(
        'div',
        { className: 'ss-headmain' },
        React.createElement(Logo, { size: 36 }),
        React.createElement(
          'div',
          null,
          React.createElement('h1', { className: 'ss-title' }, t('mainTitle')),
          React.createElement('div', { className: 'ss-sub' }, t('mainSubtitle')),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-headside' },
        React.createElement(
          'div',
          { className: 'ss-actions' },
          runningCount > 0 ? React.createElement('span', { className: 'ss-badge running' }, `${t('running')} ${runningCount}`) : null,
          busy ? React.createElement('span', { className: 'ss-badge' }, t('busy')) : null,
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            className: 'ss-iconbtn',
            'aria-label': t('settingsHint'),
            onClick: openSettings,
          },
          React.createElement(GearIcon, { size: 16 }),
        ),
      ),
    ),
    migration ? React.createElement(MigrationNotice, { t, migration }) : null,
    hidden.has(panelId)
      ? React.createElement(
          'div',
          { className: 'ss-banner' },
          React.createElement('span', null, t('entryHidden')),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn',
              onClick: () => {
                const next = new Set(hidden);
                next.delete(panelId);
                saveHidden(next);
              },
            },
            t('showEntry'),
          ),
        )
      : null,
    React.createElement(
      'div',
      { className: 'ss-tabs', role: 'tablist' },
      tabs.map((item) =>
        React.createElement(
          'button',
          {
            key: item.id,
            type: 'button',
            role: 'tab',
            'aria-selected': tab === item.id ? 'true' : 'false',
            className: cx('ss-tab', tab === item.id && 'active'),
            onClick: () => {
              hideRowPreview();
              setTab(item.id);
              resetBackTop();
            },
          },
          item.label,
        ),
      ),
    ),
  );
}
