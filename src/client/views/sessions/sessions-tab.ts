/**
 * 会话标签页：工具栏（搜索/排序/刷新/内容搜索/统计/快速跳转/自动整理）、状态筛选、
 * 选择摘要与批量动作、按工作区分组折叠的会话列表与会话行。
 *
 * 原先是 MainPanel 内部的 renderSessionRow + renderSessionsTab，靠闭包拿 state 与动作；
 * 搬成组件后由 MainPanel 传 props。
 */
import { React } from '../../core/react.js';
import { cx, fmtBytes, fmtWhen } from '../../core/format.js';
import { formatShortcutKeys } from '../../core/shortcut.js';
import { Tip } from '../../ui/tip.js';
import {
  ChartIcon,
  ChevronDownIcon,
  JumpIcon,
  MenuCheckIcon,
  RefreshIcon,
  SearchIcon,
} from '../../ui/icons.js';

/** Sort choices for the sessions toolbar, in display order (labels via t). */
export const SORT_OPTIONS = [
  { id: 'updated', key: 'sortUpdated' },
  { id: 'size', key: 'sortSize' },
  { id: 'title', key: 'sortTitle' },
];

/** 分组展开/收起的高度过渡时长（毫秒），与 sessions.css 的过渡保持一致。 */
export const GROUP_ANIM_MS = 280;

export function SessionsTab(props) {
  const {
    t,
    bridge,
    sessions,
    selected,
    busy,
    listDeleteLabel,
    listDeleteHint,
    toggleSelect,
    openSessionSafe,
    rowPreviewEnabled,
    scheduleRowPreview,
    moveRowPreview,
    hideRowPreview,
    rowPreviewPref,
    run,
    archiveSessions,
    deleteSessionsFromList,
    openExport,
    query,
    setQuery,
    sort,
    setSort,
    sortOpen,
    setSortOpen,
    refresh,
    notifyNote,
    searchBtnRef,
    searchOpen,
    closeSearch,
    openSearch,
    statsBtnRef,
    statsOpen,
    closeStats,
    openStats,
    qjKeys,
    openAutoClean,
    autoCleanBadgeCount,
    sessionStatusFilter,
    setSessionStatusFilter,
    blankSessions,
    totalSize,
    openMergeExport,
    groups,
    groupKeyOf,
    workspaceDisplayName,
    openWorkspacePath,
    toggleGroupPath,
    visiblePaths,
    groupAllSelected,
    selectMany,
    unselectMany,
    toggleGroupCollapsed,
    collapsedGroups,
    closingGroups,
    finishGroupClose,
    groupNodeRefs,
    openingGroupsRef,
    groupTimersRef,
  } = props;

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
                  onClick: () =>
                    run(async () => {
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

  return React.createElement(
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
}
