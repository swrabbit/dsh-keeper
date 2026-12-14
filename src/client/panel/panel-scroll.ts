/**
 * 面板滚动与「回到顶部」。
 *
 * 主面板有两类滚动容器：插件标签用的是 `.ss-panelswrap`，其他标签用的是 `.ss-tabscroll`。
 * 这里统一处理「滚动超过阈值就显示回顶按钮」以及「点按钮平滑回顶」两件事。
 */
import { React } from '../core/react.js';

/** 滚动超过该距离（px）后显示「回到顶部」按钮。 */
export const BACK_TO_TOP_THRESHOLD = 480;

/** 把给定滚动容器滚回顶部；容器不支持 scrollTo 时退化为直接改 scrollTop。 */
export function scrollNodeToTop(node: any): void {
  if (!node) return;
  if (typeof node.scrollTo === 'function') node.scrollTo({ top: 0, behavior: 'smooth' });
  else node.scrollTop = 0;
}

/**
 * 「回到顶部」按钮的状态与行为。
 *
 * @param getNode 按当前标签返回需要滚动的容器，调用时机为点击按钮时
 * @returns show 是否显示按钮；handleScroll 容器的 onScroll；backToTop 回顶；
 *          reset 切换标签时把按钮收起
 */
export function useBackToTop(getNode: () => any): {
  show: boolean;
  handleScroll: (event: any) => void;
  backToTop: () => void;
  reset: () => void;
} {
  const [show, setShow] = React.useState(false);

  const handleScroll = (event: any) => {
    const top = event && event.currentTarget ? event.currentTarget.scrollTop : 0;
    const next = top > BACK_TO_TOP_THRESHOLD;
    if (next !== show) setShow(next);
  };

  const backToTop = () => scrollNodeToTop(getNode());

  const reset = () => setShow(false);

  return { show, handleScroll, backToTop, reset };
}
