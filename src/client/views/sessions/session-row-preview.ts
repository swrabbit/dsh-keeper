/**
 * 会话行悬停预览：一个全局复用的 tooltip 节点，按指针位置定位，窄屏时改为锚定在行下方。
 * 原来是 client.js 里的模块级函数，搬到 views/sessions 后只由 panel 通过 props 传给 SessionsTab。
 */
import { fmtBytes, fmtStamp } from '../../core/format.js';

/* ------------------------------------------------ session row hover preview */

const ROW_PREVIEW_DELAY = 400;
let rowPreviewEl = null;
let rowPreviewTimer = 0;
let rowPreviewPointer = { x: 0, y: 0 };
let rowPreviewRow = null;
let rowPreviewSession = null;
let rowPreviewGroup = '';

function ensureRowPreviewEl() {
  if (rowPreviewEl && typeof document !== 'undefined' && document.body && document.body.contains(rowPreviewEl)) return rowPreviewEl;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.className = 'ss-rowpreview';
  el.setAttribute('role', 'tooltip');
  el.style.visibility = 'hidden';
  document.body.appendChild(el);
  rowPreviewEl = el;
  const hideOnViewport = () => hideRowPreview();
  window.addEventListener('scroll', hideOnViewport, true);
  window.addEventListener('resize', hideOnViewport);
  return el;
}

export function hideRowPreview() {
  if (rowPreviewTimer) {
    clearTimeout(rowPreviewTimer);
    rowPreviewTimer = 0;
  }
  rowPreviewRow = null;
  rowPreviewSession = null;
  rowPreviewGroup = '';
  if (rowPreviewEl) rowPreviewEl.style.visibility = 'hidden';
}

function rowPreviewActionsLeft(rowEl) {
  try {
    const actions = rowEl && rowEl.querySelector('.ss-rowactions');
    if (actions) return actions.getBoundingClientRect().left - 8;
  } catch {
    /* ignore */
  }
  return typeof window !== 'undefined' ? window.innerWidth - 8 : 0;
}

function placeRowPreview(pointer) {
  if (!rowPreviewEl) return;
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const vh = (typeof window !== 'undefined' && window.innerHeight) || 0;
  const bw = rowPreviewEl.offsetWidth || 0;
  const bh = rowPreviewEl.offsetHeight || 0;
  const actionsLeft = rowPreviewActionsLeft(rowPreviewRow);
  const rowRect =
    rowPreviewRow && typeof rowPreviewRow.getBoundingClientRect === 'function'
      ? rowPreviewRow.getBoundingClientRect()
      : null;
  /* 窄屏：按钮区左侧放不下整张卡片时，改为锚定在行的下方/上方，避免压住右侧按钮 */
  if (rowRect && actionsLeft - 8 < bw + 8) {
    let left = Math.max(8, Math.min(rowRect.left, Math.max(8, vw - bw - 8)));
    let top = rowRect.bottom + 6;
    if (top + bh > vh - 8) top = Math.max(8, rowRect.top - bh - 6);
    top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
    rowPreviewEl.style.left = `${Math.round(left)}px`;
    rowPreviewEl.style.top = `${Math.round(top)}px`;
    rowPreviewEl.style.visibility = 'visible';
    return;
  }
  let left = (pointer.x || 0) - bw / 2;
  left = Math.min(left, actionsLeft - bw);
  left = Math.max(8, Math.min(left, Math.max(8, vw - bw - 8)));
  let top = (pointer.y || 0) - bh - 10;
  if (top < 8) top = (pointer.y || 0) + 10;
  top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
  rowPreviewEl.style.left = `${Math.round(left)}px`;
  rowPreviewEl.style.top = `${Math.round(top)}px`;
  rowPreviewEl.style.visibility = 'visible';
}

function fillRowPreview(session, t, groupTitle, actionsText) {
  const el = ensureRowPreviewEl();
  if (!el) return;
  el.textContent = '';
  const title = document.createElement('div');
  title.className = 'ss-rp-title';
  title.textContent = session.title || session.id || '';
  el.appendChild(title);
  const pathText = [groupTitle, session.workspacePath].filter(Boolean).join(' · ');
  if (pathText) {
    const path = document.createElement('div');
    path.className = 'ss-rp-path';
    path.textContent = pathText;
    el.appendChild(path);
  }
  const line = document.createElement('div');
  line.className = 'ss-rp-line';
  const msgs = document.createElement('span');
  msgs.textContent = t('messagesN').replace('{n}', String(session.messageCount ?? 0));
  line.appendChild(msgs);
  const size = document.createElement('span');
  size.textContent = fmtBytes(session.sizeBytes);
  line.appendChild(size);
  if (session.updatedAt) {
    const when = document.createElement('span');
    when.textContent = t('rowPreviewUpdated').replace('{time}', fmtStamp(session.updatedAt));
    line.appendChild(when);
  }
  if (session.running) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge running';
    badge.textContent = t('running');
    line.appendChild(badge);
  }
  if (session.archived) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge archived';
    badge.textContent = t('archived');
    line.appendChild(badge);
  }
  if (session.blank) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge blank';
    badge.textContent = t('blank');
    line.appendChild(badge);
  }
  el.appendChild(line);
  const sep = document.createElement('div');
  sep.className = 'ss-rp-sep';
  el.appendChild(sep);
  const foot = document.createElement('div');
  foot.className = 'ss-rp-foot';
  foot.textContent = t('rowPreviewFoot').replace(
    '{actions}',
    actionsText || [t('open'), t('archive'), t('deleteSession'), t('exportAction')].join(' / '),
  );
  el.appendChild(foot);
}

export function scheduleRowPreview(event, session, t, groupTitle, actionsText, delay) {
  if (!event || typeof document === 'undefined') return;
  hideRowPreview();
  if (!ensureRowPreviewEl()) return;
  rowPreviewSession = session;
  rowPreviewGroup = groupTitle || '';
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  rowPreviewRow = event.currentTarget && event.currentTarget.closest ? event.currentTarget.closest('.ss-row') : null;
  const wait = Number.isFinite(delay) ? delay : ROW_PREVIEW_DELAY;
  rowPreviewTimer = setTimeout(() => {
    rowPreviewTimer = 0;
    if (!rowPreviewSession || !rowPreviewRow || rowPreviewRow.isConnected === false) {
      hideRowPreview();
      return;
    }
    fillRowPreview(rowPreviewSession, t, rowPreviewGroup, actionsText);
    placeRowPreview(rowPreviewPointer);
  }, wait);
}

export function moveRowPreview(event) {
  if (!event) return;
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  if (rowPreviewEl && rowPreviewEl.style.visibility === 'visible' && rowPreviewRow) {
    placeRowPreview(rowPreviewPointer);
  }
}
