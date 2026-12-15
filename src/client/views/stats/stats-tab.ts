/**
 * 统计标签页：时间范围与工作区筛选、6 个 KPI、按体积/消息数的 Top 排行、工作区汇总表。
 *
 * 原先是 MainPanel 内部的 renderStatsTab，靠闭包拿 state 与筛选动作；搬成组件后由 MainPanel 传 props。
 */
import { React } from '../../core/react.js';
import { cx, fmtBytes, fmtWhen, workspaceName } from '../../core/format.js';
import { MenuSelect } from '../../ui/primitives.js';
import type { SessionListRow } from '../sessions/sessions-tab.js';

/** 工作区汇总表的一行。 */
export interface StatsWorkspaceRow {
  id?: string;
  title?: string;
  total: number;
  running: number;
  size: number;
  messages: number;
  lastAt: number;
}

/** 面板算好的统计快照：6 个 KPI + 两个排行榜 + 工作区表。 */
export interface StatsSnapshot {
  total: number;
  running: number;
  blank: number;
  archived: number;
  size: number;
  messages: number;
  topBySize: SessionListRow[];
  topByMessages: SessionListRow[];
  workspaces: StatsWorkspaceRow[];
}

/** 统计标签页从面板拿到的全部依赖。 */
export interface StatsTabDeps {
  t: (key: string) => string;
  sessions: SessionListRow[];
  stats: StatsSnapshot;
  statsRange: number;
  setStatsRange: (value: number) => void;
  statsWorkspace: string;
  setStatsWorkspace: (value: string | number) => void;
  statsMetric: string;
  setStatsMetric: (value: string) => void;
}

/** 统计页：范围与工作区筛选、体积与消息两条指标切换，展示总量、按工作区排行与 Top10。 */
export function StatsTab(props: StatsTabDeps) {
  const { t, sessions, stats, statsRange, setStatsRange, statsWorkspace, setStatsWorkspace, statsMetric, setStatsMetric } = props;
  const metricField = statsMetric === 'messages' ? 'messageCount' : 'sizeBytes';
  const topRows = statsMetric === 'messages' ? stats.topByMessages : stats.topBySize;
  const maxTop = topRows.reduce((max, row) => Math.max(max, Number(row[metricField]) || 0), 0) || 1;
  const workspaceOptions: Array<{ id: string; title: string }> = [];
  const seenWorkspaces = new Set<string>();
  for (const session of sessions) {
    const id = String(session.workspaceId || '');
    if (!id || seenWorkspaces.has(id)) continue;
    seenWorkspaces.add(id);
    workspaceOptions.push({ id, title: workspaceName(t, session.workspaceTitle, id) });
  }
  workspaceOptions.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  const metricValue = (session: SessionListRow) =>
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
                  `${workspaceName(t, session.workspaceTitle, session.workspaceId)} · ${fmtBytes(Number(session.sizeBytes) || 0)} · ${Number(session.messageCount) || 0} ${t('statsColMessages')}`,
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
                stats.workspaces.map((row: StatsWorkspaceRow) =>
                  React.createElement(
                    'tr',
                    { key: row.id || row.title },
                    React.createElement('td', null, workspaceName(t, row.title, row.id) || '—'),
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
}
