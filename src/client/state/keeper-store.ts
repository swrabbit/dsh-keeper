/**
 * Keeper 面板的集中状态（第一片：面板壳层共享状态）。
 *
 * 定位：只收「被多个视图读取或改动」的状态。纯局部 UI 状态（单个抽屉展开、hover 预览、
 * 详情的动画中间态）继续留在各自视图里，避免 store 变成什么都装的口袋。
 *
 * 用法：面板外壳调用一次 `useKeeperStore()`，用同名变量解构出来，下游视图无需改写引用；
 * 后续批次再按域往里加字段，每一批都单独验证。
 */
import { React } from '../core/react.js';
import { readBootstrapCache, type KeeperBridge } from './bridge.js';
import { DRAWER_DEFAULT_WIDTH, readPrefList, readUiPrefs, readUpdateCache } from './prefs.js';
import { notificationPermission, readNotifyLog } from '../views/notify/notify-policy.js';

/**
 * 面板壳层共享状态：bootstrap 数据、加载错误、忙碌中、当前标签、会话选择、全局提示与对话框。
 *
 * `bridge` 只用于取首帧的快捷键文案（快速跳转键位），其余状态不依赖宿主句柄。
 */
export function useKeeperStore(bridge: KeeperBridge | null | undefined) {
  const [boot, setBoot] = React.useState(() => readBootstrapCache());
  const [loadError, setLoadError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [tab, setTab] = React.useState('sessions');
  const [selected, setSelected] = React.useState(() => new Set());
  const [toast, setToast] = React.useState(null);
  const [toastHovered, setToastHovered] = React.useState(false);
  const [confirm, setConfirm] = React.useState(null);
  const [outcome, setOutcome] = React.useState(null);
  const [tick, setTick] = React.useState(0);
  const [reloadKey, setReloadKey] = React.useState(0);

  // 会话域：列表过滤、排序、工作区分组折叠，以及分组动画用的几个定时器容器。
  const [query, setQuery] = React.useState('');
  const [sort, setSort] = React.useState(() => {
    const value = readUiPrefs().sort;
    return value === 'size' || value === 'title' ? value : 'updated';
  });
  const [sortOpen, setSortOpen] = React.useState(false);
  const [visiblePaths, setVisiblePaths] = React.useState(() => new Set(readPrefList('visiblePaths')));
  const [collapsedGroups, setCollapsedGroups] = React.useState(() => new Set(readPrefList('collapsedGroups')));
  const [closingGroups, setClosingGroups] = React.useState(() => new Set());
  const groupTimersRef = React.useRef(new Map());
  const groupNodeRefs = React.useRef(new Map());
  const openingGroupsRef = React.useRef(new Set());
  const [sessionStatusFilter, setSessionStatusFilter] = React.useState(() => {
    const value = readUiPrefs().sessionStatusFilter;
    return value === 'running' || value === 'archived' || value === 'blank' ? value : 'all';
  });

  // 插件域：筛选条件、插件清单与更新流程，以及详情展开/翻译缓存等面板渲染依赖。
  const [panelQuery, setPanelQuery] = React.useState('');
  const [scopeFilter, setScopeFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [originFilter, setOriginFilter] = React.useState('all');
  const [copiedId, setCopiedId] = React.useState(null);
  const [othersOpen, setOthersOpen] = React.useState(false);
  const [hidden, setHidden] = React.useState(() => new Set());
  const [inventory, setInventory] = React.useState(null);
  const [pluginUpdates, setPluginUpdates] = React.useState(() => readUpdateCache());
  const [updatesBannerClosed, setUpdatesBannerClosed] = React.useState(false);
  // 检查更新后临时只看有更新的插件；快照用于离开视图时还原用户原来的筛选。
  const [updatesOnly, setUpdatesOnly] = React.useState(false);
  const updatesOnlySnapshotRef = React.useRef(null);
  const [updatesBusy, setUpdatesBusy] = React.useState(false);
  const [updatesError, setUpdatesError] = React.useState('');
  const [updatingKey, setUpdatingKey] = React.useState('');
  // 鼠标停在哪一行的「可更新至」标签上：停在该标签时行级 tip 静音，只留标签自己的提示。
  const [updateTagHoverKey, setUpdateTagHoverKey] = React.useState('');
  const [pendingEffect, setPendingEffect] = React.useState(null);
  const [updatePhase, setUpdatePhase] = React.useState(null);
  // 本次更新已用秒数，由进度轮询累加，避免进行中的对话框只显示一句静止的话。
  const [updateElapsed, setUpdateElapsed] = React.useState(0);
  // 本次更新实际走哪个安装源：只在已经等久了时用来提示「换成镜像会快一些」。
  const [updateRegistry, setUpdateRegistry] = React.useState('');
  const [profileOverrides, setProfileOverrides] = React.useState([]);
  const [expandedPanels, setExpandedPanels] = React.useState(() => new Set());
  // 折叠时先保留详情块挂载一小段过渡，让网格行从 1fr 动画到 0fr 再卸载。
  const [closingDetails, setClosingDetails] = React.useState(() => new Set());
  const [translations, setTranslations] = React.useState({});

  // 抽屉域：搜索/统计抽屉共用宽度，以及拖拽时的宽度提示气泡。
  const [drawerWidth, setDrawerWidth] = React.useState(() => {
    const stored = Number(readUiPrefs().drawerWidth);
    return Number.isFinite(stored) && stored > 0 ? stored : DRAWER_DEFAULT_WIDTH;
  });
  const [drawerTip, setDrawerTip] = React.useState(null);

  // 通知域：权限、通知中心列表与展开量、帮助卡与一次性提示。
  const [notifyPermission, setNotifyPermission] = React.useState(() => notificationPermission());
  const [notifyHelpOpen, setNotifyHelpOpen] = React.useState(false);
  const [notifyBusy, setNotifyBusy] = React.useState(false);
  const [notifyLog, setNotifyLog] = React.useState(() => readNotifyLog());
  const [notifyVisible, setNotifyVisible] = React.useState(30);
  const [notifyCollapsed, setNotifyCollapsed] = React.useState(() => readUiPrefs().notifyCollapsed === true);
  const [notifyHint, setNotifyHint] = React.useState(null);

  // 搜索抽屉域：开关与关闭动画、抽屉矩形、查询条件与结果，以及中止请求用的两个 ref。
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchClosing, setSearchClosing] = React.useState(false);
  const [searchRect, setSearchRect] = React.useState(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchWorkspace, setSearchWorkspace] = React.useState('all');
  const [searchDays, setSearchDays] = React.useState(0);
  const [searchRoles, setSearchRoles] = React.useState('all');
  const [searchBusy, setSearchBusy] = React.useState(false);
  const [searchTouched, setSearchTouched] = React.useState(false);
  const [searchMatches, setSearchMatches] = React.useState([]);
  const [searchScanned, setSearchScanned] = React.useState(0);
  const [searchTruncated, setSearchTruncated] = React.useState(false);
  // 每次搜索自增，用于丢弃过期响应；查询条件签名用来判断是否需要重扫。
  const searchAbortRef = React.useRef(0);
  const searchSigRef = React.useRef('');

  // 统计抽屉域：统计范围（天）、工作区、指标、开关、关闭动画中间态与抽屉矩形。
  const [statsRange, setStatsRange] = React.useState(0);
  const [statsWorkspace, setStatsWorkspace] = React.useState('all');
  const [statsMetric, setStatsMetric] = React.useState('size');
  const [statsOpen, setStatsOpen] = React.useState(false);
  const [statsClosing, setStatsClosing] = React.useState(false);
  const [statsRect, setStatsRect] = React.useState(null);

  // 自动整理域：预览弹层的开关、预演结果、勾选集合、执行中与执行结果。
  const [autoCleanOpen, setAutoCleanOpen] = React.useState(false);
  const [autoCleanDraft, setAutoCleanDraft] = React.useState(null);
  const [autoCleanSelected, setAutoCleanSelected] = React.useState(() => new Set());
  const [autoCleanBusy, setAutoCleanBusy] = React.useState(false);
  const [autoCleanResult, setAutoCleanResult] = React.useState(null);

  // 杂项域：快速跳转键位（宿主订阅推送）、导出对话框的目标与格式。
  const [qjKeys, setQjKeys] = React.useState(() =>
    typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : [],
  );
  const [exportTarget, setExportTarget] = React.useState(null);
  const [exportMerge, setExportMerge] = React.useState(null);
  const [exportFormat, setExportFormat] = React.useState('md');

  return {
    boot,
    setBoot,
    loadError,
    setLoadError,
    busy,
    setBusy,
    tab,
    setTab,
    selected,
    setSelected,
    toast,
    setToast,
    toastHovered,
    setToastHovered,
    confirm,
    setConfirm,
    outcome,
    setOutcome,
    tick,
    setTick,
    reloadKey,
    setReloadKey,
    query,
    setQuery,
    sort,
    setSort,
    sortOpen,
    setSortOpen,
    visiblePaths,
    setVisiblePaths,
    collapsedGroups,
    setCollapsedGroups,
    closingGroups,
    setClosingGroups,
    groupTimersRef,
    groupNodeRefs,
    openingGroupsRef,
    sessionStatusFilter,
    setSessionStatusFilter,
    panelQuery,
    setPanelQuery,
    scopeFilter,
    setScopeFilter,
    statusFilter,
    setStatusFilter,
    originFilter,
    setOriginFilter,
    copiedId,
    setCopiedId,
    othersOpen,
    setOthersOpen,
    hidden,
    setHidden,
    inventory,
    setInventory,
    pluginUpdates,
    setPluginUpdates,
    updatesBannerClosed,
    setUpdatesBannerClosed,
    updatesOnly,
    setUpdatesOnly,
    updatesOnlySnapshotRef,
    updatesBusy,
    setUpdatesBusy,
    updatesError,
    setUpdatesError,
    updatingKey,
    setUpdatingKey,
    updateTagHoverKey,
    setUpdateTagHoverKey,
    pendingEffect,
    setPendingEffect,
    updatePhase,
    setUpdatePhase,
    updateElapsed,
    setUpdateElapsed,
    updateRegistry,
    setUpdateRegistry,
    profileOverrides,
    setProfileOverrides,
    expandedPanels,
    setExpandedPanels,
    closingDetails,
    setClosingDetails,
    translations,
    setTranslations,
    drawerWidth,
    setDrawerWidth,
    drawerTip,
    setDrawerTip,
    notifyPermission,
    setNotifyPermission,
    notifyHelpOpen,
    setNotifyHelpOpen,
    notifyBusy,
    setNotifyBusy,
    notifyLog,
    setNotifyLog,
    notifyVisible,
    setNotifyVisible,
    notifyCollapsed,
    setNotifyCollapsed,
    notifyHint,
    setNotifyHint,
    qjKeys,
    setQjKeys,
    exportTarget,
    setExportTarget,
    exportMerge,
    setExportMerge,
    exportFormat,
    setExportFormat,
    autoCleanOpen,
    setAutoCleanOpen,
    autoCleanDraft,
    setAutoCleanDraft,
    autoCleanSelected,
    setAutoCleanSelected,
    autoCleanBusy,
    setAutoCleanBusy,
    autoCleanResult,
    setAutoCleanResult,
    statsRange,
    setStatsRange,
    statsWorkspace,
    setStatsWorkspace,
    statsMetric,
    setStatsMetric,
    statsOpen,
    setStatsOpen,
    statsClosing,
    setStatsClosing,
    statsRect,
    setStatsRect,
    searchOpen,
    setSearchOpen,
    searchClosing,
    setSearchClosing,
    searchRect,
    setSearchRect,
    searchQuery,
    setSearchQuery,
    searchWorkspace,
    setSearchWorkspace,
    searchDays,
    setSearchDays,
    searchRoles,
    setSearchRoles,
    searchBusy,
    setSearchBusy,
    searchTouched,
    setSearchTouched,
    searchMatches,
    setSearchMatches,
    searchScanned,
    setSearchScanned,
    searchTruncated,
    setSearchTruncated,
    searchAbortRef,
    searchSigRef,
  };
}
