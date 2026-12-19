/**
 * 悬浮提示：Tip 组件与锚点/指针两种定位算法。
 */
import { React } from '../core/react.js';

/** 悬停多久才弹出，单位毫秒。 */
export const TIP_DELAY = 400;

/** 气泡与锚点的间距。 */
export const TIP_GAP = 10;

/** 气泡落位结果：`side` 表示贴在上方还是下方。 */
export interface TipLayout {
  left: number;
  top: number;
  side: 'top' | 'bottom';
}

/** 锚点矩形：DOM 的 `DOMRect` 直接满足。 */
export interface TipAnchorRect {
  left: number;
  width: number;
  top: number;
  bottom: number;
}

/** 气泡节点只需 offset 尺寸。 */
export interface TipBubble {
  offsetWidth: number;
  offsetHeight: number;
}

/** Tip 组件入参；`text` / `children` 原样透传，不做类型假设。 */
export interface TipProps {
  text?: unknown;
  children?: unknown;
  delay?: unknown;
  muted?: unknown;
  overflowOnly?: boolean;
  followPointer?: boolean;
  bubbleClass?: string;
  bubbleContent?: unknown;
  /** 强制气泡朝向；顶部的工具条按钮传 `bottom`，避免气泡顶到窗口标题区。 */
  side?: 'top' | 'bottom';
}

/** Tip 只读「当前目标」与指针坐标，DOM 的 MouseEvent / FocusEvent 都满足。 */
interface TipEventLike {
  currentTarget?: (Element & { dataset?: Record<string, string | undefined> }) | null;
  clientX?: number;
  clientY?: number;
}

/** 按锚点矩形定位：默认贴上方，顶部放不下翻到下方，左右夹在视口内；`forceSide` 可强制朝向。 */
export function computeTipLayout(
  anchorRect: TipAnchorRect | null | undefined,
  bubble: TipBubble | null | undefined,
  forceSide?: 'top' | 'bottom',
): TipLayout {
  const width = (bubble && bubble.offsetWidth) || 0;
  const height = (bubble && bubble.offsetHeight) || 0;
  const viewportWidth = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const viewportHeight = (typeof window !== 'undefined' && window.innerHeight) || 0;
  const anchorX = anchorRect ? anchorRect.left + anchorRect.width / 2 : 0;
  let left = anchorX - width / 2;
  left = Math.max(8, Math.min(left, Math.max(8, viewportWidth - width - 8)));
  let side: 'top' | 'bottom' = forceSide === 'bottom' ? 'bottom' : 'top';
  let top = anchorRect ? anchorRect.top - height - TIP_GAP : 0;
  if (side === 'bottom' || top < 8) {
    side = 'bottom';
    top = anchorRect ? anchorRect.bottom + TIP_GAP : 0;
  }
  top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
  return { left: Math.round(left), top: Math.round(top), side };
}

/** 按指针坐标定位：规则同上，只把锚点换成鼠标位置。 */
export function computePointerTipLayout(
  pointer: { x?: number; y?: number } | null | undefined,
  bubble: TipBubble | null | undefined,
): TipLayout {
  const width = (bubble && bubble.offsetWidth) || 0;
  const height = (bubble && bubble.offsetHeight) || 0;
  const viewportWidth = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const viewportHeight = (typeof window !== 'undefined' && window.innerHeight) || 0;
  let left = (pointer && pointer.x ? pointer.x : 0) - width / 2;
  left = Math.max(8, Math.min(left, Math.max(8, viewportWidth - width - 8)));
  let side: 'top' | 'bottom' = 'top';
  let top = (pointer && pointer.y ? pointer.y : 0) - height - TIP_GAP;
  if (top < 8) {
    side = 'bottom';
    top = (pointer && pointer.y ? pointer.y : 0) + TIP_GAP;
  }
  top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
  return { left: Math.round(left), top: Math.round(top), side };
}

/** 悬浮提示：延迟弹出；`overflowOnly` 只在文字被截断时弹，`followPointer` 跟着鼠标走，`muted` 直接透传子节点。 */
export function Tip(props?: TipProps) {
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
    (event: TipEventLike) => {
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
    (event: TipEventLike) => {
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
    setLayout(computeTipLayout(anchor.getBoundingClientRect(), bubble, props && props.side));
    return undefined;
  }, [open, text, props]);

  if (muted) return children;
  if (!text) return children;

  const anchorPrimitive = React.cloneElement(children, {
    'data-tip': text,
    onMouseEnter: show,
    onMouseMove: props && props.followPointer ? followPointer : undefined,
    onMouseLeave: hide,
    onFocus: (event: TipEventLike) => {
      const node = event && event.currentTarget;
      if (node && node.dataset?.tipSilent === 'true') return;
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
