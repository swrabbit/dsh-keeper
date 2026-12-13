/**
 * 悬浮提示：Tip 组件与锚点/指针两种定位算法。
 */
import { React } from '../core/react.js';

export const TIP_DELAY = 400;
export const TIP_GAP = 10;
export function computeTipLayout(anchorRect, bubble) {
  const width = (bubble && bubble.offsetWidth) || 0;
  const height = (bubble && bubble.offsetHeight) || 0;
  const viewportWidth = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const viewportHeight = (typeof window !== 'undefined' && window.innerHeight) || 0;
  const anchorX = anchorRect ? anchorRect.left + anchorRect.width / 2 : 0;
  let left = anchorX - width / 2;
  left = Math.max(8, Math.min(left, Math.max(8, viewportWidth - width - 8)));
  let side = 'top';
  let top = anchorRect ? anchorRect.top - height - TIP_GAP : 0;
  if (top < 8) {
    side = 'bottom';
    top = anchorRect ? anchorRect.bottom + 10 : 0;
  }
  top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
  return { left: Math.round(left), top: Math.round(top), side };
}
export function computePointerTipLayout(pointer, bubble) {
  const width = (bubble && bubble.offsetWidth) || 0;
  const height = (bubble && bubble.offsetHeight) || 0;
  const viewportWidth = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const viewportHeight = (typeof window !== 'undefined' && window.innerHeight) || 0;
  let left = (pointer && pointer.x ? pointer.x : 0) - width / 2;
  left = Math.max(8, Math.min(left, Math.max(8, viewportWidth - width - 8)));
  let side = 'top';
  let top = (pointer && pointer.y ? pointer.y : 0) - height - TIP_GAP;
  if (top < 8) {
    side = 'bottom';
    top = (pointer && pointer.y ? pointer.y : 0) + TIP_GAP;
  }
  top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
  return { left: Math.round(left), top: Math.round(top), side };
}
export function Tip(props) {
  const text = props && props.text;
  const children = props && props.children;
  const delay = Number(props && props.delay) || TIP_DELAY;
  const muted = Boolean(props && props.muted);
  const [open, setOpen] = React.useState(false);
  const [layout, setLayout] = React.useState(null);
  const bubbleRef = React.useRef(null);
  const anchorRef = React.useRef(null);
  const pointerRef = React.useRef(null);
  const timerRef = React.useRef(null);

  const hide = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
    setLayout(null);
  }, []);

  const show = React.useCallback(
    (event) => {
      const target = event && event.currentTarget;
      if (!text || !target) return;
      if (props && props.overflowOnly && target.scrollWidth <= target.clientWidth + 1) return;
      anchorRef.current = target;
      if (props && props.followPointer && event && typeof event.clientX === 'number') {
        pointerRef.current = { x: event.clientX, y: event.clientY };
      }
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setOpen(true);
      }, delay);
    },
    [delay, text, props],
  );

  const followPointer = React.useCallback(
    (event) => {
      if (!event || typeof event.clientX !== 'number') return;
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (timerRef.current) clearTimeout(timerRef.current);
      if (open) {
        setOpen(false);
        setLayout(null);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setOpen(true);
      }, delay);
    },
    [delay, open],
  );

  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  React.useEffect(() => {
    if (muted) hide();
  }, [muted, hide]);

  React.useLayoutEffect(() => {
    if (!open) return undefined;
    const anchor = anchorRef.current;
    const bubble = bubbleRef.current;
    if (!bubble) return undefined;
    if (props && props.followPointer && pointerRef.current) {
      setLayout(computePointerTipLayout(pointerRef.current, bubble));
      return undefined;
    }
    if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return undefined;
    setLayout(computeTipLayout(anchor.getBoundingClientRect(), bubble));
    return undefined;
  }, [open, text, props]);

  if (muted) return children;
  if (!text) return children;

  const anchorPrimitive = React.cloneElement(children, {
    'data-tip': text,
    onMouseEnter: show,
    onMouseMove: props && props.followPointer ? followPointer : undefined,
    onMouseLeave: hide,
    onFocus: (event) => {
      const node = event && event.currentTarget;
      if (node && node.dataset && node.dataset.tipSilent === 'true') return;
      if (node && typeof node.matches === 'function' && !node.matches(':focus-visible')) return;
      show(event);
    },
    onBlur: hide,
  });

  if (!open) return anchorPrimitive;

  return React.createElement(
    React.Fragment,
    null,
    anchorPrimitive,
    React.createElement(
      'div',
      {
        ref: bubbleRef,
        className: ['ss-tip', props && props.bubbleClass].filter(Boolean).join(' '),
        role: 'tooltip',
        'data-side': layout ? layout.side : 'top',
        style: layout
          ? { left: layout.left + 'px', top: layout.top + 'px' }
          : { left: '0px', top: '0px', visibility: 'hidden' },
      },
      (props && props.bubbleContent) || text,
    ),
  );
}
