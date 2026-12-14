/**
 * 快速跳转的行模型：最近使用记录（MRU）、分类标签、动作行与结果过滤。
 *
 * 纯逻辑，不碰 DOM；面板渲染与键盘交互在 quick-jump.ts。
 * 原先是 client.js 顶层 createQuickJump 工厂内部的闭包函数，搬出后改为显式传参：
 * t 为翻译函数，ctx 为面板传入的当前状态与动作。
 */
import { markNotifyLogRead } from '../notify/notify-policy.js';

const MRU_KEY = 'dsh-keeper:qj-mru';

/** 读本地存的最近使用 id 列表（按使用时间从新到旧）。 */
export function readMru() {
  try {
    const raw = window.localStorage.getItem(MRU_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

/** 把一条 id 提到最前，最多保留 50 条；存储不可用时静默跳过。 */
export function touchMru(id) {
  const value = String(id ?? '');
  if (!value) return;
  try {
    const next = [value, ...readMru().filter((item) => item !== value)].slice(0, 50);
    window.localStorage.setItem(MRU_KEY, JSON.stringify(next));
  } catch {
    /* best effort */
  }
}

/** 按最近使用排序，没记录过的排在后面并保持原有顺序。 */
export function sortByMru(list) {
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

/** 行归属的分类标签：会话/回收站/内容同属 session 标签。 */
export function rowChip(row) {
  if (row.kind === 'session' || row.kind === 'trash' || row.kind === 'content') return 'session';
  if (row.kind === 'plugin') return 'plugin';
  if (row.kind === 'setting') return 'setting';
  if (row.kind === 'workspace') return 'workspace';
  return 'action';
}

/** 顶部分类标签的文案与顺序。 */
export function chipOptions(t) {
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
export function workspaceRow(workspace, openPanelTab) {
  const title = String(workspace?.title || workspace?.path || workspace?.id || '');
  return {
    kind: 'workspace',
    id: String(workspace?.id ?? ''),
    title,
    run: () => openPanelTab('sessions', { query: title }),
  };
}

/** 动作行：切换标签、打开设置、标记已读、清空通知历史、打开数据目录、刷新。 */
export function buildActions(t, ctx) {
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

/** 行左侧的类型文字。 */
export function kindLabel(row, t) {
  if (row.kind === 'session') return t('quickJumpGroupSessions');
  if (row.kind === 'workspace') return t('quickJumpGroupWorkspaces');
  if (row.kind === 'trash') return t('quickJumpGroupTrash');
  if (row.kind === 'plugin') return t('quickJumpGroupPlugins');
  if (row.kind === 'setting') return t('quickJumpGroupSettings');
  if (row.kind === 'content') return t('quickJumpGroupContent');
  return t('quickJumpGroupActions');
}

/** 按查询词与分类标签过滤候选行：无查询时按「动作 → 设置 → 插件 → 工作区 → 会话 → 回收站」排列，有查询时按相关类型分块。 */
export function filterRows(value, ctx) {
  const { chip, actions, settingsSections, plugins, workspaces, sessions, trashes, contentRows, openPanelTab } = ctx;
  const makeRow = (workspace) => workspaceRow(workspace, openPanelTab);
  const q = String(value ?? '').trim().toLowerCase();
  const match = (text) => String(text ?? '').toLowerCase().includes(q);
  let list;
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
      ...plugins.filter((row) => match(row.title) || match(row.panelId) || match(row.registrant)),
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
