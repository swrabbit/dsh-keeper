import { React } from '../core/react.js';
import { PanelIcon } from '../ui/icons.js';
import { notifyMarker, readNotifyLog } from '../views/notify/notify-policy.js';
import { getIconBoundary } from '../ui/skeleton.js';

/**
* 侧栏启动项：面板图标加一个小红点。`sidebar.panellist` 没有徽标通道，
* 所以红点画在自己的图标组件里。
*/
export interface SidebarLauncherProps {
  size?: number | string;
  t?: (key: string) => string;
  active?: boolean;
}

/** 侧栏启动器：面板标识加未读小圆点（宿主的 panellist 没有角标通道，所以画在自己的图标里）。 */
export function SidebarLauncher(props: SidebarLauncherProps) {
  const size = Number(props?.size) || 16;
  const t = props?.t;
  const [marker, setMarker] = React.useState(() => notifyMarker(readNotifyLog()));
  React.useEffect(() => {
    const sync = () => setMarker(notifyMarker(readNotifyLog()));
    sync();
    window.addEventListener('dsh-omni-keeper:notify-log', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('dsh-omni-keeper:notify-log', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const label = typeof t === 'function' ? t('unreadDotAria') : 'Unread notifications';
  return React.createElement(
    'span',
    { className: 'ss-launcherwrap', style: { width: size, height: size } },
    React.createElement(PanelIcon, { size, active: Boolean(props?.active) }),
    marker.count > 0
      ? React.createElement('span', {
          className: 'ss-dot ss-launcherdot',
          'data-state': marker.state,
          role: 'status',
          'aria-label': label,
          title: label,
        })
      : null,
  );
}

/**
* 用另一个侧栏入口的 Slot 记录渲染它自己的图标：图标组件就是侧栏本身
* 以 {size, active} 渲染的那个函数。这里加一层局部兜底，单个坏图标不会
* 让整页空白。
*/
export interface PanelGlyphProps {
  size?: number | string;
  component?: unknown;
}

/** 渲染另一个侧栏入口的图标；组件不可用或渲染出错时退回面板图标。 */
export function PanelGlyph(props: PanelGlyphProps) {
  const size = Number(props?.size) || 16;
  const component = props?.component;
  const fallback = React.createElement(PanelIcon, { size });
  const renderable =
    typeof component === 'function' ||
    (component !== null &&
      typeof component === 'object' &&
      Boolean((component as { $$typeof?: unknown }).$$typeof));
  if (!renderable) return fallback;
  const Boundary = getIconBoundary();
  return React.createElement(Boundary, { fallback }, React.createElement(component, { size, active: false }));
}
