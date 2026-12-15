/**
 * 管家面板的标签定义。
 *
 * 标签文案依赖「会话数 / 未读通知数 / 回收站数」，每次渲染都要跟着状态重算，
 * 所以这里只做纯计算，不持有任何状态，由 panel 外壳每次渲染时调用。
 */

/** 一个面板标签：id、文案与可选角标。 */
export interface PanelTab {
  id: string;
  label: string;
}

/** 造标签的计数输入：会话数、未读通知数与回收站数。 */
export interface BuildTabsInput {
  /** 取词函数（宿主注入的 locale 绑定）。 */
  t: (key: string) => string;
  /** 当前会话列表，用来拼会话数。 */
  sessions: any[];
  /** 回收站条目，用来拼回收站数。 */
  trash: any[];
  /** 通知日志，用来判断未读。 */
  notifyLog: any;
  /** 未读通知计数。 */
  notifyUnreadCount: (log: any) => number;
}

/** 生成标签栏的四个标签（会话 / 通知 / 插件 / 回收站）。 */
export function buildTabs(input: BuildTabsInput): PanelTab[] {
  const { t, sessions, trash, notifyLog, notifyUnreadCount } = input;

  return [
    { id: 'sessions', label: `${t('tabSessions')} (${sessions.length})` },
    { id: 'notify', label: notifyUnreadCount(notifyLog) > 0 ? `${t('tabNotify')} (${notifyUnreadCount(notifyLog)})` : t('tabNotify') },
    { id: 'panels', label: t('tabPanels') },
    { id: 'trash', label: `${t('tabTrash')} (${trash.length})` },
  ];
}
