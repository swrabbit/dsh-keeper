import { React } from '../core/react.js';
import { PanelIcon } from '../ui/icons.js';
import { notifyMarker, readNotifyLog } from '../views/notify/notify-policy.js';
import { getIconBoundary } from '../ui/skeleton.js';

/**
 * Sidebar launcher: the panel mark plus a small unread dot. `sidebar.panellist`
 * has no badge channel, so the dot is drawn inside our own icon component.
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
    window.addEventListener('dsh-keeper:notify-log', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('dsh-keeper:notify-log', sync);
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
 * Renders another sidebar entry's own glyph from its stored Slot entry: the
 * icon component is the exact function the sidebar itself renders with
 * {size, active}. A local boundary keeps one bad glyph from blanking the page.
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
