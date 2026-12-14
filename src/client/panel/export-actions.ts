/**
 * 导出动作：单会话导出对话框、合并导出、统计 CSV 导出，以及格式清单与文件名规则。
 *
 * 原先是 MainPanel 内的一组闭包函数（openExport / runExport / openMergeExport / runMergeExport /
 * exportStatsCsv 等），依赖 state 与动作；搬成工厂后由 MainPanel 传入 deps 并解构返回值。
 */
import { mergeExportBodies } from '../views/export-merge.js';
import { fmtStamp } from '../core/format.js';

export const EXPORT_FORMATS = [
  { id: 'md', labelKey: 'exportFormatMd', hintKey: 'exportFormatMdHint' },
  { id: 'txt', labelKey: 'exportFormatTxt', hintKey: 'exportFormatTxtHint' },
  { id: 'html', labelKey: 'exportFormatHtml', hintKey: 'exportFormatHtmlHint' },
  { id: 'jsonl', labelKey: 'exportFormatJsonl', hintKey: 'exportFormatJsonlHint' },
  { id: 'zstd', labelKey: 'exportFormatZstd', hintKey: 'exportFormatZstdHint' },
];

export const MERGE_EXPORT_FORMATS = ['md', 'txt', 'jsonl'];

/** 会话状态摘要文案（统计表与 CSV 共用）。 */
export function statsStatusText(t, session) {
  return (
    [
      session.running ? t('running') : '',
      session.archived ? t('archived') : '',
      session.blank ? t('blank') : '',
    ]
      .filter(Boolean)
      .join(' / ') || '—'
  );
}

export function createExportActions(deps) {
  const {
    t,
    bridge,
    boot,
    sessions,
    selected,
    exportAnchorRef,
    exportFormat,
    exportTarget,
    exportMerge,
    setExportTarget,
    setExportFormat,
    setExportMerge,
    setBusy,
    setToast,
    setBoot,
    notifyNote,
    stats,
  } = deps;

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
          statsStatusText(t, session),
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

  return {
    mergeExportFormats,
    defaultExportFormat,
    exportExtension,
    exportFileNameFor,
    hostExportFormats,
    hostExportReady,
    openExport,
    saveExportDefault,
    runExport,
    mergeExportFileName,
    openMergeExport,
    runMergeExport,
    exportStatsCsv,
  };
}
