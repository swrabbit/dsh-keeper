/**
 * 基础控件：Switch、Toast、MenuSelect、Collapse。
 */
import { React } from '../core/react.js';
import { ChevronDownIcon, MenuCheckIcon } from './icons.js';
import { Tip } from './tip.js';

export function Switch(props) {
  const button = React.createElement(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': props.checked ? 'true' : 'false',
      'aria-label': props.label,
      className: 'ss-switch',
      disabled: props.disabled,
      onClick: props.onChange ? () => props.onChange(!props.checked) : undefined,
    },
    React.createElement('span', null),
  );
  if (!props.title) return button;
  return React.createElement(Tip, { text: props.title }, button);
}
export function Toast(props) {
  return React.createElement(
    'div',
    {
      className: 'ss-toast',
      role: 'status',
      onMouseEnter: props.onMouseEnter,
      onMouseLeave: props.onMouseLeave,
      onFocus: props.onMouseEnter,
      onBlur: props.onMouseLeave,
    },
    React.createElement('span', null, props.text),
    props.actionLabel
      ? React.createElement(
          'span',
          { className: 'ss-undoaction' },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-undobtn', onClick: props.onAction },
            props.actionLabel,
          ),
        )
      : null,
  );
}
export function MenuSelect(props) {
  const [open, setOpen] = React.useState(false);
  const options = Array.isArray(props.options) ? props.options : [];
  const current = options.find((option) => option.id === props.value) || options[0];
  React.useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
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
        onClick: () => setOpen((value) => !value),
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
                  if (props.onChange) props.onChange(option.id);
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
export const COLLAPSE_ANIM_MS = 280;
export function Collapse(props) {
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
