/**
 * 全局轻提示：全站唯一的浮层提示节点，固定在页面顶部居中。
 * 快速跳转与宿主通知共用同一个节点，重复调用只换文案并重置计时，不叠堆。
 */
import { ACTION_NOTE_CHECK, ACTION_NOTE_ERROR, ACTION_NOTE_WARNING, syncToastAnchor } from './action-notes.js';
import type { ToastTone } from './primitives.js';

/** 节点 id，与 `styles/index.css` 的 `.ss-global-toast` 对应。 */
const TOAST_ID = 'ss-global-toast';

/** 停留时长：与收敛前两处调用点保持逐项一致。 */
const TOAST_VISIBLE_MS = 4600;

/** 按色调挑图标，与锚点气泡、`Toast` 组件同源。 */
function toneIcon(tone: ToastTone): string {
  return tone === 'error' ? ACTION_NOTE_ERROR : tone === 'warning' ? ACTION_NOTE_WARNING : ACTION_NOTE_CHECK;
}

/**
 * 弹一条全局轻提示：节点缺失时现建，重复调用只续命。
 * 空文案直接忽略；DOM 异常属提示增强失败，不打断调用方主流程。
 */
export function showGlobalToast(text?: unknown, tone?: ToastTone | null): void {
  const value = String(text ?? '').trim();
  if (!value) return;
  if (typeof document === 'undefined' || !document.body) return;
  const level: ToastTone = tone === 'warning' || tone === 'error' ? tone : 'success';
  try {
    syncToastAnchor();
    let node = document.getElementById(TOAST_ID);
    if (!node) {
      node = document.createElement('div');
      node.id = TOAST_ID;
      node.className = 'ss-global-toast';
      const icon = document.createElement('span');
      icon.className = 'ss-global-toast-icon';
      icon.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'ss-global-toast-text';
      node.appendChild(icon);
      node.appendChild(label);
      document.body.appendChild(node);
    }
    const icon = node.querySelector<HTMLElement>('.ss-global-toast-icon');
    const label = node.querySelector<HTMLElement>('.ss-global-toast-text');
    if (!icon || !label) return;
    node.dataset.tone = level;
    node.setAttribute('role', level === 'error' ? 'alert' : 'status');
    icon.innerHTML = toneIcon(level);
    label.textContent = value;
    node.classList.add('ss-global-toast-open');
    clearTimeout(node.__ssTimer);
    node.__ssTimer = setTimeout(() => {
      node.classList.remove('ss-global-toast-open');
    }, TOAST_VISIBLE_MS);
  } catch {
    /* 提示是增强项，失败时静默 */
  }
}
