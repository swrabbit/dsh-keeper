/**
 * 基础控件：Switch、Toast、MenuSelect、Collapse。
 */
import { React } from '../core/react.js';
import { ChevronDownIcon, MenuCheckIcon } from './icons.js';
import { Tip } from './tip.js';
import { ACTION_NOTE_CHECK, ACTION_NOTE_ERROR, ACTION_NOTE_WARNING, syncToastAnchor } from './action-notes.js';

/** 开关入参：`title` 有值时外面套一层 Tip。 */
export interface SwitchProps {
  checked?: boolean;
  label?: string;
  disabled?: boolean;
  title?: unknown;
  onChange?: (next: boolean) => void;
}

/** 开关：回调收到的是取反后的值，禁用时走按钮原生禁用。 */
export function Switch(props: SwitchProps) {
  // 先取一份，避免闭包里对 props.onChange 的收窄失效。
  const onChange = props.onChange;
  const button = React.createElement(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': props.checked ? 'true' : 'false',
      'aria-label': props.label,
      className: 'ss-switch',
      disabled: props.disabled,
      onClick: onChange ? () => onChange(!props.checked) : undefined,
    },
    React.createElement('span', null),
  );
  if (!props.title) return button;
  return React.createElement(Tip, { text: props.title }, button);
}

/** 轻提示色调：成功绿勾、警告叹号、错误叉，与锚点气泡共用一套图标。 */
export type ToastTone = 'success' | 'warning' | 'error';

/** 一条轻提示的内容：文本、色调与可选撤销数据。 */
export interface ToastState {
  text?: unknown;
  tone?: ToastTone | null;
  undoValue?: unknown;
}

/** 退场淡出时长，与 `.ss-toast.is-hiding` 的过渡保持一致，播完再卸载。 */
const TOAST_HIDE_MS = 420;

/** 轻提示入参：`toast` 为 null 时播放退场动画，`undoLabel` 非空时右侧带撤销按钮。 */
export interface ToastProps {
  toast?: ToastState | null;
  undoLabel?: unknown;
  onAction?: () => void;
  onMouseEnter?: (event: unknown) => void;
  onMouseLeave?: (event: unknown) => void;
}

/** 顶部轻提示：入场与退场沿用锚点气泡的曲线，悬停与聚焦暂停计时。 */
export function Toast(props: ToastProps) {
  const [shown, setShown] = React.useState(null as ToastState | null);
  const hideTimer = React.useRef(0);
  const hasShown = React.useRef(false);
  React.useEffect(() => {
    const next = props.toast || null;
    if (next) {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = 0;
      hasShown.current = true;
      setShown(next);
      return undefined;
    }
    if (!hasShown.current) return undefined;
    hideTimer.current = setTimeout(() => {
      hasShown.current = false;
      hideTimer.current = 0;
      setShown(null);
    }, TOAST_HIDE_MS) as unknown as number;
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = 0;
    };
  }, [props.toast]);
  // 横向锚点跟着面板中心走：出现前先算一次，窗口缩放时跟着刷新。
  React.useLayoutEffect(() => {
    if (!shown) return undefined;
    syncToastAnchor();
    const onResize = () => syncToastAnchor();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [shown]);
  if (!shown) return null;
  const tone: ToastTone = shown.tone === 'warning' || shown.tone === 'error' ? shown.tone : 'success';
  const hiding = !props.toast;
  return React.createElement(
    'div',
    {
      className: 'ss-toast' + (hiding ? ' is-hiding' : ''),
      'data-tone': tone,
      role: tone === 'error' ? 'alert' : 'status',
      onMouseEnter: props.onMouseEnter,
      onMouseLeave: props.onMouseLeave,
      onFocus: props.onMouseEnter,
      onBlur: props.onMouseLeave,
    },
    React.createElement('span', {
      className: 'ss-toast-icon',
      'aria-hidden': 'true',
      dangerouslySetInnerHTML: {
        __html: tone === 'error' ? ACTION_NOTE_ERROR : tone === 'warning' ? ACTION_NOTE_WARNING : ACTION_NOTE_CHECK,
      },
    }),
    React.createElement('span', { className: 'ss-toast-text' }, shown.text),
    shown.undoValue
      ? React.createElement(
          'span',
          { className: 'ss-undoaction' },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-undobtn', onClick: props.onAction },
            props.undoLabel,
          ),
        )
      : null,
  );
}

