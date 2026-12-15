/**
 * 会话分组折叠层：分组键、工作区显示名、路径展开开关，以及分组体的展开/收起动画。
 *
 * 原先是 MainPanel 内的一组闭包函数（依赖分组节点 ref 与三个分组集合），
 * 搬成工厂后由 MainPanel 传入 deps 并解构返回值；动画时长沿用 sessions-tab 的 GROUP_ANIM_MS。
 */

/** 三个分组集合的 setter 都只接受「上一个集合 → 下一个集合」，与 React 的 dispatch 兼容。 */
export type GroupSetUpdater = (updater: (previous: Set<string>) => Set<string>) => void;

/** 分组对象只用到 id 与 title（宿主的工作区 / 会话分组同构）。 */
export interface CollapseGroupLike {
  id?: unknown;
  title?: unknown;
}

export interface GroupCollapseBridge {
  getLocaleId?(): string | undefined;
}

export interface GroupCollapseDeps {
  t: (key: string) => string;
  bridge: GroupCollapseBridge;
  GROUP_ANIM_MS: number;
  collapsedGroups: Set<string>;
  closingGroups: Set<string>;
  setClosingGroups: GroupSetUpdater;
  setCollapsedGroups: GroupSetUpdater;
  setVisiblePaths: GroupSetUpdater;
  groupTimersRef: { current: Map<string, ReturnType<typeof setTimeout>> };
  groupNodeRefs: { current: Map<string, HTMLElement> };
  openingGroupsRef: { current: Set<string> };
}

export function createGroupCollapse(deps: GroupCollapseDeps) {
  const {
    t,
    bridge,
    GROUP_ANIM_MS,
    collapsedGroups,
    closingGroups,
    setClosingGroups,
    setCollapsedGroups,
    setVisiblePaths,
    groupTimersRef,
    groupNodeRefs,
    openingGroupsRef,
  } = deps;

  const groupKeyOf = (group: CollapseGroupLike) => String(group.id || group.title || '');

  // The built-in default workspace is titled "default-workspace" by the host;
  // in the Chinese UI show its localized name and keep the raw title on hover.
  const isChineseUi = () => {
    const language = String((bridge && bridge.getLocaleId && bridge.getLocaleId()) || '').toLowerCase();
    return language.indexOf('zh') === 0;
  };

  const workspaceDisplayName = (group: CollapseGroupLike) => {
    const title = String((group && group.title) || '');
    if (title === 'default-workspace' && isChineseUi()) return t('defaultWorkspace');
    return title;
  };

  const toggleGroupPath = (key: string) => {
    setVisiblePaths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const clearGroupTimer = (key: string) => {
    const timer = groupTimersRef.current.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      groupTimersRef.current.delete(key);
    }
  };

  const finishGroupClose = (key: string) => {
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

  const openGroupBody = (key: string) => {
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
      groupTimersRef.current.set(
        key,
        setTimeout(() => {
          groupTimersRef.current.delete(key);
          if (groupNodeRefs.current.get(key) === node && node.style) node.style.height = '';
        }, GROUP_ANIM_MS + 400),
      );
    }
  };

  const closeGroupBody = (key: string) => {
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

  const toggleGroupCollapsed = (key: string) => {
    if (collapsedGroups.has(key) || closingGroups.has(key)) {
      openGroupBody(key);
      return;
    }
    closeGroupBody(key);
  };

  return {
    groupKeyOf,
    isChineseUi,
    workspaceDisplayName,
    toggleGroupPath,
    clearGroupTimer,
    finishGroupClose,
    openGroupBody,
    closeGroupBody,
    toggleGroupCollapsed,
  };
}
