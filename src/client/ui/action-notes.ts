/**
 * 锚点提示气泡：最多 3 条、自动避让与淡出。
 */
export const ACTION_NOTE_MAX = 3;
export const ACTION_NOTE_HEIGHT = 46;
export const ACTION_NOTE_GAP = 8;
export let actionNotes = [];
export const ACTION_NOTE_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7 5.5-5.6"/></svg>';
export const ACTION_NOTE_WARNING = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.4v5.4"/><path d="M12 16.4v.1"/></svg>';
export const ACTION_NOTE_ERROR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2l5.6 5.6"/><path d="M14.8 9.2l-5.6 5.6"/></svg>';
export function actionNoteAnchor(target) {
  let root = target && typeof target.closest === 'function' ? target.closest('.ss-settings') : null;
  if (!root && typeof document !== 'undefined') {
    root = document.querySelector('.ss-settings');
  }
  let base = root;
  // 插件页没有 .ss-settings 包裹层：以插件主页面根容器（.ss-root.ss-main）为锚点，
  // 即侧边栏右侧、标题栏下方的可视页面区域；入场从该区域顶边开始下移。
  if (!base && typeof document !== 'undefined') {
    base = document.querySelector('.ss-main') || document.querySelector('.ss-page.ss-page-main') || document.querySelector('.ss-page') || null;
  }
  if (root) {
    let node = root.parentElement;
    while (node && node !== document.body) {
      try {
        const style = window.getComputedStyle(node);
        if (/(auto|scroll)/.test(String(style.overflowY)) && node.scrollHeight > node.clientHeight + 2) {
          base = node;
          break;
        }
      } catch {
        /* ignore */
      }
      node = node.parentElement;
    }
  }
  const rect = base && typeof base.getBoundingClientRect === 'function' ? base.getBoundingClientRect() : null;
  // DSH 桌面端顶部有标题栏/菜单栏，轻提示的入场起点要算上这段高度，
  // 否则会从标题栏中间冒出来。入场动画本身再上移 20px，所以底线取 16 + 52。
  const titleBarInset = 52;
  if (!rect || rect.width <= 0) {
    return { left: window.innerWidth / 2, top: 16 + titleBarInset, mount: root || document.body };
  }
  // 设置页以设置面板正中为锚点；插件页以 .ss-main 可视区域正中为锚点，
  // 垂直先下移 20px，配合 transform -20px 让入场起点正好落在页面顶边。
  return { left: rect.left + rect.width / 2, top: Math.max(16 + titleBarInset, rect.top + 20), mount: root || document.body };
}
export function actionNoteBottomLimit() {
  if (typeof window === 'undefined' || !Number.isFinite(window.innerHeight)) return Infinity;
  return Math.max(16, window.innerHeight - ACTION_NOTE_HEIGHT - 16);
}
export function layoutActionNotes() {
  if (!actionNotes.length) return;
  const baseTop = Math.min(...actionNotes.map((item) => item.anchorTop));
  const bottomLimit = actionNoteBottomLimit();
  actionNotes.forEach((item, index) => {
    const top = Math.min(baseTop + index * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP), bottomLimit);
    item.el.style.top = `${top}px`;
  });
}
export function disposeActionNote(item) {
  if (!item) return;
  clearTimeout(item.timer);
  clearTimeout(item.fadeTimer);
  if (item.el && item.el.parentNode) item.el.remove();
  actionNotes = actionNotes.filter((entry) => entry !== item);
}
export function hideActionNote(item) {
  if (!item || item.hidden) return;
  item.hidden = true;
  clearTimeout(item.timer);
  clearTimeout(item.fadeTimer);
  item.el.classList.add('is-hiding');
  item.fadeTimer = setTimeout(() => {
    disposeActionNote(item);
    layoutActionNotes();
  }, 420);
}
export function showActionNote(target, text, tone) {
  if (typeof document === 'undefined' || !document.body) return;
  const level = tone === true ? 'error' : tone === 'warning' || tone === 'error' ? tone : 'success';
  const message = String(text ?? '');
  const duplicate = actionNotes.find((item) => !item.hidden && item.text === message && item.tone === level);
  if (duplicate) {
    clearTimeout(duplicate.timer);
    clearTimeout(duplicate.fadeTimer);
    duplicate.el.classList.remove('is-hiding');
    duplicate.timer = setTimeout(() => hideActionNote(duplicate), 3000);
    return;
  }
  while (actionNotes.length >= ACTION_NOTE_MAX) disposeActionNote(actionNotes[0]);
  const position = actionNoteAnchor(target);
  const baseTop = actionNotes.length ? Math.min(position.top, ...actionNotes.map((item) => item.anchorTop)) : position.top;
  const bottomLimit = actionNoteBottomLimit();
  const top = Math.min(baseTop + actionNotes.length * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP), bottomLimit);
  const el = document.createElement('div');
  el.className = 'ss-actionnote';
  const icon = document.createElement('span');
  icon.className = 'ss-actionnote-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = level === 'error' ? ACTION_NOTE_ERROR : level === 'warning' ? ACTION_NOTE_WARNING : ACTION_NOTE_CHECK;
  const textEl = document.createElement('span');
  textEl.className = 'ss-actionnote-text';
  textEl.textContent = message;
  el.appendChild(icon);
  el.appendChild(textEl);
  el.dataset.tone = level;
  el.setAttribute('role', level === 'error' ? 'alert' : 'status');
  el.style.left = `${position.left}px`;
  el.style.top = `${top}px`;
  (position.mount || document.body).appendChild(el);
  const item = { el, text: message, tone: level, anchorTop: position.top, timer: null, fadeTimer: null, hidden: false };
  actionNotes.push(item);
  layoutActionNotes();
  void el.offsetWidth;
  el.classList.add('show');
  item.timer = setTimeout(() => hideActionNote(item), 3000);
}
