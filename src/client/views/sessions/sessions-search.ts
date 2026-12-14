/**
 * 内容搜索抽屉的正文：关键词输入、工作区/时间/角色筛选、扫描状态、按会话分组的结果与空态。
 *
 * 原先是 MainPanel 内部的 searchGroups / searchMetaText / highlightSearch / renderSearchBody，
 * 靠闭包拿 state 与动作；搬成组件后由 MainPanel 传 props。
 */
import { React } from '../../core/react.js';
import { cx, fmtStamp } from '../../core/format.js';
import { MenuSelect } from '../../ui/primitives.js';
import { SearchIcon } from '../../ui/icons.js';

/** 把扁平命中按会话归组，附带匹配到的会话对象（找不到时为 null）。 */
export function buildSearchGroups(matches, sessions) {
  if (matches.length === 0) return [];
  const bySession = new Map();
  for (const match of matches) {
    if (!match || typeof match.sessionId !== 'string') continue;
    if (!bySession.has(match.sessionId)) bySession.set(match.sessionId, []);
    bySession.get(match.sessionId).push(match);
  }
  return Array.from(bySession.entries()).map(([sessionId, groupMatches]) => ({
    sessionId,
    matches: groupMatches,
    session: sessions.find((session) => session.id === sessionId) || null,
  }));
}

/** 会话组头部的「工作区 · 时间 · 命中数」摘要。 */
export function searchMetaText(t, session, count) {
  const workspace = session ? session.workspaceTitle || session.workspaceId || '' : '';
  const time = session ? fmtStamp(session.updatedAt) : '';
  return t('searchSessionMeta')
    .replace('{workspace}', workspace)
    .replace('{time}', time)
    .replace('{n}', String(count));
}

/** 把命中的关键词包成 <mark>，未命中部分原样返回。 */
export function highlightSearch(text, query) {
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
}

export function SearchBody(props) {
  const {
    t,
    sessions,
    searchQuery,
    setSearchQuery,
    runSearch,
    searchBusy,
    searchWorkspace,
    setSearchWorkspace,
    searchDays,
    setSearchDays,
    searchRoles,
    setSearchRoles,
    searchScanned,
    cancelSearch,
    searchTouched,
    searchMatches,
    searchTruncated,
    closeSearch,
    openSessionSafe,
  } = props;
  const workspaceOptions = (() => {
    const map = new Map();
    for (const session of sessions) {
      const id = session && session.workspaceId;
      if (!id) continue;
      if (!map.has(id)) map.set(id, session.workspaceTitle || id);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  })();
  const groups = buildSearchGroups(searchMatches, sessions);
  return React.createElement(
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
          workspaceOptions.map((option) => ({ id: option.id, label: option.title })),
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
              .replace('{m}', String(groups.length)),
          ),
          searchScanned > 0
            ? React.createElement('span', null, t('searchScanned').replace('{n}', String(searchScanned)))
            : null,
          searchTruncated
            ? React.createElement('div', { className: 'ss-searchtruncated' }, t('searchTruncated'))
            : null,
        )
      : null,
    searchTouched && !searchBusy && groups.length > 0
      ? React.createElement(
          'div',
          { className: 'ss-searchgroups' },
          ...groups.map((group) =>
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
                React.createElement(
                  'span',
                  { className: 'meta' },
                  searchMetaText(t, group.session, group.matches.length),
                ),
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
    searchTouched && !searchBusy && groups.length === 0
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
}
