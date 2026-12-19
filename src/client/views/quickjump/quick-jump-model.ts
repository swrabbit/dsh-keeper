/**
 * 快速跳转的行模型：最近使用记录（MRU）、分类标签、动作行与结果过滤。
 *
 * 纯逻辑，不碰 DOM；面板渲染与键盘交互在 quick-jump.ts。
 * 原先是 client.js 顶层 createQuickJump 工厂内部的闭包函数，搬出后改为显式传参：
 * t 为翻译函数，ctx 为面板传入的当前状态与动作。
 */
import { markNotifyLogRead } from '../notify/notify-policy.js';
import type { BootstrapWorkspace } from '../../../types/api-types.js';

const MRU_KEY = 'dsh-omni-keeper:qj-mru';

/** 翻译函数：只查 key，参数替换由调用点自己做。 */
export type QuickJumpTranslate = (key: string) => string;

/** 顶部分类标签的 id。 */
export type QuickJumpChip = 'all' | 'action' | 'setting' | 'plugin' | 'workspace' | 'session';

/** 面板内跳转：`extra` 会并进 payload（如按标题过滤、定位到某个面板行）。 */
export type OpenPanelTab = (tab: string, extra?: Record<string, unknown>) => void;

/** 会话行：标题、工作区与状态标记都在 reload 时拍平成字符串/布尔。 */
export interface QuickJumpSessionRow {
  kind: 'session';
  id: string;
  title: string;
  workspaceId: string;
  workspaceTitle: string;
  updatedAt: number;
  running: boolean;
  archived: boolean;
  origin: string;
  parentSession: string;
}

/** 回收站行：`id` 就是 sessionId，恢复时按它回填。 */
export interface QuickJumpTrashRow {
  kind: 'trash';
  id: string;
  title: string;
  workspaceTitle: string;
  deletedAt: number;
}

/** 插件面板行：`panelId` 交给宿主 openPanel，`registrant` 只用来显示。 */
export interface QuickJumpPluginRow {
  kind: 'plugin';
  id: string;
  title: string;
  panelId: string;
  registrant: string;
  /** 提供该面板的真实包名；`registrant` 对内 bundle 只是压缩变量名，显示优先用它。 */
  module: string;
}

/** 设置分区行：`sectionId` 交给宿主的 openSettingsSection。 */
export interface QuickJumpSettingRow {
  kind: 'setting';
  id: string;
  title: string;
  sectionId: string;
}

/** 全文检索命中行：`id` 带序号，同一会话的多条命中各自成行。 */
export interface QuickJumpContentRow {
  kind: 'content';
  id: string;
  sessionId: string;
  snippet: string;
  role: string;
  title: string;
  workspaceTitle: string;
}

/** 工作区行：选中后跳到会话标签并按标题过滤。 */
export interface QuickJumpWorkspaceRow {
  kind: 'workspace';
  id: string;
  title: string;
  run: () => void;
}

/** 动作行：切标签、开设置、标记已读、清历史、开数据目录、刷新。 */
export interface QuickJumpActionRow {
  kind: 'action';
  id: string;
  label: string;
  run: () => void;
}

/** 列表里可能出现的一行。 */
export type QuickJumpRow =
  | QuickJumpSessionRow
  | QuickJumpTrashRow
  | QuickJumpPluginRow
  | QuickJumpSettingRow
  | QuickJumpContentRow
  | QuickJumpWorkspaceRow
  | QuickJumpActionRow;

/** 过滤要看的当前状态：行数据都在面板闭包里，按需组装成这个形状。 */
export interface QuickJumpFilterContext {
  chip: string;
  actions: QuickJumpActionRow[];
  settingsSections: QuickJumpSettingRow[];
  plugins: QuickJumpPluginRow[];
  workspaces: BootstrapWorkspace[];
  sessions: QuickJumpSessionRow[];
  trashes: QuickJumpTrashRow[];
  contentRows: QuickJumpContentRow[];
  openPanelTab: OpenPanelTab;
}

/** 动作行需要面板提供的动作。 */
export interface QuickJumpActionContext {
  close: () => void;
  bridge: QuickJumpActionBridge;
  notify: (text: unknown) => void;
  askClearNotifyHistory: () => void;
  openDataDirectory: () => void;
  reload: (force?: boolean) => void;
  openPanelTab: OpenPanelTab;
}

/** 动作行只用到宿主的「开设置」一个方法。 */
export interface QuickJumpActionBridge {
  openSettings?: () => void;
}

