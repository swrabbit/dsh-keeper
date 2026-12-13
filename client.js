/**
 * DSH Keeper — client half.
 *
 * Registers the sidebar panel launcher, the main management panel, a
 * Settings → Plugins page and a row in the panel list's More menu. The UI is
 * built from plain React elements and host theme tokens only: no harness
 * client packages are required.
 */
import { CSS } from './src/client/styles/index.js';
import { DICT } from './src/client/core/dict.js';
import { cx, resolveLabel, cssAttr, fmtBytes, fmtStamp, fmtWhen } from './src/client/core/format.js';
import { parseSemverText, compareSemverText, semverSatisfiesText, detectClientDshVersion, compatibilityState, compatibilityLabel, compatibilityReasonLabel } from './src/client/core/semver.js';
import { computeSessionStats } from './src/client/core/stats.js';
import { React, setReact } from './src/client/core/react.js';
import { PanelIcon, TrashEmptyIcon, ChevronDownIcon, ArrowUpIcon, MoonIcon, BellOffIcon, FolderOffIcon, BellIcon, BannerIcon, SpeakerIcon, ExternalLinkIcon, TrashIcon, ShieldIcon, SidebarIcon, ExportFileIcon, EraserIcon, AlertIcon, FolderIcon, EyeIcon, KeyboardIcon, iconLabel, PackageMinusIcon, GearIcon, MoreAppsIcon, PinwheelIcon, PlusIcon, MenuCheckIcon, CopyIcon, NoteIcon, PlayIcon, BanIcon, CheckCircleIcon, UploadIcon, ResetIcon, SpinnerIcon, RefreshIcon, JumpIcon, ChartIcon, SearchIcon } from './src/client/ui/icons.js';
import { TIP_DELAY, TIP_GAP, computeTipLayout, computePointerTipLayout, Tip } from './src/client/ui/tip.js';

(function dshKeeperModule() {
const NS = 'dsh-keeper';
const PANEL_ID = 'dsh-keeper';
const API_BASE = '/dsh-keeper/api/';
const LEGACY_BUNDLE = 'dsh-sidebar-studio';
/** Bundle names the keeper may be installed under; every self-protection check must recognize all of them. */
const SELF_BUNDLES = new Set(['dsh-keeper', 'dsh-keeper-plugin', LEGACY_BUNDLE]);
const STORAGE_PREFIX = 'dsh-keeper:';
const LEGACY_STORAGE_PREFIX = 'dsh-sidebar-studio:';

function migrateLegacyStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const suffix of ['ui-prefs', 'notify-cursor', 'notify-epoch', 'panel-memory']) {
      const newKey = STORAGE_PREFIX + suffix;
      if (window.localStorage.getItem(newKey) !== null) continue;
      const oldValue = window.localStorage.getItem(LEGACY_STORAGE_PREFIX + suffix);
      if (oldValue !== null) window.localStorage.setItem(newKey, oldValue);
    }
  } catch {
    /* best effort: a blocked localStorage must not stop the plugin */
  }
}
/** Reserved ids the visibility page manages beyond live panellist entries. */
const MORE_PANEL_ID = 'more';
const MORE_ROW_BROWSE = 'more.browse';
const MORE_ROW_CREATE = 'more.create';
const MORE_ROW_MARKER = 'data-dsh-keeper-more-row';
/** The built-in [plugins] entry is hard-pinned by the host; we hide it via CSS. */
const PLUGINS_PANEL_ID = 'plugins';

/** Sort choices for the sessions toolbar, in display order (labels via t). */
const SORT_OPTIONS = [
  { id: 'updated', key: 'sortUpdated' },
  { id: 'size', key: 'sortSize' },
  { id: 'title', key: 'sortTitle' },
];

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

function hideRowPreview() {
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

function scheduleRowPreview(event, session, t, groupTitle, actionsText, delay) {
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

function moveRowPreview(event) {
  if (!event) return;
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  if (rowPreviewEl && rowPreviewEl.style.visibility === 'visible' && rowPreviewRow) {
    placeRowPreview(rowPreviewPointer);
  }
}/**
 * Sidebar launcher: the panel mark plus a small unread dot. `sidebar.panellist`
 * has no badge channel, so the dot is drawn inside our own icon component.
 */
function SidebarLauncher(props) {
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
}/**
 * Local UI preferences (sort, path visibility, collapsed groups, session filter).
 * Kept in localStorage so a page reload restores the user's last working view;
 * the host remains the source of truth for sessions and plugins.
 */
const UI_PREFS_KEY = 'dsh-keeper:ui-prefs';
// Silent checks are coalesced to one per minute; manual checks always refresh.
const UPDATE_CHECK_KEY = 'dsh-keeper:last-update-check';
const UPDATE_CHECK_INTERVAL = 60 * 1000;
const UPDATE_CACHE_KEY = 'dsh-keeper:update-cache';
function readLastUpdateCheck() {
  try {
    return Number(window.localStorage.getItem(UPDATE_CHECK_KEY)) || 0;
  } catch (error) {
    return 0;
  }
}
function writeLastUpdateCheck(at) {
  try {
    window.localStorage.setItem(UPDATE_CHECK_KEY, String(at));
  } catch (error) {
    /* ignore */
  }
}
function readUpdateCache() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(UPDATE_CACHE_KEY) || 'null');
    if (raw && raw.value && Array.isArray(raw.value.items)) return raw.value;
  } catch (error) {
    /* ignore */
  }
  return null;
}
function writeUpdateCache(value) {
  try {
    if (value && Array.isArray(value.items)) {
      window.localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), value }));
    }
  } catch (error) {
    /* ignore */
  }
}

function UpdateBanner(props) {
  const { t, rows, onClose, filtered, onShowAll } = props || {};
  const list = Array.isArray(rows) ? rows : [];
  const names = list.map((row) => row.name).join('、');
  const line = (filtered ? t('panelUpdatesShowing') : t('panelUpdatesBanner'))
    .replace('{n}', String(list.length))
    .replace('{names}', names);
  const tip = [
    t('panelUpdatesFound').replace('{n}', String(list.length)),
    ...list.map((row) => row.name + '  v' + String(row.current || '?') + ' → v' + String(row.latest || '?')),
    t('panelUpdatesManualHint'),
  ].join('\n');
  const bubble = React.createElement(
    'div',
    { className: 'ss-updatepopbody' },
    React.createElement('div', { className: 'ss-updatepophead' }, t('panelUpdatesFound').replace('{n}', String(list.length))),
    React.createElement(
      'div',
      { className: 'ss-updatepoplist' },
      list.map((row) =>
        React.createElement(
          'div',
          { key: row.key, className: 'ss-updatepoprow' },
          React.createElement('span', { className: 'ss-updatepopname' }, row.name),
          React.createElement(
            'span',
            { className: 'ss-updatepopvers' },
            'v' + String(row.current || '?') + ' → v' + String(row.latest || '?'),
          ),
        ),
      ),
    ),
    React.createElement('div', { className: 'ss-updatepophint' }, t('panelUpdatesManualHint')),
  );
  return React.createElement(
    Tip,
    { text: tip, bubbleClass: 'ss-updatepop', bubbleContent: bubble },
    React.createElement(
      'div',
      { className: 'ss-updatebanner' },
      React.createElement('span', { className: 'ss-updatebannertext' }, line),
      filtered && onShowAll
        ? React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-updatebannerlink',
              onClick: (event) => {
                event.stopPropagation();
                onShowAll();
              },
            },
            t('panelUpdatesShowAll'),
          )
        : null,
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-updateclose',
          title: t('close'),
          'aria-label': t('close'),
          onClick: (event) => {
            event.stopPropagation();
            if (onClose) onClose();
          },
        },
        '×',
      ),
    ),
  );
}

function readUiPrefs() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return {};
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : {};
  } catch (error) {
    return {};
  }
}

function writeUiPrefs(patch) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const next = { ...readUiPrefs(), ...patch };
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next));
    return next;
  } catch (error) {
    return null;
  }
}

const DRAWER_DEFAULT_WIDTH = 640;
const DRAWER_MIN_WIDTH = 380;
const DRAWER_MAX_WIDTH = 860;

function clampDrawerWidth(width, paneWidth) {
  const pane = Number(paneWidth) || 0;
  if (pane > 0 && pane < 700) return Math.max(0, Math.round(pane));
  const max = pane > 0 ? Math.min(DRAWER_MAX_WIDTH, Math.max(0, pane - 100)) : DRAWER_MAX_WIDTH;
  const min = Math.min(DRAWER_MIN_WIDTH, max);
  const value = Number(width);
  if (!Number.isFinite(value) || value <= 0) return Math.max(min, Math.min(max, DRAWER_DEFAULT_WIDTH));
  return Math.max(min, Math.min(max, Math.round(value)));
}

function readPrefList(key) {
  const value = readUiPrefs()[key];
  return Array.isArray(value) ? value : [];
}

/**
 * Renders another sidebar entry's own glyph from its stored Slot entry: the
 * icon component is the exact function the sidebar itself renders with
 * {size, active}. A local boundary keeps one bad glyph from blanking the page.
 */function PanelGlyph(props) {
  const size = Number(props?.size) || 16;
  const component = props?.component;
  const fallback = React.createElement(PanelIcon, { size });
  const renderable =
    typeof component === 'function' ||
    (component !== null && typeof component === 'object' && Boolean(component.$$typeof));
  if (!renderable) return fallback;
  const Boundary = getIconBoundary();
  return React.createElement(Boundary, { fallback }, React.createElement(component, { size, active: false }));
}

let iconBoundary = null;
function getIconBoundary() {
  if (!iconBoundary) {
    iconBoundary = class extends React.Component {
      constructor(inner) {
        super(inner);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch() {
        /* keep the management panel alive; the generic glyph replaces it */
      }
      render() {
        return this.state.failed ? this.props.fallback : this.props.children;
      }
    };
  }
  return iconBoundary;
}

function Logo(props) {
  const size = Number(props?.size) || 34;
  return React.createElement(
    'span',
    {
      style: {
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.round(size * 0.28)}px`,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--dsw-alias-brand-primary)',
        flex: 'none',
      },
    },
    React.createElement(PanelIcon, { size: Math.round(size * 0.55) }),
  );
}

/* ---------------------------------------------------------------- helpers */

function makeStyles(bridge) {
  return {
    async download(fileName, content, mime) {
      const name = fileName || 'session';
      const type = mime || 'application/octet-stream';
      if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({ suggestedName: name });
          const writable = await handle.createWritable();
          if (content instanceof Blob) await writable.write(content);
          else if (content instanceof Uint8Array) await writable.write(new Blob([content], { type }));
          else await writable.write(new Blob([String(content)], { type }));
          await writable.close();
          return true;
        } catch (error) {
          if (error && error.name === 'AbortError') return false;
        }
      }
      const blob = new Blob([content], { type });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.rel = 'noopener';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    },
  };
}

/* ---------------------------------------------------------------- dialogs */

function describeSessionErrors(errors, nameById) {
  return (Array.isArray(errors) ? errors : []).map((item) => {
    const id = item && (item.sessionId || item.session_id || item.id);
    const message = (item && (item.message || item.code)) || '';
    const title = id && nameById ? nameById[id] : '';
    const label = title ? `${title}（${id}）` : id;
    return label ? `${label} - ${message}` : String(message);
  });
}

function publishSettingsPatch(patch) {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('dsh-keeper:settings', { detail: patch }));
    }
  } catch (error) {
    /* cross-instance sync is best effort */
  }
}

function ConfirmDialog(props) {
  const { t, title, body, details, items, preview, confirmLabel, cancelLabel, danger, icon, iconDanger, focusConfirm, onCancel, onConfirm, busy, busyLabel, status } = props;
  const [expanded, setExpanded] = React.useState(false);
  const cancelRef = React.useRef(null);
  const confirmRef = React.useRef(null);
  React.useEffect(() => {
    const target = focusConfirm ? confirmRef.current : cancelRef.current;
    if (target && typeof target.focus === 'function') target.focus();
  }, [focusConfirm]);
  React.useEffect(() => {
    const onKey = (event) => {
      if (busy) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel, busy]);
  return React.createElement(
    'div',
    {
      className: 'ss-overlay',
      role: 'presentation',
      onMouseDown: (event) => {
        // While a task is running the backdrop must not dismiss the dialog by
        // accident; the dedicated "continue in background" button is the exit.
        if (event.target === event.currentTarget && !busy) onCancel();
      },
    },
    React.createElement(
      'div',
      { className: 'ss-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      React.createElement(
        'h3',
        { className: icon ? 'ss-modaltitle-withicon' : undefined },
        icon
          ? React.createElement(
              'span',
              { className: cx('ss-modalicon-badge', (danger || iconDanger) && 'danger') },
              React.createElement(icon, { size: 16 }),
            )
          : null,
        title,
      ),
      React.createElement('p', null, body),
      status
        ? React.createElement(
            'div',
            { className: 'ss-modalstatus', role: 'status', 'aria-live': 'polite' },
            React.createElement(
              'div',
              { className: 'ss-modalbar', 'aria-hidden': 'true' },
              React.createElement('span', null),
            ),
            status.label ? React.createElement('span', { className: 'ss-modalstatusphase' }, status.label) : null,
            status.elapsed ? React.createElement('span', { className: 'ss-modalstatuselapsed' }, status.elapsed) : null,
            status.hint
              ? React.createElement(
                  'div',
                  { className: 'ss-modalstatushint' + (status.warn ? ' warn' : '') },
                  status.hint,
                )
              : null,
          )
        : null,
      (Array.isArray(details) && details.length > 0) ||
      (Array.isArray(items) && items.length > 0) ||
      (preview && Array.isArray(preview.items) && preview.items.length > 0)
        ? React.createElement(
            'div',
            { className: 'ss-modalbody' },
            Array.isArray(details) && details.length > 0
              ? React.createElement(
                  'div',
                  { className: 'ss-modaldesc' },
                  details.map((line, index) => React.createElement('div', { key: index }, line)),
                )
              : null,
            Array.isArray(items) && items.length > 0
              ? React.createElement(
                  'div',
                  { className: 'ss-confirmsizes' },
                  items.map((item) =>
                    React.createElement(
                      'div',
                      { key: item.key ?? item.title, className: 'ss-confirmsize' },
                      React.createElement('span', { className: 'ss-confirmsizetitle', title: item.title }, item.title),
                      React.createElement('span', { className: 'ss-confirmsizesize' }, item.meta),
                    ),
                  ),
                )
              : null,
            preview && Array.isArray(preview.items) && preview.items.length > 0
              ? React.createElement(
                  'div',
                  { className: 'ss-modalpreview' },
                  React.createElement(
                    'div',
                    null,
                    preview.prefix +
                      (expanded
                        ? preview.items.join('、')
                        : preview.items.slice(0, 5).join('、') + (preview.items.length > 5 ? '…' : '')),
                  ),
                  preview.items.length > 5
                    ? React.createElement(
                        'button',
                        {
                          type: 'button',
                          className: 'ss-previewtoggle',
                          onClick: () => setExpanded((value) => !value),
                        },
                        expanded ? t('previewCollapse') : t('previewExpand').replace('{n}', String(preview.items.length)),
                      )
                    : null,
                )
              : null,
          )
        : null,
      React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        busy
          ? React.createElement(
              'button',
              { type: 'button', className: 'ss-btn', onClick: onCancel },
              busyLabel || t('panelUpdateBackground'),
            )
          : React.createElement('button', { type: 'button', className: 'ss-btn', onClick: onCancel, ref: cancelRef }, cancelLabel || t('cancel')),
        busy
          ? null
          : React.createElement(
              'button',
              { type: 'button', className: cx('ss-btn', danger ? 'danger' : 'primary'), onClick: onConfirm, ref: confirmRef },
              confirmLabel || t('confirm'),
            ),
      ),
    ),
  );
}

function ExportDialog(props) {
  const { t, formats, format, fileName, onFormat, onCancel, onConfirm, onSetDefault, busy, title, hint } = props;
  const dialogTitle = title || t('exportDialogTitle');
  const dialogHint = hint || t('exportDialogHint');
  const cancelRef = React.useRef(null);
  React.useEffect(() => {
    if (cancelRef.current && typeof cancelRef.current.focus === 'function') cancelRef.current.focus();
  }, []);
  React.useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return React.createElement(
    'div',
    {
      className: 'ss-overlay',
      role: 'presentation',
      onMouseDown: (event) => {
        if (event.target === event.currentTarget) onCancel();
      },
    },
    React.createElement(
      'div',
      { className: 'ss-modal ss-exportmodal', role: 'dialog', 'aria-modal': 'true', 'aria-label': dialogTitle },
      React.createElement('h3', null, dialogTitle),
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-modalclose',
          title: t('close'),
          'aria-label': t('close'),
          onClick: onCancel,
        },
        '×',
      ),
      React.createElement('p', { className: 'ss-dialoghint' }, dialogHint),
      React.createElement(
        'div',
        { className: 'ss-formatlist', role: 'radiogroup', 'aria-label': dialogTitle },
        formats.map((item) =>
          React.createElement(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'radio',
              'aria-checked': format === item.id ? 'true' : 'false',
              className: cx('ss-formatrow', format === item.id && 'active'),
              onClick: () => onFormat(item.id),
            },
            React.createElement(
              'span',
              { className: 'ss-formatbody' },
              React.createElement('span', { className: 'ss-formatlabel' }, t(item.labelKey)),
              React.createElement('span', { className: 'ss-formatext' }, t(item.hintKey)),
            ),
            format === item.id ? React.createElement(MenuCheckIcon, { className: 'ss-formatcheck' }) : null,
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-filename' },
        React.createElement('span', { className: 'ss-filenamekey' }, t('exportFileNameLabel')),
        React.createElement('span', { className: 'ss-filenameval', title: fileName }, fileName),
      ),
      React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn quiet ss-modalfootstart', onClick: onSetDefault, disabled: busy },
          t('exportSetDefault'),
        ),
        React.createElement('button', { type: 'button', className: 'ss-btn', onClick: onCancel, ref: cancelRef }, t('cancel')),
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn primary', onClick: onConfirm, disabled: busy },
          busy ? t('exportStart') : t('exportAction'),
        ),
      ),
    ),
  );
}

function mergeExportBodies(bodies, format, labels) {
  const values = (Array.isArray(bodies) ? bodies : [])
    .map((item) => String(item == null ? '' : item))
    .filter((item) => item !== '');
  if (values.length === 0) return '';
  if (format === 'jsonl') return values.join('\n');
  if (format === 'txt') return values.join('\n\n' + '='.repeat(64) + '\n\n');
  if (format === 'html') {
    return values
      .map((item) => item.replace(/^<!doctype[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, ''))
      .join('\n<hr />\n');
  }
  const names = Array.isArray(labels) ? labels.slice(0, values.length) : [];
  if (names.length === values.length && names.length > 0) {
    const toc = [`# 合并导出（${names.length} 个会话）`, '', '## 目录', ''];
    for (let index = 0; index < names.length; index += 1) {
      const label = String(names[index] == null ? '' : names[index]).replace(/[\[\]]/g, '').trim() || `会话 ${index + 1}`;
      toc.push(`- [${label}](#dsh-keeper-session-${index + 1})`);
    }
    toc.push('', '---', '');
    const anchored = values.map((item, index) => {
      const id = `dsh-keeper-session-${index + 1}`;
      const html = item.replace(/^#\s+(.+)$/m, (match, title) => `<h1 id="${id}">${title}</h1>`);
      return html === item ? `<a id="${id}"></a>\n\n${item}` : html;
    });
    return `${toc.join('\n')}\n\n${anchored.join('\n\n---\n\n')}`.trimEnd() + '\n';
  }
  return values.join('\n\n---\n\n');
}

function Switch(props) {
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

/* ------------------------------------------------------- notifications */

const NOTIFY_CURSOR_KEY = 'dsh-keeper:notify-cursor';

function truncateNotifyText(value, max) {
  const text = String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const NOTIFY_SOUND_KINDS = ['normal', 'interrupt'];

function normalizeNotifySoundEntry(value) {
  const raw = value && typeof value === 'object' ? value : {};
  return { name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '' };
}

function normalizeNotifyLastChannels(value, fallback) {
  const raw = value && typeof value === 'object' ? value : null;
  const banner = raw ? raw.banner !== false : fallback.banner;
  const sound = raw ? raw.sound !== false : fallback.sound;
  if (banner || sound) return { banner, sound };
  if (fallback.banner || fallback.sound) return { banner: fallback.banner, sound: fallback.sound };
  return { banner: true, sound: true };
}

function normalizeNotifyClock(value, fallback) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value.trim() : '');
  return match ? `${match[1]}:${match[2]}` : fallback;
}

function normalizeNotifySettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const volume = Number(raw.volume);
  const rawSounds = raw.sounds && typeof raw.sounds === 'object' ? raw.sounds : {};
  const sounds = {};
  NOTIFY_SOUND_KINDS.forEach((kind) => {
    sounds[kind] = normalizeNotifySoundEntry(rawSounds[kind]);
  });
  const rawBanner = raw.system !== false;
  const rawSoundOn = raw.sound !== 'none';
  const lastChannels = normalizeNotifyLastChannels(raw.lastChannels, {
    banner: rawBanner,
    sound: rawSoundOn,
  });
  // The master switch aggregates the two channels: muting it clears both, and
  // turning the last channel off flips it off, so the UI never claims "enabled"
  // while every channel is silent.
  const enabled = raw.enabled !== false;
  const banner = enabled && rawBanner;
  const soundOn = enabled && rawSoundOn;
  return {
    enabled: banner || soundOn,
    // The 提醒事件 card is gone: every task-state event always reminds, the
    // remaining switches only decide the channels and tones.
    onDone: true,
    onError: true,
    onAsk: true,
    system: banner,
    // Banners stay background-only and the in-app toast is just a fallback, so
    // these two are fixed on now that the "提醒方式" card is gone.
    inApp: true,
    unfocusedOnly: true,
    // Older builds stored 'custom' for the synthetic tone; audio is now
    // on/off and the per-group files live under `sounds`.
    sound: soundOn ? 'system' : 'none',
    lastChannels,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, Math.round(volume))) : 100,
    sounds,
    quiet: {
      enabled: raw.quiet?.enabled === true,
      start: normalizeNotifyClock(raw.quiet?.start, '22:00'),
      end: normalizeNotifyClock(raw.quiet?.end, '08:00'),
    },
    muteDone: raw.muteDone === true,
    mutedWorkspaces: Array.isArray(raw.mutedWorkspaces)
      ? raw.mutedWorkspaces.filter((id) => typeof id === 'string' && id).slice(0, 100)
      : [],
    // History is stored in this browser, but the switch and retention live in
    // the shared notification settings so every browser behaves the same.
    recordEnabled: raw.recordEnabled !== false,
    historyDays: [0, 7, 30, 90].includes(Number(raw.historyDays)) ? Number(raw.historyDays) : 30,
    openOnClick: raw.openOnClick !== false,
  };
}

function notifySettingsAreDefault(value) {
  return JSON.stringify(normalizeNotifySettings(value)) === JSON.stringify(normalizeNotifySettings(null));
}

/* --------------------------------------------------------------- auto clean */

const AUTO_CLEAN_ACTIONS = ['archive', 'trash'];

function normalizeAutoCleanSettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const clampInt = (input, min, max, fallback) => {
    const number = Number(input);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  };
  return {
    enabled: raw.enabled === true,
    idleDays: clampInt(raw.idleDays, 0, 3650, 30),
    sizeMb: clampInt(raw.sizeMb, 0, 102400, 10),
    includeBlank: raw.includeBlank === true,
    action: AUTO_CLEAN_ACTIONS.includes(raw.action) ? raw.action : 'archive',
    excludedWorkspaces: Array.isArray(raw.excludedWorkspaces)
      ? [
          ...new Set(
            raw.excludedWorkspaces.filter(
              (id) => typeof id === 'string' && id.length > 0 && id.length < 200,
            ),
          ),
        ]
      : [],
  };
}

/* ------------------------------------------------- auto clean (P1-1) */

// 纯函数：根据规则与会话清单算出候选。运行中/已归档/置顶/当前打开/排除工作区
// 一律不参与；闲置天数只用于「归档」（回收站按闲置删无法撤销，语义更重）。
function buildAutoCleanCandidates(sessions, activeSessionId, draft, now = Date.now()) {
  const mode = draft && draft.action === 'trash' ? 'trash' : 'archive';
  const excluded = draft && Array.isArray(draft.excludedWorkspaces) ? draft.excludedWorkspaces : [];
  const idleDays = draft ? Number(draft.idleDays) || 0 : 0;
  const sizeMb = draft ? Number(draft.sizeMb) || 0 : 0;
  const includeBlank = !!(draft && draft.includeBlank);
  const out = [];
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || !session.id) continue;
    if (session.running || session.archived) continue;
    if (session.pinned) continue;
    if (activeSessionId && session.id === activeSessionId) continue;
    if (session.workspaceId && excluded.includes(session.workspaceId)) continue;
    const reasons = [];
    const updatedAt = Number(session.updatedAt) || 0;
    if (
      mode === 'archive' &&
      !session.blank &&
      idleDays > 0 &&
      updatedAt > 0 &&
      now - updatedAt >= idleDays * 86400000
    ) {
      reasons.push({ kind: 'idle', days: idleDays });
    }
    const sizeBytes = Number(session.sizeBytes) || 0;
    if (sizeMb > 0 && sizeBytes >= sizeMb * 1024 * 1024) {
      reasons.push({ kind: 'size', sizeBytes });
    }
    if (includeBlank && session.blank) reasons.push({ kind: 'blank' });
    if (reasons.length === 0) continue;
    out.push({
      id: session.id,
      title: session.title || '',
      sizeBytes,
      updatedAt,
      workspaceId: session.workspaceId || '',
      workspaceLabel: session.workspaceTitle || session.workspaceId || '',
      reasons,
    });
  }
  out.sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
  return out;
}

// Exclusion counts shown in the preview card. Kept in the same order as the
// filter chain in buildAutoCleanCandidates so the numbers add up.
function summarizeAutoCleanScope(sessions, activeSessionId, draft) {
  const excluded = new Set(draft && Array.isArray(draft.excludedWorkspaces) ? draft.excludedWorkspaces : []);
  const stats = { scanned: 0, running: 0, archived: 0, pinned: 0, current: 0, workspace: 0 };
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || !session.id) continue;
    stats.scanned += 1;
    if (session.running) stats.running += 1;
    else if (session.archived) stats.archived += 1;
    else if (session.pinned) stats.pinned += 1;
    else if (activeSessionId && session.id === activeSessionId) stats.current += 1;
    else if (session.workspaceId && excluded.has(session.workspaceId)) stats.workspace += 1;
  }
  return stats;
}

/* ------------------------------------------------- notification center log */

// Local history for the notification center. Bounded and stored in the webview
// localStorage so it survives page reloads without touching the host state.
const NOTIFY_LOG_KEY = 'dsh-keeper:notify-log';
const NOTIFY_LOG_LIMIT = 500;

function readNotifyLog() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(NOTIFY_LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

function publishNotifyLog(list) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(NOTIFY_LOG_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('dsh-keeper:notify-log', { detail: list }));
  } catch (error) {
    /* best effort */
  }
}

function notifyRetentionCutoff(days) {
  const value = Number(days);
  return Number.isFinite(value) && value > 0 ? Date.now() - value * 86400000 : 0;
}

function pruneNotifyLogEntries(list, days) {
  const cutoff = notifyRetentionCutoff(days);
  const kept = [];
  let changed = false;
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const at = Number(item.at);
    if (cutoff > 0 && Number.isFinite(at) && at > 0 && at < cutoff) {
      changed = true;
      continue;
    }
    kept.push(item);
  }
  return { list: kept, changed };
}

/** Applies the retention window; read state is handled by the notifier. */
function sweepNotifyLog(days) {
  const current = readNotifyLog();
  const { list, changed } = pruneNotifyLogEntries(current, days);
  if (!changed) return current;
  const next = list.slice(0, NOTIFY_LOG_LIMIT);
  publishNotifyLog(next);
  return next;
}

/**
 * Merge instead of blind prepend: every window polls the host on its own, so
 * the same notification can be written twice, and a stale full-array write
 * must not drop entries another window added. Merge preserves a read flag set
 * by any window.
 */
function appendNotifyLog(entry, days) {
  const id = String((entry && entry.id) || '');
  const current = readNotifyLog();
  const existingAt = id ? current.findIndex((item) => item && String(item.id) === id) : -1;
  let next;
  if (existingAt >= 0) {
    const previous = current[existingAt];
    next = current.slice();
    next[existingAt] = {
      ...previous,
      ...entry,
      read: previous.read === true || entry.read === true,
      muted: previous.muted === true || entry.muted === true,
    };
  } else {
    next = [entry, ...current];
  }
  const { list: kept } = pruneNotifyLogEntries(next, days);
  publishNotifyLog(kept.slice(0, NOTIFY_LOG_LIMIT));
}

function markNotifyLogRead(ids) {
  const wanted = ids ? new Set(ids.map(String)) : null;
  const next = readNotifyLog().map((item) =>
    wanted && !wanted.has(String(item.id)) ? item : { ...item, read: true },
  );
  publishNotifyLog(next);
  return next;
}

function clearNotifyLog() {
  publishNotifyLog([]);
}

function notifyUnreadCount(list) {
  return (Array.isArray(list) ? list : []).filter((item) => item && item.read !== true).length;
}

/**
 * Sidebar marker state follows the DSH state-dot palette: a failed/interrupted
 * task turns it red, a pending question amber, and plain completions green.
 */
function notifyMarker(list) {
  const unread = (Array.isArray(list) ? list : []).filter((item) => item && item.read !== true);
  if (unread.length === 0) return { count: 0, state: 'done' };
  if (unread.some((item) => item.kind === 'error' || item.kind === 'stopped')) {
    return { count: unread.length, state: 'error' };
  }
  if (unread.some((item) => item.kind === 'ask')) {
    return { count: unread.length, state: 'warning' };
  }
  return { count: unread.length, state: 'done' };
}

function notifyClockMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value : '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Whether the local clock is inside the configured quiet-hours window. */
function notifyQuietActive(quiet) {
  if (!quiet || quiet.enabled !== true) return false;
  const start = notifyClockMinutes(quiet.start);
  const end = notifyClockMinutes(quiet.end);
  if (start === null || end === null || start === end) return false;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

/** History records everything; this decides whether a banner/tones are held. */
function notifyItemMuted(item, settings) {
  if (!item) return false;
  if (settings.muteDone && item.kind === 'done') return true;
  const muted = Array.isArray(settings.mutedWorkspaces) ? settings.mutedWorkspaces : [];
  if (item.workspaceId && muted.includes(item.workspaceId)) return true;
  return notifyQuietActive(settings.quiet);
}

function notifySoundGroup(kind) {
  return kind === 'error' || kind === 'stopped' ? 'interrupt' : 'normal';
}

function notificationPermission() {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default';
  } catch (error) {
    return 'unsupported';
  }
}

function requestNotificationPermission() {
  try {
    if (typeof Notification === 'undefined') return Promise.resolve('unsupported');
    if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
    return Promise.resolve(Notification.requestPermission());
  } catch (error) {
    return Promise.resolve('unsupported');
  }
}

function readNotifyCursor() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_CURSOR_KEY) || '';
  } catch (error) {
    return '';
  }
}

function writeNotifyCursor(value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_CURSOR_KEY, String(value));
  } catch (error) {
    /* best effort */
  }
}

const NOTIFY_EPOCH_KEY = 'dsh-keeper:notify-epoch';

function readNotifyEpoch() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_EPOCH_KEY) || '';
  } catch (error) {
    return '';
  }
}

function writeNotifyEpoch(value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_EPOCH_KEY, String(value || ''));
  } catch (error) {
    /* best effort */
  }
}

let notifyAudio = null;
let notifyFileAudio = null;

// Peak amplitude of a built-in tone at 100% volume. The cue stays a warm
// two-note sine "ding-dong"; brightness is avoided, so loudness comes from the
// level plus a gentle limiter rather than extra harmonics.
const NOTIFY_TONE_PEAK = 0.8;
let notifyAudioUnlocked = false;

// Chromium keeps a freshly created AudioContext suspended until the page has
// seen a user gesture. Resume on the next interaction so the first reminder
// (often the one that matters) is not silent.
function armNotifyAudioUnlock(audio) {
  if (notifyAudioUnlocked || !audio) return;
  notifyAudioUnlocked = true;
  if (audio.state !== 'suspended' || typeof document === 'undefined') return;
  const unlock = () => {
    try {
      void audio.resume();
    } catch (error) {
      /* ignore */
    }
  };
  document.addEventListener('pointerdown', unlock, { once: true });
  document.addEventListener('keydown', unlock, { once: true });
}

function playNotifyTone(kind, volume) {
  try {
    const AudioCtor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!AudioCtor) return false;
    const level = Math.max(0, Math.min(1, (Number.isFinite(Number(volume)) ? Number(volume) : 100) / 100));
    if (level <= 0) return false;
    if (!notifyAudio) notifyAudio = new AudioCtor();
    const audio = notifyAudio;
    armNotifyAudioUnlock(audio);

    // One master bus per context: the limiter only catches the overlap of the
    // two notes so the raised level never clips.
    let master = audio.__ssNotifyMaster;
    if (!master) {
      const compressor = audio.createDynamicsCompressor();
      compressor.threshold.value = -3;
      compressor.knee.value = 0;
      compressor.ratio.value = 20;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      master = audio.createGain();
      master.gain.value = 1;
      master.connect(compressor);
      compressor.connect(audio.destination);
      audio.__ssNotifyMaster = master;
    }
    const bus = master;

    const schedule = () => {
      const peak = NOTIFY_TONE_PEAK * level;
      // [frequency, offset seconds, duration seconds] — one shared normal cue for
      // finished and waiting-for-input tasks (the ascending "ding-dong",
      // 660 → 880Hz). "error"/"stopped" deliberately drops into a low, falling
      // two-note motif (F4 → C4, 0.3s total) so an abnormal interruption is
      // audibly different even at low volume: darker register, downward motion.
      // This mirrors the "interrupted" cue of desktop agents.
      const notes =
        kind === 'error' || kind === 'stopped'
          ? [[349.23, 0, 0.12], [261.63, 0.1, 0.2]]
          : [[660, 0, 0.26], [880, 0.14, 0.36]];
      const start = audio.currentTime + 0.02;
      for (const note of notes) {
        playToneNote(audio, bus, note[0], start + note[1], note[2], peak);
      }
    };

    // A suspended context skips notes scheduled in the past, so resume first and
    // only then anchor them to the fresh currentTime — this is what makes the
    // very first notification after page load audible.
    if (audio.state === 'suspended' && typeof audio.resume === 'function') {
      audio.resume().then(schedule, schedule);
    } else {
      schedule();
    }
    return true;
  } catch (error) {
    return false;
  }
}

// A warm "ding": pure sine fundamental with a long exponential decay. No
// octave harmonic, because that reads as a bright electronic beep.
function playToneNote(audio, destination, frequency, start, duration, peak) {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, peak), start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

async function playNotificationSound(bridge, kind, settings) {
  const config = normalizeNotifySettings(settings);
  if (config.sound === 'none') return false;
  const group = notifySoundGroup(kind);
  const entry = config.sounds[group];
  notifyDebug(bridge, 'sound-start', {
    kind,
    group,
    volume: config.volume,
    custom: Boolean(entry && entry.name),
    permission: notificationPermission(),
  });
  if (entry && entry.name && bridge && typeof bridge.api === 'function') {
    try {
      const result = await bridge.api('readNotificationSound', { kind: group });
      const data = result && result.data ? result.data : '';
      if (data && typeof Audio !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const binary = atob(data);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        const blob = new Blob([bytes], { type: result.mime || 'audio/mpeg' });
        const url = URL.createObjectURL(blob);
        if (!notifyFileAudio) notifyFileAudio = new Audio();
        notifyFileAudio.pause();
        notifyFileAudio.src = url;
        notifyFileAudio.volume = Math.max(0, Math.min(1, config.volume / 100));
        notifyFileAudio.onended = () => {
          try {
            URL.revokeObjectURL(url);
          } catch (error) {
            /* ignore */
          }
        };
        await notifyFileAudio.play();
        return true;
      }
    } catch (error) {
      /* fall back to the built-in tone */
    }
  }
  const result = playNotifyTone(kind, config.volume);
  notifyDebug(bridge, 'sound-tone', { kind, result });
  return result;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(file);
    } catch (error) {
      reject(error);
    }
  });
}

function showDesktopNotification(title, body, tag, onClick) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    // Windows shows its own toast sound by default; we play our own cue, so the
    // native one must stay silent to avoid two sounds at once.
    const notification = new Notification(title, { body: body || '', tag: tag || undefined, silent: true });
    notification.onclick = () => {
      try {
        if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
      } catch (error) {
        /* ignore */
      }
      if (typeof onClick === 'function') onClick();
      try {
        notification.close();
      } catch (error) {
        /* ignore */
      }
    };
    return true;
  } catch (error) {
    return false;
  }
}

const ACTION_NOTE_MAX = 3;
const ACTION_NOTE_HEIGHT = 46;
const ACTION_NOTE_GAP = 8;
let actionNotes = [];
const ACTION_NOTE_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7 5.5-5.6"/></svg>';
const ACTION_NOTE_WARNING = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.4v5.4"/><path d="M12 16.4v.1"/></svg>';
const ACTION_NOTE_ERROR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2l5.6 5.6"/><path d="M14.8 9.2l-5.6 5.6"/></svg>';
function actionNoteAnchor(target) {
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
function actionNoteBottomLimit() {
  if (typeof window === 'undefined' || !Number.isFinite(window.innerHeight)) return Infinity;
  return Math.max(16, window.innerHeight - ACTION_NOTE_HEIGHT - 16);
}
function layoutActionNotes() {
  if (!actionNotes.length) return;
  const baseTop = Math.min(...actionNotes.map((item) => item.anchorTop));
  const bottomLimit = actionNoteBottomLimit();
  actionNotes.forEach((item, index) => {
    const top = Math.min(baseTop + index * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP), bottomLimit);
    item.el.style.top = `${top}px`;
  });
}
function disposeActionNote(item) {
  if (!item) return;
  clearTimeout(item.timer);
  clearTimeout(item.fadeTimer);
  if (item.el && item.el.parentNode) item.el.remove();
  actionNotes = actionNotes.filter((entry) => entry !== item);
}
function hideActionNote(item) {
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
function showActionNote(target, text, tone) {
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

function Toast(props) {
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

function MenuSelect(props) {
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

/* ------------------------------------------------------------- main panel */

// Height-animated show/hide, used by the notification tab so the volume and
// tone block slides exactly like a plugin detail panel. Height is measured from
// the content, transitioned, then released to `auto` to stay correct on resize.
const COLLAPSE_ANIM_MS = 280;

function Collapse(props) {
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

/* ------------------------------------------------------- notification loop */

// The reminder loop has to live outside the main panel: that panel is only
// mounted while the DSH Keeper page is open, but notifications must arrive
// while the user is chatting in a conversation. One loop per page load.
let notifierStarted = false;

// Fire-and-forget diagnostics: the host appends these to
// ~/.dsh/storages/dsh-keeper/notify-debug.log so a missing reminder can be
// traced without opening devtools.
function notifyDebug(bridge, message, data) {
  try {
    if (!bridge || typeof bridge.api !== 'function') return;
    const pending = bridge.api('debugLog', { message, data });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch (error) {
    /* ignore */
  }
}

/* --------------------------------------------- notification attention rules */

/**
 * The log tracks attention, not just events. A record is written as read only
 * when it is a completion event raised while this window is focused, in the
 * foreground, showing the conversation (not the Keeper panel) and on the
 * session that conversation displays. Everything else starts unread; whenever
 * a window has that session on screen it marks the session's unread records
 * read on the next poll, so background arrivals clear when the user returns.
 */

function notifySessionRows(ctx) {
  try {
    const sessions = ctx && ctx.sessions;
    const snapshot =
      sessions && sessions.list && typeof sessions.list.getSnapshot === 'function'
        ? sessions.list.getSnapshot()
        : null;
    return snapshot && snapshot.byId ? Object.values(snapshot.byId) : [];
  } catch (error) {
    return [];
  }
}

/** Session currently displayed by the main-view conversation, if any. */
function notifyActiveSessionId(ctx) {
  const row = notifySessionRows(ctx).find(
    (item) => item && item.retainedBy && (item.retainedBy.mainView ?? 0) > 0,
  );
  return row && row.id ? String(row.id) : '';
}

/** Focus/foreground/panel state plus the session the conversation shows. */
function notifyAttentionState(ctx) {
  let focused = false;
  let visible = false;
  try {
    if (typeof document !== 'undefined') {
      focused = typeof document.hasFocus === 'function' && document.hasFocus();
      visible = document.visibilityState !== 'hidden';
    }
  } catch (error) {
    focused = false;
    visible = false;
  }
  let conversation = true;
  try {
    const layout = ctx && ctx.layout;
    const info =
      layout && layout.panelInfo && typeof layout.panelInfo.getSnapshot === 'function'
        ? layout.panelInfo.getSnapshot()
        : null;
    // `activePanelId === null` means the main view is showing the conversation;
    // any open panel (including DSH Keeper) covers it.
    if (info && info.activePanelId != null) conversation = false;
  } catch (error) {
    conversation = true;
  }
  return { focused, visible, conversation, sessionId: notifyActiveSessionId(ctx) };
}

function notifyAttentionHere(state, sessionId) {
  return Boolean(
    state &&
      state.focused &&
      state.visible &&
      state.conversation &&
      state.sessionId &&
      String(sessionId || '') === state.sessionId,
  );
}

/** Blank sessions have no conversation content, so they never get a record. */
function notifySessionBlank(ctx, sessionId) {
  if (!sessionId) return false;
  const row = notifySessionRows(ctx).find((item) => item && String(item.id) === sessionId);
  return Boolean(row && row.blank === true);
}

/** Marks every unread record of the session on screen as read. */
function markAttentionSessionRead(ctx, sessionId) {
  if (!sessionId) return;
  const ids = readNotifyLog()
    .filter(
      (item) =>
        item && item.read !== true && String(item.sessionId || '') === String(sessionId),
    )
    .map((item) => String(item.id));
  if (ids.length === 0) return;
  markNotifyLogRead(ids);
}

function startNotifier(bridge, t, ctx) {
  if (notifierStarted) return () => {};
  notifierStarted = true;
  let alive = true;
  let timer = null;
  let cursor = readNotifyCursor();
  let epoch = readNotifyEpoch();
  let seen = epoch !== '';
  let staleWarned = false;
  let staleFailures = 0;
  let pollCount = 0;
  // Ids already written to the notification center, so a cursor reset or a
  // replay after a host restart cannot duplicate rows.
  const loggedIds = new Set();
  notifyDebug(bridge, 'notifier-start', {
    cursor,
    epoch,
    permission: notificationPermission(),
  });

  const openSession = (sessionId) => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
    } catch (error) {
      /* ignore */
    }
    if (sessionId && bridge && typeof bridge.openSession === 'function') {
      try {
        bridge.openSession(sessionId);
      } catch (error) {
        /* ignore */
      }
    }
  };

  const showInApp = (text) => {
    try {
      if (typeof document === 'undefined' || !document.body) return;
      let node = document.getElementById('ss-global-toast');
      if (!node) {
        node = document.createElement('div');
        node.id = 'ss-global-toast';
        node.className = 'ss-global-toast';
        node.setAttribute('role', 'status');
        document.body.appendChild(node);
      }
      node.textContent = text;
      node.classList.add('ss-global-toast-open');
      clearTimeout(node.__ssTimer);
      node.__ssTimer = setTimeout(() => node.classList.remove('ss-global-toast-open'), 4600);
    } catch (error) {
      /* ignore */
    }
  };

  const poll = async () => {
    if (!alive) return;
    try {
      let value = await bridge.api('notifications', { after: cursor || '0' });
      if (!alive || !value) return;
      pollCount += 1;
      if (pollCount === 1) {
        notifyDebug(bridge, 'poll-first', {
          after: cursor || '0',
          latest: String(value.latest || ''),
          epoch: String(value.epoch || ''),
          count: Array.isArray(value.items) ? value.items.length : 0,
        });
      }
      const hostEpoch = String(value.epoch || '');
      // A stored cursor without an epoch came from an older build: the host may
      // have restarted since, so treat it as stale instead of trusting it.
      const epochChanged = hostEpoch !== '' && (epoch ? hostEpoch !== epoch : Boolean(cursor));
      if (epochChanged) {
        // The host restarted: its notification sequence starts at zero again,
        // so a cursor kept from the previous process would hide every new item.
        seen = true;
        cursor = '';
        writeNotifyCursor('');
        value = await bridge.api('notifications', { after: '0' });
        if (!alive || !value) return;
      }
      if (hostEpoch) {
        if (epoch !== hostEpoch) writeNotifyEpoch(hostEpoch);
        epoch = hostEpoch;
      }
      const latest = String(value.latest || '0');
      const items = Array.isArray(value.items) ? value.items : [];
      if (!cursor && !seen) {
        // First connection: remember the cursor without replaying history.
        seen = true;
        cursor = latest;
        writeNotifyCursor(latest);
        return;
      }
      seen = true;
      const settings = normalizeNotifySettings(value.settings);
      // Apply the retention window on every poll; `sweepNotifyLog` only writes
      // when something actually changed.
      sweepNotifyLog(settings.historyDays);
      const attention = notifyAttentionState(ctx);
      const focused = attention.focused;
      if (items.length > 0) {
        notifyDebug(bridge, 'poll-items', {
          count: items.length,
          ids: items.map((item) => (item && item.id) || ''),
          kinds: items.map((item) => (item && item.kind) || ''),
          enabled: settings.enabled,
          onAsk: settings.onAsk,
          onDone: settings.onDone,
          sound: settings.sound,
          focused,
        });
      }
      let newest = cursor;
      for (const item of items) {
        if (!item || !item.id) continue;
        if (Number(item.id) > Number(newest)) newest = String(item.id);
        // The record switch only controls the history; the mute rules below only
        // decide whether this one also raises a banner or a tone. Read state is
        // decided by the attention rule above.
        const recordKey = String(item.id);
        const muted = notifyItemMuted(item, settings);
        if (!loggedIds.has(recordKey)) {
          loggedIds.add(recordKey);
          const recordSessionId = String(item.sessionId || '');
          if (
            settings.recordEnabled !== false &&
            !notifySessionBlank(ctx, recordSessionId)
          ) {
            appendNotifyLog(
              {
                id: recordKey,
                kind: String(item.kind || ''),
                sessionId: recordSessionId,
                workspaceId: String(item.workspaceId || ''),
                title: truncateNotifyText(item.title, 80),
                workspace: truncateNotifyText(item.workspace, 60),
                summary: truncateNotifyText(item.summary, 140),
                at: Number(item.at) || Date.now(),
                muted,
                // Only a completion that the user actually watched counts as
                // read; anything arriving in the background stays unread.
                read: item.kind === 'done' && notifyAttentionHere(attention, recordSessionId),
              },
              settings.historyDays,
            );
          }
        }
        if (muted) continue;
        if (!settings.enabled) continue;
        const kind = item.kind;
        if (kind === 'done' && !settings.onDone) continue;
        // Interrupted turns belong to the "task failed" switch: both use the same
        // low falling tone and the same hint（出错或中断时提醒）.
        if ((kind === 'error' || kind === 'stopped') && !settings.onError) continue;
        if (kind === 'ask' && !settings.onAsk) continue;
        if (kind !== 'done' && kind !== 'error' && kind !== 'ask' && kind !== 'stopped') continue;
        const metaTitle = truncateNotifyText(item.title, 60) || t('notifyUntitled');
        const suffix =
          kind === 'done'
            ? t('notifyDoneSuffix')
            : kind === 'error'
              ? t('notifyErrorSuffix')
              : kind === 'stopped'
                ? t('notifyStoppedSuffix')
                : t('notifyAskSuffix');
        const title = truncateNotifyText(`${suffix} · ${metaTitle}`, 48);
        const detail = String(item.detail || '').trim();
        // Body = task summary (max 100 chars). Only when a session has no
        // assistant answer yet do we fall back to the action hint.
        const summary = truncateNotifyText(item.summary, 100);
        let body = summary;
        if (!body) {
          if (kind === 'error') {
            const detailSummary = truncateNotifyText(detail, 80);
            body = detailSummary
              ? t('notifyErrorBody').replace('{detail}', detailSummary)
              : t('notifyErrorBodyPlain');
          } else if (kind === 'ask') {
            const questionCount = Number(item.questionCount) || 0;
            if (item.approval || detail === 'approval') {
              body = t('notifyAskApprovalBody');
            } else if (questionCount > 0) {
              body = t('notifyAskQuestionsBody').replace('{n}', String(questionCount));
            } else {
              body = t('notifyAskGenericBody');
            }
          } else if (kind === 'stopped') {
            body = t('notifyStoppedBody');
          } else {
            body = t('notifyDoneBody');
          }
        }
        // Focused window: sound only. A toast on top of the window the user is
        // already looking at is noise; the desktop banner is reserved for the
        // unfocused / background case.
        const allowDesktop = settings.system && (!settings.unfocusedOnly || !focused);
        const delivered =
          allowDesktop &&
          showDesktopNotification(title, body, item.sessionId || item.id, () => {
            if (settings.openOnClick) openSession(item.sessionId);
          });
        notifyDebug(bridge, 'deliver', {
          id: item.id,
          kind,
          allowDesktop,
          delivered,
          inApp: settings.inApp,
          focused,
          unfocusedOnly: settings.unfocusedOnly,
          system: settings.system,
          title,
        });
        if (!delivered && settings.inApp && !focused) showInApp(title + (body ? '：' + body : ''));
        if (settings.sound !== 'none') void playNotificationSound(bridge, kind, settings);
      }
      if (attention.focused && attention.visible && attention.conversation && attention.sessionId) {
        markAttentionSessionRead(ctx, attention.sessionId);
      }
      if (newest !== cursor) {
        cursor = newest;
        writeNotifyCursor(newest);
      }
      staleFailures = 0;
    } catch (error) {
      notifyDebug(bridge, 'poll-error', { message: String((error && error.message) || error) });
      // The host may still be the previous build (no notifications API). Say so
      // once instead of failing silently, because that looks like "no reminders".
      staleFailures += 1;
      // 刚启动时客户端可能先于宿主就绪，连续失败几次再提示，避免误报。
      if (!staleWarned && staleFailures >= 3) {
        staleWarned = true;
        // 顶部居中的操作提示，而不是窗口右下角的常驻 toast。
        showActionNote(null, t('notifyHostStale'), 'warning');
      }
    }
  };
  void poll();
  timer = setInterval(poll, 2000);
  return () => {
    alive = false;
    notifierStarted = false;
    if (timer) clearInterval(timer);
  };
}

/**
 * `bootstrap` decodes every session log on the host's first call, so keep the
 * last snapshot at module level: re-entering the panel paints instantly and the
 * background poll refreshes it (stale-while-revalidate). `apply()` warms the
 * same promise at startup, which also feeds the hidden-panel CSS.
 */
let bootstrapCache = null;
let settingsBootstrapCache = null;
let bootstrapInflight = null;

function readBootstrapCache() {
  return bootstrapCache;
}

function loadBootstrap(bridge, options) {
  const force = options?.force === true;
  if (!force && bootstrapCache) return Promise.resolve(bootstrapCache);
  if (bootstrapInflight) return bootstrapInflight;
  bootstrapInflight = bridge
    .api('bootstrap', {})
    .then((value) => {
      bootstrapCache = value;
      bootstrapInflight = null;
      return value;
    })
    .catch((error) => {
      bootstrapInflight = null;
      throw error;
    });
  return bootstrapInflight;
}

/** Layout-identical placeholder so a cold bootstrap never flashes an empty page. */
function BootstrapSkeleton() {
  return React.createElement(
    'div',
    { className: 'ss-pane ss-pane-main ss-skeleton', 'aria-busy': 'true' },
    React.createElement(
      'div',
      { className: 'ss-skelmeta' },
      React.createElement('span', { className: 'ss-skel ss-skel-line', style: { width: 78 } }),
      React.createElement('span', { className: 'ss-skel ss-skel-line', style: { width: 44 } }),
    ),
    React.createElement('div', { className: 'ss-skel ss-skel-group' }),
    [0, 1, 2].map((index) =>
      React.createElement(
        'div',
        { key: index, className: 'ss-skelrow' },
        React.createElement('span', { className: 'ss-skel ss-skel-circle' }),
        React.createElement(
          'span',
          { className: 'ss-skellines' },
          React.createElement('span', {
            className: 'ss-skel ss-skel-line',
            style: { width: index === 1 ? '46%' : '58%' },
          }),
          React.createElement('span', {
            className: 'ss-skel ss-skel-line small',
            style: { width: '34%' },
          }),
        ),
      ),
    ),
  );
}

/* --- quick jump palette (vanilla DOM; react-dom is not available in the plugin bundle) --- */

const QUICK_JUMP_ID = 'dsh-keeper.quickJump';

function formatShortcutKeys(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return '';
  return keys.filter((key) => key !== '+').join(' + ');
}

function shortcutBindingFromEvent(event, platform) {
  if (!event || typeof event.code !== 'string' || event.code === '') return null;
  if (/^(Control|Alt|Shift|Meta|OS)/.test(event.code)) return null;
  const modifiers = [];
  if (platform === 'macos') {
    if (event.metaKey) modifiers.push('primary');
    if (event.ctrlKey) modifiers.push('control');
  } else {
    if (event.ctrlKey) modifiers.push('primary');
    if (event.metaKey) modifiers.push('meta');
  }
  if (event.altKey) modifiers.push('alt');
  if (event.shiftKey) modifiers.push('shift');
  if (modifiers.length === 0) return null;
  return { code: event.code, modifiers };
}

function openPluginTarget(bridge, panelId, close, fallback) {
  const target = String(panelId || '');
  if (typeof close === 'function') close();
  let opened = false;
  if (target && bridge && typeof bridge.openPanel === 'function') {
    try {
      opened = bridge.openPanel(target) === true;
    } catch {
      opened = false;
    }
  }
  if (!opened && typeof fallback === 'function') fallback(target);
  return opened;
}

function createQuickJump(bridge, t) {
  let root = null;
  let input = null;
  let list = null;
  let panelEl = null;
  let rows = [];
  let active = 0;
  let sessions = [];
  let workspaces = [];
  let actions = [];
  let trashes = [];
  let plugins = [];
  let settingsSections = [];
  let dataDir = '';
  let chip = 'all';
  let limit = 12;
  let loadingTimer = null;
  let chipsEl = null;
  let confirmOpen = false;
  let contentRows = [];
  let contentBusy = false;
  let contentScanned = 0;
  let contentQuery = '';
  let contentSeq = 0;
  let contentTimer = null;
  const PAGE = 12;
  const STEP = 10;
  const MRU_KEY = 'dsh-keeper:qj-mru';

  function readMru() {
    try {
      const raw = window.localStorage.getItem(MRU_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string') : [];
    } catch {
      return [];
    }
  }

  function touchMru(id) {
    const value = String(id ?? '');
    if (!value) return;
    try {
      const next = [value, ...readMru().filter((item) => item !== value)].slice(0, 50);
      window.localStorage.setItem(MRU_KEY, JSON.stringify(next));
    } catch {
      /* best effort */
    }
  }

  function sortByMru(list) {
    const rank = new Map(readMru().map((id, index) => [id, index]));
    return list
      .map((row, index) => ({ row, index }))
      .sort((left, right) => {
        const leftRank = rank.has(left.row.id) ? rank.get(left.row.id) : Number.MAX_SAFE_INTEGER;
        const rightRank = rank.has(right.row.id) ? rank.get(right.row.id) : Number.MAX_SAFE_INTEGER;
        return leftRank - rightRank || left.index - right.index;
      })
      .map((entry) => entry.row);
  }

  function rowChip(row) {
    if (row.kind === 'session' || row.kind === 'trash' || row.kind === 'content') return 'session';
    if (row.kind === 'plugin') return 'plugin';
    if (row.kind === 'setting') return 'setting';
    if (row.kind === 'workspace') return 'workspace';
    return 'action';
  }

  function chipOptions() {
    return [
      { id: 'all', label: t('quickJumpChipAll') },
      { id: 'action', label: t('quickJumpChipActions') },
      { id: 'setting', label: t('quickJumpChipSettings') },
      { id: 'plugin', label: t('quickJumpChipPlugins') },
      { id: 'workspace', label: t('quickJumpChipWorkspaces') },
      { id: 'session', label: t('quickJumpChipSessions') },
    ];
  }

  function renderChips() {
    if (!chipsEl) return;
    chipsEl.textContent = '';
    for (const option of chipOptions()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `ss-qj-chip${chip === option.id ? ' on' : ''}`;
      button.textContent = option.label;
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => setChip(option.id));
      chipsEl.append(button);
    }
  }

  function setChip(next) {
    chip = next;
    limit = PAGE;
    active = 0;
    if (panelEl) panelEl.style.height = '';
    if (input) input.value = '';
    scheduleContentSearch('');
    rows = filterRows('');
    renderChips();
    paint();
    if (input) input.focus();
  }

  function loadMore() {
    if (loadingTimer || limit >= rows.length) return;
    const snapshot = rows;
    loadingTimer = setTimeout(() => {
      loadingTimer = null;
      if (!list || rows !== snapshot) return;
      const previous = limit;
      limit = Math.min(rows.length, limit + STEP);
      const loadingRow = Array.from(list.children).find((child) => child && child.className === 'ss-qj-loading');
      if (loadingRow) loadingRow.remove();
      for (let index = previous; index < limit; index += 1) appendRow(rows[index], index);
    }, 180);
    showLoadingRow();
  }

  function onScroll() {
    if (!list || loadingTimer) return;
    if (list.clientHeight <= 0) return;
    if (list.scrollHeight <= list.clientHeight + 8) return;
    if (list.scrollTop + list.clientHeight < list.scrollHeight - 48) return;
    loadMore();
  }

  function onWheel(event) {
    if (!list || loadingTimer || limit >= rows.length) return;
    if (event.deltaY <= 0) return;
    const noScrollbar = list.scrollHeight <= list.clientHeight + 8;
    const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 8;
    if (!noScrollbar && !atBottom) return;
    event.preventDefault();
    loadMore();
  }

  function close() {
    if (!root) return;
    document.removeEventListener('keydown', onKeyDown, true);
    if (loadingTimer) clearTimeout(loadingTimer);
    loadingTimer = null;
    if (contentTimer) clearTimeout(contentTimer);
    contentTimer = null;
    contentSeq += 1;
    contentRows = [];
    contentBusy = false;
    contentScanned = 0;
    contentQuery = '';
    chipsEl = null;
    chip = 'all';
    limit = PAGE;
    active = 0;
    root.remove();
    root = null;
    input = null;
    list = null;
    panelEl = null;
    rows = [];
  }

  function openPanelTab(tab, extra) {
    close();
    const payload = { tab, ...(extra || {}) };
    if (typeof bridge.setPendingTab === 'function') bridge.setPendingTab(payload);
    try {
      bridge.openPanel(PANEL_ID);
      window.dispatchEvent(
        new CustomEvent('dsh-keeper:switch-tab', { detail: payload }),
      );
    } catch {
      /* best effort */
    }
  }

  function notify(text) {
    const value = String(text ?? '').trim();
    if (!value) return;
    try {
      if (typeof document === 'undefined' || !document.body) return;
      let node = document.getElementById('ss-global-toast');
      if (!node) {
        node = document.createElement('div');
        node.id = 'ss-global-toast';
        node.className = 'ss-global-toast';
        node.setAttribute('role', 'status');
        document.body.appendChild(node);
      }
      node.textContent = value;
      node.classList.add('ss-global-toast-open');
      clearTimeout(node.__ssTimer);
      node.__ssTimer = setTimeout(() => node.classList.remove('ss-global-toast-open'), 4600);
    } catch {
      /* best effort */
    }
  }

  function bellIconNode(size) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of [
      'M18 8.6a6 6 0 0 0-12 0c0 3.4-.7 5.5-1.4 6.6a1 1 0 0 0 .9 1.5h13a1 1 0 0 0 .9-1.5c-.7-1.1-1.4-3.2-1.4-6.6Z',
      'M10.3 21a2 2 0 0 0 3.4 0',
    ]) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function askClearNotifyHistory() {
    if (confirmOpen) return;
    const overlay = document.createElement('div');
    overlay.className = 'ss-overlay';
    overlay.style.zIndex = '1350';
    overlay.setAttribute('role', 'presentation');
    const modal = document.createElement('div');
    modal.className = 'ss-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', t('confirmClearNotifyTitle'));
    const heading = document.createElement('h3');
    heading.className = 'ss-modaltitle-withicon';
    const badge = document.createElement('span');
    badge.className = 'ss-modalicon-badge';
    badge.append(bellIconNode(16));
    heading.append(badge, document.createTextNode(t('confirmClearNotifyTitle')));
    const body = document.createElement('p');
    body.textContent = t('confirmClearNotifyBody');
    const foot = document.createElement('div');
    foot.className = 'ss-modalfoot';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ss-btn';
    cancel.textContent = t('cancel');
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'ss-btn primary';
    confirm.textContent = t('confirmClearNotifyAction');
    const dismiss = () => {
      confirmOpen = false;
      document.removeEventListener('keydown', onConfirmKey, true);
      overlay.remove();
      if (input && typeof input.focus === 'function') input.focus();
    };
    const onConfirmKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) dismiss();
    });
    cancel.addEventListener('click', dismiss);
    confirm.addEventListener('click', () => {
      dismiss();
      clearNotifyLog();
      notify(t('quickJumpHistoryCleared'));
    });
    foot.append(cancel, confirm);
    modal.append(heading, body, foot);
    overlay.append(modal);
    document.body.append(overlay);
    confirmOpen = true;
    document.addEventListener('keydown', onConfirmKey, true);
    cancel.focus();
  }

  function copySessionId(sessionId) {
    const id = String(sessionId ?? '');
    if (!id) return;
    Promise.resolve()
      .then(() => bridge.copyText(id))
      .then(() => notify(t('quickJumpCopied')))
      .catch(() => notify(t('quickJumpCopied')));
  }

  async function restoreTrashRow(row) {
    try {
      const result = await bridge.api('restoreSessions', { sessionIds: [row.id] });
      const failure = Array.isArray(result?.errors) ? result.errors[0] : null;
      if (failure) throw new Error(failure.message || failure.code || 'restore failed');
      try {
        window.dispatchEvent(new CustomEvent('dsh-keeper:refresh'));
      } catch {
        /* best effort */
      }
      notify(t('quickJumpRestored').replace('{name}', row.title));
    } catch (error) {
      notify(t('quickJumpRestoreFailed').replace('{message}', String(error?.message ?? error)));
    }
  }

  async function openDataDirectory() {
    try {
      if (!dataDir) throw new Error(t('quickJumpOpenDataDirFailed'));
      const value = await bridge.api('openWorkspacePath', { path: dataDir });
      if (!value || value.opened !== true) throw new Error(t('quickJumpOpenDataDirFailed'));
    } catch {
      notify(t('quickJumpOpenDataDirFailed'));
    }
  }

  function workspaceRow(workspace) {
    const title = String(workspace?.title || workspace?.path || workspace?.id || '');
    return {
      kind: 'workspace',
      id: String(workspace?.id ?? ''),
      title,
      run: () => openPanelTab('sessions', { query: title }),
    };
  }

  function buildActions() {
    return [
      { kind: 'action', id: 'tab:sessions', label: t('quickJumpOpenTab').replace('{name}', t('tabSessions')), run: () => openPanelTab('sessions') },
      { kind: 'action', id: 'tab:notify', label: t('quickJumpOpenTab').replace('{name}', t('tabNotify')), run: () => openPanelTab('notify') },
      { kind: 'action', id: 'tab:panels', label: t('quickJumpOpenTab').replace('{name}', t('tabPanels')), run: () => openPanelTab('panels') },
      { kind: 'action', id: 'tab:trash', label: t('quickJumpOpenTab').replace('{name}', t('tabTrash')), run: () => openPanelTab('trash') },
      {
        kind: 'action',
        id: 'settings',
        label: t('quickJumpSettings'),
        run: () => {
          close();
          try {
            bridge.openSettings();
          } catch {
            /* ignore */
          }
        },
      },
      { kind: 'action', id: 'notify:read', label: t('quickJumpMarkRead'), run: () => { markNotifyLogRead(); notify(t('quickJumpMarkedRead')); } },
      { kind: 'action', id: 'notify:clear', label: t('quickJumpClearHistory'), run: () => askClearNotifyHistory() },
      { kind: 'action', id: 'data:open', label: t('quickJumpOpenDataDir'), run: () => { void openDataDirectory(); } },
      { kind: 'action', id: 'refresh', label: t('quickJumpRefresh'), run: () => { void reload(true); } },
    ];
  }

  function kindLabel(row) {
    if (row.kind === 'session') return t('quickJumpGroupSessions');
    if (row.kind === 'workspace') return t('quickJumpGroupWorkspaces');
    if (row.kind === 'trash') return t('quickJumpGroupTrash');
    if (row.kind === 'plugin') return t('quickJumpGroupPlugins');
    if (row.kind === 'setting') return t('quickJumpGroupSettings');
    if (row.kind === 'content') return t('quickJumpGroupContent');
    return t('quickJumpGroupActions');
  }

  function scheduleContentSearch(value) {
    const query = String(value ?? '').trim();
    if (contentTimer) {
      clearTimeout(contentTimer);
      contentTimer = null;
    }
    contentSeq += 1;
    const seq = contentSeq;
    if (query.length < 2) {
      contentRows = [];
      contentBusy = false;
      contentScanned = 0;
      contentQuery = '';
      return;
    }
    contentQuery = query;
    contentRows = [];
    contentBusy = true;
    contentScanned = 0;
    contentTimer = setTimeout(() => {
      contentTimer = null;
      const sessionIds = sessions.map((row) => row.id).slice(0, 500);
      let request;
      try {
        request = Promise.resolve(bridge.api('searchSessions', { query, roles: 'all', sessionIds }));
      } catch (error) {
        request = Promise.reject(error);
      }
      request
        .then((result) => {
          if (seq !== contentSeq || !root) return;
          const titleById = new Map();
          for (const row of sessions) titleById.set(row.id, row);
          const matches = Array.isArray(result?.matches) ? result.matches : [];
          contentScanned = Number(result?.scanned) || 0;
          contentRows = matches
            .slice(0, 12)
            .map((match, index) => {
              const sessionId = String(match?.sessionId ?? '');
              const session = titleById.get(sessionId);
              const role = match?.role === 'user'
                ? t('quickJumpRoleUser')
                : t('quickJumpRoleAssistant');
              return {
                kind: 'content',
                id: `content:${sessionId}:${index}`,
                sessionId,
                snippet: String(match?.snippet ?? '').trim(),
                role,
                title: String(session?.title || sessionId),
                workspaceTitle: String(session?.workspaceTitle || ''),
              };
            })
            .filter((row) => row.sessionId !== '' && row.snippet !== '');
        })
        .catch(() => {
          if (seq !== contentSeq || !root) return;
          contentScanned = 0;
          contentRows = [];
        })
        .then(() => {
          if (seq !== contentSeq || !root) return;
          contentBusy = false;
          rows = filterRows(input ? input.value : '');
          active = Math.max(0, Math.min(active, rows.length - 1));
          paint();
        });
    }, 350);
  }

  function filterRows(value) {
    const q = String(value ?? '').trim().toLowerCase();
    const match = (text) => String(text ?? '').toLowerCase().includes(q);
    let list;
    if (!q) {
      list = [
        ...actions,
        ...settingsSections,
        ...plugins,
        ...workspaces.map(workspaceRow),
        ...sessions,
        ...trashes,
      ];
    } else {
      list = [
        ...sessions.filter((session) => match(session.title) || match(session.workspaceTitle)).slice(0, 50),
        ...contentRows,
        ...trashes.filter((row) => match(row.title) || match(row.workspaceTitle)).slice(0, 20),
        ...plugins.filter((row) => match(row.title) || match(row.panelId) || match(row.registrant)),
        ...settingsSections.filter((row) => match(row.title) || match(row.sectionId)),
        ...workspaces.filter((workspace) => match(workspace?.title || workspace?.path || workspace?.id)).map(workspaceRow),
        ...actions.filter((action) => match(action.label)),
      ];
    }
    if (!q && chip !== 'all') {
      list = list.filter((row) => rowChip(row) === chip);
    }
    return sortByMru(list);
  }

  function appendHighlighted(container, text, query) {
    const value = String(text ?? '');
    const needle = String(query ?? '').trim();
    if (!needle) {
      container.append(document.createTextNode(value));
      return;
    }
    const haystack = value.toLowerCase();
    const target = needle.toLowerCase();
    let start = 0;
    let index = haystack.indexOf(target);
    if (index < 0) {
      container.append(document.createTextNode(value));
      return;
    }
    while (index >= 0) {
      if (index > start) container.append(document.createTextNode(value.slice(start, index)));
      const mark = document.createElement('mark');
      mark.textContent = value.slice(index, index + target.length);
      container.append(mark);
      start = index + target.length;
      index = haystack.indexOf(target, start);
    }
    if (start < value.length) container.append(document.createTextNode(value.slice(start)));
  }

  function appendRow(row, index) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `ss-qj-item${index === active ? ' active' : ''}`;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', index === active ? 'true' : 'false');
    const kind = document.createElement('span');
    kind.className = 'ss-qj-kind';
    kind.textContent = kindLabel(row);
    const label = document.createElement('span');
    label.className = 'ss-qj-label';
    const query = String((input && input.value) || '').trim();
    if (row.kind === 'content') {
      appendHighlighted(label, row.snippet, query);
    } else if (row.kind === 'session' || row.kind === 'trash') {
      appendHighlighted(label, row.title, query);
    } else {
      label.textContent = row.kind === 'action' ? row.label : row.title;
    }
    item.append(kind, label);
    if (row.kind === 'content' && row.role) {
      const role = document.createElement('span');
      role.className = `ss-qj-role ${row.role === '用户' ? 'user' : 'assistant'}`;
      role.textContent = row.role;
      item.append(role);
    }
    const metaParts = [];
    if (row.kind === 'session') {
      if (row.archived) metaParts.push(t('quickJumpArchived'));
      if (row.parentSession) metaParts.push(t('quickJumpSubagent'));
      if (row.workspaceTitle) metaParts.push(row.workspaceTitle);
    } else if (row.kind === 'content') {
      if (row.title) metaParts.push(row.title);
      if (row.workspaceTitle) metaParts.push(row.workspaceTitle);
    } else if (row.kind === 'trash') {
      metaParts.push(t('quickJumpGroupTrash'));
      if (row.workspaceTitle) metaParts.push(row.workspaceTitle);
    } else if (row.kind === 'plugin') {
      metaParts.push(row.registrant || row.panelId);
    }
    if (metaParts.length > 0) {
      const meta = document.createElement('span');
      meta.className = 'ss-qj-meta';
      meta.textContent = metaParts.join(' · ');
      item.append(meta);
    }
    if (row.kind === 'session') {
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'ss-qj-copy';
      copy.textContent = 'ID';
      copy.title = t('quickJumpCopyId');
      copy.addEventListener('mousedown', (event) => event.stopPropagation());
      copy.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        copySessionId(row.id);
      });
      item.append(copy);
    }
    item.addEventListener('mouseenter', () => {
      active = index;
      Array.from(list.children).forEach((child, childIndex) => {
        if (child instanceof HTMLElement) child.classList.toggle('active', childIndex === index);
      });
    });
    item.addEventListener('click', () => runRow(row));
    list.append(item);
  }

  function showLoadingRow() {
    if (!list) return;
    if (Array.from(list.children).some((child) => child && child.className === 'ss-qj-loading')) return;
    const more = document.createElement('div');
    more.className = 'ss-qj-loading';
    more.textContent = t('quickJumpLoading');
    list.append(more);
  }

  function lockPanelHeight() {
    if (!panelEl || !list) return;
    if (panelEl.style.height) return;
    if (limit !== PAGE || rows.length <= limit) return;
    const height = panelEl.offsetHeight;
    if (height > 0) panelEl.style.height = `${height}px`;
  }

  function appendContentLoading() {
    if (!list) return;
    const row = document.createElement('div');
    row.className = 'ss-qj-loading ss-qj-loading-content';
    const spin = document.createElement('span');
    spin.className = 'ss-qj-spinner';
    spin.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = t('quickJumpSearching')
      + (contentScanned > 0
        ? ' · ' + t('quickJumpScanned').replace('{n}', String(contentScanned))
        : '');
    row.append(spin, text);
    list.append(row);
  }

  function paint() {
    if (!list) return;
    const scrollTop = list.scrollTop;
    list.textContent = '';
    if (rows.length === 0 && !contentBusy) {
      const empty = document.createElement('div');
      empty.className = 'ss-qj-empty';
      empty.textContent = t('quickJumpEmpty');
      list.append(empty);
      lockPanelHeight();
      return;
    }
    rows.slice(0, limit).forEach((row, index) => appendRow(row, index));
    if (contentBusy) appendContentLoading();
    // Freeze the whole palette height on the first page, so loading more rows
    // scrolls inside the list instead of growing the panel.
    lockPanelHeight();
    if (loadingTimer && rows.length > limit) showLoadingRow();
    list.scrollTop = scrollTop;
  }

  function runRow(row) {
    if (!row) return;
    touchMru(row.id);
    if (row.kind === 'content') {
      close();
      Promise.resolve(bridge.openSession(row.sessionId)).catch(() => {});
      return;
    }
    if (row.kind === 'session') {
      close();
      Promise.resolve(bridge.openSession(row.id)).catch(() => {});
      return;
    }
    if (row.kind === 'trash') {
      close();
      void restoreTrashRow(row);
      return;
    }
    if (row.kind === 'plugin') {
      openPluginTarget(bridge, row.panelId, close, (target) => openPanelTab('panels', { panelQuery: target }));
      return;
    }
    if (row.kind === 'setting') {
      close();
      try {
        if (typeof bridge.openSettingsSection === 'function') bridge.openSettingsSection(row.sectionId);
      } catch {
        /* ignore */
      }
      return;
    }
    row.run();
  }

  function move(delta) {
    const visibleCount = Math.min(limit, rows.length);
    if (visibleCount === 0) return;
    active = (active + delta + visibleCount) % visibleCount;
    paint();
    const current = list && list.children[active];
    if (current && typeof current.scrollIntoView === 'function') current.scrollIntoView({ block: 'nearest' });
  }

  function onKeyDown(event) {
    if (!root || confirmOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      move(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      move(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      runRow(rows[active]);
    }
  }

  function onInput() {
    active = 0;
    limit = PAGE;
    if (panelEl) panelEl.style.height = '';
    const value = input ? input.value : '';
    scheduleContentSearch(value);
    rows = filterRows(value);
    paint();
  }

  async function reload(force) {
    let boot = null;
    try {
      boot = await loadBootstrap(bridge, { force });
    } catch {
      boot = null;
    }
    const workspaceList = Array.isArray(boot?.workspaces) ? boot.workspaces : [];
    const sessionList = [];
    for (const workspace of workspaceList) {
      for (const session of workspace?.sessions ?? []) {
        if (!session?.id) continue;
        sessionList.push({
          kind: 'session',
          id: session.id,
          title: String(session.title || session.id),
          workspaceId: String(workspace.id ?? ''),
          workspaceTitle: String(workspace.title || workspace.path || workspace.id || ''),
          updatedAt: Number(session.updatedAt) || 0,
          running: session.running === true,
          archived: session.archived === true,
          origin: String(session.origin || ''),
          parentSession: String(session.parentSession || ''),
        });
      }
    }
    sessionList.sort((left, right) => right.updatedAt - left.updatedAt);
    const trashList = (Array.isArray(boot?.trash) ? boot.trash : [])
      .map((entry) => ({
        kind: 'trash',
        id: String(entry?.sessionId ?? ''),
        title: String(entry?.title || entry?.sessionId || ''),
        workspaceTitle: String(entry?.workspaceTitle || ''),
        deletedAt: Number(entry?.deletedAt) || 0,
      }))
      .filter((row) => row.id !== '');
    let pluginList = [];
    try {
      const panels = typeof bridge?.listPanels === 'function' ? bridge.listPanels() : [];
      pluginList = (panels ?? [])
        .filter((panel) => panel && panel.id && panel.id !== PANEL_ID)
        .map((panel) => ({
          kind: 'plugin',
          id: `plugin:${panel.id}`,
          title: String(panel.label || panel.id),
          panelId: String(panel.id ?? ''),
          registrant: String(panel.registrant || ''),
        }))
        .sort((left, right) => left.registrant.localeCompare(right.registrant) || left.title.localeCompare(right.title));
    } catch {
      pluginList = [];
    }
    dataDir = String(boot?.paths?.dataDir ?? '');
    let sectionList = [];
    try {
      const sections = typeof bridge?.listSettingsSections === 'function' ? bridge.listSettingsSections() : [];
      sectionList = (Array.isArray(sections) ? sections : [])
        .filter((section) => section && section.id)
        .map((section) => ({
          kind: 'setting',
          id: `setting:${section.id}`,
          title: String(section.label || section.id),
          sectionId: String(section.id),
        }));
    } catch {
      sectionList = [];
    }
    workspaces = workspaceList;
    sessions = sessionList;
    trashes = trashList;
    plugins = pluginList;
    settingsSections = sectionList;
    actions = buildActions();
    if (input) {
      scheduleContentSearch(input.value);
      rows = filterRows(input.value);
      paint();
    }
  }

  async function open() {
    if (root) {
      close();
      return;
    }
    if (contentTimer) clearTimeout(contentTimer);
    contentTimer = null;
    contentSeq += 1;
    contentRows = [];
    contentBusy = false;
    contentScanned = 0;
    contentQuery = '';
    const overlay = document.createElement('div');
    overlay.className = 'ss-qj-overlay';
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) close();
    });
    const panel = document.createElement('div');
    panel.className = 'ss-qj-panel';
    panelEl = panel;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', t('quickJumpTitle'));
    const head = document.createElement('div');
    head.className = 'ss-qj-head';
    head.textContent = t('quickJumpTitle');
    const field = document.createElement('input');
    field.className = 'ss-qj-input';
    field.type = 'text';
    field.placeholder = t('quickJumpPlaceholder');
    field.setAttribute('autocomplete', 'off');
    field.setAttribute('spellcheck', 'false');
    const hint = document.createElement('div');
    hint.className = 'ss-qj-hint';
    const currentKeys = typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : [];
    const hintParts = String(t('quickJumpHint')).split(/\s*·\s*/).filter(Boolean);
    const hintActions = document.createElement('div');
    hintActions.className = 'ss-qj-hintactions';
    for (const part of hintParts) {
      const segment = document.createElement('span');
      segment.textContent = part;
      hintActions.append(segment);
    }
    const keySegment = document.createElement('span');
    keySegment.className = 'ss-qj-keys';
    keySegment.title = t('quickJumpKeysHint');
    keySegment.textContent = Array.isArray(currentKeys) && currentKeys.length > 0
      ? formatShortcutKeys(currentKeys)
      : t('quickJumpKeysHint');
    hint.append(hintActions, keySegment);
    const container = document.createElement('div');
    container.className = 'ss-qj-list';
    container.setAttribute('role', 'listbox');
    const chips = document.createElement('div');
    chips.className = 'ss-qj-chips';
    chips.setAttribute('role', 'tablist');
    input = field;
    list = container;
    chipsEl = chips;
    chip = 'all';
    limit = PAGE;
    active = 0;
    renderChips();
    panel.append(head, field, chips, container, hint);
    overlay.append(panel);
    root = overlay;
    document.body.append(overlay);
    document.addEventListener('keydown', onKeyDown, true);
    field.addEventListener('input', onInput);
    container.addEventListener('scroll', onScroll);
    container.addEventListener('wheel', onWheel, { passive: false });
    field.focus();
    await reload(false);
    setTimeout(() => {
      lockPanelHeight();
    }, 0);
  }

  function toggle() {
    void open();
  }

  return { open, close, toggle };
}

function notifyHelpPlatform() {
  try {
    const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    const electron =
      /electron/i.test(ua) ||
      (typeof process !== 'undefined' && process.versions && process.versions.electron);
    if (electron) return /mac/i.test(ua) ? 'mac' : 'win';
  } catch (error) {
    /* fall through to web */
  }
  return 'web';
}

function copyPlainText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => false,
      );
    }
  } catch (error) {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'readonly');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return Promise.resolve(ok === true);
  } catch (error) {
    return Promise.resolve(false);
  }
}

/**
 * Anchored help popover used by the notification permission strip. It is built
 * with plain DOM on purpose: the plugin bundle has no react-dom, and the card
 * must escape the panel's overflow clipping (position: fixed on body).
 */
function openNotifyHelpCard(options) {
  const { anchor, title, steps, actions, closeLabel, onClose } = options;
  const root = document.createElement('div');
  root.className = 'ss-helpcard';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', title);
  const heading = document.createElement('h5');
  heading.textContent = title;
  root.appendChild(heading);
  const list = document.createElement('div');
  list.className = 'ss-helpsteps';
  steps.forEach((step, index) => {
    const item = document.createElement('div');
    item.className = 'ss-helpstep';
    const num = document.createElement('span');
    num.className = 'ss-helpnum';
    num.textContent = String(index + 1);
    const text = document.createElement('span');
    text.textContent = step;
    item.appendChild(num);
    item.appendChild(text);
    list.appendChild(item);
  });
  root.appendChild(list);
  const tail = document.createElement('span');
  tail.className = 'ss-helptail';
  root.appendChild(tail);
  const foot = document.createElement('div');
  foot.className = 'ss-helpactions';
  actions.forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ss-btn' + (action.primary ? '' : ' quiet');
    button.textContent = action.label;
    button.addEventListener('click', () => action.onClick());
    foot.appendChild(button);
  });
  root.appendChild(foot);
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'ss-helpclose';
  closeButton.setAttribute('aria-label', closeLabel || title);
  closeButton.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
  closeButton.addEventListener('click', () => close(true));
  root.appendChild(closeButton);
  document.body.appendChild(root);

  let disposed = false;
  const place = () => {
    if (disposed || !document.body.contains(anchor) || !document.body.contains(root)) return;
    const gap = 8;
    const margin = 8;
    const rect = anchor.getBoundingClientRect();
    const width = root.offsetWidth || 300;
    const height = root.offsetHeight || 160;
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(margin, Math.min(centerX - width / 2, window.innerWidth - width - margin));
    const above = rect.top - gap - height >= margin;
    const top = above ? rect.top - gap - height : rect.bottom + gap;
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
    root.classList.toggle('below', !above);
    const tailX = Math.max(14, Math.min(centerX - left - 5, width - 24));
    tail.style.left = `${Math.round(tailX)}px`;
  };
  place();

  const onResize = () => place();
  const onScroll = () => place();
  const onPointer = (event) => {
    if (disposed) return;
    if (root.contains(event.target) || anchor.contains(event.target)) return;
    close(true);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(true);
    }
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, true);
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey, true);

  function close(notify) {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    try {
      anchor.focus();
    } catch (error) {
      /* ignore */
    }
    if (notify === true && typeof onClose === 'function') onClose();
  }

  const first = foot.querySelector('button');
  if (first) first.focus();
  return { close, reposition: place };
}

function AutoCleanDialog(props) {
  const {
    t,
    draft,
    workspaces,
    candidates,
    selected,
    blankCount,
    busy,
    result,
    onToggle,
    onToggleAll,
    onPatch,
    onRun,
    onClose,
    onCleanBlank,
  } = props;
  const cancelRef = React.useRef(null);
  React.useEffect(() => {
    if (cancelRef.current && typeof cancelRef.current.focus === 'function') cancelRef.current.focus();
  }, []);
  React.useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose, busy]);

  const selectedCount = candidates.filter((item) => selected.has(item.id)).length;
  const selectedSize = candidates.reduce(
    (sum, item) => (selected.has(item.id) ? sum + (Number(item.sizeBytes) || 0) : sum),
    0,
  );
  const allSelected = candidates.length > 0 && candidates.every((item) => selected.has(item.id));
  const [excludeOpen, setExcludeOpen] = React.useState(true);
  const excludedCount = draft.excludedWorkspaces.length;
  const excludedNames = workspaces
    .filter((workspace) => draft.excludedWorkspaces.includes(workspace.id))
    .map((workspace) => workspace.label);
  const setAllExcluded = (value) => {
    onPatch({ excludedWorkspaces: value ? workspaces.map((workspace) => workspace.id) : [] });
  };

  const [summaryTip, setSummaryTip] = React.useState(null);
  const summaryTipTimerRef = React.useRef(0);
  const summaryRef = React.useRef(null);
  const clearSummaryTip = () => {
    if (summaryTipTimerRef.current) {
      clearTimeout(summaryTipTimerRef.current);
      summaryTipTimerRef.current = 0;
    }
    setSummaryTip(null);
  };
  const showSummaryTipSoon = () => {
    if (summaryTipTimerRef.current) clearTimeout(summaryTipTimerRef.current);
    summaryTipTimerRef.current = setTimeout(() => {
      const el = summaryRef.current;
      if (!el || typeof window === 'undefined') return;
      const rect = el.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 24);
      const center = rect.left + rect.width / 2;
      const centered = center - width / 2;
      const left = Math.max(12, Math.min(centered, window.innerWidth - width - 12));
      const tailLeft = Math.max(14, Math.min(center - left, width - 14));
      const below = rect.top < 220;
      setSummaryTip({ left, top: below ? rect.bottom + 8 : rect.top - 8, below, width, tailLeft });
    }, 260);
  };
  React.useEffect(() => {
    if (!draft.enabled) clearSummaryTip();
  }, [draft.enabled]);
  React.useEffect(() => {
    if (!summaryTip) return undefined;
    const hide = () => clearSummaryTip();
    const onKey = (event) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [summaryTip]);
  React.useEffect(() => () => {
    if (summaryTipTimerRef.current) clearTimeout(summaryTipTimerRef.current);
  }, []);

  const rowLabel = (title, hint, strong) =>
    React.createElement(
      'span',
      { className: 'ss-acrowlabel' + (strong ? ' ss-acrowlabel-strong' : '') },
      title,
      hint ? React.createElement('small', null, hint) : null,
    );
  const numInput = (value, onChange, max, step) => {
    const safeMax = Number.isFinite(max) ? max : 3650;
    const safeStep = Number.isFinite(step) ? step : 1;
    const bump = (delta) => {
      const next = (Number(value) || 0) + delta;
      onChange(Math.max(0, Math.min(safeMax, next)));
    };
    return React.createElement(
      'span',
      { className: 'ss-acnumwrap' },
      React.createElement('input', {
        className: 'ss-acnuminput',
        type: 'number',
        min: 0,
        max: safeMax,
        step: safeStep,
        value: Number.isFinite(value) ? value : 0,
        onChange: (event) => onChange(event.target.value === '' ? 0 : Number(event.target.value)),
      }),
      React.createElement(
        'span',
        { className: 'ss-acarrows' },
        React.createElement('button', {
          type: 'button',
          tabIndex: -1,
          className: 'ss-acarrow ss-acarrowup',
          'aria-label': t('autoCleanIncrease'),
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => bump(safeStep),
        }),
        React.createElement('button', {
          type: 'button',
          tabIndex: -1,
          className: 'ss-acarrow ss-acarrowdown',
          'aria-label': t('autoCleanDecrease'),
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => bump(-safeStep),
        }),
      ),
    );
  };
  const reasonNode = (reason) => {
    let text = t('autoCleanReasonBlank');
    if (reason.kind === 'idle') text = t('autoCleanReasonIdle').replace('{n}', String(reason.days));
    if (reason.kind === 'size') text = t('autoCleanReasonSize').replace('{size}', fmtBytes(reason.sizeBytes));
    return React.createElement('span', { className: 'ss-acreason', key: reason.kind }, text);
  };
  const actionRadio = (id, label) =>
    React.createElement(
      'label',
      { className: 'ss-radio', key: id },
      React.createElement('input', {
        type: 'radio',
        name: 'auto-clean-action',
        checked: draft.action === id,
        onChange: () => onPatch({ action: id }),
      }),
      label,
    );

  const workspaceChecks = workspaces.map((workspace) =>
    React.createElement(
      'label',
      { className: 'ss-acheck', key: workspace.id },
      React.createElement('input', {
        type: 'checkbox',
        checked: draft.excludedWorkspaces.includes(workspace.id),
        onChange: (event) => {
          const set = new Set(draft.excludedWorkspaces);
          if (event.target.checked) set.add(workspace.id);
          else set.delete(workspace.id);
          onPatch({ excludedWorkspaces: [...set] });
        },
      }),
      workspace.label,
    ),
  );

  const ruleCell = (title, hint, control) =>
    React.createElement(
      'div',
      { className: 'ss-ac-rule' },
      React.createElement(
        'div',
        { className: 'ss-ac-rule-row' },
        React.createElement(
          'div',
          { className: 'ss-ac-ruletext' },
          React.createElement('div', { className: 'ss-ac-rulelbl' }, title),
          hint ? React.createElement('div', { className: 'ss-ac-rulehint' }, hint) : null,
        ),
        React.createElement('div', { className: 'ss-ac-rulectl' }, control),
      ),
    );

  const rules = React.createElement(
    'section',
    { className: 'ss-autocleancard ss-autocleancardrules' + (draft.enabled ? '' : ' is-off') },
    React.createElement(
      'div',
      { className: 'ss-ac-master' },
      React.createElement('span', { className: 'ss-ac-masterlabel' }, t('autoCleanMaster')),
      React.createElement(Switch, {
        checked: draft.enabled,
        label: t('autoCleanMaster'),
        onChange: (value) => onPatch({ enabled: value }),
      }),
    ),
    React.createElement(
      'div',
      { className: 'ss-ac-masterhint', 'aria-live': 'polite' },
      draft.enabled ? t('autoCleanHintOn') : t('autoCleanHintOff'),
    ),
    React.createElement('div', { className: 'ss-ac-divider', 'aria-hidden': true }),
    React.createElement(
      'div',
      { className: 'ss-ac-rulegrid', inert: draft.enabled ? undefined : '' },
      ruleCell(
        t('autoCleanIdleLabel'),
        t('autoCleanIdleHint'),
        React.createElement(
          'span',
          { className: 'ss-acnum' },
          numInput(draft.idleDays, (value) => onPatch({ idleDays: value }), 3650, 1),
          React.createElement('span', { className: 'ss-acnumunit' }, t('autoCleanDaysUnit')),
        ),
      ),
      ruleCell(
        t('autoCleanBlankLabel'),
        t('autoCleanBlankHint'),
        React.createElement(Switch, {
          checked: draft.includeBlank,
          label: t('autoCleanBlankLabel'),
          onChange: (value) => onPatch({ includeBlank: value }),
        }),
      ),
      ruleCell(
        t('autoCleanSizeLabel'),
        t('autoCleanSizeHint'),
        React.createElement(
          'span',
          { className: 'ss-acnum' },
          numInput(draft.sizeMb, (value) => onPatch({ sizeMb: value }), 102400, 10),
          React.createElement('span', { className: 'ss-acnumunit' }, t('autoCleanSizeUnit')),
        ),
      ),
      ruleCell(
        t('autoCleanActionLabel'),
        null,
        React.createElement(
          'div',
          { className: 'ss-radios ss-radios-inline', role: 'radiogroup', 'aria-label': t('autoCleanActionLabel') },
          actionRadio('archive', t('autoCleanArchive')),
          actionRadio('trash', t('autoCleanTrash')),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-ac-rule ss-ac-rulespan' },
        React.createElement(
          'div',
          { className: 'ss-ac-rule-row' },
          React.createElement(
            'div',
            { className: 'ss-ac-exclheadtext' },
            React.createElement('div', { className: 'ss-ac-rulelbl' }, t('autoCleanExcludeLabel')),
            React.createElement(
              'div',
              { className: 'ss-ac-rulehint' },
              t('autoCleanExcludeCount')
                .replace('{n}', String(excludedCount))
                .replace('{total}', String(workspaces.length)),
            ),
          ),
          React.createElement(
            'div',
            { className: 'ss-ac-rule-actions' },
            excludeOpen
              ? React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-ac-linkbtn',
                    onClick: () => setAllExcluded(excludedCount < workspaces.length),
                  },
                  excludedCount >= workspaces.length && workspaces.length > 0
                    ? t('autoCleanClear')
                    : t('autoCleanSelectAll'),
                )
              : null,
            React.createElement(
              'button',
              { type: 'button', className: 'ss-btn tiny quiet', onClick: () => setExcludeOpen((value) => !value) },
              excludeOpen ? t('autoCleanCollapse') : t('autoCleanExpand'),
            ),
          ),
        ),
        workspaces.length > 0
          ? React.createElement(
              'div',
              { className: 'ss-ac-exclwrap' + (excludeOpen ? ' is-open' : '') },
              React.createElement(
                'div',
                { className: 'ss-ac-exclinner' },
                React.createElement(
                  'div',
                  { className: 'ss-ac-excllist' },
                  React.createElement('div', { className: 'ss-acchecks' }, workspaceChecks),
                ),
              ),
            )
          : null,
      ),
    ),
  );

  const conditionParts = [];
  if (draft.idleDays > 0) conditionParts.push(t('autoCleanCondIdle').replace('{n}', String(draft.idleDays)));
  if (draft.sizeMb > 0) conditionParts.push(t('autoCleanCondSize').replace('{n}', String(draft.sizeMb)));
  if (draft.includeBlank) conditionParts.push(t('autoCleanCondBlank'));
  const conditionsText =
    conditionParts.length > 0 ? conditionParts.join(t('autoCleanListSeparator')) : t('autoCleanCondNone');
  const actionText = t(draft.action === 'archive' ? 'autoCleanArchive' : 'autoCleanTrash');
  const excludeAllText =
    excludedCount > 0 ? excludedNames.join(t('autoCleanListSeparator')) : t('autoCleanExcludeNone');
  const excludeText =
    excludedCount > 3
      ? `${excludedNames.slice(0, 3).join(t('autoCleanListSeparator'))} ${t('autoCleanExcludeMore')
          .replace('{n}', String(excludedCount))
          .replace('{rest}', String(excludedCount - 3))}`
      : excludeAllText;
  const ruleSummaryText = t('autoCleanRuleSummary')
    .replace('{conditions}', conditionsText)
    .replace('{action}', actionText)
    .replace('{exclude}', excludeAllText);
  const summarySegments = t('autoCleanRuleSummary').split(/\{(?:conditions|action|exclude)\}/);
  const summaryLabel = (text) =>
    text ? React.createElement('span', { className: 'ss-ac-rslabel' }, text) : null;
  const summaryValue = (text) =>
    React.createElement('span', { className: 'ss-ac-rsval' }, text);
  const ruleSummary = React.createElement(
    'div',
    {
      className: 'ss-ac-rule-summary' + (draft.enabled ? '' : ' is-off'),
      ref: summaryRef,
      tabIndex: draft.enabled ? 0 : -1,
      'aria-label': ruleSummaryText,
      onMouseEnter: draft.enabled ? showSummaryTipSoon : undefined,
      onMouseLeave: draft.enabled ? clearSummaryTip : undefined,
      onFocus: draft.enabled ? showSummaryTipSoon : undefined,
      onBlur: draft.enabled ? clearSummaryTip : undefined,
    },
    summaryLabel(summarySegments[0]),
    summaryValue(conditionsText),
    summaryLabel(summarySegments[1]),
    summaryValue(actionText),
    summaryLabel(summarySegments[2]),
    summaryValue(excludeText),
    summaryLabel(summarySegments[3]),
  );
  const summaryTipRows = [
    { label: t('autoCleanTipConditions'), value: conditionsText },
    { label: t('autoCleanTipAction'), value: actionText },
    { label: t('autoCleanTipExclude'), value: excludeAllText },
  ];
  const summaryTipNode = summaryTip
    ? React.createElement(
        'div',
        {
          className: 'ss-ac-summarytip' + (summaryTip.below ? ' below' : ''),
          role: 'tooltip',
          style: {
            left: summaryTip.left,
            top: summaryTip.top,
            width: summaryTip.width,
            transform: summaryTip.below ? 'none' : 'translateY(-100%)',
          },
        },
        summaryTipRows.map((row) =>
          React.createElement(
            'div',
            { className: 'ss-ac-tiprow', key: row.label },
            React.createElement('span', { className: 'ss-ac-tiplane' }, row.label),
            React.createElement('span', { className: 'ss-ac-tipvalue' }, row.value),
          ),
        ),
        React.createElement('span', {
          className: 'ss-ac-summarytip-tail',
          style: { left: summaryTip.tailLeft },
        }),
      )
    : null;

  const candidatesSize = candidates.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
  const scope = props.scope || { scanned: 0, running: 0, archived: 0, pinned: 0, current: 0, workspace: 0 };
  const excludedParts = [];
  if (scope.running > 0) excludedParts.push(t('autoCleanExcludeRunning').replace('{n}', String(scope.running)));
  if (scope.archived > 0) excludedParts.push(t('autoCleanExcludeArchived').replace('{n}', String(scope.archived)));
  if (scope.pinned > 0) excludedParts.push(t('autoCleanExcludePinned').replace('{n}', String(scope.pinned)));
  if (scope.current > 0) excludedParts.push(t('autoCleanExcludeCurrent').replace('{n}', String(scope.current)));
  const scannedText = t('autoCleanScanned').replace('{n}', String(Number(scope.scanned) || 0));
  const idleText = draft.idleDays > 0 ? `${draft.idleDays} ${t('autoCleanDaysUnit')}` : '—';
  const sizeText = draft.sizeMb > 0 ? `${draft.sizeMb} ${t('autoCleanSizeUnit')}` : '—';
  const blankText = draft.includeBlank ? t('autoCleanBlankIncluded') : t('autoCleanBlankExcluded');
  const emptyHint = t('autoCleanEmptyHint')
    .replace('{days}', idleText)
    .replace('{size}', sizeText)
    .replace('{blank}', blankText);

  const emptyNode = React.createElement(
    'div',
    { className: 'ss-ac-empty' },
    React.createElement(
      'span',
      { className: 'ss-ac-emptyicon' },
      React.createElement(
        'svg',
        {
          width: 22,
          height: 22,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        React.createElement('path', { d: 'M4 13.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5' }),
        React.createElement('path', { d: 'M4 13.5 6.5 5A2 2 0 0 1 8.4 3.5h7.2A2 2 0 0 1 17.5 5L20 13.5' }),
        React.createElement('path', { d: 'M4 13.5h4l1.5 2.5h5L16 13.5h4' }),
      ),
    ),
    React.createElement('span', { className: 'ss-ac-emptytitle' }, t('autoCleanEmptyTitle')),
    React.createElement('span', { className: 'ss-ac-emptyhint' }, emptyHint),
    React.createElement(
      'div',
      { className: 'ss-ac-emptyaction' },
      blankCount > 0 && draft.enabled
        ? React.createElement(
            'button',
            { type: 'button', className: 'ss-btn tiny quiet ss-ac-emptylink', onClick: onCleanBlank },
            `${t('autoCleanOnlyBlank')}（${blankCount}）`,
          )
        : null,
    ),
  );

  const listItems = candidates.map((item) =>
    React.createElement(
      draft.enabled ? 'label' : 'div',
      { className: 'ss-acitem', key: item.id },
      draft.enabled
        ? React.createElement('input', {
            type: 'checkbox',
            checked: selected.has(item.id),
            onChange: () => onToggle(item.id),
          })
        : null,
      React.createElement(
        'span',
        { className: 'ss-acitemmain' },
        React.createElement('span', { className: 'ss-acitemtitle' }, item.title || item.id),
        React.createElement(
          'span',
          { className: 'ss-acitemmeta' },
          React.createElement('span', null, item.workspaceLabel || item.workspaceTitle || ''),
          React.createElement('span', null, fmtBytes(Number(item.sizeBytes) || 0)),
          React.createElement('span', null, fmtWhen(item.updatedAt)),
        ),
      ),
      React.createElement('span', { className: 'ss-acreasons' }, item.reasons.map(reasonNode)),
    ),
  );

  const preview = React.createElement(
    'section',
    { className: 'ss-autocleancard ss-autocleancardpreview' + (draft.enabled ? '' : ' is-off') },
    React.createElement(
      'div',
      { className: 'ss-ac-cardhead' },
      React.createElement('span', { className: 'ss-ac-cardtitle' }, t('autoCleanPreview')),
      React.createElement(
        'span',
        { className: 'ss-ac-summary' },
        `${scannedText} · ${t('autoCleanHit').replace('{n}', String(candidates.length))} · ${fmtBytes(candidatesSize)}`,
      ),
    ),
    excludedParts.length > 0
      ? React.createElement(
          'div',
          { className: 'ss-ac-excluded' },
          t('autoCleanExcludeLine').replace('{items}', excludedParts.join(' / ')),
        )
      : null,
    candidates.length > 0 && draft.enabled
      ? React.createElement(
          'div',
          { className: 'ss-ac-toolbar' },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-btn quiet', onClick: onToggleAll },
            allSelected ? t('autoCleanClear') : t('autoCleanSelectAll'),
          ),
          blankCount > 0
            ? React.createElement(
                'button',
                { type: 'button', className: 'ss-btn quiet', onClick: onCleanBlank },
                `${t('autoCleanOnlyBlank')}（${blankCount}）`,
              )
            : null,
        )
      : null,
    candidates.length > 0
      ? React.createElement(
          React.Fragment,
          null,
          React.createElement('div', { className: 'ss-aclist' }, listItems),
        )
      : emptyNode,
    !draft.enabled && candidates.length > 0
      ? React.createElement('div', { className: 'ss-ac-offhint' }, t('autoCleanOffHint'))
      : null,
  );

  const resultHasErrors = !!(result && result.errors.length > 0);
  const resultNode = result
    ? React.createElement(
        'div',
        { className: 'ss-acresult' },
        React.createElement(
          'div',
          { className: 'ss-acresulthead' },
          React.createElement(
            'span',
            { className: 'ss-acresulticon', 'data-tone': resultHasErrors ? 'error' : 'success' },
            resultHasErrors
              ? React.createElement(AlertIcon, { size: 18 })
              : React.createElement(CheckCircleIcon, { size: 18 }),
          ),
          React.createElement(
            'div',
            null,
            React.createElement('div', { className: 'ss-acresulttitle' }, t('autoCleanResultTitle')),
            React.createElement(
              'div',
              { className: 'ss-acresultline' },
              t('autoCleanResultDone').replace('{n}', String(result.done)),
            ),
          ),
        ),
        resultHasErrors
          ? React.createElement(
              'div',
              { className: 'ss-acresulterrors' },
              React.createElement(
                'div',
                { className: 'ss-acresulterrline' },
                t('autoCleanResultFailed').replace('{n}', String(result.errors.length)),
              ),
              React.createElement(
                'ul',
                null,
                result.errors.slice(0, 8).map((error, index) =>
                  React.createElement(
                    'li',
                    { key: index },
                    `${error.title || error.sessionId || ''}${error.message ? '：' + error.message : ''}`,
                  ),
                ),
              ),
              result.errors.length > 8
                ? React.createElement(
                    'div',
                    { className: 'ss-acresultmore' },
                    t('autoCleanResultMore').replace('{n}', String(result.errors.length - 8)),
                  )
                : null,
            )
          : null,
      )
    : null;

  const foot = result
    ? React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn primary', onClick: onClose },
          t('autoCleanResultClose'),
        ),
      )
    : React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        React.createElement(
          'div',
          { className: 'ss-ac-footleft' },
          draft.enabled
            ? React.createElement(
                'span',
                { className: 'ss-acfootinfo' },
                selectedCount > 0
                  ? t('autoCleanSelected')
                      .replace('{n}', String(selectedCount))
                      .replace('{size}', fmtBytes(selectedSize))
                  : '',
              )
            : React.createElement('span', { className: 'ss-acfootinfo' }, t('autoCleanOffInfo')),
        ),
        draft.enabled
          ? React.createElement(
              React.Fragment,
              null,
              React.createElement(
                'button',
                { type: 'button', className: 'ss-btn', onClick: onClose, ref: cancelRef, disabled: busy },
                t('cancel'),
              ),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-btn primary',
                  disabled: busy || selectedCount === 0,
                  onClick: onRun,
                },
                busy ? t('autoCleanRunning') : t('autoCleanRun'),
              ),
            )
          : React.createElement(
              'button',
              { type: 'button', className: 'ss-btn', onClick: onClose, ref: cancelRef, disabled: busy },
              t('close'),
            ),
      );

  return React.createElement(
    'div',
    {
      className: 'ss-overlay',
      role: 'presentation',
      onMouseDown: (event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      },
    },
    React.createElement(
      'div',
      {
        className: 'ss-modal ss-autocleanmodal' + (result ? ' is-result' : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('autoCleanTitle'),
      },
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-modalclose',
          onClick: onClose,
          disabled: busy,
          'aria-label': t('close'),
        },
        '×',
      ),
      React.createElement('h3', null, t('autoCleanTitle')),
      summaryTipNode,
      React.createElement(
        'div',
        { className: 'ss-autocleanbody' },
        resultNode || React.createElement(React.Fragment, null, rules, ruleSummary, preview),
      ),
      foot,
    ),
  );
}

function MainPanel(props) {
  const { t, bridge, getSessions } = props;
  // 自动整理（P1-1）：默认关闭，打开弹层时按当前规则只读预演，确认后再执行。
  const [autoCleanOpen, setAutoCleanOpen] = React.useState(false);
  const [autoCleanDraft, setAutoCleanDraft] = React.useState(null);
  const [autoCleanSelected, setAutoCleanSelected] = React.useState(() => new Set());
  const [autoCleanBusy, setAutoCleanBusy] = React.useState(false);
  const [autoCleanResult, setAutoCleanResult] = React.useState(null);
  // Paint the last snapshot immediately (stale-while-revalidate) instead of an
  // empty page: bootstrap decodes every session log on the host's first call.
  const [boot, setBoot] = React.useState(() => readBootstrapCache());
  const [loadError, setLoadError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [tab, setTab] = React.useState('sessions');
  const [statsRange, setStatsRange] = React.useState(0);
  const [statsWorkspace, setStatsWorkspace] = React.useState('all');
  const [statsMetric, setStatsMetric] = React.useState('size');
  const [statsOpen, setStatsOpen] = React.useState(false);
  const [statsClosing, setStatsClosing] = React.useState(false);
  const [statsRect, setStatsRect] = React.useState(null);
  const statsBtnRef = React.useRef(null);
  const statsCloseTimerRef = React.useRef(null);
  const [drawerWidth, setDrawerWidth] = React.useState(() => {
    const stored = Number(readUiPrefs().drawerWidth);
    return Number.isFinite(stored) && stored > 0 ? stored : DRAWER_DEFAULT_WIDTH;
  });
  const [drawerTip, setDrawerTip] = React.useState(null);
  const drawerTipTimerRef = React.useRef(null);
  const drawerTipPosRef = React.useRef({ x: 0, y: 0 });
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchClosing, setSearchClosing] = React.useState(false);
  const [searchRect, setSearchRect] = React.useState(null);
  const searchBtnRef = React.useRef(null);
  const searchCloseTimerRef = React.useRef(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchWorkspace, setSearchWorkspace] = React.useState('all');
  const [searchDays, setSearchDays] = React.useState(0);
  const [searchRoles, setSearchRoles] = React.useState('all');
  const [searchBusy, setSearchBusy] = React.useState(false);
  const [searchTouched, setSearchTouched] = React.useState(false);
  const [searchMatches, setSearchMatches] = React.useState([]);
  const [searchScanned, setSearchScanned] = React.useState(0);
  const [searchTruncated, setSearchTruncated] = React.useState(false);
  const searchAbortRef = React.useRef(0);
  const searchSigRef = React.useRef('');
  const [qjKeys, setQjKeys] = React.useState(() => (typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : []));
  React.useEffect(() => {
    if (typeof bridge?.subscribeShortcutKeys !== 'function') return undefined;
    return bridge.subscribeShortcutKeys((keys) => setQjKeys(Array.isArray(keys) ? keys : []));
  }, []);
  React.useEffect(() => {
    const onSwitchTab = (event) => {
      const detail = event && event.detail ? event.detail : {};
      if (typeof detail.tab === 'string') setTab(detail.tab);
      if (typeof detail.query === 'string') setQuery(detail.query);
      if (typeof detail.panelQuery === 'string') setPanelQuery(detail.panelQuery);
      if (typeof bridge?.takePendingTab === 'function') bridge.takePendingTab();
    };
    const onRefresh = () => setReloadKey((key) => key + 1);
    window.addEventListener('dsh-keeper:switch-tab', onSwitchTab);
    window.addEventListener('dsh-keeper:refresh', onRefresh);
    return () => {
      window.removeEventListener('dsh-keeper:switch-tab', onSwitchTab);
      window.removeEventListener('dsh-keeper:refresh', onRefresh);
    };
  }, []);
  React.useEffect(() => {
    const pending = typeof bridge?.takePendingTab === 'function' ? bridge.takePendingTab() : null;
    if (!pending) return;
    if (typeof pending.tab === 'string') setTab(pending.tab);
    if (typeof pending.query === 'string') setQuery(pending.query);
    if (typeof pending.panelQuery === 'string') setPanelQuery(pending.panelQuery);
  }, []);
  const [query, setQuery] = React.useState('');
  const [panelQuery, setPanelQuery] = React.useState('');
  const [scopeFilter, setScopeFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [originFilter, setOriginFilter] = React.useState('all');
  const [copiedId, setCopiedId] = React.useState(null);
  const [othersOpen, setOthersOpen] = React.useState(false);
  const [showBackTop, setShowBackTop] = React.useState(false);
  const rootRef = React.useRef(null);
  const exportAnchorRef = React.useRef(null);
  const panelsListRef = React.useRef(null);
  const paneRef = React.useRef(null);
  const [sort, setSort] = React.useState(() => {
    const value = readUiPrefs().sort;
    return value === 'size' || value === 'title' ? value : 'updated';
  });
  const [sortOpen, setSortOpen] = React.useState(false);
  const [visiblePaths, setVisiblePaths] = React.useState(() => new Set(readPrefList('visiblePaths')));
  const [collapsedGroups, setCollapsedGroups] = React.useState(() => new Set(readPrefList('collapsedGroups')));
  const [closingGroups, setClosingGroups] = React.useState(() => new Set());
  const groupTimersRef = React.useRef(new Map());
  const groupNodeRefs = React.useRef(new Map());
  const openingGroupsRef = React.useRef(new Set());
  const [sessionStatusFilter, setSessionStatusFilter] = React.useState(() => {
    const value = readUiPrefs().sessionStatusFilter;
    return value === 'running' || value === 'archived' || value === 'blank' ? value : 'all';
  });
  const [selected, setSelected] = React.useState(() => new Set());
  const [toast, setToast] = React.useState(null);
  // Hovering (or focusing) an undo toast pauses its dismissal timer; moving the
  // pointer away restarts the full 5s window.
  const [toastHovered, setToastHovered] = React.useState(false);
  const [confirm, setConfirm] = React.useState(null);
  const [outcome, setOutcome] = React.useState(null);
  const [tick, setTick] = React.useState(0);
  const [reloadKey, setReloadKey] = React.useState(0);
  const bootJsonRef = React.useRef('');
  const [hidden, setHidden] = React.useState(() => new Set());
  const [inventory, setInventory] = React.useState(null);
  const [pluginUpdates, setPluginUpdates] = React.useState(() => readUpdateCache());
  const [updatesBannerClosed, setUpdatesBannerClosed] = React.useState(false);
  // After checking, temporarily show only plugins with updates; the snapshot
  // restores the user's previous filters when they leave the view.
  const [updatesOnly, setUpdatesOnly] = React.useState(false);
  const updatesOnlySnapshotRef = React.useRef(null);
  const [updatesBusy, setUpdatesBusy] = React.useState(false);
  const [updatesError, setUpdatesError] = React.useState('');
  const [updatingKey, setUpdatingKey] = React.useState('');
  // Which row's "可更新至" tag the pointer is on. While it is on the tag the row
  // tooltip goes silent, so only the tag's own hint is visible.
  const [updateTagHoverKey, setUpdateTagHoverKey] = React.useState('');
  const [pendingEffect, setPendingEffect] = React.useState(null);
  const pendingEffectTimerRef = React.useRef(null);
  React.useEffect(
    () => () => {
      if (pendingEffectTimerRef.current) clearTimeout(pendingEffectTimerRef.current);
      pendingEffectTimerRef.current = null;
    },
    [],
  );
  const [updatePhase, setUpdatePhase] = React.useState(null);
  // Seconds spent in the current update; ticked by the progress poller so the
  // running dialog can show progress instead of a frozen sentence.
  const [updateElapsed, setUpdateElapsed] = React.useState(0);
  const [profileOverrides, setProfileOverrides] = React.useState([]);
  const [expandedPanels, setExpandedPanels] = React.useState(() => new Set());
  // Collapsing keeps the detail block mounted for one short transition so the
  // grid row can animate from 1fr to 0fr before the node is removed.
  const [closingDetails, setClosingDetails] = React.useState(() => new Set());
  const detailTimersRef = React.useRef(new Map());
  const detailNodeRefs = React.useRef(new Map());
  // Sidebar panels that were seen while enabled: when a plugin is disabled at
  // runtime its sidebar registration disappears, so we remember the row and
  // keep offering "Enable" right where the user disabled it.
  const panelMemoryRef = React.useRef(
    new Map(Object.entries((bridge && bridge.panelMemory) || {})),
  );
  const panelMemoryJsonRef = React.useRef('');
  const [translations, setTranslations] = React.useState({});
  const [exportTarget, setExportTarget] = React.useState(null);
  const [exportMerge, setExportMerge] = React.useState(null);
  const [exportFormat, setExportFormat] = React.useState('md');
  const toastTimer = React.useRef(null);
  const [notifyPermission, setNotifyPermission] = React.useState(() => notificationPermission());
  const [notifyHelpOpen, setNotifyHelpOpen] = React.useState(false);
  const notifyHelpAnchorRef = React.useRef(null);
  const [notifyBusy, setNotifyBusy] = React.useState(false);
  const notifyFileRef = React.useRef(null);
  const pendingSoundGroupRef = React.useRef('normal');
  const notifySaveTimerRef = React.useRef(null);
  const [notifyLog, setNotifyLog] = React.useState(() => readNotifyLog());
  const [notifyVisible, setNotifyVisible] = React.useState(30);
  const [notifyCollapsed, setNotifyCollapsed] = React.useState(() => readUiPrefs().notifyCollapsed === true);
  const notifyLogRef = React.useRef(null);
  const notifyActionsRef = React.useRef(null);
  const notifyLogLayoutRef = React.useRef({ firstId: null, scrollHeight: 0 });
  const notifyShown = Math.min(notifyVisible, notifyLog.length);
  const [notifyHint, setNotifyHint] = React.useState(null);
  const notifyHintTimerRef = React.useRef(null);
  const notifyHintKeyRef = React.useRef(0);
  const notifyLoadAtRef = React.useRef(0);

  React.useEffect(() => {
    const onLog = (event) => {
      setNotifyLog(event && Array.isArray(event.detail) ? event.detail : readNotifyLog());
    };
    const onStorage = (event) => {
      if (!event || event.key === NOTIFY_LOG_KEY) setNotifyLog(readNotifyLog());
      if (event && event.key === UI_PREFS_KEY) {
        setNotifyCollapsed(readUiPrefs().notifyCollapsed === true);
      }
    };
    window.addEventListener('dsh-keeper:notify-log', onLog);
    window.addEventListener('storage', onStorage);
    setNotifyLog(readNotifyLog());
    return () => {
      window.removeEventListener('dsh-keeper:notify-log', onLog);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // The permission is granted outside the app (OS settings / site settings), so
  // re-read it whenever the window regains focus or the tab becomes visible.
  React.useEffect(() => {
    const refresh = () => setNotifyPermission(notificationPermission());
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  React.useEffect(() => {
    if (notifyHelpOpen && notifyPermission !== 'denied') setNotifyHelpOpen(false);
  }, [notifyHelpOpen, notifyPermission]);

  React.useEffect(() => {
    if (!notifyHelpOpen) return undefined;
    const anchor = notifyHelpAnchorRef.current;
    if (!anchor) {
      setNotifyHelpOpen(false);
      return undefined;
    }
    const platform = notifyHelpPlatform();
    const steps =
      platform === 'win'
        ? [t('notifyHelpWinStep1'), t('notifyHelpWinStep2'), t('notifyHelpWinStep3')]
        : platform === 'mac'
          ? [t('notifyHelpMacStep1'), t('notifyHelpMacStep2'), t('notifyHelpMacStep3')]
          : [t('notifyHelpWebStep1'), t('notifyHelpWebStep2'), t('notifyHelpWebStep3')];
    const actions = [];
    if (platform === 'win') {
      actions.push({
        label: t('notifyHelpCopyPath'),
        onClick: () => {
          copyPlainText('ms-settings:notifications').then((ok) => {
            if (ok) notifyNote(anchor, t('notifyHelpCopied'));
          });
        },
      });
    }
    actions.push({
      label: t('notifyRecheck'),
      primary: true,
      onClick: () => {
        const next = notificationPermission();
        setNotifyPermission(next);
        if (next === 'granted') {
          notifyNote(anchor, t('notifyPermissionGrantedToast'), 'success');
          help.close();
          setNotifyHelpOpen(false);
        } else {
          notifyNote(anchor, t('notifyRecheckHelp'), 'warning');
        }
      },
    });
    const help = openNotifyHelpCard({
      anchor,
      title: t('notifyHelpTitle'),
      steps,
      actions,
      closeLabel: t('close'),
      onClose: () => setNotifyHelpOpen(false),
    });
    return () => help.close();
  }, [notifyHelpOpen]);

  React.useEffect(() => {
    const el = notifyLogRef.current;
    const prev = notifyLogLayoutRef.current;
    const firstId = notifyLog.length > 0 ? notifyLog[0].id : null;
    if (!el) {
      notifyLogLayoutRef.current = { firstId, scrollHeight: 0 };
      return;
    }
    if (prev.firstId !== null && prev.scrollHeight > 0 && firstId !== prev.firstId && el.scrollTop > 0) {
      el.scrollTop += el.scrollHeight - prev.scrollHeight;
    }
    notifyLogLayoutRef.current = { firstId, scrollHeight: el.scrollHeight };
  }, [notifyLog, notifyVisible]);

  React.useEffect(() => {
    const logEl = notifyLogRef.current;
    const actionsEl = notifyActionsRef.current;
    if (!logEl || !actionsEl) return undefined;
    const sync = () => {
      const row = logEl.querySelector('.ss-notifylogrow');
      if (!row || notifyCollapsed || !row.getClientRects().length) {
        actionsEl.style.paddingRight = '';
        return;
      }
      actionsEl.style.paddingRight = '';
      const delta = actionsEl.getBoundingClientRect().right - row.getBoundingClientRect().right;
      actionsEl.style.paddingRight = delta > 0 ? `${Math.round(delta)}px` : '';
    };
    sync();
    const delays = [0, 60, 180, 400, 800].map((ms) => setTimeout(sync, ms));
    const interval = setInterval(sync, 250);
    const stopInterval = setTimeout(() => clearInterval(interval), 3000);
    let frame = 0;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      frame = window.requestAnimationFrame(sync);
    }
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(sync);
      observer.observe(logEl);
    }
    logEl.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      delays.forEach((id) => clearTimeout(id));
      clearInterval(interval);
      clearTimeout(stopInterval);
      if (frame) window.cancelAnimationFrame(frame);
      if (observer) observer.disconnect();
      logEl.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [notifyLog, notifyVisible, tab, notifyCollapsed]);



  React.useEffect(
    () => () => {
      if (notifyHintTimerRef.current) clearTimeout(notifyHintTimerRef.current);
    },
    [],
  );

  const showNotifyHint = (text) => {
    if (notifyHintTimerRef.current) clearTimeout(notifyHintTimerRef.current);
    notifyHintKeyRef.current += 1;
    setNotifyHint({ text, key: notifyHintKeyRef.current });
    notifyHintTimerRef.current = setTimeout(() => {
      notifyHintTimerRef.current = null;
      setNotifyHint(null);
    }, 1600);
  };

  const loadMoreNotify = () => {
    if (notifyShown >= notifyLog.length) return;
    const now = Date.now();
    if (now - notifyLoadAtRef.current < 250) return;
    notifyLoadAtRef.current = now;
    const next = Math.min(notifyShown + 30, notifyLog.length);
    setNotifyVisible(next);
    showNotifyHint(
      next >= notifyLog.length ? t('notifyLoadedAll') : t('notifyLoadedN').replace('{n}', String(next - notifyShown)),
    );
  };

  const handleNotifyScroll = (event) => {
    const el = event.currentTarget;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadMoreNotify();
  };

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const onSettings = (event) => {
      const patch = event && event.detail;
      if (!patch || typeof patch !== 'object') return;
      setBoot((previous) => {
        if (!previous) return previous;
        const state = previous.state ?? {};
        const current = state.settings ?? {};
        const next = { ...current, ...patch };
        if (patch.notifications) {
          next.notifications = { ...(current.notifications ?? {}), ...patch.notifications };
        }
        return { ...previous, state: { ...state, settings: next } };
      });
    };
    window.addEventListener('dsh-keeper:settings', onSettings);
    return () => {
      window.removeEventListener('dsh-keeper:settings', onSettings);
    };
  }, []);

  const refresh = () => setReloadKey((key) => key + 1);

  React.useEffect(() => {
    writeUiPrefs({ sort });
  }, [sort]);

  React.useEffect(() => {
    writeUiPrefs({ visiblePaths: [...visiblePaths] });
  }, [visiblePaths]);

  React.useEffect(() => {
    writeUiPrefs({ collapsedGroups: [...collapsedGroups] });
  }, [collapsedGroups]);

  React.useEffect(() => {
    writeUiPrefs({ sessionStatusFilter });
  }, [sessionStatusFilter]);

  // Live sync: the DSH client already owns the session catalog, so re-running
  // the full bootstrap every 8 seconds is unnecessary. Subscribe to the
  // catalog, patch running/title immediately, and ask the host for the
  // expensive per-session details (size, message count) only for rows that
  // changed. A slow reconcile keeps this correct if an event is ever missed,
  // and deployments without the catalog keep the old visible poll.
  React.useEffect(() => {
    let alive = true;
    let pollTimer = null;
    let loadTimer = null;
    let detailTimer = null;
    let unsubscribe = null;
    let live = false;
    let latestSnapshot = null;
    const detailAt = new Map();
    const detailQueue = new Set();

    const load = async () => {
      try {
        const value = await loadBootstrap(bridge, { force: true });
        if (!alive) return;
        const json = JSON.stringify(value);
        // Only re-render when the snapshot actually changed: an idle page must
        // not repaint on every reconcile tick.
        if (json !== bootJsonRef.current) {
          bootJsonRef.current = json;
          setBoot(value);
          setHidden(new Set(value?.state?.hiddenPanels ?? []));
        }
        setLoadError(null);
        return value;
      } catch (error) {
        if (alive) setLoadError(error?.message || String(error));
        return null;
      }
    };

    const readCatalog = () => {
      try {
        const sessions = typeof getSessions === 'function' ? getSessions() : null;
        const list = sessions && sessions.list;
        if (!list || typeof list.getSnapshot !== 'function' || typeof list.subscribe !== 'function') return null;
        return list;
      } catch (error) {
        return null;
      }
    };

    const applyCatalog = (snapshot) => {
      if (!snapshot || !snapshot.byId) return;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const summary = snapshot.byId[session.id];
            if (!summary) return session;
            const running = Boolean(summary.running);
            const title = typeof summary.title === 'string' && summary.title ? summary.title : session.title;
            if (running === session.running && title === session.title) return session;
            sessionsChanged = true;
            changed = true;
            return { ...session, running, title };
          });
          return sessionsChanged ? { ...workspace, sessions } : workspace;
        });
        return changed ? { ...prev, workspaces } : prev;
      });
    };

    const applyDetails = (rows) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      const byId = new Map();
      for (const row of rows) {
        if (row && typeof row.id === 'string') byId.set(row.id, row);
      }
      if (byId.size === 0) return;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const detail = byId.get(session.id);
            if (!detail) return session;
            const summary = latestSnapshot && latestSnapshot.byId ? latestSnapshot.byId[session.id] : null;
            sessionsChanged = true;
            changed = true;
            return {
              ...session,
              ...detail,
              running: summary ? Boolean(summary.running) : Boolean(detail.running),
            };
          });
          return sessionsChanged ? { ...workspace, sessions } : workspace;
        });
        if (!changed) return prev;
        const next = { ...prev, workspaces };
        bootJsonRef.current = JSON.stringify(next);
        return next;
      });
    };

    const flushDetails = () => {
      detailTimer = null;
      const ids = [...detailQueue];
      detailQueue.clear();
      if (!alive || ids.length === 0) return;
      void (async () => {
        try {
          const value = await bridge.api('sessionDetails', { sessionIds: ids });
          if (!alive) return;
          applyDetails(value?.sessions ?? []);
          const now = Date.now();
          for (const id of ids) detailAt.set(id, now);
        } catch (error) {
          // Detail refresh is best effort; the reconcile pass retries later.
        }
      })();
    };

    const queueDetail = (id, running) => {
      const now = Date.now();
      const last = detailAt.get(id) || 0;
      // Running sessions change constantly; 15s is enough to keep their size
      // and message count fresh without re-reading a growing log per event.
      if (now - last < (running ? 15000 : 2000)) return;
      detailAt.set(id, now);
      detailQueue.add(id);
      if (!detailTimer) detailTimer = setTimeout(flushDetails, 700);
    };

    const scheduleLoad = () => {
      if (loadTimer) return;
      loadTimer = setTimeout(() => {
        loadTimer = null;
        void load();
      }, 1200);
    };

    const handleCatalog = () => {
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const list = readCatalog();
      if (!list) return;
      const snapshot = list.getSnapshot();
      const previous = latestSnapshot;
      latestSnapshot = snapshot;
      if (!snapshot || !Array.isArray(snapshot.ids) || !snapshot.byId) return;
      if (!previous || !Array.isArray(previous.ids) || !previous.byId) {
        scheduleLoad();
        return;
      }
      const previousIds = new Set(previous.ids);
      const ids = new Set(snapshot.ids);
      let structural = ids.size !== previousIds.size;
      if (!structural) {
        for (const id of ids) {
          if (!previousIds.has(id)) {
            structural = true;
            break;
          }
        }
      }
      // Added/removed sessions need the bootstrap (workspace and trash data);
      // in-place changes are patched from the catalog directly.
      if (structural) {
        scheduleLoad();
        return;
      }
      let rowChanged = false;
      for (const id of ids) {
        const before = previous.byId[id];
        const now = snapshot.byId[id];
        if (!now) continue;
        if (!before || before.running !== now.running) {
          rowChanged = true;
          queueDetail(id, Boolean(now.running));
        } else if (before.updatedAt !== now.updatedAt || before.title !== now.title) {
          queueDetail(id, Boolean(now.running));
        }
      }
      if (rowChanged) applyCatalog(snapshot);
    };

    const startPolling = (interval) => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (!live && tryLive()) startPolling(300000);
        void load();
      }, interval);
    };

    const tryLive = () => {
      const list = readCatalog();
      if (!list) return false;
      try {
        latestSnapshot = list.getSnapshot();
        unsubscribe = list.subscribe(handleCatalog);
      } catch (error) {
        unsubscribe = null;
        return false;
      }
      live = true;
      return true;
    };

    // With a live catalog the fallback poll only reconciles rare drift; without
    // it the plugin keeps the old visible-only poll.
    if (tryLive()) startPolling(300000);
    else startPolling(60000);
    void load();

    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!live) tryLive();
      const list = readCatalog();
      if (list) latestSnapshot = list.getSnapshot();
      void load();
    };
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      alive = false;
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch (error) {
          /* dispose is best effort */
        }
      }
      if (pollTimer) clearInterval(pollTimer);
      if (loadTimer) clearTimeout(loadTimer);
      if (detailTimer) clearTimeout(detailTimer);
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [reloadKey]);

  const notifySettings = normalizeNotifySettings(
    boot && boot.state && boot.state.settings ? boot.state.settings.notifications : null,
  );

  const notifyOpenSession = (sessionId) => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
    } catch (error) {
      /* ignore */
    }
    if (sessionId && bridge && typeof bridge.openSession === 'function') {
      try {
        bridge.openSession(sessionId);
      } catch (error) {
        /* ignore */
      }
    }
  };


  React.useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    const off = bridge.subscribePanels(bump);
    return () => {
      try {
        if (typeof off === 'function') off();
      } catch {
        /* ignore */
      }
    };
  }, []);

  React.useEffect(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (!toast) {
      if (toastHovered) setToastHovered(false);
      return undefined;
    }
    if (toastHovered) return undefined;
    toastTimer.current = setTimeout(() => setToast(null), toast.undoValue ? 5000 : 4200);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [toast, toastHovered]);

  const panels = React.useMemo(() => bridge.listPanels(), [tick]);
  const pluginHasSidebarPanel = (item) => {
    if (!item || !Array.isArray(panels)) return false;
    const keys = [item.moduleName, item.entryId, item.bundle, item.name].filter(Boolean);
    return panels.some((panel) => panel && (keys.includes(panel.registrant) || keys.includes(panel.id)));
  };

  React.useEffect(() => {
    if (tab !== 'panels') return undefined;
    let alive = true;
    const fallback = () => bridge.api('pluginInventory', {});
    bridge
      .api('pluginScopes', {})
      .catch(fallback)
      .then((value) => {
        if (alive) setInventory(value && Array.isArray(value.items) ? value : { supported: false, items: [] });
      })
      .catch(() => {
        if (alive) setInventory({ supported: false, items: [] });
      });
    bridge
      .api('profileOverrides', {})
      .then((value) => {
        if (alive) setProfileOverrides(value && Array.isArray(value.overrides) ? value.overrides : []);
      })
      .catch(() => {
        if (alive) setProfileOverrides([]);
      });
    return () => {
      alive = false;
    };
  }, [tab, reloadKey, tick]);

  // Silent check on entering the plugin tab: coalesced to one per minute. The
  // result is cached so tags survive remounts and can render before this check
  // comes back. Manual checks always refresh.
  React.useEffect(() => {
    if (tab !== 'panels') return undefined;
    if (Date.now() - readLastUpdateCheck() < UPDATE_CHECK_INTERVAL) return undefined;
    let alive = true;
    bridge
      .api('checkPluginUpdates', { refresh: false })
      .then((value) => {
        if (!alive || !value || !Array.isArray(value.items)) return;
        writeLastUpdateCheck(Date.now());
        writeUpdateCache(value);
        setPluginUpdates(value);
        setUpdatesBannerClosed(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab]);

  React.useEffect(() => {
    bridge.applyHide([...hidden], panels);
  }, [hidden, panels, tick]);

  const settings = boot?.state?.settings ?? { deleteMode: 'trash', confirmPurge: true };
  const deleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const rowPreviewPref = settings.rowPreview ?? { enabled: true, delay: 400 };
  const rowPreviewEnabled = rowPreviewPref.enabled !== false;

  const sessions = React.useMemo(() => {
    const out = [];
    for (const workspace of boot?.workspaces ?? []) {
      for (const session of workspace.sessions ?? []) {
        out.push({
          ...session,
          workspaceId: workspace.id,
          workspaceTitle: workspace.title,
          workspacePath: workspace.path,
        });
      }
    }
    return out;
  }, [boot]);

  const stats = computeSessionStats(sessions, {
    range: statsRange,
    workspaceId: statsWorkspace,
    now: Date.now(),
  });

  const statsStatusText = (session) =>
    [
      session.running ? t('running') : '',
      session.archived ? t('archived') : '',
      session.blank ? t('blank') : '',
    ]
      .filter(Boolean)
      .join(' / ') || '—';

  const exportStatsCsv = () => {
    try {
      const cell = (value) => {
        const text = String(value ?? '');
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      };
      const rows = [
        [
          t('statsSessionColumn'),
          t('statsColWorkspace'),
          t('statsColStatus'),
          t('statsColSize'),
          t('statsColMessages'),
          t('statsColLast'),
          t('statsColCreated'),
        ],
        ...stats.filtered.map((session) => [
          session.title || session.id,
          session.workspaceTitle || session.workspaceId || '',
          statsStatusText(session),
          Number(session.sizeBytes) || 0,
          Number(session.messageCount) || 0,
          fmtStamp(session.updatedAt),
          fmtStamp(session.createdAt),
        ]),
      ];
      const csv = rows.map((row) => row.map(cell).join(',')).join('\r\n');
      bridge.download(
        `dsh-keeper-stats-${new Date().toISOString().slice(0, 10)}.csv`,
        `\uFEFF${csv}`,
        'text/csv;charset=utf-8',
      );
      setToast({ text: t('statsExported') });
    } catch {
      setToast({ text: t('statsExportFailed') });
    }
  };

  const measureStatsRect = () => {
    const node = paneRef.current;
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
  };

  const openStats = () => {
    if (searchOpen) closeSearch();
    if (statsCloseTimerRef.current) {
      clearTimeout(statsCloseTimerRef.current);
      statsCloseTimerRef.current = null;
    }
    setStatsClosing(false);
    setStatsRect(measureStatsRect());
    setStatsOpen(true);
  };

  const closeStats = () => {
    if (!statsOpen || statsClosing) return;
    setStatsClosing(true);
    const focusButton = () => {
      const node = statsBtnRef.current;
      if (node && typeof node.focus === 'function') {
        node.dataset.tipSilent = 'true';
        node.focus();
        setTimeout(() => {
          delete node.dataset.tipSilent;
        }, 500);
      }
    };
    if (statsCloseTimerRef.current) clearTimeout(statsCloseTimerRef.current);
    statsCloseTimerRef.current = setTimeout(() => {
      statsCloseTimerRef.current = null;
      setStatsOpen(false);
      setStatsClosing(false);
      focusButton();
    }, 240);
  };

  React.useEffect(() => () => {
    if (statsCloseTimerRef.current) clearTimeout(statsCloseTimerRef.current);
  }, []);

  React.useEffect(() => {
    if (!statsOpen) return undefined;
    const onResize = () => setStatsRect(measureStatsRect());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeStats();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [statsOpen]);

  React.useEffect(() => {
    if (statsOpen) closeStats();
  }, [tab]);

  const openSearch = () => {
    if (statsOpen) closeStats();
    if (searchCloseTimerRef.current) {
      clearTimeout(searchCloseTimerRef.current);
      searchCloseTimerRef.current = null;
    }
    setSearchClosing(false);
    setSearchRect(measureStatsRect());
    setSearchOpen(true);
  };

  const closeSearch = () => {
    if (!searchOpen || searchClosing) return;
    setSearchClosing(true);
    const focusButton = () => {
      const node = searchBtnRef.current;
      if (node && typeof node.focus === 'function') {
        node.dataset.tipSilent = 'true';
        node.focus();
        setTimeout(() => {
          delete node.dataset.tipSilent;
        }, 500);
      }
    };
    if (searchCloseTimerRef.current) clearTimeout(searchCloseTimerRef.current);
    searchCloseTimerRef.current = setTimeout(() => {
      searchCloseTimerRef.current = null;
      setSearchOpen(false);
      setSearchClosing(false);
      focusButton();
    }, 240);
  };

  React.useEffect(() => () => {
    if (searchCloseTimerRef.current) clearTimeout(searchCloseTimerRef.current);
  }, []);

  React.useEffect(() => {
    if (!searchOpen) return undefined;
    const onResize = () => setSearchRect(measureStatsRect());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSearch();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [searchOpen]);

  React.useEffect(() => {
    if (searchOpen) closeSearch();
  }, [tab]);

  React.useEffect(() => {
    if (!searchOpen) return undefined;
    const value = searchQuery.trim();
    if (value.length === 0) {
      searchSigRef.current = '';
      setSearchTouched(false);
      setSearchMatches([]);
      setSearchScanned(0);
      setSearchTruncated(false);
      return undefined;
    }
    if (value.length < 2) return undefined;
    const signature = [value, searchWorkspace, searchDays, searchRoles].join('|');
    if (signature === searchSigRef.current) return undefined;
    if (searchBusy) return undefined;
    const timer = setTimeout(() => {
      void runSearch();
    }, 450);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery, searchWorkspace, searchDays, searchRoles, searchBusy]);

  const runSearch = async () => {
    const value = searchQuery.trim();
    if (!value) return;
    searchSigRef.current = [value, searchWorkspace, searchDays, searchRoles].join('|');
    const run = searchAbortRef.current + 1;
    searchAbortRef.current = run;
    setSearchTouched(true);
    setSearchBusy(true);
    setSearchMatches([]);
    setSearchScanned(0);
    setSearchTruncated(false);
    const ids = sessions
      .filter((session) => session && typeof session.id === 'string')
      .filter((session) => searchWorkspace === 'all' || session.workspaceId === searchWorkspace)
      .filter((session) => {
        if (!searchDays) return true;
        const at = Number(session.updatedAt) || 0;
        return at >= Date.now() - searchDays * 86400000;
      })
      .map((session) => session.id);
    try {
      const result = await bridge.api('searchSessions', { query: value, roles: searchRoles, sessionIds: ids });
      if (run !== searchAbortRef.current) return;
      setSearchMatches(Array.isArray(result?.matches) ? result.matches : []);
      setSearchScanned(Number(result?.scanned) || 0);
      setSearchTruncated(result?.truncated === true);
    } catch {
      if (run !== searchAbortRef.current) return;
      setSearchMatches([]);
      setSearchScanned(0);
      setSearchTruncated(false);
      setToast({ text: t('searchFailed') });
    } finally {
      if (run === searchAbortRef.current) setSearchBusy(false);
    }
  };

  const cancelSearch = () => {
    searchAbortRef.current += 1;
    setSearchBusy(false);
  };

  const searchDrawerWidth = searchRect ? clampDrawerWidth(drawerWidth, searchRect.width) : 0;
  const statsDrawerWidth = statsRect ? clampDrawerWidth(drawerWidth, statsRect.width) : 0;

  const applyDrawerWidth = (width) => {
    const next = Math.max(DRAWER_MIN_WIDTH, Math.round(width));
    if (next === drawerWidth) return;
    setDrawerWidth(next);
    writeUiPrefs({ drawerWidth: next });
  };

  const resetDrawerWidth = () => {
    setDrawerWidth(DRAWER_DEFAULT_WIDTH);
    writeUiPrefs({ drawerWidth: DRAWER_DEFAULT_WIDTH });
  };

  const startDrawerResize = (event, rect) => {
    if (!rect) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = clampDrawerWidth(drawerWidth, rect.width);
    const aside = event.currentTarget.parentElement;
    let live = startWidth;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      /* pointer capture is best effort */
    }
    const move = (moveEvent) => {
      live = clampDrawerWidth(startWidth - (moveEvent.clientX - startX), rect.width);
      if (aside) {
        aside.style.width = live + 'px';
        aside.style.left = rect.left + rect.width - live + 'px';
      }
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      const next = Math.round(live);
      if (next !== drawerWidth) {
        setDrawerWidth(next);
        writeUiPrefs({ drawerWidth: next });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const onDrawerResizeKeyDown = (event, rect) => {
    if (!rect) return;
    const current = clampDrawerWidth(drawerWidth, rect.width);
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(current + 24, rect.width));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(current - 24, rect.width));
    } else if (event.key === 'Home') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(DRAWER_MIN_WIDTH, rect.width));
    } else if (event.key === 'End') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(DRAWER_MAX_WIDTH, rect.width));
    }
  };

  const hideDrawerTip = () => {
    if (drawerTipTimerRef.current) {
      clearTimeout(drawerTipTimerRef.current);
      drawerTipTimerRef.current = null;
    }
    setDrawerTip(null);
  };

  const showDrawerTip = (event) => {
    drawerTipPosRef.current = { x: event.clientX, y: event.clientY };
    if (drawerTipTimerRef.current) clearTimeout(drawerTipTimerRef.current);
    drawerTipTimerRef.current = setTimeout(() => {
      drawerTipTimerRef.current = null;
      setDrawerTip({ ...drawerTipPosRef.current });
    }, 320);
  };

  const moveDrawerTip = (event) => {
    drawerTipPosRef.current = { x: event.clientX, y: event.clientY };
    if (drawerTip) setDrawerTip({ x: event.clientX, y: event.clientY });
  };

  React.useEffect(() => () => {
    if (drawerTipTimerRef.current) clearTimeout(drawerTipTimerRef.current);
  }, []);

  const searchScrimStyle = searchRect
    ? { top: searchRect.top, left: searchRect.left, width: searchRect.width, height: searchRect.height }
    : null;
  const searchDrawerStyle = searchRect
    ? {
        top: searchRect.top,
        left: searchRect.left + searchRect.width - searchDrawerWidth,
        height: searchRect.height,
        width: searchDrawerWidth,
      }
    : null;

  const searchWorkspaceOptions = (() => {
    const map = new Map();
    for (const session of sessions) {
      const id = session && session.workspaceId;
      if (!id) continue;
      if (!map.has(id)) map.set(id, session.workspaceTitle || id);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  })();

  const searchGroups = (() => {
    if (searchMatches.length === 0) return [];
    const bySession = new Map();
    for (const match of searchMatches) {
      if (!match || typeof match.sessionId !== 'string') continue;
      if (!bySession.has(match.sessionId)) bySession.set(match.sessionId, []);
      bySession.get(match.sessionId).push(match);
    }
    return Array.from(bySession.entries()).map(([sessionId, matches]) => ({
      sessionId,
      matches,
      session: sessions.find((session) => session.id === sessionId) || null,
    }));
  })();

  const searchMetaText = (session, count) => {
    const workspace = session ? session.workspaceTitle || session.workspaceId || '' : '';
    const time = session ? fmtStamp(session.updatedAt) : '';
    return t('searchSessionMeta')
      .replace('{workspace}', workspace)
      .replace('{time}', time)
      .replace('{n}', String(count));
  };

  const highlightSearch = (text, query) => {
    const needle = String(query || '').trim();
    if (!needle) return text;
    const lower = String(text).toLowerCase();
    const target = needle.toLowerCase();
    const parts = [];
    let cursor = 0;
    let at = lower.indexOf(target);
    let key = 0;
    while (at !== -1) {
      if (at > cursor) parts.push(String(text).slice(cursor, at));
      parts.push(React.createElement('mark', { key: key++ }, String(text).slice(at, at + needle.length)));
      cursor = at + needle.length;
      at = lower.indexOf(target, cursor);
    }
    if (cursor < String(text).length) parts.push(String(text).slice(cursor));
    return parts;
  };

  const renderSearchBody = () =>
    React.createElement(
      'div',
      { className: 'ss-searchbox' },
      React.createElement(
        'div',
        { className: 'ss-searchrow' },
        React.createElement(SearchIcon, { size: 14 }),
        React.createElement('input', {
          value: searchQuery,
          placeholder: t('searchPlaceholder'),
          'aria-label': t('searchTitle'),
          autoFocus: true,
          onChange: (event) => setSearchQuery(event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void runSearch();
            }
          },
        }),
        searchBusy
          ? React.createElement('span', { className: 'spinner', 'aria-hidden': 'true' })
          : null,
      ),
      React.createElement(
        'div',
        { className: 'ss-searchfilters' },
        React.createElement(MenuSelect, {
          value: searchWorkspace,
          options: [{ id: 'all', label: t('statsWorkspaceAll') }].concat(
            searchWorkspaceOptions.map((option) => ({ id: option.id, label: option.title })),
          ),
          onChange: setSearchWorkspace,
          ariaLabel: t('statsWorkspace'),
        }),
        ...[
          { days: 0, label: t('searchAllTime') },
          { days: 7, label: t('searchTime7') },
          { days: 30, label: t('searchTime30') },
        ].map((option) =>
          React.createElement(
            'button',
            {
              key: option.days,
              type: 'button',
              className: cx('ss-searchchip', searchDays === option.days && 'active'),
              onClick: () => setSearchDays(option.days),
            },
            option.label,
          ),
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            className: cx('ss-searchchip', searchRoles === 'user' && 'active'),
            title: t('searchRolesUser'),
            onClick: () => setSearchRoles(searchRoles === 'user' ? 'all' : 'user'),
          },
          t('searchRolesUser'),
        ),
      ),
      React.createElement('div', { className: 'ss-searchhint' }, t('searchHint')),
      searchBusy
        ? React.createElement(
            'div',
            { className: 'ss-searchstatus' },
            React.createElement('span', { className: 'spinner', 'aria-hidden': 'true' }),
            t('searchScanning'),
            searchScanned > 0 ? ' · ' + t('searchScanned').replace('{n}', String(searchScanned)) : '',
            React.createElement(
              'button',
              { type: 'button', className: 'ss-btn quiet', onClick: cancelSearch },
              t('cancel'),
            ),
          )
        : null,
      searchTouched && !searchBusy
        ? React.createElement(
            'div',
            { className: 'ss-searchsummary' },
            React.createElement(
              'span',
              null,
              t('searchSummary')
                .replace('{n}', String(searchMatches.length))
                .replace('{m}', String(searchGroups.length)),
            ),
            searchScanned > 0
              ? React.createElement('span', null, t('searchScanned').replace('{n}', String(searchScanned)))
              : null,
            searchTruncated
              ? React.createElement('div', { className: 'ss-searchtruncated' }, t('searchTruncated'))
              : null,
          )
        : null,
      searchTouched && !searchBusy && searchGroups.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-searchgroups' },
            ...searchGroups.map((group) =>
              React.createElement(
                'div',
                { className: 'ss-searchgroup', key: group.sessionId },
                React.createElement(
                  'div',
                  { className: 'ss-searchgrouphead' },
                  React.createElement('span', { className: 'dot', 'aria-hidden': 'true' }),
                  React.createElement(
                    'span',
                    { className: 't' },
                    group.session ? group.session.title || group.session.id : group.sessionId,
                  ),
                  React.createElement('span', { className: 'meta' }, searchMetaText(group.session, group.matches.length)),
                ),
                React.createElement(
                  'div',
                  { className: 'ss-searchhits' },
                  ...group.matches.map((match, index) =>
                    React.createElement(
                      'div',
                      {
                        className: 'ss-searchhit',
                        key: index,
                        role: 'button',
                        tabIndex: 0,
                        onClick: group.session
                          ? () => {
                              closeSearch();
                              openSessionSafe(group.sessionId);
                            }
                          : undefined,
                        onKeyDown: group.session
                          ? (event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                closeSearch();
                                openSessionSafe(group.sessionId);
                              }
                            }
                          : undefined,
                      },
                      React.createElement(
                        'span',
                        { className: 'role ' + (match.role === 'user' ? 'user' : 'assistant') },
                        match.role === 'user' ? t('searchRoleUser') : t('searchRoleAssistant'),
                      ),
                      React.createElement('span', { className: 'txt' }, highlightSearch(match.snippet, searchQuery)),
                    ),
                  ),
                ),
              ),
            ),
          )
        : null,
      searchTouched && !searchBusy && searchGroups.length === 0
        ? React.createElement(
            'div',
            { className: 'ss-searchempty' },
            React.createElement('h4', null, t('searchEmpty')),
            React.createElement('div', null, t('searchEmptyHint')),
          )
        : null,
      React.createElement(
        'div',
        { className: 'ss-searchfoot' },
        React.createElement('span', null, t('searchFoot')),
        React.createElement('span', { className: 'right' }, t('searchEscHint')),
      ),
    );

  const statsScrimStyle = statsRect
    ? { top: statsRect.top, left: statsRect.left, width: statsRect.width, height: statsRect.height }
    : null;
  const statsDrawerStyle = statsRect
    ? {
        top: statsRect.top,
        left: statsRect.left + statsRect.width - statsDrawerWidth,
        height: statsRect.height,
        width: statsDrawerWidth,
      }
    : null;

  const totalSize = sessions.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
  const runningCount = sessions.filter((session) => session.running).length;

  const trash = boot?.trash ?? [];
  const trashSize = trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);

  const listDeleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const listDeleteLabel = listDeleteMode === 'delete' ? t('deleteSession') : t('moveToTrash');
  const listDeleteHint = listDeleteMode === 'delete' ? t('deleteSessionHint') : t('trashSessionHint');

  // Status filter mirrors the plugin manager: one chip narrows the list without
  // changing which sessions exist, so bulk actions stay scoped to the filter.
  const sessionStatusMatches = (session) => {
    if (sessionStatusFilter === 'all') return true;
    if (sessionStatusFilter === 'running') return session.running === true;
    if (sessionStatusFilter === 'archived') return session.archived === true;
    return session.blank === true;
  };

  const visible = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    const searched = needle
      ? sessions.filter((session) => {
          // Search both the raw workspace title and the localized alias, so
          // typing 默认 works even though the host title is default-workspace.
          const workspaceAlias =
            session.workspaceTitle === 'default-workspace' ? t('defaultWorkspace') : '';
          const haystack =
            `${session.title} ${session.workspaceTitle} ${workspaceAlias} ${session.workspacePath}`.toLowerCase();
          return haystack.includes(needle);
        })
      : sessions.slice();
    const filtered = searched.filter(sessionStatusMatches);
    filtered.sort((a, b) => {
      if (sort === 'size') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      if (sort === 'title') return String(a.title).localeCompare(String(b.title));
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return filtered;
  }, [sessions, query, sort, sessionStatusFilter]);

  const groups = React.useMemo(() => {
    const map = new Map();
    for (const session of visible) {
      const key = session.workspaceId || session.workspaceTitle;
      if (!map.has(key)) {
        map.set(key, {
          id: session.workspaceId,
          title: session.workspaceTitle || t('unknownWorkspace'),
          path: session.workspacePath || '',
          sessions: [],
        });
      }
      map.get(key).sessions.push(session);
    }
    return [...map.values()];
  }, [visible]);

  // Every session, largest log first; the card scrolls once the list outgrows
  // its visible height, so nothing is silently dropped at five items.
  const topSizes = React.useMemo(
    () => sessions.slice().sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0)),
    [sessions],
  );

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectMany = (ids) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
  };

  const unselectMany = (ids) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const groupAllSelected = (group) =>
    group.sessions.length > 0 && group.sessions.every((session) => selected.has(session.id));

  const saveHidden = async (next) => {
    setHidden(next);
    bridge.applyHide([...next], panels);
    try {
      const value = await bridge.api('setHiddenPanels', { hiddenPanels: [...next] });
      setBoot((prev) => (prev ? { ...prev, state: { ...prev.state, hiddenPanels: [...next] } } : prev));
      if (value?.state) setHidden(new Set(value.state.hiddenPanels ?? []));
      showActionNote(null, t('panelsSaved'));
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
      refresh();
    }
  };

  const run = async (work, message) => {
    setBusy(true);
    try {
      const text = await work();
      if (text) setToast({ text });
      refresh();
    } catch (error) {
      setToast({ text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  };

  // 插件页的操作反馈统一走顶部居中的 operation note（与设置页一致）：
  // 顶部正中缓慢下移、停留 3 秒、再淡出，而不是窗口底部的 toast。
  const runNote = async (work) => {
    setBusy(true);
    try {
      const text = await work();
      if (text) showActionNote(null, text);
      refresh();
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    } finally {
      setBusy(false);
    }
  };

  const deleteSessionsFromList = (ids) => {
    const mode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
    const rows = sessions.filter((session) => ids.includes(session.id));
    const size = rows.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
    const workspaceNames = [
      ...new Set(
        rows
          .map((session) => session.workspaceTitle || session.workspaceId || '')
          .filter(Boolean),
      ),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = rows
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((session) => ({
        key: session.id,
        title: session.title || session.id,
        meta: fmtBytes(Number(session.sizeBytes) || 0),
      }));
    const nameById = Object.fromEntries(rows.map((session) => [session.id, session.title || '']));

    if (mode === 'trash') {
      const runTrash = () =>
        run(async () => {
          const result = await bridge.api('deleteSessions', { sessionIds: ids, mode: 'trash' });
          const done = (result?.done ?? []).map((item) => item.sessionId);
          const errors = result?.errors ?? [];
          setSelected(new Set());
          if (errors.length > 0) {
            if (done.length > 0) {
              setToast({
                text: t('movedToTrash').replace('{n}', String(done.length)),
                undoValue: { kind: 'restore', ids: done },
              });
            }
            setOutcome({
              title: t('deleteFailedTitle'),
              icon: AlertIcon,
              body: t('deletePartial')
                .replace('{ok}', String(done.length))
                .replace('{fail}', String(errors.length)),
              details: describeSessionErrors(errors, nameById),
            });
            return '';
          }
          if (done.length === 0) return '';
          setToast({
            text: t('movedToTrash').replace('{n}', String(done.length)),
            undoValue: { kind: 'restore', ids: done },
          });
          return '';
        });
      if (!settings.confirmPurge) {
        void runTrash();
        return;
      }
      setConfirm({
        title: t('confirmTrashTitle'),
        icon: TrashIcon,
        body: t('confirmTrashBody')
          .replace('{n}', String(rows.length || ids.length))
          .replace('{size}', fmtBytes(size)),
        details,
        items,
        confirmLabel: t('moveToTrash'),
        onConfirm: async () => {
          setConfirm(null);
          await runTrash();
        },
      });
      return;
    }

    const runDelete = () =>
      run(async () => {
        const result = await bridge.api('deleteSessionsPermanently', { sessionIds: ids });
        const done = (result?.done ?? []).map((item) => item.sessionId);
        const errors = result?.errors ?? [];
        setSelected(new Set());
        if (errors.length > 0) {
          setOutcome({
            title: t('deleteFailedTitle'),
            icon: AlertIcon,
            body: t('deletePartial')
              .replace('{ok}', String(done.length))
              .replace('{fail}', String(errors.length)),
            details: describeSessionErrors(errors, nameById),
          });
          return '';
        }
        if (done.length === 0) return '';
        return t('deletedMsg').replace('{n}', String(done.length));
      });
    if (!settings.confirmPurge) {
      void runDelete();
      return;
    }
    setConfirm({
      title: t('confirmDeleteTitle'),
      icon: TrashIcon,
      body: t('confirmDeleteBody')
        .replace('{n}', String(rows.length || ids.length))
        .replace('{size}', fmtBytes(size)),
      details,
      items,
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runDelete();
      },
    });
  };

  const archiveSessions = (ids) =>
    run(async () => {
      const result = await bridge.api('archiveSessions', { sessionIds: ids });
      const done = (result?.done ?? []).map((item) => item.sessionId);
      setSelected(new Set());
      if (done.length === 0) return '';
      setToast({
        text: t('archivedMsg').replace('{n}', String(done.length)),
        undoValue: { kind: 'unarchive', ids: done },
      });
      return '';
    });

  const undo = async () => {
    const value = toast?.undoValue;
    if (!value || busy) return;
    setToast(null);
    if (value.kind === 'notify') {
      setBusy(true);
      try {
        await bridge.api('saveSettings', { settings: { notifications: value.settings } });
        setBoot((previous) =>
          previous
            ? {
                ...previous,
                state: {
                  ...previous.state,
                  settings: {
                    ...((previous.state && previous.state.settings) || {}),
                    notifications: value.settings,
                  },
                },
              }
            : previous,
        );
        setToast({ text: t('notifyUndone') });
      } catch (error) {
        setToast({ text: error?.message || String(error) });
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      const method = value.kind === 'unarchive' ? 'unarchiveSessions' : 'restoreSessions';
      const result = await bridge.api(method, { sessionIds: value.ids });
      const done = (result?.done ?? []).length;
      setToast({ text: t('restoredMsg').replace('{n}', String(done)) });
      refresh();
    } catch (error) {
      setToast({ text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  };

  const restoreFromTrash = (ids) => {
    const nameById = Object.fromEntries(
      trash
        .filter((entry) => ids.includes(entry.sessionId))
        .map((entry) => [entry.sessionId, entry.title || '']),
    );
    return run(async () => {
      const result = await bridge.api('restoreSessions', { sessionIds: ids });
      const done = (result?.done ?? []).length;
      const errors = result?.errors ?? [];
      setSelected(new Set());
      if (errors.length > 0) {
        setOutcome({
          title: done > 0 ? t('restorePartialTitle') : t('restoreFailedTitle'),
          icon: AlertIcon,
          body: done > 0 ? t('restorePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)) : t('restoreFailedHint'),
          details: describeSessionErrors(errors, nameById),
        });
        return '';
      }
      setToast({ text: t('restoredMsg').replace('{n}', String(done)) });
      return '';
    });
  };

  const purgeFromTrash = (ids) => {
    const rows = trash.filter((entry) => ids.includes(entry.sessionId));
    const size = rows.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);
    const workspaceNames = [
      ...new Set(rows.map((entry) => entry.workspaceTitle || entry.workspaceId || '').filter(Boolean)),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = rows
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((entry) => ({
        key: entry.sessionId,
        title: entry.title || entry.sessionId,
        meta: fmtBytes(Number(entry.sizeBytes) || 0),
      }));
    const nameById = Object.fromEntries(rows.map((entry) => [entry.sessionId, entry.title || '']));
    const runPurge = () =>
      run(async () => {
        const result = await bridge.api('purgeSessions', { sessionIds: ids });
        const done = (result?.done ?? []).length;
        const errors = result?.errors ?? [];
        setSelected(new Set());
        if (errors.length > 0) {
          setOutcome({
            title: t('purgeFailedTitle'),
            icon: AlertIcon,
            body: t('purgePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)),
            details: describeSessionErrors(errors, nameById),
          });
          return '';
        }
        return t('purgedMsg').replace('{n}', String(done));
      });
    if (!settings.confirmPurge) {
      void runPurge();
      return;
    }
    setConfirm({
      title: t('confirmPurgeTitle'),
      icon: TrashIcon,
      body: t('confirmPurgeBody').replace('{n}', String(rows.length)).replace('{size}', fmtBytes(size)),
      details,
      items,
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runPurge();
      },
    });
  };

  const emptyTrash = () => {
    if (trash.length === 0) return;
    const workspaceNames = [
      ...new Set(trash.map((entry) => entry.workspaceTitle || entry.workspaceId || '').filter(Boolean)),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = trash
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((entry) => ({
        key: entry.sessionId,
        title: entry.title || entry.sessionId,
        meta: fmtBytes(Number(entry.sizeBytes) || 0),
      }));
    const nameById = Object.fromEntries(trash.map((entry) => [entry.sessionId, entry.title || '']));
    const runEmpty = () =>
      run(async () => {
        const result = await bridge.api('emptyTrash', {});
        const done = (result?.done ?? []).length;
        const errors = result?.errors ?? [];
        if (errors.length > 0) {
          setOutcome({
            title: t('purgeFailedTitle'),
            icon: AlertIcon,
            body: t('purgePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)),
            details: describeSessionErrors(errors, nameById),
          });
          return '';
        }
        return t('purgedMsg').replace('{n}', String(done));
      });
    if (!settings.confirmPurge) {
      void runEmpty();
      return;
    }
    setConfirm({
      title: t('confirmEmptyTitle'),
      icon: TrashIcon,
      body: t('confirmEmptyBody').replace('{n}', String(trash.length)).replace('{size}', fmtBytes(trashSize)),
      details,
      items,
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runEmpty();
      },
    });
  };

  const cleanBlank = () =>
    run(async () => {
      const result = await bridge.api('cleanBlankSessions', {});
      const done = (result?.done ?? []).filter((item) => !item.detachedOnly).map((item) => item.sessionId);
      const errors = result?.errors ?? [];
      const nameById = Object.fromEntries(blankSessions.map((session) => [session.id, session.title || '']));
      if (errors.length > 0) {
        setOutcome({
          title: t('deleteFailedTitle'),
          icon: AlertIcon,
          body: t('cleanPartial').replace('{ok}', String(done.length)).replace('{fail}', String(errors.length)),
          details: describeSessionErrors(errors, nameById),
        });
        return '';
      }
      if (done.length === 0) return '';
      setToast({
        text: t('cleanedMsg').replace('{n}', String(done.length)),
        undoValue: { kind: 'restore', ids: done },
      });
      return '';
    });

  const blankSessions = React.useMemo(
    () => sessions.filter((session) => session.blank && !session.archived && !session.running),
    [sessions],
  );

  const askCleanBlank = () => {
    if (blankSessions.length === 0) return;
    const size = blankSessions.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
    const workspaceNames = [
      ...new Set(blankSessions.map((session) => session.workspaceTitle || session.workspaceId || '').filter(Boolean)),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = blankSessions
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((session) => ({
        key: session.id,
        title: session.title || session.id,
        meta: fmtBytes(Number(session.sizeBytes) || 0),
      }));
    if (!settings.confirmPurge) {
      void cleanBlank();
      return;
    }
    setConfirm({
      title: t('cleanBlankConfirmTitle'),
      icon: TrashIcon,
      body: t('cleanBlankConfirmBody')
        .replace('{n}', String(blankSessions.length))
        .replace('{size}', fmtBytes(size)),
      details,
      items,
      onConfirm: async () => {
        setConfirm(null);
        await cleanBlank();
      },
    });
  };

  // ---- 自动整理 ----
  const autoCleanSettings = React.useMemo(
    () => normalizeAutoCleanSettings(settings.autoClean),
    [settings.autoClean],
  );

  const autoCleanWorkspaces = React.useMemo(() => {
    const list = Array.isArray(boot?.workspaces) ? boot.workspaces : [];
    const seen = new Set();
    const out = [];
    const language = String((bridge && bridge.getLocaleId && bridge.getLocaleId()) || '').toLowerCase();
    const chinese = language.indexOf('zh') === 0;
    for (const workspace of list) {
      const id = String(workspace?.id ?? '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const title = String(workspace?.title || id);
      const label = title === 'default-workspace' && chinese ? t('defaultWorkspace') : title;
      out.push({ id, label });
    }
    return out;
  }, [boot, t]);

  const activeSessionId = React.useMemo(() => {
    const snapshot = getSessions && typeof getSessions === 'function' ? getSessions() : null;
    const list = snapshot && typeof snapshot.getSnapshot === 'function' ? snapshot.getSnapshot() : null;
    const byId = list && list.byId ? list.byId : {};
    const found = Object.values(byId).find((row) => row && (row.retainedBy?.mainView ?? 0) > 0);
    return found ? found.id : null;
  }, [sessions, getSessions]);

  const autoCleanScope = React.useMemo(
    () => summarizeAutoCleanScope(sessions, activeSessionId, autoCleanDraft || autoCleanSettings),
    [sessions, activeSessionId, autoCleanDraft, autoCleanSettings],
  );

  // 规则修改即时保存到 host 的 state.json（与设置页一致，跨浏览器生效）。
  const saveAutoClean = async (patch) => {
    try {
      const value = await bridge.api('saveSettings', { settings: { autoClean: patch } });
      if (value?.state?.settings) {
        setBoot((current) => (current ? { ...current, state: value.state } : current));
      }
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    }
  };

  const openAutoClean = () => {
    const normalized = normalizeAutoCleanSettings(settings.autoClean);
    // Excluded workspaces are a per-run choice; every open starts with none checked.
    const next = { ...normalized, excludedWorkspaces: [] };
    const candidates = buildAutoCleanCandidates(sessions, activeSessionId, next);
    setAutoCleanDraft(next);
    setAutoCleanSelected(new Set(candidates.map((item) => item.id)));
    setAutoCleanResult(null);
    setAutoCleanOpen(true);
  };

  const patchAutoClean = (patch) => {
    setAutoCleanDraft((current) => {
      const base = current || normalizeAutoCleanSettings(settings.autoClean);
      const next = {
        ...base,
        ...patch,
        excludedWorkspaces: patch.excludedWorkspaces ? [...patch.excludedWorkspaces] : [...base.excludedWorkspaces],
      };
      const persist = { ...next, excludedWorkspaces: [] };
      void saveAutoClean(persist);
      return next;
    });
  };

  const autoCleanPreview = autoCleanDraft
    ? buildAutoCleanCandidates(sessions, activeSessionId, autoCleanDraft)
    : [];
  const autoCleanBadgeCount = autoCleanSettings.enabled
    ? buildAutoCleanCandidates(sessions, activeSessionId, autoCleanSettings).length
    : 0;

  const toggleAutoCleanItem = (id) => {
    setAutoCleanSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllAutoClean = () => {
    const all = autoCleanPreview.length > 0 && autoCleanPreview.every((item) => autoCleanSelected.has(item.id));
    setAutoCleanSelected(all ? new Set() : new Set(autoCleanPreview.map((item) => item.id)));
  };

  const runAutoClean = async () => {
    if (autoCleanBusy || autoCleanSelected.size === 0) return;
    if (!autoCleanDraft || !autoCleanDraft.enabled) return;
    const rows = autoCleanPreview.filter((item) => autoCleanSelected.has(item.id));
    const mode = autoCleanDraft?.action === 'trash' ? 'trash' : 'archive';
    if (rows.length > 100) {
      showActionNote(null, t('autoCleanTooMany'), true);
      return;
    }
    setAutoCleanBusy(true);
    try {
      const value = await bridge.api('deleteSessions', { sessionIds: rows.map((row) => row.id), mode });
      const doneRows = Array.isArray(value?.done) ? value.done : [];
      const done = doneRows.length;
      const errors = (Array.isArray(value?.errors) ? value.errors : []).map((error) => {
        const row = rows.find((item) => item.id === error.sessionId);
        return { ...error, title: row ? row.title : '' };
      });
      setAutoCleanResult({ done, errors });
      const message = done > 0
        ? t(mode === 'trash' ? 'autoCleanDoneTrashed' : 'autoCleanDoneArchived').replace('{n}', String(done))
        : t('autoCleanFailed');
      notifyNote(null, message, errors.length > 0 ? (done > 0 ? 'warning' : 'error') : 'success');
      if (notifySettings.recordEnabled !== false) {
        const summary = [
          done > 0 ? message : '',
          errors.length > 0 ? t('autoCleanResultFailed').replace('{n}', String(errors.length)) : '',
        ].filter(Boolean).join(' · ');
        appendNotifyLog(
          {
            id: 'cleanup-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
            kind: 'cleanup',
            sessionId: null,
            workspaceId: null,
            workspace: '',
            title: t('autoCleanTitle'),
            summary: summary || t('autoCleanFailed'),
            at: Date.now(),
            read: true,
            muted: false,
          },
          notifySettings.historyDays,
        );
        setNotifyLog(readNotifyLog());
      }
      refresh();
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    } finally {
      setAutoCleanBusy(false);
    }
  };

  const groupKeyOf = (group) => String(group.id || group.title || '');
  // The built-in default workspace is titled "default-workspace" by the host;
  // in the Chinese UI show its localized name and keep the raw title on hover.
  const isChineseUi = () => {
    const language = String((bridge && bridge.getLocaleId && bridge.getLocaleId()) || '').toLowerCase();
    return language.indexOf('zh') === 0;
  };
  const workspaceDisplayName = (group) => {
    const title = String((group && group.title) || '');
    if (title === 'default-workspace' && isChineseUi()) return t('defaultWorkspace');
    return title;
  };

  const toggleGroupPath = (key) => {
    setVisiblePaths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const GROUP_ANIM_MS = 280;
  const clearGroupTimer = (key) => {
    const timer = groupTimersRef.current.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      groupTimersRef.current.delete(key);
    }
  };
  const finishGroupClose = (key) => {
    clearGroupTimer(key);
    groupNodeRefs.current.delete(key);
    setClosingGroups((previous) => {
      if (!previous.has(key)) return previous;
      const next = new Set(previous);
      next.delete(key);
      return next;
    });
    setCollapsedGroups((previous) => {
      if (previous.has(key)) return previous;
      return new Set(previous).add(key);
    });
  };
  const openGroupBody = (key) => {
    clearGroupTimer(key);
    openingGroupsRef.current.add(key);
    setClosingGroups((previous) => {
      if (!previous.has(key)) return previous;
      const next = new Set(previous);
      next.delete(key);
      return next;
    });
    setCollapsedGroups((previous) => {
      if (!previous.has(key)) return previous;
      const next = new Set(previous);
      next.delete(key);
      return next;
    });
    const node = groupNodeRefs.current.get(key);
    if (node && node.style && node.style.height) {
      // Re-open interrupted a running collapse: interpolate from the current
      // height back up instead of snapping to the full height.
      node.style.height = `${node.getBoundingClientRect().height}px`;
      void node.offsetHeight;
      node.style.height = `${node.scrollHeight}px`;
      groupTimersRef.current.set(key, setTimeout(() => {
        groupTimersRef.current.delete(key);
        if (groupNodeRefs.current.get(key) === node && node.style) node.style.height = '';
      }, GROUP_ANIM_MS + 400));
    }
  };
  const closeGroupBody = (key) => {
    clearGroupTimer(key);
    openingGroupsRef.current.delete(key);
    const node = groupNodeRefs.current.get(key);
    if (node && node.style && typeof node.getBoundingClientRect === 'function') {
      node.style.height = `${node.getBoundingClientRect().height}px`;
      void node.offsetHeight;
      node.style.height = '0px';
    }
    setClosingGroups((previous) => {
      if (previous.has(key)) return previous;
      return new Set(previous).add(key);
    });
    const timer = setTimeout(() => finishGroupClose(key), node ? GROUP_ANIM_MS + 900 : GROUP_ANIM_MS);
    groupTimersRef.current.set(key, timer);
  };
  const toggleGroupCollapsed = (key) => {
    if (collapsedGroups.has(key) || closingGroups.has(key)) {
      openGroupBody(key);
      return;
    }
    closeGroupBody(key);
  };

  const openWorkspacePath = async (workspacePath) => {
    try {
      await bridge.api('openWorkspacePath', { path: workspacePath });
    } catch (error) {
      const message = error?.message || String(error);
      setToast({ text: /Unknown method|NOT_FOUND/i.test(message) ? t('openPathRestart') : message });
    }
  };

  const openSessionSafe = async (sessionId) => {
    hideRowPreview();
    const opened = await bridge.openSession(sessionId);
    if (!opened) setToast({ text: t('openSessionFailed') });
  };

  const EXPORT_FORMATS = [
    { id: 'md', labelKey: 'exportFormatMd', hintKey: 'exportFormatMdHint' },
    { id: 'txt', labelKey: 'exportFormatTxt', hintKey: 'exportFormatTxtHint' },
    { id: 'html', labelKey: 'exportFormatHtml', hintKey: 'exportFormatHtmlHint' },
    { id: 'jsonl', labelKey: 'exportFormatJsonl', hintKey: 'exportFormatJsonlHint' },
    { id: 'zstd', labelKey: 'exportFormatZstd', hintKey: 'exportFormatZstdHint' },
  ];
  const MERGE_EXPORT_FORMATS = ['md', 'txt', 'jsonl'];
  const mergeExportFormats = () => EXPORT_FORMATS.filter((item) => MERGE_EXPORT_FORMATS.includes(item.id));

  const defaultExportFormat = () => {
    const settings = boot && boot.state && boot.state.settings ? boot.state.settings : {};
    return EXPORT_FORMATS.some((item) => item.id === settings.defaultExportFormat)
      ? settings.defaultExportFormat
      : 'md';
  };

  const exportExtension = (format) => (format === 'zstd' ? 'jsonl.zstd' : format);

  const exportFileNameFor = (session, format) => {
    const ms = session && typeof session.updatedAt === 'number' ? session.updatedAt : Date.now();
    const date = new Date(ms);
    const pad = (value) => String(value).padStart(2, '0');
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const safe = String((session && session.title) || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/[_\s]+/g, '_')
      .replace(/^[_\s.]+|[_\s.]+$/g, '')
      .slice(0, 80);
    const shortId = String((session && session.id) || '').replace(/^session-/, '').slice(0, 8);
    return `${day}_${safe || t('exportUntitled')}_${shortId}.${exportExtension(format)}`;
  };

  // The host advertises the formats it can render. A host that predates this
  // menu returns no list, so the client refuses to open the dialog instead of
  // downloading a file whose name and body disagree.
  const hostExportFormats = () => (boot && Array.isArray(boot.exportFormats) ? boot.exportFormats : []);
  const hostExportReady = () => hostExportFormats().length > 0;

  const openExport = (session, event) => {
    exportAnchorRef.current = event && event.currentTarget ? event.currentTarget : null;
    if (!hostExportReady()) {
      notifyNote(exportAnchorRef.current, t('exportHostRestart'), 'warning');
      return;
    }
    setExportTarget(session);
    setExportFormat(defaultExportFormat());
  };

  const saveExportDefault = async () => {
    if (!exportFormat) return;
    setBusy(true);
    try {
      const saved = await bridge.api('saveSettings', { settings: { defaultExportFormat: exportFormat } });
      const persisted = saved && saved.state && saved.state.settings
        ? saved.state.settings.defaultExportFormat
        : undefined;
      if (persisted !== exportFormat) {
        setToast({ text: t('exportDefaultRestart') });
        return;
      }
      setBoot((previous) => (previous
        ? {
            ...previous,
            state: {
              ...previous.state,
              settings: {
                ...(previous.state && previous.state.settings ? previous.state.settings : {}),
                defaultExportFormat: exportFormat,
              },
            },
          }
        : previous));
      const option = EXPORT_FORMATS.find((item) => item.id === exportFormat);
      setToast({ text: t('exportDefaultSaved').replace('{name}', option ? t(option.labelKey) : exportFormat) });
    } catch (error) {
      setToast({ text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  };

  const runExport = async () => {
    const target = exportTarget;
    if (!target) return;
    setBusy(true);
    try {
      const value = await bridge.api('exportSession', {
        sessionId: target.id,
        format: exportFormat,
        title: target.title,
        updatedAt: target.updatedAt,
      });
      if (!value || value.format !== exportFormat) {
        notifyNote(exportAnchorRef.current, t('exportHostRestart'), 'warning');
        return;
      }
      let content = value.content != null ? value.content : '';
      if (value.encoding === 'base64') {
        const binary = atob(String(content));
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        content = bytes;
      }
      const fileName = exportFileNameFor(target, exportFormat);
      const saved = await bridge.download(fileName, content, value.mime || 'application/octet-stream');
      if (!saved) return;
      setExportTarget(null);
      notifyNote(exportAnchorRef.current, t('exportDone'), 'success');
    } catch (error) {
      notifyNote(exportAnchorRef.current, error?.message || String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const mergeExportFileName = (format) => {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const count = exportMerge ? exportMerge.length : 0;
    return `${day}_dsh-keeper_merge_${count}.${exportExtension(format)}`;
  };

  const openMergeExport = (event) => {
    exportAnchorRef.current = event && event.currentTarget ? event.currentTarget : null;
    if (!hostExportReady()) {
      notifyNote(exportAnchorRef.current, t('exportHostRestart'), 'warning');
      return;
    }
    const items = sessions.filter((session) => selected.has(session.id));
    if (items.length === 0) return;
    setExportTarget(null);
    setExportMerge(items);
    const preferred = defaultExportFormat();
    setExportFormat(MERGE_EXPORT_FORMATS.includes(preferred) ? preferred : 'md');
  };

  const runMergeExport = async () => {
    const items = exportMerge;
    if (!items || items.length === 0) return;
    setBusy(true);
    const bodies = [];
    const labels = [];
    let failed = 0;
    for (const session of items) {
      try {
        const value = await bridge.api('exportSession', {
          sessionId: session.id,
          format: exportFormat,
          title: session.title,
          updatedAt: session.updatedAt,
        });
        if (!value || value.format !== exportFormat || value.content == null) {
          failed += 1;
          continue;
        }
        bodies.push(value.content);
        labels.push(session.title ? String(session.title) : t('exportUntitled'));
      } catch {
        failed += 1;
      }
    }
    if (bodies.length === 0) {
      setBusy(false);
      notifyNote(exportAnchorRef.current, t('exportMergeEmpty'), 'warning');
      return;
    }
    const content = mergeExportBodies(bodies, exportFormat, labels);
    const mime = exportFormat === 'jsonl'
      ? 'application/jsonl;charset=utf-8'
      : exportFormat === 'txt' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8';
    const saved = await bridge.download(mergeExportFileName(exportFormat), content, mime);
    if (!saved) {
      setBusy(false);
      return;
    }
    setExportMerge(null);
    setBusy(false);
    const message = failed > 0
      ? t('exportMergePartial').replace('{ok}', String(bodies.length)).replace('{fail}', String(failed))
      : t('exportMergeDone').replace('{n}', String(bodies.length));
    notifyNote(exportAnchorRef.current, message, failed > 0 ? 'warning' : 'success');
  };

  const openSettings = () => {
    /* The settings modal is owned by the host shell. The bridge resolves the
       owner store first and falls back to the host's own trigger button; only
       when both are unavailable do we point at the page instead. */
    if (bridge && typeof bridge.openSettings === 'function' && bridge.openSettings()) return;
    setToast({ text: t('settingsHint') });
  };

  const workspaceIds = (workspace) => (workspace.sessions ?? []).map((session) => session.id);

  const renderSessionRow = (session, groupTitle = '') => {
    const checked = selected.has(session.id);
    const isArchived = Boolean(session.archived);
  const previewActions = [
    t('open'),
    isArchived ? t('unarchive') : t('archive'),
    listDeleteLabel,
    t('exportAction'),
  ].join(' / ');
    return React.createElement(
      'div',
      { key: session.id, className: cx('ss-row', checked && 'selected') },
      React.createElement('input', {
        type: 'checkbox',
        className: 'ss-check',
        checked,
        onChange: () => toggleSelect(session.id),
        'aria-label': session.title,
      }),
      React.createElement(
        'div',
        {
          className: 'ss-rowmain',
          onMouseEnter: rowPreviewEnabled
            ? (event) => scheduleRowPreview(event, session, t, groupTitle, previewActions, rowPreviewPref.delay)
            : undefined,
          onMouseMove: moveRowPreview,
          onMouseLeave: hideRowPreview,
        },
        React.createElement(
          'button',
          {
            type: 'button',
            className: 'ss-rowtitle',
            onClick: () => openSessionSafe(session.id),
          },
          session.title || session.id,
        ),
        React.createElement(
          'div',
          { className: 'ss-rowmeta' },
          React.createElement('span', null, fmtWhen(session.updatedAt)),
          React.createElement('span', null, t('messagesN').replace('{n}', String(session.messageCount ?? 0))),
          React.createElement('span', null, fmtBytes(session.sizeBytes)),
          session.running ? React.createElement('span', { className: 'ss-badge running' }, t('running')) : null,
          isArchived ? React.createElement('span', { className: 'ss-badge archived' }, t('archived')) : null,
          session.blank ? React.createElement('span', { className: 'ss-badge blank' }, t('blank')) : null,
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-rowactions' },
        React.createElement(
          Tip,
          { text: t('openSessionHint') },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-iconbtn', onClick: () => openSessionSafe(session.id) },
            t('open'),
          ),
        ),
        isArchived
          ? React.createElement(
              Tip,
              { text: t('unarchiveSessionHint') },
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-iconbtn',
                  disabled: busy,
                  onClick: () => run(async () => {
                    await bridge.api('unarchiveSessions', { sessionIds: [session.id] });
                    return t('restoredMsg').replace('{n}', '1');
                  }),
                },
                t('unarchive'),
              ),
            )
          : React.createElement(
              Tip,
              { text: t('archiveSessionHint') },
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-iconbtn',
                  disabled: busy,
                  onClick: () => archiveSessions([session.id]),
                },
                t('archive'),
              ),
            ),
        React.createElement(
          Tip,
          { text: session.running ? t('runningHint') : listDeleteHint },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-iconbtn',
              disabled: busy || session.running,
              onClick: () => deleteSessionsFromList([session.id]),
            },
            listDeleteLabel,
          ),
        ),
        React.createElement(
          Tip,
          { text: t('exportSessionHint') },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-iconbtn',
              disabled: busy,
              onClick: (event) => openExport(session, event),
            },
            t('exportAction'),
          ),
        ),
      ),
    );
  };

  const renderSessionsTab = () =>
    React.createElement(
      'div',
      null,
      React.createElement(
        'div',
        { className: 'ss-toolbar ss-sessiontoolbar' },
        React.createElement('input', {
          className: 'ss-input',
          type: 'search',
          placeholder: t('quickJumpPlaceholder'),
          value: query,
          onChange: (event) => setQuery(event.target.value),
        }),
        React.createElement(
          'div',
          {
            className: 'ss-menuwrap',
            onKeyDown: (event) => {
              if (event.key === 'Escape') setSortOpen(false);
            },
          },
          React.createElement(
            Tip,
            { text: t('sortLabel') },
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-menu-btn',
                'aria-haspopup': 'menu',
                'aria-expanded': sortOpen ? 'true' : 'false',
                onClick: () => setSortOpen((open) => !open),
              },
              t((SORT_OPTIONS.find((option) => option.id === sort) || SORT_OPTIONS[0]).key),
              React.createElement(ChevronDownIcon, { size: 14, className: 'ss-menu-chevron' }),
            ),
          ),
          sortOpen
            ? React.createElement('div', { className: 'ss-menu-backdrop', onMouseDown: () => setSortOpen(false) })
            : null,
          sortOpen
            ? React.createElement(
                'div',
                { className: 'ss-menu', role: 'menu' },
                SORT_OPTIONS.map((option) =>
                  React.createElement(
                    'button',
                    {
                      key: option.id,
                      type: 'button',
                      role: 'menuitemradio',
                      'aria-checked': sort === option.id ? 'true' : 'false',
                      className: 'ss-menu-item',
                      onClick: () => {
                        setSort(option.id);
                        setSortOpen(false);
                      },
                    },
                    t(option.key),
                    sort === option.id
                      ? React.createElement(MenuCheckIcon, { size: 14, className: 'ss-menu-check' })
                      : null,
                  ),
                ),
              )
            : null,
        ),
        React.createElement(
          'div',
          { className: 'ss-sessionactions' },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn quiet ss-iconbtn',
              disabled: busy,
              'aria-label': t('refresh'),
              onClick: (event) => {
                refresh();
                notifyNote(event.currentTarget, t('refreshed'));
              },
            },
            React.createElement(RefreshIcon, { size: 14 }),
          ),
          React.createElement(
            Tip,
            { text: t('searchEntry') },
            React.createElement(
              'button',
              {
                type: 'button',
                ref: searchBtnRef,
                className: 'ss-btn quiet ss-iconbtn' + (searchOpen ? ' ss-activebtn' : ''),
                'aria-label': t('searchEntry'),
                'aria-expanded': searchOpen ? 'true' : 'false',
                onClick: () => {
                  if (searchOpen) closeSearch();
                  else openSearch();
                },
              },
              React.createElement(SearchIcon, { size: 15 }),
            ),
          ),
          React.createElement(
            Tip,
            { text: t('tabStats') },
            React.createElement(
              'button',
              {
                type: 'button',
                ref: statsBtnRef,
                className: 'ss-btn quiet ss-iconbtn' + (statsOpen ? ' ss-activebtn' : ''),
                'aria-label': t('tabStats'),
                'aria-expanded': statsOpen ? 'true' : 'false',
                onClick: () => {
                  if (statsOpen) closeStats();
                  else openStats();
                },
              },
              React.createElement(ChartIcon, { size: 15 }),
            ),
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn quiet ss-icontextbtn',
              title: t('quickJump')
                + (qjKeys.length > 0 ? ' (' + formatShortcutKeys(qjKeys) + ')' : '')
                + ' · '
                + t('quickJumpKeysHint'),
              onClick: () => {
                if (bridge && typeof bridge.quickJump === 'function') bridge.quickJump();
              },
            },
            React.createElement(JumpIcon, { size: 15 }),
            t('quickJump'),
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn',
              disabled: busy,
              onClick: openAutoClean,
            },
            t('autoClean'),
            autoCleanBadgeCount > 0
              ? React.createElement(
                  'span',
                  { className: 'ss-btnbadge' },
                  autoCleanBadgeCount > 99 ? '99+' : String(autoCleanBadgeCount),
                )
              : null,
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-sessionfilters' },
        React.createElement(
          'div',
          { className: 'ss-scopefilter', role: 'group', 'aria-label': t('sessionFilterLabel') },
        [
          ['all', t('scopeAll')],
          ['running', t('running')],
          ['archived', t('archived')],
          ['blank', t('blank')],
        ].map(([id, label]) =>
          React.createElement(
            'button',
            {
              key: id,
              type: 'button',
              className: cx('ss-chip', sessionStatusFilter === id && 'active'),
              'aria-pressed': sessionStatusFilter === id ? 'true' : 'false',
              onClick: () => setSessionStatusFilter((current) => (current === id ? 'all' : id)),
            },
            label,
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-sessionssummary ss-kpis' },
        selected.size > 0
          ? React.createElement(
              React.Fragment,
              null,
              React.createElement('b', null, t('selectedN').replace('{n}', String(selected.size))),
              React.createElement(
                'span',
                null,
                fmtBytes(
                  sessions
                    .filter((session) => selected.has(session.id))
                    .reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0),
                ),
              ),
              React.createElement(
                'span',
                null,
                t('workspacesN').replace(
                  '{n}',
                  String(
                    new Set(
                      sessions
                        .filter((session) => selected.has(session.id))
                        .map((session) => session.workspaceTitle || session.workspaceId || '')
                        .filter(Boolean),
                    ).size,
                  ),
                ),
              ),
              React.createElement(
                Tip,
                { text: t('exportMergeHint').replace('{n}', String(selected.size)) },
                React.createElement('button', { type: 'button', className: 'ss-btn tiny', disabled: busy, onClick: openMergeExport }, t('exportMergeAction')),
              ),
              React.createElement(
                Tip,
                { text: t('archiveSessionHint') },
                React.createElement('button', { type: 'button', className: 'ss-btn tiny', disabled: busy, onClick: () => archiveSessions([...selected]) }, t('archive')),
              ),
              React.createElement(
                Tip,
                {
                  text: sessions.some((session) => selected.has(session.id) && session.running)
                    ? t('runningHint')
                    : listDeleteHint,
                },
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-btn tiny',
                    disabled: busy || sessions.some((session) => selected.has(session.id) && session.running),
                    onClick: () => deleteSessionsFromList([...selected]),
                  },
                  listDeleteLabel,
                ),
              ),
            )
          : (t('total')
              .replace('{n}', String(sessions.length))
              .replace('{size}', fmtBytes(totalSize))
            + (blankSessions.length > 0
              ? ' · ' + t('blank') + ' ' + String(blankSessions.length)
              : '')),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-card ss-sessioncard' },
      groups.length === 0
        ? React.createElement('div', { className: 'ss-empty' }, sessions.length === 0 ? t('noSessions') : t('noVisibleSessions'))
        : groups.map((group) =>
            React.createElement(
              'div',
              { key: group.id, className: 'ss-group' },
              React.createElement(
                'div',
                { className: 'ss-grouphead' },
                React.createElement(
                  Tip,
                  { text: collapsedGroups.has(groupKeyOf(group)) ? t('expandGroup') : t('collapseGroup') },
                  React.createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'ss-groupcollapse',
                      'aria-expanded': collapsedGroups.has(groupKeyOf(group)) ? 'false' : 'true',
                      onClick: () => toggleGroupCollapsed(groupKeyOf(group)),
                    },
                    React.createElement(ChevronDownIcon, {
                      size: 14,
                      className: cx('ss-groupcollapse-icon', collapsedGroups.has(groupKeyOf(group)) && 'collapsed'),
                    }),
                  ),
                ),
                React.createElement('b', null, workspaceDisplayName(group)),
                React.createElement('span', null, t('workspaceGroup').replace('{n}', String(group.sessions.length))),
                group.path
                  ? React.createElement(
                      'button',
                      { type: 'button', className: 'ss-chip', onClick: () => openWorkspacePath(group.path) },
                      t('openPath'),
                    )
                  : null,
                group.path
                  ? React.createElement(
                      'button',
                      {
                        type: 'button',
                        className: 'ss-chip',
                        onClick: () => toggleGroupPath(groupKeyOf(group)),
                      },
                      visiblePaths.has(groupKeyOf(group)) ? t('hidePath') : t('showPath'),
                    )
                  : null,
                group.path && visiblePaths.has(groupKeyOf(group))
                  ? React.createElement('span', { className: 'ss-wspath' }, group.path)
                  : null,
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-chip',
                    style: { marginLeft: 'auto' },
                    onClick: () =>
                      groupAllSelected(group)
                        ? unselectMany(group.sessions.map((session) => session.id))
                        : selectMany(group.sessions.map((session) => session.id)),
                  },
                  t(groupAllSelected(group) ? 'clearAll' : 'selectAll'),
                ),
              ),
              (() => {
                const groupKey = groupKeyOf(group);
                const collapsed = collapsedGroups.has(groupKey);
                if (collapsed && !closingGroups.has(groupKey)) return null;
                return React.createElement(
                  'div',
                  {
                    className: 'ss-groupanim',
                    ref: (node) => {
                      if (!node) {
                        groupNodeRefs.current.delete(groupKey);
                        return;
                      }
                      groupNodeRefs.current.set(groupKey, node);
                      if (openingGroupsRef.current.has(groupKey)) {
                        openingGroupsRef.current.delete(groupKey);
                        node.style.height = '0px';
                        void node.offsetHeight;
                        node.style.height = `${node.scrollHeight}px`;
                        groupTimersRef.current.set(groupKey, setTimeout(() => {
                          groupTimersRef.current.delete(groupKey);
                          if (groupNodeRefs.current.get(groupKey) === node && node.style) node.style.height = '';
                        }, GROUP_ANIM_MS + 400));
                      }
                    },
                    onTransitionEnd: (event) => {
                      if (!event || event.target !== event.currentTarget || event.propertyName !== 'height') return;
                      if (closingGroups.has(groupKey)) finishGroupClose(groupKey);
                      else if (event.currentTarget.style) event.currentTarget.style.height = '';
                    },
                  },
                  group.sessions.map((session) => renderSessionRow(session, group.title)),
                );
              })(),
            ),
          ),
        ),
    );

  const renderTrashTab = () =>
    React.createElement(
      'div',
      null,
      trash.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-toolbar' },
            React.createElement('span', { className: 'ss-kpis' }, t('total').replace('{n}', String(trash.length)).replace('{size}', fmtBytes(trashSize))),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-chip',
                onClick: () => {
                  const allSelected = trash.every((entry) => selected.has(entry.sessionId));
                  const next = new Set(selected);
                  trash.forEach((entry) => {
                    if (allSelected) next.delete(entry.sessionId);
                    else next.add(entry.sessionId);
                  });
                  setSelected(next);
                },
              },
              trash.every((entry) => selected.has(entry.sessionId)) ? t('clearAll') : t('selectAll'),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-btn danger',
                disabled: busy,
                onClick: emptyTrash,
                style: { marginLeft: 'auto' },
              },
              t('emptyTrash'),
            ),
          )
        : null,
      React.createElement('div', { className: 'ss-hint', style: { marginBottom: 12 } }, t('trashHint')),
      trash.length === 0
        ? React.createElement(
            'div',
            { className: 'ss-empty ss-empty-illustrated' },
            React.createElement(TrashEmptyIcon, { size: 40 }),
            React.createElement('div', null, t('noTrash')),
          )
        : trash.map((entry) =>
            React.createElement(
              'div',
              { key: entry.sessionId, className: cx('ss-row', selected.has(entry.sessionId) && 'selected') },
              React.createElement('input', {
                type: 'checkbox',
                className: 'ss-check',
                checked: selected.has(entry.sessionId),
                onChange: () => toggleSelect(entry.sessionId),
                'aria-label': entry.title,
              }),
              React.createElement(
                'div',
                { className: 'ss-rowmain' },
                React.createElement('span', { className: 'ss-rowtitle', title: entry.title }, entry.title),
                React.createElement(
                  'span',
                  { className: 'ss-rowmeta' },
                  React.createElement('span', null, entry.workspaceTitle || t('unknownWorkspace')),
                  React.createElement('span', { title: fmtStamp(entry.deletedAt) }, t('deletedAt').replace('{time}', fmtWhen(entry.deletedAt))),
                  React.createElement('span', null, fmtBytes(entry.sizeBytes)),
                  entry.wasArchived ? React.createElement('span', { className: 'ss-badge archived' }, t('archived')) : null,
                ),
              ),
              React.createElement(
                'div',
                { className: 'ss-rowactions' },
                React.createElement('button', { type: 'button', className: 'ss-iconbtn', disabled: busy, onClick: () => restoreFromTrash([entry.sessionId]) }, t('restore')),
                React.createElement('button', { type: 'button', className: 'ss-iconbtn danger', disabled: busy, onClick: () => purgeFromTrash([entry.sessionId]) }, t('purge')),
              ),
            ),
          ),
      selected.size > 0 && trash.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-card ss-selectbar', style: { marginTop: 14 } },
            React.createElement(
              'div',
              { className: 'ss-toolbar', style: { marginBottom: 0 } },
              React.createElement('span', { className: 'ss-kpis' }, t('selectedN').replace('{n}', String(selected.size))),
              React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => restoreFromTrash([...selected].filter((id) => trash.some((entry) => entry.sessionId === id))) }, t('restore')),
              React.createElement('button', { type: 'button', className: 'ss-btn danger', disabled: busy, onClick: () => purgeFromTrash([...selected].filter((id) => trash.some((entry) => entry.sessionId === id))) }, t('purge')),
              React.createElement('button', { type: 'button', className: 'ss-btn ghost', onClick: () => setSelected(new Set()) }, t('clearSelection')),
            ),
          )
        : null,
    );

  const normalizeName = (value) =>
    String(value ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const localeId = bridge.getLocaleId();

  const localizeText = (value) => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value !== 'object') return '';
    const candidates = [localeId, String(localeId || '').split('-')[0], 'en'];
    for (const key of candidates) {
      if (key && typeof value[key] === 'string') return value[key];
    }
    const first = Object.values(value).find((entry) => typeof entry === 'string');
    return typeof first === 'string' ? first : '';
  };

  const inventoryItems = Array.isArray(inventory?.items) ? inventory.items : [];
  const inventoryByKey = new Map();
  for (const item of inventoryItems) {
    const key = item?.key || normalizeName(item?.moduleName);
    if (key && !inventoryByKey.has(key)) inventoryByKey.set(key, item);
  }

  const findInventory = (panel) => {
    const registrant = normalizeName(panel.registrant);
    if (!registrant) return null;
    if (inventoryByKey.has(registrant)) return inventoryByKey.get(registrant);
    for (const [key, item] of inventoryByKey) {
      if (key && (key.includes(registrant) || registrant.includes(key))) return item;
    }
    return null;
  };

  /* ---- composition plane (global host loader vs Agent preset session) ---- */

  const scopesOf = (item) => {
    const scopes = item && Array.isArray(item.scopes) ? item.scopes : [];
    return scopes.length > 0 ? scopes : ['global'];
  };

  const isSessionOnly = (item) => {
    const scopes = scopesOf(item);
    return scopes.indexOf('session') !== -1 && scopes.indexOf('global') === -1;
  };

  const scopeTag = (item) => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) {
      return { key: 'scopeBoth', tone: 'scope-both', title: t('scopeBothHint') };
    }
    if (scopes.indexOf('session') !== -1) {
      return { key: 'scopeSession', tone: 'scope-session', title: t('scopeSessionHint') };
    }
    return { key: 'scopeGlobal', tone: 'scope-global', title: t('scopeGlobalHint') };
  };

  const scopeMatches = (item) => {
    if (scopeFilter === 'all') return true;
    const scopes = scopesOf(item);
    return scopeFilter === 'global' ? scopes.indexOf('global') !== -1 : scopes.indexOf('session') !== -1;
  };

  // The inventory row is the source of truth for "enabled"; rows that are not
  // part of the inventory (the built-in Plugins entry) count as enabled.
  const statusMatches = (item) => {
    if (statusFilter === 'all') return true;
    const enabled = item ? item.enabled !== false : true;
    return statusFilter === 'enabled' ? enabled : !enabled;
  };

  // DSH-internal virtual nodes (for example cordis:include) have no bundle
  // metadata and use a loader-builtin module name prefix; the third-party
  // fallback must not claim them. readOnlyReason alone says nothing about
  // provenance, so it is not used here.
  const isInternalNode = (item) =>
    Boolean(
      item &&
        item.official !== true &&
        !item.availability &&
        !item.source &&
        !item.bundle &&
        /^(?:cordis|dsh|plugin):/i.test(String(item.moduleName || '')),
    );

  const originKeyOf = (item) => {
    if (!item) return 'builtin';
    if (item.readOnlyReason === 'preset-managed') return 'preset';
    if (isHostBundle(item)) return 'builtin';
    if (isInternalNode(item)) return 'builtin';
    if (item.official === true) return 'official';
    if (/^@deepseek-ai\//i.test(String(item.moduleName || ''))) return 'official';
    if (item.source && /^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(item.source)) return 'local';
    if (Array.isArray(item.presets) && item.presets.length > 0) return 'preset';
    return 'thirdparty';
  };

  const originMatches = (item) => originFilter === 'all' || originKeyOf(item) === originFilter;

  const scopeDetail = (item) => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) return t('scopeAll');
    return scopes.indexOf('session') !== -1 ? t('scopeSession') : t('scopeGlobal');
  };

  const presetsDetail = (item) => {
    const presets = item && Array.isArray(item.presets) ? item.presets : [];
    if (presets.length === 0) return '—';
    return presets
      .map((preset) => {
        let text = preset.name || preset.id || '';
        if (preset.default === true) text += '（' + t('scopeDefaultPreset') + '）';
        if (preset.enabled === 'conditional') text += '（' + t('scopeConditional') + '）';
        return text;
      })
      .join('、');
  };

  const shortSource = (source) => {
    if (!source) return '';
    if (/^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(source)) return t('panelLocal');
    if (/^git|^https?:.*\.git$/i.test(source)) return 'Git';
    return source;
  };

  const ORIGIN_LABELS = {
    builtin: 'panelBuiltin',
    official: 'panelOfficial',
    local: 'panelLocal',
    preset: 'panelPreset',
    thirdparty: 'panelThirdParty',
  };

  const panelOrigin = (item) => t(ORIGIN_LABELS[originKeyOf(item)] || 'panelThirdParty');

  // Bundles the installation itself ships (core tools, services and built-in
  // panels) all carry the DSH version; that stays as the inline meta version.
  const isHostBundle = (item) => Boolean(item && item.availability === 'installation');

  const compatInfo = (panelId, item) => {
    const own = panelId === PANEL_ID || (item && item.bundle === 'dsh-keeper-plugin');
    if (own) {
      const state = compatibilityState(boot);
      const tone = state.satisfied === true ? 'on' : state.satisfied === false ? 'failed' : 'warn';
      const reason = state.satisfied === true ? '' : compatibilityReasonLabel(boot, t);
      return { text: compatibilityLabel(boot, t), reason, tone, range: state.range || '' };
    }
    if (!item || isHostBundle(item) || isInternalNode(item)) {
      return { text: t('compatOk'), reason: t('compatHostHint'), tone: 'on', range: '' };
    }
    const preset = item.readOnlyReason === 'preset-managed';
    return {
      text: t('compatUndeclared'),
      reason: preset ? t('compatPresetHint') : t('compatUndeclaredHint'),
      tone: 'off',
      range: '',
    };
  };

  const panelCompatChip = (panelId, item) => {
    const info = compatInfo(panelId, item);
    return React.createElement('span', { className: 'ss-tag ' + info.tone, title: info.reason }, info.text);
  };

  const compatDetailNode = (compat) => {
    const reason = compat.reason ? String(compat.reason).replace(/[。.]$/u, '') : '';
    return React.createElement(
      'span',
      { className: 'ss-compatval ss-compat-' + compat.tone },
      React.createElement(
        'span',
        { className: 'ss-compattext' },
        React.createElement('span', { className: 'ss-compatlabel' }, compat.text),
        reason ? React.createElement('span', { className: 'ss-compatreason' }, '（' + reason + '）') : null,
      ),
    );
  };

  const updatePhaseLabelKey = (step) =>
    step === 'removing'
      ? 'panelUpdatePhaseRemoving'
      : step === 'installing'
        ? 'panelUpdatePhaseInstalling'
        : step === 'restoring'
          ? 'panelUpdatePhaseRestoring'
          : 'panelUpdatePhaseChecking';

  const updateTagKeyOf = (panelId, item) => (item && (item.entryId || item.moduleName)) || panelId || '';

  const renderPanelInlineMeta = (panelId, item) => {
    const version = item && item.version ? 'v' + item.version : '';
    const origin = panelOrigin(item);
    // A panel can outlive its inventory row for a moment: while a plugin update
    // is installing, the entry disappears from the inventory before the panel
    // list refreshes. Reading `item.entryId` unguarded crashed the whole panel
    // slot (blank page) in exactly that window.
    const itemKey = item ? item.entryId || item.moduleName || '' : '';
    const update = itemKey ? updateRowOf(item) : null;
    const tagKey = updateTagKeyOf(panelId, item);
    const busy = Boolean(updatePhase) && itemKey !== '' && updatingKey === itemKey;
    const phaseKey = updatePhaseLabelKey(updatePhase && updatePhase.step);
    const elapsed = busy ? Math.max(1, Math.round((Date.now() - (updatePhase.startedAt || Date.now())) / 1000)) : 0;
    return React.createElement(
      'span',
      { className: 'ss-meta ss-panelinline' },
      version ? version + ' · ' + origin : origin,
      update && update.updateAvailable
        ? busy
          ? React.createElement(
              'span',
              { className: 'ss-updatetag ss-updatetagbusy', role: 'status', 'aria-live': 'polite' },
              React.createElement('span', { className: 'ss-minispin', 'aria-hidden': 'true' }),
              t(phaseKey) + ' ' + elapsed + 's',
            )
          : React.createElement(
              'span',
              {
                className: 'ss-updatetagwrap',
                onMouseEnter: () => {
                  if (!updatingKey) setUpdateTagHoverKey(tagKey);
                },
                onMouseLeave: () => setUpdateTagHoverKey((previous) => (previous === tagKey ? '' : previous)),
              },
              React.createElement(
                Tip,
                { text: updatingKey ? '' : t('panelUpdateClickHint') },
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-updatetag ss-updatetagbtn' + (updatingKey === itemKey ? ' busy' : ''),
                    disabled: Boolean(updatingKey),
                    onClick: (event) => {
                      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                      planUpdatePlugin(item, event);
                    },
                  },
                  updatingKey === itemKey
                    ? t('panelUpdating')
                    : `${t('panelUpdateAvailable')} ${update.latest}`,
                ),
              ),
            )
        : null,
    );
  };

  const panelStatus = (item) => {
    if (!item) return null;
    if (item.fiberPhase === 'failed') return { key: 'panelStateFailed', tone: 'error' };
    if (item.enabled !== true) return { key: 'panelStateDisabled', tone: 'muted' };
    if (item.readOnlyReason) return { key: 'panelStateReadOnly', tone: 'info' };
    return { key: 'panelStateActive', tone: 'ok' };
  };

  const panelPhaseText = (item) => {
    if (!item) return t('panelPhaseBuiltin');
    const phase = item && item.fiberPhase;
    if (!phase) {
      if (item && item.enabled === false) return t('panelPhaseNotLoaded');
      return '—';
    }
    if (phase === 'pending') return t('panelPhasePending');
    if (phase === 'loading') return t('panelPhaseLoading');
    if (phase === 'active') return t('panelPhaseActive');
    if (phase === 'failed') return t('panelPhaseFailed');
    if (phase === 'unloading') return t('panelPhaseUnloading');
    return String(phase);
  };

  const panelPhaseNode = (item) => {
    const phase = item && item.fiberPhase;
    const known = ['pending', 'loading', 'active', 'failed', 'unloading'];
    const disabled = !!(item && item.enabled === false && !phase);
    const tone = !item
      ? 'builtin'
      : phase
        ? (known.includes(phase) ? phase : 'unknown')
        : disabled
          ? 'notloaded'
          : 'unknown';
    const state = React.createElement(
      'span',
      { key: 'state', className: `ss-phase ss-phase-${tone}` },
      panelPhaseText(item),
    );
    if (!disabled) return state;
    return React.createElement(
      'span',
      { className: 'ss-phasewrap' },
      state,
      React.createElement(
        'span',
        { key: 'reason', className: 'ss-phasereason' },
        `（${panelDisabledReasonText(item)}）`,
      ),
    );
  };

  const panelReadOnlyText = (item) => {
    const reason = item && item.readOnlyReason;
    if (!reason) return '—';
    if (reason === 'management-required') return t('panelStateReadOnly');
    if (reason === 'unaddressable') return t('panelStateUnaddressable');
    if (reason === 'preset-managed') return t('panelStatePresetManaged');
    return String(reason);
  };

  const panelPatchOverride = (item) => {
    if (!item || !profileOverrides.length) return null;
    const ids = new Set();
    const add = (value) => {
      if (typeof value === 'string' && value) ids.add(value);
    };
    add(item.entryId);
    add(item.key);
    add(item.id);
    let cursor = item.entryId || item.id || '';
    while (cursor.includes(':')) {
      cursor = cursor.slice(cursor.indexOf(':') + 1);
      add(cursor);
    }
    return profileOverrides.find((row) => row && ids.has(row.id)) || null;
  };

  const panelDisabledReasonText = (item) => {
    if (!item) return '—';
    const reason = item.readOnlyReason;
    if (reason === 'management-required') return t('panelReasonManaged');
    if (reason === 'preset-managed') return t('panelReasonPreset');
    if (reason === 'unaddressable') return t('panelReasonUnaddressable');
    const override = panelPatchOverride(item);
    if (override) {
      if (override.conditional) return t('panelReasonConditional');
      return override.disabled ? t('panelReasonManualDisabled') : t('panelReasonDefaultDisabled');
    }
    return t('panelReasonDefaultDisabled');
  };

  const DETAIL_ANIM_MS = 280;
  const clearDetailTimer = (id) => {
    const timer = detailTimersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      detailTimersRef.current.delete(id);
    }
  };
  const finishDetailClose = (id) => {
    clearDetailTimer(id);
    // Drop the node reference only. The inline height is intentionally left at
    // `0px` until React unmounts the block: clearing it first would expand the
    // detail back to its full height for one layout pass, which made the rows
    // below visibly flash.
    detailNodeRefs.current.delete(id);
    // Expand state goes first: if these two updates ever land in separate
    // renders, the row must not render its `open` class again (that would
    // replay the expand animation on a zero-height block).
    setExpandedPanels((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    setClosingDetails((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  };
  const expandDetail = (id) => {
    clearDetailTimer(id);
    setClosingDetails((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    setExpandedPanels((previous) => {
      if (previous.has(id)) return previous;
      return new Set(previous).add(id);
    });
    const node = detailNodeRefs.current.get(id);
    if (node && node.style && node.style.height) {
      node.style.height = '0px';
      void node.offsetHeight;
      node.style.height = `${node.scrollHeight}px`;
      detailTimersRef.current.set(id, setTimeout(() => {
        detailTimersRef.current.delete(id);
        if (node.style) node.style.height = '';
      }, DETAIL_ANIM_MS + 400));
    }
  };
  const collapseDetail = (id) => {
    clearDetailTimer(id);
    const node = detailNodeRefs.current.get(id);
    if (node && node.style && typeof node.getBoundingClientRect === 'function') {
      // Pin the rendered height first: transitioning out of `auto` never
      // animates, so the measured pixel height is the only reliable start
      // value for a CSS height transition. Do this before the state update so
      // the measured value is never taken while the `open` class is changing.
      node.style.height = `${node.getBoundingClientRect().height}px`;
      void node.offsetHeight;
      node.style.height = '0px';
    }
    setClosingDetails((previous) => {
      if (previous.has(id)) return previous;
      return new Set(previous).add(id);
    });
    const timer = setTimeout(() => finishDetailClose(id), node ? DETAIL_ANIM_MS + 900 : DETAIL_ANIM_MS);
    detailTimersRef.current.set(id, timer);
  };
  const togglePanelDetails = (id) => {
    if (closingDetails.has(id)) {
      expandDetail(id);
      return;
    }
    if (expandedPanels.has(id)) collapseDetail(id);
    else expandDetail(id);
  };
  const renderDetailBlock = (id, factory) => {
    const open = expandedPanels.has(id);
    const closing = closingDetails.has(id);
    if (!open && !closing) return null;
    return React.createElement(
      'div',
      {
        // Keep the `open` class while collapsing: swapping it for `closing`
        // removed the finished expand animation in the same frame the inline
        // height starts moving, which made Chromium repaint the rows below.
        className: 'ss-detail-anim open',
        ref: (node) => {
          if (node) detailNodeRefs.current.set(id, node);
          else detailNodeRefs.current.delete(id);
        },
        onTransitionEnd: (event) => {
          if (!event || event.target !== event.currentTarget) return;
          if (event.propertyName !== 'height') return;
          if (closing) {
            finishDetailClose(id);
          } else if (event.currentTarget && event.currentTarget.style) {
            event.currentTarget.style.height = '';
          }
        },
      },
      safeDetails(factory),
    );
  };

  const safeDetails = (factory) => {
    try {
      return factory();
    } catch (error) {
      return React.createElement('div', { className: 'ss-detail' }, t('panelDetailsFailed'));
    }
  };

  const CJK_TEXT = /[\u3400-\u9fff\u3000-\u303f]/;

  const descriptionKeyOf = (item, fallback) =>
    `desc:${(item && (item.key || item.moduleName || item.entryId)) || fallback || ''}`;

  const translateDescription = async (key, text) => {
    setTranslations((previous) => ({
      ...previous,
      [key]: { status: 'loading', text: (previous[key] && previous[key].text) || '', showOriginal: false },
    }));
    try {
      const value = await bridge.api('translateText', { text });
      const translated = value && typeof value.text === 'string' ? value.text : '';
      setTranslations((previous) => ({
        ...previous,
        [key]: { status: translated ? 'done' : 'error', text: translated, showOriginal: false },
      }));
    } catch (error) {
      setTranslations((previous) => ({ ...previous, [key]: { status: 'error', text: '', showOriginal: false } }));
      const message = (error && error.message) || '';
      setToast({ text: /Unknown method|NOT_FOUND/i.test(message) ? t('translateRestart') : message || t('translateFailed') });
    }
  };

  const descriptionNode = (item, fallbackKey) => {
    const raw = localizeText(item && item.description);
    if (!raw) return React.createElement('div', { className: 'ss-detaildesc' }, t('panelNoDescription'));
    const english = !CJK_TEXT.test(raw);
    if (!english) return React.createElement('div', { className: 'ss-detaildesc' }, raw);
    const key = descriptionKeyOf(item, fallbackKey);
    const entry = translations[key];
    const translated = entry && entry.status === 'done' && entry.text ? entry.text : '';
    const loading = Boolean(entry && entry.status === 'loading');
    const failed = Boolean(entry && entry.status === 'error');
    const showOriginal = Boolean(entry && entry.showOriginal);
    const display = translated && !showOriginal ? translated : raw;
    const label = loading
      ? t('translating')
      : translated
        ? showOriginal
          ? t('showTranslatedDesc')
          : t('showOriginalDesc')
        : failed
          ? t('retryTranslate')
          : t('translateToZh');
    return React.createElement(
      'div',
      { className: 'ss-detaildescrow' },
      React.createElement('div', { className: 'ss-detaildesc' }, display),
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-btn tiny quiet',
          disabled: loading,
          onClick: () => {
            if (translated) {
              setTranslations((previous) => ({ ...previous, [key]: { ...previous[key], showOriginal: !showOriginal } }));
            } else {
              void translateDescription(key, raw);
            }
          },
        },
        label,
      ),
    );
  };

  const copiedTimer = React.useRef(null);

  const copyIdNode = (value) => {
    const id = value === undefined || value === null || value === '' ? '—' : String(value);
    const parts = [React.createElement('span', { key: 'text', className: 'ss-idtext' }, id)];
    if (id !== '—') {
      const copied = copiedId === id;
      parts.push(
        React.createElement(
          Tip,
          { key: 'copy', text: t('panelCopyId') },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-copyid',
              'aria-label': t('panelCopyId'),
              onClick: async (event) => {
                if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                await bridge.copyText(id);
                setToast({ text: t('panelCopied') });
                setCopiedId(id);
                if (copiedTimer.current) clearTimeout(copiedTimer.current);
                copiedTimer.current = setTimeout(() => {
                  setCopiedId((current) => (current === id ? null : current));
                }, 1200);
              },
            },
            copied
              ? React.createElement(MenuCheckIcon, { size: 12 })
              : React.createElement(CopyIcon, { size: 13 }),
          ),
        ),
      );
    }
    return React.createElement('span', { className: 'ss-idline' }, parts);
  };

  const updateMap = React.useMemo(() => {
    const map = new Map();
    for (const row of (pluginUpdates && pluginUpdates.items) || []) {
      if (row && row.entryId) map.set(row.entryId, row);
    }
    return map;
  }, [pluginUpdates]);

  const updateRowOf = (item) => (item && item.entryId ? updateMap.get(item.entryId) : null) || null;
  const effectTagOf = (item) =>
    item &&
    pendingEffect &&
    (pendingEffect.key === item.entryId || pendingEffect.key === item.moduleName)
      ? React.createElement('span', { className: 'ss-effecttag' }, t('panelUpdateWait'))
      : null;

  const exitUpdatesOnly = (restore) => {
    setUpdatesOnly(false);
    const snapshot = updatesOnlySnapshotRef.current;
    updatesOnlySnapshotRef.current = null;
    if (!restore || !snapshot) return;
    setPanelQuery(snapshot.panelQuery);
    setScopeFilter(snapshot.scopeFilter);
    setStatusFilter(snapshot.statusFilter);
    setOriginFilter(snapshot.originFilter);
    setOthersOpen(snapshot.othersOpen);
  };

  // Entering 插件管理 always starts from the full list: keep the tags and the
  // "发现 N 个…" banner, but drop any "只看可更新" filter left from a previous
  // manual check.
  React.useEffect(() => {
    if (tab === 'panels' && updatesOnly) exitUpdatesOnly(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const runUpdateCheck = (event) => {
    if (updatesBusy) return;
    setUpdatesBusy(true);
    setUpdatesError('');
    void bridge
      .api('checkPluginUpdates', { refresh: true })
      .then((result) => {
        writeLastUpdateCheck(Date.now());
        writeUpdateCache(result || null);
        setPluginUpdates(result || null);
        setUpdatesBannerClosed(false);
        const pending = ((result && result.items) || []).filter((row) => row && row.updateAvailable);
        const count = pending.length;
        if (count > 0) {
          if (!updatesOnly) {
            updatesOnlySnapshotRef.current = {
              panelQuery,
              scopeFilter,
              statusFilter,
              originFilter,
              othersOpen,
            };
          }
          setUpdatesOnly(true);
        } else {
          exitUpdatesOnly(true);
        }
        if (count > 0) {
          notifyNote(
            event && event.currentTarget,
            count === 1
              ? t('panelUpdatesToastFoundOne')
              : t('panelUpdatesToastFound').replace('{n}', String(count)),
          );
        } else {
          notifyNote(event && event.currentTarget, t('panelUpdatesUpToDate'));
        }
      })
      .catch((error) => {
        setUpdatesError(error && error.message ? String(error.message) : String(error));
        notifyNote(event && event.currentTarget, t('panelUpdatesFailed'), 'error');
      })
      .finally(() => setUpdatesBusy(false));
  };

  const planUpdatePlugin = (item, event) => {
    if (!item || !item.moduleName || updatingKey) return;
    const key = item.entryId || item.moduleName;
    setUpdatingKey(key);
    void bridge
      .api('planPluginUpdate', { name: item.moduleName })
      .then((plan) => {
        setUpdatingKey('');
        const zhName =
          localizeText(item.titleZh) ||
          (item.title && typeof item.title === 'object' && typeof item.title.zh === 'string' ? item.title.zh : '');
        const enName =
          (item.title && typeof item.title === 'object' && typeof item.title.en === 'string' && item.title.en) ||
          item.shortName ||
          localizeText(item.title) ||
          item.moduleName;
        const base = zhName || enName || item.moduleName;
        const displayName = base && item.moduleName && !base.includes(item.moduleName) ? base + ' (' + item.moduleName + ')' : base;
        setConfirm({
          title: t('panelUpdateTitle'),
          body: t('panelUpdateBody')
            .replace('{name}', displayName)
            .replace('{from}', plan.from ? 'v' + plan.from : '—')
            .replace('{to}', 'v' + plan.to),
          confirmLabel: t('panelUpdateConfirm'),
          onConfirm: () => {
            setConfirm(null);
            runUpdatePlugin(item, plan);
          },
        });
      })
      .catch((error) => {
        setUpdatingKey('');
        notifyNote(event && event.currentTarget, (error && error.message) || t('panelUpdateFailed'), 'error');
      });
  };

  const runUpdatePlugin = (item, plan) => {
    const key = item.entryId || item.moduleName;
    const requestId = 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const startedAt = Date.now();
    setUpdatingKey(key);
    setUpdateElapsed(0);
    setUpdatePhase({ requestId, step: 'checking', startedAt, updatedAt: startedAt });
    setOutcome({
      icon: SpinnerIcon,
      title: t('panelUpdateRunningTitle'),
      body: t('panelUpdateRunningBody')
        .replace('{name}', pluginDisplayName(item))
        .replace('{from}', plan && plan.from ? 'v' + plan.from : '—')
        .replace('{to}', 'v' + String((plan && plan.to) || '')),
      busy: true,
      live: true,
      busyLabel: t('panelUpdateBackground'),
      // Closing the dialog only stops watching: the update runs on the host.
      onCancel: () => {
        setOutcome(null);
        notifyNote(null, t('panelUpdateBackgroundToast'), 'info');
      },
      onConfirm: () => {},
    });
    const timer = setInterval(() => {
      setUpdateElapsed(Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
      void bridge
        .api('updateProgress', { requestId })
        .then((progress) => {
          if (progress && typeof progress.step === 'string') setUpdatePhase(progress);
        })
        .catch(() => {});
    }, 500);
    void bridge
      .api('updatePlugin', { name: item.moduleName, requestId })
      .then((result) => {
        if (!result || result.ok !== true) {
          throw new Error((result && result.error && result.error.message) || t('panelUpdateFailed'));
        }
        const nextUpdates = pluginUpdates && Array.isArray(pluginUpdates.items)
          ? { ...pluginUpdates, items: pluginUpdates.items.filter((row) => !row || row.entryId !== item.entryId) }
          : pluginUpdates;
        setPluginUpdates(nextUpdates);
        writeUpdateCache(nextUpdates);
        const remaining = ((nextUpdates && nextUpdates.items) || []).filter(
          (row) =>
            row &&
            row.updateAvailable &&
            row.entryId !== item.entryId &&
            row.moduleName !== item.moduleName,
        ).length;
        if (remaining === 0 && updatesOnly) exitUpdatesOnly(true);
        const installed = result.installed || plan.to;
        const doneBody = pluginHasSidebarPanel(item) ? t('panelUpdateDoneBody') : t('panelUpdateDoneBodyGeneric');
        setOutcome({
          title: t('panelUpdateDoneTitle'),
          icon: CheckCircleIcon,
          body: doneBody
            .replace('{name}', pluginDisplayName(item))
            .replace('{to}', String(installed)),
          confirmLabel: t('panelUpdateOk'),
          cancelLabel: t('reloadPage'),
          focusConfirm: true,
          onCancel: () => {
            setOutcome(null);
            if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
              window.location.reload();
            }
          },
          onConfirm: () => setOutcome(null),
        });
        void bridge
          .api('pluginInventory', { refresh: true })
          .then((next) => {
            if (next) setInventory(next);
          })
          .catch(() => {});
        if (pendingEffectTimerRef.current) clearTimeout(pendingEffectTimerRef.current);
        setPendingEffect({ key, at: Date.now() });
        pendingEffectTimerRef.current = setTimeout(() => {
          setPendingEffect(null);
          pendingEffectTimerRef.current = null;
        }, 8000);
        return undefined;
      })
      .catch((error) => {
        const message = (error && error.message) || t('panelUpdateFailed');
        setOutcome({
          title: t('panelUpdateFailed'),
          icon: AlertIcon,
          iconDanger: true,
          body: t('panelUpdateFailedBody').replace('{message}', message),
          confirmLabel: t('panelUpdateRetry'),
          cancelLabel: t('close'),
          onCancel: () => setOutcome(null),
          onConfirm: () => {
            setOutcome(null);
            planUpdatePlugin(item);
          },
        });
      })
      .finally(() => {
        clearInterval(timer);
        setUpdatePhase(null);
        setUpdateElapsed(0);
        setUpdatingKey('');
      });
  };

  const panelDetails = (panel, item) => {
    const compat = compatInfo(panel.id, item);
    const compatDetail = compatDetailNode(compat);
    const rows = [
      [t('panelPkgFull'), (item && item.moduleName) || panel.registrant || '—'],
      [t('panelEntryId'), copyIdNode(panel.id)],
      [t('panelVersion'), (item && item.version) || '—'],
      [t('panelLatestVersion'), (() => {
        const update = updateRowOf(item);
        return update && update.latest ? 'v' + update.latest : '—';
      })()],
      [t('panelOrigin'), panelOrigin(item)],
      [t('panelSource'), (item && (shortSource(item.source) || item.bundle)) || '—'],
      [t('scopeTitle'), scopeDetail(item)],
      [t('scopePresets'), presetsDetail(item)],
      [t('panelLoadState'), panelPhaseNode(item)],
      [t('panelReadOnly'), panelReadOnlyText(item)],
      [t('panelRemovable'), removableDetail(item)],
      [t('compatRange'), compat.range || '—'],
      [t('compatibility'), compatDetail],
    ];
    return React.createElement(
      'div',
      { className: 'ss-detail' },
      React.createElement(
        'div',
        { className: 'ss-detailgrid' },
        rows.map(([key, value]) =>
          React.createElement(
            'div',
            { key, className: 'ss-detailrow' },
            React.createElement('span', { className: 'ss-detailkey' }, key),
            React.createElement(
              'span',
              {
                className:
                  typeof value === 'string' || typeof value === 'number' ? 'ss-detailval' : 'ss-detailval ss-detailvalnode',
              },
              typeof value === 'string' || typeof value === 'number' ? String(value) : value,
            ),
          ),
        ),
      ),
      React.createElement('div', { className: 'ss-detaildivider' }),
      descriptionNode(item, panel.id),
      React.createElement(
        'div',
        { className: 'ss-detailactions' },
        React.createElement('button', { type: 'button', className: 'ss-btn quiet', onClick: () => bridge.openPanel(panel.id) }, t('panelOpen')),
      ),
    );
  };

  const pluginDisplayName = (item) => {
    if (!item) return '—';
    // Display strategy (user decision): chinese title, with the short technical
    // name in parentheses. Chinese names come from the host inventory; when the
    // host cannot resolve one we fall back to the technical name alone.
    const technical = item.shortName || localizeText(item.title) || item.moduleName || '';
    const zh = localizeText(item.titleZh);
    if (!zh) return technical || '—';
    if (!technical || zh === technical) return zh;
    // Some inventory titles already carry a technical alias, either the short
    // name or the module name, e.g. 费用计量 (dsh-cost-meter). Appending it
    // again produced 费用计量 (dsh-cost-meter)（cost-meter）.
    const aliases = [technical, item.moduleName, item.shortName, localizeText(item.title)]
      .filter((alias) => typeof alias === 'string' && alias)
      .map((alias) => alias.toLowerCase());
    const lowerZh = zh.toLowerCase();
    if (aliases.some((alias) => lowerZh.includes(alias))) return zh;
    return zh + '（' + technical + '）';
  };

  const pluginDetails = (item) => {
    const compat = compatInfo(null, item);
    const compatDetail = compatDetailNode(compat);
    const rows = [
      [t('panelPkgFull'), (item && item.moduleName) || '—'],
      [t('panelEntryId'), copyIdNode(item && item.entryId)],
      [t('panelVersion'), (item && item.version) || '—'],
      [t('panelOrigin'), panelOrigin(item)],
      [t('panelSource'), (item && (shortSource(item.source) || item.bundle)) || '—'],
      [t('scopeTitle'), scopeDetail(item)],
      [t('scopePresets'), presetsDetail(item)],
      [t('panelLoadState'), panelPhaseNode(item)],
      [t('panelReadOnly'), panelReadOnlyText(item)],
      [t('panelRemovable'), removableDetail(item)],
      [t('compatRange'), compat.range || '—'],
      [t('compatibility'), compatDetail],
    ];
    return React.createElement(
      'div',
      { className: 'ss-detail' },
      React.createElement(
        'div',
        { className: 'ss-detailgrid' },
        rows.map(([key, value]) =>
          React.createElement(
            'div',
            { key, className: 'ss-detailrow' },
            React.createElement('span', { className: 'ss-detailkey' }, key),
            React.createElement(
              'span',
              {
                className:
                  typeof value === 'string' || typeof value === 'number' ? 'ss-detailval' : 'ss-detailval ss-detailvalnode',
              },
              typeof value === 'string' || typeof value === 'number' ? String(value) : value,
            ),
          ),
        ),
      ),
      React.createElement('div', { className: 'ss-detaildivider' }),
      descriptionNode(item, item && (item.key || item.moduleName)),
    );
  };

  const pluginTag = (item) => {
    if (!item) return { key: 'tagBuiltin', tone: 'off', title: t('builtinTagHint') };
    if (item.fiberPhase === 'failed') return { key: 'tagFailed', tone: 'failed', title: t('tagFailedHint') };
    if (item.enabled !== true) return { key: 'tagDisabled', tone: 'disabled', title: t('tagDisabledHint') };
    if (item.fiberPhase === 'active') return { key: 'tagEnabled', tone: 'on' };
    return { key: 'tagLoading', tone: 'loading', title: t('tagLoadingHint') };
  };

  const isSelfEntry = (item) => Boolean(
    item
    && typeof item.entryId === 'string'
    && (item.entryId.indexOf('dsh-keeper') !== -1 || item.entryId.indexOf(LEGACY_BUNDLE) !== -1),
  );

  const canTogglePlugin = (item) => Boolean(item && item.entryId && !item.readOnlyReason && !isSelfEntry(item));

  const canUninstallPlugin = (item) => Boolean(
    item && item.bundle && item.removable === true && !isSelfEntry(item) && !SELF_BUNDLES.has(item.bundle),
  );

  const uninstallReason = (item) => {
    if (!item) return t('uninstallLockedBuiltin');
    if (isSelfEntry(item) || SELF_BUNDLES.has(item.bundle)) return t('uninstallLockedSelf');
    if (!item.bundle) return t('uninstallLockedNoBundle');
    return t('uninstallLockedManaged');
  };

  /** 详情里的「是否可卸载」与列表行的「卸载/不可卸载」使用同一个判断，避免两处不一致。 */
  const removableDetail = (item) => {
    if (canUninstallPlugin(item)) return t('panelYes');
    const short = !item
      ? t('uninstallLockedBuiltinShort')
      : isSelfEntry(item) || SELF_BUNDLES.has(item.bundle)
        ? t('uninstallLockedSelfShort')
        : !item.bundle
          ? t('uninstallLockedNoBundleShort')
          : t('uninstallLockedManagedShort');
    return React.createElement('span', { key: 'removable', title: uninstallReason(item) }, `${t('panelNo')}（${short}）`);
  };

  const togglePluginEnabled = (item) => {
    if (!canTogglePlugin(item)) return;
    const nextEnabled = item.enabled !== true;
    void runNote(async () => {
      if (item.disabledByProfile === true) {
        await bridge.api('enablePluginOverride', { patchId: item.patchId || item.entryId });
        return t('actionRestart');
      }
      const result = await bridge.api('setPluginEnabled', { entryId: item.entryId, enabled: nextEnabled });
      if (result && result.application === 'restart-required') return t('actionRestart');
      return nextEnabled ? t('tagEnabled') : t('tagDisabled');
    });
  };

  const askUninstallPlugin = (item) => {
    if (!canUninstallPlugin(item)) return;
    const displayName = (item && (item.bundle || item.moduleName)) || '';
    setConfirm({
      title: t('uninstallConfirmTitle'),
      icon: PackageMinusIcon,
      body: t('uninstallConfirmBody').replace('{name}', displayName),
      confirmLabel: t('uninstallConfirmAction'),
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runNote(async () => {
          const result = await bridge.api('uninstallPlugin', { bundle: item.bundle, confirm: true });
          if (result && result.application === 'restart-required') return t('actionRestart');
          return t('uninstalledMsg').replace('{name}', displayName);
        });
      },
    });
  };

  const managementControls = (item, panelId) => {
    const scope = scopeTag(item);
    const nodes = [
      React.createElement('span', { key: 'scope', className: `ss-tag ${scope.tone}`, title: scope.title }, t(scope.key)),
    ];
    const compat = compatInfo(panelId, item);
    nodes.push(
      React.createElement('span', { key: 'compat', className: `ss-tag ${compat.tone}`, title: compat.reason }, compat.text),
    );
    if (item && isSessionOnly(item)) {
      nodes.push(
        React.createElement(
          'span',
          { key: 'preset', className: 'ss-tag off', title: t('scopePresetManagedHint') },
          t('scopePresetManaged'),
        ),
      );
      return nodes;
    }
    // 没有 inventory 行的宿主内置面板：来源已在名称下方显示「内置」，
    // 右侧不再重复状态标签，只保留作用域、兼容性与不可卸载。
    if (item) {
      const tag = pluginTag(item);
      nodes.push(React.createElement('span', { key: 'tag', className: `ss-tag ${tag.tone}`, title: tag.title }, t(tag.key)));
    }
    if (item) {
      const toggleable = canTogglePlugin(item);
      const uninstallable = canUninstallPlugin(item);
      if (!uninstallable) {
        nodes.push(React.createElement('span', { key: 'uninstall', className: 'ss-tag off', title: uninstallReason(item) }, t('cannotUninstall')));
      }
      nodes.push(
        React.createElement('span', { key: 'divider', className: 'ss-rowdivider', 'aria-hidden': 'true' }),
      );
      nodes.push(
        React.createElement(
          'button',
          {
            key: 'toggle',
            type: 'button',
            className: 'ss-btn tiny',
            disabled: busy || !toggleable,
            title: isSelfEntry(item) ? t('selfPlugin') : item.readOnlyReason ? t('readonlyPlugin') : undefined,
            onClick: () => togglePluginEnabled(item),
          },
          React.createElement(item.enabled === true ? BanIcon : CheckCircleIcon, {
            size: 14,
            className: 'ss-btnicon ' + (item.enabled === true ? 'ss-icon-muted' : 'ss-icon-success'),
          }),
          item.enabled === true ? t('disablePlugin') : t('enablePlugin'),
        ),
      );
      if (uninstallable) {
        nodes.push(
          React.createElement(
            'button',
            { key: 'uninstall', type: 'button', className: 'ss-btn tiny danger', disabled: busy, onClick: () => askUninstallPlugin(item) },
            React.createElement(TrashIcon, { size: 14, className: 'ss-btnicon' }),
            t('uninstallPlugin'),
          ),
        );
      }
    } else {
      nodes.push(React.createElement('span', { key: 'uninstall', className: 'ss-tag off', title: uninstallReason(item) }, t('cannotUninstall')));
    }
    return nodes;
  };

  const renderPanelsTab = () => {
    const hiddenIds = hidden;
    const needle = panelQuery.trim().toLowerCase();
    const filtering = Boolean(needle) || scopeFilter !== 'all' || statusFilter !== 'all' || originFilter !== 'all' || updatesOnly;
    // 默认收起；搜索/筛选时临时展开，方便直接看到命中的条目。
    const othersExpanded = othersOpen || filtering;
    const updateMatches = (item) => {
      if (!updatesOnly) return true;
      if (!item) return false;
      const rows = (pluginUpdates && pluginUpdates.items) || [];
      return rows.some(
        (row) =>
          row &&
          row.updateAvailable &&
          ((row.entryId && row.entryId === item.entryId) || (row.moduleName && row.moduleName === item.moduleName)),
      );
    };
    const searchText = (...values) =>
      values
        .filter((value) => typeof value === 'string' && value)
        .join(' ')
        .toLowerCase();
    const panelMatches = (panel) => {
      if (!needle) return true;
      const item = findInventory(panel);
      return (
        searchText(
          panel.id,
          panel.registrant,
          panel.label,
          item && item.moduleName,
          item && item.entryId,
          item && item.bundle,
          item && item.key,
          item && item.version,
          item && item.shortName,
          item && localizeText(item.titleZh),
          item && localizeText(item.title),
          item && localizeText(item.description),
          item && item.title,
          item && item.description,
        ).indexOf(needle) !== -1
      );
    };
    const pluginMatches = (item) => {
      if (!needle) return true;
      return (
        searchText(
          item.moduleName,
          item.entryId,
          item.bundle,
          item.key,
          item.version,
          item.shortName,
          localizeText(item.titleZh),
          localizeText(item.title),
          localizeText(item.description),
          item.title,
          item.description,
        ).indexOf(needle) !== -1
      );
    };
    const visiblePanels = panels.filter((panel) => {
      const item = findInventory(panel);
      return panelMatches(panel) && scopeMatches(item) && statusMatches(item) && originMatches(item) && updateMatches(item);
    });
    const matchedPluginKeys = new Set();
    const registerKey = (value) => {
      const key = normalizeName(value);
      if (key) matchedPluginKeys.add(key);
    };
    const panelMemory = panelMemoryRef.current;
    const livePanelKeys = new Set();
    const itemIdentities = (item) => {
      if (!item) return [];
      const values = [item.entryId, item.key, item.moduleName].map((value) => normalizeName(value));
      return values.filter((value, index) => value && values.indexOf(value) === index);
    };
    for (const panel of panels) {
      const item = findInventory(panel);
      if (!item) continue;
      const memory = {
        panelId: panel.id,
        label: panel.label || panel.id,
        component: panel.component,
      };
      for (const identity of itemIdentities(item)) {
        livePanelKeys.add(identity);
        panelMemory.set(identity, memory);
      }
      registerKey(item.key);
      registerKey(item.moduleName);
      registerKey(item.entryId);
    }
    if (bridge && typeof bridge.rememberPanels === 'function') {
      const plain = {};
      panelMemory.forEach((value, key) => {
        if (!value) return;
        plain[key] = { panelId: value.panelId, label: value.label };
      });
      const serialized = JSON.stringify(plain);
      if (serialized !== panelMemoryJsonRef.current) {
        panelMemoryJsonRef.current = serialized;
        bridge.rememberPanels(plain);
      }
    }
    const orphanPanels = [];
    const seenOrphans = new Set();
    for (const item of inventoryItems) {
      if (item.enabled !== false) continue;
      const identities = itemIdentities(item);
      if (identities.length === 0) continue;
      if (identities.some((identity) => livePanelKeys.has(identity) || seenOrphans.has(identity))) continue;
      const memory = identities.map((identity) => panelMemory.get(identity)).find(Boolean);
      if (!memory) continue;
      if (!pluginMatches(item) || !scopeMatches(item) || !statusMatches(item) || !originMatches(item)) continue;
      if (!updateMatches(item)) continue;
      for (const identity of identities) seenOrphans.add(identity);
      orphanPanels.push({ item, memory });
      registerKey(item.key);
      registerKey(item.moduleName);
      registerKey(item.entryId);
    }
    const seenOtherKeys = new Set();
    const otherPlugins = inventoryItems.filter((item) => {
      if (
        matchedPluginKeys.has(normalizeName(item.key)) ||
        matchedPluginKeys.has(normalizeName(item.moduleName)) ||
        matchedPluginKeys.has(normalizeName(item.entryId))
      ) {
        return false;
      }
      if (!Boolean(normalizeName(item.moduleName || item.entryId)) || !pluginMatches(item)) return false;
      if (!scopeMatches(item)) return false;
      if (!statusMatches(item)) return false;
      if (!originMatches(item)) return false;
      if (!updateMatches(item)) return false;
      const identity = normalizeName(item.entryId || item.key || item.moduleName);
      if (!identity || seenOtherKeys.has(identity)) return false;
      seenOtherKeys.add(identity);
      return true;
    });
    const pendingUpdates = ((pluginUpdates && pluginUpdates.items) || []).filter(
      (row) => row && row.updateAvailable,
    );
    const pendingUpdateRows = pendingUpdates.map((row) => {
      const item =
        inventoryItems.find((entry) => entry.entryId === row.entryId) ||
        inventoryItems.find((entry) => entry.moduleName === row.moduleName);
      return {
        key: row.entryId || row.moduleName,
        name: item ? pluginDisplayName(item) : row.moduleName || '—',
        current: row.current,
        latest: row.latest,
      };
    });
    const noMatches =
      filtering && visiblePanels.length === 0 && otherPlugins.length === 0 && orphanPanels.length === 0;
    const inventoryBroken = inventory && inventory.supported === false;
    const duplicates = new Map();
    for (const panel of panels) {
      const label = panel.label || panel.id;
      duplicates.set(label, (duplicates.get(label) ?? 0) + 1);
    }
    const conflicts = [...duplicates.entries()].filter(([, count]) => count > 1).map(([label]) => label);
    const togglePanel = (id) => {
      const next = new Set(hiddenIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveHidden(next);
    };
    const presetLean = () => {
      const next = new Set([MORE_PANEL_ID, MORE_ROW_BROWSE, MORE_ROW_CREATE]);
      for (const panel of panels) {
        if (panel.id !== PANEL_ID) next.add(panel.id);
      }
      saveHidden(next);
    };
    const presetAll = () => saveHidden(new Set());
    // Fixed sidebar items the host renders outside the panellist: the pinned
    // [plugins] entry and the More menu with its two shortcut rows. They are
    // hidden with injected CSS (the host exposes no visibility switch).
    const fixedRow = (id, label, meta, glyph, sub, tags, options) => {
      const override = options && typeof options === 'object' ? options : {};
      const tagNodes = (Array.isArray(tags) ? tags : []).map((tag, index) =>
        React.createElement(
          'span',
          {
            key: 'tag' + index,
            className: 'ss-tag scope-global',
            title: tag && tag.title ? tag.title : undefined,
          },
          tag && tag.text ? tag.text : '',
        ),
      );
      return React.createElement(
        'div',
        { key: id, className: 'ss-panelitem' },
        React.createElement(
          'div',
          { className: sub ? 'ss-panelrow ss-subrow' : 'ss-panelrow' },
          React.createElement('span', { className: 'ss-panelglyph' }, glyph),
          React.createElement(
            'div',
            { className: 'ss-panelmain', style: { cursor: 'default' } },
            React.createElement('span', { className: 'ss-panellabel' }, label),
            React.createElement('span', { className: 'ss-meta' }, meta),
          ),
          ...tagNodes,
          React.createElement(Switch, {
            checked:
              typeof override.checked === 'boolean' ? override.checked : !hiddenIds.has(id),
            label: t('panelEntryToggle').replace('{name}', label),
            title: override.title || t('panelEntryHint'),
            disabled: busy || override.disabled === true,
            onChange: () => togglePanel(id),
          }),
          React.createElement('span', { className: 'ss-expand-spacer', 'aria-hidden': 'true' }),
        ),
      );
    };
    const builtinTag = () => ({ text: t('tagBuiltin'), title: t('builtinTagHint') });
    // Option A: when every More shortcut is hidden and no other plugin
    // contributes rows to that menu, the launcher has nothing to show and is
    // hidden automatically. Turning any shortcut back on brings it back.
    const moreChildrenVisible =
      !hiddenIds.has(MORE_ROW_BROWSE) || !hiddenIds.has(MORE_ROW_CREATE);
    const foreignMoreRows =
      bridge && typeof bridge.hasForeignMoreRows === 'function'
        ? bridge.hasForeignMoreRows()
        : false;
    const moreAutoHidden =
      !hiddenIds.has(MORE_PANEL_ID) && !moreChildrenVisible && !foreignMoreRows;
    const fixedEntryRows = () => {
      const rows = [
        fixedRow(
          MORE_PANEL_ID,
          t('moreMenu'),
          t('moreMenuMeta'),
          React.createElement(MoreAppsIcon, { size: 15 }),
          false,
          [
            builtinTag(),
            moreAutoHidden
              ? { text: t('autoHiddenTag'), title: t('autoHiddenHint') }
              : { text: t('menuTag'), title: t('menuTagHint') },
          ],
          {
            checked: !hiddenIds.has(MORE_PANEL_ID) && !moreAutoHidden,
            disabled: moreAutoHidden,
            title: moreAutoHidden ? t('autoHiddenHint') : undefined,
          },
        ),
      ];
      if (!hiddenIds.has(MORE_PANEL_ID)) {
        // The two shortcut rows are children of the More menu: indent them and
        // connect them to the parent row with a tree guide.
        rows.push(
          React.createElement(
            'div',
            { className: 'ss-subtree', key: 'more-subtree' },
            fixedRow(
              MORE_ROW_BROWSE,
              t('moreBrowse'),
              t('moreRowsHint'),
              React.createElement(PinwheelIcon, { size: 14 }),
              true,
              [
                builtinTag(),
                { text: t('shortcutTag'), title: t('shortcutTagHint') },
              ],
            ),
            fixedRow(
              MORE_ROW_CREATE,
              t('moreCreate'),
              t('moreRowsHint'),
              React.createElement(PlusIcon, { size: 14 }),
              true,
              [
                builtinTag(),
                { text: t('shortcutTag'), title: t('shortcutTagHint') },
              ],
            ),
          ),
        );
      }
      return rows;
    };
    const otherRows = [];
    const usedOtherKeys = new Set();
    for (const item of otherPlugins) {
      const identity = item.entryId || item.key || item.moduleName || '';
      const baseKey = 'other:' + (identity || 'row' + otherRows.length);
      const stateKey = usedOtherKeys.has(baseKey) ? baseKey + '#' + otherRows.length : baseKey;
      usedOtherKeys.add(stateKey);
      otherRows.push({ item, stateKey });
    }
    // "Other installed plugins" intentionally share the official Plugins panel
    // icon from the sidebar (user decision): every default row glyph is the
    // shipped "插件" entry icon rather than our own fallback drawing.
    const officialPluginsGlyph = (() => {
      const entry = panels.find((panel) => panel.id === 'plugins');
      return entry && entry.component ? entry.component : null;
    })();
    // One switch for every detail block this page can render: sidebar panel
    // rows, remembered/disabled rows and the "other loaded plugins" rows.
    const detailKeys = [
      ...visiblePanels.map((panel) => panel.id),
      ...orphanPanels.map((item) => 'orphan:' + normalizeName(item.entryId || item.key || item.moduleName)),
      ...otherRows.map(({ stateKey }) => stateKey),
    ];
    // The control collapses first whenever anything is open, so a single
    // manually-closed row never flips the label back to "expand all". The
    // "other loaded plugins" section counts as open too, because its chevron
    // reveals rows that the same control governs.
    const otherSectionOpen = othersOpen && otherRows.length > 0;
    const anyDetailsExpanded = otherSectionOpen || detailKeys.some((key) => expandedPanels.has(key));
    const toggleAllDetails = () => {
      const opening = !anyDetailsExpanded;
      // The "other loaded plugins" section is collapsed by default; the
      // expand-all control drives that section's own state too so every
      // expandable row on the page follows the same command.
      if (opening) {
        detailTimersRef.current.forEach((timer) => clearTimeout(timer));
        detailTimersRef.current.clear();
        detailNodeRefs.current.forEach((node) => {
          if (node && node.style) node.style.height = '';
        });
        setClosingDetails(new Set());
        setOthersOpen(true);
        setExpandedPanels(new Set(detailKeys));
        return;
      }
      const openKeys = detailKeys.filter((key) => expandedPanels.has(key));
      // Only the already-open "other loaded plugins" section needs to stay
      // mounted while its rows animate shut. If it was collapsed, leaving it
      // collapsed avoids the visible open-then-close flicker on that chevron.
      const keepOthersOpen = othersExpanded;
      if (keepOthersOpen) setOthersOpen(true);
      openKeys.forEach((key) => collapseDetail(key));
      clearDetailTimer('__all__');
      if (!keepOthersOpen) return;
      const timer = setTimeout(() => {
        detailTimersRef.current.delete('__all__');
        setOthersOpen(false);
      }, DETAIL_ANIM_MS + 20);
      detailTimersRef.current.set('__all__', timer);
    };
    return React.createElement(
      'div',
      { className: 'ss-panels' },
      React.createElement(
        'div',
        { className: 'ss-panelshead' },
        React.createElement('div', { className: 'ss-hint', style: { marginBottom: 12 } }, t('panelsHint')),
      conflicts.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-banner' },
            React.createElement('span', null, `${t('conflictTitle')}：${t('conflictBody').replace('{names}', conflicts.join('、'))}`),
          )
        : null,
      inventoryBroken
        ? React.createElement(
            'div',
            { className: 'ss-banner' },
            React.createElement('span', null, t('panelInventoryRestart')),
          )
        : inventory && inventory.warning
          ? React.createElement(
              'div',
              { className: 'ss-banner' },
              React.createElement('span', null, `${t('panelInventoryUnavailable')} ${String(inventory.warning)}`),
            )
          : null,
      React.createElement(
        'div',
        { className: 'ss-toolbar' },
        React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: presetLean }, t('presetLean')),
        React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: presetAll }, t('presetAll')),
        hiddenIds.has(PLUGINS_PANEL_ID)
          ? React.createElement(
              'button',
              { type: 'button', className: 'ss-chip', onClick: () => bridge.openPanel(PLUGINS_PANEL_ID) },
              t('openPluginsPanel'),
            )
          : null,
      ),
      ),
      React.createElement(
        'div',
        { className: 'ss-panelslist', ref: panelsListRef, onScroll: handleRootScroll },
        React.createElement(
          'div',
          { className: 'ss-plugintoolbar' },
          React.createElement(
            'div',
            { className: 'ss-plugintoolbarcard' },
          React.createElement(
            'div',
            { className: 'ss-searchrow' },
            React.createElement('input', {
              className: 'ss-input',
              type: 'search',
              value: panelQuery,
              placeholder: t('panelsSearchPlaceholder'),
              'aria-label': t('panelsSearchPlaceholder'),
              onChange: (event) => {
                if (updatesOnly) exitUpdatesOnly(false);
                setPanelQuery(event.target.value);
              },
            }),
          ),
          React.createElement(
            'div',
            { className: 'ss-filterbar' },
            React.createElement(
              'div',
              { className: 'ss-scopefilter', role: 'group', 'aria-label': t('scopeFilterLabel') },
              [
                ['all', 'scopeAll'],
                ['global', 'scopeGlobal'],
                ['session', 'scopeSession'],
              ].map(([id, key]) =>
                React.createElement(
                  'button',
                  {
                    key: id,
                    type: 'button',
                    className: scopeFilter === id ? 'ss-chip active' : 'ss-chip',
                    'aria-pressed': scopeFilter === id ? 'true' : 'false',
                    onClick: () => {
                      if (updatesOnly) exitUpdatesOnly(false);
                      setScopeFilter(id);
                    },
                  },
                  t(key),
                ),
              ),
              React.createElement('span', { className: 'ss-filterdivider', 'aria-hidden': 'true' }),
              [
                ['enabled', 'statusEnabled'],
                ['disabled', 'statusDisabled'],
              ].map(([id, key]) =>
                React.createElement(
                  'button',
                  {
                    key: id,
                    type: 'button',
                    className: statusFilter === id ? 'ss-chip active' : 'ss-chip',
                    'aria-pressed': statusFilter === id ? 'true' : 'false',
                    onClick: () => {
                      if (updatesOnly) exitUpdatesOnly(false);
                      setStatusFilter((current) => (current === id ? 'all' : id));
                    },
                  },
                  t(key),
                ),
              ),
              React.createElement('span', { className: 'ss-filterdivider', 'aria-hidden': 'true' }),
              [
                ['all', 'originAll'],
                ['builtin', 'panelBuiltin'],
                ['official', 'panelOfficial'],
                ['thirdparty', 'panelThirdParty'],
                ['local', 'panelLocal'],
                ['preset', 'panelPreset'],
              ].map(([id, key]) =>
                React.createElement(
                  'button',
                  {
                    key: 'origin-' + id,
                    type: 'button',
                    className: originFilter === id ? 'ss-chip active' : 'ss-chip',
                    'aria-pressed': originFilter === id ? 'true' : 'false',
                    onClick: () => {
                      if (updatesOnly) exitUpdatesOnly(false);
                      setOriginFilter(id);
                    },
                  },
                  t(key),
                ),
              ),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-chip ss-checkupdates' + (updatesBusy ? ' busy' : ''),
                disabled: updatesBusy || inventoryBroken,
                title: updatesError || t('panelUpdateCheckHint'),
                onClick: runUpdateCheck,
              },
              React.createElement(RefreshIcon, { size: 14, className: 'ss-checkupdates-icon' }),
              t(updatesBusy ? 'panelUpdatesChecking' : 'panelCheckUpdates'),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-chip ss-expandall',
                disabled: detailKeys.length === 0,
                'aria-pressed': anyDetailsExpanded ? 'true' : 'false',
                onClick: toggleAllDetails,
              },
              t(anyDetailsExpanded ? 'collapseAllDetails' : 'expandAllDetails'),
            ),
          ),
        ),
        ),
        pendingUpdates.length > 0 && !updatesBannerClosed
          ? React.createElement(UpdateBanner, {
              t,
              rows: pendingUpdateRows,
              filtered: updatesOnly,
              onShowAll: () => exitUpdatesOnly(true),
              onClose: () => {
                setUpdatesBannerClosed(true);
                if (updatesOnly) exitUpdatesOnly(true);
              },
            })
          : null,
        React.createElement(
        'div',
        { className: cx('ss-card ss-plugincard', !othersExpanded && otherPlugins.length > 0 && 'ss-plugincard-collapsed') },
        pendingUpdates.length === 0 && (!filtering || visiblePanels.length + orphanPanels.length > 0)
          ? React.createElement('div', { className: 'ss-band' })
          : null,
        !filtering || visiblePanels.length + orphanPanels.length > 0
          ? React.createElement(
              'div',
              { className: 'ss-sectiontitle' },
              t('enabledPanelsTitle') + '（' + (visiblePanels.length + orphanPanels.length) + '）',
            )
          : null,
        panels.length === 0 && orphanPanels.length === 0
          ? React.createElement('div', { className: 'ss-empty' }, t('loading'))
          : visiblePanels.length === 0 && orphanPanels.length === 0
            ? noMatches
              ? React.createElement('div', { className: 'ss-empty' }, t('panelsSearchEmpty'))
              : filtering
                ? null
                : React.createElement('div', { className: 'ss-empty' }, t('loading'))
            : visiblePanels.map((panel) => {
              const item = findInventory(panel);
              const expanded = expandedPanels.has(panel.id);
              const tagHovered = Boolean(updateTagKeyOf(panel.id, item)) && updateTagHoverKey === updateTagKeyOf(panel.id, item);
              const row = React.createElement(
                'div',
                { className: 'ss-panelrow' },
                React.createElement('span', { className: 'ss-panelglyph' }, React.createElement(PanelGlyph, { component: panel.component, size: 15 })),
                React.createElement(
                  Tip,
                  { text: expanded ? t('panelCollapse') : t('panelExpand'), followPointer: true, muted: tagHovered },
                  React.createElement(
                    'div',
                    {
                      className: 'ss-panelmain',
                      role: 'button',
                      tabIndex: 0,
                      onClick: () => togglePanelDetails(panel.id),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          togglePanelDetails(panel.id);
                        }
                      },
                    },
                    React.createElement('span', { className: 'ss-panellabel' }, panel.label || panel.id),
                    renderPanelInlineMeta(panel.id, item),
                    effectTagOf(item),
                  ),
                ),
                ...managementControls(item, panel.id),
                React.createElement(Switch, {
                  checked: !hiddenIds.has(panel.id),
                  label: t('panelEntryToggle').replace('{name}', panel.label || panel.id),
                  title: t('panelEntryHint'),
                  disabled: busy,
                  onChange: () => togglePanel(panel.id),
                }),
                React.createElement(
                  Tip,
                  { text: expanded ? t('panelCollapse') : t('panelExpand') },
                  React.createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'ss-expand',
                      'aria-expanded': expanded ? 'true' : 'false',
                      onClick: (event) => {
                        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                        togglePanelDetails(panel.id);
                      },
                    },
                    React.createElement(ChevronDownIcon, { className: expanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
                  ),
                ),
              );
              return React.createElement(
                'div',
                { key: panel.id, className: 'ss-panelitem' },
                row,
                renderDetailBlock(panel.id, () => panelDetails(panel, item)),
              );
            }),
        orphanPanels.map(({ item, memory }) => {
          const rowKey = 'orphan:' + normalizeName(item.entryId || item.key || item.moduleName);
          const expanded = expandedPanels.has(rowKey);
          const tagHovered = Boolean(updateTagKeyOf(null, item)) && updateTagHoverKey === updateTagKeyOf(null, item);
          const row = React.createElement(
            'div',
            { className: 'ss-panelrow' },
            React.createElement(
              'span',
              { className: 'ss-panelglyph' },
              React.createElement(PanelGlyph, { component: memory.component, size: 15 }),
            ),
            React.createElement(
              Tip,
              { text: expanded ? t('panelCollapse') : t('panelExpand'), followPointer: true, muted: tagHovered },
              React.createElement(
                'div',
                {
                  className: 'ss-panelmain',
                  role: 'button',
                  tabIndex: 0,
                  onClick: () => togglePanelDetails(rowKey),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      togglePanelDetails(rowKey);
                    }
                  },
                },
                React.createElement('span', { className: 'ss-panellabel' }, memory.label || pluginDisplayName(item)),
                renderPanelInlineMeta(null, item),
                effectTagOf(item),
              ),
            ),
            ...managementControls(item, null),
            React.createElement(
              Tip,
              { text: expanded ? t('panelCollapse') : t('panelExpand') },
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-expand',
                  'aria-expanded': expanded ? 'true' : 'false',
                  onClick: (event) => {
                    if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                    togglePanelDetails(rowKey);
                  },
                },
                React.createElement(ChevronDownIcon, { className: expanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
              ),
            ),
          );
          return React.createElement(
            'div',
            { key: rowKey, className: 'ss-panelitem' },
            row,
            renderDetailBlock(rowKey, () => pluginDetails(item)),
          );
        }),
        !filtering ? fixedEntryRows() : null,
        otherPlugins.length > 0
          ? React.createElement(
              React.Fragment,
              { key: 'others' },
              !filtering || visiblePanels.length + orphanPanels.length > 0
                ? React.createElement('div', { className: 'ss-band' })
                : null,
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-sectiontitle ss-sectiontoggle',
                  'aria-expanded': othersExpanded ? 'true' : 'false',
                  onClick: () => setOthersOpen((open) => !open),
                },
                React.createElement('span', null, t('othersTitle') + '（' + otherPlugins.length + '）'),
                React.createElement(ChevronDownIcon, { className: othersExpanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
              ),
              othersExpanded ? otherRows.map(({ item, stateKey }, index) => {
                const rowKey = stateKey;
                const expanded = expandedPanels.has(rowKey);
                const tagHovered = Boolean(updateTagKeyOf(null, item)) && updateTagHoverKey === updateTagKeyOf(null, item);
                const row = React.createElement(
                  'div',
                  { className: 'ss-panelrow' },
                  React.createElement('span', { className: 'ss-panelglyph' }, React.createElement(PanelGlyph, { component: officialPluginsGlyph, size: 15 })),
                  React.createElement(
                    Tip,
                    { text: expanded ? t('panelCollapse') : t('panelExpand'), followPointer: true, muted: tagHovered },
                    React.createElement(
                      'div',
                      {
                        className: 'ss-panelmain',
                        role: 'button',
                        tabIndex: 0,
                        onClick: () => togglePanelDetails(rowKey),
                        onKeyDown: (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            togglePanelDetails(rowKey);
                          }
                        },
                      },
                      React.createElement('span', { className: 'ss-panellabel' }, pluginDisplayName(item)),
                      renderPanelInlineMeta(null, item),
                      effectTagOf(item),
                    ),
                  ),
                  ...managementControls(item, null),
                  React.createElement(
                    Tip,
                    { text: expanded ? t('panelCollapse') : t('panelExpand') },
                    React.createElement(
                      'button',
                      {
                        type: 'button',
                        className: 'ss-expand',
                        'aria-expanded': expanded ? 'true' : 'false',
                        onClick: (event) => {
                          if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                          togglePanelDetails(rowKey);
                        },
                      },
                      React.createElement(ChevronDownIcon, { className: expanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
                    ),
                  ),
                );
                return React.createElement(
                  'div',
                  { key: rowKey, className: 'ss-panelitem' },
                  row,
                  renderDetailBlock(rowKey, () => pluginDetails(item)),
                );
              }) : null,
            )
          : null,
        ),
      ),
    );
  };

  const updateNotify = (patch) => {
    const current = normalizeNotifySettings(
      boot && boot.state && boot.state.settings ? boot.state.settings.notifications : null,
    );
    const next = normalizeNotifySettings({ ...current, ...patch });
    setBoot((previous) =>
      previous
        ? {
            ...previous,
            state: {
              ...previous.state,
              settings: { ...((previous.state && previous.state.settings) || {}), notifications: next },
            },
          }
        : previous,
    );
    if (notifySaveTimerRef.current) clearTimeout(notifySaveTimerRef.current);
    notifySaveTimerRef.current = setTimeout(() => {
      notifySaveTimerRef.current = null;
      bridge.api('saveSettings', { settings: { notifications: next } }).catch((error) => {
        setToast({ text: (t('notifySaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)) });
      });
    }, 220);
  };

  const resetNotify = async () => {
    const previous = normalizeNotifySettings(notifySettings);
    if (notifySaveTimerRef.current) {
      clearTimeout(notifySaveTimerRef.current);
      notifySaveTimerRef.current = null;
    }
    const defaults = normalizeNotifySettings(null);
    setBoot((previousBoot) =>
      previousBoot
        ? {
            ...previousBoot,
            state: {
              ...previousBoot.state,
              settings: { ...((previousBoot.state && previousBoot.state.settings) || {}), notifications: defaults },
            },
          }
        : previousBoot,
    );
    try {
      await bridge.api('saveSettings', { settings: { notifications: defaults } });
      setToast({ text: t('notifyResetDone'), undoValue: { kind: 'notify', settings: previous } });
    } catch (error) {
      setToast({ text: (t('notifySaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)) });
    }
  };

  // Status feedback on the notification page uses the shared top-center note
  // (same as the plugin page's 全部显示 / save actions), not the bottom toast.
  const notifyNote = (target, text, tone) => {
    if (typeof showActionNote === 'function') showActionNote(target || null, text, tone);
    else setToast({ text });
  };

  const grantNotifications = async (event) => {
    setNotifyBusy(true);
    try {
      const permission = await requestNotificationPermission();
      setNotifyPermission(permission);
      if (permission === 'granted') notifyNote(event && event.currentTarget, t('notifyPermissionGrantedToast'), 'success');
      else if (permission === 'denied') notifyNote(event && event.currentTarget, t('notifyPermissionDeniedToast'), 'warning');
    } finally {
      setNotifyBusy(false);
    }
  };

  const recheckNotifications = (event) => {
    const next = notificationPermission();
    setNotifyPermission(next);
    const text = next === 'granted'
      ? t('notifyPermissionGrantedToast')
      : next === 'denied' ? t('notifyRecheckDenied') : t('notifyRecheckDefault');
    notifyNote(event && event.currentTarget, text, next === 'granted' ? 'success' : 'warning');
    return next;
  };

  const sendTestNotification = (event) => {
    const title = t('notifyTestTitle');
    const body = t('notifyTestBody');
    const delivered = showDesktopNotification(title, body, 'dsh-keeper-test', () => notifyOpenSession(''));
    notifyNote(
      event && event.currentTarget,
      delivered ? t('notifyTestSent') : t('notifyTestFailed'),
      delivered ? 'warning' : 'error',
    );
    // The test button is a preview: it always pops the notification and plays the
    // tone, even while every reminder channel is switched off.
    void playNotificationSound(bridge, 'done', { ...notifySettings, enabled: true, system: true, sound: 'system' });
  };

  const previewNotifySound = (kind) => {
    void playNotificationSound(bridge, kind === 'error' || kind === 'stopped' ? 'error' : 'done', notifySettings);
  };

  const pickNotifySound = (group) => {
    pendingSoundGroupRef.current = group;
    const input = notifyFileRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const uploadNotifySound = async (group, file) => {
    if (!file) return;
    if (typeof file.size === 'number' && file.size > 2 * 1024 * 1024) {
      notifyNote(null, t('notifySoundTooLarge'), true);
      return;
    }
    setNotifyBusy(true);
    try {
      const data = await readFileAsBase64(file);
      const result = await bridge.api('saveNotificationSound', { kind: group, name: file.name, data });
      const nextSounds = {
        ...notifySettings.sounds,
        [group]: { name: result && result.name ? result.name : file.name },
      };
      await updateNotify({ sounds: nextSounds });
      notifyNote(null, t('notifySoundSaved'));
      void playNotificationSound(bridge, group === 'interrupt' ? 'error' : 'done', {
        ...notifySettings,
        sounds: nextSounds,
      });
    } catch (error) {
      setToast({
        text: (t('notifySoundSaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)),
      });
    } finally {
      setNotifyBusy(false);
    }
  };

  const clearNotifySound = async (group) => {
    setNotifyBusy(true);
    try {
      await bridge.api('clearNotificationSound', { kind: group });
      const nextSounds = { ...notifySettings.sounds, [group]: { name: '' } };
      await updateNotify({ sounds: nextSounds });
      notifyNote(null, t('notifySoundResetDone'));
    } catch (error) {
      setToast({
        text: (t('notifySoundSaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)),
      });
    } finally {
      setNotifyBusy(false);
    }
  };

  const renderNotifyTab = () => {
    const permission = notifyPermission;
    const permissionLabel =
      permission === 'granted'
        ? t('notifyStatusGranted')
        : permission === 'denied'
          ? t('notifyStatusDenied')
          : permission === 'unsupported'
            ? t('notifyStatusUnsupported')
            : t('notifyStatusDefault');
    const permissionText =
      permission === 'granted'
        ? t('notifyStatusGrantedText')
        : permission === 'denied'
          ? t('notifyStatusDeniedText')
          : permission === 'unsupported'
            ? t('notifyStatusUnsupportedText')
            : t('notifyStatusDefaultText');
    const soundOn = notifySettings.sound !== 'none';
    // The 提醒事件 card is gone: task-state events are always reminded, so the
    // only remaining state is whether any channel (banner / sound) is on.
    // The footer reset applies to the whole page, so it is only actionable once
    // at least one option differs from the defaults.
    const notifyDefaults = notifySettingsAreDefault(notifySettings);
    const quiet = notifySettings.quiet || { enabled: false, start: '22:00', end: '08:00' };
    const row = (label, hint, control, style) =>
      React.createElement(
        'div',
        { className: 'ss-field', style },
        React.createElement(
          'div',
          { className: 'ss-fieldlabel' },
          label,
          hint ? React.createElement('small', null, hint) : null,
        ),
        control,
      );
    const toggle = (key, label, hint, locked, checkedOverride) =>
      row(
        label,
        hint,
        React.createElement(Switch, {
          checked:
            typeof checkedOverride === 'boolean' ? checkedOverride : notifySettings[key] === true,
          label,
          disabled: notifyBusy || locked === true,
          title: hint,
          onChange: (value) => updateNotify({ [key]: value }),
        }),
      );
    // Like `toggle`, but the hint stays visible text only and the switch gets
    // no tooltip (used by rows whose explanation is already self-explanatory).
    const togglePlain = (key, label, hint, locked, checkedOverride) =>
      row(
        label,
        hint,
        React.createElement(Switch, {
          checked:
            typeof checkedOverride === 'boolean' ? checkedOverride : notifySettings[key] === true,
          label,
          disabled: notifyBusy || locked === true,
          onChange: (value) => updateNotify({ [key]: value }),
        }),
      );
    // Like `toggle`, but keeps the explanation as visible text instead of a
    // tooltip (used when the row already renders its own description). The
    // master switch passes its own onChange because it aggregates both channels.
    const toggleText = (key, label, hint, onChange) =>
      row(
        label,
        hint,
        React.createElement(Switch, {
          checked: notifySettings[key] === true,
          label,
          disabled: notifyBusy,
          onChange: onChange || ((value) => updateNotify({ [key]: value })),
        }),
      );
    // Channel switches sit stacked at the right edge of the "提醒方式" row:
    // label on the left of each switch, both switches right-aligned together.
    const channelSwitch = (checked, label, hint, onChange, icon) =>
      React.createElement(
        'div',
        { className: 'ss-channel' },
        React.createElement('span', { className: 'ss-channellabel' }, icon || null, label),
        React.createElement(Switch, {
          checked,
          label,
          title: hint,
          disabled: notifyBusy,
          onChange,
        }),
      );
    // The master switch is the aggregate of the two channels: turning it off
    // clears both, turning it on restores the last non-empty combination, and
    // the last channel going off flips it off (normalize keeps that invariant).
    const setMaster = (on) => {
      if (!on) {
        updateNotify({ enabled: false, system: false, sound: 'none' });
        return;
      }
      const last = notifySettings.lastChannels;
      updateNotify({ enabled: true, system: last.banner, sound: last.sound ? 'system' : 'none' });
    };
    const setChannel = (field, value) => {
      const banner = field === 'banner' ? value : notifySettings.system;
      const soundOn = field === 'sound' ? value : notifySettings.sound !== 'none';
      const anyOn = banner || soundOn;
      updateNotify({
        system: banner,
        sound: soundOn ? 'system' : 'none',
        enabled: anyOn,
        lastChannels: anyOn ? { banner, sound: soundOn } : notifySettings.lastChannels,
      });
    };
    const bannerChannel = channelSwitch(
      notifySettings.system,
      t('notifyChannelBanner'),
      t('notifySystemHint'),
      (value) => setChannel('banner', value),
      React.createElement(BannerIcon),
    );
    const soundChannel = channelSwitch(
      notifySettings.sound !== 'none',
      t('notifyChannelSound'),
      t('notifySoundHint'),
      (value) => setChannel('sound', value),
      React.createElement(SpeakerIcon),
    );
    const soundRow = (group, label) => {
      const entry = notifySettings.sounds[group] || { name: '' };
      const subtitle = entry.name ? entry.name : t('notifySoundDefault');
      return React.createElement(
        'div',
        { className: 'ss-soundrow', key: `${group}-${label}` },
        React.createElement('span', { className: 'ss-soundicon' }, React.createElement(NoteIcon, { size: 14 })),
        React.createElement(
          'div',
          { className: 'ss-soundmain' },
          React.createElement('div', { className: 'ss-soundlabel' }, label),
          React.createElement('div', { className: 'ss-soundsub' }, subtitle),
        ),
        React.createElement(
          'div',
          { className: 'ss-soundactions' },
          React.createElement(
            Tip,
            { text: t('notifySoundPlay') },
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-iconbtn ss-soundbtn',
                onClick: () => previewNotifySound(group === 'interrupt' ? 'error' : 'done'),
                disabled: notifyBusy,
              },
              React.createElement(PlayIcon, { size: 15 }),
            ),
          ),
          React.createElement(
            Tip,
            { text: t('notifySoundPick') },
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-iconbtn ss-soundbtn',
                onClick: () => pickNotifySound(group),
                disabled: notifyBusy,
              },
              React.createElement(UploadIcon, { size: 15 }),
            ),
          ),
          entry.name
            ? React.createElement(
                Tip,
                { text: t('notifySoundClear') },
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-iconbtn ss-soundbtn',
                    onClick: () => clearNotifySound(group),
                    disabled: notifyBusy,
                  },
                  React.createElement(ResetIcon, { size: 15 }),
                ),
              )
            : null,
        ),
      );
    };
    return React.createElement(
      'div',
      null,
      React.createElement('div', { className: 'ss-hint ss-notifyintro' }, t('notifySubtitle')),
      React.createElement(
        'div',
        { className: 'ss-card ss-notifycard' + (notifyCollapsed ? ' ss-notifycard-collapsed' : '') },
        React.createElement(
          'h4',
          null,
          t('notifyCenter'),
          notifyUnreadCount(notifyLog) > 0
            ? React.createElement(
                'span',
                { className: 'ss-notifycount' },
                ' · ',
                t('notifyUnreadN').split('{n}')[0],
                React.createElement('b', null, String(notifyUnreadCount(notifyLog))),
                t('notifyUnreadN').split('{n}')[1],
              )
            : null,
          notifyCollapsed && notifyLog.length > 0
            ? React.createElement(
                'span',
                { className: 'ss-notifycollapsedcount' },
                t('notifyCollapsedCount').replace('{n}', String(notifyLog.length)),
              )
            : null,
          notifyCollapsed || notifyLog.length > 0
            ? React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-notifytoggle',
                  'aria-expanded': !notifyCollapsed,
                  onClick: () => {
                    const next = !notifyCollapsed;
                    setNotifyCollapsed(next);
                    writeUiPrefs({ notifyCollapsed: next });
                  },
                },
                React.createElement(ChevronDownIcon, {
                  size: 12,
                  className: 'ss-notifychevron' + (notifyCollapsed ? '' : ' open'),
                }),
                React.createElement('span', null, notifyCollapsed ? t('notifyExpand') : t('notifyCollapse')),
              )
            : null,
        ),
        React.createElement(
          'div',
          { className: 'ss-notifybody' },
          React.createElement(
            'div',
            { className: 'ss-notifybodyinner' },
            React.createElement('div', { className: 'ss-hint' }, t('notifyCenterHint')),
        row(
          t('notifyRecordLabel'),
          t('notifyRecordHint'),
          React.createElement(Switch, {
            checked: notifySettings.recordEnabled !== false,
            label: t('notifyRecordLabel'),
            disabled: notifyBusy,
            onChange: (value) => updateNotify({ recordEnabled: value }),
          }),
        ),
        React.createElement(
          'div',
          { className: 'ss-field ss-fieldstack' },
          React.createElement(
            'div',
            { className: 'ss-fieldlabel' },
            t('notifyRetentionLabel'),
            React.createElement('small', null, t('notifyRetentionHint')),
            React.createElement(
              'div',
              {
                className: 'ss-radios ss-radios-inline',
                role: 'radiogroup',
                'aria-label': t('notifyRetentionLabel'),
              },
              [
                { days: 7, label: t('notifyRetention7') },
                { days: 30, label: t('notifyRetention30') },
                { days: 90, label: t('notifyRetention90') },
                { days: 0, label: t('notifyRetentionForever') },
              ].map((option) =>
                React.createElement(
                  'label',
                  { className: 'ss-radio', key: option.days },
                  React.createElement('input', {
                    type: 'radio',
                    name: 'ss-notify-retention',
                    checked: Number(notifySettings.historyDays) === option.days,
                    disabled: notifyBusy,
                    onChange: () => {
                      updateNotify({ historyDays: option.days });
                      sweepNotifyLog(option.days);
                      setNotifyLog(readNotifyLog());
                    },
                  }),
                  option.label,
                ),
              ),
            ),
          ),
        ),
        notifyLog.length === 0
          ? React.createElement(
              'div',
              { className: 'ss-hint ss-notifylogempty' },
              t(notifySettings.recordEnabled === false ? 'notifyRecordOffEmpty' : 'notifyCenterEmpty'),
            )
          : React.createElement(
              'div',
              { className: 'ss-notifywrap' },
              React.createElement(
                'div',
                { className: 'ss-notifylog', ref: notifyLogRef, onScroll: handleNotifyScroll },
                notifyLog.slice(0, notifyShown).map((item) =>
                React.createElement(
                  'button',
                  {
                    key: item.id,
                    type: 'button',
                    className: 'ss-notifylogrow' + (item.read === true ? '' : ' unread'),
                    onClick: () => {
                      markNotifyLogRead([item.id]);
                      setNotifyLog(readNotifyLog());
                      if (item.sessionId) openSessionSafe(item.sessionId);
                    },
                  },
                  React.createElement(
                    'span',
                    { className: 'ss-notifylogkind' },
                    item.kind === 'done'
                      ? t('notifyDone')
                      : item.kind === 'cleanup'
                        ? t('notifyCleanup')
                        : item.kind === 'ask'
                          ? t('notifyAsk')
                          : t('notifyInterrupt'),
                  ),
                  React.createElement(
                    'span',
                    { className: 'ss-notifylogbody' },
                    React.createElement(
                      'span',
                      { className: 'ss-notifylogtitle' },
                      item.title || item.sessionId || '',
                    ),
                    item.workspace ? React.createElement('span', { className: 'ss-notifylogws' }, item.workspace) : null,
                    item.summary ? React.createElement('span', { className: 'ss-notifylogsum' }, item.summary) : null,
                  ),
                  item.muted ? React.createElement('span', { className: 'ss-badge ss-notifylogmuted' }, t('notifyMutedTag')) : null,
                  React.createElement('span', { className: 'ss-notifylogtime' }, fmtWhen(item.at)),
                ),
              ),
            ),
            notifyHint
              ? React.createElement(
                  'div',
                  {
                    key: notifyHint.key,
                    className: 'ss-notifyhint',
                    role: 'status',
                    'aria-live': 'polite',
                  },
                  notifyHint.text,
                )
              : null,
          ),
        React.createElement(
          'div',
          { className: 'ss-notifyactions', ref: notifyActionsRef },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn quiet',
              disabled: notifyLog.length === 0,
              onClick: () => {
                markNotifyLogRead();
                setNotifyLog(readNotifyLog());
              },
            },
            t('notifyMarkAllRead'),
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn quiet',
              disabled: notifyLog.length === 0,
              onClick: () => {
                setConfirm({
                  title: t('confirmClearNotifyTitle'),
                  icon: BellIcon,
                  body: t('confirmClearNotifyBody'),
                  confirmLabel: t('confirmClearNotifyAction'),
                  onConfirm: () => {
                    setConfirm(null);
                    clearNotifyLog();
                    setNotifyVisible(30);
                    setNotifyLog(readNotifyLog());
                  },
                });
              },
            },
            t('notifyClearHistory'),
          ),
          notifyLog.length > 0
            ? React.createElement(
                'span',
                { className: 'ss-notifytotal' },
                t('notifyTotalN').replace('{n}', String(notifyLog.length)),
                notifyShown < notifyLog.length && !notifyCollapsed
                  ? ' · ' + t('notifyShowingRecentN').replace('{n}', String(notifyShown))
                  : '',
              )
            : null,
        ),
        ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-card ss-notifycard' },
        React.createElement('h4', null, t('notifyDesktopTitle')),
        React.createElement(
          'div',
          {
            className: 'ss-permstrip' + (notifySettings.enabled ? '' : ' off'),
            role: 'status',
          },
          React.createElement('span', { className: `ss-dot ss-permdot ${permission}` }),
          React.createElement('span', { className: `ss-permstate ${permission}` }, permissionLabel),
          React.createElement('span', { className: 'ss-permtext' }, permissionText),
          React.createElement(
            'div',
            { className: 'ss-permactions' },
            React.createElement(
              'button',
              { type: 'button', className: 'ss-btn quiet', disabled: notifyBusy, onClick: recheckNotifications },
              t('notifyRecheck'),
            ),
            permission === 'granted'
              ? React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet', onClick: (event) => sendTestNotification(event) },
                  t('notifyTestShort'),
                )
              : null,
            permission === 'default'
              ? React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn', disabled: notifyBusy, onClick: (event) => grantNotifications(event) },
                  t('notifyRequestPermission'),
                )
              : null,
            permission === 'denied'
              ? React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-btn',
                    ref: notifyHelpAnchorRef,
                    'aria-haspopup': 'dialog',
                    'aria-expanded': notifyHelpOpen,
                    onClick: () => setNotifyHelpOpen((open) => !open),
                  },
                  t('notifyHelp'),
                )
              : null,
          ),
        ),
        row(
          iconLabel(React.createElement(BellIcon), t('notifyEnabled')),
          t('notifyEnabledHint'),
          React.createElement(Switch, {
            checked: notifySettings.enabled === true,
            label: t('notifyEnabled'),
            disabled: notifyBusy,
            onChange: setMaster,
          }),
        ),
        row(
          t('notifyChannels'),
          t('notifyChannelsHint'),
          React.createElement('div', { className: 'ss-channelrow' }, bannerChannel, soundChannel),
          soundOn ? undefined : { borderBottom: 'none' },
        ),
        React.createElement(
          Collapse,
          { open: soundOn },
          row(
            t('notifyVolume'),
            null,
            React.createElement(
              'div',
              { className: 'ss-volumewrap' },
              React.createElement('input', {
                type: 'range',
                className: 'ss-volumerange',
                min: 0,
                max: 100,
                step: 1,
                value: notifySettings.volume,
                disabled: notifyBusy,
                onChange: (event) => updateNotify({ volume: Number(event.target.value) }),
              }),
              React.createElement('input', {
                type: 'number',
                className: 'ss-volumenum',
                min: 0,
                max: 100,
                step: 1,
                value: notifySettings.volume,
                disabled: notifyBusy,
                onChange: (event) => {
                  const next = Number(event.target.value);
                  updateNotify({
                    volume: Number.isFinite(next) ? Math.max(0, Math.min(100, Math.round(next))) : 100,
                  });
                },
              }),
              React.createElement('span', { className: 'ss-volumeunit' }, '%'),
            ),
            { alignItems: 'center', paddingTop: '14px', paddingBottom: '14px' },
          ),
          React.createElement('div', { className: 'ss-subhead ss-tonehead' }, t('notifySounds')),
          soundRow('normal', t('notifyDone')),
          soundRow('normal', t('notifyAsk')),
          soundRow('interrupt', t('notifyInterrupt')),
        ),
        // The behavior block follows the master switch only: turning the sound
        // channel off must not hide it. While the master switch is off it
        // collapses along with everything else and shows the switch as off.
        React.createElement(
          Collapse,
          { open: notifySettings.enabled },
          React.createElement(
            'div',
            { className: 'ss-subhead ss-behaviorsub' },
            t('notifyBehavior'),
          ),
          row(
            iconLabel(React.createElement(ExternalLinkIcon), t('notifyOpenOnClick')),
            t('notifyOpenOnClickHint'),
            React.createElement(Switch, {
              checked: notifySettings.enabled && notifySettings.openOnClick,
              label: t('notifyOpenOnClick'),
              disabled: notifyBusy,
              onChange: (value) => updateNotify({ openOnClick: value }),
            }),
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-card ss-notifycard ss-quietcard' },
        React.createElement('h4', null, t('quietTitle')),
        row(
          React.createElement(
            'span',
            { className: 'ss-fieldicon' },
            React.createElement(MoonIcon),
            t('quietEnabled'),
          ),
          t('quietEnabledHint'),
          React.createElement(Switch, {
            checked: quiet.enabled,
            label: t('quietEnabled'),
            disabled: notifyBusy,
            onChange: (value) => updateNotify({ quiet: { ...quiet, enabled: value } }),
          }),
          { borderBottom: 'none', paddingBottom: '6px' },
        ),
        React.createElement(
          Collapse,
          { open: quiet.enabled },
          React.createElement(
            'div',
            { className: 'ss-notifytimes' },
            React.createElement(
              'label',
              { className: 'ss-notifytime' },
              React.createElement('span', null, t('quietStart')),
              React.createElement('input', {
                type: 'time',
                value: quiet.start,
                disabled: notifyBusy,
                onChange: (event) => updateNotify({ quiet: { ...quiet, start: event.target.value } }),
              }),
            ),
            React.createElement(
              'label',
              { className: 'ss-notifytime' },
              React.createElement('span', null, t('quietEnd')),
              React.createElement('input', {
                type: 'time',
                value: quiet.end,
                disabled: notifyBusy,
                onChange: (event) => updateNotify({ quiet: { ...quiet, end: event.target.value } }),
              }),
            ),
          ),
        ),
        React.createElement('div', { className: 'ss-quiettimesep' }),
        row(
          React.createElement(
            'span',
            { className: 'ss-fieldicon' },
            React.createElement(BellOffIcon),
            t('muteDone'),
          ),
          t('muteDoneHint'),
          React.createElement(Switch, {
            checked: notifySettings.muteDone === true,
            label: t('muteDone'),
            disabled: notifyBusy,
            onChange: (value) => updateNotify({ muteDone: value }),
          }),
        ),
        row(
          React.createElement(
            'span',
            { className: 'ss-fieldicon' },
            React.createElement(FolderOffIcon),
            t('muteWorkspaces'),
          ),
          t('muteWorkspacesHint'),
          null,
          { borderBottom: 'none', paddingBottom: '8px' },
        ),
        (boot && Array.isArray(boot.workspaces) ? boot.workspaces : []).length === 0
          ? React.createElement('div', { className: 'ss-hint' }, t('noWorkspaces'))
          : React.createElement(
              'div',
              { className: 'ss-mutelist' },
              (boot.workspaces || []).map((workspace) =>
                React.createElement(
                  'label',
                  { key: workspace.id, className: 'ss-muteworkspace' },
                  React.createElement('input', {
                    type: 'checkbox',
                    checked: notifySettings.mutedWorkspaces.includes(workspace.id),
                    disabled: notifyBusy,
                    onChange: (event) => {
                      const set = new Set(notifySettings.mutedWorkspaces);
                      if (event.target.checked) set.add(workspace.id);
                      else set.delete(workspace.id);
                      updateNotify({ mutedWorkspaces: [...set] });
                    },
                  }),
                  workspace.title || workspace.name || workspace.id,
                ),
              ),
            ),
      ),
      React.createElement(
        'div',
        { className: 'ss-notifyfooter' },
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn quiet', onClick: resetNotify, disabled: notifyBusy || notifyDefaults },
          t('notifyReset'),
        ),
      ),
      React.createElement('input', {
        type: 'file',
        accept: 'audio/mpeg,audio/wav,audio/ogg',
        ref: notifyFileRef,
        style: { display: 'none' },
        onChange: (event) => {
          const file = event.target.files && event.target.files[0];
          void uploadNotifySound(pendingSoundGroupRef.current, file);
        },
      }),
    );
  };

  const renderStatsTab = () => {
    const metricField = statsMetric === 'messages' ? 'messageCount' : 'sizeBytes';
    const topRows = statsMetric === 'messages' ? stats.topByMessages : stats.topBySize;
    const maxTop = topRows.reduce((max, row) => Math.max(max, Number(row[metricField]) || 0), 0) || 1;
    const workspaceOptions = [];
    const seenWorkspaces = new Set();
    for (const session of sessions) {
      const id = String(session.workspaceId || '');
      if (!id || seenWorkspaces.has(id)) continue;
      seenWorkspaces.add(id);
      workspaceOptions.push({ id, title: session.workspaceTitle || id });
    }
    workspaceOptions.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    const metricValue = (session) =>
      statsMetric === 'messages'
        ? String(Number(session.messageCount) || 0)
        : fmtBytes(Number(session.sizeBytes) || 0);
    const rangeOptions = [
      { value: 0, label: t('statsRangeAll') },
      { value: 7, label: t('statsRange7') },
      { value: 30, label: t('statsRange30') },
    ];
    const kpis = [
      { label: t('statsTotal'), value: String(stats.total) },
      { label: t('statsRunning'), value: String(stats.running) },
      { label: t('statsBlank'), value: String(stats.blank) },
      { label: t('statsArchived'), value: String(stats.archived) },
      { label: t('statsSize'), value: fmtBytes(stats.size) },
      { label: t('statsMessages'), value: String(stats.messages) },
    ];
    const topList =
      stats.total === 0
        ? React.createElement('div', { className: 'ss-stats-empty' }, t('statsTopEmpty'))
        : React.createElement(
            'div',
            { className: 'ss-stats-toplist' },
            topRows.map((session) =>
              React.createElement(
                'div',
                { className: 'ss-stats-toprow', key: session.id },
                React.createElement(
                  'div',
                  { className: 'ss-stats-topmain' },
                  React.createElement('div', { className: 'ss-stats-topname' }, session.title || session.id),
                  React.createElement(
                    'div',
                    { className: 'ss-stats-topmeta' },
                    `${session.workspaceTitle || session.workspaceId || ''} · ${fmtBytes(Number(session.sizeBytes) || 0)} · ${Number(session.messageCount) || 0} ${t('statsColMessages')}`,
                  ),
                  React.createElement(
                    'div',
                    { className: 'ss-stats-bar', 'aria-hidden': 'true' },
                    React.createElement('div', {
                      className: 'ss-stats-barfill',
                      style: {
                        width: `${Math.max(2, Math.round(((Number(session[metricField]) || 0) / maxTop) * 100))}%`,
                      },
                    }),
                  ),
                ),
                React.createElement('div', { className: 'ss-stats-topvalue' }, metricValue(session)),
              ),
            ),
          );
    const workspaceTable =
      stats.workspaces.length === 0
        ? null
        : React.createElement(
            'div',
            { className: 'ss-card ss-stats-card' },
            React.createElement('h4', null, t('statsWorkspaces')),
            React.createElement(
              'div',
              { className: 'ss-stats-tablewrap' },
              React.createElement(
                'table',
                { className: 'ss-stats-table' },
                React.createElement(
                  'thead',
                  null,
                  React.createElement(
                    'tr',
                    null,
                    [
                      t('statsColWorkspace'),
                      t('statsColSessions'),
                      t('statsColRunning'),
                      t('statsColSize'),
                      t('statsColMessages'),
                      t('statsColLast'),
                    ].map((label, index) => React.createElement('th', { key: `h${index}` }, label)),
                  ),
                ),
                React.createElement(
                  'tbody',
                  null,
                  stats.workspaces.map((row) =>
                    React.createElement(
                      'tr',
                      { key: row.id || row.title },
                      React.createElement('td', null, row.title || row.id || '—'),
                      React.createElement('td', null, String(row.total)),
                      React.createElement('td', null, String(row.running)),
                      React.createElement('td', null, fmtBytes(row.size)),
                      React.createElement('td', null, String(row.messages)),
                      React.createElement('td', null, fmtWhen(row.lastAt) || '—'),
                    ),
                  ),
                ),
              ),
            ),
          );
    return React.createElement(
      'div',
      { className: 'ss-stats' },
      React.createElement(
        'div',
        { className: 'ss-stats-filters' },
        rangeOptions.map((option) =>
          React.createElement(
            'button',
            {
              key: `r${option.value}`,
              type: 'button',
              className: cx('ss-stats-chip', statsRange === option.value && 'active'),
              onClick: () => setStatsRange(option.value),
            },
            option.label,
          ),
        ),
        React.createElement(MenuSelect, {
          value: statsWorkspace,
          options: [{ id: 'all', label: t('statsWorkspaceAll') }].concat(
            workspaceOptions.map((option) => ({ id: option.id, label: option.title })),
          ),
          onChange: setStatsWorkspace,
          ariaLabel: t('statsWorkspace'),
        }),
      ),
      React.createElement(
        'div',
        { className: 'ss-stats-kpis' },
        kpis.map((kpi) =>
          React.createElement(
            'div',
            { className: 'ss-stats-kpi', key: kpi.label },
            React.createElement('div', { className: 'ss-stats-kpivalue' }, kpi.value),
            React.createElement('div', { className: 'ss-stats-kpilabel' }, kpi.label),
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-card ss-stats-card' },
        React.createElement(
          'div',
          { className: 'ss-stats-cardhead' },
          React.createElement(
            'h4',
            null,
            statsMetric === 'messages' ? t('statsTopMessages') : t('statsTopSize'),
          ),
          React.createElement(
            'div',
            { className: 'ss-stats-metrics' },
            React.createElement(
              'button',
              {
                type: 'button',
                className: cx('ss-stats-chip', statsMetric === 'size' && 'active'),
                onClick: () => setStatsMetric('size'),
              },
              t('statsSize'),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: cx('ss-stats-chip', statsMetric === 'messages' && 'active'),
                onClick: () => setStatsMetric('messages'),
              },
              t('statsMessages'),
            ),
          ),
        ),
        topList,
      ),
      workspaceTable,
    );
  };

  const tabs = [
    { id: 'sessions', label: `${t('tabSessions')} (${sessions.length})` },
    { id: 'notify', label: notifyUnreadCount(notifyLog) > 0 ? `${t('tabNotify')} (${notifyUnreadCount(notifyLog)})` : t('tabNotify') },
    { id: 'panels', label: t('tabPanels') },
    { id: 'trash', label: `${t('tabTrash')} (${trash.length})` },
  ];

  if (loadError && !boot) {
    return React.createElement(
      'div',
      { className: 'ss-root' },
      React.createElement(
        'div',
        { className: 'ss-page' },
        React.createElement('div', { className: 'ss-error' }, t('loadFailed').replace('{msg}', loadError)),
        React.createElement('button', { type: 'button', className: 'ss-btn', onClick: refresh }, t('retry')),
      ),
    );
  }

  const handleRootScroll = (event) => {
    const top = event && event.currentTarget ? event.currentTarget.scrollTop : 0;
    const next = top > 480;
    if (next !== showBackTop) setShowBackTop(next);
  };

  const backToTop = () => {
    const node = tab === 'panels' ? panelsListRef.current : paneRef.current || rootRef.current;
    if (!node) return;
    if (typeof node.scrollTo === 'function') node.scrollTo({ top: 0, behavior: 'smooth' });
    else node.scrollTop = 0;
  };

  return React.createElement(
    'div',
    { className: 'ss-root ss-main', ref: rootRef, onScroll: handleRootScroll },
    React.createElement(
      'div',
      { className: 'ss-page ss-page-main' },
      React.createElement(
        'div',
        { className: 'ss-head' },
        React.createElement(
          'div',
          { className: 'ss-headmain' },
          React.createElement(Logo, { size: 36 }),
          React.createElement(
            'div',
            null,
            React.createElement('h1', { className: 'ss-title' }, t('mainTitle')),
            React.createElement('div', { className: 'ss-sub' }, t('mainSubtitle')),
          ),
        ),
        React.createElement(
          'div',
          { className: 'ss-headside' },
          React.createElement(
            'div',
            { className: 'ss-actions' },
            runningCount > 0 ? React.createElement('span', { className: 'ss-badge running' }, `${t('running')} ${runningCount}`) : null,
            busy ? React.createElement('span', { className: 'ss-badge' }, t('busy')) : null,
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-iconbtn',
              'aria-label': t('settingsHint'),
              onClick: openSettings,
            },
            React.createElement(GearIcon, { size: 16 }),
          ),
        ),
      ),
      hidden.has(PANEL_ID)
        ? React.createElement(
            'div',
            { className: 'ss-banner' },
            React.createElement('span', null, t('entryHidden')),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-btn',
                onClick: () => {
                  const next = new Set(hidden);
                  next.delete(PANEL_ID);
                  saveHidden(next);
                },
              },
              t('showEntry'),
            ),
          )
        : null,
      React.createElement(
        'div',
        { className: 'ss-tabs', role: 'tablist' },
        tabs.map((item) =>
          React.createElement(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id ? 'true' : 'false',
              className: cx('ss-tab', tab === item.id && 'active'),
              onClick: () => {
                hideRowPreview();
                setTab(item.id);
                setShowBackTop(false);
              },
            },
            item.label,
          ),
        ),
      ),
      !boot
        ? React.createElement(BootstrapSkeleton)
        : React.createElement(
            'div',
            { key: tab, className: 'ss-pane ss-pane-main ss-fade' },
            tab === 'panels'
              ? React.createElement('div', { className: 'ss-panelswrap' }, renderPanelsTab())
              : React.createElement(
                  'div',
                  { className: 'ss-tabscroll', ref: paneRef, onScroll: handleRootScroll },
                  React.createElement(
                    'div',
                    { className: 'ss-tabinner' },
                    tab === 'sessions'
                      ? renderSessionsTab()
                      : tab === 'trash'
                        ? renderTrashTab()
                        : renderNotifyTab(),
                  ),
                ),
          ),
    ),
    confirm
      ? React.createElement(ConfirmDialog, {
          t,
          title: confirm.title,
          body: confirm.body,
          details: confirm.details ?? null,
          items: confirm.items ?? null,
          preview: confirm.preview ?? null,
          danger: confirm.danger === true,
          icon: confirm.icon ?? null,
          confirmLabel: confirm.confirmLabel,
          onCancel: () => setConfirm(null),
          onConfirm: confirm.onConfirm,
        })
      : null,
    outcome
      ? React.createElement(ConfirmDialog, {
          t,
          title: outcome.title,
          body: outcome.body,
          details: outcome.details ?? null,
          icon: outcome.icon ?? null,
          iconDanger: outcome.iconDanger === true,
          confirmLabel: outcome.confirmLabel ?? t('close'),
          cancelLabel: outcome.cancelLabel ?? t('cancel'),
          focusConfirm: outcome.focusConfirm === true,
          busy: outcome.busy === true,
          busyLabel: outcome.busyLabel ?? null,
          status:
            outcome.live === true && updatePhase
              ? (() => {
                  // The host reports a step only when it moves; a label that has
                  // not changed for a while reads as "still checking", so parks on
                  // a neutral wording instead of naming a stale step.
                  const stepAge = Date.now() - (updatePhase.updatedAt || updatePhase.startedAt || 0);
                  return {
                    label: stepAge < 8000 ? t(updatePhaseLabelKey(updatePhase.step)) : t('panelUpdateRunningTitle'),
                    elapsed: t('panelUpdatePhaseElapsed').replace('{sec}', String(Math.max(1, updateElapsed))),
                    hint:
                      updateElapsed >= 180
                        ? t('panelUpdateRunningStuck')
                        : updateElapsed >= 60
                          ? t('panelUpdateRunningLong')
                          : null,
                    warn: updateElapsed >= 180,
                  };
                })()
              : null,
          onCancel: outcome.onCancel || (() => setOutcome(null)),
          onConfirm: outcome.onConfirm || (() => setOutcome(null)),
        })
      : null,
    exportTarget || exportMerge
      ? React.createElement(ExportDialog, {
          t,
          formats: exportMerge ? mergeExportFormats() : EXPORT_FORMATS,
          format: exportFormat,
          fileName: exportMerge ? mergeExportFileName(exportFormat) : exportFileNameFor(exportTarget, exportFormat),
          busy,
          title: exportMerge ? t('exportMergeTitle') : undefined,
          hint: exportMerge ? t('exportMergeHint').replace('{n}', String(exportMerge.length)) : undefined,
          onFormat: setExportFormat,
          onCancel: () => {
            setExportTarget(null);
            setExportMerge(null);
          },
          onConfirm: exportMerge ? runMergeExport : runExport,
          onSetDefault: saveExportDefault,
        })
      : null,
    autoCleanOpen && autoCleanDraft
      ? React.createElement(AutoCleanDialog, {
          t,
          draft: autoCleanDraft,
          workspaces: autoCleanWorkspaces,
          scope: autoCleanScope,
          candidates: autoCleanPreview,
          selected: autoCleanSelected,
          blankCount: blankSessions.length,
          busy: autoCleanBusy,
          result: autoCleanResult,
          onToggle: toggleAutoCleanItem,
          onToggleAll: toggleAllAutoClean,
          onPatch: patchAutoClean,
          onRun: runAutoClean,
          onClose: () => {
            if (!autoCleanBusy) {
              setAutoCleanOpen(false);
              setAutoCleanResult(null);
            }
          },
          onCleanBlank: () => {
            setAutoCleanOpen(false);
            setAutoCleanResult(null);
            askCleanBlank();
          },
        })
      : null,
    showBackTop
      ? React.createElement(
          Tip,
          { text: t('backToTop') },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-backtop',
              'aria-label': t('backToTop'),
              onClick: backToTop,
            },
            React.createElement(ArrowUpIcon, { size: 16 }),
          ),
        )
      : null,
    searchOpen || searchClosing
      ? React.createElement(
          React.Fragment,
          null,
          React.createElement('div', {
            className: 'ss-drawerscrim' + (searchClosing ? ' is-closing' : ''),
            style: searchScrimStyle || undefined,
            onClick: closeSearch,
          }),
          React.createElement(
            'aside',
            {
              className: 'ss-drawer' + (searchClosing ? ' is-closing' : ''),
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('searchTitle'),
              style: searchDrawerStyle || undefined,
            },
            searchRect
              ? React.createElement('div', {
                  className: 'ss-drawerresize',
                  role: 'separator',
                  'aria-orientation': 'vertical',
                  'aria-label': t('drawerResize'),
                  onPointerEnter: showDrawerTip,
                  onPointerMove: moveDrawerTip,
                  onPointerLeave: hideDrawerTip,
                  'aria-valuenow': searchDrawerWidth,
                  'aria-valuemin': DRAWER_MIN_WIDTH,
                  'aria-valuemax': Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, searchRect.width - 100)),
                  tabIndex: 0,
                  onPointerDown: (event) => {
                    hideDrawerTip();
                    startDrawerResize(event, searchRect);
                  },
                  onDoubleClick: resetDrawerWidth,
                  onKeyDown: (event) => onDrawerResizeKeyDown(event, searchRect),
                })
              : null,
            React.createElement(
              'div',
              { className: 'ss-drawerhead' },
              React.createElement('h3', null, t('searchTitle')),
              React.createElement(
                'div',
                { className: 'ss-draweractions' },
                Math.round(drawerWidth) !== DRAWER_DEFAULT_WIDTH
                  ? React.createElement(
                      'button',
                      { type: 'button', className: 'ss-btn quiet ss-icontextbtn ss-drawerreset', onClick: resetDrawerWidth },
                      t('drawerResetWidth'),
                    )
                  : null,
                React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet ss-iconbtn', 'aria-label': t('close'), onClick: closeSearch },
                  React.createElement('span', { className: 'ss-drawerclose', 'aria-hidden': 'true' }, '×'),
                ),
              ),
            ),
            React.createElement('div', { className: 'ss-drawerbody' }, renderSearchBody()),
          ),
        )
      : null,
    statsOpen || statsClosing
      ? React.createElement(
          React.Fragment,
          null,
          React.createElement('div', {
            className: 'ss-drawerscrim' + (statsClosing ? ' is-closing' : ''),
            style: statsScrimStyle || undefined,
            onClick: closeStats,
          }),
          React.createElement(
            'aside',
            {
              className: 'ss-drawer' + (statsClosing ? ' is-closing' : ''),
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('tabStats'),
              style: statsDrawerStyle || undefined,
            },
            statsRect
              ? React.createElement('div', {
                  className: 'ss-drawerresize',
                  role: 'separator',
                  'aria-orientation': 'vertical',
                  'aria-label': t('drawerResize'),
                  onPointerEnter: showDrawerTip,
                  onPointerMove: moveDrawerTip,
                  onPointerLeave: hideDrawerTip,
                  'aria-valuenow': statsDrawerWidth,
                  'aria-valuemin': DRAWER_MIN_WIDTH,
                  'aria-valuemax': Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, statsRect.width - 100)),
                  tabIndex: 0,
                  onPointerDown: (event) => {
                    hideDrawerTip();
                    startDrawerResize(event, statsRect);
                  },
                  onDoubleClick: resetDrawerWidth,
                  onKeyDown: (event) => onDrawerResizeKeyDown(event, statsRect),
                })
              : null,
            React.createElement(
              'div',
              { className: 'ss-drawerhead' },
              React.createElement('h3', null, t('tabStats')),
              React.createElement(
                'div',
                { className: 'ss-draweractions' },
                React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet ss-icontextbtn', onClick: exportStatsCsv },
                  t('statsExport'),
                ),
                Math.round(drawerWidth) !== DRAWER_DEFAULT_WIDTH
                  ? React.createElement(
                      'button',
                      { type: 'button', className: 'ss-btn quiet ss-icontextbtn ss-drawerreset', onClick: resetDrawerWidth },
                      t('drawerResetWidth'),
                    )
                  : null,
                React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet ss-iconbtn', 'aria-label': t('close'), onClick: closeStats },
                  React.createElement('span', { className: 'ss-drawerclose', 'aria-hidden': 'true' }, '×'),
                ),
              ),
            ),
            React.createElement('div', { className: 'ss-drawerbody' }, renderStatsTab()),
          ),
        )
      : null,
    drawerTip
      ? React.createElement(
          'div',
          {
            className: 'ss-drawertip',
            role: 'tooltip',
            style: {
              left: Math.min(
                drawerTip.x + 14,
                Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 0) - 230),
              ),
              top: drawerTip.y + 18,
            },
          },
          t('drawerResizeHint'),
        )
      : null,
    toast
      ? React.createElement(Toast, {
          text: toast.text,
          actionLabel: toast.undoValue ? t('undo') : null,
          onAction: undo,
          onMouseEnter: () => setToastHovered(true),
          onMouseLeave: () => setToastHovered(false),
        })
      : null,
  );
}

/* ---------------------------------------------------------- settings page */

function backupFileNameNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `dsh-keeper-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.tar.gz`;
}

function BackupDialog(props) {
  const { t, bridge, pickDirectory, mode, preview, fallbackDir, onClose, onChanged } = props;
  const [panel, setPanel] = React.useState(mode === 'export' ? 'export' : 'list');
  const [list, setList] = React.useState([]);
  const [selected, setSelected] = React.useState('');
  const [info, setInfo] = React.useState(null);
  const [include, setInclude] = React.useState({ settings: true, trash: true, notifications: true, plugins: true });
  const [conflict, setConflict] = React.useState('skip');
  const [busy, setBusy] = React.useState(false);
  const [stages, setStages] = React.useState(null);
  const [pluginStates, setPluginStates] = React.useState({});
  const [done, setDone] = React.useState(false);
  const [restoreResult, setRestoreResult] = React.useState(null);
  const [error, setError] = React.useState('');
  const [saveDir, setSaveDir] = React.useState('');
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteAnchor, setDeleteAnchor] = React.useState(null);
  const [deletePos, setDeletePos] = React.useState(null);
  const deletePopRef = React.useRef(null);
  const deleteCancelRef = React.useRef(null);
  const fileInputRef = React.useRef(null);
  const [installCopied, setInstallCopied] = React.useState(false);
  const installCopiedRef = React.useRef(null);
  const closeDelete = () => { setDeleteTarget(null); setDeleteAnchor(null); setDeletePos(null); };
  const [backupName] = React.useState(() => backupFileNameNow());
  const [pathError, setPathError] = React.useState('');
  const cancelRef = React.useRef(false);

  let noticeCount = 0;
  try { noticeCount = readNotifyLog().length; } catch { noticeCount = 0; }
  const trashSize = Number(preview?.trash?.size) || 0;
  const estimate = 0.2 + trashSize / 1048576 + (include.notifications ? 0.05 : 0) + (include.plugins ? 0.02 : 0);
  const defaultDir = preview?.backupDir || fallbackDir || '';
  const effectiveDir = saveDir || defaultDir;
  const introParts = String(t('backupExportIntro')).split('{fmt}');

  React.useEffect(() => {
    if (mode !== 'restore') return undefined;
    let alive = true;
    (async () => {
      try {
        const files = await bridge.api('backupList', {});
        if (!alive) return;
        setList(Array.isArray(files) ? files : []);
        if (files && files[0]) setSelected(files[0].name);
      } catch (e) { if (alive) setError(e?.message || String(e)); }
    })();
    return () => { alive = false; };
  }, []);

  React.useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  React.useEffect(() => {
    if (!deleteTarget) return undefined;
    const onDown = (event) => {
      if (deletePopRef.current && deletePopRef.current.contains(event.target)) return;
      if (deleteAnchor && deleteAnchor.contains && deleteAnchor.contains(event.target)) return;
      closeDelete();
    };
    const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); closeDelete(); } };
    const onScroll = () => closeDelete();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [deleteTarget, deleteAnchor]);

  React.useLayoutEffect(() => {
    if (!deleteTarget || !deleteAnchor || !deletePopRef.current) return;
    const a = deleteAnchor.getBoundingClientRect();
    const b = deletePopRef.current.getBoundingClientRect();
    const margin = 8;
    let left = a.left + a.width / 2 - b.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - b.width - margin));
    let top = a.top - b.height - margin;
    let side = 'top';
    if (top < margin) { top = a.bottom + margin; side = 'bottom'; }
    setDeletePos({ left, top, side });
  }, [deleteTarget, deleteAnchor, deleting]);

  React.useEffect(() => {
    if (deleteTarget && deleteCancelRef.current) deleteCancelRef.current.focus();
  }, [deleteTarget]);

  const doExport = async () => {
    setBusy(true); setError('');
    try {
      const result = await bridge.api('backupCreate', {
        trash: include.trash,
        notifications: include.notifications,
        notificationLog: include.notifications ? readNotifyLog() : [],
        plugins: include.plugins,
        dir: effectiveDir || undefined,
        name: backupName,
      });
      if (onChanged) onChanged();
      onClose();
      showActionNote(
        null,
        t('backupExportedToast').replace('{name}', String(result?.name || t('backupExportTitle'))),
        false,
      );
    } catch (e) { setError(e?.message || String(e)); }
    finally { setBusy(false); }
  };

  const deleteBackup = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true); setError('');
    try {
      await bridge.api('backupDelete', { name: deleteTarget.name });
      closeDelete();
      const files = await bridge.api('backupList', {});
      const next = Array.isArray(files) ? files : [];
      setList(next);
      setSelected((current) => next.some((file) => file.name === current) ? current : (next[0]?.name || ''));
      if (onChanged) onChanged();
    } catch (e) { setError(e?.message || String(e)); }
    finally { setDeleting(false); }
  };

  const pick = async (name) => {
    setSelected(name);
    if (mode !== 'restore') return;
    setBusy(true); setError('');
    try {
      const value = await bridge.api('backupInspect', { name });
      setInfo(value);
      setPanel('preview');
    } catch (e) { setError(e?.message || String(e)); }
    finally { setBusy(false); }
  };

  const chooseOtherFile = () => {
    if (busy) return;
    if (!fileInputRef.current) return;
    fileInputRef.current.value = '';
    fileInputRef.current.click();
  };

  const onFilePicked = async (event) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    if (input) input.value = '';
    if (!file) return;
    if (!/\.tar\.gz$/i.test(file.name)) { setError(t('backupPickOtherInvalid')); return; }
    setSelected('');
    setBusy(true); setError('');
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('read failed'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : '';
      if (!base64) throw new Error(t('backupPickOtherInvalid'));
      const imported = await bridge.api('backupImport', { name: file.name, data: base64 });
      const inspected = await bridge.api('backupInspect', { name: imported.name });
      setList((current) => [{ name: imported.name, size: imported.size, mtime: Date.now() }].concat(current.filter((item) => item.name !== imported.name)));
      setInfo(inspected);
      setPanel('preview');
      if (onChanged) onChanged();
    } catch (e) {
      const message = e?.message || String(e);
      setError(/Unknown method:\s*backupImport/.test(message) ? t('backupNeedRestart') : message);
    }
    finally { setBusy(false); }
  };

  const copyInstallCommands = () => {
    const missing = (info?.plugins || []).filter((item) => !item.installed);
    const text = missing.length
      ? missing.map((item) => `pnpm add ${item.name}@${item.version || 'latest'}`).join('\n')
      : t('backupNoMissingPlugins');
    void copyPlainText(text).then(() => {
      setInstallCopied(true);
      if (installCopiedRef.current) clearTimeout(installCopiedRef.current);
      installCopiedRef.current = setTimeout(() => setInstallCopied(false), 1800);
    });
  };

  const chooseDir = async () => {
    if (busy) return;
    if (typeof pickDirectory !== 'function') {
      setSaveDir(defaultDir);
      setPathError(t('backupPickDirFailed'));
      return;
    }
    try {
      const picked = await pickDirectory();
      if (typeof picked === 'string' && picked.trim()) {
        setSaveDir(picked.trim());
        setPathError('');
        return;
      }
      // 用户取消：保持当前路径，不报错。
      setPathError('');
    } catch {
      setSaveDir(defaultDir);
      setPathError(t('backupPickDirFailed'));
    }
  };

  const runRestore = async () => {
    setBusy(true); setError('');
    cancelRef.current = false;
    setPluginStates({});
    setDone(false);
    setRestoreResult(null);
    const plan = {
      settings: include.settings ? 'pending' : 'skip',
      trash: include.trash ? 'pending' : 'skip',
      notifications: include.notifications ? 'pending' : 'skip',
      plugins: include.plugins && Array.isArray(info?.plugins) && info.plugins.length > 0 ? 'pending' : 'skip',
    };
    setStages({ ...plan });
    const base = { name: selected, path: info?.source || undefined, conflict };
    const merged = { settings: false, trash: { added: 0, skipped: 0, overwritten: 0, renamed: 0 }, notifications: [], plugins: [] };
    const publish = () => setRestoreResult({ ...merged, trash: { ...merged.trash }, notifications: [...merged.notifications], plugins: [...merged.plugins] });
    const runStep = async (step, flags) => {
      if (plan[step] === 'skip') return null;
      setStages((s) => ({ ...s, [step]: 'running' }));
      try {
        const value = await bridge.api('backupRestore', { ...base, ...flags, step });
        setStages((s) => ({ ...s, [step]: 'done' }));
        return value;
      } catch (e) {
        setStages((s) => ({ ...s, [step]: 'fail' }));
        throw e;
      }
    };
    try {
      const settingsValue = await runStep('settings', { settings: true });
      if (settingsValue) { merged.settings = true; publish(); }
      const trashValue = await runStep('trash', { trash: true });
      if (trashValue?.trash) { merged.trash = { ...merged.trash, ...trashValue.trash }; publish(); }
      const notifyValue = await runStep('notifications', { notifications: true });
      if (notifyValue) {
        merged.notifications = Array.isArray(notifyValue.notifications) ? notifyValue.notifications : [];
        publish();
        try {
          const current = readNotifyLog();
          const ids = new Set(current.map((item) => item.id));
          const incoming = merged.notifications.filter((item) => item && item.id && !ids.has(item.id));
          if (incoming.length > 0) publishNotifyLog([...incoming, ...current].slice(0, 500));
        } catch {
          /* notification merge is best-effort */
        }
      }
      if (plan.plugins !== 'skip') {
        setStages((s) => ({ ...s, plugins: 'running' }));
        const plugins = Array.isArray(info?.plugins) ? info.plugins : [];
        let failed = 0;
        for (const item of plugins) {
          if (cancelRef.current) {
            setPluginStates((s) => ({ ...s, [item.name]: { status: 'cancelled' } }));
            continue;
          }
          if (item.installed) {
            setPluginStates((s) => ({ ...s, [item.name]: { status: 'keep', version: item.currentVersion } }));
            continue;
          }
          setPluginStates((s) => ({ ...s, [item.name]: { status: 'installing' } }));
          try {
            const value = await bridge.api('installPlugin', { name: item.name, version: item.version, enabled: item.enabled !== false });
            if (value?.ok) setPluginStates((s) => ({ ...s, [item.name]: { status: 'ok' } }));
            else { failed += 1; setPluginStates((s) => ({ ...s, [item.name]: { status: 'err', message: value?.result?.message || '' } })); }
          } catch (e) {
            failed += 1;
            setPluginStates((s) => ({ ...s, [item.name]: { status: 'err', message: e?.message || String(e) } }));
          }
        }
        setStages((s) => ({ ...s, plugins: failed ? 'fail' : 'done' }));
      }
      setDone(true);
      if (onChanged) onChanged();
    } catch (e) {
      setError(e?.message || String(e));
      setDone(true);
    } finally { setBusy(false); }
  };

  const h = React.createElement;
  const closeBtn = h('button', { type: 'button', className: 'ss-bkclose', 'aria-label': t('backupClose'), onClick: () => { if (!busy) onClose(); } },
    h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': 'true' },
      h('path', { d: 'M3 3l6 6M9 3l-6 6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' })));

  const backupPluginName = (item) => item?.titleZh || item?.titleEn || (typeof item?.title === 'string' ? item.title : '') || item?.name || '';
  const backupPluginLabel = (item) => {
    const title = backupPluginName(item);
    const name = String(item?.name || '');
    const withPkg = Boolean(name) && title !== name && !title.toLowerCase().includes(name.toLowerCase());
    const text = withPkg ? `${title}（${name}）` : title;
    return h(Tip, { text, overflowOnly: true, delay: 300, bubbleClass: 'ss-tip-name' },
      h('span', { className: 'pnamemain' }, title, withPkg ? h('span', { className: 'pkg' }, `（${name}）`) : null));
  };

  const checkbox = (key, label, hint, meta, disabled) => h('label', { className: 'ss-bkcheck' },
    h('input', { type: 'checkbox', checked: include[key], disabled: disabled || busy, onChange: (e) => setInclude((s) => ({ ...s, [key]: e.target.checked })) }),
    h('span', { className: 'ss-bkmain' }, label,
      hint ? h('span', { className: 'ss-bkmeta', style: { display: 'block', marginTop: 2 } }, hint) : null),
    meta ? h('span', { className: 'ss-bkcheckmeta' }, meta) : null);

  const stageRow = (label, status, meta) => h('div', { className: 'ss-bkstage' + (status ? ' ' + status : '') },
    h('span', { className: 'sicon' }, status === 'done' ? '✓' : status === 'fail' ? '!' : ''),
    h('span', null, label),
    h('span', { className: 'smeta' }, meta || ''));

  const restoreStarted = Boolean(stages);
  const failedPluginCount = Object.values(pluginStates).filter((value) => value.status === 'err').length;
  const keepText = (item) => (item.currentVersion ? t('backupKeep').replace('{v}', item.currentVersion) : t('backupKept'));
  const pluginStatusOf = (item) => {
    if (!restoreStarted) {
      return !item.installed ? t('backupInstall') : item.currentVersion === item.version ? t('backupAlready') : keepText(item);
    }
    const state = pluginStates[item.name]?.status || (item.installed ? 'keep' : 'pending');
    if (state === 'installing') return t('loading');
    if (state === 'ok') return t('backupInstalled');
    if (state === 'err') return t('backupInstallFailed').replace('{reason}', pluginStates[item.name]?.message || '');
    if (state === 'cancelled') return t('backupCancelled');
    if (state === 'keep') return keepText(item);
    return t('backupInstall');
  };
  const pluginStatusClass = (item) => {
    if (!restoreStarted) return '';
    const state = pluginStates[item.name]?.status;
    return state === 'ok' ? ' ok' : state === 'err' ? ' err' : '';
  };
  const installedNow = Object.values(pluginStates).filter((value) => value.status === 'ok').length;
  const failedNow = Object.values(pluginStates).filter((value) => value.status === 'err').length;
  const trashRestored = restoreResult
    ? (Number(restoreResult.trash?.added || 0) + Number(restoreResult.trash?.overwritten || 0) + Number(restoreResult.trash?.renamed || 0))
    : 0;
  const trashTotal = Number(info?.manifest?.contents?.trash?.count || 0);
  const mergedCount = Number(restoreResult?.notifications?.length || 0);
  const stageMetaFor = (name, status) => {
    if (status === 'running') {
      if (name === 'notifications') return t('backupStageMerging');
      if (name === 'plugins') return t('backupStageInstalling');
      return t('backupStageRunning');
    }
    if (status === 'skip') return t('backupStageSkipped');
    if (status === 'fail') return t('backupStageFailed');
    if (status !== 'done') return t('backupStageWaiting');
    if (name === 'settings') return t('backupStageDone');
    if (name === 'trash') return trashTotal > 0 ? `${trashRestored}/${trashTotal}` : t('backupStageDone');
    if (name === 'notifications') return mergedCount > 0 ? t('backupMergedCount').replace('{n}', String(mergedCount)) : t('backupStageDone');
    return (installedNow > 0 || failedNow > 0)
      ? (installedNow > 0 ? t('backupInstalledCount').replace('{n}', String(installedNow)) : '') + (failedNow > 0 ? t('backupFailedCount').replace('{n}', String(failedNow)) : '')
      : t('backupStageDone');
  };
  const stageStatuses = stages ? [stages.settings, stages.trash, stages.notifications, stages.plugins] : [];
  const progressPct = done ? 100 : stages
    ? Math.min(99, stageStatuses.filter((status) => status === 'done' || status === 'skip').length * 25 + (stageStatuses.includes('running') ? 12 : 0))
    : 0;

  const optionRow = (key, label, hint, meta, disabled) => h('label', { className: 'ss-bkoption' },
    h('input', { type: 'checkbox', checked: include[key], disabled: disabled || busy, onChange: (e) => setInclude((s) => ({ ...s, [key]: e.target.checked })) }),
    h('span', { className: 'ss-bkoptionlabel' }, label),
    hint ? h('span', { className: 'ss-bkoptionhint' }, hint) : null,
    meta ? h('span', { className: 'ss-bkoptionmeta' }, meta) : null);

  const exportPanel = h(React.Fragment, null,
    h('div', { className: 'ss-bkhead' }, h('div', null, h('h3', null, t('backupExportTitle')), h('p', null, introParts[0], h('span', { className: 'ss-bkfiletype' }, '.tar.gz'), introParts[1])), closeBtn),
    h('div', { className: 'ss-bkbody' },
      optionRow('settings', t('backupSettings'), t('backupSettingsHint'), h('span', { className: 'ss-bktag' }, t('backupMust')), true),
      optionRow('trash', t('backupTrash'), t('backupTrashHintLine'), t('backupTrashHint').replace('{n}', String(preview?.trash?.count ?? 0)).replace('{size}', fmtBytes(trashSize))),
      optionRow('notifications', t('backupNotifications'), t('backupNotificationsHintLine'), t('backupNotificationsHint').replace('{n}', String(noticeCount))),
      optionRow('plugins', t('backupPlugins'), t('backupPluginsHintLine'), t('backupPluginsHint').replace('{n}', String(preview?.plugins?.length ?? 0))),
      h('div', { className: 'ss-bkestimate' },
        h('div', { className: 'ss-bkestmain' }, t('backupEstimate').replace('{size}', estimate.toFixed(1) + ' MB')),
        h('div', { className: 'ss-bkesthint' }, t('backupEstimateHint'))),
      h('div', { className: 'ss-bkpath' },
        h('div', { className: 'ss-bkpathhead' },
          h('span', { className: 'ss-bkpathlabel' }, t('backupSaveDirLabel')),
          h('span', { className: 'ss-bkpathactions' },
            h('button', { type: 'button', className: 'ss-btn tiny', disabled: busy, onClick: () => setSaveDir(defaultDir) }, t('backupRestoreDefault')),
            h('button', { type: 'button', className: 'ss-btn tiny', disabled: busy, onClick: () => { if (!busy) void chooseDir(); } }, t('backupChange')))),
        h('div', { className: 'ss-bkpathvalue' }, effectiveDir ? `${effectiveDir.replace(/[\\/]+$/, '')}\\${backupName}` : backupName)),
      pathError ? h('div', { className: 'ss-bkwarn' }, pathError) : null,
      error ? h('div', { className: 'ss-bkwarn' }, error) : null),
    h('div', { className: 'ss-bkfoot' },
      h('button', { type: 'button', className: 'ss-btn', onClick: () => { if (!busy) onClose(); } }, t('cancel')),
      h('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: doExport }, busy ? t('loading') : t('backupExportSave'))));

  const listPanel = h(React.Fragment, null,
    h('input', { ref: fileInputRef, type: 'file', accept: '.tar.gz,.tgz,application/gzip', style: { display: 'none' }, onChange: onFilePicked }),
    h('div', { className: 'ss-bkhead' }, h('div', null, h('h3', null, t('backupRestoreTitle')), h('p', null, t('backupRestoreIntro'))), closeBtn),
    h('div', { className: 'ss-bkbody' },
      h('div', { className: 'ss-bkselectcard' },
        h('div', { className: 'ss-bkgroup' }, t('backupSelect')),
        list.length === 0 ? h('div', { className: 'ss-bkempty' }, t('backupEmpty')) : h('div', { className: 'ss-bklist' }, list.map((item) => h('div', { key: item.name, className: 'ss-bkrow' + (selected === item.name ? ' on' : ''), onClick: () => { if (!busy) setSelected(item.name); }, onDoubleClick: () => { if (!busy) void pick(item.name); } },
          h('div', { className: 'ss-bkname' }, item.name, h('div', { className: 'ss-bkrowmeta' }, fmtBytes(item.size) + ' · ' + new Date(item.mtime).toLocaleString())),
          h('button', { type: 'button', className: 'ss-bkdel', disabled: busy, 'aria-label': t('backupDeleteAria').replace('{name}', item.name), title: t('backupDelete'), onClick: (event) => { event.stopPropagation(); if (busy) return; if (deleteTarget && deleteTarget.name === item.name) { closeDelete(); return; } setDeletePos(null); setDeleteAnchor(event.currentTarget); setDeleteTarget(item); } },
            h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
              h('path', { d: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))),
          h('span', { className: 'ss-bkpick' })))),
        h('div', { className: 'ss-bkpickerfoot' },
          h('div', null, t('backupListHint').replace('{n}', String(list.length))),
          h('span', { className: 'ss-link', onClick: () => { if (!busy) void chooseOtherFile(); } }, t('backupFromOther')))),
      error ? h('div', { className: 'ss-bkwarn' }, error) : null),
    h('div', { className: 'ss-bkfoot' },
      h('button', { type: 'button', className: 'ss-btn', onClick: () => { if (!busy) onClose(); } }, t('cancel')),
      h('button', { type: 'button', className: 'ss-btn primary', disabled: busy || !selected, onClick: () => { if (selected) void pick(selected); } }, t('backupOk'))));

  const previewPanel = h(React.Fragment, null,
    h('div', { className: 'ss-bkhead' }, h('div', null, h('h3', null, t('backupRestoreTitle')), h('p', null, t('backupRestoreIntro'))), closeBtn),
    h('div', { className: 'ss-bkbody' },
      h('dl', { className: 'ss-bkkv' },
        h('dt', null, t('backupFileLabel')), h('dd', { className: 'ss-bkfile' }, h('span', null, info?.name || ''), h('span', { className: 'ss-link', onClick: () => { if (!busy) setPanel('list'); } }, t('backupReselect'))),
        h('dt', null, t('backupInfo')), h('dd', null, fmtBytes(info?.size || 0), ' ', h('span', { className: 'ss-bktag' }, t('backupCheckOk')), ' · ', info?.manifest?.createdAt ? new Date(info.manifest.createdAt).toLocaleString() : ''),
        h('dt', null, t('backupSource')), h('dd', null, t('backupSourceValue').replace('{v}', info?.manifest?.pluginVersion || '').replace('{host}', info?.manifest?.dshVersion || ''))),
      h('div', { className: 'ss-bkrule' }),
      h('div', { className: 'ss-bkgroup' }, t('backupContents')),
      checkbox('settings', t('backupSettings'), null, t('backupSettingsMeta'), !info?.manifest),
      checkbox('trash', t('backupTrash'), null, info?.manifest?.contents?.trash ? t('backupTrashHint').replace('{n}', String(info.manifest.contents.trash.count)).replace('{size}', fmtBytes(info.manifest.contents.trash.size)) : null, !info?.manifest?.contents?.trash),
      checkbox('notifications', t('backupNotifications'), null, info?.notificationCount ? t('backupNotificationsMeta') : null, !info?.notificationCount),
      h('div', { className: 'ss-bkrule' }),
      h('div', { className: 'ss-bkgroup ss-bkconflictrow' }, h('span', null, t('backupConflict')), h('div', { className: 'ss-bkradios' }, [['skip', t('backupSkip')], ['overwrite', t('backupOverwrite')], ['rename', t('backupRename')]].map(([id, label]) => h('label', { key: id, className: 'ss-bkradio' }, h('input', { type: 'radio', name: 'ss-bk-conflict', checked: conflict === id, disabled: busy, onChange: () => setConflict(id) }), label)))),
      h('div', { className: 'ss-bkmeta ss-bkconflicthint' }, t('backupConflictHint')),
      info?.plugins?.length ? h(React.Fragment, null,
        h('div', { className: 'ss-bkrule' }),
        h('div', { className: 'ss-bkgroup' }, h('span', null, t('backupPluginsTitle')), h('button', { type: 'button', className: 'ss-btn tiny', onClick: copyInstallCommands }, installCopied ? t('backupCopied') : t('backupCopyInstall'))),
        h('div', { className: 'ss-bkmeta ss-bkpluginshint' }, t('backupPluginsHint2')),
        h('div', { className: 'ss-bkplugins' }, info.plugins.map((item) => h('div', { key: item.name, className: 'ss-bkplugin' },
          h('div', { className: 'pnamecell' }, backupPluginLabel(item)),
          h('span', { className: 'pver' }, item.version || ''),
          h('span', { className: 'pstate' + (item.enabled ? '' : ' off') }, item.enabled ? t('tagEnabled') : t('tagDisabled')),
          h('span', { className: 'pstatus' + pluginStatusClass(item) }, pluginStatusOf(item)))))) : null,
      restoreStarted ? h('div', { className: 'ss-bkprogress' },
        h('div', { className: 'ss-bkprogresshead' },
          h('span', null, t('backupProgress')),
          h('span', { className: 'ss-bkprogressmeta' },
            done
              ? (error ? t('backupInterrupted') : h(React.Fragment, null, t('backupDataRestored'), failedPluginCount ? h('span', { className: 'bad' }, t('backupFailedCount').replace('{n}', String(failedPluginCount))) : null))
              : t('backupInProgress'))),
        stageRow(t('backupStageSettings'), stages.settings, stageMetaFor('settings', stages.settings)),
        stageRow(t('backupStageTrash'), stages.trash, stageMetaFor('trash', stages.trash)),
        stageRow(t('backupStageNotifications'), stages.notifications, stageMetaFor('notifications', stages.notifications)),
        stageRow(t('backupStagePlugins'), stages.plugins, stageMetaFor('plugins', stages.plugins)),
        h('div', { className: 'ss-bkprogressbar' }, h('i', { style: { width: progressPct + '%' } })),
        stages.plugins === 'running' && !cancelRef.current ? h('div', { className: 'ss-bkprogressactions' }, h('button', { type: 'button', className: 'ss-btn tiny', onClick: () => { cancelRef.current = true; } }, t('backupCancelRemaining'))) : null) : null,
      h('div', { className: 'ss-bkwarn' }, t('backupWarn')),
      error ? h('div', { className: 'ss-bkwarn' }, error) : null),
    h('div', { className: 'ss-bkfoot' },
      !restoreStarted ? h(React.Fragment, null,
        h('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => setPanel('list') }, t('backupBack')),
        h('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: runRestore }, busy ? t('loading') : t('backupStart')))
      : done ? h(React.Fragment, null,
        h('button', { type: 'button', className: 'ss-btn', onClick: onClose }, t('backupClose')),
        h('button', { type: 'button', className: 'ss-btn primary', onClick: onClose }, t('backupDone')))
      : h(React.Fragment, null,
        h('button', { type: 'button', className: 'ss-btn primary', disabled: true }, t('backupInProgress')))));

  const body = panel === 'export' ? exportPanel : panel === 'list' ? listPanel : previewPanel;
  const deleteBubble = deleteTarget ? h('div', { ref: deletePopRef, className: 'ss-bkdeletepop' + (deletePos?.side === 'bottom' ? ' bottom' : ''), style: { left: deletePos?.left ?? 0, top: deletePos?.top ?? 0, visibility: deletePos ? 'visible' : 'hidden' }, role: 'dialog', 'aria-modal': 'false', 'aria-label': t('backupDeleteTitle') },
    h('div', { className: 'ss-bkdeletepoptitle' }, t('backupDeleteTitle')),
    h('div', { className: 'ss-bkdeletepopname' }, deleteTarget.name),
    h('div', { className: 'ss-bkdeletepophint' }, t('backupDeleteHint')),
    h('div', { className: 'ss-bkdeletepopactions' },
      h('button', { ref: deleteCancelRef, type: 'button', className: 'ss-btn', onClick: closeDelete }, t('cancel')),
      h('button', { type: 'button', className: 'ss-btn danger', disabled: deleting, onClick: () => void deleteBackup() }, deleting ? t('loading') : t('backupDelete')))) : null;
  return h('div', { className: 'ss-overlay', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose(); } }, h('div', { className: 'ss-bkmodal' }, body, deleteBubble));
}

function SettingsPage(props) {
  const { t, bridge, pickDirectory } = props;
  const [boot, setBoot] = React.useState(() => settingsBootstrapCache || readBootstrapCache());
  const [error, setError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState(null);
  const [confirm, setConfirm] = React.useState(null);
  const [settingsDraft, setSettingsDraft] = React.useState(null);
  const [trashDraft, setTrashDraft] = React.useState(null);
  const [backupInfo, setBackupInfo] = React.useState(null);
  const [backupOpen, setBackupOpen] = React.useState(null);
  const [backupTick, setBackupTick] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const value = await bridge.api('backupPreview', {});
        if (alive) setBackupInfo(value);
      } catch {
        /* backup preview is optional */
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [backupTick]);

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const value = await bridge.api('settingsBootstrap', {});
        if (alive) {
          settingsBootstrapCache = value;
          setBoot(value);
          setError(null);
        }
      } catch {
        try {
          const value = await loadBootstrap(bridge, {});
          if (alive) {
            settingsBootstrapCache = value;
            setBoot(value);
            setError(null);
          }
        } catch (loadError) {
          if (alive) setError(loadError?.message || String(loadError));
        }
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const settings = {
    ...(boot?.state?.settings ?? { deleteMode: 'trash', confirmPurge: true }),
    ...(settingsDraft ?? {}),
  };
  const deleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const rowPreviewPref = settings.rowPreview ?? { enabled: true, delay: 400 };
  const hidden = new Set(boot?.state?.hiddenPanels ?? []);
  const paths = boot?.paths ?? {};
  const version = boot?.version ?? '0.4.2';
  const trash = Array.isArray(trashDraft) ? trashDraft : (Array.isArray(boot?.trash) ? boot.trash : []);
  const trashCount = trash.length;

  const call = async (work, message, target) => {
    try {
      const value = await work();
      if (message) {
        if (target) showActionNote(target, message, false);
        else setToast({ text: message });
      }
      return value;
    } catch (callError) {
      const text = callError?.message || String(callError);
      if (target) showActionNote(target, text, true);
      else setToast({ text });
      return null;
    }
  };

  const applyServerState = (value) => {
    if (!value || !value.state) return;
    setBoot((previous) => {
      const next = previous ? { ...previous, state: value.state } : previous;
      if (next) settingsBootstrapCache = next;
      return next;
    });
  };

  const saveSettings = async (patch) => {
    const previous = settingsDraft;
    // 先本地生效，避免受控开关/单选在接口返回前回弹造成闪烁；失败再回滚。
    setSettingsDraft((current) => ({ ...(current ?? {}), ...patch }));
    try {
      await bridge.api('saveSettings', { settings: patch });
      publishSettingsPatch(patch);
    } catch (callError) {
      setSettingsDraft(previous);
      setToast({ text: callError?.message || String(callError) });
    }
  };

  const setConfirmPurge = (value) => saveSettings({ confirmPurge: value });

  const exportFormatOptions = [
    { id: 'md', labelKey: 'exportFormatMd' },
    { id: 'txt', labelKey: 'exportFormatTxt' },
    { id: 'html', labelKey: 'exportFormatHtml' },
    { id: 'jsonl', labelKey: 'exportFormatJsonl' },
    { id: 'zstd', labelKey: 'exportFormatZstd' },
  ];
  const setDefaultExportFormat = (format) => saveSettings({ defaultExportFormat: format });

  const clearTranslations = (event) =>
    call(async () => {
      await bridge.api('clearTranslationCache', {});
    }, t('translationCacheCleared'), event && event.currentTarget);

  const openDataDirectory = (event) =>
    call(async () => {
      const value = await bridge.api('openWorkspacePath', { path: paths.dataDir });
      if (!value || value.opened !== true) throw new Error(t('openDataDirFailed'));
    }, undefined, event && event.currentTarget);

  const setEntryVisible = (visible) =>
    call(async () => {
      const next = new Set(hidden);
      if (visible) next.delete(PANEL_ID);
      else next.add(PANEL_ID);
      const value = await bridge.api('setHiddenPanels', { hiddenPanels: [...next] });
      bridge.applyHide([...next], bridge.listPanels());
      applyServerState(value);
    });

  const [qjKeys, setQjKeys] = React.useState(() => (typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : []));
  React.useEffect(() => {
    if (typeof bridge?.subscribeShortcutKeys !== 'function') return undefined;
    return bridge.subscribeShortcutKeys((keys) => setQjKeys(Array.isArray(keys) ? keys : []));
  }, []);
  const [recordingShortcut, setRecordingShortcut] = React.useState(false);
  const [shortcutCleared, setShortcutCleared] = React.useState(false);
  const refreshShortcutKeys = () => {
    if (typeof bridge?.shortcutKeys !== 'function') return;
    const next = bridge.shortcutKeys();
    setQjKeys(Array.isArray(next) ? next : []);
  };
  const stopShortcutRecording = () => {
    setRecordingShortcut(false);
    if (typeof bridge?.setShortcutRecording === 'function') void bridge.setShortcutRecording(false);
  };
  // 快捷键保存/清除/重置与「恢复默认设置」「清除翻译缓存」使用同一套顶部提示。
  const settingsNotice = (text, error) => {
    const root = typeof document === 'undefined' ? null : document.querySelector('.ss-settings');
    showActionNote(root, text, error === true);
  };
  React.useEffect(() => {
    if (!recordingShortcut) return undefined;
    if (typeof bridge?.setShortcutRecording === 'function') void bridge.setShortcutRecording(true);
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        stopShortcutRecording();
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const binding = shortcutBindingFromEvent(
        event,
        typeof bridge?.shortcutPlatform === 'function' ? bridge.shortcutPlatform() : 'windows',
      );
      if (!binding) {
        setToast({ text: t('shortcutRecordModifier') });
        return;
      }
      const info = typeof bridge?.describeShortcut === 'function' ? bridge.describeShortcut(binding) : null;
      if (!info || info.issue) {
        setToast({ text: t('shortcutRecordInvalid').replace('{reason}', String(info?.issue ?? 'invalid')) });
        return;
      }
      if (Array.isArray(info.conflicts) && info.conflicts.length > 0) {
        setToast({ text: t('shortcutRecordConflict').replace('{names}', info.conflicts.join('、')) });
        return;
      }
      if (typeof bridge?.saveShortcut !== 'function') {
        setToast({ text: t('shortcutSaveFailed').replace('{message}', 'unsupported') });
        stopShortcutRecording();
        return;
      }
      void bridge.saveShortcut(binding).then(
        () => {
          stopShortcutRecording();
          setShortcutCleared(false);
          refreshShortcutKeys();
          settingsNotice(t('shortcutSaved'));
        },
        (error) => {
          stopShortcutRecording();
          settingsNotice(t('shortcutSaveFailed').replace('{message}', String(error?.message ?? error)), true);
        },
      );
    };
    window.addEventListener('keydown', onKey, true);
    const onPointerDown = (event) => {
      const target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('.ss-kbdbtn')) return;
      stopShortcutRecording();
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onPointerDown, true);
      if (typeof bridge?.setShortcutRecording === 'function') void bridge.setShortcutRecording(false);
    };
  }, [recordingShortcut]);
  const clearShortcut = () => {
    if (recordingShortcut || busy || typeof bridge?.saveShortcut !== 'function') return;
    void bridge.saveShortcut(null).then(
      () => {
        setShortcutCleared(true);
        refreshShortcutKeys();
        settingsNotice(t('shortcutCleared'));
      },
      (error) => settingsNotice(t('shortcutSaveFailed').replace('{message}', String(error?.message ?? error)), true),
    );
  };
  const resetShortcutDefault = () => {
    if (busy || typeof bridge?.resetShortcut !== 'function') return;
    stopShortcutRecording();
    void bridge.resetShortcut().then(
      () => {
        setShortcutCleared(false);
        refreshShortcutKeys();
        setTimeout(refreshShortcutKeys, 120);
        settingsNotice(t('shortcutResetDone'));
      },
      (error) => settingsNotice(t('shortcutSaveFailed').replace('{message}', String(error?.message ?? error)), true),
    );
  };

  const resetSettings = (event) =>
    call(async () => {
      const value = await bridge.api('resetSettings', {});
      setSettingsDraft(null);
      applyServerState(value);
    }, t('resetSettingsDone'), event && event.currentTarget);

  const resetPanels = (event) =>
    call(async () => {
      const value = await bridge.api('resetPanels', {});
      bridge.applyHide([], bridge.listPanels());
      applyServerState(value);
    }, t('panelsSaved'), event && event.currentTarget);

  const emptyTrashNow = (event) => {
    if (busy || trash.length === 0) return;
    const target = event && event.currentTarget;
    const size = trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);
    const workspaceNames = [...new Set(trash.map((entry) => entry.workspaceTitle || entry.workspaceId || '').filter(Boolean))];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(React.createElement('div', null, t('deleteWorkspaces').replace('{names}', workspaceNames.join('、'))));
    }
    const items = trash
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((entry) => ({
        key: entry.sessionId,
        title: entry.title || entry.sessionId,
        meta: fmtBytes(Number(entry.sizeBytes) || 0),
      }));
    const runEmpty = async () => {
      setBusy(true);
      try {
        const result = await bridge.api('emptyTrash', {});
        const errors = result?.errors ?? [];
        if (errors.length > 0) {
          const done = (result?.done ?? []).length;
          showActionNote(
            target,
            t('purgePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)),
            true,
          );
        } else {
          showActionNote(target, t('trashEmptied'), false);
        }
        const doneIds = new Set((result?.done ?? []).map((item) => item.sessionId));
        setTrashDraft((current) => (current ?? trash).filter((entry) => !doneIds.has(entry.sessionId)));
      } catch (callError) {
        showActionNote(target, callError?.message || String(callError), true);
      } finally {
        setBusy(false);
      }
    };
    if (!settings.confirmPurge) {
      void runEmpty();
      return;
    }
    setConfirm({
      title: t('confirmEmptyTitle'),
      icon: TrashIcon,
      body: t('confirmEmptyBody').replace('{n}', String(trash.length)).replace('{size}', fmtBytes(size)),
      details,
      items,
      danger: true,
      onConfirm: () => {
        setConfirm(null);
        void runEmpty();
      },
    });
  };

  const field = (label, hint, control) =>
    React.createElement(
      'div',
      { className: 'ss-field' },
      React.createElement('div', { className: 'ss-fieldlabel' }, label, hint ? React.createElement('small', null, hint) : null),
      control,
    );

  if (error && !boot) {
    return React.createElement(
      'div',
      { className: 'ss-root ss-settings' },
      React.createElement(
        'div',
        { className: 'ss-page ss-fade' },
        React.createElement('div', { className: 'ss-error' }, t('loadFailed').replace('{msg}', error)),
      ),
    );
  }

  return React.createElement(
    'div',
    { className: 'ss-root ss-settings' },
    React.createElement(
      'div',
      { className: 'ss-page ss-fade' },
      React.createElement(
        'div',
        { className: 'ss-settingshead' },
        React.createElement('h2', { className: 'ss-title' }, t('settingsTitle')),
      ),
      !boot
        ? React.createElement('div', { className: 'ss-empty' }, t('loading'))
        : React.createElement(
            'div',
            null,
            field(
              iconLabel(React.createElement(TrashIcon), t('defaultDeleteMode')),
              t('deleteModeHint'),
              React.createElement(
                'div',
                { className: 'ss-radios' },
                [
                  { id: 'trash', label: t('modeTrash') },
                  { id: 'delete', label: t('modeDelete') },
                ].map((option) =>
                  React.createElement(
                    'label',
                    { className: 'ss-radio', key: option.id },
                    React.createElement('input', {
                      type: 'radio',
                      name: 'ss-delete-mode',
                      checked: deleteMode === option.id,
                      disabled: busy,
                      onChange: () => saveSettings({ deleteMode: option.id }),
                    }),
                    option.label,
                  ),
                ),
              ),
            ),
            field(
              iconLabel(React.createElement(ShieldIcon), t('confirmPurgeLabel')),
              t('confirmPurgeHint'),
              React.createElement(Switch, {
                checked: settings.confirmPurge !== false,
                label: t('confirmPurgeLabel'),
                disabled: busy,
                onChange: (value) => setConfirmPurge(value),
              }),
            ),
            React.createElement(
              'div',
              { className: 'ss-previewmodule' },
              field(
                iconLabel(React.createElement(EyeIcon), t('rowPreviewEnabled')),
                t('rowPreviewEnabledHint'),
                React.createElement(Switch, {
                  checked: rowPreviewPref.enabled !== false,
                  label: t('rowPreviewEnabled'),
                  disabled: busy,
                  onChange: (value) => saveSettings({ rowPreview: { ...rowPreviewPref, enabled: value } }),
                }),
              ),
              rowPreviewPref.enabled !== false
                ? React.createElement(
                    'div',
                    { className: 'ss-field ss-previewdelay' },
                    React.createElement(
                      'div',
                      { className: 'ss-fieldlabel' },
                      t('rowPreviewDelay'),
                      React.createElement('small', null, t('rowPreviewDelayHint')),
                    ),
                    React.createElement(
                      'div',
                      { className: 'ss-radios ss-radiosrow' },
                      [300, 400, 600, 800].map((ms) =>
                        React.createElement(
                          'label',
                          { className: 'ss-radio', key: ms },
                          React.createElement('input', {
                            type: 'radio',
                            name: 'ss-row-preview-delay',
                            checked: rowPreviewPref.delay === ms,
                            disabled: busy,
                            onChange: () => saveSettings({ rowPreview: { ...rowPreviewPref, delay: ms } }),
                          }),
                          t('rowPreviewDelayValue').replace('{ms}', String(ms)),
                        ),
                      ),
                    ),
                  )
                : null,
            ),
            field(
              iconLabel(React.createElement(KeyboardIcon), t('shortcutTitle')),
              t('shortcutHint'),
              React.createElement(
                'span',
                { className: `ss-kbdrow${shortcutCleared ? ' is-cleared' : ''}` },
                React.createElement(
                  'span',
                  {
                    role: 'button',
                    tabIndex: 0,
                    className: `ss-kbdbtn${recordingShortcut ? ' recording' : ''}`,
                    title: qjKeys.length > 0 ? '' : (typeof bridge?.shortcutError === 'function' ? bridge.shortcutError() : ''),
                    onClick: () => {
                      if (recordingShortcut) return;
                      setRecordingShortcut(true);
                    },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        if (!recordingShortcut) setRecordingShortcut(true);
                      }
                    },
                  },
                  React.createElement(
                    'span',
                    { className: 'ss-kbdtext' },
                    recordingShortcut
                      ? t('shortcutRecording')
                      : (qjKeys.length > 0 ? formatShortcutKeys(qjKeys) : t('shortcutEmptyText')),
                  ),
                  !recordingShortcut && qjKeys.length > 0
                    ? React.createElement(
                        'button',
                        {
                          type: 'button',
                          className: 'ss-kbdclear',
                          'aria-label': t('shortcutClear'),
                          title: t('shortcutClear'),
                          onClick: (event) => {
                            event.stopPropagation();
                            clearShortcut();
                          },
                        },
                        '×',
                      )
                    : null,
                ),
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: `ss-btn ghost ss-kbdreset${shortcutCleared ? ' is-on' : ''}`,
                    disabled: !shortcutCleared,
                    'aria-hidden': !shortcutCleared,
                    onClick: resetShortcutDefault,
                  },
                  t('shortcutReset'),
                ),
              ),
            ),
            field(
              iconLabel(React.createElement(SidebarIcon), t('entryVisible')),
              t('entryVisibleHint'),
              React.createElement(Switch, {
                checked: !hidden.has(PANEL_ID),
                label: t('entryVisible'),
                disabled: busy,
                onChange: (value) => setEntryVisible(value),
              }),
            ),
            field(
              iconLabel(React.createElement(ExportFileIcon), t('exportDefaultFormat')),
              t('exportDefaultFormatHint'),
              React.createElement(
                'div',
                { className: 'ss-radios' },
                exportFormatOptions.map((option) =>
                  React.createElement(
                    'label',
                    { className: 'ss-radio', key: option.id },
                    React.createElement('input', {
                      type: 'radio',
                      name: 'ss-export-format',
                      checked: settings.defaultExportFormat === option.id,
                      disabled: busy,
                      onChange: () => setDefaultExportFormat(option.id),
                    }),
                    t(option.labelKey),
                  ),
                ),
              ),
            ),
            field(
              iconLabel(React.createElement(EraserIcon), t('clearTranslationCache')),
              t('clearTranslationCacheHint'),
              React.createElement(
                'button',
                { type: 'button', className: 'ss-btn', disabled: busy, onClick: clearTranslations },
                t('clearTranslationCache'),
              ),
            ),
            field(
              iconLabel(React.createElement(FolderIcon), t('openDataDir')),
              t('openDataDirHint'),
              React.createElement(
                'button',
                { type: 'button', className: 'ss-btn', disabled: busy || !paths.dataDir, onClick: openDataDirectory },
                t('openDataDir'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'ss-backupcard' },
              React.createElement(
                'div',
                { className: 'ss-bkcardhead' },
                React.createElement('h4', null, t('backupTitle')),
                React.createElement(
                  'div',
                  { className: 'ss-bkcardmeta' },
                  React.createElement('span', { className: 'ss-bkchip' }, '.tar.gz'),
                  React.createElement('span', null, t('backupCardMeta')),
                ),
              ),
              React.createElement('div', { className: 'ss-bkhint' }, t('backupHint')),
              React.createElement(
                'div',
                { className: 'ss-bkactions' },
                React.createElement('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: () => setBackupOpen('export') }, t('backupExportButton')),
                React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => setBackupOpen('restore') }, t('backupRestore')),
              ),
              backupInfo?.lastBackup
                ? React.createElement(
                    'div',
                    { className: 'ss-bkbar ok' },
                    React.createElement('span', { className: 'ss-bkdotline' }),
                    React.createElement('span', null, t('backupLast').replace('{time}', new Date(backupInfo.lastBackup.mtime).toLocaleString()).replace('{size}', fmtBytes(backupInfo.lastBackup.size))),
                    React.createElement('span', { className: 'ss-link', onClick: (event) => {
                      const dir = backupInfo?.backupDir || (paths.dataDir ? paths.dataDir + '\\backups' : '');
                      if (!dir) return;
                      bridge.api('openWorkspacePath', { path: dir }).catch(() => {});
                    } }, t('backupOpenFolder')),
                  )
                : React.createElement(
                    'div',
                    { className: 'ss-bkbar warn' },
                    React.createElement('span', { className: 'ss-bkdotline' }),
                    React.createElement('span', null, t('backupNever')),
                    React.createElement('span', { className: 'ss-link', onClick: () => setBackupOpen('export') }, t('backupExportNow')),
                  ),
              backupOpen ? React.createElement(BackupDialog, {
                t, bridge, pickDirectory, mode: backupOpen, preview: backupInfo,
                fallbackDir: paths.dataDir ? paths.dataDir + '\\backups' : '',
                onClose: () => setBackupOpen(null),
                onChanged: () => {
                  setBackupTick((value) => value + 1);
                  setSettingsDraft(null);
                  setTrashDraft(null);
                  bridge.api('bootstrap', {}).then((value) => setBoot(value)).catch(() => {});
                },
              }) : null,
            ),
            field(
              iconLabel(React.createElement(TrashIcon), t('tabTrash')),
              trashCount > 0 ? t('trashHint') : t('emptyTrashDisabled'),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-btn',
                  disabled: busy || trashCount === 0,
                  onClick: emptyTrashNow,
                },
                trashCount > 0 ? `${t('emptyTrash')} (${trashCount})` : t('emptyTrash'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'ss-toolbar', style: { marginTop: 18 } },
              React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: resetSettings }, t('resetSettings')),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-btn',
                  disabled: busy || hidden.size === 0,
                  onClick: resetPanels,
                  style: { marginLeft: 'auto' },
                  title: t(hidden.size === 0 ? 'resetPanelsAllShown' : 'resetPanelsHint'),
                },
                t('resetPanels'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'ss-card', style: { marginTop: 20 } },
              React.createElement('h4', null, t('about')),
              React.createElement('div', { className: 'ss-kpis', style: { marginBottom: 8 } }, t('version').replace('{v}', String(version))),
            ),
          ),
      confirm
        ? React.createElement(ConfirmDialog, {
            t,
            title: confirm.title,
            body: confirm.body,
            details: confirm.details,
            items: confirm.items ?? null,
            preview: confirm.preview,
            danger: confirm.danger === true,
            icon: confirm.icon ?? null,
            confirmLabel: confirm.confirmLabel,
            onCancel: () => setConfirm(null),
            onConfirm: confirm.onConfirm,
          })
        : null,
      toast ? React.createElement(Toast, { text: toast.text }) : null,
    ),
  );
}

/* --------------------------------------------------------------- apply */

function apply(ctx) {
  migrateLegacyStorage();
  const t = ctx.locale.bind(NS);
  ctx.effect(() => ctx.locale.register(NS, DICT), 'dsh-keeper: dictionaries');
  ctx.effect(() => {
    if (typeof window === 'undefined') return undefined;
    const write = (kind, value) => {
      try {
        const text = value && value.stack ? value.stack : typeof value === 'string' ? value : JSON.stringify(value);
        void bridge.api('debugLog', { message: `client-${kind}: ${String(text).slice(0, 1800)}` });
      } catch (error) {
        /* ignore */
      }
    };
    const onError = (event) => write('error', event.error || event.message);
    const onRejection = (event) => write('rejection', event.reason);
    const origError = console.error;
    console.error = (...args) => {
      try {
        write('console', args.map((arg) => (arg && arg.stack) || String(arg)).join(' '));
      } finally {
        origError.apply(console, args);
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      console.error = origError;
    };
  }, 'dsh-keeper: client error log');

  ctx.effect(
    () => {
      const style = document.createElement('style');
      style.id = 'dsh-keeper-style';
      style.textContent = CSS;
      document.head.appendChild(style);
      return () => style.remove();
    },
    'dsh-keeper: styles',
  );

  const hideStyle = document.createElement('style');
  hideStyle.id = 'dsh-keeper-hide';
  document.head.appendChild(hideStyle);
  ctx.effect(
    () => () => {
      hideStyle.remove();
    },
    'dsh-keeper: hide styles',
  );

  // The settings nav glyph is slot content now: `settings.section.icon` is a
  // keyed-by-section-id list owned by the settings shell (DSH >= 0.2.2), which
  // renders the matching registration in place of its generic gear fallback.

  const setHideRules = (rules) => {
    hideStyle.textContent = [...new Set((rules ?? []).filter(Boolean))].join('\n');
  };

  const rowRule = (selector, label) =>
    `${selector}[aria-label="${cssAttr(label)}"]{display:none!important}`;

  // Other plugins may also register rows into the More menu. Their rows are not
  // ours to toggle, so an auto-hidden More would bury them too.
  const hasForeignMoreRows = () => {
    try {
      if (!ctx.slots || typeof ctx.slots.entriesOfSlot !== 'function') return false;
      const entries = ctx.slots.entriesOfSlot('sidebar.panellist.actions') ?? [];
      return entries.some((entry) => {
        const options = entry && typeof entry === 'object' && entry.options ? entry.options : entry;
        const id = String(options?.id ?? '');
        return id !== '' && id !== 'entry-customization';
      });
    } catch {
      return false;
    }
  };

  const registerMoreMenuRowMarkers = () => {
    const labelsFor = () => ({
      browse: [t('moreBrowse'), 'Browse other plugins', '浏览更多插件'],
      create: [t('moreCreate'), 'Create your plugin', '创建你的插件'],
    });
    const norm = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    let frame = 0;
    const sync = () => {
      frame = 0;
      const labels = labelsFor();
      const nodes = document.querySelectorAll(
        '[class*="moreMenu"] button, [class*="moreMenu"] [role="menuitem"]',
      );
      nodes.forEach((node) => {
        const text = norm(node.textContent);
        let row = '';
        if (labels.browse.some((label) => text.includes(norm(label)))) row = 'browse';
        else if (labels.create.some((label) => text.includes(norm(label)))) row = 'create';
        if (row) node.setAttribute(MORE_ROW_MARKER, row);
        else node.removeAttribute(MORE_ROW_MARKER);
      });
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(sync);
    };
    sync();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const offLocale = typeof ctx.locale.subscribe === 'function' ? ctx.locale.subscribe(schedule) : () => {};
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      try {
        offLocale();
      } catch {
        /* ignore */
      }
      document.querySelectorAll(`[${MORE_ROW_MARKER}]`).forEach((el) => el.removeAttribute(MORE_ROW_MARKER));
    };
  };
  ctx.effect(() => registerMoreMenuRowMarkers(), 'dsh-keeper: more menu row markers');

  // Some controls still carry the native `title` attribute (tags, switches,
  // disabled buttons). Replace the browser popup with the same bubble, the same
  // TIP_DELAY and the same geometry the React Tip component uses.
  const registerNativeTitleTips = () => {
    if (typeof document === 'undefined' || !document.body) return () => {};
    const bubble = document.createElement('div');
    bubble.className = 'ss-tip';
    bubble.setAttribute('role', 'tooltip');
    bubble.setAttribute('data-side', 'top');
    bubble.style.visibility = 'hidden';
    document.body.appendChild(bubble);
    let active = null;
    let frame = 0;
    let timer = 0;
    let shown = false;

    const restore = () => {
      if (!active) return;
      const saved = active.getAttribute('data-ss-saved-title');
      if (saved !== null) {
        active.setAttribute('title', saved);
        active.removeAttribute('data-ss-saved-title');
      }
    };
    const hide = () => {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      bubble.style.visibility = 'hidden';
      bubble.textContent = '';
      shown = false;
      restore();
      active = null;
    };
    const place = () => {
      frame = 0;
      if (!shown || !active || !bubble.textContent) return;
      const layout = computeTipLayout(active.getBoundingClientRect(), bubble);
      bubble.setAttribute('data-side', layout.side);
      bubble.style.left = `${layout.left}px`;
      bubble.style.top = `${layout.top}px`;
      bubble.style.visibility = 'visible';
    };
    const schedule = () => {
      if (!shown || frame) return;
      frame = requestAnimationFrame(place);
    };
    const closestTitle = (target) => (target && typeof target.closest === 'function' ? target.closest('[title]') : null);
    const arm = (node) => {
      const text = node.getAttribute('title');
      if (!text) return;
      active = node;
      node.setAttribute('data-ss-saved-title', text);
      node.removeAttribute('title');
      bubble.textContent = text;
      shown = false;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = 0;
        shown = true;
        place();
      }, TIP_DELAY);
    };
    const over = (event) => {
      const node = closestTitle(event.target);
      if (!node || node.closest('[data-tip]') || !node.closest('.ss-root')) return;
      if (node === active) return;
      hide();
      arm(node);
    };
    const out = (event) => {
      if (!active) return;
      if (event.relatedTarget && typeof active.contains === 'function' && active.contains(event.relatedTarget)) return;
      hide();
    };
    const onfocus = (event) => {
      const node = closestTitle(event.target);
      if (!node || node.closest('[data-tip]') || !node.closest('.ss-root')) return;
      hide();
      arm(node);
    };
    document.addEventListener('mouseover', over, true);
    document.addEventListener('mouseout', out, true);
    document.addEventListener('focusin', onfocus, true);
    document.addEventListener('focusout', out, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseover', over, true);
      document.removeEventListener('mouseout', out, true);
      document.removeEventListener('focusin', onfocus, true);
      document.removeEventListener('focusout', out, true);
      window.removeEventListener('scroll', hide, true);
      if (frame) cancelAnimationFrame(frame);
      hide();
      bubble.remove();
    };
  };
  ctx.effect(() => registerNativeTitleTips(), 'dsh-keeper: native title tooltips');

  const getLocaleId = () => {
    try {
      const snapshot = ctx.locale.getSnapshot();
      const id =
        snapshot?.active ??
        snapshot?.id ??
        snapshot?.locale ??
        snapshot?.lang ??
        snapshot?.language;
      if (typeof id === 'string' && id) return id;
    } catch {
      /* fall through */
    }
    try {
      const locale = typeof ctx.locale.getLocale === 'function' ? ctx.locale.getLocale() : null;
      const id = typeof locale === 'string' ? locale : locale?.active;
      if (typeof id === 'string' && id) return id;
    } catch {
      /* fall through */
    }
    return 'en';
  };

  const listPanels = () => {
    let entries = [];
    try {
      if (ctx.slots && typeof ctx.slots.entriesOfSlot === 'function') {
        entries = ctx.slots.entriesOfSlot('sidebar.panellist') ?? [];
      }
    } catch {
      entries = [];
    }
    const locale = getLocaleId();
    // entriesOfSlot yields StoredEntry records ({component, options, ...}); older
    // builds handed the flat options object, so accept both shapes.
    return entries
      .map((entry) => {
        const options = entry && typeof entry === 'object' && entry.options ? entry.options : entry;
        return {
          id: String(options?.id ?? ''),
          order: Number(options?.order ?? 100),
          label: resolveLabel(options, t, locale),
          component: entry && entry.component ? entry.component : null,
          registrant: entry && typeof entry.registrant === 'string' ? entry.registrant : '',
        };
      })
      .filter((panel) => panel.id !== '')
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  };

  const listSettingsSections = () => {
    let entries = [];
    try {
      if (ctx.slots && typeof ctx.slots.entries === 'function') {
        entries = ctx.slots.entries('settings.section') ?? [];
      }
    } catch {
      entries = [];
    }
    if ((!Array.isArray(entries) || entries.length === 0) && ctx.slots && typeof ctx.slots.entriesOfSlot === 'function') {
      try {
        entries = ctx.slots.entriesOfSlot('settings.section') ?? [];
      } catch {
        entries = [];
      }
    }
    const locale = getLocaleId();
    return entries
      .map((entry) => {
        const options = entry && typeof entry === 'object' && entry.options ? entry.options : entry;
        const id = String(options?.id ?? '');
        return {
          id,
          order: Number(options?.order ?? 100),
          label: resolveLabel(options, t, locale) || id,
        };
      })
      .filter((section) => section.id !== '')
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  };

  let lastHidden = [];

  const applyHide = (hiddenIds, panels) => {
    const set = new Set((hiddenIds ?? []).filter((id) => typeof id === 'string'));
    lastHidden = [...set];
    const rules = [];
    for (const panel of panels ?? listPanels()) {
      if (set.has(panel.id)) {
        rules.push(rowRule('button[class*="panelRow"]', panel.label || panel.id));
      }
    }
    const moreChildrenVisible = !set.has(MORE_ROW_BROWSE) || !set.has(MORE_ROW_CREATE);
    const moreHidden =
      set.has(MORE_PANEL_ID) || (!moreChildrenVisible && !hasForeignMoreRows());
    if (moreHidden) {
      // The More launcher carries the sidebar's own localized label.
      for (const label of ['更多', 'More']) {
        rules.push(rowRule('button[class*="panelRow"]', label));
      }
    }
    if (set.has(MORE_ROW_BROWSE)) {
      rules.push(`[${MORE_ROW_MARKER}="browse"]{display:none!important}`);
    }
    if (set.has(MORE_ROW_CREATE)) {
      rules.push(`[${MORE_ROW_MARKER}="create"]{display:none!important}`);
    }
    setHideRules(rules);
  };

  const subscribePanels = (callback) => {
    const offs = [];
    const wrap = (register) => {
      try {
        const off = register();
        if (typeof off === 'function') offs.push(off);
      } catch {
        /* slot/locale subscription is optional */
      }
    };
    wrap(() => ctx.slots.subscribe('sidebar.panellist', callback));
    wrap(() => ctx.slots.subscribe('sidebar.panellist.actions', callback));
    wrap(() => ctx.locale.subscribe(callback));
    return () => {
      for (const off of offs) {
        try {
          off();
        } catch {
          /* ignore */
        }
      }
    };
  };

  const api = async (method, payload) => {
    let url;
    try {
      url = new URL(`${API_BASE}${method}`, document.baseURI).toString();
    } catch {
      url = `${API_BASE}${method}`;
    }
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`HTTP ${response.status}`);
    }
    if (!data || data.ok !== true) {
      throw new Error(data?.error?.message || `HTTP ${response.status}`);
    }
    return data.value;
  };

  const openSession = async (sessionId) => {
    try {
      if (ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function') {
        const result = ctx.uiWorkspace.openSession(sessionId);
        if (result && typeof result.then === 'function') await result;
        return true;
      }
    } catch (error) {
      console.warn('[dsh-keeper] openSession failed:', error);
    }
    /* Never fall back to selecting the conversation panel: that would show a
       fresh blank session instead of the one the user asked for. */
    return false;
  };

  const openPanel = (panelId) => {
    try {
      if (ctx.layout && typeof ctx.layout.selectPanel === 'function') {
        ctx.layout.selectPanel(panelId);
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  };

  const copyText = async (text) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(String(text));
      }
    } catch {
      /* clipboard is optional */
    }
  };

  /**
   * Open the host settings modal on our section. The shell owns the modal state
   * in a slot-scoped store (`sidebar.settings` → `store.actions.openSection`)
   * and exposes no client service, so resolve that store through the slot host
   * face; if the internals move, click the host's own sidebar trigger and pick
   * our marked nav row once the dialog mounts. Returns false when neither path
   * exists, letting the caller fall back to the hint toast.
   */
  const openSettings = () => {
    try {
      const slots = ctx.slots;
      const entries = slots && typeof slots.entriesOfSlot === 'function' ? slots.entriesOfSlot('sidebar.settings') : null;
      const entry = (entries || []).find((candidate) => candidate && candidate.store !== undefined);
      const host = slots && typeof slots.hostFace === 'function' ? slots.hostFace() : null;
      const store = host && typeof host.storeOf === 'function' && entry ? host.storeOf(entry) : null;
      const actions = store && store.actions;
      if (actions && typeof actions.openSection === 'function') {
        actions.openSection(PANEL_ID);
        return true;
      }
      if (actions && typeof actions.open === 'function') {
        actions.open();
        return true;
      }
    } catch (error) {
      console.warn('[dsh-keeper] settings store route unavailable:', error);
    }

    try {
      if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false;
      const trigger =
        document.querySelector('[class*="settingsArea"] button[aria-haspopup="dialog"]') ||
        document.querySelector('button[aria-haspopup="dialog"][aria-keyshortcuts]');
      if (!trigger || typeof trigger.click !== 'function') return false;
      trigger.click();
      let attempts = 0;
      const focusSection = () => {
        if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
        if (!document.querySelector('[role="dialog"]')) {
          attempts += 1;
          if (attempts < 40 && typeof requestAnimationFrame === 'function') requestAnimationFrame(focusSection);
          return;
        }
        const wanted = String(t('settingsNav') ?? '').replace(/\s+/g, '');
        let nav = null;
        document.querySelectorAll('[role="dialog"] nav button').forEach((button) => {
          if (wanted !== '' && String(button.textContent ?? '').replace(/\s+/g, '').endsWith(wanted)) {
            nav = button;
          }
        });
        if (nav && typeof nav.click === 'function') {
          nav.click();
          return;
        }
        attempts += 1;
        if (attempts < 40 && typeof requestAnimationFrame === 'function') requestAnimationFrame(focusSection);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusSection);
      return true;
    } catch (error) {
      console.warn('[dsh-keeper] settings trigger fallback unavailable:', error);
      return false;
    }
  };

  const openSettingsSection = (sectionId) => {
    const id = String(sectionId || '');
    if (!id) return false;
    try {
      const slots = ctx.slots;
      const entries = slots && typeof slots.entriesOfSlot === 'function' ? slots.entriesOfSlot('sidebar.settings') : null;
      const entry = (entries || []).find((candidate) => candidate && candidate.store !== undefined);
      const host = slots && typeof slots.hostFace === 'function' ? slots.hostFace() : null;
      const store = host && typeof host.storeOf === 'function' && entry ? host.storeOf(entry) : null;
      const actions = store && store.actions;
      if (actions && typeof actions.openSection === 'function') {
        actions.openSection(id);
        return true;
      }
      if (actions && typeof actions.open === 'function') {
        actions.open();
        return true;
      }
    } catch (error) {
      console.warn('[dsh-keeper] settings section route unavailable:', error);
    }
    return false;
  };

  // Remember which plugins owned a sidebar panel, so a plugin disabled at
  // runtime can keep its row (and Enable button) even after a page reload.
  const PANEL_MEMORY_KEY = 'dsh-keeper:panel-memory';
  const readPanelMemory = () => {
    try {
      const raw = window.localStorage.getItem(PANEL_MEMORY_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      return {};
    }
  };
  const writePanelMemory = (entries) => {
    try {
      window.localStorage.setItem(PANEL_MEMORY_KEY, JSON.stringify(entries));
    } catch (error) {
      // Best effort only: the in-memory map still works for this session.
    }
  };

  let quickJump = null;
  let quickJumpShortcuts = null;
  let quickJumpShortcutError = '';
  let quickJumpRecording = false;
let pendingTabSwitch = null;
  const quickJumpKeyListeners = new Set();
  const readQuickJumpKeys = () => {
    try {
      const entries = quickJumpShortcuts && typeof quickJumpShortcuts.catalog?.getSnapshot === 'function'
        ? quickJumpShortcuts.catalog.getSnapshot()
        : null;
      const row = Array.isArray(entries) ? entries.find((entry) => entry && entry.id === QUICK_JUMP_ID) : null;
      return Array.isArray(row?.keys) ? row.keys : [];
    } catch (error) {
      return [];
    }
  };
  const publishQuickJumpKeys = () => {
    const keys = readQuickJumpKeys();
    for (const listener of quickJumpKeyListeners) {
      try {
        listener(keys);
      } catch (error) {
        /* ignore listener errors */
      }
    }
  };

  const bridge = {
    api,
    listPanels,
    listSettingsSections,
    getLocaleId,
    openPanel,
    openSettingsSection,
    setPendingTab: (payload) => {
      pendingTabSwitch = payload && typeof payload === 'object' ? payload : null;
    },
    takePendingTab: () => {
      const value = pendingTabSwitch;
      pendingTabSwitch = null;
      return value;
    },
    openSettings,
    copyText,
    applyHide,
    subscribePanels,
    hasForeignMoreRows,
    openSession,
    quickJump: () => {
      if (quickJump) quickJump.toggle();
    },
    shortcutKeys: readQuickJumpKeys,
    shortcutError: () => quickJumpShortcutError,
    shortcutPlatform: () => {
      try {
        return quickJumpShortcuts && typeof quickJumpShortcuts.platform === 'string'
          ? quickJumpShortcuts.platform
          : 'windows';
      } catch (error) {
        return 'windows';
      }
    },
    describeShortcut: (binding) => {
      try {
        if (!quickJumpShortcuts || typeof quickJumpShortcuts.describeBinding !== 'function') return null;
        const info = quickJumpShortcuts.describeBinding(binding);
        if (!info) return null;
        const conflicts = Array.isArray(info.conflicts)
          ? info.conflicts.filter((id) => id !== QUICK_JUMP_ID)
          : [];
        return { ...info, conflicts };
      } catch (error) {
        return null;
      }
    },
    saveShortcut: async (binding) => {
      const shortcuts = quickJumpShortcuts;
      if (!shortcuts || typeof shortcuts.edit !== 'function') throw new Error('shortcut service unavailable');
      const snapshot = shortcuts.config && typeof shortcuts.config.getSnapshot === 'function'
        ? shortcuts.config.getSnapshot()
        : null;
      if (!snapshot || snapshot.revision === undefined) throw new Error('shortcut config unavailable');
      const result = await shortcuts.edit({ type: 'set', id: QUICK_JUMP_ID, binding }, snapshot.revision);
      if (result && result.status === 'saved') return result;
      const reason = result && result.issue
        ? String(result.issue)
        : result && Array.isArray(result.conflicts) && result.conflicts.length > 0
          ? result.conflicts.join(',')
          : String((result && result.status) || 'unknown');
      throw new Error(reason);
    },
    resetShortcut: async () => {
      if (!quickJumpShortcuts || typeof quickJumpShortcuts.edit !== 'function') {
        throw new Error(quickJumpShortcutError || 'shortcut service unavailable');
      }
      const snapshot = quickJumpShortcuts.config?.getSnapshot?.();
      const revision = snapshot?.revision;
      if (revision === undefined) throw new Error('shortcut config not ready');
      const result = await quickJumpShortcuts.edit({ type: 'reset', id: QUICK_JUMP_ID }, revision);
      if (!result || result.status !== 'saved') {
        throw new Error(
          result?.issue
            ?? (result?.conflicts?.length ? `conflicts: ${result.conflicts.join(', ')}` : result?.status ?? 'reset failed'),
        );
      }
      return result;
    },
    setShortcutRecording: (active) => {
      quickJumpRecording = active === true;
      try {
        if (quickJumpShortcuts && typeof quickJumpShortcuts.recording === 'function') {
          return Promise.resolve(quickJumpShortcuts.recording(active === true)).catch(() => {});
        }
      } catch (error) {
        /* ignore */
      }
      return Promise.resolve();
    },
    subscribeShortcutKeys: (listener) => {
      if (typeof listener !== 'function') return () => {};
      quickJumpKeyListeners.add(listener);
      listener(readQuickJumpKeys());
      return () => quickJumpKeyListeners.delete(listener);
    },
    panelMemory: readPanelMemory(),
    rememberPanels: writePanelMemory,
    ...makeStyles(),
  };
  quickJump = createQuickJump(bridge, t);

  // Session-wide quick jump: Ctrl+Alt+K (Cmd+Option+K on macOS) on desktop.
  // On Web the host registers Ctrl+Alt+K for its sidebar search, so Web keeps
  // Ctrl+Alt+J to avoid a shortcut conflict. Web/Linux only admits
  // Slash/Comma/Period defaults, so no web:linux binding is declared.
  try {
    if (typeof ctx.inject === 'function') {
      ctx.inject(['shortcuts'], (scope) => {
        scope.effect(() => {
          const shortcuts = scope.shortcuts;
          if (!shortcuts || typeof shortcuts.register !== 'function') return () => {};
          quickJumpShortcuts = shortcuts;
          const defaults = {
            'desktop:macos': { code: 'KeyK', modifiers: ['primary', 'alt'] },
            'desktop:windows': { code: 'KeyK', modifiers: ['primary', 'alt'] },
            'desktop:linux': { code: 'KeyK', modifiers: ['primary', 'alt'] },
            'web:macos': { code: 'KeyJ', modifiers: ['primary', 'alt'] },
            'web:windows': { code: 'KeyJ', modifiers: ['primary', 'alt'] },
          };
          let dispose = () => {};
          try {
            dispose = shortcuts.register({
              id: QUICK_JUMP_ID,
              label: () => t('quickJump'),
              aliases: ['jump', 'quick jump', '快速跳转', 'palette'],
              defaults,
              regions: ['page', 'editable'],
              modals: [],
              resolve: () => (quickJumpRecording
                ? { status: 'pass' }
                : {
                    status: 'handled',
                    run: () => {
                      if (quickJump) quickJump.toggle();
                    },
                  }),
            });
            quickJumpShortcutError = '';
          } catch (error) {
            quickJumpShortcutError = String(error?.message ?? error);
            console.warn('[dsh-keeper] quick jump shortcut registration failed:', error);
          }
          const offCatalog = shortcuts.catalog && typeof shortcuts.catalog.subscribe === 'function'
            ? shortcuts.catalog.subscribe(() => publishQuickJumpKeys())
            : () => {};
          publishQuickJumpKeys();
          return () => {
            try {
              dispose();
            } catch (error) {
              /* ignore */
            }
            try {
              offCatalog();
            } catch (error) {
              /* ignore */
            }
            quickJumpShortcuts = null;
          };
        }, 'dsh-keeper: quick jump shortcut');
      });
    }
  } catch (error) {
    console.warn('[dsh-keeper] quick jump shortcut unavailable:', error);
  }

  /** Register without taking the whole plugin down if a host lacks a slot. */
  const safeRegister = (options, component) => {
    try {
      return ctx.slots.register(options, component);
    } catch (error) {
      console.warn('[dsh-keeper] slot registration failed:', options?.name, error);
      return () => {};
    }
  };

  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 2,
          label: () => t('panelName'),
          locale: NS,
        },
        (owner) => React.createElement(SidebarLauncher, {
          size: owner?.size ?? 16,
          active: Boolean(owner?.active),
          t,
        }),
      ),
    'dsh-keeper: panel launcher',
  );

  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ t, bridge, getSessions: () => ctx.sessions }),
        },
        MainPanel,
      ),
    'dsh-keeper: main panel',
  );

  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'settings.section',
          id: 'dsh-keeper',
          order: 60,
          label: () => t('settingsNav'),
          locale: NS,
          inject: () => ({
            t,
            bridge,
            pickDirectory: () =>
              ctx.uiWorkspace && typeof ctx.uiWorkspace.pickDirectory === 'function'
                ? ctx.uiWorkspace.pickDirectory()
                : Promise.reject(new Error('directory picker is unavailable')),
          }),
        },
        SettingsPage,
      ),
    'dsh-keeper: settings page',
  );

  // DSH >= 0.2.2: the settings shell asks `settings.section.icon` for the row
  // glyph, filtered by the matching settings.section id. Same mark as the
  // sidebar launcher, and no DOM patching needed.
  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'settings.section.icon',
          id: 'dsh-keeper',
          locale: NS,
        },
        (owner) => React.createElement(PanelIcon, { size: owner?.size ?? 16, active: Boolean(owner?.active) }),
      ),
    'dsh-keeper: settings section icon',
  );

  ctx.effect(() => {
    const reapply = () => applyHide(lastHidden, listPanels());
    const off = subscribePanels(reapply);
    // Warms the module-level snapshot cache before the panel is first opened,
    // which also lets the hidden-panel CSS apply from the same response.
    loadBootstrap(bridge)
      .then((value) => {
        lastHidden = Array.isArray(value?.state?.hiddenPanels) ? value.state.hiddenPanels : [];
        reapply();
      })
      .catch(() => {
        /* the panel list stays visible when state cannot be read */
      });
    return off;
  }, 'dsh-keeper: hidden panel state');

  // Runs for the whole app session, not only while the plugin page is mounted.
  ctx.effect(() => startNotifier(bridge, t, ctx), 'dsh-keeper: notification notifier');
}

window.__ModuleLoader__.load({
  id: 'dsh-keeper-plugin',
  factory(require) {
    setReact(require('react'));
    return { name: 'dsh-keeper', inject: ['slots', 'locale', 'theme', 'layout', 'sessions', 'uiWorkspace'], apply };
  },
});
})();

