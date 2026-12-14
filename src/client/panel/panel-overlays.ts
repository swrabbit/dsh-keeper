/**
 * 面板对话框层：确认框、结果框（含插件更新进度条）、导出/合并导出对话框、自动整理对话框。
 *
 * 原先是 MainPanel 返回树里连续的几段三元表达式，搬成组件后顺序与层叠关系保持不变。
 */
import { React } from '../core/react.js';
import { ConfirmDialog, ExportDialog } from '../ui/dialogs.js';
import { AutoCleanDialog } from '../views/auto-clean.js';

export function PanelDialogs(props) {
  const {
    t,
    confirm,
    setConfirm,
    outcome,
    setOutcome,
    updatePhase,
    updatePhaseLabelKey,
    updateElapsed,
    exportTarget,
    exportMerge,
    mergeExportFormats,
    exportFormats,
    exportFormat,
    mergeExportFileName,
    exportFileNameFor,
    busy,
    setExportFormat,
    setExportTarget,
    setExportMerge,
    runMergeExport,
    runExport,
    saveExportDefault,
    autoCleanOpen,
    autoCleanDraft,
    autoCleanWorkspaces,
    autoCleanScope,
    autoCleanPreview,
    autoCleanSelected,
    blankCount,
    autoCleanBusy,
    autoCleanResult,
    toggleAutoCleanItem,
    toggleAllAutoClean,
    patchAutoClean,
    runAutoClean,
    setAutoCleanOpen,
    setAutoCleanResult,
    askCleanBlank,
  } = props;

  // 宿主只在步骤真的变化时才上报；长时间不变的标签会被读成「还在检查」，
  // 因此超过 8 秒就停在通用措辞上，不显示已经过时的步骤名。
  const outcomeStatus =
    outcome && outcome.live === true && updatePhase
      ? (() => {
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
      : null;

  return React.createElement(
    React.Fragment,
    null,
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
          status: outcomeStatus,
          onCancel: outcome.onCancel || (() => setOutcome(null)),
          onConfirm: outcome.onConfirm || (() => setOutcome(null)),
        })
      : null,
    exportTarget || exportMerge
      ? React.createElement(ExportDialog, {
          t,
          formats: exportMerge ? mergeExportFormats() : exportFormats,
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
          blankCount,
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
  );
}
