/**
 * 面板抽屉层：搜索抽屉、统计抽屉、拖拽宽度提示气泡。
 *
 * 抽屉外壳（遮罩、拖拽手柄、头部动作）原先是 MainPanel 返回树里的三段三元表达式，
 * 搬成组件后由外壳按开合状态挂载，内部只负责画结构。
 */
import { React } from '../core/react.js';
import { DRAWER_MAX_WIDTH, DRAWER_MIN_WIDTH } from '../state/prefs.js';
import { SearchBody } from '../views/sessions/sessions-search.js';
import { StatsTab } from '../views/stats/stats-tab.js';
import type { SearchBodyDeps } from '../views/sessions/sessions-search.js';
import type { StatsTabDeps } from '../views/stats/stats-tab.js';

/** 拖拽手柄定位用的矩形，只需要四个尺寸字段。 */
export interface DrawerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 拖拽提示气泡的指针位置。 */
export interface DrawerTipState {
  x: number;
  y: number;
}

/** 两个抽屉共用的外壳参数（遮罩、拖宽手柄、头部动作）。 */
export interface DrawerShellProps {
  t: (key: string) => string;
  open: boolean;
  closing: boolean;
  scrimStyle?: unknown;
  drawerStyle?: unknown;
  rect: DrawerRect | null;
  width: number;
  drawerWidth: number;
  defaultWidth: number;
  showDrawerTip: (event: PointerEvent) => void;
  moveDrawerTip: (event: PointerEvent) => void;
  hideDrawerTip: () => void;
  startDrawerResize: (event: PointerEvent, rect: DrawerRect) => void;
  resetDrawerWidth: () => void;
  onDrawerResizeKeyDown: (event: KeyboardEvent, rect: DrawerRect) => void;
}

/** 搜索抽屉入参：抽屉几何加内容搜索的状态与回调。 */
export interface SearchDrawerProps extends DrawerShellProps {
  closeSearch: () => void;
  body: SearchBodyDeps;
}

/** 统计抽屉入参：抽屉几何加统计筛选状态。 */
export interface StatsDrawerProps extends DrawerShellProps {
  closeStats: () => void;
  exportStatsCsv: () => void;
  body: StatsTabDeps;
}

/** 拖宽提示气泡入参：当前宽度与坐标。 */
export interface DrawerTipProps {
  tip?: DrawerTipState | null;
  text?: unknown;
}

/** 搜索抽屉：左侧遮罩 + 右侧可拖宽面板，正文交给 SearchBody。 */
export function SearchDrawer(props: SearchDrawerProps) {
  const {
    t,
    open,
    closing,
    scrimStyle,
    drawerStyle,
    rect,
    width,
    drawerWidth,
    defaultWidth,
    closeSearch,
    showDrawerTip,
    moveDrawerTip,
    hideDrawerTip,
    startDrawerResize,
    resetDrawerWidth,
    onDrawerResizeKeyDown,
    body,
  } = props;

  if (!(open || closing)) return null;

  return React.createElement(
    React.Fragment,
    null,
    React.createElement('div', {
      className: 'ss-drawerscrim' + (closing ? ' is-closing' : ''),
      style: scrimStyle || undefined,
      onClick: closeSearch,
    }),
    React.createElement(
      'aside',
      {
        className: 'ss-drawer' + (closing ? ' is-closing' : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('searchTitle'),
        style: drawerStyle || undefined,
      },
      rect
        ? React.createElement('div', {
            className: 'ss-drawerresize',
            role: 'separator',
            'aria-orientation': 'vertical',
            'aria-label': t('drawerResize'),
            onPointerEnter: showDrawerTip,
            onPointerMove: moveDrawerTip,
            onPointerLeave: hideDrawerTip,
            'aria-valuenow': width,
            'aria-valuemin': DRAWER_MIN_WIDTH,
            'aria-valuemax': Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, rect.width - 100)),
            tabIndex: 0,
            onPointerDown: (event: PointerEvent) => {
              hideDrawerTip();
              startDrawerResize(event, rect);
            },
            onDoubleClick: resetDrawerWidth,
            onKeyDown: (event: KeyboardEvent) => onDrawerResizeKeyDown(event, rect),
          })
        : null,
      React.createElement(
        'div',
        { className: 'ss-drawerhead' },
        React.createElement('h3', null, t('searchTitle')),
        React.createElement(
          'div',
          { className: 'ss-draweractions' },
          Math.round(drawerWidth) !== defaultWidth
            ? React.createElement(
                'button',
                { type: 'button', className: 'ss-btn quiet ss-icontextbtn ss-drawerreset', onClick: resetDrawerWidth },
                t('drawerResetWidth'),
              )
            : null,
          React.createElement(
            'button',
            { type: 'button', className: 'ss-btn quiet ss-iconbtn', 'aria-label': t('close'), onClick: closeSearch },
            React.createElement('span', { className: 'ss-drawerclose', 'aria-hidden': 'true' }, '×'),
          ),
        ),
      ),
      React.createElement('div', { className: 'ss-drawerbody' }, React.createElement(SearchBody, body)),
    ),
  );
}

