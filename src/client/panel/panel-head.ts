/**
 * 面板头部：标题区、右侧状态徽标与设置入口、隐藏入口提示条、标签栏。
 *
 * 原先是 MainPanel 返回树最外层的一段布局；搬成组件后只吃展示所需的数据与回调。
 */
import { React } from '../core/react.js';
import { cx } from '../core/format.js';
import { BackupIcon, GearIcon } from '../ui/icons.js';
import { Logo } from '../ui/skeleton.js';
import { Tip } from '../ui/tip.js';

/** 头部标签：id、文案与角标。 */
export interface PanelHeadTab {
  id: string;
  label?: unknown;
}

/** 头部入参：标题、状态徽标、设置入口与标签栏数据。 */
export interface PanelHeadProps {
  t: (key: string) => string;
  runningCount: number;
  busy: boolean;
  openSettings: () => void;
  openBackup: () => void;
  hidden: Set<string>;
  panelId: string;
  saveHidden: (next: Set<string>) => void;
  tabs: PanelHeadTab[];
  tab: string;
  setTab: (id: string) => void;
  hideRowPreview: () => void;
  resetBackTop: () => void;
}

/** 面板头部：标题区、右侧徽标与设置入口、隐藏入口提示条、标签栏。 */
export function PanelHead(props: PanelHeadProps) {
  const {
    t,
    runningCount,
    busy,
    openSettings,
    openBackup,
    hidden,
    panelId,
    saveHidden,
    tabs,
    tab,
    setTab,
    hideRowPreview,
    resetBackTop,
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
          Tip,
          { text: t('backupTitle'), side: 'bottom' },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-iconbtn',
              'aria-label': t('backupTitle'),
              onClick: openBackup,
            },
            React.createElement(BackupIcon, { size: 16 }),
          ),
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
