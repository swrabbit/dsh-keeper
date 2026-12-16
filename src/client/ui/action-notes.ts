/**
 * 锚点提示气泡：最多 3 条、自动避让与淡出。
 */

/** 同屏气泡上限，超出时最早的先被销毁。 */
export const ACTION_NOTE_MAX = 3;

/** 单条气泡高度，用于堆叠排位。 */
export const ACTION_NOTE_HEIGHT = 46;

/** 相邻气泡的垂直间距。 */
export const ACTION_NOTE_GAP = 8;

/** 气泡色调：成功 / 警告 / 错误。 */
export type ActionNoteTone = 'success' | 'warning' | 'error';

/** 一条在屏气泡的运行时状态。 */
export interface ActionNoteItem {
  el: HTMLDivElement;
  text: string;
  tone: ActionNoteTone;
  anchorTop: number;
  timer: ReturnType<typeof setTimeout> | null;
  fadeTimer: ReturnType<typeof setTimeout> | null;
  hidden: boolean;
}

/** 气泡落位结果：`mount` 是挂载父节点。 */
export interface ActionNotePosition {
  left: number;
  top: number;
  mount: Element;
}

/** 在屏气泡，按入队顺序排列，第 0 条最先被挤掉。 */
export let actionNotes: ActionNoteItem[] = [];

/** 成功态勾选图标。 */
export const ACTION_NOTE_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7 5.5-5.6"/></svg>';

/** 警告态叹号图标。 */
export const ACTION_NOTE_WARNING = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.4v5.4"/><path d="M12 16.4v.1"/></svg>';

/** 错误态叉号图标。 */
export const ACTION_NOTE_ERROR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2l5.6 5.6"/><path d="M14.8 9.2l-5.6 5.6"/></svg>';

/** 算气泡锚点：优先设置面板，其次插件主容器，再找可滚动祖先，最后回落窗口正中。 */
export function actionNoteAnchor(target?: Element | null): ActionNotePosition {
  let root: Element | null =
    target && typeof target.closest === 'function' ? target.closest('.ss-settings') : null;
  if (!root && typeof document !== 'undefined') {
    root = document.querySelector('.ss-settings');
  }
  let base: Element | null = root;
  // 插件页没有 .ss-settings 包裹层：以插件主页面根容器（.ss-root.ss-main）为锚点，
  // 即侧边栏右侧、标题栏下方的可视页面区域；入场从该区域顶边开始下移。
  if (!base && typeof document !== 'undefined') {
    base = document.querySelector('.ss-main') || document.querySelector('.ss-page.ss-page-main') || document.querySelector('.ss-page') || null;
  }
  if (root) {
    let node: Element | null = root.parentElement;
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

/** 堆叠下边界，避免压到窗口底边；拿不到窗口高度时不设限。 */
export function actionNoteBottomLimit() {
  if (typeof window === 'undefined' || !Number.isFinite(window.innerHeight)) return Infinity;
  return Math.max(16, window.innerHeight - ACTION_NOTE_HEIGHT - 16);
}

/** 写 `--ss-toast-left`：顶部轻提示横向对齐到当前面板正中，与锚点气泡共用一套锚点。 */
export function syncToastAnchor(): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const { left } = actionNoteAnchor(null);
  document.documentElement.style.setProperty('--ss-toast-left', `${Math.round(left)}px`);
}

/** 写 `--ss-note-offset`：在屏气泡占掉几行，顶部轻提示据此整体下移让位。 */
function syncNoteOffset(): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const px = actionNotes.length ? `${actionNotes.length * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP)}px` : '0px';
  document.documentElement.style.setProperty('--ss-note-offset', px);
}

/** 按锚点从高到低排开，越过下边界的压在边界上。 */
export function layoutActionNotes() {
  syncNoteOffset();
  if (!actionNotes.length) return;
  const baseTop = Math.min(...actionNotes.map((item) => item.anchorTop));
  const bottomLimit = actionNoteBottomLimit();
  actionNotes.forEach((item, index) => {
    const top = Math.min(baseTop + index * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP), bottomLimit);
    item.el.style.top = `${top}px`;
  });
}

/** 定时器句柄：`null` 表示未排。 */
type NoteTimer = ReturnType<typeof setTimeout> | null;

function clearNoteTimer(timer: NoteTimer): void {
  if (timer !== null) clearTimeout(timer);
}

/** 销毁一条气泡：清定时器、摘节点、移出列表。 */
export function disposeActionNote(item?: ActionNoteItem | null): void {
  if (!item) return;
  clearNoteTimer(item.timer);
  clearNoteTimer(item.fadeTimer);
  if (item.el && item.el.parentNode) item.el.remove();
  actionNotes = actionNotes.filter((entry) => entry !== item);
}

/** 淡出后延时销毁；已隐藏的再调用直接返回。 */
export function hideActionNote(item?: ActionNoteItem | null): void {
  if (!item || item.hidden) return;
  item.hidden = true;
  clearNoteTimer(item.timer);
  clearNoteTimer(item.fadeTimer);
  item.el.classList.add('is-hiding');
  item.fadeTimer = setTimeout(() => {
    disposeActionNote(item);
    layoutActionNotes();
  }, 420);
}

/** 弹出一条气泡：同文案同色调只续命不重建，超过上限先挤掉最早的一条。 */
export function showActionNote(target?: Element | null, text?: unknown, tone?: ActionNoteTone | null): void {
  if (typeof document === 'undefined' || !document.body) return;
  const level: ActionNoteTone = tone === 'warning' || tone === 'error' ? tone : 'success';
  const message = String(text ?? '');
  const duplicate = actionNotes.find((item) => !item.hidden && item.text === message && item.tone === level);
  if (duplicate) {
    clearNoteTimer(duplicate.timer);
    clearNoteTimer(duplicate.fadeTimer);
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
  const item: ActionNoteItem = { el, text: message, tone: level, anchorTop: position.top, timer: null, fadeTimer: null, hidden: false };
  actionNotes.push(item);
  layoutActionNotes();
  void el.offsetWidth;
  el.classList.add('show');
  item.timer = setTimeout(() => hideActionNote(item), 3000);
}
