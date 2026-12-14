/**
 * 骨架屏、Logo、图标错误边界与更新提示条。
 */
import { React } from '../core/react.js';
import { PanelIcon } from './icons.js';
import { Tip } from './tip.js';

export function UpdateBanner(props) {
  const { t, rows, onClose, filtered, onShowAll } = props || {};
  const list = Array.isArray(rows) ? rows : [];
  const names = list.map((row) => row.name).join('、');
  const line = (filtered ? t('panelUpdatesShowing') : t('panelUpdatesBanner'))
    .replace('{n}', String(list.length))
    .replace('{names}', names);
  const tip = [
    t('panelUpdatesFound').replace('{n}', String(list.length)),
    ...list.map((row) => row.name + '  v' + String(row.current || '?') + ' → v' + String(row.latest || '?')),
    t('panelUpdatesManualHint'),
  ].join('\n');
  const bubble = React.createElement(
    'div',
    { className: 'ss-updatepopbody' },
    React.createElement('div', { className: 'ss-updatepophead' }, t('panelUpdatesFound').replace('{n}', String(list.length))),
    React.createElement(
      'div',
      { className: 'ss-updatepoplist' },
      list.map((row) =>
        React.createElement(
          'div',
          { key: row.key, className: 'ss-updatepoprow' },
          React.createElement('span', { className: 'ss-updatepopname' }, row.name),
          React.createElement(
            'span',
            { className: 'ss-updatepopvers' },
            'v' + String(row.current || '?') + ' → v' + String(row.latest || '?'),
          ),
        ),
      ),
    ),
    React.createElement('div', { className: 'ss-updatepophint' }, t('panelUpdatesManualHint')),
  );
  return React.createElement(
    Tip,
    { text: tip, bubbleClass: 'ss-updatepop', bubbleContent: bubble },
    React.createElement(
      'div',
      { className: 'ss-updatebanner' },
      React.createElement('span', { className: 'ss-updatebannertext' }, line),
      filtered && onShowAll
        ? React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-updatebannerlink',
              onClick: (event) => {
                event.stopPropagation();
                onShowAll();
              },
            },
            t('panelUpdatesShowAll'),
          )
        : null,
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-updateclose',
          title: t('close'),
          'aria-label': t('close'),
          onClick: (event) => {
            event.stopPropagation();
            if (onClose) onClose();
          },
        },
        '×',
      ),
    ),
  );
}
export let iconBoundary = null;
export function getIconBoundary() {
  if (!iconBoundary) {
    iconBoundary = class extends React.Component {
      constructor(inner) {
        super(inner);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch() {
        /* keep the management panel alive; the generic glyph replaces it */
      }
      render() {
        return this.state.failed ? this.props.fallback : this.props.children;
      }
    };
  }
  return iconBoundary;
}
export function Logo(props) {
  const size = Number(props?.size) || 34;
  return React.createElement(
    'span',
    {
      style: {
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.round(size * 0.28)}px`,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--dsw-alias-brand-primary)',
        flex: 'none',
      },
    },
    React.createElement(PanelIcon, { size: Math.round(size * 0.55) }),
  );
}
export function BootstrapSkeleton() {
  return React.createElement(
    'div',
    { className: 'ss-pane ss-pane-main ss-skeleton', 'aria-busy': 'true' },
    React.createElement(
      'div',
      { className: 'ss-skelmeta' },
      React.createElement('span', { className: 'ss-skel ss-skel-line', style: { width: 78 } }),
      React.createElement('span', { className: 'ss-skel ss-skel-line', style: { width: 44 } }),
    ),
    React.createElement('div', { className: 'ss-skel ss-skel-group' }),
    [0, 1, 2].map((index) =>
      React.createElement(
        'div',
        { key: index, className: 'ss-skelrow' },
        React.createElement('span', { className: 'ss-skel ss-skel-circle' }),
        React.createElement(
          'span',
          { className: 'ss-skellines' },
          React.createElement('span', {
            className: 'ss-skel ss-skel-line',
            style: { width: index === 1 ? '46%' : '58%' },
          }),
          React.createElement('span', {
            className: 'ss-skel ss-skel-line small',
            style: { width: '34%' },
          }),
        ),
      ),
    ),
  );
}
