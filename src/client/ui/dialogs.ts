/**
 * 对话框：确认框与导出格式选择框。
 */
import { cx } from '../core/format.js';
import { React } from '../core/react.js';
import { MenuCheckIcon } from './icons.js';

export function ConfirmDialog(props) {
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
export function ExportDialog(props) {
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