/** 统计抽屉：结构与搜索抽屉一致，头部多一个「导出 CSV」。 */
export function StatsDrawer(props: StatsDrawerProps) {
  const {
    t,
    open,
    closing,
    scrimStyle,
    drawerStyle,
    rect,
    width,
    drawerWidth,
    defaultWidth,
    closeStats,
    exportStatsCsv,
    showDrawerTip,
    moveDrawerTip,
    hideDrawerTip,
    startDrawerResize,
    resetDrawerWidth,
    onDrawerResizeKeyDown,
    body,
  } = props;

  if (!(open || closing)) return null;

  return React.createElement(
    React.Fragment,
    null,
    React.createElement('div', {
      className: 'ss-drawerscrim' + (closing ? ' is-closing' : ''),
      style: scrimStyle || undefined,
      onClick: closeStats,
    }),
    React.createElement(
      'aside',
      {
        className: 'ss-drawer' + (closing ? ' is-closing' : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('tabStats'),
        style: drawerStyle || undefined,
      },
      rect
        ? React.createElement('div', {
            className: 'ss-drawerresize',
            role: 'separator',
            'aria-orientation': 'vertical',
            'aria-label': t('drawerResize'),
            onPointerEnter: showDrawerTip,
            onPointerMove: moveDrawerTip,
            onPointerLeave: hideDrawerTip,
            'aria-valuenow': width,
            'aria-valuemin': DRAWER_MIN_WIDTH,
            'aria-valuemax': Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, rect.width - 100)),
            tabIndex: 0,
            onPointerDown: (event: PointerEvent) => {
              hideDrawerTip();
              startDrawerResize(event, rect);
            },
            onDoubleClick: resetDrawerWidth,
            onKeyDown: (event: KeyboardEvent) => onDrawerResizeKeyDown(event, rect),
          })
        : null,
      React.createElement(
        'div',
        { className: 'ss-drawerhead' },
        React.createElement('h3', null, t('tabStats')),
        React.createElement(
          'div',
          { className: 'ss-draweractions' },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-btn quiet ss-icontextbtn', onClick: exportStatsCsv },
            t('statsExport'),
          ),
          Math.round(drawerWidth) !== defaultWidth
            ? React.createElement(
                'button',
                { type: 'button', className: 'ss-btn quiet ss-icontextbtn ss-drawerreset', onClick: resetDrawerWidth },
                t('drawerResetWidth'),
              )
            : null,
          React.createElement(
            'button',
            { type: 'button', className: 'ss-btn quiet ss-iconbtn', 'aria-label': t('close'), onClick: closeStats },
            React.createElement('span', { className: 'ss-drawerclose', 'aria-hidden': 'true' }, '×'),
          ),
        ),
      ),
      React.createElement('div', { className: 'ss-drawerbody' }, React.createElement(StatsTab, body)),
    ),
  );
}

/** 拖拽宽度时跟随指针的提示气泡。 */
export function DrawerTip(props: DrawerTipProps) {
  const { tip, text } = props;
  if (!tip) return null;

  return React.createElement(
    'div',
    {
      className: 'ss-drawertip',
      role: 'tooltip',
      style: {
        left: Math.min(tip.x + 14, Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 0) - 230)),
        top: tip.y + 18,
      },
    },
    text,
  );
}