/** 读本地存的最近使用 id 列表（按使用时间从新到旧）。 */
export function readMru(): string[] {
  try {
    const raw = window.localStorage.getItem(MRU_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

/** 把一条 id 提到最前，最多保留 50 条；存储不可用时静默跳过。 */
export function touchMru(id: unknown): void {
  const value = String(id ?? '');
  if (!value) return;
  try {
    const next = [value, ...readMru().filter((item) => item !== value)].slice(0, 50);
    window.localStorage.setItem(MRU_KEY, JSON.stringify(next));
  } catch {
    /* 尽力而为 */
  }
}

/** 排序只看 id，其余字段原样带过。 */
interface QuickJumpIdentified {
  id?: string;
}

/** 按最近使用排序，没记录过的排在后面并保持原有顺序。 */
export function sortByMru<T extends QuickJumpIdentified>(list: T[]): T[] {
  const rank = new Map<string, number>(readMru().map((id, index): [string, number] => [id, index]));
  const rankOf = (id: string | undefined): number => {
    const value = id === undefined ? undefined : rank.get(id);
    return value === undefined ? Number.MAX_SAFE_INTEGER : value;
  };
  return list
    .map((row, index) => ({ row, index }))
    .sort((left, right) => rankOf(left.row.id) - rankOf(right.row.id) || left.index - right.index)
    .map((entry) => entry.row);
}

/** 行归属的分类标签：会话/回收站/内容同属 session 标签。 */
export function rowChip(row: QuickJumpIdentified & { kind?: string }): QuickJumpChip {
  if (row.kind === 'session' || row.kind === 'trash' || row.kind === 'content') return 'session';
  if (row.kind === 'plugin') return 'plugin';
  if (row.kind === 'setting') return 'setting';
  if (row.kind === 'workspace') return 'workspace';
  return 'action';
}

/** 顶部分类标签的文案与顺序。 */
export function chipOptions(t: QuickJumpTranslate): Array<{ id: string; label: string }> {
  return [
    { id: 'all', label: t('quickJumpChipAll') },
    { id: 'action', label: t('quickJumpChipActions') },
    { id: 'setting', label: t('quickJumpChipSettings') },
    { id: 'plugin', label: t('quickJumpChipPlugins') },
    { id: 'workspace', label: t('quickJumpChipWorkspaces') },
    { id: 'session', label: t('quickJumpChipSessions') },
  ];
}

/** 工作区行的标题与动作：选中后跳到会话标签并按标题过滤。 */
export function workspaceRow(workspace: BootstrapWorkspace, openPanelTab: OpenPanelTab): QuickJumpWorkspaceRow {
  const title = String(workspace?.title || workspace?.path || workspace?.id || '');
  return {
    kind: 'workspace',
    id: String(workspace?.id ?? ''),
    title,
    run: () => openPanelTab('sessions', { query: title }),
  };
}

/** 动作行：切换标签、打开设置、标记已读、清空通知历史、打开数据目录、刷新。 */
export function buildActions(t: QuickJumpTranslate, ctx: QuickJumpActionContext): QuickJumpActionRow[] {
  const { close, bridge, notify, askClearNotifyHistory, openDataDirectory, reload, openPanelTab } = ctx;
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
          bridge.openSettings?.();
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

/** 行左侧的类型文字。 */
export function kindLabel(row: QuickJumpRow, t: QuickJumpTranslate): string {
  if (row.kind === 'session') return t('quickJumpGroupSessions');
  if (row.kind === 'workspace') return t('quickJumpGroupWorkspaces');
  if (row.kind === 'trash') return t('quickJumpGroupTrash');
  if (row.kind === 'plugin') return t('quickJumpGroupPlugins');
  if (row.kind === 'setting') return t('quickJumpGroupSettings');
  if (row.kind === 'content') return t('quickJumpGroupContent');
  return t('quickJumpGroupActions');
}

/** 按查询词与分类标签过滤候选行：无查询时按「动作 → 设置 → 插件 → 工作区 → 会话 → 回收站」排列，有查询时按相关类型分块。 */
export function filterRows(value: unknown, ctx: QuickJumpFilterContext): QuickJumpRow[] {
  const { chip, actions, settingsSections, plugins, workspaces, sessions, trashes, contentRows, openPanelTab } = ctx;
  const makeRow = (workspace: BootstrapWorkspace): QuickJumpWorkspaceRow => workspaceRow(workspace, openPanelTab);
  const q = String(value ?? '').trim().toLowerCase();
  const match = (text: unknown): boolean => String(text ?? '').toLowerCase().includes(q);
  let list: QuickJumpRow[];
  if (!q) {
    list = [
      ...actions,
      ...settingsSections,
      ...plugins,
      ...workspaces.map(makeRow),
      ...sessions,
      ...trashes,
    ];
  } else {
    list = [
      ...sessions.filter((session) => match(session.title) || match(session.workspaceTitle)).slice(0, 50),
      ...contentRows,
      ...trashes.filter((row) => match(row.title) || match(row.workspaceTitle)).slice(0, 20),
      ...plugins.filter(
        (row) => match(row.title) || match(row.panelId) || match(row.registrant) || match(row.module),
      ),
      ...settingsSections.filter((row) => match(row.title) || match(row.sectionId)),
      ...workspaces.filter((workspace) => match(workspace?.title || workspace?.path || workspace?.id)).map(makeRow),
      ...actions.filter((action) => match(action.label)),
    ];
  }
  if (!q && chip !== 'all') {
    list = list.filter((row) => rowChip(row) === chip);
  }
  return sortByMru(list);
}