/** 下拉选项：`id` 作为值与 React key，`label` 原样渲染。 */
export interface MenuOption {
  id: string | number;
  label?: unknown;
}

/** 下拉选择入参：`value` 与选项 id 严格相等才算选中。 */
export interface MenuSelectProps {
  options?: MenuOption[];
  value?: unknown;
  className?: string;
  ariaLabel?: string;
  onChange?: (id: string | number) => void;
}

/** 下拉选择：值不在选项里时退回第一项显示，Esc 关闭。 */
export function MenuSelect(props: MenuSelectProps) {
  const [open, setOpen] = React.useState(false);
  // 同 Switch：闭包里只认本地这一份，收窄才不会丢。
  const onPick = props.onChange;
  const options = Array.isArray(props.options) ? props.options : [];
  const current = options.find((option) => option.id === props.value) || options[0];
  React.useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);
  return React.createElement(
    'div',
    { className: 'ss-menuwrap ss-menuselect' + (props.className ? ' ' + props.className : '') },
    React.createElement(
      'button',
      {
        type: 'button',
        className: 'ss-menu-btn',
        'aria-haspopup': 'menu',
        'aria-expanded': open ? 'true' : 'false',
        'aria-label': props.ariaLabel || (current ? current.label : ''),
        onClick: () => setOpen((value: boolean) => !value),
      },
      current ? current.label : '',
      React.createElement(ChevronDownIcon, { size: 14, className: 'ss-menu-chevron' }),
    ),
    open
      ? React.createElement('div', { className: 'ss-menu-backdrop', onMouseDown: () => setOpen(false) })
      : null,
    open
      ? React.createElement(
          'div',
          { className: 'ss-menu ss-menuselectmenu', role: 'menu' },
          options.map((option) =>
            React.createElement(
              'button',
              {
                key: option.id,
                type: 'button',
                role: 'menuitemradio',
                'aria-checked': option.id === props.value ? 'true' : 'false',
                className: 'ss-menu-item',
                onClick: () => {
                  if (onPick) onPick(option.id);
                  setOpen(false);
                },
              },
              option.label,
              option.id === props.value
                ? React.createElement(MenuCheckIcon, { size: 14, className: 'ss-menu-check' })
                : null,
            ),
          ),
        )
      : null,
  );
}

/** 展开与收起的动画时长，动画结束后高度转成 `auto`。 */
export const COLLAPSE_ANIM_MS = 280;

/** 折叠面板入参。 */
export interface CollapseProps {
  open?: boolean;
  children?: unknown;
}

/** 折叠面板：首帧直接给终态高度，之后用两帧 rAF 保证每次都从 0 起动画。 */
export function Collapse(props: CollapseProps) {
  const open = props.open === true;
  const contentRef = React.useRef(null);
  const timerRef = React.useRef(0);
  const rafRef = React.useRef(0);
  const firstRef = React.useRef(true);
  const [height, setHeight] = React.useState(open ? 'auto' : 0);

  React.useEffect(() => {
    const content = contentRef.current;
    if (!content) return undefined;
    if (firstRef.current) {
      firstRef.current = false;
      setHeight(open ? 'auto' : 0);
      return undefined;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (open) {
      setHeight(0);
      // Two frames: the first commits the closed height, the second flips to the
      // measured height so the transition always starts from 0.
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = requestAnimationFrame(() => {
          setHeight(content.offsetHeight);
          timerRef.current = setTimeout(() => setHeight('auto'), COLLAPSE_ANIM_MS);
        });
      });
      return undefined;
    }
    setHeight(content.offsetHeight);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => setHeight(0));
    });
    return undefined;
  }, [open]);

  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  return React.createElement(
    'div',
    {
      className: 'ss-collapse',
      'aria-hidden': open ? undefined : 'true',
      style: {
        height: height === 'auto' ? 'auto' : `${height}px`,
        overflow: 'hidden',
        transition: `height ${COLLAPSE_ANIM_MS - 20}ms cubic-bezier(.2,0,0,1)`,
        pointerEvents: open ? undefined : 'none',
      },
    },
    React.createElement('div', { ref: contentRef }, props.children),
  );
}
