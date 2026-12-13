/**
 * DSH Keeper — client half.
 *
 * Registers the sidebar panel launcher, the main management panel, a
 * Settings → Plugins page and a row in the panel list's More menu. The UI is
 * built from plain React elements and host theme tokens only: no harness
 * client packages are required.
 */
(function dshKeeperModule() {
const NS = 'dsh-keeper';
const PANEL_ID = 'dsh-keeper';
const API_BASE = '/dsh-keeper/api/';
const LEGACY_BUNDLE = 'dsh-sidebar-studio';
/** Bundle names the keeper may be installed under; every self-protection check must recognize all of them. */
const SELF_BUNDLES = new Set(['dsh-keeper', 'dsh-keeper-plugin', LEGACY_BUNDLE]);
const STORAGE_PREFIX = 'dsh-keeper:';
const LEGACY_STORAGE_PREFIX = 'dsh-sidebar-studio:';

function migrateLegacyStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const suffix of ['ui-prefs', 'notify-cursor', 'notify-epoch', 'panel-memory']) {
      const newKey = STORAGE_PREFIX + suffix;
      if (window.localStorage.getItem(newKey) !== null) continue;
      const oldValue = window.localStorage.getItem(LEGACY_STORAGE_PREFIX + suffix);
      if (oldValue !== null) window.localStorage.setItem(newKey, oldValue);
    }
  } catch {
    /* best effort: a blocked localStorage must not stop the plugin */
  }
}
/** Reserved ids the visibility page manages beyond live panellist entries. */
const MORE_PANEL_ID = 'more';
const MORE_ROW_BROWSE = 'more.browse';
const MORE_ROW_CREATE = 'more.create';
const MORE_ROW_MARKER = 'data-dsh-keeper-more-row';
/** The built-in [plugins] entry is hard-pinned by the host; we hide it via CSS. */
const PLUGINS_PANEL_ID = 'plugins';

/** Sort choices for the sessions toolbar, in display order (labels via t). */
const SORT_OPTIONS = [
  { id: 'updated', key: 'sortUpdated' },
  { id: 'size', key: 'sortSize' },
  { id: 'title', key: 'sortTitle' },
];

/** Assigned in the module factory; every component reads it from here. */
let React = null;

const DICT = {
  zh: {
    panelName: 'DSH 管家',
    mainTitle: 'DSH 管家',
    mainSubtitle: '统一管理工作区会话、插件、侧栏入口与通知',
    tabSessions: '会话管理',
    tabTrash: '回收站',
    tabPanels: '插件管理',
    tabNotify: '通知管理',
    tabStats: '统计',
    statsRangeAll: '全部',
    statsRange7: '近 7 天',
    statsRange30: '近 30 天',
    statsWorkspace: '工作区',
    statsWorkspaceAll: '全部工作区',
    statsTotal: '会话总数',
    statsRunning: '运行中',
    statsBlank: '空会话',
    statsArchived: '已归档',
    statsSize: '总占用',
    statsMessages: '总消息数',
    statsTopSize: '按大小排行',
    statsTopMessages: '按消息数排行',
    statsTopEmpty: '当前筛选下没有会话。',
    statsWorkspaces: '按工作区',
    statsColWorkspace: '工作区',
    statsColSessions: '会话',
    statsColRunning: '运行中',
    statsColSize: '占用',
    statsColMessages: '消息',
    statsColLast: '最近活动',
    statsColStatus: '状态',
    statsColCreated: '创建时间',
    statsExport: '导出 CSV',
    statsExported: 'CSV 已开始下载',
    statsExportFailed: '导出 CSV 失败',
    statsSessionColumn: '会话',
    searchEntry: '搜索会话内容',
    searchTitle: '内容搜索',
    searchPlaceholder: '搜索会话正文…',
    searchAllTime: '全部时间',
    searchTime7: '近 7 天',
    searchTime30: '近 30 天',
    searchRolesUser: '仅用户消息',
    searchHint: '扫描会话正文，不搜索思考过程；结果最多 100 条。',
    searchScanning: '正在搜索对话内容…',
    searchScanned: '已扫描 {n} 个会话',
    searchSummary: '找到 {n} 条结果 · 涉及 {m} 个会话',
    searchEmpty: '没有找到匹配内容',
    searchEmptyHint: '试试更短的关键词，或切换工作区、时间范围。',
    searchTruncated: '已达结果上限或时间预算，结果可能不完整。',
    searchSessionMeta: '{workspace} · {time} · {n} 条',
    searchRoleUser: '用户',
    searchRoleAssistant: '助手',
    searchFoot: '结果上限 100 条 · 仅扫描本机会话',
    searchEscHint: 'Esc 关闭',
    searchFailed: '搜索失败，请重试。',
    backupTitle: '备份与恢复',
    backupHint: '把插件设置、回收站、通知历史和第三方插件清单打包；恢复前会校验并预览内容。',
    backupExportButton: '导出备份',
    backupCardMeta: '不含会话日志与插件安装包',
    backupExportNow: '现在导出',
    backupRestore: '从备份恢复',
    backupNever: '还没有做过备份，建议先导出一次。',
    backupLast: '上次备份：{time} · {size}',
    backupOpenFolder: '打开文件夹',
    backupExportTitle: '导出备份',
    backupExportIntro: '生成一个 {fmt} 备份文件，默认保存到 DSH 管家的备份目录。不包含会话日志和插件安装包。',
    backupExportSave: '导出并保存',
    backupEstimateHint: '导出后可在「从备份恢复」中选择该文件，先预览内容再恢复。',
    backupSaveDirLabel: '备份文件存储位置：',
    backupRestoreDefault: '恢复默认',
    backupChange: '更改',
    backupPickDirFailed: '无法打开目录选择器，已恢复默认路径。',
    backupTrashHintLine: '条目与元数据，恢复后可继续还原',
    backupNotificationsHintLine: '当前浏览器保存的通知记录与已读状态',
    backupPluginsHintLine: '仅名称、版本和启用状态；恢复时不会自动安装',
    backupSettings: '插件设置',
    backupSettingsHint: '删除行为、侧栏隐藏项、通知设置、自动整理规则等',
    backupMust: '必含',
    backupTrash: '回收站',
    backupTrashHint: '{n} 项 · {size}',
    backupNotifications: '通知历史',
    backupNotificationsHint: '{n} 条',
    backupPlugins: '第三方插件清单',
    backupPluginsHint: '{n} 个',
    backupEstimate: '预计备份大小约 {size}。',
    backupExportedToast: '备份成功：{name}',
    backupRestoreTitle: '从备份恢复',
    backupRestoreIntro: '先校验备份，再选择要恢复的内容。恢复不会包含会话日志。',
    backupSelect: '选择要恢复的备份',
    backupListHint: '共 {n} 份备份，按时间倒序；已默认选中最新一份，点选后按「确定」查看详情。',
    backupDelete: '删除',
    backupDeleteAria: '删除备份 {name}',
    backupDeleteTitle: '删除备份？',
    backupDeleteHint: '删除后不可恢复。',
    backupEmpty: '备份目录里还没有备份。',
    backupFromOther: '导入其他位置的备份…',
    backupNeedRestart: '宿主还未加载新版本，请完全退出并重启 DSH 后再试。',
    backupPickOtherInvalid: '请选择本插件导出的 .tar.gz 备份文件。',
    backupFileLabel: '备份文件',
    backupInfo: '备份信息',
    backupSource: '备份来源',
    backupSourceValue: 'DSH 管家 v{v} · 宿主 {host}',
    backupContents: '恢复内容',
    backupConflict: '回收站冲突',
    backupConflictHint: '备份中的条目与当前回收站同名时的处理方式。',
    backupSkip: '跳过（推荐）',
    backupOverwrite: '覆盖',
    backupRename: '重命名',
    backupPluginsTitle: '备份中的第三方插件',
    backupPluginsHint2: '只安装备份中「未安装」的插件；已安装不同版本保持现状，失败会继续并显示原因。',
    backupSettingsMeta: '覆盖当前设置',
    backupNotificationsMeta: '合并去重',
    backupCopyInstall: '复制安装命令',
    backupCopied: '已复制',
    backupNoMissingPlugins: '没有需要安装的插件',
    backupAlready: '已存在',
    backupInstall: '待安装',
    backupKeep: '保持现状（{v}）',
    backupKept: '保持现状',
    backupInstalled: '已安装',
    backupInstallFailed: '安装失败：{reason}',
    backupProgress: '恢复进度',
    backupInProgress: '正在恢复…',
    backupDataRestored: '数据已恢复',
    backupFailedCount: ' · {n} 个插件失败',
    backupStageSettings: '插件设置',
    backupStageTrash: '回收站',
    backupStageNotifications: '通知历史',
    backupStagePlugins: '插件安装',
    backupStageDone: '完成',
    backupMergedCount: '已合并 {n} 条',
    backupInstalledCount: '{n} 个已安装',
    backupStageWaiting: '等待',
    backupStageRunning: '进行中…',
    backupStageMerging: '合并中',
    backupStageInstalling: '安装中…',
    backupStageSkipped: '未选择',
    backupStageFailed: '失败',
    backupInterrupted: '恢复中断',
    backupWarn: '恢复会覆盖当前设置并写入回收站条目；建议恢复前先导出一次当前状态。安装插件需要联网，失败不影响已恢复的数据。',
    backupCancelRemaining: '取消剩余安装',
    backupClose: '关闭',
    backupDone: '完成',
    backupBack: '返回',
    backupStart: '开始恢复',
    backupOk: '确定',
    backupCheckOk: '校验通过',
    backupReselect: '重新选择文件',
    backupCancelled: '已取消',
    drawerResize: '拖动调整宽度',
    drawerResizeHint: '拖动调整宽度，双击恢复默认',
    drawerResetWidth: '恢复默认宽度',
    quickJump: '快速跳转',
    quickJumpTitle: 'DSH 管家 · 快速跳转',
    quickJumpPlaceholder: '搜索会话、对话内容、工作区、设置或操作…',
    quickJumpHint: 'Esc 关闭 · Enter 打开 · ↑↓ 选择',
    quickJumpEmpty: '没有匹配结果',
    quickJumpGroupActions: 'DSH 管家',
  quickJumpGroupSettings: '设置',
    quickJumpGroupWorkspaces: '工作区',
    quickJumpGroupSessions: '会话',
    quickJumpGroupContent: '对话内容',
    quickJumpSearching: '正在搜索对话内容…',
    quickJumpScanned: '已扫描 {n} 个会话',
    quickJumpRoleUser: '用户',
    quickJumpRoleAssistant: '助手',
    quickJumpGroupPlugins: '其他插件',
    quickJumpGroupTrash: '回收站',
    quickJumpArchived: '已归档',
    quickJumpSubagent: '子会话',
    quickJumpCopyId: '复制 ID',
    quickJumpCopied: '已复制 Session ID',
    quickJumpRestored: '已恢复「{name}」到原工作区',
    quickJumpRestoreFailed: '恢复失败：{message}',
    quickJumpMarkRead: '全部标为已读',
    quickJumpMarkedRead: '通知均已标为已读',
    quickJumpClearHistory: '清空通知历史',
    quickJumpHistoryCleared: '通知历史已清空',
    quickJumpOpenDataDir: '打开数据目录',
    quickJumpOpenDataDirFailed: '无法打开数据目录。',
    quickJumpOpenTab: '打开{name}',
    quickJumpSettings: '打开 DSH 管家设置',
    quickJumpRefresh: '刷新数据',
    quickJumpKeysHint: '可在「设置 → DSH 管家 → 快捷键」修改',
    quickJumpChipAll: '全部',
    quickJumpChipActions: '管家',
  quickJumpChipSettings: '设置',
    quickJumpChipPlugins: '插件',
    quickJumpChipWorkspaces: '工作区',
    quickJumpChipSessions: '会话',
    quickJumpLoading: '加载中…',
    shortcutTitle: '快捷键',
    shortcutHint: '快速跳转的快捷键，点击右侧键位进行录制。',
    shortcutRecordModifier: '请至少按住一个修饰键（Ctrl / Alt / Shift / ⌘）。',
    shortcutRecordInvalid: '该组合键不可用：{reason}',
    shortcutRecordConflict: '与「{names}」冲突，请换一个组合键。',
    shortcutSaved: '快捷键已保存',
    shortcutReset: '重置',
    shortcutResetDone: '已恢复默认快捷键',
    shortcutRecording: '按键盘输入快捷键',
    shortcutClear: '清除',
    shortcutCleared: '已清除快捷键',
    shortcutEmptyText: '点击录制',
    shortcutSaveFailed: '快捷键保存失败：{message}',
    notifySubtitle: '设置任务提醒方式、静音规则，并查看通知历史。',
    notifyEnabled: '启用通知',
    notifyEnabledHint: '关闭后不再发送任何提醒。',
    notifyChannels: '提醒方式',
    notifyChannelsHint: '「横幅」即系统通知，需先在上方授权；开启后任务完成或失败时会弹出提醒。',
    notifyChannelBanner: '横幅',
    notifyChannelSound: '声音',
    notifySoundHint: '打开后，不论 DSH 在前台或后台，你都会收到声音提示。',
    notifyVolume: '音量设置',
    notifySounds: '提示音',
    notifySoundDefault: '默认',
    notifySoundPlay: '播放声音',
    notifySoundPick: '自定义声音（mp3 / wav / ogg）',
    notifySoundClear: '恢复默认声音',
    notifySoundSaved: '自定义提示音已保存',
    notifySoundSaveFailed: '保存提示音失败',
    notifySoundResetDone: '已恢复默认提示音',
    notifySoundTooLarge: '音频文件不能超过 2 MB',
    notifyDesktopTitle: '桌面通知',
    notifyStatusGranted: '已授权',
    notifyStatusGrantedText: '可以接收系统通知',
    notifyStatusDefault: '尚未授权',
    notifyStatusDefaultText: '授权后可以接收系统通知',
    notifyStatusDenied: '已被拒绝',
    notifyStatusDeniedText: '通知权限已关闭，请手动开启',
    notifyStatusUnsupported: '不支持',
    notifyStatusUnsupportedText: '当前环境无法使用系统通知',
    notifyRecheck: '重新检测',
    notifyHelp: '如何开启',
    notifyHelpTitle: '开启系统通知',
    notifyHelpWinStep1: '打开「设置 → 系统 → 通知」',
    notifyHelpWinStep2: '找到 DeepSeek Harness，打开「通知」',
    notifyHelpWinStep3: '检查「勿扰」或「专注助手」是否拦截',
    notifyHelpMacStep1: '打开「系统设置 → 通知」',
    notifyHelpMacStep2: '找到 DeepSeek Harness，允许通知',
    notifyHelpMacStep3: '检查「专注模式」是否拦截',
    notifyHelpWebStep1: '点击地址栏左侧的站点图标',
    notifyHelpWebStep2: '把「通知」改为「允许」',
    notifyHelpWebStep3: '回到本页，点「重新检测」',
    notifyHelpCopyPath: '复制设置路径',
    notifyHelpCopied: '已复制。按 Win+R 粘贴后回车，即可打开通知设置',
    notifyRecheckDefault: '仍未授权，请点「授权系统通知」',
    notifyRecheckDenied: '通知权限仍关闭，请点「如何开启」在系统设置中允许',
    notifyRecheckHelp: '仍未授权，请按上述步骤开启后重试',
    notifyRequestPermission: '授权系统通知',
    notifyTestShort: '发送测试',
    notifyTestSent: '测试通知已发送，声音已播放；无横幅请检查系统通知设置',
    notifyTestFailed: '测试通知未能触发，请检查系统通知权限',
    notifyTestTitle: 'DSH 管家测试通知',
    notifyTestBody: '通知与声音工作正常。',
    notifyDone: '任务完成',
    notifyAsk: '等待操作',
    notifyInterrupt: '异常打断',
    notifyCleanup: '自动整理',
    notifySystemHint: '打开后，只有当 DSH 在后台或失焦时，你才会收到横幅提示。',
    notifyBehavior: '通知点击',
    notifyOpenOnClick: '打开对应会话',
    notifyOpenOnClickHint: '点击通知时切换到该会话。',
    notifyReset: '恢复默认设置',
    notifyResetDone: '通知设置已恢复默认',
    notifyUndone: '已撤销，通知设置恢复到重置前的状态。',
    notifySaveFailed: '保存通知设置失败',
    notifyHostStale: '通知服务未就绪：请完全退出并重启 DSH 桌面端后刷新。',
    notifyPermissionGrantedToast: '已获得系统通知权限',
    notifyPermissionDeniedToast: '系统通知权限被拒绝，可在系统设置中开启',
    notifyDoneSuffix: '任务完成',
    notifyErrorSuffix: '任务失败',
    notifyStoppedSuffix: '任务中断',
    notifyAskSuffix: '等待操作',
    notifyDoneBody: '可返回 DSH 查看结果。',
    notifyStoppedBody: '任务已停止，可返回 DSH 查看详情。',
    notifyErrorBody: '任务失败：{detail}，可返回 DSH 查看详情。',
    notifyErrorBodyPlain: '任务失败，可返回 DSH 查看详情。',
    notifyAskApprovalBody: '需要你确认操作，请返回 DSH 继续。',
    notifyAskQuestionsBody: '有 {n} 个问题待回答，请返回 DSH 继续。',
    notifyAskGenericBody: '请返回 DSH 继续。',
    notifyUntitled: '未命名会话',
    notifyCenter: '通知中心',
    notifyCenterEmpty: '还没有通知。任务结束、失败或等待输入时会出现在这里。',
    notifyCenterHint: '记录只保存在本机；点击条目可打开对应会话。',
    unreadDotAria: '有未读通知',
    notifyRecordLabel: '记录通知历史',
    notifyRecordHint: '关闭后不再记录新的提醒；已有记录保留，横幅与提示音不受影响。',
    notifyRecordOffEmpty: '通知历史已关闭。',
    notifyRetentionLabel: '保留时长',
    notifyRetentionHint: '超过该时长的记录会自动清理，最多 500 条。',
    notifyRetention7: '7 天',
    notifyRetention30: '30 天',
    notifyRetention90: '90 天',
    notifyRetentionForever: '永久',
    notifyMarkAllRead: '全部标为已读',
    notifyClearHistory: '清空记录',
    notifyUnreadN: '{n} 条未读',
    notifyLoadedN: '已加载 {n} 条',
    notifyLoadedAll: '已全部加载',
    notifyTotalN: '共 {n} 条记录',
    notifyShowingRecentN: '显示最近 {n} 条',
    notifyCollapse: '收起',
    notifyExpand: '展开',
    notifyCollapsedCount: '{n} 条记录',
    notifyMutedTag: '已静音',
    quietTitle: '静音规则',
    quietEnabled: '启用免打扰时段',
    quietEnabledHint: '每天在设定时段内不弹桌面横幅、不播放提示音；提醒仍会记入通知中心，可随时回看。开始时间晚于结束时间表示跨天（如 22:00–08:00）。',
    quietStart: '开始时间',
    quietEnd: '结束时间',
    muteDone: '静音「任务完成」提醒',
    muteDoneHint: '只静音「任务完成」这一类提醒；「失败/异常打断」「等待操作」不受影响，照常提醒。适合长任务跑完不想被打断、但出问题仍要知道的场景。',
    muteWorkspaces: '按工作区静音',
    muteWorkspacesHint: '勾选的工作区里产生的提醒只写入通知中心，不弹横幅、不响提示音；未勾选的工作区不受影响。适合把某个工作区当作后台批量处理时使用。',
    noWorkspaces: '还没有工作区。',
    sortUpdated: '按最近活动',
    sortSize: '按占用大小',
    sortTitle: '按标题',
    sortLabel: '排序方式',
    sessionFilterLabel: '按状态筛选',
    expandGroup: '展开分组',
    collapseGroup: '折叠分组',
    panelEntryHint: '控制该入口是否显示在侧栏（不影响插件是否启用）。',
    panelEntryToggle: '在侧栏显示「{name}」',
    panelCheckUpdates: '检查更新',
    panelUpdateCheckHint: '通过 npm 检查第三方插件的可用更新。',
    panelUpdatesChecking: '检查中…',
    panelUpdatesUpToDate: '检查完成：所有插件包都已是最新。',
    panelUpdatesToastFound: '检查完成：发现 {n} 个可更新插件包。',
    panelUpdatesToastFoundOne: '检查完成：发现 1 个可更新插件包。',
    panelUpdatesFailed: '检查更新失败，请稍后重试。',
    panelUpdateAvailable: '可更新至',
    panelUpdateClickHint: '点击进行更新',
    panelUpdating: '更新中…',
    panelUpdatePhaseChecking: '检查版本',
    panelUpdatePhaseRemoving: '移除旧版',
    panelUpdatePhaseInstalling: '安装中',
    panelUpdatePhaseRestoring: '回滚',
    panelUpdateTitle: '更新插件',
    panelUpdateBody: '将把「{name}」从 {from} 更新到 {to}。更新后立即生效；失败会保留当前版本。',
    panelUpdateConfirm: '更新',
    panelUpdateDoneTitle: '更新完成',
  panelUpdateRunningTitle: '正在更新',
  panelUpdateRunningBody: '将插件「{name}」从 {from} 更新至 {to}',
  panelUpdatePhaseElapsed: '已用 {sec} 秒',
  panelUpdateRunningLong: '耗时比预期长，仍在进行中，请再稍等。',
  panelUpdateRunningStuck: '长时间没有响应，可以先关闭此窗口，稍后到插件管理页重试。',
  panelUpdateBackground: '在后台继续',
  panelUpdateBackgroundToast: '更新在后台继续，完成后会提示结果。',
    panelUpdateDoneBody:
      '「{name}」已更新到 v{to}。侧边栏入口正在重新加载，通常几秒内出现；若长时间未出现，可刷新页面。',
    panelUpdateDoneBodyGeneric:
      '「{name}」已更新到 v{to}。插件正在重新加载，通常几秒内生效；若未恢复，可刷新页面。',
    panelUpdateWait: '等待生效',
    panelUpdateFailed: '更新失败',
    panelUpdateFailedBody: '{message} 当前版本已保留，可稍后重试。',
    panelUpdateRetry: '重试',
    panelUpdateOk: '知道了',
    reloadPage: '刷新页面',
    panelUpdatesFound: '可更新插件包（{n}）',
    panelUpdatesManualHint: '更新会直接安装新版本；失败时保留当前版本。',
    panelUpdatesBanner: '发现 {n} 个可更新插件包：{names}。可点击行内「更新」直接安装。',
    panelUpdatesShowing: '正在显示 {n} 个可更新插件包：{names}。',
    panelUpdatesShowAll: '关闭筛选',
    panelLatestVersion: '最新版本',
    selectAll: '全选',
    clearAll: '取消全选',
    clearSelection: '取消选择',
    selectedN: '已选 {n} 项',
    archive: '归档',
    unarchive: '取消归档',
    moveToTrash: '移入回收站',
    deleteSession: '删除会话',
    deleteSessionHint: '永久删除该会话：日志、缓存与索引一并清理，不可恢复',
    restore: '恢复',
    purge: '彻底删除',
    open: '打开',
    exportAction: '导出',
    autoClean: '会话自动整理',
    autoCleanTitle: '会话自动整理',
    autoCleanMaster: '自动整理',
    autoCleanHintOn: '按当前规则生成建议，可预览再执行。',
    autoCleanHintOff: '开启后才能调整规则和执行，关闭时不会做任何清理。',
    autoCleanOffInfo: '自动整理已关闭，不会评估或清理任何会话。',
    autoCleanOffHint: '开启后可勾选执行。',
    autoCleanExcludeCount: '已排除 {n} / 共 {total}',
    autoCleanExpand: '展开',
    autoCleanCollapse: '收起',
    autoCleanRuleSummary: '满足任一条件：{conditions}；动作：{action}；排除：{exclude}。',
    autoCleanTipConditions: '满足任一条件：',
    autoCleanTipAction: '动作：',
    autoCleanTipExclude: '排除：',
    autoCleanCondIdle: '闲置 ≥{n} 天',
    autoCleanCondSize: '大小 ≥{n} MB',
    autoCleanCondBlank: '空会话（无消息）',
    autoCleanCondNone: '未设置触发条件',
    autoCleanExcludeNone: '不排除',
    autoCleanExcludeMore: '等 {n} 个',
    autoCleanListSeparator: '、',
    autoCleanIdleLabel: '闲置天数',
    autoCleanIdleHint: '超过该天数未活动（0 表示不启用）',
    autoCleanSizeLabel: '大小阈值',
    autoCleanSizeUnit: 'MB',
    autoCleanDaysUnit: '天',
    autoCleanIncrease: '增加',
    autoCleanDecrease: '减少',
    autoCleanSizeHint: '大于该大小（0 表示不启用）',
    autoCleanBlankLabel: '包含空会话',
    autoCleanBlankHint: '没有消息内容的会话',
    autoCleanActionLabel: '执行动作',
    autoCleanArchive: '归档',
    autoCleanTrash: '移入回收站',
    autoCleanExcludeLabel: '排除工作区',
    autoCleanPreview: '建议整理',
    autoCleanSelectAll: '全选',
    autoCleanClear: '取消全选',
    autoCleanOnlyBlank: '仅清理空会话',
    autoCleanSelected: '已选 {n} 个 · 合计 {size}',
    autoCleanRun: '确认执行',
    autoCleanRunning: '正在整理…',
    autoCleanTooMany: '一次最多整理 100 个会话，请分批执行',
    autoCleanResultTitle: '整理结果',
    autoCleanResultDone: '已处理 {n} 个会话',
    autoCleanResultFailed: '失败 {n} 个',
    autoCleanResultMore: '还有 {n} 条',
    autoCleanResultClose: '完成',
    autoCleanReasonIdle: '闲置 {n} 天',
    autoCleanReasonSize: '大于 {size}',
    autoCleanReasonBlank: '空会话',
    autoCleanDoneArchived: '已归档 {n} 个会话',
    autoCleanDoneTrashed: '已移入回收站 {n} 个会话',
    autoCleanFailed: '整理失败，请稍后重试',
    autoCleanScanned: '已扫描 {n} 个会话',
    autoCleanHit: '命中 {n}',
    autoCleanExcludeLine: '已排除：{items}',
    autoCleanExcludeRunning: '运行中 {n}',
    autoCleanExcludeArchived: '已归档 {n}',
    autoCleanExcludePinned: '置顶 {n}',
    autoCleanExcludeCurrent: '当前打开 {n}',
    autoCleanEmptyTitle: '没有符合条件的会话',
    autoCleanEmptyHint: '当前规则：闲置 ≥{days}、大小 ≥{size}、空会话{blank}；调整规则后会自动更新。',
    autoCleanBlankIncluded: '已包含',
    autoCleanBlankExcluded: '未包含',
    cleanBlankConfirmTitle: '清理空会话',
    cleanBlankConfirmBody: '将把 {n} 个空会话（约 {size}）移入回收站，之后可以恢复。',
    showPath: '显示路径',
    hidePath: '隐藏路径',
    openPath: '打开路径',
    openPathRestart: '打开路径失败：宿主模块还是旧版本，请完全退出并重启 DSH 后再试。',
    openSessionFailed: '无法打开该会话，请刷新后重试。',
    openSessionHint: '点击可在工作区中打开此会话',
    archiveSessionHint: '归档后从列表隐藏，可在归档筛选里找回',
    unarchiveSessionHint: '取消归档，重新显示在会话列表',
    trashSessionHint: '先移入回收站，彻底删除前还可恢复',
    rowPreviewFoot: '点击标题打开会话；右侧按钮可直接{actions}。',
  rowPreviewEnabled: '会话行悬停预览',
  rowPreviewEnabledHint: '悬停会话行时显示摘要卡片；关闭后不再弹出。',
  rowPreviewDelay: '预览延迟',
  rowPreviewDelayHint: '悬停多久后显示卡片，时间越短越灵敏。',
  rowPreviewDelayValue: '{ms} 毫秒',
    rowPreviewUpdated: '更新于 {time}',
    exportSessionHint: '选择格式后导出该会话',
    emptyTrash: '清空回收站',
    trashEmptied: '回收站已清空',
    refresh: '刷新',
    refreshed: '已刷新',
    loading: '正在加载…',
    loadFailed: '加载失败：{msg}',
    retry: '重试',
    noSessions: '当前工作区还没有会话。',
    noVisibleSessions: '没有匹配的会话。',
    noTrash: '回收站是空的。',
    running: '运行中',
    archived: '已归档',
    blank: '空会话',
    messagesN: '{n} 条消息',
    workspaceGroup: '{n} 个会话',
    defaultWorkspace: '默认工作区',
    total: '共 {n} 个会话 · 占用 {size}',
    movedToTrash: '已移入回收站 {n} 项',
    archivedMsg: '已归档 {n} 项',
    restoredMsg: '已恢复 {n} 项',
    restoreFailedTitle: '恢复失败',
    restorePartialTitle: '部分会话未能恢复',
    restorePartial: '已恢复 {ok} 个，{fail} 个失败',
    restoreFailedHint: '未能恢复以下会话：',
    purgedMsg: '已彻底删除 {n} 项',
    deletedMsg: '已删除 {n} 个会话',
    cleanedMsg: '已清理 {n} 个空会话',
    undo: '撤销',
    confirmPurgeTitle: '彻底删除会话？',
    confirmPurgeBody: '将从磁盘永久删除 {n} 个会话（约 {size}）。此操作不可撤销，删除后重启也不会恢复。',
    confirmEmptyTitle: '清空回收站？',
    confirmEmptyBody: '将永久删除回收站中全部 {n} 个会话（约 {size}），此操作不可撤销。',
    confirmDeleteTitle: '删除会话？',
    confirmDeleteBody: '将永久删除 {n} 个会话（约 {size}），并清理其日志、缓存与索引。此操作不可撤销，删除后重启也不会恢复。',
    confirmTrashTitle: '移入回收站？',
    confirmTrashBody: '将把 {n} 个会话（约 {size}）移入回收站，可随时恢复。',
    confirmClearNotifyTitle: '清空通知历史？',
    confirmClearNotifyBody: '将清除当前保存的通知历史与已读状态，此操作不可撤销。',
    confirmClearNotifyAction: '清空',
    deleteFailedTitle: '部分会话未删除',
    purgeFailedTitle: '部分会话未彻底删除',
    purgePartial: '已彻底删除 {ok} 个，{fail} 个失败',
    cleanPartial: '已清理 {ok} 个，{fail} 个失败',
    previewExpand: '展开全部 {n} 个',
    previewCollapse: '收起',
    deleteWorkspaces: '所属工作区：{names}',
    deletePartial: '已删除 {ok} 个，{fail} 个失败',
    workspacesN: '{n} 个工作区',
    cancel: '取消',
    confirm: '确认删除',
    close: '关闭',
    panelsHint: '开关只控制侧栏入口的显示，插件仍会加载。要停用或卸载，点该行的「禁用」或「卸载」。',
    moreMenu: '更多',
    moreMenuMeta: '侧栏面板列表底部的分组菜单',
    moreBrowse: '浏览更多插件',
    moreCreate: '创建你的插件',
    moreRowsHint: '「更多」隐藏后，这个快捷入口也会一起隐藏。',
    openPluginsPanel: '打开官方插件面板',
    menuTag: '菜单',
    shortcutTag: '快捷',
    builtinTagHint: '由 DSH 内置提供，无法卸载（仍可从侧栏隐藏）。',
    menuTagHint: '侧栏底部的分组菜单。',
    shortcutTagHint: '该菜单内的快捷入口。',
    autoHiddenTag: '随子项隐藏',
    autoHiddenHint:
      '两个快捷入口都隐藏后，「更多」会自动隐藏；打开任一快捷入口即可恢复。',
    panelsSearchPlaceholder: '搜索插件名称、包名或入口 id…',
    panelsSearchEmpty: '没有匹配的插件。',
    backToTop: '回到顶部',
    panelExpand: '展开详情',
    panelCollapse: '折叠详情',
    expandAllDetails: '全部展开',
    collapseAllDetails: '全部折叠',
    panelPkgFull: '完整包名',
    panelEntryId: '入口 id',
    panelVersion: '版本',
    panelOrigin: '来源',
    panelSource: '安装方式',
    panelLoadState: '加载状态',
    panelReadOnly: '只读原因',
    panelRemovable: '是否可卸载',
    panelOpen: '打开面板',
    panelCopyId: '复制 id',
    panelCopied: '已复制 id',
    panelBuiltin: '内置',
    panelOfficial: '官方',
    panelPreset: '预设',
    panelThirdParty: '第三方',
    panelLocal: '本地',
    panelStateActive: '已启用',
    panelStateDisabled: '已禁用',
    panelStateFailed: '加载失败',
    panelStateReadOnly: '由管理端管理',
    panelStateUnaddressable: '不可寻址（由插件管理系统统一处理，不能单独启停或打开）',
    panelStatePresetManaged: '由预设管理（随所属预设启停）',
    panelPhasePending: '等待加载',
    panelPhaseLoading: '加载中',
    panelPhaseActive: '已启用',
    panelPhaseFailed: '加载失败',
    panelPhaseUnloading: '卸载中',
    panelPhaseNotLoaded: '未加载',
    panelPhaseBuiltin: '随应用加载',
    panelReasonManaged: '受管理端控制，不能在此启停',
    panelReasonPreset: '由预设控制，随所属预设启停',
    panelReasonUnaddressable: '不可单独寻址，不能在此启停',
    panelReasonConditional: '由运行条件决定，当前未启用',
    panelReasonManualDisabled: '已在 profile 手动禁用，可在此启用',
    panelReasonDefaultDisabled: '默认关闭，可在此启用',
    panelYes: '是',
    panelNo: '否',
    panelNoDescription: '该插件没有提供描述。',
    panelDetailsFailed: '详情加载失败。',
    panelInventoryUnavailable: '无法读取插件清单，当前仅显示侧栏入口。',
    translateToZh: '译成中文',
    showOriginalDesc: '显示原文',
    showTranslatedDesc: '显示译文',
    translating: '翻译中…',
    retryTranslate: '重试翻译',
    translateFailed: '翻译失败，请稍后重试。',
    translateRestart: '翻译接口未加载：请完全退出并重启 DSH 桌面端后再试。',
  panelInventoryRestart: '插件清单接口未加载：请完全退出并重启 DSH 桌面端后刷新。',
  othersTitle: '其他已加载插件',
  enabledPanelsTitle: '侧栏面板插件',
  uninstallLockedBuiltin: 'DSH 内置插件，随客户端提供，无法卸载。',
  uninstallLockedSelf: 'DSH 管家不能在自身界面卸载，可在插件管理器中操作。',
  uninstallLockedNoBundle: '该插件没有独立的插件包，无法卸载。',
  uninstallLockedManaged: '由 DSH 管理（只读或受保护），不能卸载。',
  uninstallLockedBuiltinShort: '内置插件',
  uninstallLockedSelfShort: '插件自身',
  uninstallLockedNoBundleShort: '无独立插件包',
  uninstallLockedManagedShort: '由 DSH 管理',
  tagEnabled: '已启用',
  tagLoading: '未加载',
  tagFailed: '加载失败',
  tagDisabled: '已禁用',
  tagBuiltin: '内置',
  scopeAll: '全部',
  scopeGlobal: '全局',
  scopeSession: '会话',
  scopeBoth: '全局 · 会话',
  scopeTitle: '作用域',
  scopeGlobalHint: '由 DSH 主程序加载，应用范围内常驻，不随会话预设变化。',
  scopeSessionHint: '由 Agent 预设加载，只在启用该预设的会话里生效。',
  scopeBothHint: '全局层与 Agent 预设里都包含这一项；列表里的启停只作用于全局层。',
  tagDisabledHint: '该插件已在 profile 中被禁用；启用后需要重启 DSH 才生效。',
  tagLoadingHint: '插件正在装载、等待装载或卸载，稍后刷新可看到最新状态。',
  tagFailedHint: '插件加载出错，展开详情查看原因，或重启 DSH 后重试。',
  scopePresetManagedHint: '该项属于 Agent 预设，不能在这里启停；请到「设置 → Agent 预设」调整。',
  scopePresets: '所属预设',
  scopePresetManaged: '由 Agent 预设管理',
  scopeConditional: '条件启用',
  scopeDefaultPreset: '默认',
  scopeFilterLabel: '按作用域筛选',
  originAll: '全部来源',
  statusEnabled: '已启用',
  statusDisabled: '已禁用',
  enablePlugin: '启用',
  disablePlugin: '禁用',
  uninstallPlugin: '卸载',
  cannotUninstall: '不可卸载',
  selfPlugin: 'DSH 管家自身受保护，不能在此禁用或卸载。',
  readonlyPlugin: '该插件只读，需在插件管理器中修改。',
  uninstallConfirmTitle: '卸载插件',
  uninstallConfirmBody: '将卸载 {name} 及其侧栏入口。此操作会修改 profile 并重新加载，可能需要重启 DSH。',
  uninstallConfirmAction: '确认卸载',
  uninstalledMsg: '已卸载 {name}',
  actionRestart: '操作已提交，请完全退出并重启 DSH 后生效。',
    presetLean: '精简侧栏',
    presetAll: '全部显示',
    resetPanels: '恢复侧栏入口显示',
  resetPanelsHint: '仅恢复侧栏入口显示，不影响其他设置。',
  resetPanelsAllShown: '所有侧栏入口都已显示。',
    conflictTitle: '入口名称冲突',
    conflictBody: '以下入口使用了相同名称，隐藏其中一个会同时隐藏同名的另一个：{names}',
    entryHidden: '「DSH 管家」入口当前已隐藏，你仍可从设置页恢复。',
    showEntry: '重新显示入口',
    trashHint: '删除的会话会先进入这里，可在彻底删除前恢复。',
    deletedAt: '删除于 {time}',
    exportStart: '正在导出…',
    exportDone: '已导出会话日志',
    exportDialogTitle: '导出会话',
    exportDialogHint: '选择导出格式',
    exportMergeTitle: '合并导出',
    exportMergeHint: '将勾选的 {n} 个会话合并导出为一个文件。',
    exportMergeDone: '已合并导出 {n} 个会话',
    exportMergePartial: '已导出 {ok} 个，{fail} 个失败',
    exportMergeEmpty: '所选会话都没有可导出的日志',
    exportMergeAction: '合并导出',
    exportFileNameLabel: '文件名',
    exportSetDefault: '设为默认',
    exportDefaultSaved: '已设为默认导出格式：{name}',
    exportUntitled: '会话',
    exportFormatMd: 'Markdown 文件',
    exportFormatMdHint: '标题、元信息与消息的易读转录',
    exportFormatTxt: '纯文本',
    exportFormatTxtHint: '不带格式的纯文本转录',
    exportFormatHtml: 'HTML 网页',
    exportFormatHtmlHint: '自包含网页，可直接用浏览器打开',
    exportFormatJsonl: 'JSONL 事件流',
    exportFormatJsonlHint: '逐行 JSON 原始事件，便于程序处理',
    exportFormatZstd: '原始压缩日志',
    exportFormatZstdHint: '原始 .jsonl.zstd，可直接放回会话目录',
    exportHostRestart: '导出接口还是旧版本：请完全退出并重启 DSH 桌面端后再试。',
    exportDefaultRestart: '默认导出格式未能保存：请完全退出并重启 DSH 桌面端后再试。',
    busy: '处理中…',
    settingsNav: 'DSH 管家',
    settingsHint: '设置页位于「设置 → DSH 管家」。',
    settingsTitle: 'DSH 管家设置',
    defaultDeleteMode: '删除会话行为',
    modeTrash: '移入回收站',
    modeDelete: '永久删除',
    deleteModeHint: '列表「删除会话」的行为：默认移入回收站、可恢复；永久删除不可恢复。删除前是否弹确认框由右侧开关统一控制。',
    confirmPurgeLabel: '删除前二次确认',
    confirmPurgeHint: '开启后，列表删除（移入回收站 / 永久删除）、回收站「彻底删除 / 清空回收站」与清理空会话都会先弹出确认框；关闭后这些操作直接执行。',
    entryVisible: '显示侧栏入口',
    entryVisibleHint: '关闭后侧栏底部不再显示「DSH 管家」图标，设置页仍然可用。',
    resetSettings: '恢复默认设置',
    resetSettingsDone: '已恢复默认设置',
    about: '关于',
    version: '版本 {v}',
    compatibility: '兼容性',
    compatRange: '兼容范围',
    compatOk: '兼容',
    compatBad: '不兼容',
    compatUnknown: '未知',
    compatUndeclared: '未声明',
    compatReasonOk: '已声明兼容范围 {range}',
    compatReasonMismatch: '范围 {range}，当前 {version} 不在范围内',
    compatReasonNoVersion: '无法读取当前 DSH 版本',
    compatReasonNoRange: '未声明 engines.dsh 兼容范围',
    compatReasonUnparsable: '兼容范围或版本号无法解析',
    compatHostHint: '随 DSH 安装提供',
    compatUndeclaredHint: '该插件未声明 engines.dsh，无法判断兼容性。',
    compatPresetHint: '由 Agent 预设提供，未声明兼容范围。',
    exportDefaultFormat: '默认导出格式',
    exportDefaultFormatHint: '导出菜单打开时会预先选中这个格式。',
    clearTranslationCache: '清除翻译缓存',
    clearTranslationCacheHint: '删除已缓存的插件描述中文翻译，下次翻译会重新请求模型。',
    translationCacheCleared: '翻译缓存已清除',
    openDataDir: '打开数据目录',
    openDataDirHint: '在系统中打开插件数据与回收站所在目录。',
    openDataDirFailed: '无法打开数据目录。',
    panelsSaved: '侧栏入口设置已保存',
    runningHint: '会话运行中，无法删除',
    emptyTrashDisabled: '回收站为空',
    unknownWorkspace: '未知工作区',
  },
  en: {
    panelName: 'DSH Keeper',
    mainTitle: 'DSH Keeper',
    mainSubtitle: 'Sessions, plugins, sidebar entries, and notifications — all in one place.',
    tabSessions: 'Sessions',
    tabTrash: 'Trash',
    tabPanels: 'Plugin manager',
    tabNotify: 'Notification manager',
    tabStats: 'Stats',
    statsRangeAll: 'All',
    statsRange7: 'Last 7 days',
    statsRange30: 'Last 30 days',
    statsWorkspace: 'Workspace',
    statsWorkspaceAll: 'All workspaces',
    statsTotal: 'Sessions',
    statsRunning: 'Running',
    statsBlank: 'Blank',
    statsArchived: 'Archived',
    statsSize: 'Total size',
    statsMessages: 'Messages',
    statsTopSize: 'Top by size',
    statsTopMessages: 'Top by messages',
    statsTopEmpty: 'No sessions in the current filter.',
    statsWorkspaces: 'By workspace',
    statsColWorkspace: 'Workspace',
    statsColSessions: 'Sessions',
    statsColRunning: 'Running',
    statsColSize: 'Size',
    statsColMessages: 'Messages',
    statsColLast: 'Last active',
    statsColStatus: 'Status',
    statsColCreated: 'Created',
    statsExport: 'Export CSV',
    statsExported: 'CSV download started',
    statsExportFailed: 'Failed to export CSV',
    statsSessionColumn: 'Session',
    searchEntry: 'Search session contents',
    searchTitle: 'Content search',
    searchPlaceholder: 'Search session text…',
    searchAllTime: 'All time',
    searchTime7: 'Last 7 days',
    searchTime30: 'Last 30 days',
    searchRolesUser: 'User messages only',
    searchHint: 'Scans session text, not reasoning. Up to 100 matches.',
    searchScanning: 'Searching conversation text…',
    searchScanned: 'Scanned {n} sessions',
    searchSummary: '{n} matches in {m} sessions',
    searchEmpty: 'No matches found',
    searchEmptyHint: 'Try a shorter keyword or change the workspace/time scope.',
    searchTruncated: 'Result limit or time budget reached; results may be partial.',
    searchSessionMeta: '{workspace} · {time} · {n} matches',
    searchRoleUser: 'User',
    searchRoleAssistant: 'Assistant',
    searchFoot: 'Up to 100 matches · scans local sessions only',
    searchEscHint: 'Esc to close',
    searchFailed: 'Search failed; try again.',
    backupTitle: 'Backup & restore',
    backupHint: 'Packs plugin settings, trash, notification history, and the third-party plugin list; everything is validated and previewed before restoring.',
    backupFileLabel: 'Backup file',
    backupExportButton: 'Export backup',
    backupCardMeta: 'No session logs or plugin packages',
    backupExportNow: 'Export now',
    backupRestore: 'Restore from backup',
    backupNever: 'No backup yet — export one first.',
    backupLast: 'Last backup: {time} · {size}',
    backupOpenFolder: 'Open folder',
    backupExportTitle: 'Export backup',
    backupExportIntro: 'Creates a {fmt} backup in DSH Keeper\'s backup directory. Session logs and plugin packages are excluded.',
    backupExportSave: 'Export and save',
    backupEstimateHint: 'After exporting, pick this file in Restore from backup to preview it before restoring.',
    backupSaveDirLabel: 'Backup file location:',
    backupRestoreDefault: 'Restore default',
    backupChange: 'Change',
    backupPickDirFailed: 'Could not open the directory picker; reverted to the default path.',
    backupTrashHintLine: 'Entries and metadata; restored entries stay recoverable',
    backupNotificationsHintLine: 'Notification records and read state saved in this browser',
    backupPluginsHintLine: 'Name, version, and enabled state only; restoring does not install them',
    backupSettings: 'Plugin settings',
    backupSettingsHint: 'Delete behavior, hidden sidebar entries, notification settings, auto-clean rules',
    backupMust: 'Required',
    backupTrash: 'Trash',
    backupTrashHint: '{n} items · {size}',
    backupNotifications: 'Notification history',
    backupNotificationsHint: '{n} entries',
    backupPlugins: 'Third-party plugin list',
    backupPluginsHint: '{n}',
    backupEstimate: 'Estimated backup size: {size}.',
    backupExportedToast: 'Backup created: {name}',
    backupRestoreTitle: 'Restore from backup',
    backupRestoreIntro: 'Validate a backup, then choose what to restore. Session logs are never included.',
    backupSelect: 'Choose a backup to restore',
    backupListHint: '{n} backups, newest first; the newest is selected. Click one and choose View details.',
    backupDelete: 'Delete',
    backupDeleteAria: 'Delete backup {name}',
    backupDeleteTitle: 'Delete backup?',
    backupDeleteHint: 'This cannot be undone.',
    backupEmpty: 'No backups in the backup directory.',
    backupFromOther: 'Import a backup from another location…',
    backupNeedRestart: 'The host has not loaded this version yet. Quit and restart DSH, then try again.',
    backupPickOtherInvalid: 'Choose a .tar.gz backup created by DSH Keeper.',
    backupInfo: 'Backup info',
    backupSource: 'Source',
    backupSourceValue: 'DSH Keeper v{v} · host {host}',
    backupContents: 'Restore contents',
    backupConflict: 'Trash conflicts',
    backupConflictHint: 'How entries with the same name as existing trash should be handled.',
    backupSkip: 'Skip (recommended)',
    backupOverwrite: 'Overwrite',
    backupRename: 'Rename',
    backupPluginsTitle: 'Third-party plugins in this backup',
    backupPluginsHint2: 'Only missing plugins are installed; existing versions are kept. Failures continue and show a reason.',
    backupSettingsMeta: 'Overwrite current settings',
    backupNotificationsMeta: 'Merged and deduplicated',
    backupCopyInstall: 'Copy install commands',
    backupCopied: 'Copied',
    backupNoMissingPlugins: 'No missing plugins',
    backupAlready: 'Already present',
    backupInstall: 'Will install',
    backupKeep: 'Keep current ({v})',
    backupKept: 'Kept as is',
    backupInstalled: 'Installed',
    backupInstallFailed: 'Install failed: {reason}',
    backupProgress: 'Restore progress',
    backupInProgress: 'Restoring…',
    backupDataRestored: 'Data restored',
    backupFailedCount: ' · {n} plugin(s) failed',
    backupStageSettings: 'Plugin settings',
    backupStageTrash: 'Trash',
    backupStageNotifications: 'Notification history',
    backupStagePlugins: 'Plugin installs',
    backupStageDone: 'Done',
    backupMergedCount: 'Merged {n}',
    backupInstalledCount: '{n} installed',
    backupStageWaiting: 'Waiting',
    backupStageRunning: 'Working…',
    backupStageMerging: 'Merging',
    backupStageInstalling: 'Installing…',
    backupStageSkipped: 'Not selected',
    backupStageFailed: 'Failed',
    backupInterrupted: 'Restore interrupted',
    backupWarn: 'Restore overwrites current settings and writes trash entries; export the current state first. Plugin installs need network access; failures do not affect restored data.',
    backupCancelRemaining: 'Cancel remaining installs',
    backupClose: 'Close',
    backupDone: 'Done',
    backupBack: 'Back',
    backupStart: 'Start restore',
    backupOk: 'OK',
    backupCheckOk: 'Verified',
    backupReselect: 'Choose another',
    backupCancelled: 'Cancelled',
    drawerResize: 'Drag to resize',
    drawerResizeHint: 'Drag to resize; double-click to reset',
    drawerResetWidth: 'Reset width',
    quickJump: 'Quick jump',
    quickJumpTitle: 'DSH Keeper · Quick jump',
    quickJumpPlaceholder: 'Search sessions, conversation text, workspaces, settings, or commands…',
    quickJumpHint: 'Esc close · Enter open · ↑↓ select',
    quickJumpEmpty: 'No matches',
    quickJumpGroupActions: 'DSH Keeper',
  quickJumpGroupSettings: 'Settings',
    quickJumpGroupWorkspaces: 'Workspaces',
    quickJumpGroupSessions: 'Sessions',
    quickJumpGroupContent: 'Conversation',
    quickJumpSearching: 'Searching conversation text…',
    quickJumpScanned: '{n} sessions scanned',
    quickJumpRoleUser: 'User',
    quickJumpRoleAssistant: 'Assistant',
    quickJumpGroupPlugins: 'Other plugins',
    quickJumpGroupTrash: 'Trash',
    quickJumpArchived: 'Archived',
    quickJumpSubagent: 'Subagent',
    quickJumpCopyId: 'Copy ID',
    quickJumpCopied: 'Session ID copied',
    quickJumpRestored: 'Restored "{name}" to its workspace',
    quickJumpRestoreFailed: 'Restore failed: {message}',
    quickJumpMarkRead: 'Mark all read',
    quickJumpMarkedRead: 'All notifications marked as read',
    quickJumpClearHistory: 'Clear notification history',
    quickJumpHistoryCleared: 'Notification history cleared',
    quickJumpOpenDataDir: 'Open data directory',
    quickJumpOpenDataDirFailed: 'Could not open the data directory.',
    quickJumpOpenTab: 'Open {name}',
    quickJumpSettings: 'Open DSH Keeper settings',
    quickJumpRefresh: 'Refresh data',
    quickJumpKeysHint: 'Change it in Settings → DSH Keeper → Shortcut.',
    quickJumpChipAll: 'All',
    quickJumpChipActions: 'Keeper',
  quickJumpChipSettings: 'Settings',
    quickJumpChipPlugins: 'Plugins',
    quickJumpChipWorkspaces: 'Workspaces',
    quickJumpChipSessions: 'Sessions',
    quickJumpLoading: 'Loading…',
    shortcutTitle: 'Shortcut',
    shortcutHint: 'Quick jump shortcut; click the keys on the right to record one.',
    shortcutRecordModifier: 'Hold at least one modifier (Ctrl / Alt / Shift / ⌘).',
    shortcutRecordInvalid: 'This combination is unavailable: {reason}',
    shortcutRecordConflict: 'Conflicts with “{names}”; choose another combination.',
    shortcutSaved: 'Shortcut saved',
    shortcutReset: 'Reset',
    shortcutResetDone: 'Shortcut reset to default',
    shortcutRecording: 'Press the keys',
    shortcutClear: 'Clear',
    shortcutCleared: 'Shortcut cleared',
    shortcutEmptyText: 'Click to record',
    shortcutSaveFailed: 'Failed to save shortcut: {message}',
    notifySubtitle: 'Set how task reminders arrive, tune quiet rules, and review notification history.',
    notifyEnabled: 'Enable notifications',
    notifyEnabledHint: 'Off stops all reminders.',
    notifyChannels: 'How to notify',
    notifyChannelsHint:
      'Banner means system notifications and needs the permission above; when on, a notification appears when a task finishes or fails.',
    notifyChannelBanner: 'Banner',
    notifyChannelSound: 'Sound',
    notifySoundHint: 'When on, sound plays whether DSH is in the foreground or background.',
    notifyVolume: 'Volume',
    notifySounds: 'Tones',
    notifySoundDefault: 'Default',
    notifySoundPlay: 'Play sound',
    notifySoundPick: 'Custom sound (mp3 / wav / ogg)',
    notifySoundClear: 'Reset to default sound',
    notifySoundSaved: 'Custom sound saved',
    notifySoundSaveFailed: 'Could not save the sound',
    notifySoundResetDone: 'Default sound restored',
    notifySoundTooLarge: 'The audio file must be 2 MB or smaller',
    notifyDesktopTitle: 'Desktop notifications',
    notifyStatusGranted: 'Granted',
    notifyStatusGrantedText: 'Can receive system notifications',
    notifyStatusDefault: 'Not granted yet',
    notifyStatusDefaultText: 'Grant permission to receive system notifications',
    notifyStatusDenied: 'Denied',
    notifyStatusDeniedText: 'Notifications are turned off; enable them manually',
    notifyStatusUnsupported: 'Unsupported',
    notifyStatusUnsupportedText: 'System notifications are unavailable here',
    notifyRecheck: 'Check again',
    notifyHelp: 'How to enable',
    notifyHelpTitle: 'Enable system notifications',
    notifyHelpWinStep1: 'Open Settings → System → Notifications',
    notifyHelpWinStep2: 'Find DeepSeek Harness and turn Notifications on',
    notifyHelpWinStep3: 'Check whether Do not disturb or Focus assist blocks it',
    notifyHelpMacStep1: 'Open System Settings → Notifications',
    notifyHelpMacStep2: 'Find DeepSeek Harness and allow notifications',
    notifyHelpMacStep3: 'Check whether a Focus mode blocks it',
    notifyHelpWebStep1: 'Click the site icon at the left of the address bar',
    notifyHelpWebStep2: 'Change Notifications to Allow',
    notifyHelpWebStep3: 'Return to this page and click Check again',
    notifyHelpCopyPath: 'Copy settings path',
    notifyHelpCopied: 'Copied. Press Win+R, paste, and press Enter to open notification settings',
    notifyRecheckDefault: 'Not granted yet. Click “Grant system notifications”',
    notifyRecheckDenied: 'Notifications are still blocked. Click “How to enable” and allow them in system settings',
    notifyRecheckHelp: 'Not granted yet. Follow the steps above, then try again',
    notifyRequestPermission: 'Grant system notifications',
    notifyTestShort: 'Send test',
    notifyTestSent: 'Test notification sent; sound played. No banner? Check system notification settings',
    notifyTestFailed: 'Test notification failed to trigger. Check system notification permission',
    notifyTestTitle: 'DSH Keeper test notification',
    notifyTestBody: 'Notifications and sound are working.',
    notifyDone: 'Task finished',
    notifyAsk: 'Waiting for input',
    notifyInterrupt: 'Interrupted',
    notifyCleanup: 'Cleanup',
    notifySystemHint: 'When on, banners appear only while DSH is in the background or unfocused.',
    notifyBehavior: 'Notification click',
    notifyOpenOnClick: 'Open the related session',
    notifyOpenOnClickHint: 'Switches to that session when the notification is clicked.',
    notifyReset: 'Restore defaults',
    notifyResetDone: 'Notification settings restored',
    notifyUndone: 'Undone — notification settings are back to their previous values.',
    notifySaveFailed: 'Could not save notification settings',
    notifyHostStale: 'Notification service is not ready: fully quit and restart the DSH desktop app, then refresh.',
    notifyPermissionGrantedToast: 'System notification permission granted',
    notifyPermissionDeniedToast: 'System notification permission was denied. Enable it in system settings',
    notifyDoneSuffix: 'Task finished',
    notifyErrorSuffix: 'Task failed',
    notifyStoppedSuffix: 'Task interrupted',
    notifyAskSuffix: 'Waiting for you',
    notifyDoneBody: 'Open DSH to view the result.',
    notifyStoppedBody: 'The task stopped. Open DSH for details.',
    notifyErrorBody: 'Task failed: {detail}. Open DSH for details.',
    notifyErrorBodyPlain: 'The task failed. Open DSH for details.',
    notifyAskApprovalBody: 'Your approval is needed. Return to DSH to continue.',
    notifyAskQuestionsBody: '{n} questions are waiting. Return to DSH to continue.',
    notifyAskGenericBody: 'Return to DSH to continue.',
    notifyUntitled: 'Untitled session',
    notifyCenter: 'Notification center',
    notifyCenterEmpty: 'No notifications yet. Task completions, failures and pending inputs will appear here.',
    notifyCenterHint: 'History stays on this machine; click an entry to open its session.',
    unreadDotAria: 'Unread notifications',
    notifyRecordLabel: 'Save notification history',
    notifyRecordHint: 'When off, new reminders are not recorded and existing history is kept; banners and tones are unaffected.',
    notifyRecordOffEmpty: 'Notification history is off.',
    notifyRetentionLabel: 'Keep history',
    notifyRetentionHint: 'Entries older than this are removed automatically; at most 500 are kept.',
    notifyRetention7: '7 days',
    notifyRetention30: '30 days',
    notifyRetention90: '90 days',
    notifyRetentionForever: 'Forever',
    notifyMarkAllRead: 'Mark all as read',
    notifyClearHistory: 'Clear history',
    notifyUnreadN: '{n} unread',
    notifyLoadedN: 'Loaded {n} more',
    notifyLoadedAll: 'All loaded',
    notifyTotalN: '{n} records',
    notifyShowingRecentN: 'Showing latest {n}',
    notifyCollapse: 'Collapse',
    notifyExpand: 'Expand',
    notifyCollapsedCount: '{n} records',
    notifyMutedTag: 'Muted',
    quietTitle: 'Quiet rules',
    quietEnabled: 'Enable quiet hours',
    quietEnabledHint: 'No banners or tones during this window each day; notifications still go to the Notification center. A start later than the end means the window crosses midnight (e.g. 22:00–08:00).',
    quietStart: 'Start',
    quietEnd: 'End',
    muteDone: 'Mute task-completion reminders',
    muteDoneHint: 'Mutes only "task completed" reminders; failures/interruptions and pending inputs still notify. Useful when you do not want to be interrupted by long runs but still need to know about problems.',
    muteWorkspaces: 'Mute by workspace',
    muteWorkspacesHint: 'Notifications from the selected workspaces go only to the Notification center, without banners or tones; other workspaces are unaffected. Useful when a workspace runs background batches.',
    noWorkspaces: 'No workspaces yet.',
    sortUpdated: 'Last activity',
    sortSize: 'Size',
    sortLabel: 'Sort by',
  sessionFilterLabel: 'Filter by status',
  expandGroup: 'Expand group',
  collapseGroup: 'Collapse group',
  panelEntryHint: 'Toggles whether this entry shows in the sidebar (plugin enablement is separate).',
  panelEntryToggle: 'Show “{name}” in the sidebar',
  panelCheckUpdates: 'Check updates',
  panelUpdateCheckHint: 'Check third-party plugins for newer versions on npm.',
  panelUpdatesChecking: 'Checking…',
  panelUpdatesUpToDate: 'Check complete: all plugin packages are up to date.',
  panelUpdatesToastFound: 'Check complete: {n} plugin packages have updates.',
  panelUpdatesToastFoundOne: 'Check complete: 1 plugin package has an update.',
  panelUpdatesFailed: 'Update check failed. Try again later.',
  panelUpdateAvailable: 'Update to',
  panelUpdateClickHint: 'Click to update',
  panelUpdating: 'Updating…',
  panelUpdatePhaseChecking: 'Checking',
  panelUpdatePhaseRemoving: 'Removing old version',
  panelUpdatePhaseInstalling: 'Installing',
  panelUpdatePhaseRestoring: 'Restoring',
  panelUpdateTitle: 'Update plugin',
  panelUpdateBody: 'Update “{name}” from {from} to {to}. The new version applies immediately; a failed update keeps the current version.',
  panelUpdateConfirm: 'Update',
  panelUpdateDoneTitle: 'Update complete',
  panelUpdateRunningTitle: 'Updating',
  panelUpdateRunningBody: 'Update “{name}” from {from} to {to}',
  panelUpdatePhaseElapsed: '{sec}s elapsed',
  panelUpdateRunningLong: 'Taking longer than usual but still running.',
  panelUpdateRunningStuck: 'No response for a while. You can close this window and retry from plugin management later.',
  panelUpdateBackground: 'Continue in background',
  panelUpdateBackgroundToast: 'The update continues in the background; you will see the result when it finishes.',
  panelUpdateDoneBody:
    '“{name}” was updated to v{to}. The sidebar entry is reloading; it usually appears within a few seconds. If it does not, reload the page.',
  panelUpdateDoneBodyGeneric:
    '“{name}” was updated to v{to}. The plugin is reloading and usually takes effect within a few seconds. If it does not, reload the page.',
  panelUpdateWait: 'Applying',
  panelUpdateFailed: 'Update failed',
  panelUpdateFailedBody: '{message} The current version was kept; try again later.',
  panelUpdateRetry: 'Retry',
  panelUpdateOk: 'Got it',
  reloadPage: 'Reload page',
  panelUpdatesFound: 'Updatable plugin packages ({n})',
  panelUpdatesManualHint: 'Updates install the new version directly; a failure keeps the current one.',
  panelUpdatesBanner: 'Found {n} updatable plugin package(s): {names}. Click “Update” on a row to install.',
  panelUpdatesShowing: 'Showing {n} updatable plugin package(s): {names}.',
  panelUpdatesShowAll: 'Close filter',
  panelLatestVersion: 'Latest',
    sortTitle: 'Title',
    selectAll: 'Select all',
    clearAll: 'Clear all',
    clearSelection: 'Clear',
    selectedN: '{n} selected',
    archive: 'Archive',
    unarchive: 'Unarchive',
    moveToTrash: 'Move to trash',
    deleteSession: 'Delete session',
    deleteSessionHint: 'Permanently delete this session: transcript, caches and index are removed. This cannot be undone.',
    restore: 'Restore',
    purge: 'Delete permanently',
    open: 'Open',
    exportAction: 'Export',
    autoClean: 'Auto clean',
    autoCleanTitle: 'Auto clean',
    autoCleanMaster: 'Auto clean',
    autoCleanHintOn: 'Suggestions follow the current rules; preview before running.',
    autoCleanHintOff: 'Turn it on to adjust rules and run; nothing is cleaned while off.',
    autoCleanOffInfo: 'Auto clean is off; nothing is evaluated or cleaned.',
    autoCleanOffHint: 'Turn it on to select and run.',
    autoCleanExcludeCount: '{n} of {total} excluded',
    autoCleanExpand: 'Expand',
    autoCleanCollapse: 'Collapse',
    autoCleanRuleSummary: 'Matches any: {conditions}; action: {action}; excluded: {exclude}.',
    autoCleanTipConditions: 'Matches any: ',
    autoCleanTipAction: 'action: ',
    autoCleanTipExclude: 'excluded: ',
    autoCleanCondIdle: 'idle ≥{n} days',
    autoCleanCondSize: 'size ≥{n} MB',
    autoCleanCondBlank: 'blank sessions (no messages)',
    autoCleanCondNone: 'no conditions set',
    autoCleanExcludeNone: 'none',
    autoCleanExcludeMore: '+{rest} more',
    autoCleanListSeparator: ', ',
    autoCleanIdleLabel: 'Idle days',
    autoCleanIdleHint: 'Inactive for more than this many days (0 = off)',
    autoCleanSizeLabel: 'Size threshold',
    autoCleanSizeUnit: 'MB',
    autoCleanDaysUnit: 'days',
    autoCleanIncrease: 'Increase',
    autoCleanDecrease: 'Decrease',
    autoCleanSizeHint: 'Larger than this size (0 = off)',
    autoCleanBlankLabel: 'Include blank sessions',
    autoCleanBlankHint: 'Sessions without any messages',
    autoCleanActionLabel: 'Action',
    autoCleanArchive: 'Archive',
    autoCleanTrash: 'Move to trash',
    autoCleanExcludeLabel: 'Excluded workspaces',
    autoCleanPreview: 'Suggested cleanup',
    autoCleanSelectAll: 'Select all',
    autoCleanClear: 'Clear selection',
    autoCleanOnlyBlank: 'Clean blank sessions only',
    autoCleanSelected: '{n} selected · {size} total',
    autoCleanRun: 'Run selected',
    autoCleanRunning: 'Cleaning…',
    autoCleanTooMany: 'Clean up at most 100 sessions at a time',
    autoCleanResultTitle: 'Result',
    autoCleanResultDone: 'Processed {n} sessions',
    autoCleanResultFailed: 'Failed: {n}',
    autoCleanResultMore: '{n} more',
    autoCleanResultClose: 'Done',
    autoCleanReasonIdle: 'Idle {n} days',
    autoCleanReasonSize: 'Larger than {size}',
    autoCleanReasonBlank: 'Blank',
    autoCleanDoneArchived: 'Archived {n} sessions',
    autoCleanDoneTrashed: 'Moved {n} sessions to the trash',
    autoCleanFailed: 'Cleanup failed, try again later',
    autoCleanScanned: 'Scanned {n} sessions',
    autoCleanHit: '{n} matched',
    autoCleanExcludeLine: 'Excluded: {items}',
    autoCleanExcludeRunning: 'running {n}',
    autoCleanExcludeArchived: 'archived {n}',
    autoCleanExcludePinned: 'pinned {n}',
    autoCleanExcludeCurrent: 'currently open {n}',
    autoCleanEmptyTitle: 'No sessions match',
    autoCleanEmptyHint: 'Current rules: idle ≥{days}, size ≥{size}, blank sessions {blank}. Adjust the rules to update this list.',
    autoCleanBlankIncluded: 'included',
    autoCleanBlankExcluded: 'excluded',
    cleanBlankConfirmTitle: 'Clean blank sessions',
    cleanBlankConfirmBody: 'Move {n} blank sessions ({size}) to the trash? You can restore them later.',
    showPath: 'Show path',
    hidePath: 'Hide path',
    openPath: 'Open path',
    openPathRestart: 'Could not open the path: the host module is still an older version. Fully quit and restart DSH, then try again.',
    openSessionFailed: 'Could not open that session. Refresh and try again.',
    openSessionHint: 'Click to open this session in the workspace',
    archiveSessionHint: 'Hide from the list; restore it from the archived filter',
    unarchiveSessionHint: 'Unarchive to show it in the session list again',
    trashSessionHint: 'Move to trash; still restorable before purging',
    rowPreviewFoot: 'Click the title to open; the row buttons can {actions}.',
  rowPreviewEnabled: 'Session row hover preview',
  rowPreviewEnabledHint: 'Show a summary card while hovering a session row. Turn off to stop it.',
  rowPreviewDelay: 'Preview delay',
  rowPreviewDelayHint: 'How long to hover before the card appears; shorter is more responsive.',
  rowPreviewDelayValue: '{ms} ms',
    rowPreviewUpdated: 'Updated {time}',
    exportSessionHint: 'Choose a format and export this session',
    emptyTrash: 'Empty trash',
    trashEmptied: 'Trash emptied',
    refresh: 'Refresh',
    refreshed: 'Refreshed',
    loading: 'Loading…',
    loadFailed: 'Failed to load: {msg}',
    retry: 'Retry',
    noSessions: 'No sessions in this workspace yet.',
    noVisibleSessions: 'No sessions match your search.',
    noTrash: 'The trash is empty.',
    running: 'Running',
    archived: 'Archived',
    blank: 'Blank',
    messagesN: '{n} messages',
    workspaceGroup: '{n} sessions',
    defaultWorkspace: 'Default workspace',
    total: '{n} sessions · {size} used',
    movedToTrash: 'Moved {n} to trash',
    archivedMsg: 'Archived {n}',
    restoredMsg: 'Restored {n}',
    restoreFailedTitle: 'Restore failed',
    restorePartialTitle: 'Some sessions were not restored',
    restorePartial: 'Restored {ok}, {fail} failed',
    restoreFailedHint: 'These sessions could not be restored:',
    purgedMsg: 'Permanently deleted {n}',
    deletedMsg: 'Deleted {n} sessions',
    cleanedMsg: 'Cleaned {n} blank sessions',
    undo: 'Undo',
    confirmPurgeTitle: 'Delete permanently?',
    confirmPurgeBody: 'This permanently removes {n} sessions ({size}) from disk. It cannot be undone and will not come back after a restart.',
    confirmEmptyTitle: 'Empty the trash?',
    confirmEmptyBody: 'This permanently deletes all {n} sessions in the trash ({size}). It cannot be undone.',
    confirmDeleteTitle: 'Delete session?',
    confirmDeleteBody: 'This permanently deletes {n} sessions ({size}) and clears their transcript, caches and index. It cannot be undone and will not come back after a restart.',
    confirmTrashTitle: 'Move to trash?',
    confirmTrashBody: 'Move {n} sessions ({size}) to the trash? You can restore them later.',
    confirmClearNotifyTitle: 'Clear notification history?',
    confirmClearNotifyBody: 'This clears the notification history and read state saved on this device. It cannot be undone.',
    confirmClearNotifyAction: 'Clear',
    deleteFailedTitle: 'Some sessions were not deleted',
    purgeFailedTitle: 'Some sessions were not purged',
    purgePartial: '{ok} purged, {fail} failed',
    cleanPartial: '{ok} cleaned, {fail} failed',
    previewExpand: 'Show all {n}',
    previewCollapse: 'Show less',
    deleteWorkspaces: 'Workspaces: {names}',
    deletePartial: '{ok} deleted, {fail} failed',
    workspacesN: '{n} workspaces',
    cancel: 'Cancel',
    confirm: 'Delete permanently',
    close: 'Close',
    panelsHint: 'Switches only control whether the sidebar entry is shown; the plugin keeps running. To disable or uninstall one, click "Disable" or "Uninstall" on its row.',
    moreMenu: 'More',
    moreMenuMeta: 'Grouped menu at the end of the panel list',
    moreBrowse: 'Browse other plugins',
    moreCreate: 'Create your plugin',
    moreRowsHint: 'Hiding “More” also hides this shortcut.',
    openPluginsPanel: 'Open the official plugins panel',
    menuTag: 'Menu',
    shortcutTag: 'Shortcut',
    builtinTagHint: 'Provided by DSH itself and cannot be uninstalled (you can still hide it from the sidebar).',
    menuTagHint: 'The grouped menu at the bottom of the sidebar.',
    shortcutTagHint: 'A shortcut inside that menu.',
    autoHiddenTag: 'Auto-hidden',
    autoHiddenHint:
      '“More” hides automatically once both shortcuts are hidden. Re-enable either shortcut to bring it back.',
    panelsSearchPlaceholder: 'Search plugin name, package or entry id…',
    panelsSearchEmpty: 'No matching plugins.',
    backToTop: 'Back to top',
    panelExpand: 'Show details',
    panelCollapse: 'Hide details',
    expandAllDetails: 'Expand all',
    collapseAllDetails: 'Collapse all',
    panelPkgFull: 'Full package name',
    panelEntryId: 'Panel id',
    panelVersion: 'Version',
    panelOrigin: 'Origin',
    panelSource: 'Install source',
    panelLoadState: 'Load state',
    panelReadOnly: 'Read-only reason',
    panelRemovable: 'Can uninstall',
    panelOpen: 'Open panel',
    panelCopyId: 'Copy id',
    panelCopied: 'Panel id copied',
    panelBuiltin: 'Built-in',
    panelOfficial: 'Official',
    panelPreset: 'Preset',
    panelThirdParty: 'Third-party',
    panelLocal: 'Local',
    panelStateActive: 'Enabled',
    panelStateDisabled: 'Disabled',
    panelStateFailed: 'Failed to load',
    panelStateReadOnly: 'Managed by profile',
    panelStateUnaddressable: 'Unaddressable (handled by the plugin manager; cannot be toggled or opened separately)',
    panelStatePresetManaged: 'Managed by a preset (enabled/disabled with it)',
    panelPhasePending: 'Pending',
    panelPhaseLoading: 'Loading',
    panelPhaseActive: 'Active',
    panelPhaseFailed: 'Failed',
    panelPhaseUnloading: 'Unloading',
    panelPhaseNotLoaded: 'Not loaded',
    panelPhaseBuiltin: 'Loaded with the app',
    panelReasonManaged: 'Controlled by management; cannot be toggled here',
    panelReasonPreset: 'Controlled by a preset; enables with that preset',
    panelReasonUnaddressable: 'Not individually addressable; cannot be toggled here',
    panelReasonConditional: 'Not enabled by its runtime condition, currently off',
    panelReasonManualDisabled: 'Manually disabled in the profile; you can enable it here',
    panelReasonDefaultDisabled: 'Off by default; you can enable it here',
    panelYes: 'Yes',
    panelNo: 'No',
    panelNoDescription: 'This plugin provides no description.',
    panelDetailsFailed: 'Could not load details.',
    panelInventoryUnavailable: 'Plugin inventory is unavailable; showing sidebar entries only.',
    translateToZh: 'Translate to Chinese',
    showOriginalDesc: 'Show original',
    showTranslatedDesc: 'Show translation',
    translating: 'Translating…',
    retryTranslate: 'Retry translation',
    translateFailed: 'Translation failed. Try again later.',
    translateRestart: 'The translation endpoint is not loaded yet. Fully quit and restart DSH, then try again.',
  panelInventoryRestart: 'The plugin inventory endpoint is not loaded yet. Fully quit and restart DSH, then refresh.',
  othersTitle: 'Other loaded plugins',
  enabledPanelsTitle: 'Sidebar panel plugins',
  uninstallLockedBuiltin: 'Built into DSH and shipped with the app, so it cannot be uninstalled.',
  uninstallLockedSelf: 'DSH Keeper cannot uninstall itself here; use the plugin manager instead.',
  uninstallLockedNoBundle: 'This plugin ships without a removable bundle.',
  uninstallLockedManaged: 'Managed by DSH (read-only or protected), so it cannot be uninstalled.',
  uninstallLockedBuiltinShort: 'Built-in',
  uninstallLockedSelfShort: 'this plugin',
  uninstallLockedNoBundleShort: 'no removable bundle',
  uninstallLockedManagedShort: 'managed by DSH',
  tagEnabled: 'Enabled',
  tagLoading: 'Not loaded',
  tagFailed: 'Failed',
  tagDisabled: 'Disabled',
  tagBuiltin: 'Built-in',
  scopeAll: 'All',
  scopeGlobal: 'Global',
  scopeSession: 'Session',
  scopeBoth: 'Global · Session',
  scopeTitle: 'Scope',
  scopeGlobalHint: 'Loaded by the DSH app itself; always available and independent of Agent presets.',
  scopeSessionHint: 'Loaded by an Agent preset; only active in sessions that use that preset.',
  scopeBothHint: 'Present in both the global layer and an Agent preset; toggling here only affects the global layer.',
  tagDisabledHint: 'This plugin is disabled in the profile; restart DSH after enabling it.',
  tagLoadingHint: 'The plugin is loading or unloading; refresh shortly to see its latest state.',
  tagFailedHint: 'The plugin failed to load; expand its details or restart DSH and try again.',
  scopePresetManagedHint: 'This entry belongs to an Agent preset and cannot be toggled here; adjust it under Settings → Agent presets.',
  scopePresets: 'Presets',
  scopePresetManaged: 'Managed by the Agent preset',
  scopeConditional: 'Conditional',
  scopeDefaultPreset: 'default',
  scopeFilterLabel: 'Filter by scope',
  originAll: 'All origins',
  statusEnabled: 'Enabled',
  statusDisabled: 'Disabled',
  enablePlugin: 'Enable',
  disablePlugin: 'Disable',
  uninstallPlugin: 'Uninstall',
  cannotUninstall: 'Not removable',
  selfPlugin: 'DSH Keeper protects itself and cannot be disabled or removed here.',
  readonlyPlugin: 'This plugin is read-only; change it in the plugin manager.',
  uninstallConfirmTitle: 'Uninstall plugin',
  uninstallConfirmBody: 'This removes {name} and its sidebar entry. The profile will be rewritten and reloaded; a full restart may be required.',
  uninstallConfirmAction: 'Confirm uninstall',
  uninstalledMsg: 'Removed {name}',
  actionRestart: 'The change was submitted. Fully quit and restart DSH to apply it.',
    presetLean: 'Minimal sidebar',
    presetAll: 'Show all',
    resetPanels: 'Restore sidebar entries',
  resetPanelsHint: 'Only restores sidebar entry visibility; other settings are unchanged.',
  resetPanelsAllShown: 'All sidebar entries are already shown.',
    conflictTitle: 'Duplicate entry names',
    conflictBody: 'These entries share a name, so hiding one also hides the other: {names}',
    entryHidden: 'The DSH Keeper entry is hidden. You can restore it from Settings.',
    showEntry: 'Show entry again',
    trashHint: 'Deleted sessions wait here before they are purged.',
    deletedAt: 'Deleted {time}',
    exportStart: 'Exporting…',
    exportDone: 'Session log exported',
    exportDialogTitle: 'Export session',
    exportDialogHint: 'Choose an export format.',
    exportMergeTitle: 'Merge export',
    exportMergeHint: 'Merge the {n} selected sessions into one file.',
    exportMergeDone: 'Merged {n} sessions into one file',
    exportMergePartial: 'Exported {ok}, {fail} failed',
    exportMergeEmpty: 'The selected sessions have no exportable logs',
    exportMergeAction: 'Merge export',
    exportFileNameLabel: 'File name',
    exportSetDefault: 'Set as default',
    exportDefaultSaved: 'Default export format: {name}',
    exportUntitled: 'session',
    exportFormatMd: 'Markdown',
    exportFormatMdHint: 'Readable transcript with title, metadata, and messages',
    exportFormatTxt: 'Plain text',
    exportFormatTxtHint: 'Unformatted transcript',
    exportFormatHtml: 'HTML page',
    exportFormatHtmlHint: 'Self-contained page you can open in a browser',
    exportFormatJsonl: 'JSONL events',
    exportFormatJsonlHint: 'Raw JSON events, one per line',
    exportFormatZstd: 'Raw compressed log',
    exportFormatZstdHint: 'Original .jsonl.zstd, ready to drop back into the sessions folder',
    exportHostRestart: 'The export API is still an older version. Fully quit and restart DSH, then try again.',
    exportDefaultRestart: 'The default export format was not saved. Fully quit and restart DSH, then try again.',
    busy: 'Working…',
    settingsNav: 'DSH Keeper',
    settingsHint: 'Find this page under Settings → DSH Keeper.',
    settingsTitle: 'DSH Keeper settings',
    defaultDeleteMode: 'Delete action in the session list',
    modeTrash: 'Move to trash',
    modeDelete: 'Delete permanently',
    deleteModeHint: 'What the list Delete action does: move to trash (restorable) by default; permanent delete cannot be undone. Confirmation is controlled by the switch on the right.',
    confirmPurgeLabel: 'Confirm before deleting',
    confirmPurgeHint: 'When on, deleting from the list (move to trash or permanently), purging or emptying the trash, and cleaning blank sessions all ask for confirmation. When off, they run immediately.',
    entryVisible: 'Show sidebar entry',
    entryVisibleHint: 'Hide the DSH Keeper icon at the sidebar foot; the settings page stays available.',
    resetSettings: 'Reset to defaults',
    resetSettingsDone: 'Defaults restored',
    about: 'About',
    version: 'Version {v}',
    compatibility: 'Compatibility',
    compatRange: 'Compatibility range',
    compatOk: 'Compatible',
    compatBad: 'Incompatible',
    compatUnknown: 'Unknown',
    compatUndeclared: 'Not declared',
    compatReasonOk: 'Declares {range}',
    compatReasonMismatch: 'Range {range}; running {version} is outside it',
    compatReasonNoVersion: 'Cannot read the running DSH version',
    compatReasonNoRange: 'No engines.dsh range is declared',
    compatReasonUnparsable: 'The range or version could not be parsed',
    compatHostHint: 'Shipped with DSH',
    compatUndeclaredHint: 'This plugin does not declare engines.dsh, so compatibility cannot be determined.',
    compatPresetHint: 'Provided by an Agent preset; no standalone compatibility range is declared.',
  exportDefaultFormat: 'Default export format',
  exportDefaultFormatHint: 'The export dialog preselects this format.',
  clearTranslationCache: 'Clear translation cache',
  clearTranslationCacheHint:
    'Removes cached Chinese translations of plugin descriptions; the next translation asks the model again.',
  translationCacheCleared: 'Translation cache cleared',
  openDataDir: 'Open data directory',
  openDataDirHint: 'Open the folder that stores plugin data and the trash.',
  openDataDirFailed: 'Could not open the data directory.',
    panelsSaved: 'Sidebar entry settings saved',
    runningHint: 'The session is running; it cannot be deleted',
    emptyTrashDisabled: 'Trash is empty',
    unknownWorkspace: 'Unknown workspace',
  },
};

const CSS = `
.ss-root{height:100%;overflow:auto;scrollbar-gutter:stable;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;--ss-surface:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--dsw-alias-bg-base));--ss-surface-hover:color-mix(in srgb, var(--dsw-alias-label-primary) 11%, var(--dsw-alias-bg-base))}
.ss-launcherwrap{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none}
.ss-dot{display:block;flex:none;width:6px;height:6px;border-radius:50%;corner-shape:round;pointer-events:none;box-sizing:border-box}
.ss-launcherdot{position:absolute;top:-1px;right:-1px}
.ss-launcherdot[data-state=done]{background:var(--dsw-alias-state-success-primary)}
.ss-launcherdot[data-state=warning]{background:var(--dsw-alias-state-warn-primary)}
.ss-launcherdot[data-state=error]{background:var(--dsw-alias-state-error-primary)}
.ss-page{max-width:1040px;margin:0 auto;padding:26px 32px 72px}
.ss-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:18px}
.ss-headmain{display:flex;gap:12px;align-items:center;min-width:0}
.ss-title{font-size:20px;font-weight:600;letter-spacing:.2px;margin:0}
.ss-sub{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:3px}
.ss-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ss-headside{display:flex;align-items:center;gap:8px;flex:none}
.ss-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-family:inherit;transition:background .15s ease,color .15s ease}
.ss-iconbtn:hover{background:var(--ss-surface-hover);color:var(--dsw-alias-label-primary)}
.ss-iconbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 12px;font-size:12px;font-family:inherit;cursor:pointer;transition:background .15s ease,border-color .15s ease,box-shadow .15s ease,transform .1s ease;white-space:nowrap}
.ss-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.ss-btn:active:not(:disabled){transform:translateY(1px)}
.ss-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-btn:disabled{opacity:.5;cursor:not-allowed}
.ss-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base))}
.ss-btn.primary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary) 88%,var(--dsw-alias-bg-base));border-color:var(--dsw-alias-brand-primary);filter:brightness(1.06)}
.ss-btn.danger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent)}
.ss-btn.danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 22%,transparent)}
.ss-btn.ghost{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary)}
.ss-btn.ghost:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.ss-btn.quiet{background:var(--ss-surface);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
.ss-btn.quiet:hover:not(:disabled){background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l2)}
.ss-btn.tiny{height:24px;padding:0 9px;font-size:11px;border-radius:6px}
.ss-btn .ss-btnicon{vertical-align:-2.5px;margin-right:4px;flex:none}
.ss-btn .ss-btnicon.ss-icon-muted{color:var(--dsw-alias-label-secondary)}
.ss-btn .ss-btnicon.ss-icon-success{color:var(--dsw-alias-state-success-primary)}
.ss-btn:disabled .ss-btnicon{color:inherit}
.ss-tag{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;font-size:10.5px;line-height:16px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap;cursor:default}
.ss-tag.on{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 32%,transparent)}
.ss-tag.loading{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 34%,transparent)}
.ss-tag.failed{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 13%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 34%,transparent)}
.ss-tag.warn{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 34%,transparent)}
.ss-tag.off{color:color-mix(in srgb, var(--dsw-alias-label-secondary) 72%, transparent)}
.ss-tag.disabled{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 32%,transparent)}
.ss-tag.scope-global,.ss-tag.scope-session,.ss-tag.scope-both{color:var(--dsw-alias-label-secondary);background:var(--ss-surface);border-color:var(--dsw-alias-border-l1)}
.ss-updatetagwrap{display:inline-flex;align-items:center;margin-left:6px;line-height:0}
.ss-updatetagwrap>.ss-updatetag{margin-left:0}
.ss-updatetag{display:inline-flex;align-items:center;margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10.5px;line-height:16px;white-space:nowrap;color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 32%,transparent)}
.ss-updatetagbtn{cursor:pointer;font-family:inherit;height:20px;padding:0 7px}
.ss-updatetagbtn:hover{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 22%,transparent)}
.ss-updatetagbtn:disabled{cursor:default;opacity:.65}
.ss-effecttag{display:inline-flex;align-items:center;margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10.5px;line-height:16px;white-space:nowrap;color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 32%,transparent)}
.ss-updatetag.ss-updatetagbusy{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 13%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 34%,transparent);cursor:default}
.ss-minispin{width:9px;height:9px;flex:none;corner-shape:round;border:1.5px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 30%,transparent);border-top-color:var(--dsw-alias-state-warn-primary);border-radius:50%;animation:ss-spin .8s linear infinite}
.ss-rowdivider{flex:none;width:1px;height:16px;margin:0 2px;background:var(--dsw-alias-border-l1)}
.ss-scopefilter{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 12px}
.ss-filterbar{display:flex;align-items:center;gap:8px;margin:0 0 12px;padding-right:8px}
.ss-filterbar .ss-scopefilter{margin:0;flex:1;min-width:0}
.ss-expandall{flex:none}
.ss-filterbar .ss-chip.ss-checkupdates{margin-left:auto;flex:none;display:inline-flex;align-items:center;gap:5px}
.ss-checkupdates.busy .ss-checkupdates-icon{animation:ss-spin .9s linear infinite}
.ss-updatebanner{box-sizing:border-box;width:100%;max-width:968px;margin:0 auto;height:48px;min-height:48px;display:flex;align-items:center;gap:10px;padding:0 14px;border-left:0;border-right:0;border-top:0;border-bottom:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 22%,transparent);border-radius:0;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,var(--dsw-alias-bg-layer-1));font-size:13px;line-height:20px;color:var(--dsw-alias-state-success-primary);cursor:default}
.ss-updatebannertext{flex:1 1 auto;min-width:0;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:20px}
.ss-updateclose{flex:none;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;font-size:16px;line-height:1;cursor:pointer}
.ss-updatebannerlink{flex:none;margin-left:auto;padding:0 8px;height:24px;display:inline-flex;align-items:center;border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 30%,transparent);border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
.ss-updatebannerlink:hover{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent)}
.ss-updateclose:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}
.ss-tip.ss-updatepop{display:block;width:max-content;min-width:420px;max-width:min(560px,calc(100vw - 24px));padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:0 18px 40px rgba(0,0,0,.35);white-space:normal;font-size:12px;line-height:18px;max-height:none;overflow:visible}
.ss-updatepopbody{max-height:calc(46vh - 20px);overflow:auto}
.ss-tip.ss-updatepop::after{content:'';position:absolute;left:50%;bottom:-6px;width:10px;height:10px;background:var(--dsw-alias-bg-layer-2);border-right:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2);transform:translateX(-50%) rotate(45deg)}
.ss-tip.ss-updatepop[data-side=bottom]::after{top:-6px;bottom:auto;transform:translateX(-50%) rotate(225deg)}
.ss-updatepophead{font-weight:600;font-size:12px;margin-bottom:8px}
.ss-updatepoplist{display:flex;flex-direction:column;gap:5px}
.ss-updatepoprow{display:flex;align-items:baseline;justify-content:space-between;gap:14px}
.ss-updatepopname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-updatepopvers{flex:none;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.ss-updatepophint{margin-top:8px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.ss-filterdivider{flex:none;width:1px;height:18px;margin:0 2px;background:var(--dsw-alias-border-l2)}
.ss-chip.active{background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:600}
.ss-card.ss-plugincard{padding:0 14px;border:1px solid var(--dsw-alias-border-l1);border-top:0;border-radius:0 0 10px 10px;overflow:hidden}
.ss-card.ss-plugincard.ss-plugincard-collapsed{padding-bottom:16px}
.ss-card.ss-plugincard>.ss-sectiontitle:first-child{margin-top:10px}
.ss-band{height:8px;margin:12px -14px 10px;background:var(--ss-surface);border-radius:6px}
.ss-card.ss-plugincard>.ss-band:first-child{border-radius:10px 10px 6px 6px}
.ss-sectiontitle{font-size:12px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary);margin:2px 0 6px}
.ss-sectiontoggle{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:2px 0;background:transparent;border:none;cursor:pointer;font-family:inherit;text-align:left}
.ss-sectiontoggle:hover{color:var(--dsw-alias-brand-primary)}
.ss-sectiontoggle .ss-expand-icon{margin-left:auto}
.ss-root.ss-main{overflow:hidden}
.ss-page.ss-page-main{box-sizing:border-box;height:100%;display:flex;flex-direction:column;max-width:none;margin:0;padding:0}
.ss-pane-main{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.ss-tabscroll{flex:1;min-height:0;overflow-y:auto;scrollbar-gutter:stable}
.ss-tabscroll::-webkit-scrollbar{width:5px}
.ss-tabscroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:8px}
.ss-tabscroll::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-border-l3)}
.ss-tabscroll::-webkit-scrollbar-track{background:transparent}
.ss-root::-webkit-scrollbar{width:5px}
.ss-root::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:8px}
.ss-root::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-border-l3)}
.ss-root::-webkit-scrollbar-track{background:transparent}
.ss-root::-webkit-scrollbar-button,
.ss-tabscroll::-webkit-scrollbar-button,
.ss-panelslist::-webkit-scrollbar-button,
.ss-rankscroll::-webkit-scrollbar-button,
.ss-root::-webkit-scrollbar-button:single-button,
.ss-tabscroll::-webkit-scrollbar-button:single-button,
.ss-panelslist::-webkit-scrollbar-button:single-button,
.ss-rankscroll::-webkit-scrollbar-button:single-button{display:none;width:0;height:0;background:transparent}
/* The scroll surface spans the whole panel so its scrollbar sits on the outer
   edge; the header and the tab content keep the centered 1040px reading column. */
.ss-main .ss-page-main>.ss-head,
.ss-main .ss-page-main>.ss-tabs,
.ss-main .ss-page-main>.ss-banner{box-sizing:border-box;width:100%;max-width:1040px;margin-left:auto;margin-right:auto;padding-left:32px;padding-right:32px}
.ss-main .ss-page-main>.ss-head{padding-top:26px}
.ss-tabinner{box-sizing:border-box;width:100%;max-width:1040px;margin:0 auto;padding:0 32px 32px}
.ss-panelswrap{box-sizing:border-box;width:100%;flex:1;min-height:0;display:flex;flex-direction:column}
.ss-panels{display:flex;flex-direction:column;flex:1;min-height:0}
.ss-panelshead{flex:none;box-sizing:border-box;width:100%;max-width:1040px;margin:0 auto;padding:0 32px}
.ss-panelslist{flex:1;min-height:0;overflow-y:auto;overflow-anchor:none;scrollbar-gutter:stable;margin:0;padding:0 35px 32px 32px}
.ss-panelslist>.ss-plugincard{box-sizing:border-box;width:100%;max-width:968px;margin-left:auto;margin-right:auto}
.ss-panelslist::-webkit-scrollbar{width:5px}
.ss-panelslist::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:8px}
.ss-panelslist::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-border-l3)}
.ss-panelslist::-webkit-scrollbar-track{background:transparent}
.ss-chip{appearance:none;display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 10px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--ss-surface);color:var(--dsw-alias-label-primary);font-size:12px;font-family:inherit;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease}
.ss-chip:hover:not(:disabled){background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l2)}
.ss-filterbar .ss-chip{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary);font-weight:400}
.ss-filterbar .ss-chip:hover:not(:disabled):not(.active){background:var(--ss-surface-hover);border-color:transparent;color:var(--dsw-alias-label-primary)}
.ss-filterbar .ss-chip.active{background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);font-weight:500}
.ss-filterbar .ss-chip.ss-expandall{background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);font-weight:400}
.ss-filterbar .ss-chip.ss-expandall:hover:not(:disabled){background:color-mix(in srgb, var(--dsw-alias-label-primary) 15%, var(--dsw-alias-bg-base));border-color:var(--dsw-alias-border-l2)}
.ss-filterbar .ss-chip.ss-expandall:active:not(:disabled){background:color-mix(in srgb, var(--dsw-alias-label-primary) 12%, var(--dsw-alias-bg-base))}
.ss-plugintoolbar{position:sticky;top:0;z-index:2;box-sizing:border-box;width:100%;max-width:968px;margin:0 auto;background:var(--dsw-alias-bg-base)}
.ss-plugintoolbarcard{box-sizing:border-box;width:100%;padding:12px 14px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px 10px 0 0}
.ss-plugintoolbar .ss-searchrow{margin:0;padding-right:0}
.ss-plugintoolbar .ss-input{background:color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base));border-color:var(--dsw-alias-border-l2);padding:7px 10px}
.ss-plugintoolbar .ss-filterbar{margin:12px 0 0;padding-right:0}
.ss-plugintoolbar .ss-searchrow{background:color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base));border-color:var(--dsw-alias-border-l2)}
.ss-chip:disabled{opacity:.5;cursor:not-allowed}
.ss-tabs{display:flex;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:16px}
.ss-tab{appearance:none;background:none;border:none;border-bottom:2px solid transparent;color:var(--dsw-alias-label-secondary);padding:8px 12px;font-size:13px;font-family:inherit;cursor:pointer;transition:color .18s ease,border-color .18s ease}
.ss-tab:hover{color:var(--dsw-alias-label-primary)}
.ss-tab.active{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary)}
.ss-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.ss-sessiontoolbar .ss-input{flex:1 1 260px;min-width:180px;width:auto}
.ss-sessiontoolbar .ss-menuwrap{flex:none}
.ss-sessionactions{display:flex;align-items:center;gap:8px;margin-left:auto;flex:none}
.ss-sessionactions .ss-btn{gap:6px}
.ss-btn.ss-iconbtn{width:32px;padding:0}
.ss-btn.ss-icontextbtn{display:inline-flex;align-items:center;gap:6px}
.ss-btn.ss-icontextbtn svg{flex:none}
.ss-sessionfilters{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px}
.ss-sessionfilters .ss-scopefilter{margin:0;flex:0 1 auto}
.ss-sessionfilters .ss-sessionssummary{margin:0 0 0 auto;min-height:0}
.ss-stats-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 12px}
.ss-stats-title{margin:0;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-stats-sub{margin-top:4px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.ss-stats-filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px}
.ss-stats-chip{flex:none;display:inline-flex;align-items:center;justify-content:center;height:28px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;padding:0 11px;border-radius:999px;cursor:pointer}
.ss-stats-chip:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.ss-stats-chip.active{color:var(--dsw-alias-label-primary);border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent)}
.ss-stats-select{flex:none;width:auto;min-width:140px;font-size:12px}
.ss-stats-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:0 0 12px}
.ss-stats-kpi{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:10px 12px;min-width:0}
.ss-stats-kpivalue{font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-stats-kpilabel{margin-top:2px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.ss-stats-card{margin:0 0 12px}
.ss-stats-cardhead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.ss-stats-cardhead h4{margin:0}
.ss-stats-metrics{display:flex;align-items:center;gap:6px}
.ss-stats-toplist{display:flex;flex-direction:column}
.ss-stats-toprow{display:flex;align-items:flex-start;gap:12px;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.ss-stats-toprow:first-child{border-top:none}
.ss-stats-topmain{flex:1;min-width:0}
.ss-stats-topname{font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-stats-topmeta{margin-top:2px;font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-stats-bar{height:6px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent);margin-top:6px;overflow:hidden}
.ss-stats-barfill{height:100%;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 45%,transparent)}
.ss-stats-topvalue{flex:none;font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.ss-stats-empty{padding:24px 12px;text-align:center;font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-stats-tablewrap{overflow-x:auto}
.ss-stats-table{width:100%;border-collapse:collapse;font-size:12px}
.ss-stats-table th{text-align:left;font-weight:500;color:var(--dsw-alias-label-tertiary);padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);white-space:nowrap}
.ss-stats-table td{padding:8px;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}
.ss-stats-table td:first-child{color:var(--dsw-alias-label-primary);max-width:260px;overflow:hidden;text-overflow:ellipsis}
.ss-stats-table tr:last-child td{border-bottom:none}
.ss-searchbox{display:flex;flex-direction:column;min-height:0;flex:1}
.ss-searchrow{display:flex;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:9px;padding:0 10px;height:34px;flex:none}
.ss-searchrow:focus-within{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 34%,var(--dsw-alias-bg-layer-1))}
.ss-searchrow input{flex:1;min-width:0;border:none;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px}
.ss-searchfilters{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px}
.ss-searchchip{flex:none;display:inline-flex;align-items:center;justify-content:center;height:28px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:1;padding:0 10px;border-radius:999px;cursor:pointer}
.ss-searchchip:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.ss-searchchip.active{color:var(--dsw-alias-label-primary);border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent)}
.ss-searchfilters .ss-menuselect .ss-menu-btn{height:28px;padding:0 10px;font-size:11.5px;gap:6px;border-radius:999px}
.ss-stats-filters .ss-menuselect .ss-menu-btn{height:28px;padding:0 11px;font-size:12px;gap:6px;border-radius:999px}
.ss-searchhint{margin-top:8px;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}
.ss-searchstatus{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.ss-searchstatus .spinner{width:12px;height:12px;border-radius:50%;corner-shape:round;border:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 20%,transparent);border-top-color:var(--dsw-alias-label-primary);animation:ss-spin .8s linear infinite;flex:none}
@keyframes ss-spin{to{transform:rotate(360deg)}}
.ss-searchsummary{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.ss-searchsummary b{color:var(--dsw-alias-label-secondary);font-weight:500}
.ss-searchtruncated{margin-top:6px;font-size:10.5px;color:var(--dsw-alias-state-warn-primary)}
.ss-searchgroups{margin-top:10px;display:flex;flex-direction:column;gap:10px}
.ss-searchgroup{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.ss-searchgrouphead{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ss-searchgrouphead .dot{width:6px;height:6px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-label-primary) 55%,transparent);flex:none}
.ss-searchgrouphead .t{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-searchgrouphead .meta{margin-left:auto;font-size:10.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.ss-searchhits{padding:2px 12px 6px}
.ss-searchhit{padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1);cursor:pointer}
.ss-searchhit:hover .txt{color:var(--dsw-alias-label-primary)}
.ss-searchhit:first-child{border-top:none}
.ss-searchhit .role{display:inline-block;margin-right:6px;padding:0 5px;border-radius:4px;border:1px solid var(--dsw-alias-border-l1);font-size:10.5px;color:var(--dsw-alias-label-tertiary);vertical-align:1px}
.ss-searchhit .role.user{color:#c9c3ff;border-color:#4a3f9e}
.ss-searchhit .role.assistant{color:#9fd8b6;border-color:#2f5f45}
.ss-searchhit .txt{display:inline;font-size:12px;line-height:1.7;color:var(--dsw-alias-label-secondary);word-break:break-word}
.ss-searchhit .txt mark{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 26%,transparent);color:var(--dsw-alias-label-primary);border-radius:3px;padding:0 2px}
.ss-searchempty{padding:36px 12px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.7}
.ss-searchempty h4{margin:0 0 6px;font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}
.ss-searchfoot{display:flex;align-items:center;gap:8px;margin-top:16px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1);font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.ss-searchfoot .right{margin-left:auto}
.ss-drawerscrim{position:fixed;background:rgba(0,0,0,.22);z-index:40;animation:ss-scrim-in .2s ease-out}
.ss-drawerscrim.is-closing{animation:ss-scrim-out .22s ease-in forwards}
.ss-drawer{position:fixed;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1);border-left:1px solid var(--dsw-alias-border-l2);box-shadow:-18px 0 48px rgba(0,0,0,.38);z-index:41;min-width:320px;max-width:100%;animation:ss-drawer-in .3s cubic-bezier(.22,.7,.2,1);--ss-surface:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,var(--dsw-alias-bg-layer-1));--ss-surface-hover:color-mix(in srgb,var(--dsw-alias-label-primary) 16%,var(--dsw-alias-bg-layer-1))}
.ss-drawerresize{position:absolute;left:-3px;top:0;bottom:0;width:6px;cursor:col-resize;z-index:2;touch-action:none}
.ss-drawerresize::after{content:'';position:absolute;left:2px;top:0;bottom:0;width:2px;background:transparent;transition:background .15s}
.ss-drawerresize:hover::after,.ss-drawerresize:focus-visible::after{background:var(--dsw-alias-primary)}
.ss-drawerreset{font-size:12px;height:26px;padding:0 8px;color:var(--dsw-alias-label-secondary)}
.ss-drawertip{position:fixed;z-index:60;pointer-events:none;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:6px 9px;font-size:11px;color:var(--dsw-alias-label-primary);box-shadow:0 8px 24px rgba(0,0,0,.35);white-space:nowrap}
.ss-drawerresize:focus-visible{outline:none}
.ss-drawer.is-closing{animation:ss-drawer-out .22s ease-in forwards}
@keyframes ss-drawer-in{from{transform:translateX(26px);opacity:.55}to{transform:translateX(0);opacity:1}}
@keyframes ss-drawer-out{from{transform:translateX(0);opacity:1}to{transform:translateX(26px);opacity:0}}
@keyframes ss-scrim-in{from{opacity:0}to{opacity:1}}
@keyframes ss-scrim-out{from{opacity:1}to{opacity:0}}
@media (prefers-reduced-motion:reduce){.ss-drawer,.ss-drawerscrim,.ss-drawer.is-closing,.ss-drawerscrim.is-closing{animation:none}}
.ss-drawerhead{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.ss-drawerhead h3{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-draweractions{margin-left:auto;display:flex;align-items:center;gap:6px}
.ss-drawerclose{font-size:18px;line-height:1}
.ss-drawerbody{flex:1;min-height:0;overflow:auto;padding:12px 14px 16px}
.ss-btn.ss-activebtn{background:rgba(255,255,255,.10);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.ss-input{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 10px;color:var(--dsw-alias-label-primary);font-size:12px;font-family:inherit;min-width:220px;outline:none}
.ss-input:focus,.ss-input:focus-visible,.ss-plugintoolbar .ss-input:focus,.ss-plugintoolbar .ss-input:focus-visible{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 34%,var(--dsw-alias-bg-base));box-shadow:none;outline:none}
.ss-searchrow{display:flex;align-items:center;gap:8px;margin:12px 0 10px;padding-right:8px}
.ss-searchrow .ss-input{flex:1;min-width:0;border:none;background:transparent;padding:0;border-radius:0;box-shadow:none;height:auto}
.ss-backtop{position:fixed;right:28px;bottom:28px;z-index:6;display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 6px 18px rgba(0,0,0,.28));cursor:pointer;transition:background .15s ease,transform .1s ease}
.ss-backtop:hover{background:var(--ss-surface-hover)}
.ss-backtop:active{transform:translateY(1px)}
.ss-backtop:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
/* sort control: same pill + popover menu shape as the host's language row
   (Settings -> General), rebuilt locally since plugin UI may not import the
   host's primitives */
.ss-menuwrap{position:relative;display:inline-flex}
.ss-menu-btn{appearance:none;display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 9px 0 12px;border:none;border-radius:var(--dsw-radius-md,8px);background:var(--ss-surface);color:var(--dsw-alias-label-primary);font-size:12px;font-family:inherit;line-height:20px;cursor:pointer;transition:background .15s ease}
.ss-menu-btn:hover{background:var(--ss-surface-hover)}
.ss-menu-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-menu-btn[aria-expanded="true"]{background:var(--ss-surface-hover)}
.ss-menu-chevron{flex:none;opacity:.7;margin-left:2px}
.ss-menu-backdrop{position:fixed;inset:0;z-index:60}
.ss-menu{position:absolute;top:calc(100% + 6px);left:0;z-index:61;display:flex;flex-direction:column;min-width:156px;padding:4px;background:var(--ss-surface-hover);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,10px);box-shadow:var(--dsw-elevation-prominent,0 10px 30px rgba(0,0,0,.35))}
.ss-menu-item{appearance:none;display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:6px 9px;border:none;border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;font-family:inherit;text-align:left;cursor:pointer;white-space:nowrap;transition:background .12s ease}
.ss-menu-item:hover{background:var(--ss-surface)}
.ss-menu-item[aria-checked="true"]{font-weight:600}
.ss-menu-check{flex:none;color:var(--dsw-alias-brand-primary)}
.ss-menuselect{flex:none}
.ss-menuselect .ss-menu-btn{justify-content:space-between;gap:18px}
.ss-menuselect .ss-menu{min-width:100%}
.ss-badge{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;font-size:11px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);white-space:nowrap}
.ss-badge.running{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.ss-badge.archived{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.ss-badge.blank{color:var(--dsw-alias-state-idle-primary)}
.ss-badge.hidden{color:var(--dsw-alias-state-warn-primary)}
.ss-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:14px 16px;margin-bottom:14px}
.ss-card h4{margin:0 0 10px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.3px;text-transform:uppercase}
.ss-cardhint{font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary);margin:-4px 0 10px}
.ss-kpis{display:flex;gap:18px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);font-size:12px}
.ss-kpis b{color:var(--dsw-alias-label-primary);font-weight:600}
.ss-permstrip{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;padding:6px 0 12px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:4px}
.ss-permstrip.off{opacity:.55}
.ss-permdot{background:var(--dsw-alias-label-tertiary);margin-right:-4px}
.ss-permdot.granted{background:var(--dsw-alias-state-success-primary)}
.ss-permdot.default{background:var(--dsw-alias-state-warn-primary)}
.ss-permdot.denied{background:var(--dsw-alias-state-error-primary)}
.ss-permdot.unsupported{background:var(--dsw-alias-label-tertiary)}
.ss-permstate{flex:none;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-permstate.granted{color:var(--dsw-alias-state-success-primary)}
.ss-permstate.default{color:var(--dsw-alias-state-warn-primary)}
.ss-permstate.denied{color:var(--dsw-alias-state-error-primary)}
.ss-permstate.unsupported{color:var(--dsw-alias-label-tertiary)}
.ss-permtext{flex:1;min-width:120px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);margin-left:4px}
.ss-permactions{display:flex;align-items:center;gap:6px;margin-left:auto}
.ss-helpcard{position:fixed;z-index:1280;width:300px;max-width:calc(100vw - 16px);padding:12px 14px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;box-shadow:var(--dsw-elevation-prominent,0 10px 30px rgba(0,0,0,.35));color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.55;--ss-surface:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,var(--dsw-alias-bg-layer-2));--ss-surface-hover:color-mix(in srgb,var(--dsw-alias-label-primary) 11%,var(--dsw-alias-bg-layer-2));animation:ss-help-in .14s ease-out}
.ss-helpcard h5{margin:0 0 8px;padding-right:22px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-helpclose{position:absolute;top:6px;right:6px;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;transition:background .12s ease,color .12s ease}
.ss-helpclose:hover{background:var(--ss-surface-hover);color:var(--dsw-alias-label-primary)}
.ss-helpclose:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-helpsteps{display:flex;flex-direction:column;gap:6px}
.ss-helpstep{display:flex;align-items:flex-start;gap:8px;color:var(--dsw-alias-label-secondary)}
.ss-helpnum{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-top:1px;box-sizing:border-box;border-radius:50%;corner-shape:round;line-height:1;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);font-size:10px;font-variant-numeric:tabular-nums}
.ss-helpactions{display:flex;justify-content:center;gap:8px;margin-top:16px}
.ss-helptail{position:absolute;bottom:-6px;left:50%;width:10px;height:10px;background:var(--dsw-alias-bg-layer-2);border-right:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2);transform:rotate(45deg)}
.ss-helpcard.below .ss-helptail{bottom:auto;top:-6px;transform:rotate(225deg)}
@keyframes ss-help-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
@keyframes ss-ac-tip-in{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion: reduce){.ss-helpcard{animation:none}}
.ss-group{margin-bottom:18px}
.ss-grouphead{display:flex;align-items:center;gap:8px;padding:6px 2px;color:var(--dsw-alias-label-secondary);font-size:12px}
.ss-groupcollapse{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:1px solid transparent;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-family:inherit;transition:background .15s ease,color .15s ease}
.ss-groupcollapse:hover{background:var(--ss-surface-hover);color:var(--dsw-alias-label-primary)}
.ss-groupcollapse:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-groupcollapse-icon{transition:transform .15s ease}
.ss-groupcollapse-icon.collapsed{transform:rotate(-90deg)}
.ss-groupanim{overflow:hidden;transition:height .26s cubic-bezier(.2,0,0,1)}
.ss-grouphead b{color:var(--dsw-alias-label-primary);font-weight:600}
.ss-grouphead .ss-wspath{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px;opacity:.75;direction:rtl;text-align:left}
.ss-row{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:8px;border:1px solid transparent;transition:background-color .18s ease,border-color .18s ease}
.ss-row:hover{background:var(--dsw-alias-bg-layer-1)}
.ss-row.selected{background:var(--dsw-alias-bg-layer-2)}
.ss-check{width:14px;height:14px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;flex:none;margin:0}
.ss-rowmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.ss-rowtitle{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary);background:none;border:none;padding:0;text-align:left;font-family:inherit;cursor:pointer}
.ss-rowtitle:hover{text-decoration:underline;text-underline-offset:2px}
.ss-rowmain .ss-rowtitle{align-self:flex-start;max-width:100%}
/* usage ranking: position numbers; the top three tint red / orange / yellow */
.ss-rank{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 5px;border-radius:7px;border:1px solid transparent;font-size:12px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.ss-rank-1,.ss-rank-2,.ss-rank-3{background:color-mix(in srgb,currentColor 12%,transparent);border-color:color-mix(in srgb,currentColor 40%,transparent)}
.ss-rank-1{color:var(--dsw-alias-state-error-primary)}
.ss-rank-2{color:var(--dsw-alias-state-warn-primary)}
.ss-rank-3{color:#a97700}
body[data-ds-dark-theme] .ss-rank-3{color:#ecc94b}
/* the ranking holds every session; past ~5 rows it scrolls inside the card */
.ss-rankscroll{max-height:272px;overflow-y:auto;overflow-x:hidden;margin:0 -8px;padding:0 8px}
.ss-rankscroll::-webkit-scrollbar{width:5px}
.ss-rankscroll::-webkit-scrollbar-track{background:transparent}
.ss-rankscroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:999px}
.ss-rankscroll::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-border-l3)}
.ss-rowmeta{font-size:11px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ss-rowactions{display:flex;align-items:center;gap:10px;flex:none;margin-left:6px}
.ss-rowactions .ss-iconbtn{width:auto;height:auto;padding:4px 8px}
.ss-iconbtn{appearance:none;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;padding:4px 7px;font-size:11px;font-family:inherit;cursor:pointer;white-space:nowrap}
.ss-iconbtn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.ss-iconbtn:disabled{opacity:.4;cursor:not-allowed}
.ss-iconbtn.danger:hover:not(:disabled){color:var(--dsw-alias-state-error-primary)}
.ss-empty{color:var(--dsw-alias-label-secondary);padding:36px 8px;text-align:center;font-size:12px}
.ss-empty-illustrated{display:flex;flex-direction:column;align-items:center;padding:44px 8px 40px}
.ss-empty-illustrated svg{opacity:.5;margin-bottom:10px;flex:none}
/* skeleton: keeps the sessions layout on screen during a cold bootstrap so the
   page never flashes empty before the first snapshot arrives */
.ss-skeleton{padding:2px 0 8px}
.ss-skel{position:relative;overflow:hidden;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 9%,transparent)}
.ss-skel::after{content:'';position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent),transparent);animation:ss-skel-shimmer 1.25s ease-in-out infinite}
@keyframes ss-skel-shimmer{to{transform:translateX(100%)}}
.ss-skelmeta{display:flex;gap:10px;align-items:center;padding:4px 2px 14px}
.ss-skel-line{display:inline-block;height:10px;border-radius:4px}
.ss-skel-line.small{height:9px}
.ss-skel-group{height:12px;width:180px;margin:6px 2px 18px}
.ss-skelrow{display:flex;gap:12px;align-items:flex-start;padding:10px 2px}
.ss-skel-circle{width:18px;height:18px;border-radius:5px;flex:none;margin-top:2px}
.ss-skellines{display:flex;flex-direction:column;gap:8px;flex:1;min-width:0}
@media (prefers-reduced-motion: reduce){.ss-skel::after{animation:none}}
.ss-error{color:var(--dsw-alias-state-error-primary);font-size:12px;padding:12px 0}
.ss-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid var(--dsw-alias-state-warn-primary);border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
/* switch: mirror the host primitive's own colors (border-l3 track, brand track
   when on, label-primary-foreground thumb) so the on/off states stay legible in
   both themes, with a slightly longer, eased slide than the host default */
.ss-switch{position:relative;box-sizing:border-box;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3);cursor:pointer;flex:none;transition:background-color .26s ease}
.ss-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}
.ss-switch:disabled{opacity:.5;cursor:not-allowed}
.ss-switch:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.ss-switch span{position:absolute;top:2px;left:2px;display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-switch-thumb,var(--dsw-alias-label-secondary));transition:transform .26s cubic-bezier(.3,0,.2,1),background-color .26s ease}
.ss-switch[aria-checked="true"] span{transform:translateX(16px);background:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base))}
.ss-overlay{position:fixed;inset:0;z-index:1200;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:24px}
.ss-modal{position:relative;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;max-width:480px;width:100%;padding:20px;box-shadow:0 12px 40px rgba(0,0,0,.35)}
.ss-modalclose{position:absolute;top:10px;right:10px;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:18px;line-height:1;cursor:pointer;transition:background .15s ease,color .15s ease}
.ss-modalclose:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.ss-modalclose:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.ss-modal h3{margin:0 0 8px;font-size:15px;color:var(--dsw-alias-label-primary)}
.ss-modal h3.ss-modaltitle-withicon{display:flex;align-items:center;gap:8px}
.ss-modalicon-badge{flex:0 0 auto;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:inherit}
.ss-modalicon-badge.danger{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary)}
.ss-modalspin{display:block;box-sizing:border-box;border-radius:50%;corner-shape:round;border:1.8px solid color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent);border-top-color:var(--dsw-alias-label-primary);animation:ss-spin .9s linear infinite}
.ss-modal p{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.65;margin:0 0 18px}
.ss-modalstatus{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin:-8px 0 18px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.6}
.ss-modalbar{position:relative;flex:1 0 100%;height:2px;margin-bottom:6px;border-radius:1px;background:var(--dsw-alias-border-l1);overflow:hidden}
.ss-modalbar span{position:absolute;top:0;left:-40%;width:40%;height:100%;border-radius:1px;background:var(--dsw-alias-brand-primary);animation:ss-modalbar 1.5s ease-in-out infinite}
@keyframes ss-modalbar{0%{left:-40%}100%{left:100%}}
.ss-modalstatusphase{color:var(--dsw-alias-label-primary)}
.ss-modalstatuselapsed{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.ss-modalstatushint{flex:1 0 100%;color:var(--dsw-alias-label-tertiary)}
.ss-modalstatushint.warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-label-secondary))}
.ss-modalbody{display:flex;flex-direction:column;gap:4px;margin:-8px 0 18px;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.6;word-break:break-word}
.ss-previewtoggle{align-self:flex-start;margin-top:2px;padding:0;border:none;background:none;color:var(--dsw-alias-state-business-primary);font-family:inherit;font-size:12px;cursor:pointer}
.ss-previewtoggle:hover{text-decoration:underline}
.ss-modalpreview{max-height:40vh;overflow:auto}
.ss-modaldesc + .ss-modalpreview{margin-top:6px}
.ss-confirmsizes{max-height:180px;overflow:auto;margin-top:6px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:6px}
.ss-confirmsize{display:flex;align-items:baseline;gap:12px;min-width:0;font-size:12px}
.ss-confirmsizetitle{color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.ss-confirmsizesize{margin-left:auto;flex:none;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.ss-modalfoot{display:flex;justify-content:flex-end;gap:8px}
.ss-modal.ss-exportmodal{width:min(520px,calc(100vw - 48px))}
.ss-dialoghint{margin:-6px 0 14px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.55}
.ss-formatlist{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}
.ss-formatrow{display:flex;align-items:center;gap:10px;width:100%;padding:9px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--ss-surface);color:var(--dsw-alias-label-primary);font-family:inherit;text-align:left;cursor:pointer;transition:background .15s ease,border-color .15s ease}
.ss-formatrow:hover{background:var(--ss-surface-hover)}
.ss-formatrow.active{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 38%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--ss-surface));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}
.ss-formatbody{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.ss-formatlabel{font-size:13px;font-weight:500;line-height:20px}
.ss-formatext{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.ss-formatcheck{flex:none;color:color-mix(in srgb,var(--dsw-alias-brand-primary) 62%,var(--dsw-alias-label-secondary))}
.ss-filename{display:flex;align-items:center;gap:10px;min-width:0;padding:10px 12px;margin-bottom:14px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base)}
.ss-filenamekey{flex:none;font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-filenameval{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-primary)}
.ss-modalfoot .ss-modalfootstart{margin-right:auto}
.ss-autocleanmodal{width:min(780px,calc(100vw - 48px));max-width:none;max-height:calc(100vh - 48px);display:flex;flex-direction:column;overflow:hidden;--ss-surface:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,var(--dsw-alias-bg-layer-2));--ss-surface-hover:color-mix(in srgb,var(--dsw-alias-label-primary) 16%,var(--dsw-alias-bg-layer-2))}
.ss-autocleanmodal .ss-btn:not(.primary):not(.danger){background:var(--ss-surface);border-color:var(--dsw-alias-border-l1)}
.ss-autocleanmodal .ss-btn:not(.primary):not(.danger):hover:not(:disabled){background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l2)}
.ss-autocleanbody{flex:1;min-height:0;display:flex;flex-direction:column;gap:14px;overflow:auto;margin:2px 0 16px}
.ss-autocleancard{display:flex;flex-direction:column;min-height:0;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px}
.ss-autocleancardrules{flex:none;background:var(--dsw-alias-bg-layer-2)}
.ss-ac-master{display:flex;align-items:center;gap:10px;padding-top:2px}
.ss-ac-masterlabel{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-ac-master .ss-switch{margin-left:auto}
.ss-ac-masterhint{margin-top:6px;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.ss-ac-divider{height:1px;background:var(--dsw-alias-border-l1);margin:12px 0 0}
.ss-autocleancardrules.is-off .ss-ac-rulegrid{opacity:.5;cursor:not-allowed}
.ss-autocleancardrules.is-off .ss-ac-rulegrid input,.ss-autocleancardrules.is-off .ss-ac-rulegrid button{cursor:not-allowed}
.ss-ac-offhint{margin-top:10px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-autocleancardpreview.is-off .ss-aclist,.ss-autocleancardpreview.is-off .ss-ac-empty{opacity:.5}
.ss-autocleancardpreview.is-off .ss-ac-summary{opacity:.55}
.ss-autocleancardpreview.is-off .ss-ac-cardhead{opacity:.65}
.ss-autocleancardpreview{flex:none;height:min(260px,38vh);padding:16px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,var(--dsw-alias-bg-layer-2))}
.ss-ac-rulegrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 40px}
.ss-ac-rule{min-width:0;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.ss-ac-rule:nth-child(1),.ss-ac-rule:nth-child(2){border-top:0}
.ss-ac-rulespan{grid-column:1/-1}
.ss-ac-rule.ss-ac-rulespan{padding-bottom:0}
.ss-ac-rule-row{display:flex;align-items:flex-start;justify-content:flex-start;gap:14px}
.ss-ac-ruletext{flex:0 0 164px;min-width:0;padding-top:1px}
.ss-ac-exclheadtext{flex:1 1 auto;min-width:0}
.ss-ac-rulelbl{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-ac-rulehint{margin-top:2px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.ss-ac-rulectl{flex:none;display:flex;align-items:center;gap:8px;padding-top:1px}
.ss-ac-ctrlindent{display:flex;align-items:center;margin-right:32px}
.ss-ac-rule-actions{display:flex;align-items:center;gap:10px}
.ss-ac-linkbtn{padding:0;border:0;background:none;font-family:inherit;font-size:11px;line-height:1;color:var(--dsw-alias-label-secondary);cursor:pointer}
.ss-ac-linkbtn:hover{color:var(--dsw-alias-label-primary)}
.ss-ac-exclwrap{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .2s ease,opacity .2s ease,margin-top .2s ease}
.ss-ac-exclwrap.is-open{grid-template-rows:1fr;opacity:1;margin-top:8px}
.ss-ac-exclinner{min-height:0;overflow:hidden}
.ss-ac-excllist{margin-top:0;max-height:160px;overflow:auto;padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.ss-ac-excllist .ss-acchecks{gap:6px 14px;max-height:none;overflow:visible;padding:0}
.ss-ac-rule-summary{padding:9px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,var(--dsw-alias-bg-layer-2));font-size:11px;line-height:1.7;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-ac-rule-summary:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 40%,transparent);outline-offset:2px}
.ss-ac-summarytip{position:fixed;z-index:1500;box-sizing:border-box;padding:10px 12px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;box-shadow:var(--dsw-elevation-prominent,0 10px 30px rgba(0,0,0,.35));color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.5;white-space:normal;word-break:break-word;pointer-events:none;animation:ss-ac-tip-in .14s ease-out}
.ss-ac-summarytip-tail{position:absolute;bottom:-6px;width:10px;height:10px;background:var(--dsw-alias-bg-layer-2);border-right:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2);transform:rotate(45deg)}
.ss-ac-summarytip.below .ss-ac-summarytip-tail{bottom:auto;top:-6px;transform:rotate(225deg)}
.ss-ac-tiprow{margin:0}
.ss-ac-tiprow + .ss-ac-tiprow{margin-top:3px}
.ss-ac-tiplane{color:var(--dsw-alias-label-secondary);font-weight:600}
.ss-ac-tipvalue{color:var(--dsw-alias-label-primary)}
@media (prefers-reduced-motion: reduce){.ss-ac-summarytip{animation:none}}
.ss-ac-rule-summary.is-off{opacity:.5}
.ss-ac-rule-summary .ss-ac-rslabel{color:var(--dsw-alias-label-secondary)}
.ss-ac-rule-summary .ss-ac-rsval{color:var(--dsw-alias-label-primary);font-weight:600}
@media (prefers-reduced-motion:reduce){.ss-ac-exclwrap{transition:none}}
.ss-ac-footleft{display:flex;align-items:center;gap:10px;margin-right:auto;min-width:0}
.ss-ac-footleft .ss-acfootinfo{margin-right:0}
.ss-ac-footswitchlabel{font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-ac-cardhead{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;margin-bottom:6px}
.ss-ac-cardtitle{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.ss-ac-enablehint{margin-top:4px;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.ss-ac-group{margin:16px 0 2px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-ac-summary{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-ac-excluded{margin-top:6px;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-tertiary);word-break:break-word}
.ss-ac-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px}
.ss-btnbadge{margin-left:6px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;min-width:14px;height:14px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-state-warn-primary);color:#2b2100;font-size:11px;line-height:1}
.ss-acrow{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.ss-ac-group + .ss-acrow{border-top:none;padding-top:6px}
.ss-acrowcolumn{flex-direction:column;align-items:stretch}
.ss-acrowlabel{display:flex;flex-direction:column;gap:3px;font-size:11px;font-weight:400;line-height:1.6;color:var(--dsw-alias-label-secondary);min-width:0}
.ss-acrowlabel small{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.6;font-weight:400}
.ss-acrowlabel-strong{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-acrowlabel-strong small{font-weight:400}
.ss-acnum{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:12px;flex:none}
.ss-acnumunit{display:inline-block;width:26px;flex:none;text-align:right}
.ss-acnumwrap{position:relative;display:inline-flex;align-items:center;flex:none}
.ss-acnuminput{width:96px;height:30px;flex:none;box-sizing:border-box;padding:0 26px 0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--ss-surface,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;text-align:left;transition:border-color .15s ease}
.ss-acnuminput:hover{border-color:var(--dsw-alias-border-l2)}
.ss-acnuminput:focus{outline:none;border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 34%,var(--dsw-alias-bg-layer-2))}
.ss-acnuminput{appearance:textfield;-moz-appearance:textfield}
.ss-acnuminput::-webkit-inner-spin-button,.ss-acnuminput::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.ss-acarrows{position:absolute;right:6px;top:5px;bottom:5px;width:14px;display:flex;flex-direction:column;justify-content:space-between}
.ss-acarrow{display:flex;align-items:center;justify-content:center;width:14px;height:9px;margin:0;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.ss-acarrow:hover{color:var(--dsw-alias-label-primary)}
.ss-acarrow::before{content:'';width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent}
.ss-acarrowup::before{border-bottom:5px solid currentColor}
.ss-acarrowdown::before{border-top:5px solid currentColor}
.ss-acchecks{display:flex;flex-wrap:wrap;gap:4px 14px;max-height:84px;overflow:auto;padding-top:6px}
.ss-acheck{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap}
.ss-acheck input{width:14px;height:14px;flex:none;accent-color:var(--dsw-alias-brand-primary);margin:0}
.ss-acsection{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:2px 0 8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-acsection .ss-acsum{font-weight:400;color:var(--dsw-alias-label-secondary);font-size:12px}
.ss-aclist{flex:1;min-height:0;overflow:auto;margin-top:10px;padding-right:2px}
.ss-acitem{display:flex;align-items:flex-start;gap:10px;padding:12px 12px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.ss-acitem:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}
.ss-acitem + .ss-acitem{margin-top:8px}
.ss-acitem input{accent-color:var(--dsw-alias-brand-primary);margin:2px 0 0;flex:none}
.ss-acitemmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ss-acitemtitle{font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-acitemmeta{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;flex-wrap:wrap;gap:8px}
.ss-acreasons{display:flex;flex-wrap:wrap;gap:4px;flex:none}
.ss-acreason{font-size:11px;line-height:18px;padding:0 6px;border-radius:999px;color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);white-space:nowrap}
.ss-ac-empty{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:8px 12px;text-align:center}
.ss-ac-emptyicon{display:flex;color:var(--dsw-alias-label-tertiary)}
.ss-ac-emptytitle{font-size:12px;font-weight:500;color:var(--dsw-alias-label-primary)}
.ss-ac-emptyhint{font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary);max-width:460px}
.ss-ac-emptylink{margin-top:0}
.ss-ac-emptyaction{height:26px;flex:none;display:flex;align-items:center;justify-content:center}
.ss-acfootinfo{margin-right:auto;font-size:12px;color:var(--dsw-alias-label-secondary);align-self:center}
.ss-acpreviewonly{margin:8px 0 0;font-size:11px;color:var(--dsw-alias-label-secondary)}
.ss-autocleanmodal.is-result{width:min(440px,calc(100vw - 48px))}
.ss-acresult{display:flex;flex-direction:column;gap:10px;margin:6px 0 12px;font-size:12px;color:var(--dsw-alias-label-primary)}
.ss-acresulthead{display:flex;align-items:center;gap:10px}
.ss-acresulticon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.ss-acresulticon[data-tone=success]{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent)}
.ss-acresulticon[data-tone=error]{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}
.ss-acresulttitle{font-weight:600;font-size:12px;color:var(--dsw-alias-label-primary);margin-bottom:2px}
.ss-acresultline{font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-acresulterrors{margin-top:2px}
.ss-acresulterrline{font-size:11px;color:var(--dsw-alias-state-error-primary);margin-bottom:4px}
.ss-acresult ul{margin:0;padding-left:18px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.7;word-break:break-word;max-height:160px;overflow:auto}
.ss-acresultmore{margin-top:4px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:1300;display:flex;align-items:center;gap:14px;background:var(--dsw-alias-toast-bg);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:10px 14px;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.3);color:var(--dsw-alias-label-primary);max-width:min(560px,90vw)}
.ss-undoaction{display:inline-flex;align-items:center;gap:8px;flex:none;padding-left:10px;border-left:1px solid var(--dsw-alias-border-l2)}
.ss-undobtn{appearance:none;border:0;background:transparent;color:#007AFF;font-family:inherit;font-size:12px;font-weight:400;line-height:20px;padding:2px 4px;border-radius:6px;cursor:pointer}
.ss-undobtn:hover{background:transparent;color:#007AFF}
.ss-undobtn:focus-visible{outline:2px solid #007AFF;outline-offset:1px}
.ss-global-toast{position:fixed;right:20px;bottom:22px;z-index:1400;max-width:320px;padding:10px 14px;border-radius:10px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);box-shadow:0 8px 24px rgba(0,0,0,.3);color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.5;opacity:0;transform:translateY(8px);pointer-events:none;transition:opacity .18s ease,transform .18s ease}
.ss-global-toast-open{opacity:1;transform:translateY(0)}
.ss-link{background:none;border:none;color:var(--dsw-alias-brand-primary);cursor:pointer;font-size:12px;padding:0;font-family:inherit}
.ss-link:hover{text-decoration:underline}
.ss-field{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding:12px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ss-field:last-child{border-bottom:none}
.ss-field:first-of-type{padding-top:2px}
.ss-fieldlabel{font-size:12px;color:var(--dsw-alias-label-primary)}
.ss-fieldicon{display:inline-flex;align-items:center;gap:6px}
.ss-fieldicon svg{flex:none;opacity:.8}
.ss-fieldlabel small{display:block;color:var(--dsw-alias-label-secondary);font-size:11px;margin-top:3px;max-width:520px;line-height:1.55}
.ss-radios{display:flex;flex-direction:column;gap:6px;white-space:nowrap}
.ss-fieldstack .ss-fieldlabel{width:100%}
.ss-radios-inline{flex-direction:row;flex-wrap:wrap;gap:4px 18px;white-space:normal;margin-top:8px}
.ss-radio{display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;color:var(--dsw-alias-label-primary);white-space:nowrap}
.ss-radio input{accent-color:var(--dsw-alias-brand-primary);width:14px;height:14px;margin:0}
.ss-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);word-break:break-all}
.ss-settingshead{margin-bottom:16px}
.ss-chiprow{display:flex;gap:6px;flex-wrap:wrap}
.ss-panelitem{border-bottom:1px solid var(--dsw-alias-border-l1)}
.ss-panelitem:last-child{border-bottom:none}
.ss-panelrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;row-gap:6px;padding:9px 4px}
.ss-panelglyph{width:24px;height:24px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);font-size:11px;flex:none}
.ss-panelmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;cursor:pointer}
.ss-panellabel{font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-panelid{font-size:10px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.ss-meta{font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-panelinline{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;white-space:normal;overflow:visible}
.ss-badge.ok{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,transparent)}
.ss-badge.error{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent)}
.ss-badge.muted{color:var(--dsw-alias-label-secondary);opacity:.85}
.ss-badge.info{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent)}
.ss-expand{flex:none;width:22px;height:22px;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.ss-expand:hover{background:var(--ss-surface-hover,var(--dsw-alias-interactive-bg-hover));color:var(--dsw-alias-label-primary)}
.ss-expand:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-expand-icon{transition:transform .16s ease}
.ss-expand-icon.open{transform:rotate(180deg)}
.ss-expand-spacer{flex:none;width:22px;height:22px}
.ss-subtree{margin-left:14px;border-left:1px solid var(--dsw-alias-border-l2)}
.ss-subtree .ss-panelitem:last-child{border-bottom:none}
.ss-subrow{position:relative;padding-left:10px}
.ss-subrow::before{content:'';position:absolute;left:0;top:50%;width:10px;height:1px;background:var(--dsw-alias-border-l2)}
.ss-detail{border-top:1px solid var(--dsw-alias-border-l1);padding:10px 12px 12px 34px;background:color-mix(in srgb,var(--ss-surface) 90%,#000 10%);border-radius:10px;margin:2px 0 8px}
.ss-detail-anim{display:grid;grid-template-rows:1fr;min-height:0;overflow:hidden;transition:height .26s cubic-bezier(.2,0,0,1)}
.ss-detail-anim.open{animation:ss-detail-in .26s cubic-bezier(.2,0,0,1) both}
.ss-detail-anim.closing{pointer-events:none}
.ss-detail-anim > *{min-width:0;min-height:0}
@keyframes ss-detail-in{from{grid-template-rows:0fr}to{grid-template-rows:1fr}}
.ss-detailgrid{display:grid;grid-template-columns:minmax(0,0.94fr) minmax(0,1.06fr);gap:6px 12px}
.ss-detailrow{display:flex;gap:8px;font-size:11px;line-height:18px;min-width:0;align-items:center;min-height:18px}
.ss-detailrow:last-child .ss-detailval{white-space:normal;overflow:visible;text-overflow:clip}
.ss-detailkey{flex:none;min-width:64px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.ss-detailval{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}
.ss-phase-pending{color:var(--dsw-alias-label-secondary)}
.ss-phase-loading{color:var(--dsw-alias-state-warn-primary)}
.ss-phase-active{color:var(--dsw-alias-state-success-primary)}
.ss-phase-failed{color:var(--dsw-alias-state-error-primary)}
.ss-phase-unloading{color:var(--dsw-alias-state-warn-primary)}
.ss-phase-notloaded{color:var(--dsw-alias-label-secondary)}
.ss-phase-builtin{color:var(--dsw-alias-label-secondary)}
.ss-phase-unknown{color:var(--dsw-alias-label-secondary)}
.ss-phasewrap{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:2px;min-width:0}
.ss-phasewrap .ss-phase{color:var(--dsw-alias-label-primary)}
.ss-phasereason{color:var(--dsw-alias-label-primary);font-size:11px;font-weight:400;white-space:normal}
.ss-detaildesc{margin-top:8px;font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.ss-detaildescrow{display:flex;align-items:flex-start;gap:8px;margin-top:8px}
.ss-detaildescrow .ss-detaildesc{margin-top:0;flex:1;min-width:0}
.ss-detaildescrow .ss-btn{flex:none}
.ss-detaildivider{border-top:1px solid var(--dsw-alias-border-l1);margin:10px 0 8px}
.ss-detailactions{display:flex;gap:8px;margin-top:10px}
.ss-detailvalnode{display:flex;align-items:center;gap:8px;min-width:0}
.ss-compatval{display:inline-flex;align-items:center;min-width:0;white-space:normal}
.ss-compattext{min-width:0;white-space:normal}
.ss-compatlabel{font-weight:500}
.ss-compatreason{color:var(--dsw-alias-label-primary);font-weight:400}
.ss-compat-on{color:var(--dsw-alias-state-success-primary)}
.ss-compat-failed{color:var(--dsw-alias-state-error-primary)}
.ss-compat-warn{color:var(--dsw-alias-state-warn-primary)}
.ss-compat-off{color:var(--dsw-alias-label-secondary)}
.ss-idline{display:inline-flex;align-items:center;gap:6px;min-width:0}
.ss-idtext{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-copyid{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:1px solid transparent;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-family:inherit;transition:background .15s ease,color .15s ease}
.ss-copyid:hover{background:var(--ss-surface-hover);color:var(--dsw-alias-label-primary)}
.ss-copyid:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-tip{display:inline-flex;align-items:safe center;gap:8px;position:fixed;z-index:100;width:max-content;box-sizing:border-box;max-width:min(50vw,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:3px 7px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-tooltip-bg,var(--dsw-alias-bg-overlay));color:var(--dsw-static-neutral-bluish-00,#fff);font-size:13px;line-height:20px;white-space:pre-line;overflow-wrap:break-word;pointer-events:none;animation:ss-tip-in .15s var(--ds-ease-in-out,ease)}
@keyframes ss-tip-in{from{opacity:0}}
.ss-rowpreview{position:fixed;z-index:100;width:max-content;max-width:min(460px,calc(100vw - 24px));box-sizing:border-box;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.5;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:none;visibility:hidden}
.ss-rowpreview .ss-rp-title{font-weight:600;font-size:12.5px;margin-bottom:6px;white-space:pre-wrap;overflow-wrap:break-word}
.ss-rowpreview .ss-rp-path{color:var(--dsw-alias-label-secondary);font-size:11px;margin-bottom:6px;overflow-wrap:break-word}
.ss-rowpreview .ss-rp-line{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--dsw-alias-label-secondary);font-size:11px}
.ss-rowpreview .ss-rp-sep{height:1px;background:var(--dsw-alias-border-l1);margin:8px 0}
.ss-rowpreview .ss-rp-foot{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-others{margin-top:18px}
.ss-others-head{width:100%;display:flex;align-items:center;gap:6px;padding:6px 4px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:600;text-align:left;cursor:pointer;border-radius:var(--dsw-radius-md)}
.ss-others-head:hover{color:var(--dsw-alias-label-primary);background:var(--ss-surface-hover,var(--dsw-alias-interactive-bg-hover))}
.ss-others-head:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ss-othercard{margin-top:4px}
.ss-hint{font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:8px;line-height:1.55}
/* --- motion: short fades, within the host's own 150-200ms easing range --- */
.ss-actionnote{position:fixed;z-index:2000;left:0;top:0;display:flex;align-items:center;gap:6px;box-sizing:border-box;height:46px;padding:0 14px;pointer-events:none;border-radius:10px;border:1px solid transparent;background:var(--dsw-alias-toast-bg);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.3);transform:translate(-50%,-20px);transition:transform .32s cubic-bezier(.2,0,0,1),top .18s ease}
.ss-actionnote-icon{display:inline-flex;flex:none;width:14px;height:14px;align-items:center;justify-content:center;color:var(--dsw-alias-state-success-primary)}
.ss-actionnote-icon svg{display:block}
.ss-actionnote-text{display:inline-block}
.ss-actionnote.show{transform:translate(-50%,0)}
.ss-actionnote.is-hiding{opacity:0;transform:translate(-50%,-20px);transition:opacity .4s ease,transform .4s cubic-bezier(.4,0,.8,1)}
.ss-actionnote[data-tone=warning] .ss-actionnote-icon{color:var(--dsw-alias-state-warn-primary)}
.ss-actionnote[data-tone=error] .ss-actionnote-icon{color:var(--dsw-alias-state-error-primary)}

@keyframes ss-fade-in{from{opacity:0}to{opacity:1}}
.ss-fade{animation:ss-fade-in .16s ease-out both}
    .ss-sessionssummary{display:flex;align-items:center;flex-wrap:wrap;gap:14px;min-height:32px;margin:2px 2px 12px;font-size:12px;color:var(--dsw-alias-label-secondary)}
    .ss-sessionssummary b{color:var(--dsw-alias-label-primary)}
    .ss-sessioncard{padding:6px 14px 10px}
    .ss-sessioncard .ss-group{margin-bottom:10px}
    .ss-sessioncard .ss-group:last-child{margin-bottom:0}
    .ss-sessioncard .ss-grouphead{padding:12px 2px 8px;margin-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px}
    .ss-sessioncard .ss-group .ss-row{margin-bottom:6px}
    .ss-sessioncard .ss-group .ss-row:last-child{margin-bottom:0}
    .ss-sessioncard .ss-empty{padding:28px 8px}
    .ss-selectbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
@media (prefers-reduced-motion:reduce){.ss-fade{animation:none}.ss-tip{animation:none}.ss-groupanim{transition:none}.ss-detail-anim,.ss-detail-anim.open,.ss-detail-anim.closing{animation:none;transition:none}.ss-btn,.ss-iconbtn,.ss-copyid,.ss-groupcollapse,.ss-groupcollapse-icon,.ss-tab,.ss-switch,.ss-switch span,.ss-backtop{transition:none}}
/* --- settings page: lives inside the host settings dialog, so the dialog's
   own surface, padding and type scale apply instead of our app-shell layout --- */
.ss-settings{background:transparent;height:auto;overflow:visible;font-size:14px;line-height:22px;--ss-surface:color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--dsw-alias-bg-layer-2));--ss-surface-hover:color-mix(in srgb, var(--dsw-alias-label-primary) 11%, var(--dsw-alias-bg-layer-2))}
.ss-settings .ss-page{max-width:none;margin:0;padding:0 0 24px;gap:0;animation:none}
.ss-settings .ss-settingshead{margin:0 0 14px}
.ss-settings .ss-title{font-size:18px;line-height:26px;font-weight:600;letter-spacing:0;margin:0}
.ss-settings .ss-sub{font-size:13px;line-height:20px;margin-top:4px}
.ss-settings .ss-field{padding:16px 0;gap:24px}
.ss-settings .ss-field:first-of-type{padding-top:6px}
.ss-settings .ss-fieldlabel{font-size:14px;line-height:22px}
.ss-settings .ss-fieldlabel small{font-size:13px;line-height:20px;margin-top:2px;max-width:560px}
.ss-previewmodule .ss-field{border-bottom:none}
.ss-previewmodule .ss-field:first-of-type{padding-top:16px}
.ss-previewmodule .ss-field:last-child{border-bottom:1px solid var(--dsw-alias-border-l1)}
.ss-previewmodule .ss-field + .ss-field{padding-top:8px}
.ss-previewmodule .ss-field + .ss-field .ss-fieldlabel{padding-left:0}
.ss-previewmodule .ss-previewdelay{flex-direction:column;align-items:flex-start;gap:6px}
.ss-previewmodule .ss-radiosrow{display:flex;flex-direction:row;flex-wrap:wrap;gap:16px;padding-top:2px}
.ss-settings .ss-radio{font-size:14px;line-height:22px;gap:9px}
.ss-settings .ss-radio input{width:15px;height:15px}
.ss-settings .ss-card{background:transparent;border:0;border-radius:0;padding:4px 0 0;margin:6px 0 0}
.ss-settings .ss-card h4{font-size:13px;font-weight:600;letter-spacing:0;text-transform:none;margin:0 0 8px;color:var(--dsw-alias-label-secondary)}
.ss-settings .ss-notifycard h4{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-notifycard h4{display:flex;align-items:center;gap:8px}
.ss-notifytoggle{margin-left:auto;flex:none;height:24px;padding:0 8px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1;cursor:pointer}
.ss-notifytoggle:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.ss-notifytoggle:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 40%,transparent);outline-offset:1px}
.ss-notifytoggle{display:inline-flex;align-items:center;gap:4px}
.ss-notifychevron{flex:none;transition:transform .16s ease}
.ss-notifychevron.open{transform:rotate(180deg)}
.ss-notifycollapsedcount{margin-left:auto;flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;font-variant-numeric:tabular-nums}
.ss-notifycard.ss-notifycard-collapsed .ss-notifytoggle{margin-left:8px}
.ss-notifycard{transition:padding-bottom .38s cubic-bezier(.2,.7,.2,1)}
.ss-notifycard.ss-notifycard-collapsed{padding-bottom:4px}
.ss-notifybody{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .38s cubic-bezier(.2,.7,.2,1),opacity .28s ease,visibility 0s linear 0s}
.ss-notifybodyinner{overflow:hidden;min-height:0}
.ss-notifybody > .ss-notifybodyinner > :first-child{margin-top:0}
.ss-notifycard.ss-notifycard-collapsed .ss-notifybody{grid-template-rows:0fr;opacity:0;visibility:hidden;transition:grid-template-rows .38s cubic-bezier(.2,.7,.2,1),opacity .28s ease,visibility 0s linear .38s}
.ss-notifycount{color:var(--dsw-alias-label-secondary)}
.ss-notifycount b{color:var(--dsw-alias-state-business-primary);font-weight:600;font-variant-numeric:tabular-nums}
.ss-settings .ss-kpis{font-size:13px;line-height:22px;gap:10px}
.ss-settings .ss-kpis b{font-weight:600}
.ss-notifyactions{display:flex;flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;width:100%;box-sizing:border-box}
.ss-notifyactions .ss-btn{flex:none}
.ss-notifytotal{margin-left:auto;flex:none;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.ss-notifywrap{position:relative;margin-top:10px}
.ss-notifyhint{position:absolute;left:50%;bottom:10px;padding:5px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap;pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,.12);transform:translateX(-50%);animation:ss-hint-in .16s ease-out,ss-hint-out .28s ease-in 1.32s forwards}
@keyframes ss-hint-in{from{opacity:0;transform:translate(-50%,4px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes ss-hint-out{to{opacity:0}}
.ss-notifycard .ss-field:last-of-type,.ss-notifycard .ss-fieldstack{border-bottom:none}
.ss-notifycard .ss-hint{margin-top:8px}
.ss-notifycard .ss-radios{padding:4px 0 2px}
.ss-notifycard .ss-fieldlabel small{color:var(--dsw-alias-label-tertiary)}
.ss-notifycard .ss-hint{color:var(--dsw-alias-label-tertiary)}
.ss-notifyfooter{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 0 6px}
.ss-notifyintro{margin:0 0 10px}
.ss-notifylog{display:flex;flex-direction:column;gap:4px;margin-top:10px;max-height:300px;overflow:auto;padding-right:4px;scrollbar-gutter:stable}
.ss-notifylog::-webkit-scrollbar{width:5px}
.ss-notifylog::-webkit-scrollbar-track,.ss-notifylog::-webkit-scrollbar-track-piece{background:transparent}
.ss-notifylog::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:8px}
.ss-notifylog::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-border-l3)}
.ss-notifylog::-webkit-scrollbar-button,.ss-notifylog::-webkit-scrollbar-button:single-button,
.ss-notifylog::-webkit-scrollbar-button:vertical:start:decrement,.ss-notifylog::-webkit-scrollbar-button:vertical:end:increment{display:none;width:0;height:0;background:transparent}
.ss-notifylog::-webkit-scrollbar-corner{background:transparent}
.ss-notifylogempty{margin-top:10px;opacity:.6}
.ss-notifylogrow{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:8px 10px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;box-sizing:border-box}
.ss-notifylogrow:hover{background:var(--dsw-alias-bg-layer-1)}
.ss-notifylogrow.unread{background:var(--dsw-alias-bg-layer-2)}
.ss-notifylogrow:not(.unread){border-color:var(--dsw-alias-border-l1);background:transparent}
.ss-notifylogrow:not(.unread):hover{background:var(--dsw-alias-bg-layer-1)}
.ss-notifylogrow.unread .ss-notifylogtitle{font-weight:600}
.ss-notifylogrow:not(.unread) .ss-notifylogtitle{color:var(--dsw-alias-label-tertiary);font-weight:400}
.ss-notifylogrow:not(.unread) .ss-notifylogkind,
.ss-notifylogrow:not(.unread) .ss-notifylogws,
.ss-notifylogrow:not(.unread) .ss-notifylogsum,
.ss-notifylogrow:not(.unread) .ss-notifylogtime{opacity:.6}
.ss-notifylogkind{flex:none;min-width:48px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.ss-notifylogbody{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.ss-notifylogtitle{font-size:13px;line-height:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-notifylogws,.ss-notifylogsum,.ss-notifylogtime{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-notifylogtime{flex:none;margin-left:auto}
.ss-notifylogmuted{align-self:center}
.ss-notifytimes{display:flex;gap:20px;padding:8px 12px;margin-top:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);width:fit-content;max-width:100%}
.ss-notifytime{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-notifytime input[type=time]{height:28px;padding:0 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.ss-notifytime input[type=time]:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 var(--dsw-focus-ring-width) var(--dsw-focus-ring-color)}
.ss-mutelist{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:6px}
.ss-quietcard .ss-field{padding:14px 0}
.ss-quietcard .ss-field:first-of-type{padding-top:2px}
.ss-quietcard .ss-fieldlabel small{margin-top:5px}
.ss-quiettimesep{height:0;border-top:1px solid var(--dsw-alias-border-l1);margin-top:8px}
.ss-muteworkspace{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--dsw-alias-label-primary);cursor:pointer}
.ss-muteworkspace input{width:14px;height:14px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.ss-channelrow{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:6px 0 6px 14px;border-left:1px solid var(--dsw-alias-border-l2)}
.ss-channel{display:flex;align-items:center;gap:10px}
.ss-channellabel{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.ss-volumewrap{display:flex;align-items:center;gap:10px;min-width:230px}
.ss-volumerange{flex:1;min-width:120px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.ss-volumenum{width:64px;height:28px;padding:0 8px;text-align:right;font-size:12px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-sizing:border-box}
.ss-volumenum:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 var(--dsw-focus-ring-width) var(--dsw-focus-ring-color)}
.ss-volumenum:disabled{opacity:.5}
.ss-volumeunit{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.ss-subhead{font-size:12px;line-height:20px;font-weight:400;color:var(--dsw-alias-label-primary);margin:16px 0 2px}
.ss-soundrow{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.ss-soundrow+.ss-soundrow{border-top:none}
.ss-notifycard .ss-subhead.ss-tonehead{display:flex;align-items:center;height:58px;box-sizing:border-box;margin:0;padding:10px 0 0;line-height:20px}
.ss-notifycard .ss-behaviorsub{border-top:1px solid var(--dsw-alias-border-l1);margin-top:0;padding-top:18px}
.ss-soundicon{width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);flex:none}
.ss-soundmain{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.ss-soundlabel{font-size:12px;line-height:20px;color:var(--dsw-alias-label-primary)}
.ss-soundsub{font-size:11px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-soundactions{display:flex;align-items:center;gap:6px;flex:none}
.ss-soundbtn{width:32px;height:32px;display:flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;cursor:pointer;padding:0}
.ss-soundbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.ss-soundbtn:disabled{opacity:.45;cursor:default}
.ss-soundbtn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);outline-offset:1px}
.ss-settings .ss-mono{font-size:12px;line-height:18px}
.ss-settings .ss-btn,.ss-helpcard .ss-btn{height:34px;padding:0 16px;font-size:13px;border-radius:10px;background:var(--ss-surface);border:1px solid transparent;color:var(--dsw-alias-label-primary);transition:background .12s ease,border-color .12s ease}
.ss-settings .ss-btn:hover:not(:disabled),.ss-helpcard .ss-btn:hover:not(:disabled){background:var(--ss-surface-hover);border-color:var(--dsw-alias-border-l1)}
.ss-settings .ss-btn.ghost{background:var(--ss-surface);border-color:transparent;color:var(--dsw-alias-label-primary)}
.ss-settings .ss-toolbar{gap:10px;padding-top:4px}
.ss-settings .ss-hint{font-size:12px;line-height:18px;margin-top:10px}
/* --- settings navigation icon. DSH 0.2.2 exposes the keyed slot
   settings.section.icon (id = settings.section id), so the nav glyph is
   registered as slot content instead of being patched into the shell's DOM. --- */
/* --- quick jump palette (session-wide Ctrl+Alt+K) --- */
.ss-qj-overlay{position:fixed;inset:0;z-index:1300;background:rgba(0,0,0,.45);display:flex;align-items:flex-start;justify-content:center;padding:12vh 24px 24px}
.ss-qj-panel{width:min(720px,100%);max-height:70vh;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.35);overflow:hidden}
.ss-qj-head{padding:12px 16px 16px;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-qj-input{margin:0 12px 8px;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px;box-sizing:border-box}
.ss-qj-input:focus,.ss-qj-input:focus-visible{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 34%,var(--dsw-alias-bg-base));box-shadow:none;outline:none}
.ss-qj-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 12px 8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ss-qj-chip{font-size:11px;line-height:18px;padding:1px 9px;border-radius:999px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font-weight:400;cursor:pointer}
.ss-qj-chip:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 11%,var(--dsw-alias-bg-base))}
.ss-qj-chip.on{border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 11%,var(--dsw-alias-bg-base));font-weight:500}
.ss-qj-loading{padding:8px;text-align:center;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-qj-loading-content{display:flex;align-items:center;justify-content:center;gap:6px}
.ss-qj-spinner{width:16px;height:16px;flex:none;display:block;aspect-ratio:1;box-sizing:border-box;corner-shape:round;border:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 20%,transparent);border-top-color:var(--dsw-alias-label-primary);border-radius:50%;animation:ss-spin .8s linear infinite}
@media (prefers-reduced-motion:reduce){.ss-qj-spinner{animation:none}}
.ss-qj-list{flex:1;min-height:0;overflow:auto;padding:4px 8px 8px;scrollbar-gutter:stable}
.ss-qj-list::-webkit-scrollbar{width:5px}
.ss-qj-list::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:8px}
.ss-qj-list::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-border-l3)}
.ss-qj-list::-webkit-scrollbar-track{background:transparent}
.ss-qj-list::-webkit-scrollbar-button,.ss-qj-list::-webkit-scrollbar-button:single-button{display:none;width:0;height:0;background:transparent}
.ss-qj-item{display:flex;gap:12px;align-items:center;width:100%;padding:8px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px;text-align:left;cursor:pointer}
.ss-qj-item:hover,.ss-qj-item.active{background:var(--dsw-alias-bg-layer-2)}
.ss-qj-item:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
.ss-qj-kind{flex:none;width:64px;font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-qj-label{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-qj-label mark{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 26%,transparent);color:var(--dsw-alias-label-primary);border-radius:3px;padding:0 2px}
.ss-qj-role{flex:none;margin-left:2px;padding:0 5px;border-radius:4px;border:1px solid var(--dsw-alias-border-l1);font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-tertiary)}
.ss-qj-role.user{color:#c9c3ff;border-color:#4a3f9e}
.ss-qj-role.assistant{color:#9fd8b6;border-color:#2f5f45}
.ss-qj-meta{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-qj-copy{flex:none;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;line-height:14px;padding:1px 6px;border-radius:4px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);cursor:pointer;opacity:0;transition:opacity .15s ease,border-color .15s ease,color .15s ease}
.ss-qj-item:hover .ss-qj-copy,.ss-qj-item.active .ss-qj-copy,.ss-qj-copy:focus-visible{opacity:1}
.ss-qj-copy:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.ss-qj-empty{padding:24px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:12px}
.ss-qj-hint{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-qj-hintactions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;min-width:0}
.ss-qj-keys{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:18px;padding:1px 8px;border-radius:4px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary);white-space:nowrap;margin-left:auto}
.ss-kbd{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;line-height:16px;padding:0 4px;border-radius:4px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);margin-left:4px;white-space:nowrap}
.ss-kbdbtn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:160px;height:30px;box-sizing:border-box;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;font-weight:500;letter-spacing:.2px;line-height:24px;padding:0 22px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);cursor:pointer;margin-left:4px;white-space:nowrap;flex:none;user-select:none;transition:transform .26s ease;box-shadow:none}
.ss-kbdrow .ss-kbdbtn{transform:translateX(58px)}
.ss-kbdrow.is-cleared .ss-kbdbtn{transform:translateX(0)}
.ss-kbdbtn:not(.recording):hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.ss-kbdbtn.recording{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2))}
.ss-kbdtext{display:block;width:100%;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-kbdrow{position:relative;display:inline-flex;align-items:center;gap:6px;justify-content:flex-end;width:218px}
.ss-kbdclear{position:absolute;right:6px;top:50%;transform:translateY(-50%);border:none;background:transparent;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1;padding:0 1px;cursor:pointer;border-radius:3px;display:inline-flex;align-items:center}
.ss-kbdclear:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.ss-kbdrow .ss-btn.ghost.ss-kbdreset{font-size:11px;padding:0 10px;line-height:28px;height:30px;width:52px;min-width:52px;margin-left:0;justify-content:center;box-sizing:border-box;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));border:1px solid transparent;color:var(--dsw-alias-label-primary);opacity:0;pointer-events:none;transition:opacity .26s ease,border-color .26s ease}
.ss-kbdrow .ss-btn.ghost.ss-kbdreset.is-on{opacity:1;pointer-events:auto;border-color:var(--dsw-alias-border-l1)}
.ss-kbdrow .ss-btn.ghost.ss-kbdreset:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.ss-kbdrow .ss-btn.ghost.ss-kbdreset:active:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-bg-layer-3) 84%,var(--dsw-alias-label-primary) 16%);border-color:var(--dsw-alias-border-l2)}
.ss-kbdbtn:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary);box-shadow:none}
/* backup & restore */
.ss-backupcard{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.ss-field:has(+ .ss-backupcard){border-bottom:none}
.ss-backupcard h4{margin:0;font-size:13px;font-weight:600}
.ss-bkcardhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ss-bkchip{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:5px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary);font-size:11px}
.ss-bkcardmeta{display:flex;align-items:center;gap:8px;margin-left:auto;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-bkbar{display:flex;align-items:center;gap:8px;padding:9px 11px;border-radius:8px;font-size:12px;line-height:1.5}
.ss-bkbar.warn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 38%,transparent);color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary))}
.ss-bkbar.ok{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 8%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 32%,transparent);color:var(--dsw-alias-label-secondary)}
.ss-bkbar .ss-bkdotline{width:6px;height:6px;border-radius:50%;flex:none;background:var(--dsw-alias-state-warn-primary)}
.ss-bkbar.ok .ss-bkdotline{background:var(--dsw-alias-state-success-primary)}
.ss-bkbar .ss-link{margin-left:auto;flex:none;color:inherit}
.ss-backupcard .ss-link{color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.ss-bkbar.warn .ss-link{color:inherit}
.ss-bkhint{font-size:12px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.ss-bkactions{display:flex;gap:8px;flex-wrap:wrap}
.ss-bknote{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.ss-bkmodal{width:min(680px,calc(100vw - 32px));max-height:88vh;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,.4)}
.ss-bkhead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 20px 10px}
.ss-bkhead h3{margin:0;font-size:15px;font-weight:600}
.ss-bkhead p{margin:4px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.7}
.ss-bkclose{width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font-size:16px;line-height:1;padding:0;border-radius:6px;flex:none}
.ss-bkclose:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-secondary)}
.ss-bkclose svg{display:block}
.ss-bkclose:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.ss-bkbody{flex:1;min-height:0;overflow:auto;padding:4px 20px 12px}
.ss-bkkv{display:grid;grid-template-columns:92px 1fr;gap:8px 12px;font-size:12px;margin:4px 0 10px}
.ss-bkkv dt{color:var(--dsw-alias-label-tertiary)}
.ss-bkkv dd{margin:0}
.ss-bkfile{display:flex;align-items:center;justify-content:space-between;gap:12px}
.ss-bkrule{height:1px;background:color-mix(in srgb,var(--dsw-alias-border-l1) 68%,transparent);margin:12px 0}
.ss-bkgroup{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:12px 0 6px;font-size:12px;font-weight:600}
.ss-bkcheck{display:flex;align-items:flex-start;gap:10px;padding:5px 0}
.ss-bkcheck input{width:14px;height:14px;margin-top:2px;accent-color:#fff}
.ss-bkcheck .ss-bkmain{flex:1;min-width:0;font-size:12.5px}
.ss-bkcheckmeta{margin-left:auto;flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;padding-left:10px}
.ss-bkconflictrow{align-items:center}
.ss-bkconflicthint{margin:4px 0 0;font-size:11px}
.ss-bkpluginshint{margin:2px 0 6px;font-size:11px}
.ss-bkmeta{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-bktag{display:inline-flex;align-items:center;height:18px;padding:0 7px;margin-left:6px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);color:var(--dsw-alias-state-success-primary);font-size:11px}
.ss-bkmust{height:18px;padding:0 7px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);color:var(--dsw-alias-state-warn-primary);font-size:11px}
.ss-bkradios{display:flex;gap:14px;flex-wrap:wrap;justify-content:flex-end;font-weight:400}
.ss-bkradio{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:400;color:var(--dsw-alias-label-secondary);cursor:pointer}
.ss-bkselectcard{border:1px dashed var(--dsw-alias-border-l2);border-radius:14px;padding:16px;margin-bottom:12px}
.ss-bkselectcard .ss-bkgroup{margin-top:-6px}
.ss-bkfoot .ss-btn.primary{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}
.ss-bkfoot .ss-btn.primary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 88%,var(--dsw-alias-bg-base));border-color:var(--dsw-alias-label-primary)}
.ss-bkfoot .ss-btn.primary:disabled{opacity:.45}
.ss-bklist{display:flex;flex-direction:column;gap:8px;margin:10px 0 0;max-height:208px;overflow-y:auto;padding-right:4px}
.ss-bkrow{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid transparent;border-radius:10px;background:var(--dsw-alias-bg-layer-2);cursor:pointer}
.ss-bkrow:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,var(--dsw-alias-bg-layer-2))}
.ss-bkrow.on{background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-border-l2)}
.ss-bkname{flex:1;min-width:0}
.ss-bkname{min-width:0;flex:1}
.ss-bkpick{width:16px;height:16px;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l2);flex:none;position:relative;box-sizing:border-box}
.ss-bkrow.on .ss-bkpick{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary)}
.ss-bkrow.on .ss-bkpick::after{content:"";position:absolute;left:5px;top:2px;width:4px;height:7px;border:solid var(--dsw-alias-bg-layer-1);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.ss-bkpickerfoot{margin-top:10px;font-size:11px;line-height:1.7;color:var(--dsw-alias-label-tertiary)}
.ss-bkpickerfoot .ss-link{display:inline-block;margin-top:4px}
.ss-bkname{flex:1;min-width:0;font-size:12px}
.ss-bkrowmeta{font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.6;opacity:.82}
.ss-bkdel{width:24px;height:24px;flex:none;display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;border-radius:6px;padding:0}
.ss-bkdel:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);color:var(--dsw-alias-state-error-primary)}
.ss-bkdel:disabled{opacity:.45;cursor:default}
.ss-bkdeletepop{position:fixed;z-index:1400;width:280px;max-width:calc(100vw - 24px);padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);box-shadow:0 14px 34px rgba(0,0,0,.38);font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-bkdeletepop::after{content:"";position:absolute;left:50%;bottom:-6px;width:10px;height:10px;transform:translateX(-50%) rotate(45deg);background:var(--dsw-alias-bg-layer-2);border-right:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2)}
.ss-bkdeletepop.bottom::after{top:-6px;bottom:auto;transform:translateX(-50%) rotate(225deg)}
.ss-bkdeletepoptitle{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-bkdeletepopname{margin-top:6px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);word-break:break-all}
.ss-bkdeletepophint{margin-top:4px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-bkdeletepopactions{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}
.ss-bkdeletepopactions .ss-btn{height:26px;padding:0 10px;font-size:12px;border-radius:6px}
.ss-bkdeletepopactions .ss-btn.danger{color:var(--dsw-alias-state-error-primary);border-color:transparent;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent)}
.ss-bkdeletepopactions .ss-btn.danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 18%,transparent)}
.ss-bkdeletepopactions .ss-btn.danger:disabled{opacity:.45}
.ss-bkconfirm{margin-top:10px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 32%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);border-radius:8px;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.ss-bkconfirmactions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}
.ss-bkplugins{max-height:220px;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.ss-bkplugin{display:grid;grid-template-columns:minmax(0,1fr) 72px 46px 108px;column-gap:8px;align-items:center;padding:7px 10px;border-bottom:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 55%,transparent);font-size:12px}
.ss-bkplugin:last-child{border-bottom:none}
.ss-bkplugin .pnamecell{display:flex;align-items:center;min-width:0}
.ss-bkplugin .pnamemain{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-bkplugin .pkg{color:var(--dsw-alias-label-tertiary)}
.ss-tip.ss-tip-name{display:block;width:max-content;min-width:0;max-width:360px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:0 18px 40px rgba(0,0,0,.35);white-space:normal;overflow-wrap:break-word;font-size:12px;line-height:18px;max-height:none;overflow:visible;z-index:2000}
.ss-tip.ss-tip-name::after{content:'';position:absolute;left:50%;bottom:-6px;width:10px;height:10px;background:var(--dsw-alias-bg-layer-2);border-right:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2);transform:translateX(-50%) rotate(45deg)}
.ss-tip.ss-tip-name[data-side=bottom]::after{top:-6px;bottom:auto;transform:translateX(-50%) rotate(225deg)}
.ss-bkplugin .pver{font-size:11px;color:var(--dsw-alias-label-tertiary);text-align:right;white-space:nowrap}
.ss-bkplugin .pstate{width:46px;box-sizing:border-box;justify-self:end;text-align:center;font-size:10.5px;line-height:18px;padding:0;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 13%,transparent);color:var(--dsw-alias-state-success-primary);white-space:nowrap}
.ss-bkplugin .pstate.off{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-tertiary)}
.ss-bkplugin .pstatus{width:108px;min-width:0;font-size:11px;color:var(--dsw-alias-label-secondary);justify-self:end;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-bkplugin .pstatus.ok{color:var(--dsw-alias-state-success-primary)}
.ss-bkplugin .pstatus.err{color:var(--dsw-alias-state-error-primary)}
.ss-bkprogress{margin-top:10px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.ss-bkprogresshead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.ss-bkprogressmeta{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:400;color:var(--dsw-alias-label-tertiary)}
.ss-bkprogressmeta .bad{color:var(--dsw-alias-state-error-primary)}
.ss-bkprogressbar{margin:8px 0 4px;height:3px;border-radius:999px;background:var(--dsw-alias-border-l1);overflow:hidden}
.ss-bkprogressbar i{display:block;height:100%;background:var(--dsw-alias-state-success-primary);transition:width .3s ease}
.ss-bkstage{display:flex;align-items:center;gap:8px;font-size:12px;padding:5px 0;color:var(--dsw-alias-label-secondary)}
.ss-bkstage .sicon{width:14px;height:14px;flex:none;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:9px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary)}
.ss-bkstage.done .sicon{border-color:transparent;background:var(--dsw-alias-state-success-primary);color:#0d2414}
.ss-bkstage.fail .sicon{border-color:transparent;background:var(--dsw-alias-state-error-primary);color:#2a0c0f;font-weight:700}
.ss-bkstage.running .sicon{border-color:var(--dsw-alias-state-warn-primary);border-top-color:transparent;animation:ss-spin .8s linear infinite;color:transparent}
.ss-bkstage.skip .sicon{opacity:.5}
.ss-bkstage .smeta{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.ss-bkstage.done .smeta{color:var(--dsw-alias-label-tertiary)}
.ss-bkstage.fail .smeta{color:var(--dsw-alias-state-error-primary)}
.ss-bkprogressactions{display:flex;justify-content:flex-end;margin-top:8px}
.ss-bkwarn{margin-top:12px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,transparent);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,transparent);color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary));font-size:11px;line-height:1.7}
.ss-bkfoot{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px 18px;border-top:1px solid var(--dsw-alias-border-l1)}
.ss-bkempty{padding:18px 0;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.ss-bkdir{font-size:11px;color:var(--dsw-alias-label-tertiary);margin:2px 0 6px;word-break:break-all}
.ss-bkoption{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1);min-height:38px;box-sizing:border-box}
.ss-bkoption:first-child{border-top:none}
.ss-bkoption input{width:14px;height:14px;flex:none;margin:0;accent-color:#fff}
.ss-bkoptionlabel{font-size:12.5px;color:var(--dsw-alias-label-primary);flex:none;white-space:nowrap}
.ss-bkoptionhint{font-size:11px;color:var(--dsw-alias-label-tertiary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.ss-bkoptionmeta{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);margin-left:auto}
.ss-bkestimate{margin-top:14px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);display:flex;flex-direction:column;gap:5px}
.ss-bkestmain{font-size:12px;color:var(--dsw-alias-label-primary);line-height:1.6}
.ss-bkesthint{font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.6}
.ss-bkpath{margin-top:12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:transparent}
.ss-bkpathhead{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.ss-bkpathlabel{font-size:12px;color:var(--dsw-alias-label-secondary)}
.ss-bkfiletype{display:inline-flex;align-items:center;padding:1px 6px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.6;font-family:ui-monospace,Consolas,monospace}
.ss-bkpathactions{margin-left:auto;display:flex;gap:6px}
.ss-bkpathactions .ss-btn{height:22px;padding:0 7px;font-size:11px;border-radius:6px}
.ss-bkpathvalue{font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.7;word-break:break-all;font-family:ui-monospace,Consolas,monospace}
.ss-link{color:var(--dsw-alias-state-business-primary);cursor:pointer;font-size:11.5px}
`;

/* ------------------------------------------------------------- primitives */

function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

function resolveLabel(option, t, locale) {
  const label = option?.label;
  if (typeof label === 'function') {
    try {
      const value = label();
      return String(value ?? option.id);
    } catch {
      return String(option.id);
    }
  }
  if (typeof label === 'string') return label;
  if (label && typeof label === 'object') {
    const short = String(locale || '').split('-')[0];
    return String(label[locale] ?? label[short] ?? label.en ?? option.id);
  }
  return String(option?.id ?? '');
}

function cssAttr(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function fmtStamp(value) {
  const time = Number(value) || 0;
  if (!time) return '';
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fmtWhen(value) {
  const time = Number(value) || 0;
  if (!time) return '';
  const diff = Date.now() - time;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '<1m';
  if (diff < hour) return `${Math.floor(diff / minute)}m`;
  if (diff < day) return `${Math.floor(diff / hour)}h`;
  if (diff < 30 * day) return `${Math.floor(diff / day)}d`;
  return new Date(time).toLocaleDateString();
}

function computeSessionStats(sessions, options) {
  const opts = options || {};
  const range = opts.range === 7 || opts.range === 30 ? opts.range : 0;
  const workspaceId =
    opts.workspaceId && opts.workspaceId !== 'all' ? String(opts.workspaceId) : '';
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const cutoff = range > 0 ? now - range * 24 * 60 * 60 * 1000 : 0;
  const filtered = (Array.isArray(sessions) ? sessions : []).filter((session) => {
    if (!session) return false;
    if (workspaceId && String(session.workspaceId || '') !== workspaceId) return false;
    if (cutoff && !(Number(session.updatedAt) >= cutoff)) return false;
    return true;
  });
  let size = 0;
  let messages = 0;
  let running = 0;
  let blank = 0;
  let archived = 0;
  const workspaceMap = new Map();
  for (const session of filtered) {
    const sessionSize = Number(session.sizeBytes) || 0;
    const sessionMessages = Number(session.messageCount) || 0;
    size += sessionSize;
    messages += sessionMessages;
    if (session.running) running += 1;
    if (session.blank) blank += 1;
    if (session.archived) archived += 1;
    const key = String(session.workspaceId || session.workspaceTitle || '');
    let row = workspaceMap.get(key);
    if (!row) {
      row = {
        id: key,
        title: session.workspaceTitle || key,
        total: 0,
        running: 0,
        size: 0,
        messages: 0,
        lastAt: 0,
      };
      workspaceMap.set(key, row);
    }
    row.total += 1;
    if (session.running) row.running += 1;
    row.size += sessionSize;
    row.messages += sessionMessages;
    const at = Number(session.updatedAt) || 0;
    if (at > row.lastAt) row.lastAt = at;
  }
  const workspaces = [...workspaceMap.values()].sort(
    (a, b) => b.size - a.size || String(a.title).localeCompare(String(b.title)),
  );
  const top = (field) =>
    filtered
      .slice()
      .sort(
        (a, b) =>
          (Number(b[field]) || 0) - (Number(a[field]) || 0) ||
          (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0),
      )
      .slice(0, 10);
  return {
    total: filtered.length,
    running,
    blank,
    archived,
    size,
    messages,
    workspaces,
    topBySize: top('sizeBytes'),
    topByMessages: top('messageCount'),
    filtered,
  };
}

/* --------------------------------------------------------- semver helpers */

function parseSemverText(value) {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.') : [],
  };
}

function compareSemverText(left, right) {
  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0;
  if (left.pre.length === 0) return 1;
  if (right.pre.length === 0) return -1;
  const length = Math.max(left.pre.length, right.pre.length);
  for (let index = 0; index < length; index += 1) {
    const a = left.pre[index];
    const b = right.pre[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const aNumber = /^\d+$/.test(a);
    const bNumber = /^\d+$/.test(b);
    if (aNumber && bNumber) {
      const diff = Number(a) - Number(b);
      if (diff !== 0) return diff < 0 ? -1 : 1;
    } else if (aNumber !== bNumber) {
      return aNumber ? -1 : 1;
    } else if (a !== b) {
      return a < b ? -1 : 1;
    }
  }
  return 0;
}

function semverSatisfiesText(version, range) {
  const current = parseSemverText(version);
  if (!current || !range) return null;
  for (const alternative of String(range).split('||')) {
    const parts = alternative.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;
    let matched = true;
    for (const part of parts) {
      const parsed = part.match(/^(>=|<=|>|<|=|\^|~)?(.+)$/);
      if (!parsed) {
        matched = false;
        break;
      }
      const operator = parsed[1] ?? '=';
      const target = parseSemverText(parsed[2]);
      if (!target) {
        matched = false;
        break;
      }
      if (operator === '^' || operator === '~') {
        const upper =
          operator === '^'
            ? target.major > 0
              ? { major: target.major + 1, minor: 0, patch: 0, pre: [] }
              : target.minor > 0
                ? { major: 0, minor: target.minor + 1, patch: 0, pre: [] }
                : { major: 0, minor: 0, patch: target.patch + 1, pre: [] }
            : { major: target.major, minor: target.minor + 1, patch: 0, pre: [] };
        if (compareSemverText(current, target) < 0 || compareSemverText(current, upper) >= 0) {
          matched = false;
          break;
        }
        continue;
      }
      const comparison = compareSemverText(current, target);
      const passed =
        operator === '>='
          ? comparison >= 0
          : operator === '>'
            ? comparison > 0
            : operator === '<='
              ? comparison <= 0
              : operator === '<'
                ? comparison < 0
                : comparison === 0;
      if (!passed) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function detectClientDshVersion(boot) {
  try {
    const wire = globalThis.__DSH_BOOT__;
    const releaseVersion = wire && wire.release && wire.release.version;
    if (typeof releaseVersion === 'string' && releaseVersion) return releaseVersion;
  } catch {
    /* ignore */
  }
  if (boot && typeof boot.dshVersion === 'string' && boot.dshVersion) return boot.dshVersion;
  return '';
}

function compatibilityState(boot) {
  const version = detectClientDshVersion(boot);
  const range = boot && typeof boot.engineRange === 'string' ? boot.engineRange : '';
  let satisfied = null;
  let reason = 'unknown';
  if (!version) {
    reason = 'missing-version';
  } else if (!range) {
    reason = 'missing-range';
  } else {
    const result = semverSatisfiesText(version, range);
    if (result === true) {
      satisfied = true;
      reason = 'ok';
    } else if (result === false) {
      satisfied = false;
      reason = 'mismatch';
    } else {
      reason = 'unparsable';
    }
  }
  return { version, range, satisfied, reason };
}

function compatibilityLabel(boot, t) {
  const { satisfied, reason } = compatibilityState(boot);
  if (satisfied === true) return t('compatOk');
  if (satisfied === false) return t('compatBad');
  if (reason === 'missing-version') return t('compatOk');
  return t('compatUnknown');
}

function compatibilityReasonLabel(boot, t) {
  const state = compatibilityState(boot);
  if (state.reason === 'ok') {
    return t('compatReasonOk').replace('{range}', state.range).replace('{version}', state.version);
  }
  if (state.reason === 'mismatch') {
    return t('compatReasonMismatch').replace('{range}', state.range).replace('{version}', state.version);
  }
  if (state.reason === 'missing-version') return t('compatReasonNoVersion');
  if (state.reason === 'missing-range') return t('compatReasonNoRange');
  return t('compatReasonUnparsable');
}

/* ------------------------------------------------ session row hover preview */

const ROW_PREVIEW_DELAY = 400;
let rowPreviewEl = null;
let rowPreviewTimer = 0;
let rowPreviewPointer = { x: 0, y: 0 };
let rowPreviewRow = null;
let rowPreviewSession = null;
let rowPreviewGroup = '';

function ensureRowPreviewEl() {
  if (rowPreviewEl && typeof document !== 'undefined' && document.body && document.body.contains(rowPreviewEl)) return rowPreviewEl;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.className = 'ss-rowpreview';
  el.setAttribute('role', 'tooltip');
  el.style.visibility = 'hidden';
  document.body.appendChild(el);
  rowPreviewEl = el;
  const hideOnViewport = () => hideRowPreview();
  window.addEventListener('scroll', hideOnViewport, true);
  window.addEventListener('resize', hideOnViewport);
  return el;
}

function hideRowPreview() {
  if (rowPreviewTimer) {
    clearTimeout(rowPreviewTimer);
    rowPreviewTimer = 0;
  }
  rowPreviewRow = null;
  rowPreviewSession = null;
  rowPreviewGroup = '';
  if (rowPreviewEl) rowPreviewEl.style.visibility = 'hidden';
}

function rowPreviewActionsLeft(rowEl) {
  try {
    const actions = rowEl && rowEl.querySelector('.ss-rowactions');
    if (actions) return actions.getBoundingClientRect().left - 8;
  } catch {
    /* ignore */
  }
  return typeof window !== 'undefined' ? window.innerWidth - 8 : 0;
}

function placeRowPreview(pointer) {
  if (!rowPreviewEl) return;
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const vh = (typeof window !== 'undefined' && window.innerHeight) || 0;
  const bw = rowPreviewEl.offsetWidth || 0;
  const bh = rowPreviewEl.offsetHeight || 0;
  const actionsLeft = rowPreviewActionsLeft(rowPreviewRow);
  const rowRect =
    rowPreviewRow && typeof rowPreviewRow.getBoundingClientRect === 'function'
      ? rowPreviewRow.getBoundingClientRect()
      : null;
  /* 窄屏：按钮区左侧放不下整张卡片时，改为锚定在行的下方/上方，避免压住右侧按钮 */
  if (rowRect && actionsLeft - 8 < bw + 8) {
    let left = Math.max(8, Math.min(rowRect.left, Math.max(8, vw - bw - 8)));
    let top = rowRect.bottom + 6;
    if (top + bh > vh - 8) top = Math.max(8, rowRect.top - bh - 6);
    top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
    rowPreviewEl.style.left = `${Math.round(left)}px`;
    rowPreviewEl.style.top = `${Math.round(top)}px`;
    rowPreviewEl.style.visibility = 'visible';
    return;
  }
  let left = (pointer.x || 0) - bw / 2;
  left = Math.min(left, actionsLeft - bw);
  left = Math.max(8, Math.min(left, Math.max(8, vw - bw - 8)));
  let top = (pointer.y || 0) - bh - 10;
  if (top < 8) top = (pointer.y || 0) + 10;
  top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
  rowPreviewEl.style.left = `${Math.round(left)}px`;
  rowPreviewEl.style.top = `${Math.round(top)}px`;
  rowPreviewEl.style.visibility = 'visible';
}

function fillRowPreview(session, t, groupTitle, actionsText) {
  const el = ensureRowPreviewEl();
  if (!el) return;
  el.textContent = '';
  const title = document.createElement('div');
  title.className = 'ss-rp-title';
  title.textContent = session.title || session.id || '';
  el.appendChild(title);
  const pathText = [groupTitle, session.workspacePath].filter(Boolean).join(' · ');
  if (pathText) {
    const path = document.createElement('div');
    path.className = 'ss-rp-path';
    path.textContent = pathText;
    el.appendChild(path);
  }
  const line = document.createElement('div');
  line.className = 'ss-rp-line';
  const msgs = document.createElement('span');
  msgs.textContent = t('messagesN').replace('{n}', String(session.messageCount ?? 0));
  line.appendChild(msgs);
  const size = document.createElement('span');
  size.textContent = fmtBytes(session.sizeBytes);
  line.appendChild(size);
  if (session.updatedAt) {
    const when = document.createElement('span');
    when.textContent = t('rowPreviewUpdated').replace('{time}', fmtStamp(session.updatedAt));
    line.appendChild(when);
  }
  if (session.running) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge running';
    badge.textContent = t('running');
    line.appendChild(badge);
  }
  if (session.archived) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge archived';
    badge.textContent = t('archived');
    line.appendChild(badge);
  }
  if (session.blank) {
    const badge = document.createElement('span');
    badge.className = 'ss-badge blank';
    badge.textContent = t('blank');
    line.appendChild(badge);
  }
  el.appendChild(line);
  const sep = document.createElement('div');
  sep.className = 'ss-rp-sep';
  el.appendChild(sep);
  const foot = document.createElement('div');
  foot.className = 'ss-rp-foot';
  foot.textContent = t('rowPreviewFoot').replace(
    '{actions}',
    actionsText || [t('open'), t('archive'), t('deleteSession'), t('exportAction')].join(' / '),
  );
  el.appendChild(foot);
}

function scheduleRowPreview(event, session, t, groupTitle, actionsText, delay) {
  if (!event || typeof document === 'undefined') return;
  hideRowPreview();
  if (!ensureRowPreviewEl()) return;
  rowPreviewSession = session;
  rowPreviewGroup = groupTitle || '';
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  rowPreviewRow = event.currentTarget && event.currentTarget.closest ? event.currentTarget.closest('.ss-row') : null;
  const wait = Number.isFinite(delay) ? delay : ROW_PREVIEW_DELAY;
  rowPreviewTimer = setTimeout(() => {
    rowPreviewTimer = 0;
    if (!rowPreviewSession || !rowPreviewRow || rowPreviewRow.isConnected === false) {
      hideRowPreview();
      return;
    }
    fillRowPreview(rowPreviewSession, t, rowPreviewGroup, actionsText);
    placeRowPreview(rowPreviewPointer);
  }, wait);
}

function moveRowPreview(event) {
  if (!event) return;
  rowPreviewPointer = { x: event.clientX, y: event.clientY };
  if (rowPreviewEl && rowPreviewEl.style.visibility === 'visible' && rowPreviewRow) {
    placeRowPreview(rowPreviewPointer);
  }
}

/* ------------------------------------------------------------------ icons */

function PanelIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    React.createElement('rect', { x: 2.5, y: 2.5, width: 19, height: 19, rx: 4.5 }),
    React.createElement('rect', { x: 5.5, y: 14.9, width: 13, height: 3, rx: 1.5 }),
    React.createElement('rect', { x: 7.2, y: 7.9, width: 9.3, height: 3, rx: 1.5 }),
    React.createElement('path', {
      d: 'M18.4 8.1 Q18.4 9.8 20.1 9.8 Q18.4 9.8 18.4 11.5 Q18.4 9.8 16.7 9.8 Q18.4 9.8 18.4 8.1 Z',
      fill: 'currentColor',
      stroke: 'none',
    }),
  );
}

/**
 * Sidebar launcher: the panel mark plus a small unread dot. `sidebar.panellist`
 * has no badge channel, so the dot is drawn inside our own icon component.
 */
function SidebarLauncher(props) {
  const size = Number(props?.size) || 16;
  const t = props?.t;
  const [marker, setMarker] = React.useState(() => notifyMarker(readNotifyLog()));
  React.useEffect(() => {
    const sync = () => setMarker(notifyMarker(readNotifyLog()));
    sync();
    window.addEventListener('dsh-keeper:notify-log', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('dsh-keeper:notify-log', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const label = typeof t === 'function' ? t('unreadDotAria') : 'Unread notifications';
  return React.createElement(
    'span',
    { className: 'ss-launcherwrap', style: { width: size, height: size } },
    React.createElement(PanelIcon, { size, active: Boolean(props?.active) }),
    marker.count > 0
      ? React.createElement('span', {
          className: 'ss-dot ss-launcherdot',
          'data-state': marker.state,
          role: 'status',
          'aria-label': label,
          title: label,
        })
      : null,
  );
}

/**
 * Empty-trash illustration: a quiet outline of the can, no fill so it adapts
 * to both themes through currentColor.
 */
function TrashEmptyIcon(props) {
  const size = Number(props?.size) || 40;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.4,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M4 6.5h16' }),
    React.createElement('path', { d: 'M9.2 6.5V4.6h5.6v1.9' }),
    React.createElement('path', { d: 'M6.6 6.5l.9 13.2h9l.9-13.2' }),
    React.createElement('path', { d: 'M10.2 10v6' }),
    React.createElement('path', { d: 'M13.8 10v6' }),
  );
}

/** Small chevron used by the sort control, mirroring the host menu anchor. */
function ChevronDownIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M6 9.5l6 6 6-6' }),
  );
}

/** Arrow shown by the floating back-to-top button. */
function ArrowUpIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M12 19V5' }),
    React.createElement('path', { d: 'M6 11l6-6 6 6' }),
  );
}

/** Gear shown on the header's settings shortcut. */
/** Quiet hours: a crescent moon. */
function MoonIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M20.7 13.1A8.6 8.6 0 1 1 10.9 3.3a6.7 6.7 0 0 0 9.8 9.8Z' }),
  );
}

/** Mute one reminder type: a bell with a slash. */
function BellOffIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M8.7 3.4A6 6 0 0 1 18 8.6c0 3.3.7 5.4 1.4 6.5' }),
    React.createElement('path', { d: 'M17 17H4.6a2 2 0 0 1-1.4-3.4A2 2 0 0 0 3.7 12V8.6a6 6 0 0 1 .6-2.6' }),
    React.createElement('path', { d: 'M3 3l18 18' }),
    React.createElement('path', { d: 'M10.3 21a2 2 0 0 0 3.4 0' }),
  );
}

/** Mute one workspace: a folder with a slash. */
function FolderOffIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', {
      d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
    }),
    React.createElement('path', { d: 'M2 2l20 20' }),
  );
}

/** Notification master switch: a bell. */
function BellIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', {
      d: 'M18 8.6a6 6 0 0 0-12 0c0 3.4-.7 5.5-1.4 6.6a1 1 0 0 0 .9 1.5h13a1 1 0 0 0 .9-1.5c-.7-1.1-1.4-3.2-1.4-6.6Z',
    }),
    React.createElement('path', { d: 'M10.3 21a2 2 0 0 0 3.4 0' }),
  );
}

/** Banner channel: a desktop window. */
function BannerIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('rect', { x: 3, y: 5, width: 18, height: 13, rx: 2 }),
    React.createElement('path', { d: 'M3 9h18' }),
  );
}

/** Sound channel / volume: a speaker. */
function SpeakerIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M3 9h4.2L12 5.6v12.8L7.2 15H3z' }),
    React.createElement('path', { d: 'M15.6 8.7a5 5 0 0 1 0 6.6' }),
    React.createElement('path', { d: 'M18 6.5a7.8 7.8 0 0 1 0 11' }),
  );
}

/** Open the related session on click: an outbound arrow. */
function ExternalLinkIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M14 4h6v6' }),
    React.createElement('path', { d: 'M20 4l-9 9' }),
    React.createElement('path', { d: 'M18.5 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4.5' }),
  );
}

/** Delete / trash actions. */
function TrashIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M4 6h16' }),
    React.createElement('path', { d: 'M9.5 6V4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V6' }),
    React.createElement('path', { d: 'M6.5 6l.9 13.1a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 6' }),
    React.createElement('path', { d: 'M10 11v5M14 11v5' }),
  );
}

/** Safety guards such as the purge confirmation. */
function ShieldIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M12 3l7 3v5.2c0 4.4-3 7.7-7 9.8-4-2.1-7-5.4-7-9.8V6z' }),
    React.createElement('path', { d: 'M9 11.6l2.1 2.1 4-4' }),
  );
}

/** Sidebar entry visibility. */
function SidebarIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('rect', { x: 3, y: 4.5, width: 18, height: 15, rx: 2 }),
    React.createElement('path', { d: 'M9 4.5v15' }),
  );
}

/** Default export format: a file with a download arrow. */
function ExportFileIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z' }),
    React.createElement('path', { d: 'M13 3v6h6' }),
    React.createElement('path', { d: 'M12 12.5v5.5M9.5 15.5L12 18l2.5-2.5' }),
  );
}

/** Clear-cache style actions: an eraser. */
function EraserIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M5 19.5h14' }),
    React.createElement('path', { d: 'M7 18l-3-3a1.5 1.5 0 0 1 0-2.1l8-8a1.5 1.5 0 0 1 2.1 0l4 4a1.5 1.5 0 0 1 0 2.1l-7 7z' }),
    React.createElement('path', { d: 'M9.5 6.5l8 8' }),
  );
}

/** Partial-failure and error results. */
function AlertIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M12 3.5 21 20H3z' }),
    React.createElement('path', { d: 'M12 9.5v4.5' }),
    React.createElement('path', { d: 'M12 17.4v.1' }),
  );
}

/** Open the data directory: a folder. */
function FolderIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }),
  );
}

/** Label with a leading icon, matching the quiet-rules rows. */
function EyeIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6z' }),
    React.createElement('circle', { cx: '12', cy: '12', r: '2.6' }),
  );
}

function KeyboardIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('rect', { x: 3, y: 7, width: 18, height: 10, rx: 2 }),
    React.createElement('path', { d: 'M6.6 10.3h.01M9.6 10.3h.01M12.6 10.3h.01M15.6 10.3h.01M17.4 10.3h.01M8 13.7h8' }),
  );
}

function iconLabel(icon, text) {
  return React.createElement('span', { className: 'ss-fieldicon' }, icon, text);
}

function PackageMinusIcon(props) {
  const size = Number(props?.size) || 14;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M12 3 4 7v10l8 4 8-4V7l-8-4Z' }),
    React.createElement('path', { d: 'm4 7 8 4 8-4' }),
    React.createElement('path', { d: 'M12 11v10' }),
    React.createElement('path', { d: 'M8 13.5h8', strokeWidth: 2 }),
  );
}

function GearIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('circle', { cx: 12, cy: 12, r: 3.1 }),
    React.createElement('path', {
      d: 'M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z',
    }),
  );
}

/** Host icon: IconAppsAddOutlineRegular (the sidebar's More launcher glyph). */
function MoreAppsIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1,
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('rect', { x: 2.25, y: 2.25, width: 4, height: 4, rx: 1 }),
    React.createElement('rect', { x: 2.25, y: 9.75, width: 4, height: 4, rx: 1 }),
    React.createElement('rect', { x: 9.75, y: 9.75, width: 4, height: 4, rx: 1 }),
    React.createElement('path', { d: 'M11.75 1.75v5M9.25 4.25h5' }),
  );
}

/** Host icon: IconPluginPinwheelOutlineRegular ("Browse other plugins" row). */
function PinwheelIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1,
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', {
      d: 'M7.84457 5.06199C11.6605 4.93876 14.7962 6.14848 14.8484 7.76397C14.8875 8.97461 13.1838 10.0696 10.7215 10.5942',
    }),
    React.createElement('path', {
      d: 'M5.12742 8.07731C5.00419 4.26138 6.21391 1.12568 7.8294 1.07351C9.04004 1.03441 10.135 2.73808 10.6596 5.20037',
    }),
    React.createElement('path', {
      d: 'M8.02457 10.6802C4.20865 10.8034 1.07294 9.5937 1.02077 7.97821C0.981678 6.76758 2.68535 5.67262 5.14763 5.14798',
    }),
    React.createElement('path', {
      d: 'M10.7476 7.89535C10.8708 11.7113 9.66109 14.847 8.0456 14.8991C6.83496 14.9382 5.74 13.2346 5.21536 10.7723',
    }),
  );
}

/** Host icon: IconPlusOutlineRegular ("Create your plugin" row). */
function PlusIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1,
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M8 2V14' }),
    React.createElement('path', { d: 'M2 8H14' }),
  );
}

/** Check mark shown on the selected row of the sort menu. */
function MenuCheckIcon(props) {
  const size = Number(props?.size) || 14;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }),
  );
}

/** Copy icon used by the "copy panel id" button. */
function CopyIcon(props) {
  const size = Number(props?.size) || 13;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.6 }),
    React.createElement('path', { d: 'M10.5 3.5H4.1A1.6 1.6 0 0 0 2.5 5.1v6.4' }),
  );
}

function NoteIcon(props) {
  const size = Number(props?.size) || 14;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M6.2 11.6V4.4l6-1.2v7.2' }),
    React.createElement('circle', { cx: 4.4, cy: 11.7, r: 1.8 }),
    React.createElement('circle', { cx: 10.4, cy: 10.4, r: 1.8 }),
  );
}

function PlayIcon(props) {
  const size = Number(props?.size) || 12;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M5.4 3.6 12 8l-6.6 4.4z' }),
  );
}

function BanIcon(props) {
  const size = Number(props?.size) || 12;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.35,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('circle', { cx: 8, cy: 8, r: 5.8 }),
    React.createElement('path', { d: 'M4.1 11.9 11.9 4.1' }),
  );
}

function CheckCircleIcon(props) {
  const size = Number(props?.size) || 12;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.35,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('circle', { cx: 8, cy: 8, r: 5.8 }),
    React.createElement('path', { d: 'M5.4 8.2 7.3 10.1 10.7 6.5' }),
  );
}

function UploadIcon(props) {
  const size = Number(props?.size) || 12;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M8 10.6V2.8' }),
    React.createElement('path', { d: 'M5.1 5.6 8 2.7l2.9 2.9' }),
    React.createElement('path', { d: 'M3.2 10.2v2.1c0 .5.4.9.9.9h7.8c.5 0 .9-.4.9-.9v-2.1' }),
  );
}

function ResetIcon(props) {
  const size = Number(props?.size) || 12;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M3.4 8a4.6 4.6 0 1 0 1.5-3.4' }),
    React.createElement('path', { d: 'M2.8 2.9v3h3' }),
  );
}

// Clockwise refresh glyph used by the session toolbar refresh button and the
// plugin update check. Kept separate from ResetIcon so the "reset sound"
// action keeps its circular-arrow-reset look.
function SpinnerIcon(props) {
  const size = Number(props?.size) || 16;
  return React.createElement('span', {
    className: 'ss-modalspin',
    style: { width: size, height: size },
    'aria-hidden': 'true',
  });
}

function RefreshIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8' }),
    React.createElement('path', { d: 'M21 3v5h-5' }),
  );
}

function JumpIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('circle', { cx: 12, cy: 12, r: 8.5 }),
    React.createElement('path', {
      d: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
      transform: 'translate(3.84 3.84) scale(0.68)',
    }),
  );
}

function ChartIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('path', { d: 'M4 20V11' }),
    React.createElement('path', { d: 'M10 20V5' }),
    React.createElement('path', { d: 'M16 20v-6' }),
    React.createElement('path', { d: 'M22 20V8' }),
  );
}

function SearchIcon(props) {
  const size = Number(props?.size) || 15;
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props?.className,
      'aria-hidden': 'true',
    },
    React.createElement('circle', { cx: 10.5, cy: 10.5, r: 6.5 }),
    React.createElement('path', { d: 'm19.5 19.5-4-4' }),
  );
}

/**
 * DSH-style tooltip. Replaces the browser's native title bubble with the same
 * fixed-position bubble the host app uses (dark tooltip surface, 13px text,
 * 8px radius, 15ms fade) and supports multi-line text via pre-line wrapping.
 */
/**
 * Single source of truth for tooltip geometry (shared by the React Tip component
 * and the native-title bridge): the bubble is centred on the anchored element,
 * sits TIP_GAP pixels above its top edge and flips below when it would be clipped.
 */
const TIP_DELAY = 400;
const TIP_GAP = 10;

function computeTipLayout(anchorRect, bubble) {
  const width = (bubble && bubble.offsetWidth) || 0;
  const height = (bubble && bubble.offsetHeight) || 0;
  const viewportWidth = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const viewportHeight = (typeof window !== 'undefined' && window.innerHeight) || 0;
  const anchorX = anchorRect ? anchorRect.left + anchorRect.width / 2 : 0;
  let left = anchorX - width / 2;
  left = Math.max(8, Math.min(left, Math.max(8, viewportWidth - width - 8)));
  let side = 'top';
  let top = anchorRect ? anchorRect.top - height - TIP_GAP : 0;
  if (top < 8) {
    side = 'bottom';
    top = anchorRect ? anchorRect.bottom + 10 : 0;
  }
  top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
  return { left: Math.round(left), top: Math.round(top), side };
}

// Pointer-anchored variant used by hints that should track the cursor (the
// plugin expand/collapse hints): bubble bottom sits TIP_GAP px above the cursor,
// flips below the cursor near the top edge and clamps to the viewport.
function computePointerTipLayout(pointer, bubble) {
  const width = (bubble && bubble.offsetWidth) || 0;
  const height = (bubble && bubble.offsetHeight) || 0;
  const viewportWidth = (typeof window !== 'undefined' && window.innerWidth) || 0;
  const viewportHeight = (typeof window !== 'undefined' && window.innerHeight) || 0;
  let left = (pointer && pointer.x ? pointer.x : 0) - width / 2;
  left = Math.max(8, Math.min(left, Math.max(8, viewportWidth - width - 8)));
  let side = 'top';
  let top = (pointer && pointer.y ? pointer.y : 0) - height - TIP_GAP;
  if (top < 8) {
    side = 'bottom';
    top = (pointer && pointer.y ? pointer.y : 0) + TIP_GAP;
  }
  top = Math.max(8, Math.min(top, Math.max(8, viewportHeight - height - 8)));
  return { left: Math.round(left), top: Math.round(top), side };
}

function Tip(props) {
  const text = props && props.text;
  const children = props && props.children;
  const delay = Number(props && props.delay) || TIP_DELAY;
  const muted = Boolean(props && props.muted);
  const [open, setOpen] = React.useState(false);
  const [layout, setLayout] = React.useState(null);
  const bubbleRef = React.useRef(null);
  const anchorRef = React.useRef(null);
  const pointerRef = React.useRef(null);
  const timerRef = React.useRef(null);

  const hide = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
    setLayout(null);
  }, []);

  const show = React.useCallback(
    (event) => {
      const target = event && event.currentTarget;
      if (!text || !target) return;
      if (props && props.overflowOnly && target.scrollWidth <= target.clientWidth + 1) return;
      anchorRef.current = target;
      if (props && props.followPointer && event && typeof event.clientX === 'number') {
        pointerRef.current = { x: event.clientX, y: event.clientY };
      }
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setOpen(true);
      }, delay);
    },
    [delay, text, props],
  );

  const followPointer = React.useCallback(
    (event) => {
      if (!event || typeof event.clientX !== 'number') return;
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (timerRef.current) clearTimeout(timerRef.current);
      if (open) {
        setOpen(false);
        setLayout(null);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setOpen(true);
      }, delay);
    },
    [delay, open],
  );

  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  React.useEffect(() => {
    if (muted) hide();
  }, [muted, hide]);

  React.useLayoutEffect(() => {
    if (!open) return undefined;
    const anchor = anchorRef.current;
    const bubble = bubbleRef.current;
    if (!bubble) return undefined;
    if (props && props.followPointer && pointerRef.current) {
      setLayout(computePointerTipLayout(pointerRef.current, bubble));
      return undefined;
    }
    if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return undefined;
    setLayout(computeTipLayout(anchor.getBoundingClientRect(), bubble));
    return undefined;
  }, [open, text, props]);

  if (muted) return children;
  if (!text) return children;

  const anchorPrimitive = React.cloneElement(children, {
    'data-tip': text,
    onMouseEnter: show,
    onMouseMove: props && props.followPointer ? followPointer : undefined,
    onMouseLeave: hide,
    onFocus: (event) => {
      const node = event && event.currentTarget;
      if (node && node.dataset && node.dataset.tipSilent === 'true') return;
      if (node && typeof node.matches === 'function' && !node.matches(':focus-visible')) return;
      show(event);
    },
    onBlur: hide,
  });

  if (!open) return anchorPrimitive;

  return React.createElement(
    React.Fragment,
    null,
    anchorPrimitive,
    React.createElement(
      'div',
      {
        ref: bubbleRef,
        className: ['ss-tip', props && props.bubbleClass].filter(Boolean).join(' '),
        role: 'tooltip',
        'data-side': layout ? layout.side : 'top',
        style: layout
          ? { left: layout.left + 'px', top: layout.top + 'px' }
          : { left: '0px', top: '0px', visibility: 'hidden' },
      },
      (props && props.bubbleContent) || text,
    ),
  );
}

/**
 * Local UI preferences (sort, path visibility, collapsed groups, session filter).
 * Kept in localStorage so a page reload restores the user's last working view;
 * the host remains the source of truth for sessions and plugins.
 */
const UI_PREFS_KEY = 'dsh-keeper:ui-prefs';
// Silent checks are coalesced to one per minute; manual checks always refresh.
const UPDATE_CHECK_KEY = 'dsh-keeper:last-update-check';
const UPDATE_CHECK_INTERVAL = 60 * 1000;
const UPDATE_CACHE_KEY = 'dsh-keeper:update-cache';
function readLastUpdateCheck() {
  try {
    return Number(window.localStorage.getItem(UPDATE_CHECK_KEY)) || 0;
  } catch (error) {
    return 0;
  }
}
function writeLastUpdateCheck(at) {
  try {
    window.localStorage.setItem(UPDATE_CHECK_KEY, String(at));
  } catch (error) {
    /* ignore */
  }
}
function readUpdateCache() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(UPDATE_CACHE_KEY) || 'null');
    if (raw && raw.value && Array.isArray(raw.value.items)) return raw.value;
  } catch (error) {
    /* ignore */
  }
  return null;
}
function writeUpdateCache(value) {
  try {
    if (value && Array.isArray(value.items)) {
      window.localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), value }));
    }
  } catch (error) {
    /* ignore */
  }
}

function UpdateBanner(props) {
  const { t, rows, onClose, filtered, onShowAll } = props || {};
  const list = Array.isArray(rows) ? rows : [];
  const names = list.map((row) => row.name).join('、');
  const line = (filtered ? t('panelUpdatesShowing') : t('panelUpdatesBanner'))
    .replace('{n}', String(list.length))
    .replace('{names}', names);
  const tip = [
    t('panelUpdatesFound').replace('{n}', String(list.length)),
    ...list.map((row) => row.name + '  v' + String(row.current || '?') + ' → v' + String(row.latest || '?')),
    t('panelUpdatesManualHint'),
  ].join('\n');
  const bubble = React.createElement(
    'div',
    { className: 'ss-updatepopbody' },
    React.createElement('div', { className: 'ss-updatepophead' }, t('panelUpdatesFound').replace('{n}', String(list.length))),
    React.createElement(
      'div',
      { className: 'ss-updatepoplist' },
      list.map((row) =>
        React.createElement(
          'div',
          { key: row.key, className: 'ss-updatepoprow' },
          React.createElement('span', { className: 'ss-updatepopname' }, row.name),
          React.createElement(
            'span',
            { className: 'ss-updatepopvers' },
            'v' + String(row.current || '?') + ' → v' + String(row.latest || '?'),
          ),
        ),
      ),
    ),
    React.createElement('div', { className: 'ss-updatepophint' }, t('panelUpdatesManualHint')),
  );
  return React.createElement(
    Tip,
    { text: tip, bubbleClass: 'ss-updatepop', bubbleContent: bubble },
    React.createElement(
      'div',
      { className: 'ss-updatebanner' },
      React.createElement('span', { className: 'ss-updatebannertext' }, line),
      filtered && onShowAll
        ? React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-updatebannerlink',
              onClick: (event) => {
                event.stopPropagation();
                onShowAll();
              },
            },
            t('panelUpdatesShowAll'),
          )
        : null,
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-updateclose',
          title: t('close'),
          'aria-label': t('close'),
          onClick: (event) => {
            event.stopPropagation();
            if (onClose) onClose();
          },
        },
        '×',
      ),
    ),
  );
}

function readUiPrefs() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return {};
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : {};
  } catch (error) {
    return {};
  }
}

function writeUiPrefs(patch) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const next = { ...readUiPrefs(), ...patch };
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next));
    return next;
  } catch (error) {
    return null;
  }
}

const DRAWER_DEFAULT_WIDTH = 640;
const DRAWER_MIN_WIDTH = 380;
const DRAWER_MAX_WIDTH = 860;

function clampDrawerWidth(width, paneWidth) {
  const pane = Number(paneWidth) || 0;
  if (pane > 0 && pane < 700) return Math.max(0, Math.round(pane));
  const max = pane > 0 ? Math.min(DRAWER_MAX_WIDTH, Math.max(0, pane - 100)) : DRAWER_MAX_WIDTH;
  const min = Math.min(DRAWER_MIN_WIDTH, max);
  const value = Number(width);
  if (!Number.isFinite(value) || value <= 0) return Math.max(min, Math.min(max, DRAWER_DEFAULT_WIDTH));
  return Math.max(min, Math.min(max, Math.round(value)));
}

function readPrefList(key) {
  const value = readUiPrefs()[key];
  return Array.isArray(value) ? value : [];
}

/**
 * Renders another sidebar entry's own glyph from its stored Slot entry: the
 * icon component is the exact function the sidebar itself renders with
 * {size, active}. A local boundary keeps one bad glyph from blanking the page.
 */function PanelGlyph(props) {
  const size = Number(props?.size) || 16;
  const component = props?.component;
  const fallback = React.createElement(PanelIcon, { size });
  const renderable =
    typeof component === 'function' ||
    (component !== null && typeof component === 'object' && Boolean(component.$$typeof));
  if (!renderable) return fallback;
  const Boundary = getIconBoundary();
  return React.createElement(Boundary, { fallback }, React.createElement(component, { size, active: false }));
}

let iconBoundary = null;
function getIconBoundary() {
  if (!iconBoundary) {
    iconBoundary = class extends React.Component {
      constructor(inner) {
        super(inner);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch() {
        /* keep the management panel alive; the generic glyph replaces it */
      }
      render() {
        return this.state.failed ? this.props.fallback : this.props.children;
      }
    };
  }
  return iconBoundary;
}

function Logo(props) {
  const size = Number(props?.size) || 34;
  return React.createElement(
    'span',
    {
      style: {
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.round(size * 0.28)}px`,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--dsw-alias-brand-primary)',
        flex: 'none',
      },
    },
    React.createElement(PanelIcon, { size: Math.round(size * 0.55) }),
  );
}

/* ---------------------------------------------------------------- helpers */

function makeStyles(bridge) {
  return {
    async download(fileName, content, mime) {
      const name = fileName || 'session';
      const type = mime || 'application/octet-stream';
      if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({ suggestedName: name });
          const writable = await handle.createWritable();
          if (content instanceof Blob) await writable.write(content);
          else if (content instanceof Uint8Array) await writable.write(new Blob([content], { type }));
          else await writable.write(new Blob([String(content)], { type }));
          await writable.close();
          return true;
        } catch (error) {
          if (error && error.name === 'AbortError') return false;
        }
      }
      const blob = new Blob([content], { type });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.rel = 'noopener';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    },
  };
}

/* ---------------------------------------------------------------- dialogs */

function describeSessionErrors(errors, nameById) {
  return (Array.isArray(errors) ? errors : []).map((item) => {
    const id = item && (item.sessionId || item.session_id || item.id);
    const message = (item && (item.message || item.code)) || '';
    const title = id && nameById ? nameById[id] : '';
    const label = title ? `${title}（${id}）` : id;
    return label ? `${label} - ${message}` : String(message);
  });
}

function publishSettingsPatch(patch) {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('dsh-keeper:settings', { detail: patch }));
    }
  } catch (error) {
    /* cross-instance sync is best effort */
  }
}

function ConfirmDialog(props) {
  const { t, title, body, details, items, preview, confirmLabel, cancelLabel, danger, icon, iconDanger, focusConfirm, onCancel, onConfirm, busy, busyLabel, status } = props;
  const [expanded, setExpanded] = React.useState(false);
  const cancelRef = React.useRef(null);
  const confirmRef = React.useRef(null);
  React.useEffect(() => {
    const target = focusConfirm ? confirmRef.current : cancelRef.current;
    if (target && typeof target.focus === 'function') target.focus();
  }, [focusConfirm]);
  React.useEffect(() => {
    const onKey = (event) => {
      if (busy) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel, busy]);
  return React.createElement(
    'div',
    {
      className: 'ss-overlay',
      role: 'presentation',
      onMouseDown: (event) => {
        // While a task is running the backdrop must not dismiss the dialog by
        // accident; the dedicated "continue in background" button is the exit.
        if (event.target === event.currentTarget && !busy) onCancel();
      },
    },
    React.createElement(
      'div',
      { className: 'ss-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      React.createElement(
        'h3',
        { className: icon ? 'ss-modaltitle-withicon' : undefined },
        icon
          ? React.createElement(
              'span',
              { className: cx('ss-modalicon-badge', (danger || iconDanger) && 'danger') },
              React.createElement(icon, { size: 16 }),
            )
          : null,
        title,
      ),
      React.createElement('p', null, body),
      status
        ? React.createElement(
            'div',
            { className: 'ss-modalstatus', role: 'status', 'aria-live': 'polite' },
            React.createElement(
              'div',
              { className: 'ss-modalbar', 'aria-hidden': 'true' },
              React.createElement('span', null),
            ),
            status.label ? React.createElement('span', { className: 'ss-modalstatusphase' }, status.label) : null,
            status.elapsed ? React.createElement('span', { className: 'ss-modalstatuselapsed' }, status.elapsed) : null,
            status.hint
              ? React.createElement(
                  'div',
                  { className: 'ss-modalstatushint' + (status.warn ? ' warn' : '') },
                  status.hint,
                )
              : null,
          )
        : null,
      (Array.isArray(details) && details.length > 0) ||
      (Array.isArray(items) && items.length > 0) ||
      (preview && Array.isArray(preview.items) && preview.items.length > 0)
        ? React.createElement(
            'div',
            { className: 'ss-modalbody' },
            Array.isArray(details) && details.length > 0
              ? React.createElement(
                  'div',
                  { className: 'ss-modaldesc' },
                  details.map((line, index) => React.createElement('div', { key: index }, line)),
                )
              : null,
            Array.isArray(items) && items.length > 0
              ? React.createElement(
                  'div',
                  { className: 'ss-confirmsizes' },
                  items.map((item) =>
                    React.createElement(
                      'div',
                      { key: item.key ?? item.title, className: 'ss-confirmsize' },
                      React.createElement('span', { className: 'ss-confirmsizetitle', title: item.title }, item.title),
                      React.createElement('span', { className: 'ss-confirmsizesize' }, item.meta),
                    ),
                  ),
                )
              : null,
            preview && Array.isArray(preview.items) && preview.items.length > 0
              ? React.createElement(
                  'div',
                  { className: 'ss-modalpreview' },
                  React.createElement(
                    'div',
                    null,
                    preview.prefix +
                      (expanded
                        ? preview.items.join('、')
                        : preview.items.slice(0, 5).join('、') + (preview.items.length > 5 ? '…' : '')),
                  ),
                  preview.items.length > 5
                    ? React.createElement(
                        'button',
                        {
                          type: 'button',
                          className: 'ss-previewtoggle',
                          onClick: () => setExpanded((value) => !value),
                        },
                        expanded ? t('previewCollapse') : t('previewExpand').replace('{n}', String(preview.items.length)),
                      )
                    : null,
                )
              : null,
          )
        : null,
      React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        busy
          ? React.createElement(
              'button',
              { type: 'button', className: 'ss-btn', onClick: onCancel },
              busyLabel || t('panelUpdateBackground'),
            )
          : React.createElement('button', { type: 'button', className: 'ss-btn', onClick: onCancel, ref: cancelRef }, cancelLabel || t('cancel')),
        busy
          ? null
          : React.createElement(
              'button',
              { type: 'button', className: cx('ss-btn', danger ? 'danger' : 'primary'), onClick: onConfirm, ref: confirmRef },
              confirmLabel || t('confirm'),
            ),
      ),
    ),
  );
}

function ExportDialog(props) {
  const { t, formats, format, fileName, onFormat, onCancel, onConfirm, onSetDefault, busy, title, hint } = props;
  const dialogTitle = title || t('exportDialogTitle');
  const dialogHint = hint || t('exportDialogHint');
  const cancelRef = React.useRef(null);
  React.useEffect(() => {
    if (cancelRef.current && typeof cancelRef.current.focus === 'function') cancelRef.current.focus();
  }, []);
  React.useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return React.createElement(
    'div',
    {
      className: 'ss-overlay',
      role: 'presentation',
      onMouseDown: (event) => {
        if (event.target === event.currentTarget) onCancel();
      },
    },
    React.createElement(
      'div',
      { className: 'ss-modal ss-exportmodal', role: 'dialog', 'aria-modal': 'true', 'aria-label': dialogTitle },
      React.createElement('h3', null, dialogTitle),
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-modalclose',
          title: t('close'),
          'aria-label': t('close'),
          onClick: onCancel,
        },
        '×',
      ),
      React.createElement('p', { className: 'ss-dialoghint' }, dialogHint),
      React.createElement(
        'div',
        { className: 'ss-formatlist', role: 'radiogroup', 'aria-label': dialogTitle },
        formats.map((item) =>
          React.createElement(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'radio',
              'aria-checked': format === item.id ? 'true' : 'false',
              className: cx('ss-formatrow', format === item.id && 'active'),
              onClick: () => onFormat(item.id),
            },
            React.createElement(
              'span',
              { className: 'ss-formatbody' },
              React.createElement('span', { className: 'ss-formatlabel' }, t(item.labelKey)),
              React.createElement('span', { className: 'ss-formatext' }, t(item.hintKey)),
            ),
            format === item.id ? React.createElement(MenuCheckIcon, { className: 'ss-formatcheck' }) : null,
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-filename' },
        React.createElement('span', { className: 'ss-filenamekey' }, t('exportFileNameLabel')),
        React.createElement('span', { className: 'ss-filenameval', title: fileName }, fileName),
      ),
      React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn quiet ss-modalfootstart', onClick: onSetDefault, disabled: busy },
          t('exportSetDefault'),
        ),
        React.createElement('button', { type: 'button', className: 'ss-btn', onClick: onCancel, ref: cancelRef }, t('cancel')),
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn primary', onClick: onConfirm, disabled: busy },
          busy ? t('exportStart') : t('exportAction'),
        ),
      ),
    ),
  );
}

function mergeExportBodies(bodies, format, labels) {
  const values = (Array.isArray(bodies) ? bodies : [])
    .map((item) => String(item == null ? '' : item))
    .filter((item) => item !== '');
  if (values.length === 0) return '';
  if (format === 'jsonl') return values.join('\n');
  if (format === 'txt') return values.join('\n\n' + '='.repeat(64) + '\n\n');
  if (format === 'html') {
    return values
      .map((item) => item.replace(/^<!doctype[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, ''))
      .join('\n<hr />\n');
  }
  const names = Array.isArray(labels) ? labels.slice(0, values.length) : [];
  if (names.length === values.length && names.length > 0) {
    const toc = [`# 合并导出（${names.length} 个会话）`, '', '## 目录', ''];
    for (let index = 0; index < names.length; index += 1) {
      const label = String(names[index] == null ? '' : names[index]).replace(/[\[\]]/g, '').trim() || `会话 ${index + 1}`;
      toc.push(`- [${label}](#dsh-keeper-session-${index + 1})`);
    }
    toc.push('', '---', '');
    const anchored = values.map((item, index) => {
      const id = `dsh-keeper-session-${index + 1}`;
      const html = item.replace(/^#\s+(.+)$/m, (match, title) => `<h1 id="${id}">${title}</h1>`);
      return html === item ? `<a id="${id}"></a>\n\n${item}` : html;
    });
    return `${toc.join('\n')}\n\n${anchored.join('\n\n---\n\n')}`.trimEnd() + '\n';
  }
  return values.join('\n\n---\n\n');
}

function Switch(props) {
  const button = React.createElement(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': props.checked ? 'true' : 'false',
      'aria-label': props.label,
      className: 'ss-switch',
      disabled: props.disabled,
      onClick: props.onChange ? () => props.onChange(!props.checked) : undefined,
    },
    React.createElement('span', null),
  );
  if (!props.title) return button;
  return React.createElement(Tip, { text: props.title }, button);
}

/* ------------------------------------------------------- notifications */

const NOTIFY_CURSOR_KEY = 'dsh-keeper:notify-cursor';

function truncateNotifyText(value, max) {
  const text = String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const NOTIFY_SOUND_KINDS = ['normal', 'interrupt'];

function normalizeNotifySoundEntry(value) {
  const raw = value && typeof value === 'object' ? value : {};
  return { name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '' };
}

function normalizeNotifyLastChannels(value, fallback) {
  const raw = value && typeof value === 'object' ? value : null;
  const banner = raw ? raw.banner !== false : fallback.banner;
  const sound = raw ? raw.sound !== false : fallback.sound;
  if (banner || sound) return { banner, sound };
  if (fallback.banner || fallback.sound) return { banner: fallback.banner, sound: fallback.sound };
  return { banner: true, sound: true };
}

function normalizeNotifyClock(value, fallback) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value.trim() : '');
  return match ? `${match[1]}:${match[2]}` : fallback;
}

function normalizeNotifySettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const volume = Number(raw.volume);
  const rawSounds = raw.sounds && typeof raw.sounds === 'object' ? raw.sounds : {};
  const sounds = {};
  NOTIFY_SOUND_KINDS.forEach((kind) => {
    sounds[kind] = normalizeNotifySoundEntry(rawSounds[kind]);
  });
  const rawBanner = raw.system !== false;
  const rawSoundOn = raw.sound !== 'none';
  const lastChannels = normalizeNotifyLastChannels(raw.lastChannels, {
    banner: rawBanner,
    sound: rawSoundOn,
  });
  // The master switch aggregates the two channels: muting it clears both, and
  // turning the last channel off flips it off, so the UI never claims "enabled"
  // while every channel is silent.
  const enabled = raw.enabled !== false;
  const banner = enabled && rawBanner;
  const soundOn = enabled && rawSoundOn;
  return {
    enabled: banner || soundOn,
    // The 提醒事件 card is gone: every task-state event always reminds, the
    // remaining switches only decide the channels and tones.
    onDone: true,
    onError: true,
    onAsk: true,
    system: banner,
    // Banners stay background-only and the in-app toast is just a fallback, so
    // these two are fixed on now that the "提醒方式" card is gone.
    inApp: true,
    unfocusedOnly: true,
    // Older builds stored 'custom' for the synthetic tone; audio is now
    // on/off and the per-group files live under `sounds`.
    sound: soundOn ? 'system' : 'none',
    lastChannels,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, Math.round(volume))) : 100,
    sounds,
    quiet: {
      enabled: raw.quiet?.enabled === true,
      start: normalizeNotifyClock(raw.quiet?.start, '22:00'),
      end: normalizeNotifyClock(raw.quiet?.end, '08:00'),
    },
    muteDone: raw.muteDone === true,
    mutedWorkspaces: Array.isArray(raw.mutedWorkspaces)
      ? raw.mutedWorkspaces.filter((id) => typeof id === 'string' && id).slice(0, 100)
      : [],
    // History is stored in this browser, but the switch and retention live in
    // the shared notification settings so every browser behaves the same.
    recordEnabled: raw.recordEnabled !== false,
    historyDays: [0, 7, 30, 90].includes(Number(raw.historyDays)) ? Number(raw.historyDays) : 30,
    openOnClick: raw.openOnClick !== false,
  };
}

function notifySettingsAreDefault(value) {
  return JSON.stringify(normalizeNotifySettings(value)) === JSON.stringify(normalizeNotifySettings(null));
}

/* --------------------------------------------------------------- auto clean */

const AUTO_CLEAN_ACTIONS = ['archive', 'trash'];

function normalizeAutoCleanSettings(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const clampInt = (input, min, max, fallback) => {
    const number = Number(input);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  };
  return {
    enabled: raw.enabled === true,
    idleDays: clampInt(raw.idleDays, 0, 3650, 30),
    sizeMb: clampInt(raw.sizeMb, 0, 102400, 10),
    includeBlank: raw.includeBlank === true,
    action: AUTO_CLEAN_ACTIONS.includes(raw.action) ? raw.action : 'archive',
    excludedWorkspaces: Array.isArray(raw.excludedWorkspaces)
      ? [
          ...new Set(
            raw.excludedWorkspaces.filter(
              (id) => typeof id === 'string' && id.length > 0 && id.length < 200,
            ),
          ),
        ]
      : [],
  };
}

/* ------------------------------------------------- auto clean (P1-1) */

// 纯函数：根据规则与会话清单算出候选。运行中/已归档/置顶/当前打开/排除工作区
// 一律不参与；闲置天数只用于「归档」（回收站按闲置删无法撤销，语义更重）。
function buildAutoCleanCandidates(sessions, activeSessionId, draft, now = Date.now()) {
  const mode = draft && draft.action === 'trash' ? 'trash' : 'archive';
  const excluded = draft && Array.isArray(draft.excludedWorkspaces) ? draft.excludedWorkspaces : [];
  const idleDays = draft ? Number(draft.idleDays) || 0 : 0;
  const sizeMb = draft ? Number(draft.sizeMb) || 0 : 0;
  const includeBlank = !!(draft && draft.includeBlank);
  const out = [];
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || !session.id) continue;
    if (session.running || session.archived) continue;
    if (session.pinned) continue;
    if (activeSessionId && session.id === activeSessionId) continue;
    if (session.workspaceId && excluded.includes(session.workspaceId)) continue;
    const reasons = [];
    const updatedAt = Number(session.updatedAt) || 0;
    if (
      mode === 'archive' &&
      !session.blank &&
      idleDays > 0 &&
      updatedAt > 0 &&
      now - updatedAt >= idleDays * 86400000
    ) {
      reasons.push({ kind: 'idle', days: idleDays });
    }
    const sizeBytes = Number(session.sizeBytes) || 0;
    if (sizeMb > 0 && sizeBytes >= sizeMb * 1024 * 1024) {
      reasons.push({ kind: 'size', sizeBytes });
    }
    if (includeBlank && session.blank) reasons.push({ kind: 'blank' });
    if (reasons.length === 0) continue;
    out.push({
      id: session.id,
      title: session.title || '',
      sizeBytes,
      updatedAt,
      workspaceId: session.workspaceId || '',
      workspaceLabel: session.workspaceTitle || session.workspaceId || '',
      reasons,
    });
  }
  out.sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
  return out;
}

// Exclusion counts shown in the preview card. Kept in the same order as the
// filter chain in buildAutoCleanCandidates so the numbers add up.
function summarizeAutoCleanScope(sessions, activeSessionId, draft) {
  const excluded = new Set(draft && Array.isArray(draft.excludedWorkspaces) ? draft.excludedWorkspaces : []);
  const stats = { scanned: 0, running: 0, archived: 0, pinned: 0, current: 0, workspace: 0 };
  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || !session.id) continue;
    stats.scanned += 1;
    if (session.running) stats.running += 1;
    else if (session.archived) stats.archived += 1;
    else if (session.pinned) stats.pinned += 1;
    else if (activeSessionId && session.id === activeSessionId) stats.current += 1;
    else if (session.workspaceId && excluded.has(session.workspaceId)) stats.workspace += 1;
  }
  return stats;
}

/* ------------------------------------------------- notification center log */

// Local history for the notification center. Bounded and stored in the webview
// localStorage so it survives page reloads without touching the host state.
const NOTIFY_LOG_KEY = 'dsh-keeper:notify-log';
const NOTIFY_LOG_LIMIT = 500;

function readNotifyLog() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(NOTIFY_LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

function publishNotifyLog(list) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(NOTIFY_LOG_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('dsh-keeper:notify-log', { detail: list }));
  } catch (error) {
    /* best effort */
  }
}

function notifyRetentionCutoff(days) {
  const value = Number(days);
  return Number.isFinite(value) && value > 0 ? Date.now() - value * 86400000 : 0;
}

function pruneNotifyLogEntries(list, days) {
  const cutoff = notifyRetentionCutoff(days);
  const kept = [];
  let changed = false;
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const at = Number(item.at);
    if (cutoff > 0 && Number.isFinite(at) && at > 0 && at < cutoff) {
      changed = true;
      continue;
    }
    kept.push(item);
  }
  return { list: kept, changed };
}

/** Applies the retention window; read state is handled by the notifier. */
function sweepNotifyLog(days) {
  const current = readNotifyLog();
  const { list, changed } = pruneNotifyLogEntries(current, days);
  if (!changed) return current;
  const next = list.slice(0, NOTIFY_LOG_LIMIT);
  publishNotifyLog(next);
  return next;
}

/**
 * Merge instead of blind prepend: every window polls the host on its own, so
 * the same notification can be written twice, and a stale full-array write
 * must not drop entries another window added. Merge preserves a read flag set
 * by any window.
 */
function appendNotifyLog(entry, days) {
  const id = String((entry && entry.id) || '');
  const current = readNotifyLog();
  const existingAt = id ? current.findIndex((item) => item && String(item.id) === id) : -1;
  let next;
  if (existingAt >= 0) {
    const previous = current[existingAt];
    next = current.slice();
    next[existingAt] = {
      ...previous,
      ...entry,
      read: previous.read === true || entry.read === true,
      muted: previous.muted === true || entry.muted === true,
    };
  } else {
    next = [entry, ...current];
  }
  const { list: kept } = pruneNotifyLogEntries(next, days);
  publishNotifyLog(kept.slice(0, NOTIFY_LOG_LIMIT));
}

function markNotifyLogRead(ids) {
  const wanted = ids ? new Set(ids.map(String)) : null;
  const next = readNotifyLog().map((item) =>
    wanted && !wanted.has(String(item.id)) ? item : { ...item, read: true },
  );
  publishNotifyLog(next);
  return next;
}

function clearNotifyLog() {
  publishNotifyLog([]);
}

function notifyUnreadCount(list) {
  return (Array.isArray(list) ? list : []).filter((item) => item && item.read !== true).length;
}

/**
 * Sidebar marker state follows the DSH state-dot palette: a failed/interrupted
 * task turns it red, a pending question amber, and plain completions green.
 */
function notifyMarker(list) {
  const unread = (Array.isArray(list) ? list : []).filter((item) => item && item.read !== true);
  if (unread.length === 0) return { count: 0, state: 'done' };
  if (unread.some((item) => item.kind === 'error' || item.kind === 'stopped')) {
    return { count: unread.length, state: 'error' };
  }
  if (unread.some((item) => item.kind === 'ask')) {
    return { count: unread.length, state: 'warning' };
  }
  return { count: unread.length, state: 'done' };
}

function notifyClockMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(typeof value === 'string' ? value : '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Whether the local clock is inside the configured quiet-hours window. */
function notifyQuietActive(quiet) {
  if (!quiet || quiet.enabled !== true) return false;
  const start = notifyClockMinutes(quiet.start);
  const end = notifyClockMinutes(quiet.end);
  if (start === null || end === null || start === end) return false;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

/** History records everything; this decides whether a banner/tones are held. */
function notifyItemMuted(item, settings) {
  if (!item) return false;
  if (settings.muteDone && item.kind === 'done') return true;
  const muted = Array.isArray(settings.mutedWorkspaces) ? settings.mutedWorkspaces : [];
  if (item.workspaceId && muted.includes(item.workspaceId)) return true;
  return notifyQuietActive(settings.quiet);
}

function notifySoundGroup(kind) {
  return kind === 'error' || kind === 'stopped' ? 'interrupt' : 'normal';
}

function notificationPermission() {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default';
  } catch (error) {
    return 'unsupported';
  }
}

function requestNotificationPermission() {
  try {
    if (typeof Notification === 'undefined') return Promise.resolve('unsupported');
    if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
    return Promise.resolve(Notification.requestPermission());
  } catch (error) {
    return Promise.resolve('unsupported');
  }
}

function readNotifyCursor() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_CURSOR_KEY) || '';
  } catch (error) {
    return '';
  }
}

function writeNotifyCursor(value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_CURSOR_KEY, String(value));
  } catch (error) {
    /* best effort */
  }
}

const NOTIFY_EPOCH_KEY = 'dsh-keeper:notify-epoch';

function readNotifyEpoch() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(NOTIFY_EPOCH_KEY) || '';
  } catch (error) {
    return '';
  }
}

function writeNotifyEpoch(value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFY_EPOCH_KEY, String(value || ''));
  } catch (error) {
    /* best effort */
  }
}

let notifyAudio = null;
let notifyFileAudio = null;

// Peak amplitude of a built-in tone at 100% volume. The cue stays a warm
// two-note sine "ding-dong"; brightness is avoided, so loudness comes from the
// level plus a gentle limiter rather than extra harmonics.
const NOTIFY_TONE_PEAK = 0.8;
let notifyAudioUnlocked = false;

// Chromium keeps a freshly created AudioContext suspended until the page has
// seen a user gesture. Resume on the next interaction so the first reminder
// (often the one that matters) is not silent.
function armNotifyAudioUnlock(audio) {
  if (notifyAudioUnlocked || !audio) return;
  notifyAudioUnlocked = true;
  if (audio.state !== 'suspended' || typeof document === 'undefined') return;
  const unlock = () => {
    try {
      void audio.resume();
    } catch (error) {
      /* ignore */
    }
  };
  document.addEventListener('pointerdown', unlock, { once: true });
  document.addEventListener('keydown', unlock, { once: true });
}

function playNotifyTone(kind, volume) {
  try {
    const AudioCtor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!AudioCtor) return false;
    const level = Math.max(0, Math.min(1, (Number.isFinite(Number(volume)) ? Number(volume) : 100) / 100));
    if (level <= 0) return false;
    if (!notifyAudio) notifyAudio = new AudioCtor();
    const audio = notifyAudio;
    armNotifyAudioUnlock(audio);

    // One master bus per context: the limiter only catches the overlap of the
    // two notes so the raised level never clips.
    let master = audio.__ssNotifyMaster;
    if (!master) {
      const compressor = audio.createDynamicsCompressor();
      compressor.threshold.value = -3;
      compressor.knee.value = 0;
      compressor.ratio.value = 20;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      master = audio.createGain();
      master.gain.value = 1;
      master.connect(compressor);
      compressor.connect(audio.destination);
      audio.__ssNotifyMaster = master;
    }
    const bus = master;

    const schedule = () => {
      const peak = NOTIFY_TONE_PEAK * level;
      // [frequency, offset seconds, duration seconds] — one shared normal cue for
      // finished and waiting-for-input tasks (the ascending "ding-dong",
      // 660 → 880Hz). "error"/"stopped" deliberately drops into a low, falling
      // two-note motif (F4 → C4, 0.3s total) so an abnormal interruption is
      // audibly different even at low volume: darker register, downward motion.
      // This mirrors the "interrupted" cue of desktop agents.
      const notes =
        kind === 'error' || kind === 'stopped'
          ? [[349.23, 0, 0.12], [261.63, 0.1, 0.2]]
          : [[660, 0, 0.26], [880, 0.14, 0.36]];
      const start = audio.currentTime + 0.02;
      for (const note of notes) {
        playToneNote(audio, bus, note[0], start + note[1], note[2], peak);
      }
    };

    // A suspended context skips notes scheduled in the past, so resume first and
    // only then anchor them to the fresh currentTime — this is what makes the
    // very first notification after page load audible.
    if (audio.state === 'suspended' && typeof audio.resume === 'function') {
      audio.resume().then(schedule, schedule);
    } else {
      schedule();
    }
    return true;
  } catch (error) {
    return false;
  }
}

// A warm "ding": pure sine fundamental with a long exponential decay. No
// octave harmonic, because that reads as a bright electronic beep.
function playToneNote(audio, destination, frequency, start, duration, peak) {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, peak), start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

async function playNotificationSound(bridge, kind, settings) {
  const config = normalizeNotifySettings(settings);
  if (config.sound === 'none') return false;
  const group = notifySoundGroup(kind);
  const entry = config.sounds[group];
  notifyDebug(bridge, 'sound-start', {
    kind,
    group,
    volume: config.volume,
    custom: Boolean(entry && entry.name),
    permission: notificationPermission(),
  });
  if (entry && entry.name && bridge && typeof bridge.api === 'function') {
    try {
      const result = await bridge.api('readNotificationSound', { kind: group });
      const data = result && result.data ? result.data : '';
      if (data && typeof Audio !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const binary = atob(data);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        const blob = new Blob([bytes], { type: result.mime || 'audio/mpeg' });
        const url = URL.createObjectURL(blob);
        if (!notifyFileAudio) notifyFileAudio = new Audio();
        notifyFileAudio.pause();
        notifyFileAudio.src = url;
        notifyFileAudio.volume = Math.max(0, Math.min(1, config.volume / 100));
        notifyFileAudio.onended = () => {
          try {
            URL.revokeObjectURL(url);
          } catch (error) {
            /* ignore */
          }
        };
        await notifyFileAudio.play();
        return true;
      }
    } catch (error) {
      /* fall back to the built-in tone */
    }
  }
  const result = playNotifyTone(kind, config.volume);
  notifyDebug(bridge, 'sound-tone', { kind, result });
  return result;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(file);
    } catch (error) {
      reject(error);
    }
  });
}

function showDesktopNotification(title, body, tag, onClick) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    // Windows shows its own toast sound by default; we play our own cue, so the
    // native one must stay silent to avoid two sounds at once.
    const notification = new Notification(title, { body: body || '', tag: tag || undefined, silent: true });
    notification.onclick = () => {
      try {
        if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
      } catch (error) {
        /* ignore */
      }
      if (typeof onClick === 'function') onClick();
      try {
        notification.close();
      } catch (error) {
        /* ignore */
      }
    };
    return true;
  } catch (error) {
    return false;
  }
}

const ACTION_NOTE_MAX = 3;
const ACTION_NOTE_HEIGHT = 46;
const ACTION_NOTE_GAP = 8;
let actionNotes = [];
const ACTION_NOTE_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7 5.5-5.6"/></svg>';
const ACTION_NOTE_WARNING = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.4v5.4"/><path d="M12 16.4v.1"/></svg>';
const ACTION_NOTE_ERROR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2l5.6 5.6"/><path d="M14.8 9.2l-5.6 5.6"/></svg>';
function actionNoteAnchor(target) {
  let root = target && typeof target.closest === 'function' ? target.closest('.ss-settings') : null;
  if (!root && typeof document !== 'undefined') {
    root = document.querySelector('.ss-settings');
  }
  let base = root;
  // 插件页没有 .ss-settings 包裹层：以插件主页面根容器（.ss-root.ss-main）为锚点，
  // 即侧边栏右侧、标题栏下方的可视页面区域；入场从该区域顶边开始下移。
  if (!base && typeof document !== 'undefined') {
    base = document.querySelector('.ss-main') || document.querySelector('.ss-page.ss-page-main') || document.querySelector('.ss-page') || null;
  }
  if (root) {
    let node = root.parentElement;
    while (node && node !== document.body) {
      try {
        const style = window.getComputedStyle(node);
        if (/(auto|scroll)/.test(String(style.overflowY)) && node.scrollHeight > node.clientHeight + 2) {
          base = node;
          break;
        }
      } catch {
        /* ignore */
      }
      node = node.parentElement;
    }
  }
  const rect = base && typeof base.getBoundingClientRect === 'function' ? base.getBoundingClientRect() : null;
  // DSH 桌面端顶部有标题栏/菜单栏，轻提示的入场起点要算上这段高度，
  // 否则会从标题栏中间冒出来。入场动画本身再上移 20px，所以底线取 16 + 52。
  const titleBarInset = 52;
  if (!rect || rect.width <= 0) {
    return { left: window.innerWidth / 2, top: 16 + titleBarInset, mount: root || document.body };
  }
  // 设置页以设置面板正中为锚点；插件页以 .ss-main 可视区域正中为锚点，
  // 垂直先下移 20px，配合 transform -20px 让入场起点正好落在页面顶边。
  return { left: rect.left + rect.width / 2, top: Math.max(16 + titleBarInset, rect.top + 20), mount: root || document.body };
}
function actionNoteBottomLimit() {
  if (typeof window === 'undefined' || !Number.isFinite(window.innerHeight)) return Infinity;
  return Math.max(16, window.innerHeight - ACTION_NOTE_HEIGHT - 16);
}
function layoutActionNotes() {
  if (!actionNotes.length) return;
  const baseTop = Math.min(...actionNotes.map((item) => item.anchorTop));
  const bottomLimit = actionNoteBottomLimit();
  actionNotes.forEach((item, index) => {
    const top = Math.min(baseTop + index * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP), bottomLimit);
    item.el.style.top = `${top}px`;
  });
}
function disposeActionNote(item) {
  if (!item) return;
  clearTimeout(item.timer);
  clearTimeout(item.fadeTimer);
  if (item.el && item.el.parentNode) item.el.remove();
  actionNotes = actionNotes.filter((entry) => entry !== item);
}
function hideActionNote(item) {
  if (!item || item.hidden) return;
  item.hidden = true;
  clearTimeout(item.timer);
  clearTimeout(item.fadeTimer);
  item.el.classList.add('is-hiding');
  item.fadeTimer = setTimeout(() => {
    disposeActionNote(item);
    layoutActionNotes();
  }, 420);
}
function showActionNote(target, text, tone) {
  if (typeof document === 'undefined' || !document.body) return;
  const level = tone === true ? 'error' : tone === 'warning' || tone === 'error' ? tone : 'success';
  const message = String(text ?? '');
  const duplicate = actionNotes.find((item) => !item.hidden && item.text === message && item.tone === level);
  if (duplicate) {
    clearTimeout(duplicate.timer);
    clearTimeout(duplicate.fadeTimer);
    duplicate.el.classList.remove('is-hiding');
    duplicate.timer = setTimeout(() => hideActionNote(duplicate), 3000);
    return;
  }
  while (actionNotes.length >= ACTION_NOTE_MAX) disposeActionNote(actionNotes[0]);
  const position = actionNoteAnchor(target);
  const baseTop = actionNotes.length ? Math.min(position.top, ...actionNotes.map((item) => item.anchorTop)) : position.top;
  const bottomLimit = actionNoteBottomLimit();
  const top = Math.min(baseTop + actionNotes.length * (ACTION_NOTE_HEIGHT + ACTION_NOTE_GAP), bottomLimit);
  const el = document.createElement('div');
  el.className = 'ss-actionnote';
  const icon = document.createElement('span');
  icon.className = 'ss-actionnote-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = level === 'error' ? ACTION_NOTE_ERROR : level === 'warning' ? ACTION_NOTE_WARNING : ACTION_NOTE_CHECK;
  const textEl = document.createElement('span');
  textEl.className = 'ss-actionnote-text';
  textEl.textContent = message;
  el.appendChild(icon);
  el.appendChild(textEl);
  el.dataset.tone = level;
  el.setAttribute('role', level === 'error' ? 'alert' : 'status');
  el.style.left = `${position.left}px`;
  el.style.top = `${top}px`;
  (position.mount || document.body).appendChild(el);
  const item = { el, text: message, tone: level, anchorTop: position.top, timer: null, fadeTimer: null, hidden: false };
  actionNotes.push(item);
  layoutActionNotes();
  void el.offsetWidth;
  el.classList.add('show');
  item.timer = setTimeout(() => hideActionNote(item), 3000);
}

function Toast(props) {
  return React.createElement(
    'div',
    {
      className: 'ss-toast',
      role: 'status',
      onMouseEnter: props.onMouseEnter,
      onMouseLeave: props.onMouseLeave,
      onFocus: props.onMouseEnter,
      onBlur: props.onMouseLeave,
    },
    React.createElement('span', null, props.text),
    props.actionLabel
      ? React.createElement(
          'span',
          { className: 'ss-undoaction' },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-undobtn', onClick: props.onAction },
            props.actionLabel,
          ),
        )
      : null,
  );
}

function MenuSelect(props) {
  const [open, setOpen] = React.useState(false);
  const options = Array.isArray(props.options) ? props.options : [];
  const current = options.find((option) => option.id === props.value) || options[0];
  React.useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);
  return React.createElement(
    'div',
    { className: 'ss-menuwrap ss-menuselect' + (props.className ? ' ' + props.className : '') },
    React.createElement(
      'button',
      {
        type: 'button',
        className: 'ss-menu-btn',
        'aria-haspopup': 'menu',
        'aria-expanded': open ? 'true' : 'false',
        'aria-label': props.ariaLabel || (current ? current.label : ''),
        onClick: () => setOpen((value) => !value),
      },
      current ? current.label : '',
      React.createElement(ChevronDownIcon, { size: 14, className: 'ss-menu-chevron' }),
    ),
    open
      ? React.createElement('div', { className: 'ss-menu-backdrop', onMouseDown: () => setOpen(false) })
      : null,
    open
      ? React.createElement(
          'div',
          { className: 'ss-menu ss-menuselectmenu', role: 'menu' },
          options.map((option) =>
            React.createElement(
              'button',
              {
                key: option.id,
                type: 'button',
                role: 'menuitemradio',
                'aria-checked': option.id === props.value ? 'true' : 'false',
                className: 'ss-menu-item',
                onClick: () => {
                  if (props.onChange) props.onChange(option.id);
                  setOpen(false);
                },
              },
              option.label,
              option.id === props.value
                ? React.createElement(MenuCheckIcon, { size: 14, className: 'ss-menu-check' })
                : null,
            ),
          ),
        )
      : null,
  );
}

/* ------------------------------------------------------------- main panel */

// Height-animated show/hide, used by the notification tab so the volume and
// tone block slides exactly like a plugin detail panel. Height is measured from
// the content, transitioned, then released to `auto` to stay correct on resize.
const COLLAPSE_ANIM_MS = 280;

function Collapse(props) {
  const open = props.open === true;
  const contentRef = React.useRef(null);
  const timerRef = React.useRef(0);
  const rafRef = React.useRef(0);
  const firstRef = React.useRef(true);
  const [height, setHeight] = React.useState(open ? 'auto' : 0);

  React.useEffect(() => {
    const content = contentRef.current;
    if (!content) return undefined;
    if (firstRef.current) {
      firstRef.current = false;
      setHeight(open ? 'auto' : 0);
      return undefined;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (open) {
      setHeight(0);
      // Two frames: the first commits the closed height, the second flips to the
      // measured height so the transition always starts from 0.
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = requestAnimationFrame(() => {
          setHeight(content.offsetHeight);
          timerRef.current = setTimeout(() => setHeight('auto'), COLLAPSE_ANIM_MS);
        });
      });
      return undefined;
    }
    setHeight(content.offsetHeight);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => setHeight(0));
    });
    return undefined;
  }, [open]);

  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  return React.createElement(
    'div',
    {
      className: 'ss-collapse',
      'aria-hidden': open ? undefined : 'true',
      style: {
        height: height === 'auto' ? 'auto' : `${height}px`,
        overflow: 'hidden',
        transition: `height ${COLLAPSE_ANIM_MS - 20}ms cubic-bezier(.2,0,0,1)`,
        pointerEvents: open ? undefined : 'none',
      },
    },
    React.createElement('div', { ref: contentRef }, props.children),
  );
}

/* ------------------------------------------------------- notification loop */

// The reminder loop has to live outside the main panel: that panel is only
// mounted while the DSH Keeper page is open, but notifications must arrive
// while the user is chatting in a conversation. One loop per page load.
let notifierStarted = false;

// Fire-and-forget diagnostics: the host appends these to
// ~/.dsh/storages/dsh-keeper/notify-debug.log so a missing reminder can be
// traced without opening devtools.
function notifyDebug(bridge, message, data) {
  try {
    if (!bridge || typeof bridge.api !== 'function') return;
    const pending = bridge.api('debugLog', { message, data });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch (error) {
    /* ignore */
  }
}

/* --------------------------------------------- notification attention rules */

/**
 * The log tracks attention, not just events. A record is written as read only
 * when it is a completion event raised while this window is focused, in the
 * foreground, showing the conversation (not the Keeper panel) and on the
 * session that conversation displays. Everything else starts unread; whenever
 * a window has that session on screen it marks the session's unread records
 * read on the next poll, so background arrivals clear when the user returns.
 */

function notifySessionRows(ctx) {
  try {
    const sessions = ctx && ctx.sessions;
    const snapshot =
      sessions && sessions.list && typeof sessions.list.getSnapshot === 'function'
        ? sessions.list.getSnapshot()
        : null;
    return snapshot && snapshot.byId ? Object.values(snapshot.byId) : [];
  } catch (error) {
    return [];
  }
}

/** Session currently displayed by the main-view conversation, if any. */
function notifyActiveSessionId(ctx) {
  const row = notifySessionRows(ctx).find(
    (item) => item && item.retainedBy && (item.retainedBy.mainView ?? 0) > 0,
  );
  return row && row.id ? String(row.id) : '';
}

/** Focus/foreground/panel state plus the session the conversation shows. */
function notifyAttentionState(ctx) {
  let focused = false;
  let visible = false;
  try {
    if (typeof document !== 'undefined') {
      focused = typeof document.hasFocus === 'function' && document.hasFocus();
      visible = document.visibilityState !== 'hidden';
    }
  } catch (error) {
    focused = false;
    visible = false;
  }
  let conversation = true;
  try {
    const layout = ctx && ctx.layout;
    const info =
      layout && layout.panelInfo && typeof layout.panelInfo.getSnapshot === 'function'
        ? layout.panelInfo.getSnapshot()
        : null;
    // `activePanelId === null` means the main view is showing the conversation;
    // any open panel (including DSH Keeper) covers it.
    if (info && info.activePanelId != null) conversation = false;
  } catch (error) {
    conversation = true;
  }
  return { focused, visible, conversation, sessionId: notifyActiveSessionId(ctx) };
}

function notifyAttentionHere(state, sessionId) {
  return Boolean(
    state &&
      state.focused &&
      state.visible &&
      state.conversation &&
      state.sessionId &&
      String(sessionId || '') === state.sessionId,
  );
}

/** Blank sessions have no conversation content, so they never get a record. */
function notifySessionBlank(ctx, sessionId) {
  if (!sessionId) return false;
  const row = notifySessionRows(ctx).find((item) => item && String(item.id) === sessionId);
  return Boolean(row && row.blank === true);
}

/** Marks every unread record of the session on screen as read. */
function markAttentionSessionRead(ctx, sessionId) {
  if (!sessionId) return;
  const ids = readNotifyLog()
    .filter(
      (item) =>
        item && item.read !== true && String(item.sessionId || '') === String(sessionId),
    )
    .map((item) => String(item.id));
  if (ids.length === 0) return;
  markNotifyLogRead(ids);
}

function startNotifier(bridge, t, ctx) {
  if (notifierStarted) return () => {};
  notifierStarted = true;
  let alive = true;
  let timer = null;
  let cursor = readNotifyCursor();
  let epoch = readNotifyEpoch();
  let seen = epoch !== '';
  let staleWarned = false;
  let staleFailures = 0;
  let pollCount = 0;
  // Ids already written to the notification center, so a cursor reset or a
  // replay after a host restart cannot duplicate rows.
  const loggedIds = new Set();
  notifyDebug(bridge, 'notifier-start', {
    cursor,
    epoch,
    permission: notificationPermission(),
  });

  const openSession = (sessionId) => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
    } catch (error) {
      /* ignore */
    }
    if (sessionId && bridge && typeof bridge.openSession === 'function') {
      try {
        bridge.openSession(sessionId);
      } catch (error) {
        /* ignore */
      }
    }
  };

  const showInApp = (text) => {
    try {
      if (typeof document === 'undefined' || !document.body) return;
      let node = document.getElementById('ss-global-toast');
      if (!node) {
        node = document.createElement('div');
        node.id = 'ss-global-toast';
        node.className = 'ss-global-toast';
        node.setAttribute('role', 'status');
        document.body.appendChild(node);
      }
      node.textContent = text;
      node.classList.add('ss-global-toast-open');
      clearTimeout(node.__ssTimer);
      node.__ssTimer = setTimeout(() => node.classList.remove('ss-global-toast-open'), 4600);
    } catch (error) {
      /* ignore */
    }
  };

  const poll = async () => {
    if (!alive) return;
    try {
      let value = await bridge.api('notifications', { after: cursor || '0' });
      if (!alive || !value) return;
      pollCount += 1;
      if (pollCount === 1) {
        notifyDebug(bridge, 'poll-first', {
          after: cursor || '0',
          latest: String(value.latest || ''),
          epoch: String(value.epoch || ''),
          count: Array.isArray(value.items) ? value.items.length : 0,
        });
      }
      const hostEpoch = String(value.epoch || '');
      // A stored cursor without an epoch came from an older build: the host may
      // have restarted since, so treat it as stale instead of trusting it.
      const epochChanged = hostEpoch !== '' && (epoch ? hostEpoch !== epoch : Boolean(cursor));
      if (epochChanged) {
        // The host restarted: its notification sequence starts at zero again,
        // so a cursor kept from the previous process would hide every new item.
        seen = true;
        cursor = '';
        writeNotifyCursor('');
        value = await bridge.api('notifications', { after: '0' });
        if (!alive || !value) return;
      }
      if (hostEpoch) {
        if (epoch !== hostEpoch) writeNotifyEpoch(hostEpoch);
        epoch = hostEpoch;
      }
      const latest = String(value.latest || '0');
      const items = Array.isArray(value.items) ? value.items : [];
      if (!cursor && !seen) {
        // First connection: remember the cursor without replaying history.
        seen = true;
        cursor = latest;
        writeNotifyCursor(latest);
        return;
      }
      seen = true;
      const settings = normalizeNotifySettings(value.settings);
      // Apply the retention window on every poll; `sweepNotifyLog` only writes
      // when something actually changed.
      sweepNotifyLog(settings.historyDays);
      const attention = notifyAttentionState(ctx);
      const focused = attention.focused;
      if (items.length > 0) {
        notifyDebug(bridge, 'poll-items', {
          count: items.length,
          ids: items.map((item) => (item && item.id) || ''),
          kinds: items.map((item) => (item && item.kind) || ''),
          enabled: settings.enabled,
          onAsk: settings.onAsk,
          onDone: settings.onDone,
          sound: settings.sound,
          focused,
        });
      }
      let newest = cursor;
      for (const item of items) {
        if (!item || !item.id) continue;
        if (Number(item.id) > Number(newest)) newest = String(item.id);
        // The record switch only controls the history; the mute rules below only
        // decide whether this one also raises a banner or a tone. Read state is
        // decided by the attention rule above.
        const recordKey = String(item.id);
        const muted = notifyItemMuted(item, settings);
        if (!loggedIds.has(recordKey)) {
          loggedIds.add(recordKey);
          const recordSessionId = String(item.sessionId || '');
          if (
            settings.recordEnabled !== false &&
            !notifySessionBlank(ctx, recordSessionId)
          ) {
            appendNotifyLog(
              {
                id: recordKey,
                kind: String(item.kind || ''),
                sessionId: recordSessionId,
                workspaceId: String(item.workspaceId || ''),
                title: truncateNotifyText(item.title, 80),
                workspace: truncateNotifyText(item.workspace, 60),
                summary: truncateNotifyText(item.summary, 140),
                at: Number(item.at) || Date.now(),
                muted,
                // Only a completion that the user actually watched counts as
                // read; anything arriving in the background stays unread.
                read: item.kind === 'done' && notifyAttentionHere(attention, recordSessionId),
              },
              settings.historyDays,
            );
          }
        }
        if (muted) continue;
        if (!settings.enabled) continue;
        const kind = item.kind;
        if (kind === 'done' && !settings.onDone) continue;
        // Interrupted turns belong to the "task failed" switch: both use the same
        // low falling tone and the same hint（出错或中断时提醒）.
        if ((kind === 'error' || kind === 'stopped') && !settings.onError) continue;
        if (kind === 'ask' && !settings.onAsk) continue;
        if (kind !== 'done' && kind !== 'error' && kind !== 'ask' && kind !== 'stopped') continue;
        const metaTitle = truncateNotifyText(item.title, 60) || t('notifyUntitled');
        const suffix =
          kind === 'done'
            ? t('notifyDoneSuffix')
            : kind === 'error'
              ? t('notifyErrorSuffix')
              : kind === 'stopped'
                ? t('notifyStoppedSuffix')
                : t('notifyAskSuffix');
        const title = truncateNotifyText(`${suffix} · ${metaTitle}`, 48);
        const detail = String(item.detail || '').trim();
        // Body = task summary (max 100 chars). Only when a session has no
        // assistant answer yet do we fall back to the action hint.
        const summary = truncateNotifyText(item.summary, 100);
        let body = summary;
        if (!body) {
          if (kind === 'error') {
            const detailSummary = truncateNotifyText(detail, 80);
            body = detailSummary
              ? t('notifyErrorBody').replace('{detail}', detailSummary)
              : t('notifyErrorBodyPlain');
          } else if (kind === 'ask') {
            const questionCount = Number(item.questionCount) || 0;
            if (item.approval || detail === 'approval') {
              body = t('notifyAskApprovalBody');
            } else if (questionCount > 0) {
              body = t('notifyAskQuestionsBody').replace('{n}', String(questionCount));
            } else {
              body = t('notifyAskGenericBody');
            }
          } else if (kind === 'stopped') {
            body = t('notifyStoppedBody');
          } else {
            body = t('notifyDoneBody');
          }
        }
        // Focused window: sound only. A toast on top of the window the user is
        // already looking at is noise; the desktop banner is reserved for the
        // unfocused / background case.
        const allowDesktop = settings.system && (!settings.unfocusedOnly || !focused);
        const delivered =
          allowDesktop &&
          showDesktopNotification(title, body, item.sessionId || item.id, () => {
            if (settings.openOnClick) openSession(item.sessionId);
          });
        notifyDebug(bridge, 'deliver', {
          id: item.id,
          kind,
          allowDesktop,
          delivered,
          inApp: settings.inApp,
          focused,
          unfocusedOnly: settings.unfocusedOnly,
          system: settings.system,
          title,
        });
        if (!delivered && settings.inApp && !focused) showInApp(title + (body ? '：' + body : ''));
        if (settings.sound !== 'none') void playNotificationSound(bridge, kind, settings);
      }
      if (attention.focused && attention.visible && attention.conversation && attention.sessionId) {
        markAttentionSessionRead(ctx, attention.sessionId);
      }
      if (newest !== cursor) {
        cursor = newest;
        writeNotifyCursor(newest);
      }
      staleFailures = 0;
    } catch (error) {
      notifyDebug(bridge, 'poll-error', { message: String((error && error.message) || error) });
      // The host may still be the previous build (no notifications API). Say so
      // once instead of failing silently, because that looks like "no reminders".
      staleFailures += 1;
      // 刚启动时客户端可能先于宿主就绪，连续失败几次再提示，避免误报。
      if (!staleWarned && staleFailures >= 3) {
        staleWarned = true;
        // 顶部居中的操作提示，而不是窗口右下角的常驻 toast。
        showActionNote(null, t('notifyHostStale'), 'warning');
      }
    }
  };
  void poll();
  timer = setInterval(poll, 2000);
  return () => {
    alive = false;
    notifierStarted = false;
    if (timer) clearInterval(timer);
  };
}

/**
 * `bootstrap` decodes every session log on the host's first call, so keep the
 * last snapshot at module level: re-entering the panel paints instantly and the
 * background poll refreshes it (stale-while-revalidate). `apply()` warms the
 * same promise at startup, which also feeds the hidden-panel CSS.
 */
let bootstrapCache = null;
let settingsBootstrapCache = null;
let bootstrapInflight = null;

function readBootstrapCache() {
  return bootstrapCache;
}

function loadBootstrap(bridge, options) {
  const force = options?.force === true;
  if (!force && bootstrapCache) return Promise.resolve(bootstrapCache);
  if (bootstrapInflight) return bootstrapInflight;
  bootstrapInflight = bridge
    .api('bootstrap', {})
    .then((value) => {
      bootstrapCache = value;
      bootstrapInflight = null;
      return value;
    })
    .catch((error) => {
      bootstrapInflight = null;
      throw error;
    });
  return bootstrapInflight;
}

/** Layout-identical placeholder so a cold bootstrap never flashes an empty page. */
function BootstrapSkeleton() {
  return React.createElement(
    'div',
    { className: 'ss-pane ss-pane-main ss-skeleton', 'aria-busy': 'true' },
    React.createElement(
      'div',
      { className: 'ss-skelmeta' },
      React.createElement('span', { className: 'ss-skel ss-skel-line', style: { width: 78 } }),
      React.createElement('span', { className: 'ss-skel ss-skel-line', style: { width: 44 } }),
    ),
    React.createElement('div', { className: 'ss-skel ss-skel-group' }),
    [0, 1, 2].map((index) =>
      React.createElement(
        'div',
        { key: index, className: 'ss-skelrow' },
        React.createElement('span', { className: 'ss-skel ss-skel-circle' }),
        React.createElement(
          'span',
          { className: 'ss-skellines' },
          React.createElement('span', {
            className: 'ss-skel ss-skel-line',
            style: { width: index === 1 ? '46%' : '58%' },
          }),
          React.createElement('span', {
            className: 'ss-skel ss-skel-line small',
            style: { width: '34%' },
          }),
        ),
      ),
    ),
  );
}

/* --- quick jump palette (vanilla DOM; react-dom is not available in the plugin bundle) --- */

const QUICK_JUMP_ID = 'dsh-keeper.quickJump';

function formatShortcutKeys(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return '';
  return keys.filter((key) => key !== '+').join(' + ');
}

function shortcutBindingFromEvent(event, platform) {
  if (!event || typeof event.code !== 'string' || event.code === '') return null;
  if (/^(Control|Alt|Shift|Meta|OS)/.test(event.code)) return null;
  const modifiers = [];
  if (platform === 'macos') {
    if (event.metaKey) modifiers.push('primary');
    if (event.ctrlKey) modifiers.push('control');
  } else {
    if (event.ctrlKey) modifiers.push('primary');
    if (event.metaKey) modifiers.push('meta');
  }
  if (event.altKey) modifiers.push('alt');
  if (event.shiftKey) modifiers.push('shift');
  if (modifiers.length === 0) return null;
  return { code: event.code, modifiers };
}

function openPluginTarget(bridge, panelId, close, fallback) {
  const target = String(panelId || '');
  if (typeof close === 'function') close();
  let opened = false;
  if (target && bridge && typeof bridge.openPanel === 'function') {
    try {
      opened = bridge.openPanel(target) === true;
    } catch {
      opened = false;
    }
  }
  if (!opened && typeof fallback === 'function') fallback(target);
  return opened;
}

function createQuickJump(bridge, t) {
  let root = null;
  let input = null;
  let list = null;
  let panelEl = null;
  let rows = [];
  let active = 0;
  let sessions = [];
  let workspaces = [];
  let actions = [];
  let trashes = [];
  let plugins = [];
  let settingsSections = [];
  let dataDir = '';
  let chip = 'all';
  let limit = 12;
  let loadingTimer = null;
  let chipsEl = null;
  let confirmOpen = false;
  let contentRows = [];
  let contentBusy = false;
  let contentScanned = 0;
  let contentQuery = '';
  let contentSeq = 0;
  let contentTimer = null;
  const PAGE = 12;
  const STEP = 10;
  const MRU_KEY = 'dsh-keeper:qj-mru';

  function readMru() {
    try {
      const raw = window.localStorage.getItem(MRU_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string') : [];
    } catch {
      return [];
    }
  }

  function touchMru(id) {
    const value = String(id ?? '');
    if (!value) return;
    try {
      const next = [value, ...readMru().filter((item) => item !== value)].slice(0, 50);
      window.localStorage.setItem(MRU_KEY, JSON.stringify(next));
    } catch {
      /* best effort */
    }
  }

  function sortByMru(list) {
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

  function rowChip(row) {
    if (row.kind === 'session' || row.kind === 'trash' || row.kind === 'content') return 'session';
    if (row.kind === 'plugin') return 'plugin';
    if (row.kind === 'setting') return 'setting';
    if (row.kind === 'workspace') return 'workspace';
    return 'action';
  }

  function chipOptions() {
    return [
      { id: 'all', label: t('quickJumpChipAll') },
      { id: 'action', label: t('quickJumpChipActions') },
      { id: 'setting', label: t('quickJumpChipSettings') },
      { id: 'plugin', label: t('quickJumpChipPlugins') },
      { id: 'workspace', label: t('quickJumpChipWorkspaces') },
      { id: 'session', label: t('quickJumpChipSessions') },
    ];
  }

  function renderChips() {
    if (!chipsEl) return;
    chipsEl.textContent = '';
    for (const option of chipOptions()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `ss-qj-chip${chip === option.id ? ' on' : ''}`;
      button.textContent = option.label;
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => setChip(option.id));
      chipsEl.append(button);
    }
  }

  function setChip(next) {
    chip = next;
    limit = PAGE;
    active = 0;
    if (panelEl) panelEl.style.height = '';
    if (input) input.value = '';
    scheduleContentSearch('');
    rows = filterRows('');
    renderChips();
    paint();
    if (input) input.focus();
  }

  function loadMore() {
    if (loadingTimer || limit >= rows.length) return;
    const snapshot = rows;
    loadingTimer = setTimeout(() => {
      loadingTimer = null;
      if (!list || rows !== snapshot) return;
      const previous = limit;
      limit = Math.min(rows.length, limit + STEP);
      const loadingRow = Array.from(list.children).find((child) => child && child.className === 'ss-qj-loading');
      if (loadingRow) loadingRow.remove();
      for (let index = previous; index < limit; index += 1) appendRow(rows[index], index);
    }, 180);
    showLoadingRow();
  }

  function onScroll() {
    if (!list || loadingTimer) return;
    if (list.clientHeight <= 0) return;
    if (list.scrollHeight <= list.clientHeight + 8) return;
    if (list.scrollTop + list.clientHeight < list.scrollHeight - 48) return;
    loadMore();
  }

  function onWheel(event) {
    if (!list || loadingTimer || limit >= rows.length) return;
    if (event.deltaY <= 0) return;
    const noScrollbar = list.scrollHeight <= list.clientHeight + 8;
    const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 8;
    if (!noScrollbar && !atBottom) return;
    event.preventDefault();
    loadMore();
  }

  function close() {
    if (!root) return;
    document.removeEventListener('keydown', onKeyDown, true);
    if (loadingTimer) clearTimeout(loadingTimer);
    loadingTimer = null;
    if (contentTimer) clearTimeout(contentTimer);
    contentTimer = null;
    contentSeq += 1;
    contentRows = [];
    contentBusy = false;
    contentScanned = 0;
    contentQuery = '';
    chipsEl = null;
    chip = 'all';
    limit = PAGE;
    active = 0;
    root.remove();
    root = null;
    input = null;
    list = null;
    panelEl = null;
    rows = [];
  }

  function openPanelTab(tab, extra) {
    close();
    const payload = { tab, ...(extra || {}) };
    if (typeof bridge.setPendingTab === 'function') bridge.setPendingTab(payload);
    try {
      bridge.openPanel(PANEL_ID);
      window.dispatchEvent(
        new CustomEvent('dsh-keeper:switch-tab', { detail: payload }),
      );
    } catch {
      /* best effort */
    }
  }

  function notify(text) {
    const value = String(text ?? '').trim();
    if (!value) return;
    try {
      if (typeof document === 'undefined' || !document.body) return;
      let node = document.getElementById('ss-global-toast');
      if (!node) {
        node = document.createElement('div');
        node.id = 'ss-global-toast';
        node.className = 'ss-global-toast';
        node.setAttribute('role', 'status');
        document.body.appendChild(node);
      }
      node.textContent = value;
      node.classList.add('ss-global-toast-open');
      clearTimeout(node.__ssTimer);
      node.__ssTimer = setTimeout(() => node.classList.remove('ss-global-toast-open'), 4600);
    } catch {
      /* best effort */
    }
  }

  function bellIconNode(size) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of [
      'M18 8.6a6 6 0 0 0-12 0c0 3.4-.7 5.5-1.4 6.6a1 1 0 0 0 .9 1.5h13a1 1 0 0 0 .9-1.5c-.7-1.1-1.4-3.2-1.4-6.6Z',
      'M10.3 21a2 2 0 0 0 3.4 0',
    ]) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function askClearNotifyHistory() {
    if (confirmOpen) return;
    const overlay = document.createElement('div');
    overlay.className = 'ss-overlay';
    overlay.style.zIndex = '1350';
    overlay.setAttribute('role', 'presentation');
    const modal = document.createElement('div');
    modal.className = 'ss-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', t('confirmClearNotifyTitle'));
    const heading = document.createElement('h3');
    heading.className = 'ss-modaltitle-withicon';
    const badge = document.createElement('span');
    badge.className = 'ss-modalicon-badge';
    badge.append(bellIconNode(16));
    heading.append(badge, document.createTextNode(t('confirmClearNotifyTitle')));
    const body = document.createElement('p');
    body.textContent = t('confirmClearNotifyBody');
    const foot = document.createElement('div');
    foot.className = 'ss-modalfoot';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ss-btn';
    cancel.textContent = t('cancel');
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'ss-btn primary';
    confirm.textContent = t('confirmClearNotifyAction');
    const dismiss = () => {
      confirmOpen = false;
      document.removeEventListener('keydown', onConfirmKey, true);
      overlay.remove();
      if (input && typeof input.focus === 'function') input.focus();
    };
    const onConfirmKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) dismiss();
    });
    cancel.addEventListener('click', dismiss);
    confirm.addEventListener('click', () => {
      dismiss();
      clearNotifyLog();
      notify(t('quickJumpHistoryCleared'));
    });
    foot.append(cancel, confirm);
    modal.append(heading, body, foot);
    overlay.append(modal);
    document.body.append(overlay);
    confirmOpen = true;
    document.addEventListener('keydown', onConfirmKey, true);
    cancel.focus();
  }

  function copySessionId(sessionId) {
    const id = String(sessionId ?? '');
    if (!id) return;
    Promise.resolve()
      .then(() => bridge.copyText(id))
      .then(() => notify(t('quickJumpCopied')))
      .catch(() => notify(t('quickJumpCopied')));
  }

  async function restoreTrashRow(row) {
    try {
      const result = await bridge.api('restoreSessions', { sessionIds: [row.id] });
      const failure = Array.isArray(result?.errors) ? result.errors[0] : null;
      if (failure) throw new Error(failure.message || failure.code || 'restore failed');
      try {
        window.dispatchEvent(new CustomEvent('dsh-keeper:refresh'));
      } catch {
        /* best effort */
      }
      notify(t('quickJumpRestored').replace('{name}', row.title));
    } catch (error) {
      notify(t('quickJumpRestoreFailed').replace('{message}', String(error?.message ?? error)));
    }
  }

  async function openDataDirectory() {
    try {
      if (!dataDir) throw new Error(t('quickJumpOpenDataDirFailed'));
      const value = await bridge.api('openWorkspacePath', { path: dataDir });
      if (!value || value.opened !== true) throw new Error(t('quickJumpOpenDataDirFailed'));
    } catch {
      notify(t('quickJumpOpenDataDirFailed'));
    }
  }

  function workspaceRow(workspace) {
    const title = String(workspace?.title || workspace?.path || workspace?.id || '');
    return {
      kind: 'workspace',
      id: String(workspace?.id ?? ''),
      title,
      run: () => openPanelTab('sessions', { query: title }),
    };
  }

  function buildActions() {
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

  function kindLabel(row) {
    if (row.kind === 'session') return t('quickJumpGroupSessions');
    if (row.kind === 'workspace') return t('quickJumpGroupWorkspaces');
    if (row.kind === 'trash') return t('quickJumpGroupTrash');
    if (row.kind === 'plugin') return t('quickJumpGroupPlugins');
    if (row.kind === 'setting') return t('quickJumpGroupSettings');
    if (row.kind === 'content') return t('quickJumpGroupContent');
    return t('quickJumpGroupActions');
  }

  function scheduleContentSearch(value) {
    const query = String(value ?? '').trim();
    if (contentTimer) {
      clearTimeout(contentTimer);
      contentTimer = null;
    }
    contentSeq += 1;
    const seq = contentSeq;
    if (query.length < 2) {
      contentRows = [];
      contentBusy = false;
      contentScanned = 0;
      contentQuery = '';
      return;
    }
    contentQuery = query;
    contentRows = [];
    contentBusy = true;
    contentScanned = 0;
    contentTimer = setTimeout(() => {
      contentTimer = null;
      const sessionIds = sessions.map((row) => row.id).slice(0, 500);
      let request;
      try {
        request = Promise.resolve(bridge.api('searchSessions', { query, roles: 'all', sessionIds }));
      } catch (error) {
        request = Promise.reject(error);
      }
      request
        .then((result) => {
          if (seq !== contentSeq || !root) return;
          const titleById = new Map();
          for (const row of sessions) titleById.set(row.id, row);
          const matches = Array.isArray(result?.matches) ? result.matches : [];
          contentScanned = Number(result?.scanned) || 0;
          contentRows = matches
            .slice(0, 12)
            .map((match, index) => {
              const sessionId = String(match?.sessionId ?? '');
              const session = titleById.get(sessionId);
              const role = match?.role === 'user'
                ? t('quickJumpRoleUser')
                : t('quickJumpRoleAssistant');
              return {
                kind: 'content',
                id: `content:${sessionId}:${index}`,
                sessionId,
                snippet: String(match?.snippet ?? '').trim(),
                role,
                title: String(session?.title || sessionId),
                workspaceTitle: String(session?.workspaceTitle || ''),
              };
            })
            .filter((row) => row.sessionId !== '' && row.snippet !== '');
        })
        .catch(() => {
          if (seq !== contentSeq || !root) return;
          contentScanned = 0;
          contentRows = [];
        })
        .then(() => {
          if (seq !== contentSeq || !root) return;
          contentBusy = false;
          rows = filterRows(input ? input.value : '');
          active = Math.max(0, Math.min(active, rows.length - 1));
          paint();
        });
    }, 350);
  }

  function filterRows(value) {
    const q = String(value ?? '').trim().toLowerCase();
    const match = (text) => String(text ?? '').toLowerCase().includes(q);
    let list;
    if (!q) {
      list = [
        ...actions,
        ...settingsSections,
        ...plugins,
        ...workspaces.map(workspaceRow),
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
        ...workspaces.filter((workspace) => match(workspace?.title || workspace?.path || workspace?.id)).map(workspaceRow),
        ...actions.filter((action) => match(action.label)),
      ];
    }
    if (!q && chip !== 'all') {
      list = list.filter((row) => rowChip(row) === chip);
    }
    return sortByMru(list);
  }

  function appendHighlighted(container, text, query) {
    const value = String(text ?? '');
    const needle = String(query ?? '').trim();
    if (!needle) {
      container.append(document.createTextNode(value));
      return;
    }
    const haystack = value.toLowerCase();
    const target = needle.toLowerCase();
    let start = 0;
    let index = haystack.indexOf(target);
    if (index < 0) {
      container.append(document.createTextNode(value));
      return;
    }
    while (index >= 0) {
      if (index > start) container.append(document.createTextNode(value.slice(start, index)));
      const mark = document.createElement('mark');
      mark.textContent = value.slice(index, index + target.length);
      container.append(mark);
      start = index + target.length;
      index = haystack.indexOf(target, start);
    }
    if (start < value.length) container.append(document.createTextNode(value.slice(start)));
  }

  function appendRow(row, index) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `ss-qj-item${index === active ? ' active' : ''}`;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', index === active ? 'true' : 'false');
    const kind = document.createElement('span');
    kind.className = 'ss-qj-kind';
    kind.textContent = kindLabel(row);
    const label = document.createElement('span');
    label.className = 'ss-qj-label';
    const query = String((input && input.value) || '').trim();
    if (row.kind === 'content') {
      appendHighlighted(label, row.snippet, query);
    } else if (row.kind === 'session' || row.kind === 'trash') {
      appendHighlighted(label, row.title, query);
    } else {
      label.textContent = row.kind === 'action' ? row.label : row.title;
    }
    item.append(kind, label);
    if (row.kind === 'content' && row.role) {
      const role = document.createElement('span');
      role.className = `ss-qj-role ${row.role === '用户' ? 'user' : 'assistant'}`;
      role.textContent = row.role;
      item.append(role);
    }
    const metaParts = [];
    if (row.kind === 'session') {
      if (row.archived) metaParts.push(t('quickJumpArchived'));
      if (row.parentSession) metaParts.push(t('quickJumpSubagent'));
      if (row.workspaceTitle) metaParts.push(row.workspaceTitle);
    } else if (row.kind === 'content') {
      if (row.title) metaParts.push(row.title);
      if (row.workspaceTitle) metaParts.push(row.workspaceTitle);
    } else if (row.kind === 'trash') {
      metaParts.push(t('quickJumpGroupTrash'));
      if (row.workspaceTitle) metaParts.push(row.workspaceTitle);
    } else if (row.kind === 'plugin') {
      metaParts.push(row.registrant || row.panelId);
    }
    if (metaParts.length > 0) {
      const meta = document.createElement('span');
      meta.className = 'ss-qj-meta';
      meta.textContent = metaParts.join(' · ');
      item.append(meta);
    }
    if (row.kind === 'session') {
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'ss-qj-copy';
      copy.textContent = 'ID';
      copy.title = t('quickJumpCopyId');
      copy.addEventListener('mousedown', (event) => event.stopPropagation());
      copy.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        copySessionId(row.id);
      });
      item.append(copy);
    }
    item.addEventListener('mouseenter', () => {
      active = index;
      Array.from(list.children).forEach((child, childIndex) => {
        if (child instanceof HTMLElement) child.classList.toggle('active', childIndex === index);
      });
    });
    item.addEventListener('click', () => runRow(row));
    list.append(item);
  }

  function showLoadingRow() {
    if (!list) return;
    if (Array.from(list.children).some((child) => child && child.className === 'ss-qj-loading')) return;
    const more = document.createElement('div');
    more.className = 'ss-qj-loading';
    more.textContent = t('quickJumpLoading');
    list.append(more);
  }

  function lockPanelHeight() {
    if (!panelEl || !list) return;
    if (panelEl.style.height) return;
    if (limit !== PAGE || rows.length <= limit) return;
    const height = panelEl.offsetHeight;
    if (height > 0) panelEl.style.height = `${height}px`;
  }

  function appendContentLoading() {
    if (!list) return;
    const row = document.createElement('div');
    row.className = 'ss-qj-loading ss-qj-loading-content';
    const spin = document.createElement('span');
    spin.className = 'ss-qj-spinner';
    spin.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = t('quickJumpSearching')
      + (contentScanned > 0
        ? ' · ' + t('quickJumpScanned').replace('{n}', String(contentScanned))
        : '');
    row.append(spin, text);
    list.append(row);
  }

  function paint() {
    if (!list) return;
    const scrollTop = list.scrollTop;
    list.textContent = '';
    if (rows.length === 0 && !contentBusy) {
      const empty = document.createElement('div');
      empty.className = 'ss-qj-empty';
      empty.textContent = t('quickJumpEmpty');
      list.append(empty);
      lockPanelHeight();
      return;
    }
    rows.slice(0, limit).forEach((row, index) => appendRow(row, index));
    if (contentBusy) appendContentLoading();
    // Freeze the whole palette height on the first page, so loading more rows
    // scrolls inside the list instead of growing the panel.
    lockPanelHeight();
    if (loadingTimer && rows.length > limit) showLoadingRow();
    list.scrollTop = scrollTop;
  }

  function runRow(row) {
    if (!row) return;
    touchMru(row.id);
    if (row.kind === 'content') {
      close();
      Promise.resolve(bridge.openSession(row.sessionId)).catch(() => {});
      return;
    }
    if (row.kind === 'session') {
      close();
      Promise.resolve(bridge.openSession(row.id)).catch(() => {});
      return;
    }
    if (row.kind === 'trash') {
      close();
      void restoreTrashRow(row);
      return;
    }
    if (row.kind === 'plugin') {
      openPluginTarget(bridge, row.panelId, close, (target) => openPanelTab('panels', { panelQuery: target }));
      return;
    }
    if (row.kind === 'setting') {
      close();
      try {
        if (typeof bridge.openSettingsSection === 'function') bridge.openSettingsSection(row.sectionId);
      } catch {
        /* ignore */
      }
      return;
    }
    row.run();
  }

  function move(delta) {
    const visibleCount = Math.min(limit, rows.length);
    if (visibleCount === 0) return;
    active = (active + delta + visibleCount) % visibleCount;
    paint();
    const current = list && list.children[active];
    if (current && typeof current.scrollIntoView === 'function') current.scrollIntoView({ block: 'nearest' });
  }

  function onKeyDown(event) {
    if (!root || confirmOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      move(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      move(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      runRow(rows[active]);
    }
  }

  function onInput() {
    active = 0;
    limit = PAGE;
    if (panelEl) panelEl.style.height = '';
    const value = input ? input.value : '';
    scheduleContentSearch(value);
    rows = filterRows(value);
    paint();
  }

  async function reload(force) {
    let boot = null;
    try {
      boot = await loadBootstrap(bridge, { force });
    } catch {
      boot = null;
    }
    const workspaceList = Array.isArray(boot?.workspaces) ? boot.workspaces : [];
    const sessionList = [];
    for (const workspace of workspaceList) {
      for (const session of workspace?.sessions ?? []) {
        if (!session?.id) continue;
        sessionList.push({
          kind: 'session',
          id: session.id,
          title: String(session.title || session.id),
          workspaceId: String(workspace.id ?? ''),
          workspaceTitle: String(workspace.title || workspace.path || workspace.id || ''),
          updatedAt: Number(session.updatedAt) || 0,
          running: session.running === true,
          archived: session.archived === true,
          origin: String(session.origin || ''),
          parentSession: String(session.parentSession || ''),
        });
      }
    }
    sessionList.sort((left, right) => right.updatedAt - left.updatedAt);
    const trashList = (Array.isArray(boot?.trash) ? boot.trash : [])
      .map((entry) => ({
        kind: 'trash',
        id: String(entry?.sessionId ?? ''),
        title: String(entry?.title || entry?.sessionId || ''),
        workspaceTitle: String(entry?.workspaceTitle || ''),
        deletedAt: Number(entry?.deletedAt) || 0,
      }))
      .filter((row) => row.id !== '');
    let pluginList = [];
    try {
      const panels = typeof bridge?.listPanels === 'function' ? bridge.listPanels() : [];
      pluginList = (panels ?? [])
        .filter((panel) => panel && panel.id && panel.id !== PANEL_ID)
        .map((panel) => ({
          kind: 'plugin',
          id: `plugin:${panel.id}`,
          title: String(panel.label || panel.id),
          panelId: String(panel.id ?? ''),
          registrant: String(panel.registrant || ''),
        }))
        .sort((left, right) => left.registrant.localeCompare(right.registrant) || left.title.localeCompare(right.title));
    } catch {
      pluginList = [];
    }
    dataDir = String(boot?.paths?.dataDir ?? '');
    let sectionList = [];
    try {
      const sections = typeof bridge?.listSettingsSections === 'function' ? bridge.listSettingsSections() : [];
      sectionList = (Array.isArray(sections) ? sections : [])
        .filter((section) => section && section.id)
        .map((section) => ({
          kind: 'setting',
          id: `setting:${section.id}`,
          title: String(section.label || section.id),
          sectionId: String(section.id),
        }));
    } catch {
      sectionList = [];
    }
    workspaces = workspaceList;
    sessions = sessionList;
    trashes = trashList;
    plugins = pluginList;
    settingsSections = sectionList;
    actions = buildActions();
    if (input) {
      scheduleContentSearch(input.value);
      rows = filterRows(input.value);
      paint();
    }
  }

  async function open() {
    if (root) {
      close();
      return;
    }
    if (contentTimer) clearTimeout(contentTimer);
    contentTimer = null;
    contentSeq += 1;
    contentRows = [];
    contentBusy = false;
    contentScanned = 0;
    contentQuery = '';
    const overlay = document.createElement('div');
    overlay.className = 'ss-qj-overlay';
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) close();
    });
    const panel = document.createElement('div');
    panel.className = 'ss-qj-panel';
    panelEl = panel;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', t('quickJumpTitle'));
    const head = document.createElement('div');
    head.className = 'ss-qj-head';
    head.textContent = t('quickJumpTitle');
    const field = document.createElement('input');
    field.className = 'ss-qj-input';
    field.type = 'text';
    field.placeholder = t('quickJumpPlaceholder');
    field.setAttribute('autocomplete', 'off');
    field.setAttribute('spellcheck', 'false');
    const hint = document.createElement('div');
    hint.className = 'ss-qj-hint';
    const currentKeys = typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : [];
    const hintParts = String(t('quickJumpHint')).split(/\s*·\s*/).filter(Boolean);
    const hintActions = document.createElement('div');
    hintActions.className = 'ss-qj-hintactions';
    for (const part of hintParts) {
      const segment = document.createElement('span');
      segment.textContent = part;
      hintActions.append(segment);
    }
    const keySegment = document.createElement('span');
    keySegment.className = 'ss-qj-keys';
    keySegment.title = t('quickJumpKeysHint');
    keySegment.textContent = Array.isArray(currentKeys) && currentKeys.length > 0
      ? formatShortcutKeys(currentKeys)
      : t('quickJumpKeysHint');
    hint.append(hintActions, keySegment);
    const container = document.createElement('div');
    container.className = 'ss-qj-list';
    container.setAttribute('role', 'listbox');
    const chips = document.createElement('div');
    chips.className = 'ss-qj-chips';
    chips.setAttribute('role', 'tablist');
    input = field;
    list = container;
    chipsEl = chips;
    chip = 'all';
    limit = PAGE;
    active = 0;
    renderChips();
    panel.append(head, field, chips, container, hint);
    overlay.append(panel);
    root = overlay;
    document.body.append(overlay);
    document.addEventListener('keydown', onKeyDown, true);
    field.addEventListener('input', onInput);
    container.addEventListener('scroll', onScroll);
    container.addEventListener('wheel', onWheel, { passive: false });
    field.focus();
    await reload(false);
    setTimeout(() => {
      lockPanelHeight();
    }, 0);
  }

  function toggle() {
    void open();
  }

  return { open, close, toggle };
}

function notifyHelpPlatform() {
  try {
    const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    const electron =
      /electron/i.test(ua) ||
      (typeof process !== 'undefined' && process.versions && process.versions.electron);
    if (electron) return /mac/i.test(ua) ? 'mac' : 'win';
  } catch (error) {
    /* fall through to web */
  }
  return 'web';
}

function copyPlainText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => false,
      );
    }
  } catch (error) {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'readonly');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return Promise.resolve(ok === true);
  } catch (error) {
    return Promise.resolve(false);
  }
}

/**
 * Anchored help popover used by the notification permission strip. It is built
 * with plain DOM on purpose: the plugin bundle has no react-dom, and the card
 * must escape the panel's overflow clipping (position: fixed on body).
 */
function openNotifyHelpCard(options) {
  const { anchor, title, steps, actions, closeLabel, onClose } = options;
  const root = document.createElement('div');
  root.className = 'ss-helpcard';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', title);
  const heading = document.createElement('h5');
  heading.textContent = title;
  root.appendChild(heading);
  const list = document.createElement('div');
  list.className = 'ss-helpsteps';
  steps.forEach((step, index) => {
    const item = document.createElement('div');
    item.className = 'ss-helpstep';
    const num = document.createElement('span');
    num.className = 'ss-helpnum';
    num.textContent = String(index + 1);
    const text = document.createElement('span');
    text.textContent = step;
    item.appendChild(num);
    item.appendChild(text);
    list.appendChild(item);
  });
  root.appendChild(list);
  const tail = document.createElement('span');
  tail.className = 'ss-helptail';
  root.appendChild(tail);
  const foot = document.createElement('div');
  foot.className = 'ss-helpactions';
  actions.forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ss-btn' + (action.primary ? '' : ' quiet');
    button.textContent = action.label;
    button.addEventListener('click', () => action.onClick());
    foot.appendChild(button);
  });
  root.appendChild(foot);
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'ss-helpclose';
  closeButton.setAttribute('aria-label', closeLabel || title);
  closeButton.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
  closeButton.addEventListener('click', () => close(true));
  root.appendChild(closeButton);
  document.body.appendChild(root);

  let disposed = false;
  const place = () => {
    if (disposed || !document.body.contains(anchor) || !document.body.contains(root)) return;
    const gap = 8;
    const margin = 8;
    const rect = anchor.getBoundingClientRect();
    const width = root.offsetWidth || 300;
    const height = root.offsetHeight || 160;
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(margin, Math.min(centerX - width / 2, window.innerWidth - width - margin));
    const above = rect.top - gap - height >= margin;
    const top = above ? rect.top - gap - height : rect.bottom + gap;
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
    root.classList.toggle('below', !above);
    const tailX = Math.max(14, Math.min(centerX - left - 5, width - 24));
    tail.style.left = `${Math.round(tailX)}px`;
  };
  place();

  const onResize = () => place();
  const onScroll = () => place();
  const onPointer = (event) => {
    if (disposed) return;
    if (root.contains(event.target) || anchor.contains(event.target)) return;
    close(true);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(true);
    }
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, true);
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey, true);

  function close(notify) {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    try {
      anchor.focus();
    } catch (error) {
      /* ignore */
    }
    if (notify === true && typeof onClose === 'function') onClose();
  }

  const first = foot.querySelector('button');
  if (first) first.focus();
  return { close, reposition: place };
}

function AutoCleanDialog(props) {
  const {
    t,
    draft,
    workspaces,
    candidates,
    selected,
    blankCount,
    busy,
    result,
    onToggle,
    onToggleAll,
    onPatch,
    onRun,
    onClose,
    onCleanBlank,
  } = props;
  const cancelRef = React.useRef(null);
  React.useEffect(() => {
    if (cancelRef.current && typeof cancelRef.current.focus === 'function') cancelRef.current.focus();
  }, []);
  React.useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose, busy]);

  const selectedCount = candidates.filter((item) => selected.has(item.id)).length;
  const selectedSize = candidates.reduce(
    (sum, item) => (selected.has(item.id) ? sum + (Number(item.sizeBytes) || 0) : sum),
    0,
  );
  const allSelected = candidates.length > 0 && candidates.every((item) => selected.has(item.id));
  const [excludeOpen, setExcludeOpen] = React.useState(true);
  const excludedCount = draft.excludedWorkspaces.length;
  const excludedNames = workspaces
    .filter((workspace) => draft.excludedWorkspaces.includes(workspace.id))
    .map((workspace) => workspace.label);
  const setAllExcluded = (value) => {
    onPatch({ excludedWorkspaces: value ? workspaces.map((workspace) => workspace.id) : [] });
  };

  const [summaryTip, setSummaryTip] = React.useState(null);
  const summaryTipTimerRef = React.useRef(0);
  const summaryRef = React.useRef(null);
  const clearSummaryTip = () => {
    if (summaryTipTimerRef.current) {
      clearTimeout(summaryTipTimerRef.current);
      summaryTipTimerRef.current = 0;
    }
    setSummaryTip(null);
  };
  const showSummaryTipSoon = () => {
    if (summaryTipTimerRef.current) clearTimeout(summaryTipTimerRef.current);
    summaryTipTimerRef.current = setTimeout(() => {
      const el = summaryRef.current;
      if (!el || typeof window === 'undefined') return;
      const rect = el.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 24);
      const center = rect.left + rect.width / 2;
      const centered = center - width / 2;
      const left = Math.max(12, Math.min(centered, window.innerWidth - width - 12));
      const tailLeft = Math.max(14, Math.min(center - left, width - 14));
      const below = rect.top < 220;
      setSummaryTip({ left, top: below ? rect.bottom + 8 : rect.top - 8, below, width, tailLeft });
    }, 260);
  };
  React.useEffect(() => {
    if (!draft.enabled) clearSummaryTip();
  }, [draft.enabled]);
  React.useEffect(() => {
    if (!summaryTip) return undefined;
    const hide = () => clearSummaryTip();
    const onKey = (event) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [summaryTip]);
  React.useEffect(() => () => {
    if (summaryTipTimerRef.current) clearTimeout(summaryTipTimerRef.current);
  }, []);

  const rowLabel = (title, hint, strong) =>
    React.createElement(
      'span',
      { className: 'ss-acrowlabel' + (strong ? ' ss-acrowlabel-strong' : '') },
      title,
      hint ? React.createElement('small', null, hint) : null,
    );
  const numInput = (value, onChange, max, step) => {
    const safeMax = Number.isFinite(max) ? max : 3650;
    const safeStep = Number.isFinite(step) ? step : 1;
    const bump = (delta) => {
      const next = (Number(value) || 0) + delta;
      onChange(Math.max(0, Math.min(safeMax, next)));
    };
    return React.createElement(
      'span',
      { className: 'ss-acnumwrap' },
      React.createElement('input', {
        className: 'ss-acnuminput',
        type: 'number',
        min: 0,
        max: safeMax,
        step: safeStep,
        value: Number.isFinite(value) ? value : 0,
        onChange: (event) => onChange(event.target.value === '' ? 0 : Number(event.target.value)),
      }),
      React.createElement(
        'span',
        { className: 'ss-acarrows' },
        React.createElement('button', {
          type: 'button',
          tabIndex: -1,
          className: 'ss-acarrow ss-acarrowup',
          'aria-label': t('autoCleanIncrease'),
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => bump(safeStep),
        }),
        React.createElement('button', {
          type: 'button',
          tabIndex: -1,
          className: 'ss-acarrow ss-acarrowdown',
          'aria-label': t('autoCleanDecrease'),
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => bump(-safeStep),
        }),
      ),
    );
  };
  const reasonNode = (reason) => {
    let text = t('autoCleanReasonBlank');
    if (reason.kind === 'idle') text = t('autoCleanReasonIdle').replace('{n}', String(reason.days));
    if (reason.kind === 'size') text = t('autoCleanReasonSize').replace('{size}', fmtBytes(reason.sizeBytes));
    return React.createElement('span', { className: 'ss-acreason', key: reason.kind }, text);
  };
  const actionRadio = (id, label) =>
    React.createElement(
      'label',
      { className: 'ss-radio', key: id },
      React.createElement('input', {
        type: 'radio',
        name: 'auto-clean-action',
        checked: draft.action === id,
        onChange: () => onPatch({ action: id }),
      }),
      label,
    );

  const workspaceChecks = workspaces.map((workspace) =>
    React.createElement(
      'label',
      { className: 'ss-acheck', key: workspace.id },
      React.createElement('input', {
        type: 'checkbox',
        checked: draft.excludedWorkspaces.includes(workspace.id),
        onChange: (event) => {
          const set = new Set(draft.excludedWorkspaces);
          if (event.target.checked) set.add(workspace.id);
          else set.delete(workspace.id);
          onPatch({ excludedWorkspaces: [...set] });
        },
      }),
      workspace.label,
    ),
  );

  const ruleCell = (title, hint, control) =>
    React.createElement(
      'div',
      { className: 'ss-ac-rule' },
      React.createElement(
        'div',
        { className: 'ss-ac-rule-row' },
        React.createElement(
          'div',
          { className: 'ss-ac-ruletext' },
          React.createElement('div', { className: 'ss-ac-rulelbl' }, title),
          hint ? React.createElement('div', { className: 'ss-ac-rulehint' }, hint) : null,
        ),
        React.createElement('div', { className: 'ss-ac-rulectl' }, control),
      ),
    );

  const rules = React.createElement(
    'section',
    { className: 'ss-autocleancard ss-autocleancardrules' + (draft.enabled ? '' : ' is-off') },
    React.createElement(
      'div',
      { className: 'ss-ac-master' },
      React.createElement('span', { className: 'ss-ac-masterlabel' }, t('autoCleanMaster')),
      React.createElement(Switch, {
        checked: draft.enabled,
        label: t('autoCleanMaster'),
        onChange: (value) => onPatch({ enabled: value }),
      }),
    ),
    React.createElement(
      'div',
      { className: 'ss-ac-masterhint', 'aria-live': 'polite' },
      draft.enabled ? t('autoCleanHintOn') : t('autoCleanHintOff'),
    ),
    React.createElement('div', { className: 'ss-ac-divider', 'aria-hidden': true }),
    React.createElement(
      'div',
      { className: 'ss-ac-rulegrid', inert: draft.enabled ? undefined : '' },
      ruleCell(
        t('autoCleanIdleLabel'),
        t('autoCleanIdleHint'),
        React.createElement(
          'span',
          { className: 'ss-acnum' },
          numInput(draft.idleDays, (value) => onPatch({ idleDays: value }), 3650, 1),
          React.createElement('span', { className: 'ss-acnumunit' }, t('autoCleanDaysUnit')),
        ),
      ),
      ruleCell(
        t('autoCleanBlankLabel'),
        t('autoCleanBlankHint'),
        React.createElement(Switch, {
          checked: draft.includeBlank,
          label: t('autoCleanBlankLabel'),
          onChange: (value) => onPatch({ includeBlank: value }),
        }),
      ),
      ruleCell(
        t('autoCleanSizeLabel'),
        t('autoCleanSizeHint'),
        React.createElement(
          'span',
          { className: 'ss-acnum' },
          numInput(draft.sizeMb, (value) => onPatch({ sizeMb: value }), 102400, 10),
          React.createElement('span', { className: 'ss-acnumunit' }, t('autoCleanSizeUnit')),
        ),
      ),
      ruleCell(
        t('autoCleanActionLabel'),
        null,
        React.createElement(
          'div',
          { className: 'ss-radios ss-radios-inline', role: 'radiogroup', 'aria-label': t('autoCleanActionLabel') },
          actionRadio('archive', t('autoCleanArchive')),
          actionRadio('trash', t('autoCleanTrash')),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-ac-rule ss-ac-rulespan' },
        React.createElement(
          'div',
          { className: 'ss-ac-rule-row' },
          React.createElement(
            'div',
            { className: 'ss-ac-exclheadtext' },
            React.createElement('div', { className: 'ss-ac-rulelbl' }, t('autoCleanExcludeLabel')),
            React.createElement(
              'div',
              { className: 'ss-ac-rulehint' },
              t('autoCleanExcludeCount')
                .replace('{n}', String(excludedCount))
                .replace('{total}', String(workspaces.length)),
            ),
          ),
          React.createElement(
            'div',
            { className: 'ss-ac-rule-actions' },
            excludeOpen
              ? React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-ac-linkbtn',
                    onClick: () => setAllExcluded(excludedCount < workspaces.length),
                  },
                  excludedCount >= workspaces.length && workspaces.length > 0
                    ? t('autoCleanClear')
                    : t('autoCleanSelectAll'),
                )
              : null,
            React.createElement(
              'button',
              { type: 'button', className: 'ss-btn tiny quiet', onClick: () => setExcludeOpen((value) => !value) },
              excludeOpen ? t('autoCleanCollapse') : t('autoCleanExpand'),
            ),
          ),
        ),
        workspaces.length > 0
          ? React.createElement(
              'div',
              { className: 'ss-ac-exclwrap' + (excludeOpen ? ' is-open' : '') },
              React.createElement(
                'div',
                { className: 'ss-ac-exclinner' },
                React.createElement(
                  'div',
                  { className: 'ss-ac-excllist' },
                  React.createElement('div', { className: 'ss-acchecks' }, workspaceChecks),
                ),
              ),
            )
          : null,
      ),
    ),
  );

  const conditionParts = [];
  if (draft.idleDays > 0) conditionParts.push(t('autoCleanCondIdle').replace('{n}', String(draft.idleDays)));
  if (draft.sizeMb > 0) conditionParts.push(t('autoCleanCondSize').replace('{n}', String(draft.sizeMb)));
  if (draft.includeBlank) conditionParts.push(t('autoCleanCondBlank'));
  const conditionsText =
    conditionParts.length > 0 ? conditionParts.join(t('autoCleanListSeparator')) : t('autoCleanCondNone');
  const actionText = t(draft.action === 'archive' ? 'autoCleanArchive' : 'autoCleanTrash');
  const excludeAllText =
    excludedCount > 0 ? excludedNames.join(t('autoCleanListSeparator')) : t('autoCleanExcludeNone');
  const excludeText =
    excludedCount > 3
      ? `${excludedNames.slice(0, 3).join(t('autoCleanListSeparator'))} ${t('autoCleanExcludeMore')
          .replace('{n}', String(excludedCount))
          .replace('{rest}', String(excludedCount - 3))}`
      : excludeAllText;
  const ruleSummaryText = t('autoCleanRuleSummary')
    .replace('{conditions}', conditionsText)
    .replace('{action}', actionText)
    .replace('{exclude}', excludeAllText);
  const summarySegments = t('autoCleanRuleSummary').split(/\{(?:conditions|action|exclude)\}/);
  const summaryLabel = (text) =>
    text ? React.createElement('span', { className: 'ss-ac-rslabel' }, text) : null;
  const summaryValue = (text) =>
    React.createElement('span', { className: 'ss-ac-rsval' }, text);
  const ruleSummary = React.createElement(
    'div',
    {
      className: 'ss-ac-rule-summary' + (draft.enabled ? '' : ' is-off'),
      ref: summaryRef,
      tabIndex: draft.enabled ? 0 : -1,
      'aria-label': ruleSummaryText,
      onMouseEnter: draft.enabled ? showSummaryTipSoon : undefined,
      onMouseLeave: draft.enabled ? clearSummaryTip : undefined,
      onFocus: draft.enabled ? showSummaryTipSoon : undefined,
      onBlur: draft.enabled ? clearSummaryTip : undefined,
    },
    summaryLabel(summarySegments[0]),
    summaryValue(conditionsText),
    summaryLabel(summarySegments[1]),
    summaryValue(actionText),
    summaryLabel(summarySegments[2]),
    summaryValue(excludeText),
    summaryLabel(summarySegments[3]),
  );
  const summaryTipRows = [
    { label: t('autoCleanTipConditions'), value: conditionsText },
    { label: t('autoCleanTipAction'), value: actionText },
    { label: t('autoCleanTipExclude'), value: excludeAllText },
  ];
  const summaryTipNode = summaryTip
    ? React.createElement(
        'div',
        {
          className: 'ss-ac-summarytip' + (summaryTip.below ? ' below' : ''),
          role: 'tooltip',
          style: {
            left: summaryTip.left,
            top: summaryTip.top,
            width: summaryTip.width,
            transform: summaryTip.below ? 'none' : 'translateY(-100%)',
          },
        },
        summaryTipRows.map((row) =>
          React.createElement(
            'div',
            { className: 'ss-ac-tiprow', key: row.label },
            React.createElement('span', { className: 'ss-ac-tiplane' }, row.label),
            React.createElement('span', { className: 'ss-ac-tipvalue' }, row.value),
          ),
        ),
        React.createElement('span', {
          className: 'ss-ac-summarytip-tail',
          style: { left: summaryTip.tailLeft },
        }),
      )
    : null;

  const candidatesSize = candidates.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
  const scope = props.scope || { scanned: 0, running: 0, archived: 0, pinned: 0, current: 0, workspace: 0 };
  const excludedParts = [];
  if (scope.running > 0) excludedParts.push(t('autoCleanExcludeRunning').replace('{n}', String(scope.running)));
  if (scope.archived > 0) excludedParts.push(t('autoCleanExcludeArchived').replace('{n}', String(scope.archived)));
  if (scope.pinned > 0) excludedParts.push(t('autoCleanExcludePinned').replace('{n}', String(scope.pinned)));
  if (scope.current > 0) excludedParts.push(t('autoCleanExcludeCurrent').replace('{n}', String(scope.current)));
  const scannedText = t('autoCleanScanned').replace('{n}', String(Number(scope.scanned) || 0));
  const idleText = draft.idleDays > 0 ? `${draft.idleDays} ${t('autoCleanDaysUnit')}` : '—';
  const sizeText = draft.sizeMb > 0 ? `${draft.sizeMb} ${t('autoCleanSizeUnit')}` : '—';
  const blankText = draft.includeBlank ? t('autoCleanBlankIncluded') : t('autoCleanBlankExcluded');
  const emptyHint = t('autoCleanEmptyHint')
    .replace('{days}', idleText)
    .replace('{size}', sizeText)
    .replace('{blank}', blankText);

  const emptyNode = React.createElement(
    'div',
    { className: 'ss-ac-empty' },
    React.createElement(
      'span',
      { className: 'ss-ac-emptyicon' },
      React.createElement(
        'svg',
        {
          width: 22,
          height: 22,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        React.createElement('path', { d: 'M4 13.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5' }),
        React.createElement('path', { d: 'M4 13.5 6.5 5A2 2 0 0 1 8.4 3.5h7.2A2 2 0 0 1 17.5 5L20 13.5' }),
        React.createElement('path', { d: 'M4 13.5h4l1.5 2.5h5L16 13.5h4' }),
      ),
    ),
    React.createElement('span', { className: 'ss-ac-emptytitle' }, t('autoCleanEmptyTitle')),
    React.createElement('span', { className: 'ss-ac-emptyhint' }, emptyHint),
    React.createElement(
      'div',
      { className: 'ss-ac-emptyaction' },
      blankCount > 0 && draft.enabled
        ? React.createElement(
            'button',
            { type: 'button', className: 'ss-btn tiny quiet ss-ac-emptylink', onClick: onCleanBlank },
            `${t('autoCleanOnlyBlank')}（${blankCount}）`,
          )
        : null,
    ),
  );

  const listItems = candidates.map((item) =>
    React.createElement(
      draft.enabled ? 'label' : 'div',
      { className: 'ss-acitem', key: item.id },
      draft.enabled
        ? React.createElement('input', {
            type: 'checkbox',
            checked: selected.has(item.id),
            onChange: () => onToggle(item.id),
          })
        : null,
      React.createElement(
        'span',
        { className: 'ss-acitemmain' },
        React.createElement('span', { className: 'ss-acitemtitle' }, item.title || item.id),
        React.createElement(
          'span',
          { className: 'ss-acitemmeta' },
          React.createElement('span', null, item.workspaceLabel || item.workspaceTitle || ''),
          React.createElement('span', null, fmtBytes(Number(item.sizeBytes) || 0)),
          React.createElement('span', null, fmtWhen(item.updatedAt)),
        ),
      ),
      React.createElement('span', { className: 'ss-acreasons' }, item.reasons.map(reasonNode)),
    ),
  );

  const preview = React.createElement(
    'section',
    { className: 'ss-autocleancard ss-autocleancardpreview' + (draft.enabled ? '' : ' is-off') },
    React.createElement(
      'div',
      { className: 'ss-ac-cardhead' },
      React.createElement('span', { className: 'ss-ac-cardtitle' }, t('autoCleanPreview')),
      React.createElement(
        'span',
        { className: 'ss-ac-summary' },
        `${scannedText} · ${t('autoCleanHit').replace('{n}', String(candidates.length))} · ${fmtBytes(candidatesSize)}`,
      ),
    ),
    excludedParts.length > 0
      ? React.createElement(
          'div',
          { className: 'ss-ac-excluded' },
          t('autoCleanExcludeLine').replace('{items}', excludedParts.join(' / ')),
        )
      : null,
    candidates.length > 0 && draft.enabled
      ? React.createElement(
          'div',
          { className: 'ss-ac-toolbar' },
          React.createElement(
            'button',
            { type: 'button', className: 'ss-btn quiet', onClick: onToggleAll },
            allSelected ? t('autoCleanClear') : t('autoCleanSelectAll'),
          ),
          blankCount > 0
            ? React.createElement(
                'button',
                { type: 'button', className: 'ss-btn quiet', onClick: onCleanBlank },
                `${t('autoCleanOnlyBlank')}（${blankCount}）`,
              )
            : null,
        )
      : null,
    candidates.length > 0
      ? React.createElement(
          React.Fragment,
          null,
          React.createElement('div', { className: 'ss-aclist' }, listItems),
        )
      : emptyNode,
    !draft.enabled && candidates.length > 0
      ? React.createElement('div', { className: 'ss-ac-offhint' }, t('autoCleanOffHint'))
      : null,
  );

  const resultHasErrors = !!(result && result.errors.length > 0);
  const resultNode = result
    ? React.createElement(
        'div',
        { className: 'ss-acresult' },
        React.createElement(
          'div',
          { className: 'ss-acresulthead' },
          React.createElement(
            'span',
            { className: 'ss-acresulticon', 'data-tone': resultHasErrors ? 'error' : 'success' },
            resultHasErrors
              ? React.createElement(AlertIcon, { size: 18 })
              : React.createElement(CheckCircleIcon, { size: 18 }),
          ),
          React.createElement(
            'div',
            null,
            React.createElement('div', { className: 'ss-acresulttitle' }, t('autoCleanResultTitle')),
            React.createElement(
              'div',
              { className: 'ss-acresultline' },
              t('autoCleanResultDone').replace('{n}', String(result.done)),
            ),
          ),
        ),
        resultHasErrors
          ? React.createElement(
              'div',
              { className: 'ss-acresulterrors' },
              React.createElement(
                'div',
                { className: 'ss-acresulterrline' },
                t('autoCleanResultFailed').replace('{n}', String(result.errors.length)),
              ),
              React.createElement(
                'ul',
                null,
                result.errors.slice(0, 8).map((error, index) =>
                  React.createElement(
                    'li',
                    { key: index },
                    `${error.title || error.sessionId || ''}${error.message ? '：' + error.message : ''}`,
                  ),
                ),
              ),
              result.errors.length > 8
                ? React.createElement(
                    'div',
                    { className: 'ss-acresultmore' },
                    t('autoCleanResultMore').replace('{n}', String(result.errors.length - 8)),
                  )
                : null,
            )
          : null,
      )
    : null;

  const foot = result
    ? React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn primary', onClick: onClose },
          t('autoCleanResultClose'),
        ),
      )
    : React.createElement(
        'div',
        { className: 'ss-modalfoot' },
        React.createElement(
          'div',
          { className: 'ss-ac-footleft' },
          draft.enabled
            ? React.createElement(
                'span',
                { className: 'ss-acfootinfo' },
                selectedCount > 0
                  ? t('autoCleanSelected')
                      .replace('{n}', String(selectedCount))
                      .replace('{size}', fmtBytes(selectedSize))
                  : '',
              )
            : React.createElement('span', { className: 'ss-acfootinfo' }, t('autoCleanOffInfo')),
        ),
        draft.enabled
          ? React.createElement(
              React.Fragment,
              null,
              React.createElement(
                'button',
                { type: 'button', className: 'ss-btn', onClick: onClose, ref: cancelRef, disabled: busy },
                t('cancel'),
              ),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-btn primary',
                  disabled: busy || selectedCount === 0,
                  onClick: onRun,
                },
                busy ? t('autoCleanRunning') : t('autoCleanRun'),
              ),
            )
          : React.createElement(
              'button',
              { type: 'button', className: 'ss-btn', onClick: onClose, ref: cancelRef, disabled: busy },
              t('close'),
            ),
      );

  return React.createElement(
    'div',
    {
      className: 'ss-overlay',
      role: 'presentation',
      onMouseDown: (event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      },
    },
    React.createElement(
      'div',
      {
        className: 'ss-modal ss-autocleanmodal' + (result ? ' is-result' : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('autoCleanTitle'),
      },
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-modalclose',
          onClick: onClose,
          disabled: busy,
          'aria-label': t('close'),
        },
        '×',
      ),
      React.createElement('h3', null, t('autoCleanTitle')),
      summaryTipNode,
      React.createElement(
        'div',
        { className: 'ss-autocleanbody' },
        resultNode || React.createElement(React.Fragment, null, rules, ruleSummary, preview),
      ),
      foot,
    ),
  );
}

function MainPanel(props) {
  const { t, bridge, getSessions } = props;
  // 自动整理（P1-1）：默认关闭，打开弹层时按当前规则只读预演，确认后再执行。
  const [autoCleanOpen, setAutoCleanOpen] = React.useState(false);
  const [autoCleanDraft, setAutoCleanDraft] = React.useState(null);
  const [autoCleanSelected, setAutoCleanSelected] = React.useState(() => new Set());
  const [autoCleanBusy, setAutoCleanBusy] = React.useState(false);
  const [autoCleanResult, setAutoCleanResult] = React.useState(null);
  // Paint the last snapshot immediately (stale-while-revalidate) instead of an
  // empty page: bootstrap decodes every session log on the host's first call.
  const [boot, setBoot] = React.useState(() => readBootstrapCache());
  const [loadError, setLoadError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [tab, setTab] = React.useState('sessions');
  const [statsRange, setStatsRange] = React.useState(0);
  const [statsWorkspace, setStatsWorkspace] = React.useState('all');
  const [statsMetric, setStatsMetric] = React.useState('size');
  const [statsOpen, setStatsOpen] = React.useState(false);
  const [statsClosing, setStatsClosing] = React.useState(false);
  const [statsRect, setStatsRect] = React.useState(null);
  const statsBtnRef = React.useRef(null);
  const statsCloseTimerRef = React.useRef(null);
  const [drawerWidth, setDrawerWidth] = React.useState(() => {
    const stored = Number(readUiPrefs().drawerWidth);
    return Number.isFinite(stored) && stored > 0 ? stored : DRAWER_DEFAULT_WIDTH;
  });
  const [drawerTip, setDrawerTip] = React.useState(null);
  const drawerTipTimerRef = React.useRef(null);
  const drawerTipPosRef = React.useRef({ x: 0, y: 0 });
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchClosing, setSearchClosing] = React.useState(false);
  const [searchRect, setSearchRect] = React.useState(null);
  const searchBtnRef = React.useRef(null);
  const searchCloseTimerRef = React.useRef(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchWorkspace, setSearchWorkspace] = React.useState('all');
  const [searchDays, setSearchDays] = React.useState(0);
  const [searchRoles, setSearchRoles] = React.useState('all');
  const [searchBusy, setSearchBusy] = React.useState(false);
  const [searchTouched, setSearchTouched] = React.useState(false);
  const [searchMatches, setSearchMatches] = React.useState([]);
  const [searchScanned, setSearchScanned] = React.useState(0);
  const [searchTruncated, setSearchTruncated] = React.useState(false);
  const searchAbortRef = React.useRef(0);
  const searchSigRef = React.useRef('');
  const [qjKeys, setQjKeys] = React.useState(() => (typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : []));
  React.useEffect(() => {
    if (typeof bridge?.subscribeShortcutKeys !== 'function') return undefined;
    return bridge.subscribeShortcutKeys((keys) => setQjKeys(Array.isArray(keys) ? keys : []));
  }, []);
  React.useEffect(() => {
    const onSwitchTab = (event) => {
      const detail = event && event.detail ? event.detail : {};
      if (typeof detail.tab === 'string') setTab(detail.tab);
      if (typeof detail.query === 'string') setQuery(detail.query);
      if (typeof detail.panelQuery === 'string') setPanelQuery(detail.panelQuery);
      if (typeof bridge?.takePendingTab === 'function') bridge.takePendingTab();
    };
    const onRefresh = () => setReloadKey((key) => key + 1);
    window.addEventListener('dsh-keeper:switch-tab', onSwitchTab);
    window.addEventListener('dsh-keeper:refresh', onRefresh);
    return () => {
      window.removeEventListener('dsh-keeper:switch-tab', onSwitchTab);
      window.removeEventListener('dsh-keeper:refresh', onRefresh);
    };
  }, []);
  React.useEffect(() => {
    const pending = typeof bridge?.takePendingTab === 'function' ? bridge.takePendingTab() : null;
    if (!pending) return;
    if (typeof pending.tab === 'string') setTab(pending.tab);
    if (typeof pending.query === 'string') setQuery(pending.query);
    if (typeof pending.panelQuery === 'string') setPanelQuery(pending.panelQuery);
  }, []);
  const [query, setQuery] = React.useState('');
  const [panelQuery, setPanelQuery] = React.useState('');
  const [scopeFilter, setScopeFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [originFilter, setOriginFilter] = React.useState('all');
  const [copiedId, setCopiedId] = React.useState(null);
  const [othersOpen, setOthersOpen] = React.useState(false);
  const [showBackTop, setShowBackTop] = React.useState(false);
  const rootRef = React.useRef(null);
  const exportAnchorRef = React.useRef(null);
  const panelsListRef = React.useRef(null);
  const paneRef = React.useRef(null);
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
  const [selected, setSelected] = React.useState(() => new Set());
  const [toast, setToast] = React.useState(null);
  // Hovering (or focusing) an undo toast pauses its dismissal timer; moving the
  // pointer away restarts the full 5s window.
  const [toastHovered, setToastHovered] = React.useState(false);
  const [confirm, setConfirm] = React.useState(null);
  const [outcome, setOutcome] = React.useState(null);
  const [tick, setTick] = React.useState(0);
  const [reloadKey, setReloadKey] = React.useState(0);
  const bootJsonRef = React.useRef('');
  const [hidden, setHidden] = React.useState(() => new Set());
  const [inventory, setInventory] = React.useState(null);
  const [pluginUpdates, setPluginUpdates] = React.useState(() => readUpdateCache());
  const [updatesBannerClosed, setUpdatesBannerClosed] = React.useState(false);
  // After checking, temporarily show only plugins with updates; the snapshot
  // restores the user's previous filters when they leave the view.
  const [updatesOnly, setUpdatesOnly] = React.useState(false);
  const updatesOnlySnapshotRef = React.useRef(null);
  const [updatesBusy, setUpdatesBusy] = React.useState(false);
  const [updatesError, setUpdatesError] = React.useState('');
  const [updatingKey, setUpdatingKey] = React.useState('');
  // Which row's "可更新至" tag the pointer is on. While it is on the tag the row
  // tooltip goes silent, so only the tag's own hint is visible.
  const [updateTagHoverKey, setUpdateTagHoverKey] = React.useState('');
  const [pendingEffect, setPendingEffect] = React.useState(null);
  const pendingEffectTimerRef = React.useRef(null);
  React.useEffect(
    () => () => {
      if (pendingEffectTimerRef.current) clearTimeout(pendingEffectTimerRef.current);
      pendingEffectTimerRef.current = null;
    },
    [],
  );
  const [updatePhase, setUpdatePhase] = React.useState(null);
  // Seconds spent in the current update; ticked by the progress poller so the
  // running dialog can show progress instead of a frozen sentence.
  const [updateElapsed, setUpdateElapsed] = React.useState(0);
  const [profileOverrides, setProfileOverrides] = React.useState([]);
  const [expandedPanels, setExpandedPanels] = React.useState(() => new Set());
  // Collapsing keeps the detail block mounted for one short transition so the
  // grid row can animate from 1fr to 0fr before the node is removed.
  const [closingDetails, setClosingDetails] = React.useState(() => new Set());
  const detailTimersRef = React.useRef(new Map());
  const detailNodeRefs = React.useRef(new Map());
  // Sidebar panels that were seen while enabled: when a plugin is disabled at
  // runtime its sidebar registration disappears, so we remember the row and
  // keep offering "Enable" right where the user disabled it.
  const panelMemoryRef = React.useRef(
    new Map(Object.entries((bridge && bridge.panelMemory) || {})),
  );
  const panelMemoryJsonRef = React.useRef('');
  const [translations, setTranslations] = React.useState({});
  const [exportTarget, setExportTarget] = React.useState(null);
  const [exportMerge, setExportMerge] = React.useState(null);
  const [exportFormat, setExportFormat] = React.useState('md');
  const toastTimer = React.useRef(null);
  const [notifyPermission, setNotifyPermission] = React.useState(() => notificationPermission());
  const [notifyHelpOpen, setNotifyHelpOpen] = React.useState(false);
  const notifyHelpAnchorRef = React.useRef(null);
  const [notifyBusy, setNotifyBusy] = React.useState(false);
  const notifyFileRef = React.useRef(null);
  const pendingSoundGroupRef = React.useRef('normal');
  const notifySaveTimerRef = React.useRef(null);
  const [notifyLog, setNotifyLog] = React.useState(() => readNotifyLog());
  const [notifyVisible, setNotifyVisible] = React.useState(30);
  const [notifyCollapsed, setNotifyCollapsed] = React.useState(() => readUiPrefs().notifyCollapsed === true);
  const notifyLogRef = React.useRef(null);
  const notifyActionsRef = React.useRef(null);
  const notifyLogLayoutRef = React.useRef({ firstId: null, scrollHeight: 0 });
  const notifyShown = Math.min(notifyVisible, notifyLog.length);
  const [notifyHint, setNotifyHint] = React.useState(null);
  const notifyHintTimerRef = React.useRef(null);
  const notifyHintKeyRef = React.useRef(0);
  const notifyLoadAtRef = React.useRef(0);

  React.useEffect(() => {
    const onLog = (event) => {
      setNotifyLog(event && Array.isArray(event.detail) ? event.detail : readNotifyLog());
    };
    const onStorage = (event) => {
      if (!event || event.key === NOTIFY_LOG_KEY) setNotifyLog(readNotifyLog());
      if (event && event.key === UI_PREFS_KEY) {
        setNotifyCollapsed(readUiPrefs().notifyCollapsed === true);
      }
    };
    window.addEventListener('dsh-keeper:notify-log', onLog);
    window.addEventListener('storage', onStorage);
    setNotifyLog(readNotifyLog());
    return () => {
      window.removeEventListener('dsh-keeper:notify-log', onLog);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // The permission is granted outside the app (OS settings / site settings), so
  // re-read it whenever the window regains focus or the tab becomes visible.
  React.useEffect(() => {
    const refresh = () => setNotifyPermission(notificationPermission());
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  React.useEffect(() => {
    if (notifyHelpOpen && notifyPermission !== 'denied') setNotifyHelpOpen(false);
  }, [notifyHelpOpen, notifyPermission]);

  React.useEffect(() => {
    if (!notifyHelpOpen) return undefined;
    const anchor = notifyHelpAnchorRef.current;
    if (!anchor) {
      setNotifyHelpOpen(false);
      return undefined;
    }
    const platform = notifyHelpPlatform();
    const steps =
      platform === 'win'
        ? [t('notifyHelpWinStep1'), t('notifyHelpWinStep2'), t('notifyHelpWinStep3')]
        : platform === 'mac'
          ? [t('notifyHelpMacStep1'), t('notifyHelpMacStep2'), t('notifyHelpMacStep3')]
          : [t('notifyHelpWebStep1'), t('notifyHelpWebStep2'), t('notifyHelpWebStep3')];
    const actions = [];
    if (platform === 'win') {
      actions.push({
        label: t('notifyHelpCopyPath'),
        onClick: () => {
          copyPlainText('ms-settings:notifications').then((ok) => {
            if (ok) notifyNote(anchor, t('notifyHelpCopied'));
          });
        },
      });
    }
    actions.push({
      label: t('notifyRecheck'),
      primary: true,
      onClick: () => {
        const next = notificationPermission();
        setNotifyPermission(next);
        if (next === 'granted') {
          notifyNote(anchor, t('notifyPermissionGrantedToast'), 'success');
          help.close();
          setNotifyHelpOpen(false);
        } else {
          notifyNote(anchor, t('notifyRecheckHelp'), 'warning');
        }
      },
    });
    const help = openNotifyHelpCard({
      anchor,
      title: t('notifyHelpTitle'),
      steps,
      actions,
      closeLabel: t('close'),
      onClose: () => setNotifyHelpOpen(false),
    });
    return () => help.close();
  }, [notifyHelpOpen]);

  React.useEffect(() => {
    const el = notifyLogRef.current;
    const prev = notifyLogLayoutRef.current;
    const firstId = notifyLog.length > 0 ? notifyLog[0].id : null;
    if (!el) {
      notifyLogLayoutRef.current = { firstId, scrollHeight: 0 };
      return;
    }
    if (prev.firstId !== null && prev.scrollHeight > 0 && firstId !== prev.firstId && el.scrollTop > 0) {
      el.scrollTop += el.scrollHeight - prev.scrollHeight;
    }
    notifyLogLayoutRef.current = { firstId, scrollHeight: el.scrollHeight };
  }, [notifyLog, notifyVisible]);

  React.useEffect(() => {
    const logEl = notifyLogRef.current;
    const actionsEl = notifyActionsRef.current;
    if (!logEl || !actionsEl) return undefined;
    const sync = () => {
      const row = logEl.querySelector('.ss-notifylogrow');
      if (!row || notifyCollapsed || !row.getClientRects().length) {
        actionsEl.style.paddingRight = '';
        return;
      }
      actionsEl.style.paddingRight = '';
      const delta = actionsEl.getBoundingClientRect().right - row.getBoundingClientRect().right;
      actionsEl.style.paddingRight = delta > 0 ? `${Math.round(delta)}px` : '';
    };
    sync();
    const delays = [0, 60, 180, 400, 800].map((ms) => setTimeout(sync, ms));
    const interval = setInterval(sync, 250);
    const stopInterval = setTimeout(() => clearInterval(interval), 3000);
    let frame = 0;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      frame = window.requestAnimationFrame(sync);
    }
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(sync);
      observer.observe(logEl);
    }
    logEl.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      delays.forEach((id) => clearTimeout(id));
      clearInterval(interval);
      clearTimeout(stopInterval);
      if (frame) window.cancelAnimationFrame(frame);
      if (observer) observer.disconnect();
      logEl.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [notifyLog, notifyVisible, tab, notifyCollapsed]);



  React.useEffect(
    () => () => {
      if (notifyHintTimerRef.current) clearTimeout(notifyHintTimerRef.current);
    },
    [],
  );

  const showNotifyHint = (text) => {
    if (notifyHintTimerRef.current) clearTimeout(notifyHintTimerRef.current);
    notifyHintKeyRef.current += 1;
    setNotifyHint({ text, key: notifyHintKeyRef.current });
    notifyHintTimerRef.current = setTimeout(() => {
      notifyHintTimerRef.current = null;
      setNotifyHint(null);
    }, 1600);
  };

  const loadMoreNotify = () => {
    if (notifyShown >= notifyLog.length) return;
    const now = Date.now();
    if (now - notifyLoadAtRef.current < 250) return;
    notifyLoadAtRef.current = now;
    const next = Math.min(notifyShown + 30, notifyLog.length);
    setNotifyVisible(next);
    showNotifyHint(
      next >= notifyLog.length ? t('notifyLoadedAll') : t('notifyLoadedN').replace('{n}', String(next - notifyShown)),
    );
  };

  const handleNotifyScroll = (event) => {
    const el = event.currentTarget;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadMoreNotify();
  };

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
    const onSettings = (event) => {
      const patch = event && event.detail;
      if (!patch || typeof patch !== 'object') return;
      setBoot((previous) => {
        if (!previous) return previous;
        const state = previous.state ?? {};
        const current = state.settings ?? {};
        const next = { ...current, ...patch };
        if (patch.notifications) {
          next.notifications = { ...(current.notifications ?? {}), ...patch.notifications };
        }
        return { ...previous, state: { ...state, settings: next } };
      });
    };
    window.addEventListener('dsh-keeper:settings', onSettings);
    return () => {
      window.removeEventListener('dsh-keeper:settings', onSettings);
    };
  }, []);

  const refresh = () => setReloadKey((key) => key + 1);

  React.useEffect(() => {
    writeUiPrefs({ sort });
  }, [sort]);

  React.useEffect(() => {
    writeUiPrefs({ visiblePaths: [...visiblePaths] });
  }, [visiblePaths]);

  React.useEffect(() => {
    writeUiPrefs({ collapsedGroups: [...collapsedGroups] });
  }, [collapsedGroups]);

  React.useEffect(() => {
    writeUiPrefs({ sessionStatusFilter });
  }, [sessionStatusFilter]);

  // Live sync: the DSH client already owns the session catalog, so re-running
  // the full bootstrap every 8 seconds is unnecessary. Subscribe to the
  // catalog, patch running/title immediately, and ask the host for the
  // expensive per-session details (size, message count) only for rows that
  // changed. A slow reconcile keeps this correct if an event is ever missed,
  // and deployments without the catalog keep the old visible poll.
  React.useEffect(() => {
    let alive = true;
    let pollTimer = null;
    let loadTimer = null;
    let detailTimer = null;
    let unsubscribe = null;
    let live = false;
    let latestSnapshot = null;
    const detailAt = new Map();
    const detailQueue = new Set();

    const load = async () => {
      try {
        const value = await loadBootstrap(bridge, { force: true });
        if (!alive) return;
        const json = JSON.stringify(value);
        // Only re-render when the snapshot actually changed: an idle page must
        // not repaint on every reconcile tick.
        if (json !== bootJsonRef.current) {
          bootJsonRef.current = json;
          setBoot(value);
          setHidden(new Set(value?.state?.hiddenPanels ?? []));
        }
        setLoadError(null);
        return value;
      } catch (error) {
        if (alive) setLoadError(error?.message || String(error));
        return null;
      }
    };

    const readCatalog = () => {
      try {
        const sessions = typeof getSessions === 'function' ? getSessions() : null;
        const list = sessions && sessions.list;
        if (!list || typeof list.getSnapshot !== 'function' || typeof list.subscribe !== 'function') return null;
        return list;
      } catch (error) {
        return null;
      }
    };

    const applyCatalog = (snapshot) => {
      if (!snapshot || !snapshot.byId) return;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const summary = snapshot.byId[session.id];
            if (!summary) return session;
            const running = Boolean(summary.running);
            const title = typeof summary.title === 'string' && summary.title ? summary.title : session.title;
            if (running === session.running && title === session.title) return session;
            sessionsChanged = true;
            changed = true;
            return { ...session, running, title };
          });
          return sessionsChanged ? { ...workspace, sessions } : workspace;
        });
        return changed ? { ...prev, workspaces } : prev;
      });
    };

    const applyDetails = (rows) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      const byId = new Map();
      for (const row of rows) {
        if (row && typeof row.id === 'string') byId.set(row.id, row);
      }
      if (byId.size === 0) return;
      setBoot((prev) => {
        if (!prev) return prev;
        let changed = false;
        const workspaces = (prev.workspaces || []).map((workspace) => {
          let sessionsChanged = false;
          const sessions = (workspace.sessions || []).map((session) => {
            const detail = byId.get(session.id);
            if (!detail) return session;
            const summary = latestSnapshot && latestSnapshot.byId ? latestSnapshot.byId[session.id] : null;
            sessionsChanged = true;
            changed = true;
            return {
              ...session,
              ...detail,
              running: summary ? Boolean(summary.running) : Boolean(detail.running),
            };
          });
          return sessionsChanged ? { ...workspace, sessions } : workspace;
        });
        if (!changed) return prev;
        const next = { ...prev, workspaces };
        bootJsonRef.current = JSON.stringify(next);
        return next;
      });
    };

    const flushDetails = () => {
      detailTimer = null;
      const ids = [...detailQueue];
      detailQueue.clear();
      if (!alive || ids.length === 0) return;
      void (async () => {
        try {
          const value = await bridge.api('sessionDetails', { sessionIds: ids });
          if (!alive) return;
          applyDetails(value?.sessions ?? []);
          const now = Date.now();
          for (const id of ids) detailAt.set(id, now);
        } catch (error) {
          // Detail refresh is best effort; the reconcile pass retries later.
        }
      })();
    };

    const queueDetail = (id, running) => {
      const now = Date.now();
      const last = detailAt.get(id) || 0;
      // Running sessions change constantly; 15s is enough to keep their size
      // and message count fresh without re-reading a growing log per event.
      if (now - last < (running ? 15000 : 2000)) return;
      detailAt.set(id, now);
      detailQueue.add(id);
      if (!detailTimer) detailTimer = setTimeout(flushDetails, 700);
    };

    const scheduleLoad = () => {
      if (loadTimer) return;
      loadTimer = setTimeout(() => {
        loadTimer = null;
        void load();
      }, 1200);
    };

    const handleCatalog = () => {
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const list = readCatalog();
      if (!list) return;
      const snapshot = list.getSnapshot();
      const previous = latestSnapshot;
      latestSnapshot = snapshot;
      if (!snapshot || !Array.isArray(snapshot.ids) || !snapshot.byId) return;
      if (!previous || !Array.isArray(previous.ids) || !previous.byId) {
        scheduleLoad();
        return;
      }
      const previousIds = new Set(previous.ids);
      const ids = new Set(snapshot.ids);
      let structural = ids.size !== previousIds.size;
      if (!structural) {
        for (const id of ids) {
          if (!previousIds.has(id)) {
            structural = true;
            break;
          }
        }
      }
      // Added/removed sessions need the bootstrap (workspace and trash data);
      // in-place changes are patched from the catalog directly.
      if (structural) {
        scheduleLoad();
        return;
      }
      let rowChanged = false;
      for (const id of ids) {
        const before = previous.byId[id];
        const now = snapshot.byId[id];
        if (!now) continue;
        if (!before || before.running !== now.running) {
          rowChanged = true;
          queueDetail(id, Boolean(now.running));
        } else if (before.updatedAt !== now.updatedAt || before.title !== now.title) {
          queueDetail(id, Boolean(now.running));
        }
      }
      if (rowChanged) applyCatalog(snapshot);
    };

    const startPolling = (interval) => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (!live && tryLive()) startPolling(300000);
        void load();
      }, interval);
    };

    const tryLive = () => {
      const list = readCatalog();
      if (!list) return false;
      try {
        latestSnapshot = list.getSnapshot();
        unsubscribe = list.subscribe(handleCatalog);
      } catch (error) {
        unsubscribe = null;
        return false;
      }
      live = true;
      return true;
    };

    // With a live catalog the fallback poll only reconciles rare drift; without
    // it the plugin keeps the old visible-only poll.
    if (tryLive()) startPolling(300000);
    else startPolling(60000);
    void load();

    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!live) tryLive();
      const list = readCatalog();
      if (list) latestSnapshot = list.getSnapshot();
      void load();
    };
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      alive = false;
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch (error) {
          /* dispose is best effort */
        }
      }
      if (pollTimer) clearInterval(pollTimer);
      if (loadTimer) clearTimeout(loadTimer);
      if (detailTimer) clearTimeout(detailTimer);
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [reloadKey]);

  const notifySettings = normalizeNotifySettings(
    boot && boot.state && boot.state.settings ? boot.state.settings.notifications : null,
  );

  const notifyOpenSession = (sessionId) => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') window.focus();
    } catch (error) {
      /* ignore */
    }
    if (sessionId && bridge && typeof bridge.openSession === 'function') {
      try {
        bridge.openSession(sessionId);
      } catch (error) {
        /* ignore */
      }
    }
  };


  React.useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    const off = bridge.subscribePanels(bump);
    return () => {
      try {
        if (typeof off === 'function') off();
      } catch {
        /* ignore */
      }
    };
  }, []);

  React.useEffect(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (!toast) {
      if (toastHovered) setToastHovered(false);
      return undefined;
    }
    if (toastHovered) return undefined;
    toastTimer.current = setTimeout(() => setToast(null), toast.undoValue ? 5000 : 4200);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [toast, toastHovered]);

  const panels = React.useMemo(() => bridge.listPanels(), [tick]);
  const pluginHasSidebarPanel = (item) => {
    if (!item || !Array.isArray(panels)) return false;
    const keys = [item.moduleName, item.entryId, item.bundle, item.name].filter(Boolean);
    return panels.some((panel) => panel && (keys.includes(panel.registrant) || keys.includes(panel.id)));
  };

  React.useEffect(() => {
    if (tab !== 'panels') return undefined;
    let alive = true;
    const fallback = () => bridge.api('pluginInventory', {});
    bridge
      .api('pluginScopes', {})
      .catch(fallback)
      .then((value) => {
        if (alive) setInventory(value && Array.isArray(value.items) ? value : { supported: false, items: [] });
      })
      .catch(() => {
        if (alive) setInventory({ supported: false, items: [] });
      });
    bridge
      .api('profileOverrides', {})
      .then((value) => {
        if (alive) setProfileOverrides(value && Array.isArray(value.overrides) ? value.overrides : []);
      })
      .catch(() => {
        if (alive) setProfileOverrides([]);
      });
    return () => {
      alive = false;
    };
  }, [tab, reloadKey, tick]);

  // Silent check on entering the plugin tab: coalesced to one per minute. The
  // result is cached so tags survive remounts and can render before this check
  // comes back. Manual checks always refresh.
  React.useEffect(() => {
    if (tab !== 'panels') return undefined;
    if (Date.now() - readLastUpdateCheck() < UPDATE_CHECK_INTERVAL) return undefined;
    let alive = true;
    bridge
      .api('checkPluginUpdates', { refresh: false })
      .then((value) => {
        if (!alive || !value || !Array.isArray(value.items)) return;
        writeLastUpdateCheck(Date.now());
        writeUpdateCache(value);
        setPluginUpdates(value);
        setUpdatesBannerClosed(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab]);

  React.useEffect(() => {
    bridge.applyHide([...hidden], panels);
  }, [hidden, panels, tick]);

  const settings = boot?.state?.settings ?? { deleteMode: 'trash', confirmPurge: true };
  const deleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const rowPreviewPref = settings.rowPreview ?? { enabled: true, delay: 400 };
  const rowPreviewEnabled = rowPreviewPref.enabled !== false;

  const sessions = React.useMemo(() => {
    const out = [];
    for (const workspace of boot?.workspaces ?? []) {
      for (const session of workspace.sessions ?? []) {
        out.push({
          ...session,
          workspaceId: workspace.id,
          workspaceTitle: workspace.title,
          workspacePath: workspace.path,
        });
      }
    }
    return out;
  }, [boot]);

  const stats = computeSessionStats(sessions, {
    range: statsRange,
    workspaceId: statsWorkspace,
    now: Date.now(),
  });

  const statsStatusText = (session) =>
    [
      session.running ? t('running') : '',
      session.archived ? t('archived') : '',
      session.blank ? t('blank') : '',
    ]
      .filter(Boolean)
      .join(' / ') || '—';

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
          statsStatusText(session),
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

  const measureStatsRect = () => {
    const node = paneRef.current;
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
  };

  const openStats = () => {
    if (searchOpen) closeSearch();
    if (statsCloseTimerRef.current) {
      clearTimeout(statsCloseTimerRef.current);
      statsCloseTimerRef.current = null;
    }
    setStatsClosing(false);
    setStatsRect(measureStatsRect());
    setStatsOpen(true);
  };

  const closeStats = () => {
    if (!statsOpen || statsClosing) return;
    setStatsClosing(true);
    const focusButton = () => {
      const node = statsBtnRef.current;
      if (node && typeof node.focus === 'function') {
        node.dataset.tipSilent = 'true';
        node.focus();
        setTimeout(() => {
          delete node.dataset.tipSilent;
        }, 500);
      }
    };
    if (statsCloseTimerRef.current) clearTimeout(statsCloseTimerRef.current);
    statsCloseTimerRef.current = setTimeout(() => {
      statsCloseTimerRef.current = null;
      setStatsOpen(false);
      setStatsClosing(false);
      focusButton();
    }, 240);
  };

  React.useEffect(() => () => {
    if (statsCloseTimerRef.current) clearTimeout(statsCloseTimerRef.current);
  }, []);

  React.useEffect(() => {
    if (!statsOpen) return undefined;
    const onResize = () => setStatsRect(measureStatsRect());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeStats();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [statsOpen]);

  React.useEffect(() => {
    if (statsOpen) closeStats();
  }, [tab]);

  const openSearch = () => {
    if (statsOpen) closeStats();
    if (searchCloseTimerRef.current) {
      clearTimeout(searchCloseTimerRef.current);
      searchCloseTimerRef.current = null;
    }
    setSearchClosing(false);
    setSearchRect(measureStatsRect());
    setSearchOpen(true);
  };

  const closeSearch = () => {
    if (!searchOpen || searchClosing) return;
    setSearchClosing(true);
    const focusButton = () => {
      const node = searchBtnRef.current;
      if (node && typeof node.focus === 'function') {
        node.dataset.tipSilent = 'true';
        node.focus();
        setTimeout(() => {
          delete node.dataset.tipSilent;
        }, 500);
      }
    };
    if (searchCloseTimerRef.current) clearTimeout(searchCloseTimerRef.current);
    searchCloseTimerRef.current = setTimeout(() => {
      searchCloseTimerRef.current = null;
      setSearchOpen(false);
      setSearchClosing(false);
      focusButton();
    }, 240);
  };

  React.useEffect(() => () => {
    if (searchCloseTimerRef.current) clearTimeout(searchCloseTimerRef.current);
  }, []);

  React.useEffect(() => {
    if (!searchOpen) return undefined;
    const onResize = () => setSearchRect(measureStatsRect());
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSearch();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [searchOpen]);

  React.useEffect(() => {
    if (searchOpen) closeSearch();
  }, [tab]);

  React.useEffect(() => {
    if (!searchOpen) return undefined;
    const value = searchQuery.trim();
    if (value.length === 0) {
      searchSigRef.current = '';
      setSearchTouched(false);
      setSearchMatches([]);
      setSearchScanned(0);
      setSearchTruncated(false);
      return undefined;
    }
    if (value.length < 2) return undefined;
    const signature = [value, searchWorkspace, searchDays, searchRoles].join('|');
    if (signature === searchSigRef.current) return undefined;
    if (searchBusy) return undefined;
    const timer = setTimeout(() => {
      void runSearch();
    }, 450);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery, searchWorkspace, searchDays, searchRoles, searchBusy]);

  const runSearch = async () => {
    const value = searchQuery.trim();
    if (!value) return;
    searchSigRef.current = [value, searchWorkspace, searchDays, searchRoles].join('|');
    const run = searchAbortRef.current + 1;
    searchAbortRef.current = run;
    setSearchTouched(true);
    setSearchBusy(true);
    setSearchMatches([]);
    setSearchScanned(0);
    setSearchTruncated(false);
    const ids = sessions
      .filter((session) => session && typeof session.id === 'string')
      .filter((session) => searchWorkspace === 'all' || session.workspaceId === searchWorkspace)
      .filter((session) => {
        if (!searchDays) return true;
        const at = Number(session.updatedAt) || 0;
        return at >= Date.now() - searchDays * 86400000;
      })
      .map((session) => session.id);
    try {
      const result = await bridge.api('searchSessions', { query: value, roles: searchRoles, sessionIds: ids });
      if (run !== searchAbortRef.current) return;
      setSearchMatches(Array.isArray(result?.matches) ? result.matches : []);
      setSearchScanned(Number(result?.scanned) || 0);
      setSearchTruncated(result?.truncated === true);
    } catch {
      if (run !== searchAbortRef.current) return;
      setSearchMatches([]);
      setSearchScanned(0);
      setSearchTruncated(false);
      setToast({ text: t('searchFailed') });
    } finally {
      if (run === searchAbortRef.current) setSearchBusy(false);
    }
  };

  const cancelSearch = () => {
    searchAbortRef.current += 1;
    setSearchBusy(false);
  };

  const searchDrawerWidth = searchRect ? clampDrawerWidth(drawerWidth, searchRect.width) : 0;
  const statsDrawerWidth = statsRect ? clampDrawerWidth(drawerWidth, statsRect.width) : 0;

  const applyDrawerWidth = (width) => {
    const next = Math.max(DRAWER_MIN_WIDTH, Math.round(width));
    if (next === drawerWidth) return;
    setDrawerWidth(next);
    writeUiPrefs({ drawerWidth: next });
  };

  const resetDrawerWidth = () => {
    setDrawerWidth(DRAWER_DEFAULT_WIDTH);
    writeUiPrefs({ drawerWidth: DRAWER_DEFAULT_WIDTH });
  };

  const startDrawerResize = (event, rect) => {
    if (!rect) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = clampDrawerWidth(drawerWidth, rect.width);
    const aside = event.currentTarget.parentElement;
    let live = startWidth;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      /* pointer capture is best effort */
    }
    const move = (moveEvent) => {
      live = clampDrawerWidth(startWidth - (moveEvent.clientX - startX), rect.width);
      if (aside) {
        aside.style.width = live + 'px';
        aside.style.left = rect.left + rect.width - live + 'px';
      }
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      const next = Math.round(live);
      if (next !== drawerWidth) {
        setDrawerWidth(next);
        writeUiPrefs({ drawerWidth: next });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const onDrawerResizeKeyDown = (event, rect) => {
    if (!rect) return;
    const current = clampDrawerWidth(drawerWidth, rect.width);
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(current + 24, rect.width));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(current - 24, rect.width));
    } else if (event.key === 'Home') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(DRAWER_MIN_WIDTH, rect.width));
    } else if (event.key === 'End') {
      event.preventDefault();
      applyDrawerWidth(clampDrawerWidth(DRAWER_MAX_WIDTH, rect.width));
    }
  };

  const hideDrawerTip = () => {
    if (drawerTipTimerRef.current) {
      clearTimeout(drawerTipTimerRef.current);
      drawerTipTimerRef.current = null;
    }
    setDrawerTip(null);
  };

  const showDrawerTip = (event) => {
    drawerTipPosRef.current = { x: event.clientX, y: event.clientY };
    if (drawerTipTimerRef.current) clearTimeout(drawerTipTimerRef.current);
    drawerTipTimerRef.current = setTimeout(() => {
      drawerTipTimerRef.current = null;
      setDrawerTip({ ...drawerTipPosRef.current });
    }, 320);
  };

  const moveDrawerTip = (event) => {
    drawerTipPosRef.current = { x: event.clientX, y: event.clientY };
    if (drawerTip) setDrawerTip({ x: event.clientX, y: event.clientY });
  };

  React.useEffect(() => () => {
    if (drawerTipTimerRef.current) clearTimeout(drawerTipTimerRef.current);
  }, []);

  const searchScrimStyle = searchRect
    ? { top: searchRect.top, left: searchRect.left, width: searchRect.width, height: searchRect.height }
    : null;
  const searchDrawerStyle = searchRect
    ? {
        top: searchRect.top,
        left: searchRect.left + searchRect.width - searchDrawerWidth,
        height: searchRect.height,
        width: searchDrawerWidth,
      }
    : null;

  const searchWorkspaceOptions = (() => {
    const map = new Map();
    for (const session of sessions) {
      const id = session && session.workspaceId;
      if (!id) continue;
      if (!map.has(id)) map.set(id, session.workspaceTitle || id);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  })();

  const searchGroups = (() => {
    if (searchMatches.length === 0) return [];
    const bySession = new Map();
    for (const match of searchMatches) {
      if (!match || typeof match.sessionId !== 'string') continue;
      if (!bySession.has(match.sessionId)) bySession.set(match.sessionId, []);
      bySession.get(match.sessionId).push(match);
    }
    return Array.from(bySession.entries()).map(([sessionId, matches]) => ({
      sessionId,
      matches,
      session: sessions.find((session) => session.id === sessionId) || null,
    }));
  })();

  const searchMetaText = (session, count) => {
    const workspace = session ? session.workspaceTitle || session.workspaceId || '' : '';
    const time = session ? fmtStamp(session.updatedAt) : '';
    return t('searchSessionMeta')
      .replace('{workspace}', workspace)
      .replace('{time}', time)
      .replace('{n}', String(count));
  };

  const highlightSearch = (text, query) => {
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
  };

  const renderSearchBody = () =>
    React.createElement(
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
            searchWorkspaceOptions.map((option) => ({ id: option.id, label: option.title })),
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
                .replace('{m}', String(searchGroups.length)),
            ),
            searchScanned > 0
              ? React.createElement('span', null, t('searchScanned').replace('{n}', String(searchScanned)))
              : null,
            searchTruncated
              ? React.createElement('div', { className: 'ss-searchtruncated' }, t('searchTruncated'))
              : null,
          )
        : null,
      searchTouched && !searchBusy && searchGroups.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-searchgroups' },
            ...searchGroups.map((group) =>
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
                  React.createElement('span', { className: 'meta' }, searchMetaText(group.session, group.matches.length)),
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
      searchTouched && !searchBusy && searchGroups.length === 0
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

  const statsScrimStyle = statsRect
    ? { top: statsRect.top, left: statsRect.left, width: statsRect.width, height: statsRect.height }
    : null;
  const statsDrawerStyle = statsRect
    ? {
        top: statsRect.top,
        left: statsRect.left + statsRect.width - statsDrawerWidth,
        height: statsRect.height,
        width: statsDrawerWidth,
      }
    : null;

  const totalSize = sessions.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
  const runningCount = sessions.filter((session) => session.running).length;

  const trash = boot?.trash ?? [];
  const trashSize = trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);

  const listDeleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const listDeleteLabel = listDeleteMode === 'delete' ? t('deleteSession') : t('moveToTrash');
  const listDeleteHint = listDeleteMode === 'delete' ? t('deleteSessionHint') : t('trashSessionHint');

  // Status filter mirrors the plugin manager: one chip narrows the list without
  // changing which sessions exist, so bulk actions stay scoped to the filter.
  const sessionStatusMatches = (session) => {
    if (sessionStatusFilter === 'all') return true;
    if (sessionStatusFilter === 'running') return session.running === true;
    if (sessionStatusFilter === 'archived') return session.archived === true;
    return session.blank === true;
  };

  const visible = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    const searched = needle
      ? sessions.filter((session) => {
          // Search both the raw workspace title and the localized alias, so
          // typing 默认 works even though the host title is default-workspace.
          const workspaceAlias =
            session.workspaceTitle === 'default-workspace' ? t('defaultWorkspace') : '';
          const haystack =
            `${session.title} ${session.workspaceTitle} ${workspaceAlias} ${session.workspacePath}`.toLowerCase();
          return haystack.includes(needle);
        })
      : sessions.slice();
    const filtered = searched.filter(sessionStatusMatches);
    filtered.sort((a, b) => {
      if (sort === 'size') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      if (sort === 'title') return String(a.title).localeCompare(String(b.title));
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return filtered;
  }, [sessions, query, sort, sessionStatusFilter]);

  const groups = React.useMemo(() => {
    const map = new Map();
    for (const session of visible) {
      const key = session.workspaceId || session.workspaceTitle;
      if (!map.has(key)) {
        map.set(key, {
          id: session.workspaceId,
          title: session.workspaceTitle || t('unknownWorkspace'),
          path: session.workspacePath || '',
          sessions: [],
        });
      }
      map.get(key).sessions.push(session);
    }
    return [...map.values()];
  }, [visible]);

  // Every session, largest log first; the card scrolls once the list outgrows
  // its visible height, so nothing is silently dropped at five items.
  const topSizes = React.useMemo(
    () => sessions.slice().sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0)),
    [sessions],
  );

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectMany = (ids) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
  };

  const unselectMany = (ids) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const groupAllSelected = (group) =>
    group.sessions.length > 0 && group.sessions.every((session) => selected.has(session.id));

  const saveHidden = async (next) => {
    setHidden(next);
    bridge.applyHide([...next], panels);
    try {
      const value = await bridge.api('setHiddenPanels', { hiddenPanels: [...next] });
      setBoot((prev) => (prev ? { ...prev, state: { ...prev.state, hiddenPanels: [...next] } } : prev));
      if (value?.state) setHidden(new Set(value.state.hiddenPanels ?? []));
      showActionNote(null, t('panelsSaved'));
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
      refresh();
    }
  };

  const run = async (work, message) => {
    setBusy(true);
    try {
      const text = await work();
      if (text) setToast({ text });
      refresh();
    } catch (error) {
      setToast({ text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  };

  // 插件页的操作反馈统一走顶部居中的 operation note（与设置页一致）：
  // 顶部正中缓慢下移、停留 3 秒、再淡出，而不是窗口底部的 toast。
  const runNote = async (work) => {
    setBusy(true);
    try {
      const text = await work();
      if (text) showActionNote(null, text);
      refresh();
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    } finally {
      setBusy(false);
    }
  };

  const deleteSessionsFromList = (ids) => {
    const mode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
    const rows = sessions.filter((session) => ids.includes(session.id));
    const size = rows.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
    const workspaceNames = [
      ...new Set(
        rows
          .map((session) => session.workspaceTitle || session.workspaceId || '')
          .filter(Boolean),
      ),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = rows
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((session) => ({
        key: session.id,
        title: session.title || session.id,
        meta: fmtBytes(Number(session.sizeBytes) || 0),
      }));
    const nameById = Object.fromEntries(rows.map((session) => [session.id, session.title || '']));

    if (mode === 'trash') {
      const runTrash = () =>
        run(async () => {
          const result = await bridge.api('deleteSessions', { sessionIds: ids, mode: 'trash' });
          const done = (result?.done ?? []).map((item) => item.sessionId);
          const errors = result?.errors ?? [];
          setSelected(new Set());
          if (errors.length > 0) {
            if (done.length > 0) {
              setToast({
                text: t('movedToTrash').replace('{n}', String(done.length)),
                undoValue: { kind: 'restore', ids: done },
              });
            }
            setOutcome({
              title: t('deleteFailedTitle'),
              icon: AlertIcon,
              body: t('deletePartial')
                .replace('{ok}', String(done.length))
                .replace('{fail}', String(errors.length)),
              details: describeSessionErrors(errors, nameById),
            });
            return '';
          }
          if (done.length === 0) return '';
          setToast({
            text: t('movedToTrash').replace('{n}', String(done.length)),
            undoValue: { kind: 'restore', ids: done },
          });
          return '';
        });
      if (!settings.confirmPurge) {
        void runTrash();
        return;
      }
      setConfirm({
        title: t('confirmTrashTitle'),
        icon: TrashIcon,
        body: t('confirmTrashBody')
          .replace('{n}', String(rows.length || ids.length))
          .replace('{size}', fmtBytes(size)),
        details,
        items,
        confirmLabel: t('moveToTrash'),
        onConfirm: async () => {
          setConfirm(null);
          await runTrash();
        },
      });
      return;
    }

    const runDelete = () =>
      run(async () => {
        const result = await bridge.api('deleteSessionsPermanently', { sessionIds: ids });
        const done = (result?.done ?? []).map((item) => item.sessionId);
        const errors = result?.errors ?? [];
        setSelected(new Set());
        if (errors.length > 0) {
          setOutcome({
            title: t('deleteFailedTitle'),
            icon: AlertIcon,
            body: t('deletePartial')
              .replace('{ok}', String(done.length))
              .replace('{fail}', String(errors.length)),
            details: describeSessionErrors(errors, nameById),
          });
          return '';
        }
        if (done.length === 0) return '';
        return t('deletedMsg').replace('{n}', String(done.length));
      });
    if (!settings.confirmPurge) {
      void runDelete();
      return;
    }
    setConfirm({
      title: t('confirmDeleteTitle'),
      icon: TrashIcon,
      body: t('confirmDeleteBody')
        .replace('{n}', String(rows.length || ids.length))
        .replace('{size}', fmtBytes(size)),
      details,
      items,
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runDelete();
      },
    });
  };

  const archiveSessions = (ids) =>
    run(async () => {
      const result = await bridge.api('archiveSessions', { sessionIds: ids });
      const done = (result?.done ?? []).map((item) => item.sessionId);
      setSelected(new Set());
      if (done.length === 0) return '';
      setToast({
        text: t('archivedMsg').replace('{n}', String(done.length)),
        undoValue: { kind: 'unarchive', ids: done },
      });
      return '';
    });

  const undo = async () => {
    const value = toast?.undoValue;
    if (!value || busy) return;
    setToast(null);
    if (value.kind === 'notify') {
      setBusy(true);
      try {
        await bridge.api('saveSettings', { settings: { notifications: value.settings } });
        setBoot((previous) =>
          previous
            ? {
                ...previous,
                state: {
                  ...previous.state,
                  settings: {
                    ...((previous.state && previous.state.settings) || {}),
                    notifications: value.settings,
                  },
                },
              }
            : previous,
        );
        setToast({ text: t('notifyUndone') });
      } catch (error) {
        setToast({ text: error?.message || String(error) });
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      const method = value.kind === 'unarchive' ? 'unarchiveSessions' : 'restoreSessions';
      const result = await bridge.api(method, { sessionIds: value.ids });
      const done = (result?.done ?? []).length;
      setToast({ text: t('restoredMsg').replace('{n}', String(done)) });
      refresh();
    } catch (error) {
      setToast({ text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  };

  const restoreFromTrash = (ids) => {
    const nameById = Object.fromEntries(
      trash
        .filter((entry) => ids.includes(entry.sessionId))
        .map((entry) => [entry.sessionId, entry.title || '']),
    );
    return run(async () => {
      const result = await bridge.api('restoreSessions', { sessionIds: ids });
      const done = (result?.done ?? []).length;
      const errors = result?.errors ?? [];
      setSelected(new Set());
      if (errors.length > 0) {
        setOutcome({
          title: done > 0 ? t('restorePartialTitle') : t('restoreFailedTitle'),
          icon: AlertIcon,
          body: done > 0 ? t('restorePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)) : t('restoreFailedHint'),
          details: describeSessionErrors(errors, nameById),
        });
        return '';
      }
      setToast({ text: t('restoredMsg').replace('{n}', String(done)) });
      return '';
    });
  };

  const purgeFromTrash = (ids) => {
    const rows = trash.filter((entry) => ids.includes(entry.sessionId));
    const size = rows.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);
    const workspaceNames = [
      ...new Set(rows.map((entry) => entry.workspaceTitle || entry.workspaceId || '').filter(Boolean)),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = rows
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((entry) => ({
        key: entry.sessionId,
        title: entry.title || entry.sessionId,
        meta: fmtBytes(Number(entry.sizeBytes) || 0),
      }));
    const nameById = Object.fromEntries(rows.map((entry) => [entry.sessionId, entry.title || '']));
    const runPurge = () =>
      run(async () => {
        const result = await bridge.api('purgeSessions', { sessionIds: ids });
        const done = (result?.done ?? []).length;
        const errors = result?.errors ?? [];
        setSelected(new Set());
        if (errors.length > 0) {
          setOutcome({
            title: t('purgeFailedTitle'),
            icon: AlertIcon,
            body: t('purgePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)),
            details: describeSessionErrors(errors, nameById),
          });
          return '';
        }
        return t('purgedMsg').replace('{n}', String(done));
      });
    if (!settings.confirmPurge) {
      void runPurge();
      return;
    }
    setConfirm({
      title: t('confirmPurgeTitle'),
      icon: TrashIcon,
      body: t('confirmPurgeBody').replace('{n}', String(rows.length)).replace('{size}', fmtBytes(size)),
      details,
      items,
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runPurge();
      },
    });
  };

  const emptyTrash = () => {
    if (trash.length === 0) return;
    const workspaceNames = [
      ...new Set(trash.map((entry) => entry.workspaceTitle || entry.workspaceId || '').filter(Boolean)),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = trash
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((entry) => ({
        key: entry.sessionId,
        title: entry.title || entry.sessionId,
        meta: fmtBytes(Number(entry.sizeBytes) || 0),
      }));
    const nameById = Object.fromEntries(trash.map((entry) => [entry.sessionId, entry.title || '']));
    const runEmpty = () =>
      run(async () => {
        const result = await bridge.api('emptyTrash', {});
        const done = (result?.done ?? []).length;
        const errors = result?.errors ?? [];
        if (errors.length > 0) {
          setOutcome({
            title: t('purgeFailedTitle'),
            icon: AlertIcon,
            body: t('purgePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)),
            details: describeSessionErrors(errors, nameById),
          });
          return '';
        }
        return t('purgedMsg').replace('{n}', String(done));
      });
    if (!settings.confirmPurge) {
      void runEmpty();
      return;
    }
    setConfirm({
      title: t('confirmEmptyTitle'),
      icon: TrashIcon,
      body: t('confirmEmptyBody').replace('{n}', String(trash.length)).replace('{size}', fmtBytes(trashSize)),
      details,
      items,
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runEmpty();
      },
    });
  };

  const cleanBlank = () =>
    run(async () => {
      const result = await bridge.api('cleanBlankSessions', {});
      const done = (result?.done ?? []).filter((item) => !item.detachedOnly).map((item) => item.sessionId);
      const errors = result?.errors ?? [];
      const nameById = Object.fromEntries(blankSessions.map((session) => [session.id, session.title || '']));
      if (errors.length > 0) {
        setOutcome({
          title: t('deleteFailedTitle'),
          icon: AlertIcon,
          body: t('cleanPartial').replace('{ok}', String(done.length)).replace('{fail}', String(errors.length)),
          details: describeSessionErrors(errors, nameById),
        });
        return '';
      }
      if (done.length === 0) return '';
      setToast({
        text: t('cleanedMsg').replace('{n}', String(done.length)),
        undoValue: { kind: 'restore', ids: done },
      });
      return '';
    });

  const blankSessions = React.useMemo(
    () => sessions.filter((session) => session.blank && !session.archived && !session.running),
    [sessions],
  );

  const askCleanBlank = () => {
    if (blankSessions.length === 0) return;
    const size = blankSessions.reduce((sum, session) => sum + (Number(session.sizeBytes) || 0), 0);
    const workspaceNames = [
      ...new Set(blankSessions.map((session) => session.workspaceTitle || session.workspaceId || '').filter(Boolean)),
    ];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(t('deleteWorkspaces').replace('{names}', workspaceNames.join('、')));
    }
    const items = blankSessions
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((session) => ({
        key: session.id,
        title: session.title || session.id,
        meta: fmtBytes(Number(session.sizeBytes) || 0),
      }));
    if (!settings.confirmPurge) {
      void cleanBlank();
      return;
    }
    setConfirm({
      title: t('cleanBlankConfirmTitle'),
      icon: TrashIcon,
      body: t('cleanBlankConfirmBody')
        .replace('{n}', String(blankSessions.length))
        .replace('{size}', fmtBytes(size)),
      details,
      items,
      onConfirm: async () => {
        setConfirm(null);
        await cleanBlank();
      },
    });
  };

  // ---- 自动整理 ----
  const autoCleanSettings = React.useMemo(
    () => normalizeAutoCleanSettings(settings.autoClean),
    [settings.autoClean],
  );

  const autoCleanWorkspaces = React.useMemo(() => {
    const list = Array.isArray(boot?.workspaces) ? boot.workspaces : [];
    const seen = new Set();
    const out = [];
    const language = String((bridge && bridge.getLocaleId && bridge.getLocaleId()) || '').toLowerCase();
    const chinese = language.indexOf('zh') === 0;
    for (const workspace of list) {
      const id = String(workspace?.id ?? '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const title = String(workspace?.title || id);
      const label = title === 'default-workspace' && chinese ? t('defaultWorkspace') : title;
      out.push({ id, label });
    }
    return out;
  }, [boot, t]);

  const activeSessionId = React.useMemo(() => {
    const snapshot = getSessions && typeof getSessions === 'function' ? getSessions() : null;
    const list = snapshot && typeof snapshot.getSnapshot === 'function' ? snapshot.getSnapshot() : null;
    const byId = list && list.byId ? list.byId : {};
    const found = Object.values(byId).find((row) => row && (row.retainedBy?.mainView ?? 0) > 0);
    return found ? found.id : null;
  }, [sessions, getSessions]);

  const autoCleanScope = React.useMemo(
    () => summarizeAutoCleanScope(sessions, activeSessionId, autoCleanDraft || autoCleanSettings),
    [sessions, activeSessionId, autoCleanDraft, autoCleanSettings],
  );

  // 规则修改即时保存到 host 的 state.json（与设置页一致，跨浏览器生效）。
  const saveAutoClean = async (patch) => {
    try {
      const value = await bridge.api('saveSettings', { settings: { autoClean: patch } });
      if (value?.state?.settings) {
        setBoot((current) => (current ? { ...current, state: value.state } : current));
      }
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    }
  };

  const openAutoClean = () => {
    const normalized = normalizeAutoCleanSettings(settings.autoClean);
    // Excluded workspaces are a per-run choice; every open starts with none checked.
    const next = { ...normalized, excludedWorkspaces: [] };
    const candidates = buildAutoCleanCandidates(sessions, activeSessionId, next);
    setAutoCleanDraft(next);
    setAutoCleanSelected(new Set(candidates.map((item) => item.id)));
    setAutoCleanResult(null);
    setAutoCleanOpen(true);
  };

  const patchAutoClean = (patch) => {
    setAutoCleanDraft((current) => {
      const base = current || normalizeAutoCleanSettings(settings.autoClean);
      const next = {
        ...base,
        ...patch,
        excludedWorkspaces: patch.excludedWorkspaces ? [...patch.excludedWorkspaces] : [...base.excludedWorkspaces],
      };
      const persist = { ...next, excludedWorkspaces: [] };
      void saveAutoClean(persist);
      return next;
    });
  };

  const autoCleanPreview = autoCleanDraft
    ? buildAutoCleanCandidates(sessions, activeSessionId, autoCleanDraft)
    : [];
  const autoCleanBadgeCount = autoCleanSettings.enabled
    ? buildAutoCleanCandidates(sessions, activeSessionId, autoCleanSettings).length
    : 0;

  const toggleAutoCleanItem = (id) => {
    setAutoCleanSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllAutoClean = () => {
    const all = autoCleanPreview.length > 0 && autoCleanPreview.every((item) => autoCleanSelected.has(item.id));
    setAutoCleanSelected(all ? new Set() : new Set(autoCleanPreview.map((item) => item.id)));
  };

  const runAutoClean = async () => {
    if (autoCleanBusy || autoCleanSelected.size === 0) return;
    if (!autoCleanDraft || !autoCleanDraft.enabled) return;
    const rows = autoCleanPreview.filter((item) => autoCleanSelected.has(item.id));
    const mode = autoCleanDraft?.action === 'trash' ? 'trash' : 'archive';
    if (rows.length > 100) {
      showActionNote(null, t('autoCleanTooMany'), true);
      return;
    }
    setAutoCleanBusy(true);
    try {
      const value = await bridge.api('deleteSessions', { sessionIds: rows.map((row) => row.id), mode });
      const doneRows = Array.isArray(value?.done) ? value.done : [];
      const done = doneRows.length;
      const errors = (Array.isArray(value?.errors) ? value.errors : []).map((error) => {
        const row = rows.find((item) => item.id === error.sessionId);
        return { ...error, title: row ? row.title : '' };
      });
      setAutoCleanResult({ done, errors });
      const message = done > 0
        ? t(mode === 'trash' ? 'autoCleanDoneTrashed' : 'autoCleanDoneArchived').replace('{n}', String(done))
        : t('autoCleanFailed');
      notifyNote(null, message, errors.length > 0 ? (done > 0 ? 'warning' : 'error') : 'success');
      if (notifySettings.recordEnabled !== false) {
        const summary = [
          done > 0 ? message : '',
          errors.length > 0 ? t('autoCleanResultFailed').replace('{n}', String(errors.length)) : '',
        ].filter(Boolean).join(' · ');
        appendNotifyLog(
          {
            id: 'cleanup-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
            kind: 'cleanup',
            sessionId: null,
            workspaceId: null,
            workspace: '',
            title: t('autoCleanTitle'),
            summary: summary || t('autoCleanFailed'),
            at: Date.now(),
            read: true,
            muted: false,
          },
          notifySettings.historyDays,
        );
        setNotifyLog(readNotifyLog());
      }
      refresh();
    } catch (error) {
      showActionNote(null, error?.message || String(error), true);
    } finally {
      setAutoCleanBusy(false);
    }
  };

  const groupKeyOf = (group) => String(group.id || group.title || '');
  // The built-in default workspace is titled "default-workspace" by the host;
  // in the Chinese UI show its localized name and keep the raw title on hover.
  const isChineseUi = () => {
    const language = String((bridge && bridge.getLocaleId && bridge.getLocaleId()) || '').toLowerCase();
    return language.indexOf('zh') === 0;
  };
  const workspaceDisplayName = (group) => {
    const title = String((group && group.title) || '');
    if (title === 'default-workspace' && isChineseUi()) return t('defaultWorkspace');
    return title;
  };

  const toggleGroupPath = (key) => {
    setVisiblePaths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const GROUP_ANIM_MS = 280;
  const clearGroupTimer = (key) => {
    const timer = groupTimersRef.current.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      groupTimersRef.current.delete(key);
    }
  };
  const finishGroupClose = (key) => {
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
  const openGroupBody = (key) => {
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
      groupTimersRef.current.set(key, setTimeout(() => {
        groupTimersRef.current.delete(key);
        if (groupNodeRefs.current.get(key) === node && node.style) node.style.height = '';
      }, GROUP_ANIM_MS + 400));
    }
  };
  const closeGroupBody = (key) => {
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
  const toggleGroupCollapsed = (key) => {
    if (collapsedGroups.has(key) || closingGroups.has(key)) {
      openGroupBody(key);
      return;
    }
    closeGroupBody(key);
  };

  const openWorkspacePath = async (workspacePath) => {
    try {
      await bridge.api('openWorkspacePath', { path: workspacePath });
    } catch (error) {
      const message = error?.message || String(error);
      setToast({ text: /Unknown method|NOT_FOUND/i.test(message) ? t('openPathRestart') : message });
    }
  };

  const openSessionSafe = async (sessionId) => {
    hideRowPreview();
    const opened = await bridge.openSession(sessionId);
    if (!opened) setToast({ text: t('openSessionFailed') });
  };

  const EXPORT_FORMATS = [
    { id: 'md', labelKey: 'exportFormatMd', hintKey: 'exportFormatMdHint' },
    { id: 'txt', labelKey: 'exportFormatTxt', hintKey: 'exportFormatTxtHint' },
    { id: 'html', labelKey: 'exportFormatHtml', hintKey: 'exportFormatHtmlHint' },
    { id: 'jsonl', labelKey: 'exportFormatJsonl', hintKey: 'exportFormatJsonlHint' },
    { id: 'zstd', labelKey: 'exportFormatZstd', hintKey: 'exportFormatZstdHint' },
  ];
  const MERGE_EXPORT_FORMATS = ['md', 'txt', 'jsonl'];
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

  const openSettings = () => {
    /* The settings modal is owned by the host shell. The bridge resolves the
       owner store first and falls back to the host's own trigger button; only
       when both are unavailable do we point at the page instead. */
    if (bridge && typeof bridge.openSettings === 'function' && bridge.openSettings()) return;
    setToast({ text: t('settingsHint') });
  };

  const workspaceIds = (workspace) => (workspace.sessions ?? []).map((session) => session.id);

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
                  onClick: () => run(async () => {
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

  const renderSessionsTab = () =>
    React.createElement(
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

  const renderTrashTab = () =>
    React.createElement(
      'div',
      null,
      trash.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-toolbar' },
            React.createElement('span', { className: 'ss-kpis' }, t('total').replace('{n}', String(trash.length)).replace('{size}', fmtBytes(trashSize))),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-chip',
                onClick: () => {
                  const allSelected = trash.every((entry) => selected.has(entry.sessionId));
                  const next = new Set(selected);
                  trash.forEach((entry) => {
                    if (allSelected) next.delete(entry.sessionId);
                    else next.add(entry.sessionId);
                  });
                  setSelected(next);
                },
              },
              trash.every((entry) => selected.has(entry.sessionId)) ? t('clearAll') : t('selectAll'),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-btn danger',
                disabled: busy,
                onClick: emptyTrash,
                style: { marginLeft: 'auto' },
              },
              t('emptyTrash'),
            ),
          )
        : null,
      React.createElement('div', { className: 'ss-hint', style: { marginBottom: 12 } }, t('trashHint')),
      trash.length === 0
        ? React.createElement(
            'div',
            { className: 'ss-empty ss-empty-illustrated' },
            React.createElement(TrashEmptyIcon, { size: 40 }),
            React.createElement('div', null, t('noTrash')),
          )
        : trash.map((entry) =>
            React.createElement(
              'div',
              { key: entry.sessionId, className: cx('ss-row', selected.has(entry.sessionId) && 'selected') },
              React.createElement('input', {
                type: 'checkbox',
                className: 'ss-check',
                checked: selected.has(entry.sessionId),
                onChange: () => toggleSelect(entry.sessionId),
                'aria-label': entry.title,
              }),
              React.createElement(
                'div',
                { className: 'ss-rowmain' },
                React.createElement('span', { className: 'ss-rowtitle', title: entry.title }, entry.title),
                React.createElement(
                  'span',
                  { className: 'ss-rowmeta' },
                  React.createElement('span', null, entry.workspaceTitle || t('unknownWorkspace')),
                  React.createElement('span', { title: fmtStamp(entry.deletedAt) }, t('deletedAt').replace('{time}', fmtWhen(entry.deletedAt))),
                  React.createElement('span', null, fmtBytes(entry.sizeBytes)),
                  entry.wasArchived ? React.createElement('span', { className: 'ss-badge archived' }, t('archived')) : null,
                ),
              ),
              React.createElement(
                'div',
                { className: 'ss-rowactions' },
                React.createElement('button', { type: 'button', className: 'ss-iconbtn', disabled: busy, onClick: () => restoreFromTrash([entry.sessionId]) }, t('restore')),
                React.createElement('button', { type: 'button', className: 'ss-iconbtn danger', disabled: busy, onClick: () => purgeFromTrash([entry.sessionId]) }, t('purge')),
              ),
            ),
          ),
      selected.size > 0 && trash.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-card ss-selectbar', style: { marginTop: 14 } },
            React.createElement(
              'div',
              { className: 'ss-toolbar', style: { marginBottom: 0 } },
              React.createElement('span', { className: 'ss-kpis' }, t('selectedN').replace('{n}', String(selected.size))),
              React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => restoreFromTrash([...selected].filter((id) => trash.some((entry) => entry.sessionId === id))) }, t('restore')),
              React.createElement('button', { type: 'button', className: 'ss-btn danger', disabled: busy, onClick: () => purgeFromTrash([...selected].filter((id) => trash.some((entry) => entry.sessionId === id))) }, t('purge')),
              React.createElement('button', { type: 'button', className: 'ss-btn ghost', onClick: () => setSelected(new Set()) }, t('clearSelection')),
            ),
          )
        : null,
    );

  const normalizeName = (value) =>
    String(value ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const localeId = bridge.getLocaleId();

  const localizeText = (value) => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value !== 'object') return '';
    const candidates = [localeId, String(localeId || '').split('-')[0], 'en'];
    for (const key of candidates) {
      if (key && typeof value[key] === 'string') return value[key];
    }
    const first = Object.values(value).find((entry) => typeof entry === 'string');
    return typeof first === 'string' ? first : '';
  };

  const inventoryItems = Array.isArray(inventory?.items) ? inventory.items : [];
  const inventoryByKey = new Map();
  for (const item of inventoryItems) {
    const key = item?.key || normalizeName(item?.moduleName);
    if (key && !inventoryByKey.has(key)) inventoryByKey.set(key, item);
  }

  const findInventory = (panel) => {
    const registrant = normalizeName(panel.registrant);
    if (!registrant) return null;
    if (inventoryByKey.has(registrant)) return inventoryByKey.get(registrant);
    for (const [key, item] of inventoryByKey) {
      if (key && (key.includes(registrant) || registrant.includes(key))) return item;
    }
    return null;
  };

  /* ---- composition plane (global host loader vs Agent preset session) ---- */

  const scopesOf = (item) => {
    const scopes = item && Array.isArray(item.scopes) ? item.scopes : [];
    return scopes.length > 0 ? scopes : ['global'];
  };

  const isSessionOnly = (item) => {
    const scopes = scopesOf(item);
    return scopes.indexOf('session') !== -1 && scopes.indexOf('global') === -1;
  };

  const scopeTag = (item) => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) {
      return { key: 'scopeBoth', tone: 'scope-both', title: t('scopeBothHint') };
    }
    if (scopes.indexOf('session') !== -1) {
      return { key: 'scopeSession', tone: 'scope-session', title: t('scopeSessionHint') };
    }
    return { key: 'scopeGlobal', tone: 'scope-global', title: t('scopeGlobalHint') };
  };

  const scopeMatches = (item) => {
    if (scopeFilter === 'all') return true;
    const scopes = scopesOf(item);
    return scopeFilter === 'global' ? scopes.indexOf('global') !== -1 : scopes.indexOf('session') !== -1;
  };

  // The inventory row is the source of truth for "enabled"; rows that are not
  // part of the inventory (the built-in Plugins entry) count as enabled.
  const statusMatches = (item) => {
    if (statusFilter === 'all') return true;
    const enabled = item ? item.enabled !== false : true;
    return statusFilter === 'enabled' ? enabled : !enabled;
  };

  // DSH-internal virtual nodes (for example cordis:include) have no bundle
  // metadata and use a loader-builtin module name prefix; the third-party
  // fallback must not claim them. readOnlyReason alone says nothing about
  // provenance, so it is not used here.
  const isInternalNode = (item) =>
    Boolean(
      item &&
        item.official !== true &&
        !item.availability &&
        !item.source &&
        !item.bundle &&
        /^(?:cordis|dsh|plugin):/i.test(String(item.moduleName || '')),
    );

  const originKeyOf = (item) => {
    if (!item) return 'builtin';
    if (item.readOnlyReason === 'preset-managed') return 'preset';
    if (isHostBundle(item)) return 'builtin';
    if (isInternalNode(item)) return 'builtin';
    if (item.official === true) return 'official';
    if (/^@deepseek-ai\//i.test(String(item.moduleName || ''))) return 'official';
    if (item.source && /^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(item.source)) return 'local';
    if (Array.isArray(item.presets) && item.presets.length > 0) return 'preset';
    return 'thirdparty';
  };

  const originMatches = (item) => originFilter === 'all' || originKeyOf(item) === originFilter;

  const scopeDetail = (item) => {
    const scopes = scopesOf(item);
    if (scopes.indexOf('global') !== -1 && scopes.indexOf('session') !== -1) return t('scopeAll');
    return scopes.indexOf('session') !== -1 ? t('scopeSession') : t('scopeGlobal');
  };

  const presetsDetail = (item) => {
    const presets = item && Array.isArray(item.presets) ? item.presets : [];
    if (presets.length === 0) return '—';
    return presets
      .map((preset) => {
        let text = preset.name || preset.id || '';
        if (preset.default === true) text += '（' + t('scopeDefaultPreset') + '）';
        if (preset.enabled === 'conditional') text += '（' + t('scopeConditional') + '）';
        return text;
      })
      .join('、');
  };

  const shortSource = (source) => {
    if (!source) return '';
    if (/^link:|^file:|^\.\.?[\\/]|^[a-z]:[\\/]/i.test(source)) return t('panelLocal');
    if (/^git|^https?:.*\.git$/i.test(source)) return 'Git';
    return source;
  };

  const ORIGIN_LABELS = {
    builtin: 'panelBuiltin',
    official: 'panelOfficial',
    local: 'panelLocal',
    preset: 'panelPreset',
    thirdparty: 'panelThirdParty',
  };

  const panelOrigin = (item) => t(ORIGIN_LABELS[originKeyOf(item)] || 'panelThirdParty');

  // Bundles the installation itself ships (core tools, services and built-in
  // panels) all carry the DSH version; that stays as the inline meta version.
  const isHostBundle = (item) => Boolean(item && item.availability === 'installation');

  const compatInfo = (panelId, item) => {
    const own = panelId === PANEL_ID || (item && item.bundle === 'dsh-keeper-plugin');
    if (own) {
      const state = compatibilityState(boot);
      const tone = state.satisfied === true ? 'on' : state.satisfied === false ? 'failed' : 'warn';
      const reason = state.satisfied === true ? '' : compatibilityReasonLabel(boot, t);
      return { text: compatibilityLabel(boot, t), reason, tone, range: state.range || '' };
    }
    if (!item || isHostBundle(item) || isInternalNode(item)) {
      return { text: t('compatOk'), reason: t('compatHostHint'), tone: 'on', range: '' };
    }
    const preset = item.readOnlyReason === 'preset-managed';
    return {
      text: t('compatUndeclared'),
      reason: preset ? t('compatPresetHint') : t('compatUndeclaredHint'),
      tone: 'off',
      range: '',
    };
  };

  const panelCompatChip = (panelId, item) => {
    const info = compatInfo(panelId, item);
    return React.createElement('span', { className: 'ss-tag ' + info.tone, title: info.reason }, info.text);
  };

  const compatDetailNode = (compat) => {
    const reason = compat.reason ? String(compat.reason).replace(/[。.]$/u, '') : '';
    return React.createElement(
      'span',
      { className: 'ss-compatval ss-compat-' + compat.tone },
      React.createElement(
        'span',
        { className: 'ss-compattext' },
        React.createElement('span', { className: 'ss-compatlabel' }, compat.text),
        reason ? React.createElement('span', { className: 'ss-compatreason' }, '（' + reason + '）') : null,
      ),
    );
  };

  const updatePhaseLabelKey = (step) =>
    step === 'removing'
      ? 'panelUpdatePhaseRemoving'
      : step === 'installing'
        ? 'panelUpdatePhaseInstalling'
        : step === 'restoring'
          ? 'panelUpdatePhaseRestoring'
          : 'panelUpdatePhaseChecking';

  const updateTagKeyOf = (panelId, item) => (item && (item.entryId || item.moduleName)) || panelId || '';

  const renderPanelInlineMeta = (panelId, item) => {
    const version = item && item.version ? 'v' + item.version : '';
    const origin = panelOrigin(item);
    // A panel can outlive its inventory row for a moment: while a plugin update
    // is installing, the entry disappears from the inventory before the panel
    // list refreshes. Reading `item.entryId` unguarded crashed the whole panel
    // slot (blank page) in exactly that window.
    const itemKey = item ? item.entryId || item.moduleName || '' : '';
    const update = itemKey ? updateRowOf(item) : null;
    const tagKey = updateTagKeyOf(panelId, item);
    const busy = Boolean(updatePhase) && itemKey !== '' && updatingKey === itemKey;
    const phaseKey = updatePhaseLabelKey(updatePhase && updatePhase.step);
    const elapsed = busy ? Math.max(1, Math.round((Date.now() - (updatePhase.startedAt || Date.now())) / 1000)) : 0;
    return React.createElement(
      'span',
      { className: 'ss-meta ss-panelinline' },
      version ? version + ' · ' + origin : origin,
      update && update.updateAvailable
        ? busy
          ? React.createElement(
              'span',
              { className: 'ss-updatetag ss-updatetagbusy', role: 'status', 'aria-live': 'polite' },
              React.createElement('span', { className: 'ss-minispin', 'aria-hidden': 'true' }),
              t(phaseKey) + ' ' + elapsed + 's',
            )
          : React.createElement(
              'span',
              {
                className: 'ss-updatetagwrap',
                onMouseEnter: () => {
                  if (!updatingKey) setUpdateTagHoverKey(tagKey);
                },
                onMouseLeave: () => setUpdateTagHoverKey((previous) => (previous === tagKey ? '' : previous)),
              },
              React.createElement(
                Tip,
                { text: updatingKey ? '' : t('panelUpdateClickHint') },
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-updatetag ss-updatetagbtn' + (updatingKey === itemKey ? ' busy' : ''),
                    disabled: Boolean(updatingKey),
                    onClick: (event) => {
                      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                      planUpdatePlugin(item, event);
                    },
                  },
                  updatingKey === itemKey
                    ? t('panelUpdating')
                    : `${t('panelUpdateAvailable')} ${update.latest}`,
                ),
              ),
            )
        : null,
    );
  };

  const panelStatus = (item) => {
    if (!item) return null;
    if (item.fiberPhase === 'failed') return { key: 'panelStateFailed', tone: 'error' };
    if (item.enabled !== true) return { key: 'panelStateDisabled', tone: 'muted' };
    if (item.readOnlyReason) return { key: 'panelStateReadOnly', tone: 'info' };
    return { key: 'panelStateActive', tone: 'ok' };
  };

  const panelPhaseText = (item) => {
    if (!item) return t('panelPhaseBuiltin');
    const phase = item && item.fiberPhase;
    if (!phase) {
      if (item && item.enabled === false) return t('panelPhaseNotLoaded');
      return '—';
    }
    if (phase === 'pending') return t('panelPhasePending');
    if (phase === 'loading') return t('panelPhaseLoading');
    if (phase === 'active') return t('panelPhaseActive');
    if (phase === 'failed') return t('panelPhaseFailed');
    if (phase === 'unloading') return t('panelPhaseUnloading');
    return String(phase);
  };

  const panelPhaseNode = (item) => {
    const phase = item && item.fiberPhase;
    const known = ['pending', 'loading', 'active', 'failed', 'unloading'];
    const disabled = !!(item && item.enabled === false && !phase);
    const tone = !item
      ? 'builtin'
      : phase
        ? (known.includes(phase) ? phase : 'unknown')
        : disabled
          ? 'notloaded'
          : 'unknown';
    const state = React.createElement(
      'span',
      { key: 'state', className: `ss-phase ss-phase-${tone}` },
      panelPhaseText(item),
    );
    if (!disabled) return state;
    return React.createElement(
      'span',
      { className: 'ss-phasewrap' },
      state,
      React.createElement(
        'span',
        { key: 'reason', className: 'ss-phasereason' },
        `（${panelDisabledReasonText(item)}）`,
      ),
    );
  };

  const panelReadOnlyText = (item) => {
    const reason = item && item.readOnlyReason;
    if (!reason) return '—';
    if (reason === 'management-required') return t('panelStateReadOnly');
    if (reason === 'unaddressable') return t('panelStateUnaddressable');
    if (reason === 'preset-managed') return t('panelStatePresetManaged');
    return String(reason);
  };

  const panelPatchOverride = (item) => {
    if (!item || !profileOverrides.length) return null;
    const ids = new Set();
    const add = (value) => {
      if (typeof value === 'string' && value) ids.add(value);
    };
    add(item.entryId);
    add(item.key);
    add(item.id);
    let cursor = item.entryId || item.id || '';
    while (cursor.includes(':')) {
      cursor = cursor.slice(cursor.indexOf(':') + 1);
      add(cursor);
    }
    return profileOverrides.find((row) => row && ids.has(row.id)) || null;
  };

  const panelDisabledReasonText = (item) => {
    if (!item) return '—';
    const reason = item.readOnlyReason;
    if (reason === 'management-required') return t('panelReasonManaged');
    if (reason === 'preset-managed') return t('panelReasonPreset');
    if (reason === 'unaddressable') return t('panelReasonUnaddressable');
    const override = panelPatchOverride(item);
    if (override) {
      if (override.conditional) return t('panelReasonConditional');
      return override.disabled ? t('panelReasonManualDisabled') : t('panelReasonDefaultDisabled');
    }
    return t('panelReasonDefaultDisabled');
  };

  const DETAIL_ANIM_MS = 280;
  const clearDetailTimer = (id) => {
    const timer = detailTimersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      detailTimersRef.current.delete(id);
    }
  };
  const finishDetailClose = (id) => {
    clearDetailTimer(id);
    // Drop the node reference only. The inline height is intentionally left at
    // `0px` until React unmounts the block: clearing it first would expand the
    // detail back to its full height for one layout pass, which made the rows
    // below visibly flash.
    detailNodeRefs.current.delete(id);
    // Expand state goes first: if these two updates ever land in separate
    // renders, the row must not render its `open` class again (that would
    // replay the expand animation on a zero-height block).
    setExpandedPanels((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    setClosingDetails((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  };
  const expandDetail = (id) => {
    clearDetailTimer(id);
    setClosingDetails((previous) => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    setExpandedPanels((previous) => {
      if (previous.has(id)) return previous;
      return new Set(previous).add(id);
    });
    const node = detailNodeRefs.current.get(id);
    if (node && node.style && node.style.height) {
      node.style.height = '0px';
      void node.offsetHeight;
      node.style.height = `${node.scrollHeight}px`;
      detailTimersRef.current.set(id, setTimeout(() => {
        detailTimersRef.current.delete(id);
        if (node.style) node.style.height = '';
      }, DETAIL_ANIM_MS + 400));
    }
  };
  const collapseDetail = (id) => {
    clearDetailTimer(id);
    const node = detailNodeRefs.current.get(id);
    if (node && node.style && typeof node.getBoundingClientRect === 'function') {
      // Pin the rendered height first: transitioning out of `auto` never
      // animates, so the measured pixel height is the only reliable start
      // value for a CSS height transition. Do this before the state update so
      // the measured value is never taken while the `open` class is changing.
      node.style.height = `${node.getBoundingClientRect().height}px`;
      void node.offsetHeight;
      node.style.height = '0px';
    }
    setClosingDetails((previous) => {
      if (previous.has(id)) return previous;
      return new Set(previous).add(id);
    });
    const timer = setTimeout(() => finishDetailClose(id), node ? DETAIL_ANIM_MS + 900 : DETAIL_ANIM_MS);
    detailTimersRef.current.set(id, timer);
  };
  const togglePanelDetails = (id) => {
    if (closingDetails.has(id)) {
      expandDetail(id);
      return;
    }
    if (expandedPanels.has(id)) collapseDetail(id);
    else expandDetail(id);
  };
  const renderDetailBlock = (id, factory) => {
    const open = expandedPanels.has(id);
    const closing = closingDetails.has(id);
    if (!open && !closing) return null;
    return React.createElement(
      'div',
      {
        // Keep the `open` class while collapsing: swapping it for `closing`
        // removed the finished expand animation in the same frame the inline
        // height starts moving, which made Chromium repaint the rows below.
        className: 'ss-detail-anim open',
        ref: (node) => {
          if (node) detailNodeRefs.current.set(id, node);
          else detailNodeRefs.current.delete(id);
        },
        onTransitionEnd: (event) => {
          if (!event || event.target !== event.currentTarget) return;
          if (event.propertyName !== 'height') return;
          if (closing) {
            finishDetailClose(id);
          } else if (event.currentTarget && event.currentTarget.style) {
            event.currentTarget.style.height = '';
          }
        },
      },
      safeDetails(factory),
    );
  };

  const safeDetails = (factory) => {
    try {
      return factory();
    } catch (error) {
      return React.createElement('div', { className: 'ss-detail' }, t('panelDetailsFailed'));
    }
  };

  const CJK_TEXT = /[\u3400-\u9fff\u3000-\u303f]/;

  const descriptionKeyOf = (item, fallback) =>
    `desc:${(item && (item.key || item.moduleName || item.entryId)) || fallback || ''}`;

  const translateDescription = async (key, text) => {
    setTranslations((previous) => ({
      ...previous,
      [key]: { status: 'loading', text: (previous[key] && previous[key].text) || '', showOriginal: false },
    }));
    try {
      const value = await bridge.api('translateText', { text });
      const translated = value && typeof value.text === 'string' ? value.text : '';
      setTranslations((previous) => ({
        ...previous,
        [key]: { status: translated ? 'done' : 'error', text: translated, showOriginal: false },
      }));
    } catch (error) {
      setTranslations((previous) => ({ ...previous, [key]: { status: 'error', text: '', showOriginal: false } }));
      const message = (error && error.message) || '';
      setToast({ text: /Unknown method|NOT_FOUND/i.test(message) ? t('translateRestart') : message || t('translateFailed') });
    }
  };

  const descriptionNode = (item, fallbackKey) => {
    const raw = localizeText(item && item.description);
    if (!raw) return React.createElement('div', { className: 'ss-detaildesc' }, t('panelNoDescription'));
    const english = !CJK_TEXT.test(raw);
    if (!english) return React.createElement('div', { className: 'ss-detaildesc' }, raw);
    const key = descriptionKeyOf(item, fallbackKey);
    const entry = translations[key];
    const translated = entry && entry.status === 'done' && entry.text ? entry.text : '';
    const loading = Boolean(entry && entry.status === 'loading');
    const failed = Boolean(entry && entry.status === 'error');
    const showOriginal = Boolean(entry && entry.showOriginal);
    const display = translated && !showOriginal ? translated : raw;
    const label = loading
      ? t('translating')
      : translated
        ? showOriginal
          ? t('showTranslatedDesc')
          : t('showOriginalDesc')
        : failed
          ? t('retryTranslate')
          : t('translateToZh');
    return React.createElement(
      'div',
      { className: 'ss-detaildescrow' },
      React.createElement('div', { className: 'ss-detaildesc' }, display),
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'ss-btn tiny quiet',
          disabled: loading,
          onClick: () => {
            if (translated) {
              setTranslations((previous) => ({ ...previous, [key]: { ...previous[key], showOriginal: !showOriginal } }));
            } else {
              void translateDescription(key, raw);
            }
          },
        },
        label,
      ),
    );
  };

  const copiedTimer = React.useRef(null);

  const copyIdNode = (value) => {
    const id = value === undefined || value === null || value === '' ? '—' : String(value);
    const parts = [React.createElement('span', { key: 'text', className: 'ss-idtext' }, id)];
    if (id !== '—') {
      const copied = copiedId === id;
      parts.push(
        React.createElement(
          Tip,
          { key: 'copy', text: t('panelCopyId') },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-copyid',
              'aria-label': t('panelCopyId'),
              onClick: async (event) => {
                if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                await bridge.copyText(id);
                setToast({ text: t('panelCopied') });
                setCopiedId(id);
                if (copiedTimer.current) clearTimeout(copiedTimer.current);
                copiedTimer.current = setTimeout(() => {
                  setCopiedId((current) => (current === id ? null : current));
                }, 1200);
              },
            },
            copied
              ? React.createElement(MenuCheckIcon, { size: 12 })
              : React.createElement(CopyIcon, { size: 13 }),
          ),
        ),
      );
    }
    return React.createElement('span', { className: 'ss-idline' }, parts);
  };

  const updateMap = React.useMemo(() => {
    const map = new Map();
    for (const row of (pluginUpdates && pluginUpdates.items) || []) {
      if (row && row.entryId) map.set(row.entryId, row);
    }
    return map;
  }, [pluginUpdates]);

  const updateRowOf = (item) => (item && item.entryId ? updateMap.get(item.entryId) : null) || null;
  const effectTagOf = (item) =>
    item &&
    pendingEffect &&
    (pendingEffect.key === item.entryId || pendingEffect.key === item.moduleName)
      ? React.createElement('span', { className: 'ss-effecttag' }, t('panelUpdateWait'))
      : null;

  const exitUpdatesOnly = (restore) => {
    setUpdatesOnly(false);
    const snapshot = updatesOnlySnapshotRef.current;
    updatesOnlySnapshotRef.current = null;
    if (!restore || !snapshot) return;
    setPanelQuery(snapshot.panelQuery);
    setScopeFilter(snapshot.scopeFilter);
    setStatusFilter(snapshot.statusFilter);
    setOriginFilter(snapshot.originFilter);
    setOthersOpen(snapshot.othersOpen);
  };

  // Entering 插件管理 always starts from the full list: keep the tags and the
  // "发现 N 个…" banner, but drop any "只看可更新" filter left from a previous
  // manual check.
  React.useEffect(() => {
    if (tab === 'panels' && updatesOnly) exitUpdatesOnly(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const runUpdateCheck = (event) => {
    if (updatesBusy) return;
    setUpdatesBusy(true);
    setUpdatesError('');
    void bridge
      .api('checkPluginUpdates', { refresh: true })
      .then((result) => {
        writeLastUpdateCheck(Date.now());
        writeUpdateCache(result || null);
        setPluginUpdates(result || null);
        setUpdatesBannerClosed(false);
        const pending = ((result && result.items) || []).filter((row) => row && row.updateAvailable);
        const count = pending.length;
        if (count > 0) {
          if (!updatesOnly) {
            updatesOnlySnapshotRef.current = {
              panelQuery,
              scopeFilter,
              statusFilter,
              originFilter,
              othersOpen,
            };
          }
          setUpdatesOnly(true);
        } else {
          exitUpdatesOnly(true);
        }
        if (count > 0) {
          notifyNote(
            event && event.currentTarget,
            count === 1
              ? t('panelUpdatesToastFoundOne')
              : t('panelUpdatesToastFound').replace('{n}', String(count)),
          );
        } else {
          notifyNote(event && event.currentTarget, t('panelUpdatesUpToDate'));
        }
      })
      .catch((error) => {
        setUpdatesError(error && error.message ? String(error.message) : String(error));
        notifyNote(event && event.currentTarget, t('panelUpdatesFailed'), 'error');
      })
      .finally(() => setUpdatesBusy(false));
  };

  const planUpdatePlugin = (item, event) => {
    if (!item || !item.moduleName || updatingKey) return;
    const key = item.entryId || item.moduleName;
    setUpdatingKey(key);
    void bridge
      .api('planPluginUpdate', { name: item.moduleName })
      .then((plan) => {
        setUpdatingKey('');
        const zhName =
          localizeText(item.titleZh) ||
          (item.title && typeof item.title === 'object' && typeof item.title.zh === 'string' ? item.title.zh : '');
        const enName =
          (item.title && typeof item.title === 'object' && typeof item.title.en === 'string' && item.title.en) ||
          item.shortName ||
          localizeText(item.title) ||
          item.moduleName;
        const base = zhName || enName || item.moduleName;
        const displayName = base && item.moduleName && !base.includes(item.moduleName) ? base + ' (' + item.moduleName + ')' : base;
        setConfirm({
          title: t('panelUpdateTitle'),
          body: t('panelUpdateBody')
            .replace('{name}', displayName)
            .replace('{from}', plan.from ? 'v' + plan.from : '—')
            .replace('{to}', 'v' + plan.to),
          confirmLabel: t('panelUpdateConfirm'),
          onConfirm: () => {
            setConfirm(null);
            runUpdatePlugin(item, plan);
          },
        });
      })
      .catch((error) => {
        setUpdatingKey('');
        notifyNote(event && event.currentTarget, (error && error.message) || t('panelUpdateFailed'), 'error');
      });
  };

  const runUpdatePlugin = (item, plan) => {
    const key = item.entryId || item.moduleName;
    const requestId = 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const startedAt = Date.now();
    setUpdatingKey(key);
    setUpdateElapsed(0);
    setUpdatePhase({ requestId, step: 'checking', startedAt, updatedAt: startedAt });
    setOutcome({
      icon: SpinnerIcon,
      title: t('panelUpdateRunningTitle'),
      body: t('panelUpdateRunningBody')
        .replace('{name}', pluginDisplayName(item))
        .replace('{from}', plan && plan.from ? 'v' + plan.from : '—')
        .replace('{to}', 'v' + String((plan && plan.to) || '')),
      busy: true,
      live: true,
      busyLabel: t('panelUpdateBackground'),
      // Closing the dialog only stops watching: the update runs on the host.
      onCancel: () => {
        setOutcome(null);
        notifyNote(null, t('panelUpdateBackgroundToast'), 'info');
      },
      onConfirm: () => {},
    });
    const timer = setInterval(() => {
      setUpdateElapsed(Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
      void bridge
        .api('updateProgress', { requestId })
        .then((progress) => {
          if (progress && typeof progress.step === 'string') setUpdatePhase(progress);
        })
        .catch(() => {});
    }, 500);
    void bridge
      .api('updatePlugin', { name: item.moduleName, requestId })
      .then((result) => {
        if (!result || result.ok !== true) {
          throw new Error((result && result.error && result.error.message) || t('panelUpdateFailed'));
        }
        const nextUpdates = pluginUpdates && Array.isArray(pluginUpdates.items)
          ? { ...pluginUpdates, items: pluginUpdates.items.filter((row) => !row || row.entryId !== item.entryId) }
          : pluginUpdates;
        setPluginUpdates(nextUpdates);
        writeUpdateCache(nextUpdates);
        const remaining = ((nextUpdates && nextUpdates.items) || []).filter(
          (row) =>
            row &&
            row.updateAvailable &&
            row.entryId !== item.entryId &&
            row.moduleName !== item.moduleName,
        ).length;
        if (remaining === 0 && updatesOnly) exitUpdatesOnly(true);
        const installed = result.installed || plan.to;
        const doneBody = pluginHasSidebarPanel(item) ? t('panelUpdateDoneBody') : t('panelUpdateDoneBodyGeneric');
        setOutcome({
          title: t('panelUpdateDoneTitle'),
          icon: CheckCircleIcon,
          body: doneBody
            .replace('{name}', pluginDisplayName(item))
            .replace('{to}', String(installed)),
          confirmLabel: t('panelUpdateOk'),
          cancelLabel: t('reloadPage'),
          focusConfirm: true,
          onCancel: () => {
            setOutcome(null);
            if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
              window.location.reload();
            }
          },
          onConfirm: () => setOutcome(null),
        });
        void bridge
          .api('pluginInventory', { refresh: true })
          .then((next) => {
            if (next) setInventory(next);
          })
          .catch(() => {});
        if (pendingEffectTimerRef.current) clearTimeout(pendingEffectTimerRef.current);
        setPendingEffect({ key, at: Date.now() });
        pendingEffectTimerRef.current = setTimeout(() => {
          setPendingEffect(null);
          pendingEffectTimerRef.current = null;
        }, 8000);
        return undefined;
      })
      .catch((error) => {
        const message = (error && error.message) || t('panelUpdateFailed');
        setOutcome({
          title: t('panelUpdateFailed'),
          icon: AlertIcon,
          iconDanger: true,
          body: t('panelUpdateFailedBody').replace('{message}', message),
          confirmLabel: t('panelUpdateRetry'),
          cancelLabel: t('close'),
          onCancel: () => setOutcome(null),
          onConfirm: () => {
            setOutcome(null);
            planUpdatePlugin(item);
          },
        });
      })
      .finally(() => {
        clearInterval(timer);
        setUpdatePhase(null);
        setUpdateElapsed(0);
        setUpdatingKey('');
      });
  };

  const panelDetails = (panel, item) => {
    const compat = compatInfo(panel.id, item);
    const compatDetail = compatDetailNode(compat);
    const rows = [
      [t('panelPkgFull'), (item && item.moduleName) || panel.registrant || '—'],
      [t('panelEntryId'), copyIdNode(panel.id)],
      [t('panelVersion'), (item && item.version) || '—'],
      [t('panelLatestVersion'), (() => {
        const update = updateRowOf(item);
        return update && update.latest ? 'v' + update.latest : '—';
      })()],
      [t('panelOrigin'), panelOrigin(item)],
      [t('panelSource'), (item && (shortSource(item.source) || item.bundle)) || '—'],
      [t('scopeTitle'), scopeDetail(item)],
      [t('scopePresets'), presetsDetail(item)],
      [t('panelLoadState'), panelPhaseNode(item)],
      [t('panelReadOnly'), panelReadOnlyText(item)],
      [t('panelRemovable'), removableDetail(item)],
      [t('compatRange'), compat.range || '—'],
      [t('compatibility'), compatDetail],
    ];
    return React.createElement(
      'div',
      { className: 'ss-detail' },
      React.createElement(
        'div',
        { className: 'ss-detailgrid' },
        rows.map(([key, value]) =>
          React.createElement(
            'div',
            { key, className: 'ss-detailrow' },
            React.createElement('span', { className: 'ss-detailkey' }, key),
            React.createElement(
              'span',
              {
                className:
                  typeof value === 'string' || typeof value === 'number' ? 'ss-detailval' : 'ss-detailval ss-detailvalnode',
              },
              typeof value === 'string' || typeof value === 'number' ? String(value) : value,
            ),
          ),
        ),
      ),
      React.createElement('div', { className: 'ss-detaildivider' }),
      descriptionNode(item, panel.id),
      React.createElement(
        'div',
        { className: 'ss-detailactions' },
        React.createElement('button', { type: 'button', className: 'ss-btn quiet', onClick: () => bridge.openPanel(panel.id) }, t('panelOpen')),
      ),
    );
  };

  const pluginDisplayName = (item) => {
    if (!item) return '—';
    // Display strategy (user decision): chinese title, with the short technical
    // name in parentheses. Chinese names come from the host inventory; when the
    // host cannot resolve one we fall back to the technical name alone.
    const technical = item.shortName || localizeText(item.title) || item.moduleName || '';
    const zh = localizeText(item.titleZh);
    if (!zh) return technical || '—';
    if (!technical || zh === technical) return zh;
    // Some inventory titles already carry a technical alias, either the short
    // name or the module name, e.g. 费用计量 (dsh-cost-meter). Appending it
    // again produced 费用计量 (dsh-cost-meter)（cost-meter）.
    const aliases = [technical, item.moduleName, item.shortName, localizeText(item.title)]
      .filter((alias) => typeof alias === 'string' && alias)
      .map((alias) => alias.toLowerCase());
    const lowerZh = zh.toLowerCase();
    if (aliases.some((alias) => lowerZh.includes(alias))) return zh;
    return zh + '（' + technical + '）';
  };

  const pluginDetails = (item) => {
    const compat = compatInfo(null, item);
    const compatDetail = compatDetailNode(compat);
    const rows = [
      [t('panelPkgFull'), (item && item.moduleName) || '—'],
      [t('panelEntryId'), copyIdNode(item && item.entryId)],
      [t('panelVersion'), (item && item.version) || '—'],
      [t('panelOrigin'), panelOrigin(item)],
      [t('panelSource'), (item && (shortSource(item.source) || item.bundle)) || '—'],
      [t('scopeTitle'), scopeDetail(item)],
      [t('scopePresets'), presetsDetail(item)],
      [t('panelLoadState'), panelPhaseNode(item)],
      [t('panelReadOnly'), panelReadOnlyText(item)],
      [t('panelRemovable'), removableDetail(item)],
      [t('compatRange'), compat.range || '—'],
      [t('compatibility'), compatDetail],
    ];
    return React.createElement(
      'div',
      { className: 'ss-detail' },
      React.createElement(
        'div',
        { className: 'ss-detailgrid' },
        rows.map(([key, value]) =>
          React.createElement(
            'div',
            { key, className: 'ss-detailrow' },
            React.createElement('span', { className: 'ss-detailkey' }, key),
            React.createElement(
              'span',
              {
                className:
                  typeof value === 'string' || typeof value === 'number' ? 'ss-detailval' : 'ss-detailval ss-detailvalnode',
              },
              typeof value === 'string' || typeof value === 'number' ? String(value) : value,
            ),
          ),
        ),
      ),
      React.createElement('div', { className: 'ss-detaildivider' }),
      descriptionNode(item, item && (item.key || item.moduleName)),
    );
  };

  const pluginTag = (item) => {
    if (!item) return { key: 'tagBuiltin', tone: 'off', title: t('builtinTagHint') };
    if (item.fiberPhase === 'failed') return { key: 'tagFailed', tone: 'failed', title: t('tagFailedHint') };
    if (item.enabled !== true) return { key: 'tagDisabled', tone: 'disabled', title: t('tagDisabledHint') };
    if (item.fiberPhase === 'active') return { key: 'tagEnabled', tone: 'on' };
    return { key: 'tagLoading', tone: 'loading', title: t('tagLoadingHint') };
  };

  const isSelfEntry = (item) => Boolean(
    item
    && typeof item.entryId === 'string'
    && (item.entryId.indexOf('dsh-keeper') !== -1 || item.entryId.indexOf(LEGACY_BUNDLE) !== -1),
  );

  const canTogglePlugin = (item) => Boolean(item && item.entryId && !item.readOnlyReason && !isSelfEntry(item));

  const canUninstallPlugin = (item) => Boolean(
    item && item.bundle && item.removable === true && !isSelfEntry(item) && !SELF_BUNDLES.has(item.bundle),
  );

  const uninstallReason = (item) => {
    if (!item) return t('uninstallLockedBuiltin');
    if (isSelfEntry(item) || SELF_BUNDLES.has(item.bundle)) return t('uninstallLockedSelf');
    if (!item.bundle) return t('uninstallLockedNoBundle');
    return t('uninstallLockedManaged');
  };

  /** 详情里的「是否可卸载」与列表行的「卸载/不可卸载」使用同一个判断，避免两处不一致。 */
  const removableDetail = (item) => {
    if (canUninstallPlugin(item)) return t('panelYes');
    const short = !item
      ? t('uninstallLockedBuiltinShort')
      : isSelfEntry(item) || SELF_BUNDLES.has(item.bundle)
        ? t('uninstallLockedSelfShort')
        : !item.bundle
          ? t('uninstallLockedNoBundleShort')
          : t('uninstallLockedManagedShort');
    return React.createElement('span', { key: 'removable', title: uninstallReason(item) }, `${t('panelNo')}（${short}）`);
  };

  const togglePluginEnabled = (item) => {
    if (!canTogglePlugin(item)) return;
    const nextEnabled = item.enabled !== true;
    void runNote(async () => {
      if (item.disabledByProfile === true) {
        await bridge.api('enablePluginOverride', { patchId: item.patchId || item.entryId });
        return t('actionRestart');
      }
      const result = await bridge.api('setPluginEnabled', { entryId: item.entryId, enabled: nextEnabled });
      if (result && result.application === 'restart-required') return t('actionRestart');
      return nextEnabled ? t('tagEnabled') : t('tagDisabled');
    });
  };

  const askUninstallPlugin = (item) => {
    if (!canUninstallPlugin(item)) return;
    const displayName = (item && (item.bundle || item.moduleName)) || '';
    setConfirm({
      title: t('uninstallConfirmTitle'),
      icon: PackageMinusIcon,
      body: t('uninstallConfirmBody').replace('{name}', displayName),
      confirmLabel: t('uninstallConfirmAction'),
      danger: true,
      onConfirm: async () => {
        setConfirm(null);
        await runNote(async () => {
          const result = await bridge.api('uninstallPlugin', { bundle: item.bundle, confirm: true });
          if (result && result.application === 'restart-required') return t('actionRestart');
          return t('uninstalledMsg').replace('{name}', displayName);
        });
      },
    });
  };

  const managementControls = (item, panelId) => {
    const scope = scopeTag(item);
    const nodes = [
      React.createElement('span', { key: 'scope', className: `ss-tag ${scope.tone}`, title: scope.title }, t(scope.key)),
    ];
    const compat = compatInfo(panelId, item);
    nodes.push(
      React.createElement('span', { key: 'compat', className: `ss-tag ${compat.tone}`, title: compat.reason }, compat.text),
    );
    if (item && isSessionOnly(item)) {
      nodes.push(
        React.createElement(
          'span',
          { key: 'preset', className: 'ss-tag off', title: t('scopePresetManagedHint') },
          t('scopePresetManaged'),
        ),
      );
      return nodes;
    }
    // 没有 inventory 行的宿主内置面板：来源已在名称下方显示「内置」，
    // 右侧不再重复状态标签，只保留作用域、兼容性与不可卸载。
    if (item) {
      const tag = pluginTag(item);
      nodes.push(React.createElement('span', { key: 'tag', className: `ss-tag ${tag.tone}`, title: tag.title }, t(tag.key)));
    }
    if (item) {
      const toggleable = canTogglePlugin(item);
      const uninstallable = canUninstallPlugin(item);
      if (!uninstallable) {
        nodes.push(React.createElement('span', { key: 'uninstall', className: 'ss-tag off', title: uninstallReason(item) }, t('cannotUninstall')));
      }
      nodes.push(
        React.createElement('span', { key: 'divider', className: 'ss-rowdivider', 'aria-hidden': 'true' }),
      );
      nodes.push(
        React.createElement(
          'button',
          {
            key: 'toggle',
            type: 'button',
            className: 'ss-btn tiny',
            disabled: busy || !toggleable,
            title: isSelfEntry(item) ? t('selfPlugin') : item.readOnlyReason ? t('readonlyPlugin') : undefined,
            onClick: () => togglePluginEnabled(item),
          },
          React.createElement(item.enabled === true ? BanIcon : CheckCircleIcon, {
            size: 14,
            className: 'ss-btnicon ' + (item.enabled === true ? 'ss-icon-muted' : 'ss-icon-success'),
          }),
          item.enabled === true ? t('disablePlugin') : t('enablePlugin'),
        ),
      );
      if (uninstallable) {
        nodes.push(
          React.createElement(
            'button',
            { key: 'uninstall', type: 'button', className: 'ss-btn tiny danger', disabled: busy, onClick: () => askUninstallPlugin(item) },
            React.createElement(TrashIcon, { size: 14, className: 'ss-btnicon' }),
            t('uninstallPlugin'),
          ),
        );
      }
    } else {
      nodes.push(React.createElement('span', { key: 'uninstall', className: 'ss-tag off', title: uninstallReason(item) }, t('cannotUninstall')));
    }
    return nodes;
  };

  const renderPanelsTab = () => {
    const hiddenIds = hidden;
    const needle = panelQuery.trim().toLowerCase();
    const filtering = Boolean(needle) || scopeFilter !== 'all' || statusFilter !== 'all' || originFilter !== 'all' || updatesOnly;
    // 默认收起；搜索/筛选时临时展开，方便直接看到命中的条目。
    const othersExpanded = othersOpen || filtering;
    const updateMatches = (item) => {
      if (!updatesOnly) return true;
      if (!item) return false;
      const rows = (pluginUpdates && pluginUpdates.items) || [];
      return rows.some(
        (row) =>
          row &&
          row.updateAvailable &&
          ((row.entryId && row.entryId === item.entryId) || (row.moduleName && row.moduleName === item.moduleName)),
      );
    };
    const searchText = (...values) =>
      values
        .filter((value) => typeof value === 'string' && value)
        .join(' ')
        .toLowerCase();
    const panelMatches = (panel) => {
      if (!needle) return true;
      const item = findInventory(panel);
      return (
        searchText(
          panel.id,
          panel.registrant,
          panel.label,
          item && item.moduleName,
          item && item.entryId,
          item && item.bundle,
          item && item.key,
          item && item.version,
          item && item.shortName,
          item && localizeText(item.titleZh),
          item && localizeText(item.title),
          item && localizeText(item.description),
          item && item.title,
          item && item.description,
        ).indexOf(needle) !== -1
      );
    };
    const pluginMatches = (item) => {
      if (!needle) return true;
      return (
        searchText(
          item.moduleName,
          item.entryId,
          item.bundle,
          item.key,
          item.version,
          item.shortName,
          localizeText(item.titleZh),
          localizeText(item.title),
          localizeText(item.description),
          item.title,
          item.description,
        ).indexOf(needle) !== -1
      );
    };
    const visiblePanels = panels.filter((panel) => {
      const item = findInventory(panel);
      return panelMatches(panel) && scopeMatches(item) && statusMatches(item) && originMatches(item) && updateMatches(item);
    });
    const matchedPluginKeys = new Set();
    const registerKey = (value) => {
      const key = normalizeName(value);
      if (key) matchedPluginKeys.add(key);
    };
    const panelMemory = panelMemoryRef.current;
    const livePanelKeys = new Set();
    const itemIdentities = (item) => {
      if (!item) return [];
      const values = [item.entryId, item.key, item.moduleName].map((value) => normalizeName(value));
      return values.filter((value, index) => value && values.indexOf(value) === index);
    };
    for (const panel of panels) {
      const item = findInventory(panel);
      if (!item) continue;
      const memory = {
        panelId: panel.id,
        label: panel.label || panel.id,
        component: panel.component,
      };
      for (const identity of itemIdentities(item)) {
        livePanelKeys.add(identity);
        panelMemory.set(identity, memory);
      }
      registerKey(item.key);
      registerKey(item.moduleName);
      registerKey(item.entryId);
    }
    if (bridge && typeof bridge.rememberPanels === 'function') {
      const plain = {};
      panelMemory.forEach((value, key) => {
        if (!value) return;
        plain[key] = { panelId: value.panelId, label: value.label };
      });
      const serialized = JSON.stringify(plain);
      if (serialized !== panelMemoryJsonRef.current) {
        panelMemoryJsonRef.current = serialized;
        bridge.rememberPanels(plain);
      }
    }
    const orphanPanels = [];
    const seenOrphans = new Set();
    for (const item of inventoryItems) {
      if (item.enabled !== false) continue;
      const identities = itemIdentities(item);
      if (identities.length === 0) continue;
      if (identities.some((identity) => livePanelKeys.has(identity) || seenOrphans.has(identity))) continue;
      const memory = identities.map((identity) => panelMemory.get(identity)).find(Boolean);
      if (!memory) continue;
      if (!pluginMatches(item) || !scopeMatches(item) || !statusMatches(item) || !originMatches(item)) continue;
      if (!updateMatches(item)) continue;
      for (const identity of identities) seenOrphans.add(identity);
      orphanPanels.push({ item, memory });
      registerKey(item.key);
      registerKey(item.moduleName);
      registerKey(item.entryId);
    }
    const seenOtherKeys = new Set();
    const otherPlugins = inventoryItems.filter((item) => {
      if (
        matchedPluginKeys.has(normalizeName(item.key)) ||
        matchedPluginKeys.has(normalizeName(item.moduleName)) ||
        matchedPluginKeys.has(normalizeName(item.entryId))
      ) {
        return false;
      }
      if (!Boolean(normalizeName(item.moduleName || item.entryId)) || !pluginMatches(item)) return false;
      if (!scopeMatches(item)) return false;
      if (!statusMatches(item)) return false;
      if (!originMatches(item)) return false;
      if (!updateMatches(item)) return false;
      const identity = normalizeName(item.entryId || item.key || item.moduleName);
      if (!identity || seenOtherKeys.has(identity)) return false;
      seenOtherKeys.add(identity);
      return true;
    });
    const pendingUpdates = ((pluginUpdates && pluginUpdates.items) || []).filter(
      (row) => row && row.updateAvailable,
    );
    const pendingUpdateRows = pendingUpdates.map((row) => {
      const item =
        inventoryItems.find((entry) => entry.entryId === row.entryId) ||
        inventoryItems.find((entry) => entry.moduleName === row.moduleName);
      return {
        key: row.entryId || row.moduleName,
        name: item ? pluginDisplayName(item) : row.moduleName || '—',
        current: row.current,
        latest: row.latest,
      };
    });
    const noMatches =
      filtering && visiblePanels.length === 0 && otherPlugins.length === 0 && orphanPanels.length === 0;
    const inventoryBroken = inventory && inventory.supported === false;
    const duplicates = new Map();
    for (const panel of panels) {
      const label = panel.label || panel.id;
      duplicates.set(label, (duplicates.get(label) ?? 0) + 1);
    }
    const conflicts = [...duplicates.entries()].filter(([, count]) => count > 1).map(([label]) => label);
    const togglePanel = (id) => {
      const next = new Set(hiddenIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveHidden(next);
    };
    const presetLean = () => {
      const next = new Set([MORE_PANEL_ID, MORE_ROW_BROWSE, MORE_ROW_CREATE]);
      for (const panel of panels) {
        if (panel.id !== PANEL_ID) next.add(panel.id);
      }
      saveHidden(next);
    };
    const presetAll = () => saveHidden(new Set());
    // Fixed sidebar items the host renders outside the panellist: the pinned
    // [plugins] entry and the More menu with its two shortcut rows. They are
    // hidden with injected CSS (the host exposes no visibility switch).
    const fixedRow = (id, label, meta, glyph, sub, tags, options) => {
      const override = options && typeof options === 'object' ? options : {};
      const tagNodes = (Array.isArray(tags) ? tags : []).map((tag, index) =>
        React.createElement(
          'span',
          {
            key: 'tag' + index,
            className: 'ss-tag scope-global',
            title: tag && tag.title ? tag.title : undefined,
          },
          tag && tag.text ? tag.text : '',
        ),
      );
      return React.createElement(
        'div',
        { key: id, className: 'ss-panelitem' },
        React.createElement(
          'div',
          { className: sub ? 'ss-panelrow ss-subrow' : 'ss-panelrow' },
          React.createElement('span', { className: 'ss-panelglyph' }, glyph),
          React.createElement(
            'div',
            { className: 'ss-panelmain', style: { cursor: 'default' } },
            React.createElement('span', { className: 'ss-panellabel' }, label),
            React.createElement('span', { className: 'ss-meta' }, meta),
          ),
          ...tagNodes,
          React.createElement(Switch, {
            checked:
              typeof override.checked === 'boolean' ? override.checked : !hiddenIds.has(id),
            label: t('panelEntryToggle').replace('{name}', label),
            title: override.title || t('panelEntryHint'),
            disabled: busy || override.disabled === true,
            onChange: () => togglePanel(id),
          }),
          React.createElement('span', { className: 'ss-expand-spacer', 'aria-hidden': 'true' }),
        ),
      );
    };
    const builtinTag = () => ({ text: t('tagBuiltin'), title: t('builtinTagHint') });
    // Option A: when every More shortcut is hidden and no other plugin
    // contributes rows to that menu, the launcher has nothing to show and is
    // hidden automatically. Turning any shortcut back on brings it back.
    const moreChildrenVisible =
      !hiddenIds.has(MORE_ROW_BROWSE) || !hiddenIds.has(MORE_ROW_CREATE);
    const foreignMoreRows =
      bridge && typeof bridge.hasForeignMoreRows === 'function'
        ? bridge.hasForeignMoreRows()
        : false;
    const moreAutoHidden =
      !hiddenIds.has(MORE_PANEL_ID) && !moreChildrenVisible && !foreignMoreRows;
    const fixedEntryRows = () => {
      const rows = [
        fixedRow(
          MORE_PANEL_ID,
          t('moreMenu'),
          t('moreMenuMeta'),
          React.createElement(MoreAppsIcon, { size: 15 }),
          false,
          [
            builtinTag(),
            moreAutoHidden
              ? { text: t('autoHiddenTag'), title: t('autoHiddenHint') }
              : { text: t('menuTag'), title: t('menuTagHint') },
          ],
          {
            checked: !hiddenIds.has(MORE_PANEL_ID) && !moreAutoHidden,
            disabled: moreAutoHidden,
            title: moreAutoHidden ? t('autoHiddenHint') : undefined,
          },
        ),
      ];
      if (!hiddenIds.has(MORE_PANEL_ID)) {
        // The two shortcut rows are children of the More menu: indent them and
        // connect them to the parent row with a tree guide.
        rows.push(
          React.createElement(
            'div',
            { className: 'ss-subtree', key: 'more-subtree' },
            fixedRow(
              MORE_ROW_BROWSE,
              t('moreBrowse'),
              t('moreRowsHint'),
              React.createElement(PinwheelIcon, { size: 14 }),
              true,
              [
                builtinTag(),
                { text: t('shortcutTag'), title: t('shortcutTagHint') },
              ],
            ),
            fixedRow(
              MORE_ROW_CREATE,
              t('moreCreate'),
              t('moreRowsHint'),
              React.createElement(PlusIcon, { size: 14 }),
              true,
              [
                builtinTag(),
                { text: t('shortcutTag'), title: t('shortcutTagHint') },
              ],
            ),
          ),
        );
      }
      return rows;
    };
    const otherRows = [];
    const usedOtherKeys = new Set();
    for (const item of otherPlugins) {
      const identity = item.entryId || item.key || item.moduleName || '';
      const baseKey = 'other:' + (identity || 'row' + otherRows.length);
      const stateKey = usedOtherKeys.has(baseKey) ? baseKey + '#' + otherRows.length : baseKey;
      usedOtherKeys.add(stateKey);
      otherRows.push({ item, stateKey });
    }
    // "Other installed plugins" intentionally share the official Plugins panel
    // icon from the sidebar (user decision): every default row glyph is the
    // shipped "插件" entry icon rather than our own fallback drawing.
    const officialPluginsGlyph = (() => {
      const entry = panels.find((panel) => panel.id === 'plugins');
      return entry && entry.component ? entry.component : null;
    })();
    // One switch for every detail block this page can render: sidebar panel
    // rows, remembered/disabled rows and the "other loaded plugins" rows.
    const detailKeys = [
      ...visiblePanels.map((panel) => panel.id),
      ...orphanPanels.map((item) => 'orphan:' + normalizeName(item.entryId || item.key || item.moduleName)),
      ...otherRows.map(({ stateKey }) => stateKey),
    ];
    // The control collapses first whenever anything is open, so a single
    // manually-closed row never flips the label back to "expand all". The
    // "other loaded plugins" section counts as open too, because its chevron
    // reveals rows that the same control governs.
    const otherSectionOpen = othersOpen && otherRows.length > 0;
    const anyDetailsExpanded = otherSectionOpen || detailKeys.some((key) => expandedPanels.has(key));
    const toggleAllDetails = () => {
      const opening = !anyDetailsExpanded;
      // The "other loaded plugins" section is collapsed by default; the
      // expand-all control drives that section's own state too so every
      // expandable row on the page follows the same command.
      if (opening) {
        detailTimersRef.current.forEach((timer) => clearTimeout(timer));
        detailTimersRef.current.clear();
        detailNodeRefs.current.forEach((node) => {
          if (node && node.style) node.style.height = '';
        });
        setClosingDetails(new Set());
        setOthersOpen(true);
        setExpandedPanels(new Set(detailKeys));
        return;
      }
      const openKeys = detailKeys.filter((key) => expandedPanels.has(key));
      // Only the already-open "other loaded plugins" section needs to stay
      // mounted while its rows animate shut. If it was collapsed, leaving it
      // collapsed avoids the visible open-then-close flicker on that chevron.
      const keepOthersOpen = othersExpanded;
      if (keepOthersOpen) setOthersOpen(true);
      openKeys.forEach((key) => collapseDetail(key));
      clearDetailTimer('__all__');
      if (!keepOthersOpen) return;
      const timer = setTimeout(() => {
        detailTimersRef.current.delete('__all__');
        setOthersOpen(false);
      }, DETAIL_ANIM_MS + 20);
      detailTimersRef.current.set('__all__', timer);
    };
    return React.createElement(
      'div',
      { className: 'ss-panels' },
      React.createElement(
        'div',
        { className: 'ss-panelshead' },
        React.createElement('div', { className: 'ss-hint', style: { marginBottom: 12 } }, t('panelsHint')),
      conflicts.length > 0
        ? React.createElement(
            'div',
            { className: 'ss-banner' },
            React.createElement('span', null, `${t('conflictTitle')}：${t('conflictBody').replace('{names}', conflicts.join('、'))}`),
          )
        : null,
      inventoryBroken
        ? React.createElement(
            'div',
            { className: 'ss-banner' },
            React.createElement('span', null, t('panelInventoryRestart')),
          )
        : inventory && inventory.warning
          ? React.createElement(
              'div',
              { className: 'ss-banner' },
              React.createElement('span', null, `${t('panelInventoryUnavailable')} ${String(inventory.warning)}`),
            )
          : null,
      React.createElement(
        'div',
        { className: 'ss-toolbar' },
        React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: presetLean }, t('presetLean')),
        React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: presetAll }, t('presetAll')),
        hiddenIds.has(PLUGINS_PANEL_ID)
          ? React.createElement(
              'button',
              { type: 'button', className: 'ss-chip', onClick: () => bridge.openPanel(PLUGINS_PANEL_ID) },
              t('openPluginsPanel'),
            )
          : null,
      ),
      ),
      React.createElement(
        'div',
        { className: 'ss-panelslist', ref: panelsListRef, onScroll: handleRootScroll },
        React.createElement(
          'div',
          { className: 'ss-plugintoolbar' },
          React.createElement(
            'div',
            { className: 'ss-plugintoolbarcard' },
          React.createElement(
            'div',
            { className: 'ss-searchrow' },
            React.createElement('input', {
              className: 'ss-input',
              type: 'search',
              value: panelQuery,
              placeholder: t('panelsSearchPlaceholder'),
              'aria-label': t('panelsSearchPlaceholder'),
              onChange: (event) => {
                if (updatesOnly) exitUpdatesOnly(false);
                setPanelQuery(event.target.value);
              },
            }),
          ),
          React.createElement(
            'div',
            { className: 'ss-filterbar' },
            React.createElement(
              'div',
              { className: 'ss-scopefilter', role: 'group', 'aria-label': t('scopeFilterLabel') },
              [
                ['all', 'scopeAll'],
                ['global', 'scopeGlobal'],
                ['session', 'scopeSession'],
              ].map(([id, key]) =>
                React.createElement(
                  'button',
                  {
                    key: id,
                    type: 'button',
                    className: scopeFilter === id ? 'ss-chip active' : 'ss-chip',
                    'aria-pressed': scopeFilter === id ? 'true' : 'false',
                    onClick: () => {
                      if (updatesOnly) exitUpdatesOnly(false);
                      setScopeFilter(id);
                    },
                  },
                  t(key),
                ),
              ),
              React.createElement('span', { className: 'ss-filterdivider', 'aria-hidden': 'true' }),
              [
                ['enabled', 'statusEnabled'],
                ['disabled', 'statusDisabled'],
              ].map(([id, key]) =>
                React.createElement(
                  'button',
                  {
                    key: id,
                    type: 'button',
                    className: statusFilter === id ? 'ss-chip active' : 'ss-chip',
                    'aria-pressed': statusFilter === id ? 'true' : 'false',
                    onClick: () => {
                      if (updatesOnly) exitUpdatesOnly(false);
                      setStatusFilter((current) => (current === id ? 'all' : id));
                    },
                  },
                  t(key),
                ),
              ),
              React.createElement('span', { className: 'ss-filterdivider', 'aria-hidden': 'true' }),
              [
                ['all', 'originAll'],
                ['builtin', 'panelBuiltin'],
                ['official', 'panelOfficial'],
                ['thirdparty', 'panelThirdParty'],
                ['local', 'panelLocal'],
                ['preset', 'panelPreset'],
              ].map(([id, key]) =>
                React.createElement(
                  'button',
                  {
                    key: 'origin-' + id,
                    type: 'button',
                    className: originFilter === id ? 'ss-chip active' : 'ss-chip',
                    'aria-pressed': originFilter === id ? 'true' : 'false',
                    onClick: () => {
                      if (updatesOnly) exitUpdatesOnly(false);
                      setOriginFilter(id);
                    },
                  },
                  t(key),
                ),
              ),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-chip ss-checkupdates' + (updatesBusy ? ' busy' : ''),
                disabled: updatesBusy || inventoryBroken,
                title: updatesError || t('panelUpdateCheckHint'),
                onClick: runUpdateCheck,
              },
              React.createElement(RefreshIcon, { size: 14, className: 'ss-checkupdates-icon' }),
              t(updatesBusy ? 'panelUpdatesChecking' : 'panelCheckUpdates'),
            ),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-chip ss-expandall',
                disabled: detailKeys.length === 0,
                'aria-pressed': anyDetailsExpanded ? 'true' : 'false',
                onClick: toggleAllDetails,
              },
              t(anyDetailsExpanded ? 'collapseAllDetails' : 'expandAllDetails'),
            ),
          ),
        ),
        ),
        pendingUpdates.length > 0 && !updatesBannerClosed
          ? React.createElement(UpdateBanner, {
              t,
              rows: pendingUpdateRows,
              filtered: updatesOnly,
              onShowAll: () => exitUpdatesOnly(true),
              onClose: () => {
                setUpdatesBannerClosed(true);
                if (updatesOnly) exitUpdatesOnly(true);
              },
            })
          : null,
        React.createElement(
        'div',
        { className: cx('ss-card ss-plugincard', !othersExpanded && otherPlugins.length > 0 && 'ss-plugincard-collapsed') },
        pendingUpdates.length === 0 && (!filtering || visiblePanels.length + orphanPanels.length > 0)
          ? React.createElement('div', { className: 'ss-band' })
          : null,
        !filtering || visiblePanels.length + orphanPanels.length > 0
          ? React.createElement(
              'div',
              { className: 'ss-sectiontitle' },
              t('enabledPanelsTitle') + '（' + (visiblePanels.length + orphanPanels.length) + '）',
            )
          : null,
        panels.length === 0 && orphanPanels.length === 0
          ? React.createElement('div', { className: 'ss-empty' }, t('loading'))
          : visiblePanels.length === 0 && orphanPanels.length === 0
            ? noMatches
              ? React.createElement('div', { className: 'ss-empty' }, t('panelsSearchEmpty'))
              : filtering
                ? null
                : React.createElement('div', { className: 'ss-empty' }, t('loading'))
            : visiblePanels.map((panel) => {
              const item = findInventory(panel);
              const expanded = expandedPanels.has(panel.id);
              const tagHovered = Boolean(updateTagKeyOf(panel.id, item)) && updateTagHoverKey === updateTagKeyOf(panel.id, item);
              const row = React.createElement(
                'div',
                { className: 'ss-panelrow' },
                React.createElement('span', { className: 'ss-panelglyph' }, React.createElement(PanelGlyph, { component: panel.component, size: 15 })),
                React.createElement(
                  Tip,
                  { text: expanded ? t('panelCollapse') : t('panelExpand'), followPointer: true, muted: tagHovered },
                  React.createElement(
                    'div',
                    {
                      className: 'ss-panelmain',
                      role: 'button',
                      tabIndex: 0,
                      onClick: () => togglePanelDetails(panel.id),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          togglePanelDetails(panel.id);
                        }
                      },
                    },
                    React.createElement('span', { className: 'ss-panellabel' }, panel.label || panel.id),
                    renderPanelInlineMeta(panel.id, item),
                    effectTagOf(item),
                  ),
                ),
                ...managementControls(item, panel.id),
                React.createElement(Switch, {
                  checked: !hiddenIds.has(panel.id),
                  label: t('panelEntryToggle').replace('{name}', panel.label || panel.id),
                  title: t('panelEntryHint'),
                  disabled: busy,
                  onChange: () => togglePanel(panel.id),
                }),
                React.createElement(
                  Tip,
                  { text: expanded ? t('panelCollapse') : t('panelExpand') },
                  React.createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'ss-expand',
                      'aria-expanded': expanded ? 'true' : 'false',
                      onClick: (event) => {
                        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                        togglePanelDetails(panel.id);
                      },
                    },
                    React.createElement(ChevronDownIcon, { className: expanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
                  ),
                ),
              );
              return React.createElement(
                'div',
                { key: panel.id, className: 'ss-panelitem' },
                row,
                renderDetailBlock(panel.id, () => panelDetails(panel, item)),
              );
            }),
        orphanPanels.map(({ item, memory }) => {
          const rowKey = 'orphan:' + normalizeName(item.entryId || item.key || item.moduleName);
          const expanded = expandedPanels.has(rowKey);
          const tagHovered = Boolean(updateTagKeyOf(null, item)) && updateTagHoverKey === updateTagKeyOf(null, item);
          const row = React.createElement(
            'div',
            { className: 'ss-panelrow' },
            React.createElement(
              'span',
              { className: 'ss-panelglyph' },
              React.createElement(PanelGlyph, { component: memory.component, size: 15 }),
            ),
            React.createElement(
              Tip,
              { text: expanded ? t('panelCollapse') : t('panelExpand'), followPointer: true, muted: tagHovered },
              React.createElement(
                'div',
                {
                  className: 'ss-panelmain',
                  role: 'button',
                  tabIndex: 0,
                  onClick: () => togglePanelDetails(rowKey),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      togglePanelDetails(rowKey);
                    }
                  },
                },
                React.createElement('span', { className: 'ss-panellabel' }, memory.label || pluginDisplayName(item)),
                renderPanelInlineMeta(null, item),
                effectTagOf(item),
              ),
            ),
            ...managementControls(item, null),
            React.createElement(
              Tip,
              { text: expanded ? t('panelCollapse') : t('panelExpand') },
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-expand',
                  'aria-expanded': expanded ? 'true' : 'false',
                  onClick: (event) => {
                    if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                    togglePanelDetails(rowKey);
                  },
                },
                React.createElement(ChevronDownIcon, { className: expanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
              ),
            ),
          );
          return React.createElement(
            'div',
            { key: rowKey, className: 'ss-panelitem' },
            row,
            renderDetailBlock(rowKey, () => pluginDetails(item)),
          );
        }),
        !filtering ? fixedEntryRows() : null,
        otherPlugins.length > 0
          ? React.createElement(
              React.Fragment,
              { key: 'others' },
              !filtering || visiblePanels.length + orphanPanels.length > 0
                ? React.createElement('div', { className: 'ss-band' })
                : null,
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-sectiontitle ss-sectiontoggle',
                  'aria-expanded': othersExpanded ? 'true' : 'false',
                  onClick: () => setOthersOpen((open) => !open),
                },
                React.createElement('span', null, t('othersTitle') + '（' + otherPlugins.length + '）'),
                React.createElement(ChevronDownIcon, { className: othersExpanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
              ),
              othersExpanded ? otherRows.map(({ item, stateKey }, index) => {
                const rowKey = stateKey;
                const expanded = expandedPanels.has(rowKey);
                const tagHovered = Boolean(updateTagKeyOf(null, item)) && updateTagHoverKey === updateTagKeyOf(null, item);
                const row = React.createElement(
                  'div',
                  { className: 'ss-panelrow' },
                  React.createElement('span', { className: 'ss-panelglyph' }, React.createElement(PanelGlyph, { component: officialPluginsGlyph, size: 15 })),
                  React.createElement(
                    Tip,
                    { text: expanded ? t('panelCollapse') : t('panelExpand'), followPointer: true, muted: tagHovered },
                    React.createElement(
                      'div',
                      {
                        className: 'ss-panelmain',
                        role: 'button',
                        tabIndex: 0,
                        onClick: () => togglePanelDetails(rowKey),
                        onKeyDown: (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            togglePanelDetails(rowKey);
                          }
                        },
                      },
                      React.createElement('span', { className: 'ss-panellabel' }, pluginDisplayName(item)),
                      renderPanelInlineMeta(null, item),
                      effectTagOf(item),
                    ),
                  ),
                  ...managementControls(item, null),
                  React.createElement(
                    Tip,
                    { text: expanded ? t('panelCollapse') : t('panelExpand') },
                    React.createElement(
                      'button',
                      {
                        type: 'button',
                        className: 'ss-expand',
                        'aria-expanded': expanded ? 'true' : 'false',
                        onClick: (event) => {
                          if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
                          togglePanelDetails(rowKey);
                        },
                      },
                      React.createElement(ChevronDownIcon, { className: expanded ? 'ss-expand-icon open' : 'ss-expand-icon' }),
                    ),
                  ),
                );
                return React.createElement(
                  'div',
                  { key: rowKey, className: 'ss-panelitem' },
                  row,
                  renderDetailBlock(rowKey, () => pluginDetails(item)),
                );
              }) : null,
            )
          : null,
        ),
      ),
    );
  };

  const updateNotify = (patch) => {
    const current = normalizeNotifySettings(
      boot && boot.state && boot.state.settings ? boot.state.settings.notifications : null,
    );
    const next = normalizeNotifySettings({ ...current, ...patch });
    setBoot((previous) =>
      previous
        ? {
            ...previous,
            state: {
              ...previous.state,
              settings: { ...((previous.state && previous.state.settings) || {}), notifications: next },
            },
          }
        : previous,
    );
    if (notifySaveTimerRef.current) clearTimeout(notifySaveTimerRef.current);
    notifySaveTimerRef.current = setTimeout(() => {
      notifySaveTimerRef.current = null;
      bridge.api('saveSettings', { settings: { notifications: next } }).catch((error) => {
        setToast({ text: (t('notifySaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)) });
      });
    }, 220);
  };

  const resetNotify = async () => {
    const previous = normalizeNotifySettings(notifySettings);
    if (notifySaveTimerRef.current) {
      clearTimeout(notifySaveTimerRef.current);
      notifySaveTimerRef.current = null;
    }
    const defaults = normalizeNotifySettings(null);
    setBoot((previousBoot) =>
      previousBoot
        ? {
            ...previousBoot,
            state: {
              ...previousBoot.state,
              settings: { ...((previousBoot.state && previousBoot.state.settings) || {}), notifications: defaults },
            },
          }
        : previousBoot,
    );
    try {
      await bridge.api('saveSettings', { settings: { notifications: defaults } });
      setToast({ text: t('notifyResetDone'), undoValue: { kind: 'notify', settings: previous } });
    } catch (error) {
      setToast({ text: (t('notifySaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)) });
    }
  };

  // Status feedback on the notification page uses the shared top-center note
  // (same as the plugin page's 全部显示 / save actions), not the bottom toast.
  const notifyNote = (target, text, tone) => {
    if (typeof showActionNote === 'function') showActionNote(target || null, text, tone);
    else setToast({ text });
  };

  const grantNotifications = async (event) => {
    setNotifyBusy(true);
    try {
      const permission = await requestNotificationPermission();
      setNotifyPermission(permission);
      if (permission === 'granted') notifyNote(event && event.currentTarget, t('notifyPermissionGrantedToast'), 'success');
      else if (permission === 'denied') notifyNote(event && event.currentTarget, t('notifyPermissionDeniedToast'), 'warning');
    } finally {
      setNotifyBusy(false);
    }
  };

  const recheckNotifications = (event) => {
    const next = notificationPermission();
    setNotifyPermission(next);
    const text = next === 'granted'
      ? t('notifyPermissionGrantedToast')
      : next === 'denied' ? t('notifyRecheckDenied') : t('notifyRecheckDefault');
    notifyNote(event && event.currentTarget, text, next === 'granted' ? 'success' : 'warning');
    return next;
  };

  const sendTestNotification = (event) => {
    const title = t('notifyTestTitle');
    const body = t('notifyTestBody');
    const delivered = showDesktopNotification(title, body, 'dsh-keeper-test', () => notifyOpenSession(''));
    notifyNote(
      event && event.currentTarget,
      delivered ? t('notifyTestSent') : t('notifyTestFailed'),
      delivered ? 'warning' : 'error',
    );
    // The test button is a preview: it always pops the notification and plays the
    // tone, even while every reminder channel is switched off.
    void playNotificationSound(bridge, 'done', { ...notifySettings, enabled: true, system: true, sound: 'system' });
  };

  const previewNotifySound = (kind) => {
    void playNotificationSound(bridge, kind === 'error' || kind === 'stopped' ? 'error' : 'done', notifySettings);
  };

  const pickNotifySound = (group) => {
    pendingSoundGroupRef.current = group;
    const input = notifyFileRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const uploadNotifySound = async (group, file) => {
    if (!file) return;
    if (typeof file.size === 'number' && file.size > 2 * 1024 * 1024) {
      notifyNote(null, t('notifySoundTooLarge'), true);
      return;
    }
    setNotifyBusy(true);
    try {
      const data = await readFileAsBase64(file);
      const result = await bridge.api('saveNotificationSound', { kind: group, name: file.name, data });
      const nextSounds = {
        ...notifySettings.sounds,
        [group]: { name: result && result.name ? result.name : file.name },
      };
      await updateNotify({ sounds: nextSounds });
      notifyNote(null, t('notifySoundSaved'));
      void playNotificationSound(bridge, group === 'interrupt' ? 'error' : 'done', {
        ...notifySettings,
        sounds: nextSounds,
      });
    } catch (error) {
      setToast({
        text: (t('notifySoundSaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)),
      });
    } finally {
      setNotifyBusy(false);
    }
  };

  const clearNotifySound = async (group) => {
    setNotifyBusy(true);
    try {
      await bridge.api('clearNotificationSound', { kind: group });
      const nextSounds = { ...notifySettings.sounds, [group]: { name: '' } };
      await updateNotify({ sounds: nextSounds });
      notifyNote(null, t('notifySoundResetDone'));
    } catch (error) {
      setToast({
        text: (t('notifySoundSaveFailed') || 'save failed') + ': ' + (error && error.message ? error.message : String(error)),
      });
    } finally {
      setNotifyBusy(false);
    }
  };

  const renderNotifyTab = () => {
    const permission = notifyPermission;
    const permissionLabel =
      permission === 'granted'
        ? t('notifyStatusGranted')
        : permission === 'denied'
          ? t('notifyStatusDenied')
          : permission === 'unsupported'
            ? t('notifyStatusUnsupported')
            : t('notifyStatusDefault');
    const permissionText =
      permission === 'granted'
        ? t('notifyStatusGrantedText')
        : permission === 'denied'
          ? t('notifyStatusDeniedText')
          : permission === 'unsupported'
            ? t('notifyStatusUnsupportedText')
            : t('notifyStatusDefaultText');
    const soundOn = notifySettings.sound !== 'none';
    // The 提醒事件 card is gone: task-state events are always reminded, so the
    // only remaining state is whether any channel (banner / sound) is on.
    // The footer reset applies to the whole page, so it is only actionable once
    // at least one option differs from the defaults.
    const notifyDefaults = notifySettingsAreDefault(notifySettings);
    const quiet = notifySettings.quiet || { enabled: false, start: '22:00', end: '08:00' };
    const row = (label, hint, control, style) =>
      React.createElement(
        'div',
        { className: 'ss-field', style },
        React.createElement(
          'div',
          { className: 'ss-fieldlabel' },
          label,
          hint ? React.createElement('small', null, hint) : null,
        ),
        control,
      );
    const toggle = (key, label, hint, locked, checkedOverride) =>
      row(
        label,
        hint,
        React.createElement(Switch, {
          checked:
            typeof checkedOverride === 'boolean' ? checkedOverride : notifySettings[key] === true,
          label,
          disabled: notifyBusy || locked === true,
          title: hint,
          onChange: (value) => updateNotify({ [key]: value }),
        }),
      );
    // Like `toggle`, but the hint stays visible text only and the switch gets
    // no tooltip (used by rows whose explanation is already self-explanatory).
    const togglePlain = (key, label, hint, locked, checkedOverride) =>
      row(
        label,
        hint,
        React.createElement(Switch, {
          checked:
            typeof checkedOverride === 'boolean' ? checkedOverride : notifySettings[key] === true,
          label,
          disabled: notifyBusy || locked === true,
          onChange: (value) => updateNotify({ [key]: value }),
        }),
      );
    // Like `toggle`, but keeps the explanation as visible text instead of a
    // tooltip (used when the row already renders its own description). The
    // master switch passes its own onChange because it aggregates both channels.
    const toggleText = (key, label, hint, onChange) =>
      row(
        label,
        hint,
        React.createElement(Switch, {
          checked: notifySettings[key] === true,
          label,
          disabled: notifyBusy,
          onChange: onChange || ((value) => updateNotify({ [key]: value })),
        }),
      );
    // Channel switches sit stacked at the right edge of the "提醒方式" row:
    // label on the left of each switch, both switches right-aligned together.
    const channelSwitch = (checked, label, hint, onChange, icon) =>
      React.createElement(
        'div',
        { className: 'ss-channel' },
        React.createElement('span', { className: 'ss-channellabel' }, icon || null, label),
        React.createElement(Switch, {
          checked,
          label,
          title: hint,
          disabled: notifyBusy,
          onChange,
        }),
      );
    // The master switch is the aggregate of the two channels: turning it off
    // clears both, turning it on restores the last non-empty combination, and
    // the last channel going off flips it off (normalize keeps that invariant).
    const setMaster = (on) => {
      if (!on) {
        updateNotify({ enabled: false, system: false, sound: 'none' });
        return;
      }
      const last = notifySettings.lastChannels;
      updateNotify({ enabled: true, system: last.banner, sound: last.sound ? 'system' : 'none' });
    };
    const setChannel = (field, value) => {
      const banner = field === 'banner' ? value : notifySettings.system;
      const soundOn = field === 'sound' ? value : notifySettings.sound !== 'none';
      const anyOn = banner || soundOn;
      updateNotify({
        system: banner,
        sound: soundOn ? 'system' : 'none',
        enabled: anyOn,
        lastChannels: anyOn ? { banner, sound: soundOn } : notifySettings.lastChannels,
      });
    };
    const bannerChannel = channelSwitch(
      notifySettings.system,
      t('notifyChannelBanner'),
      t('notifySystemHint'),
      (value) => setChannel('banner', value),
      React.createElement(BannerIcon),
    );
    const soundChannel = channelSwitch(
      notifySettings.sound !== 'none',
      t('notifyChannelSound'),
      t('notifySoundHint'),
      (value) => setChannel('sound', value),
      React.createElement(SpeakerIcon),
    );
    const soundRow = (group, label) => {
      const entry = notifySettings.sounds[group] || { name: '' };
      const subtitle = entry.name ? entry.name : t('notifySoundDefault');
      return React.createElement(
        'div',
        { className: 'ss-soundrow', key: `${group}-${label}` },
        React.createElement('span', { className: 'ss-soundicon' }, React.createElement(NoteIcon, { size: 14 })),
        React.createElement(
          'div',
          { className: 'ss-soundmain' },
          React.createElement('div', { className: 'ss-soundlabel' }, label),
          React.createElement('div', { className: 'ss-soundsub' }, subtitle),
        ),
        React.createElement(
          'div',
          { className: 'ss-soundactions' },
          React.createElement(
            Tip,
            { text: t('notifySoundPlay') },
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-iconbtn ss-soundbtn',
                onClick: () => previewNotifySound(group === 'interrupt' ? 'error' : 'done'),
                disabled: notifyBusy,
              },
              React.createElement(PlayIcon, { size: 15 }),
            ),
          ),
          React.createElement(
            Tip,
            { text: t('notifySoundPick') },
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-iconbtn ss-soundbtn',
                onClick: () => pickNotifySound(group),
                disabled: notifyBusy,
              },
              React.createElement(UploadIcon, { size: 15 }),
            ),
          ),
          entry.name
            ? React.createElement(
                Tip,
                { text: t('notifySoundClear') },
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-iconbtn ss-soundbtn',
                    onClick: () => clearNotifySound(group),
                    disabled: notifyBusy,
                  },
                  React.createElement(ResetIcon, { size: 15 }),
                ),
              )
            : null,
        ),
      );
    };
    return React.createElement(
      'div',
      null,
      React.createElement('div', { className: 'ss-hint ss-notifyintro' }, t('notifySubtitle')),
      React.createElement(
        'div',
        { className: 'ss-card ss-notifycard' + (notifyCollapsed ? ' ss-notifycard-collapsed' : '') },
        React.createElement(
          'h4',
          null,
          t('notifyCenter'),
          notifyUnreadCount(notifyLog) > 0
            ? React.createElement(
                'span',
                { className: 'ss-notifycount' },
                ' · ',
                t('notifyUnreadN').split('{n}')[0],
                React.createElement('b', null, String(notifyUnreadCount(notifyLog))),
                t('notifyUnreadN').split('{n}')[1],
              )
            : null,
          notifyCollapsed && notifyLog.length > 0
            ? React.createElement(
                'span',
                { className: 'ss-notifycollapsedcount' },
                t('notifyCollapsedCount').replace('{n}', String(notifyLog.length)),
              )
            : null,
          notifyCollapsed || notifyLog.length > 0
            ? React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-notifytoggle',
                  'aria-expanded': !notifyCollapsed,
                  onClick: () => {
                    const next = !notifyCollapsed;
                    setNotifyCollapsed(next);
                    writeUiPrefs({ notifyCollapsed: next });
                  },
                },
                React.createElement(ChevronDownIcon, {
                  size: 12,
                  className: 'ss-notifychevron' + (notifyCollapsed ? '' : ' open'),
                }),
                React.createElement('span', null, notifyCollapsed ? t('notifyExpand') : t('notifyCollapse')),
              )
            : null,
        ),
        React.createElement(
          'div',
          { className: 'ss-notifybody' },
          React.createElement(
            'div',
            { className: 'ss-notifybodyinner' },
            React.createElement('div', { className: 'ss-hint' }, t('notifyCenterHint')),
        row(
          t('notifyRecordLabel'),
          t('notifyRecordHint'),
          React.createElement(Switch, {
            checked: notifySettings.recordEnabled !== false,
            label: t('notifyRecordLabel'),
            disabled: notifyBusy,
            onChange: (value) => updateNotify({ recordEnabled: value }),
          }),
        ),
        React.createElement(
          'div',
          { className: 'ss-field ss-fieldstack' },
          React.createElement(
            'div',
            { className: 'ss-fieldlabel' },
            t('notifyRetentionLabel'),
            React.createElement('small', null, t('notifyRetentionHint')),
            React.createElement(
              'div',
              {
                className: 'ss-radios ss-radios-inline',
                role: 'radiogroup',
                'aria-label': t('notifyRetentionLabel'),
              },
              [
                { days: 7, label: t('notifyRetention7') },
                { days: 30, label: t('notifyRetention30') },
                { days: 90, label: t('notifyRetention90') },
                { days: 0, label: t('notifyRetentionForever') },
              ].map((option) =>
                React.createElement(
                  'label',
                  { className: 'ss-radio', key: option.days },
                  React.createElement('input', {
                    type: 'radio',
                    name: 'ss-notify-retention',
                    checked: Number(notifySettings.historyDays) === option.days,
                    disabled: notifyBusy,
                    onChange: () => {
                      updateNotify({ historyDays: option.days });
                      sweepNotifyLog(option.days);
                      setNotifyLog(readNotifyLog());
                    },
                  }),
                  option.label,
                ),
              ),
            ),
          ),
        ),
        notifyLog.length === 0
          ? React.createElement(
              'div',
              { className: 'ss-hint ss-notifylogempty' },
              t(notifySettings.recordEnabled === false ? 'notifyRecordOffEmpty' : 'notifyCenterEmpty'),
            )
          : React.createElement(
              'div',
              { className: 'ss-notifywrap' },
              React.createElement(
                'div',
                { className: 'ss-notifylog', ref: notifyLogRef, onScroll: handleNotifyScroll },
                notifyLog.slice(0, notifyShown).map((item) =>
                React.createElement(
                  'button',
                  {
                    key: item.id,
                    type: 'button',
                    className: 'ss-notifylogrow' + (item.read === true ? '' : ' unread'),
                    onClick: () => {
                      markNotifyLogRead([item.id]);
                      setNotifyLog(readNotifyLog());
                      if (item.sessionId) openSessionSafe(item.sessionId);
                    },
                  },
                  React.createElement(
                    'span',
                    { className: 'ss-notifylogkind' },
                    item.kind === 'done'
                      ? t('notifyDone')
                      : item.kind === 'cleanup'
                        ? t('notifyCleanup')
                        : item.kind === 'ask'
                          ? t('notifyAsk')
                          : t('notifyInterrupt'),
                  ),
                  React.createElement(
                    'span',
                    { className: 'ss-notifylogbody' },
                    React.createElement(
                      'span',
                      { className: 'ss-notifylogtitle' },
                      item.title || item.sessionId || '',
                    ),
                    item.workspace ? React.createElement('span', { className: 'ss-notifylogws' }, item.workspace) : null,
                    item.summary ? React.createElement('span', { className: 'ss-notifylogsum' }, item.summary) : null,
                  ),
                  item.muted ? React.createElement('span', { className: 'ss-badge ss-notifylogmuted' }, t('notifyMutedTag')) : null,
                  React.createElement('span', { className: 'ss-notifylogtime' }, fmtWhen(item.at)),
                ),
              ),
            ),
            notifyHint
              ? React.createElement(
                  'div',
                  {
                    key: notifyHint.key,
                    className: 'ss-notifyhint',
                    role: 'status',
                    'aria-live': 'polite',
                  },
                  notifyHint.text,
                )
              : null,
          ),
        React.createElement(
          'div',
          { className: 'ss-notifyactions', ref: notifyActionsRef },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn quiet',
              disabled: notifyLog.length === 0,
              onClick: () => {
                markNotifyLogRead();
                setNotifyLog(readNotifyLog());
              },
            },
            t('notifyMarkAllRead'),
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-btn quiet',
              disabled: notifyLog.length === 0,
              onClick: () => {
                setConfirm({
                  title: t('confirmClearNotifyTitle'),
                  icon: BellIcon,
                  body: t('confirmClearNotifyBody'),
                  confirmLabel: t('confirmClearNotifyAction'),
                  onConfirm: () => {
                    setConfirm(null);
                    clearNotifyLog();
                    setNotifyVisible(30);
                    setNotifyLog(readNotifyLog());
                  },
                });
              },
            },
            t('notifyClearHistory'),
          ),
          notifyLog.length > 0
            ? React.createElement(
                'span',
                { className: 'ss-notifytotal' },
                t('notifyTotalN').replace('{n}', String(notifyLog.length)),
                notifyShown < notifyLog.length && !notifyCollapsed
                  ? ' · ' + t('notifyShowingRecentN').replace('{n}', String(notifyShown))
                  : '',
              )
            : null,
        ),
        ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-card ss-notifycard' },
        React.createElement('h4', null, t('notifyDesktopTitle')),
        React.createElement(
          'div',
          {
            className: 'ss-permstrip' + (notifySettings.enabled ? '' : ' off'),
            role: 'status',
          },
          React.createElement('span', { className: `ss-dot ss-permdot ${permission}` }),
          React.createElement('span', { className: `ss-permstate ${permission}` }, permissionLabel),
          React.createElement('span', { className: 'ss-permtext' }, permissionText),
          React.createElement(
            'div',
            { className: 'ss-permactions' },
            React.createElement(
              'button',
              { type: 'button', className: 'ss-btn quiet', disabled: notifyBusy, onClick: recheckNotifications },
              t('notifyRecheck'),
            ),
            permission === 'granted'
              ? React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet', onClick: (event) => sendTestNotification(event) },
                  t('notifyTestShort'),
                )
              : null,
            permission === 'default'
              ? React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn', disabled: notifyBusy, onClick: (event) => grantNotifications(event) },
                  t('notifyRequestPermission'),
                )
              : null,
            permission === 'denied'
              ? React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'ss-btn',
                    ref: notifyHelpAnchorRef,
                    'aria-haspopup': 'dialog',
                    'aria-expanded': notifyHelpOpen,
                    onClick: () => setNotifyHelpOpen((open) => !open),
                  },
                  t('notifyHelp'),
                )
              : null,
          ),
        ),
        row(
          iconLabel(React.createElement(BellIcon), t('notifyEnabled')),
          t('notifyEnabledHint'),
          React.createElement(Switch, {
            checked: notifySettings.enabled === true,
            label: t('notifyEnabled'),
            disabled: notifyBusy,
            onChange: setMaster,
          }),
        ),
        row(
          t('notifyChannels'),
          t('notifyChannelsHint'),
          React.createElement('div', { className: 'ss-channelrow' }, bannerChannel, soundChannel),
          soundOn ? undefined : { borderBottom: 'none' },
        ),
        React.createElement(
          Collapse,
          { open: soundOn },
          row(
            t('notifyVolume'),
            null,
            React.createElement(
              'div',
              { className: 'ss-volumewrap' },
              React.createElement('input', {
                type: 'range',
                className: 'ss-volumerange',
                min: 0,
                max: 100,
                step: 1,
                value: notifySettings.volume,
                disabled: notifyBusy,
                onChange: (event) => updateNotify({ volume: Number(event.target.value) }),
              }),
              React.createElement('input', {
                type: 'number',
                className: 'ss-volumenum',
                min: 0,
                max: 100,
                step: 1,
                value: notifySettings.volume,
                disabled: notifyBusy,
                onChange: (event) => {
                  const next = Number(event.target.value);
                  updateNotify({
                    volume: Number.isFinite(next) ? Math.max(0, Math.min(100, Math.round(next))) : 100,
                  });
                },
              }),
              React.createElement('span', { className: 'ss-volumeunit' }, '%'),
            ),
            { alignItems: 'center', paddingTop: '14px', paddingBottom: '14px' },
          ),
          React.createElement('div', { className: 'ss-subhead ss-tonehead' }, t('notifySounds')),
          soundRow('normal', t('notifyDone')),
          soundRow('normal', t('notifyAsk')),
          soundRow('interrupt', t('notifyInterrupt')),
        ),
        // The behavior block follows the master switch only: turning the sound
        // channel off must not hide it. While the master switch is off it
        // collapses along with everything else and shows the switch as off.
        React.createElement(
          Collapse,
          { open: notifySettings.enabled },
          React.createElement(
            'div',
            { className: 'ss-subhead ss-behaviorsub' },
            t('notifyBehavior'),
          ),
          row(
            iconLabel(React.createElement(ExternalLinkIcon), t('notifyOpenOnClick')),
            t('notifyOpenOnClickHint'),
            React.createElement(Switch, {
              checked: notifySettings.enabled && notifySettings.openOnClick,
              label: t('notifyOpenOnClick'),
              disabled: notifyBusy,
              onChange: (value) => updateNotify({ openOnClick: value }),
            }),
          ),
        ),
      ),
      React.createElement(
        'div',
        { className: 'ss-card ss-notifycard ss-quietcard' },
        React.createElement('h4', null, t('quietTitle')),
        row(
          React.createElement(
            'span',
            { className: 'ss-fieldicon' },
            React.createElement(MoonIcon),
            t('quietEnabled'),
          ),
          t('quietEnabledHint'),
          React.createElement(Switch, {
            checked: quiet.enabled,
            label: t('quietEnabled'),
            disabled: notifyBusy,
            onChange: (value) => updateNotify({ quiet: { ...quiet, enabled: value } }),
          }),
          { borderBottom: 'none', paddingBottom: '6px' },
        ),
        React.createElement(
          Collapse,
          { open: quiet.enabled },
          React.createElement(
            'div',
            { className: 'ss-notifytimes' },
            React.createElement(
              'label',
              { className: 'ss-notifytime' },
              React.createElement('span', null, t('quietStart')),
              React.createElement('input', {
                type: 'time',
                value: quiet.start,
                disabled: notifyBusy,
                onChange: (event) => updateNotify({ quiet: { ...quiet, start: event.target.value } }),
              }),
            ),
            React.createElement(
              'label',
              { className: 'ss-notifytime' },
              React.createElement('span', null, t('quietEnd')),
              React.createElement('input', {
                type: 'time',
                value: quiet.end,
                disabled: notifyBusy,
                onChange: (event) => updateNotify({ quiet: { ...quiet, end: event.target.value } }),
              }),
            ),
          ),
        ),
        React.createElement('div', { className: 'ss-quiettimesep' }),
        row(
          React.createElement(
            'span',
            { className: 'ss-fieldicon' },
            React.createElement(BellOffIcon),
            t('muteDone'),
          ),
          t('muteDoneHint'),
          React.createElement(Switch, {
            checked: notifySettings.muteDone === true,
            label: t('muteDone'),
            disabled: notifyBusy,
            onChange: (value) => updateNotify({ muteDone: value }),
          }),
        ),
        row(
          React.createElement(
            'span',
            { className: 'ss-fieldicon' },
            React.createElement(FolderOffIcon),
            t('muteWorkspaces'),
          ),
          t('muteWorkspacesHint'),
          null,
          { borderBottom: 'none', paddingBottom: '8px' },
        ),
        (boot && Array.isArray(boot.workspaces) ? boot.workspaces : []).length === 0
          ? React.createElement('div', { className: 'ss-hint' }, t('noWorkspaces'))
          : React.createElement(
              'div',
              { className: 'ss-mutelist' },
              (boot.workspaces || []).map((workspace) =>
                React.createElement(
                  'label',
                  { key: workspace.id, className: 'ss-muteworkspace' },
                  React.createElement('input', {
                    type: 'checkbox',
                    checked: notifySettings.mutedWorkspaces.includes(workspace.id),
                    disabled: notifyBusy,
                    onChange: (event) => {
                      const set = new Set(notifySettings.mutedWorkspaces);
                      if (event.target.checked) set.add(workspace.id);
                      else set.delete(workspace.id);
                      updateNotify({ mutedWorkspaces: [...set] });
                    },
                  }),
                  workspace.title || workspace.name || workspace.id,
                ),
              ),
            ),
      ),
      React.createElement(
        'div',
        { className: 'ss-notifyfooter' },
        React.createElement(
          'button',
          { type: 'button', className: 'ss-btn quiet', onClick: resetNotify, disabled: notifyBusy || notifyDefaults },
          t('notifyReset'),
        ),
      ),
      React.createElement('input', {
        type: 'file',
        accept: 'audio/mpeg,audio/wav,audio/ogg',
        ref: notifyFileRef,
        style: { display: 'none' },
        onChange: (event) => {
          const file = event.target.files && event.target.files[0];
          void uploadNotifySound(pendingSoundGroupRef.current, file);
        },
      }),
    );
  };

  const renderStatsTab = () => {
    const metricField = statsMetric === 'messages' ? 'messageCount' : 'sizeBytes';
    const topRows = statsMetric === 'messages' ? stats.topByMessages : stats.topBySize;
    const maxTop = topRows.reduce((max, row) => Math.max(max, Number(row[metricField]) || 0), 0) || 1;
    const workspaceOptions = [];
    const seenWorkspaces = new Set();
    for (const session of sessions) {
      const id = String(session.workspaceId || '');
      if (!id || seenWorkspaces.has(id)) continue;
      seenWorkspaces.add(id);
      workspaceOptions.push({ id, title: session.workspaceTitle || id });
    }
    workspaceOptions.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    const metricValue = (session) =>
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
                    `${session.workspaceTitle || session.workspaceId || ''} · ${fmtBytes(Number(session.sizeBytes) || 0)} · ${Number(session.messageCount) || 0} ${t('statsColMessages')}`,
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
                  stats.workspaces.map((row) =>
                    React.createElement(
                      'tr',
                      { key: row.id || row.title },
                      React.createElement('td', null, row.title || row.id || '—'),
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
  };

  const tabs = [
    { id: 'sessions', label: `${t('tabSessions')} (${sessions.length})` },
    { id: 'notify', label: notifyUnreadCount(notifyLog) > 0 ? `${t('tabNotify')} (${notifyUnreadCount(notifyLog)})` : t('tabNotify') },
    { id: 'panels', label: t('tabPanels') },
    { id: 'trash', label: `${t('tabTrash')} (${trash.length})` },
  ];

  if (loadError && !boot) {
    return React.createElement(
      'div',
      { className: 'ss-root' },
      React.createElement(
        'div',
        { className: 'ss-page' },
        React.createElement('div', { className: 'ss-error' }, t('loadFailed').replace('{msg}', loadError)),
        React.createElement('button', { type: 'button', className: 'ss-btn', onClick: refresh }, t('retry')),
      ),
    );
  }

  const handleRootScroll = (event) => {
    const top = event && event.currentTarget ? event.currentTarget.scrollTop : 0;
    const next = top > 480;
    if (next !== showBackTop) setShowBackTop(next);
  };

  const backToTop = () => {
    const node = tab === 'panels' ? panelsListRef.current : paneRef.current || rootRef.current;
    if (!node) return;
    if (typeof node.scrollTo === 'function') node.scrollTo({ top: 0, behavior: 'smooth' });
    else node.scrollTop = 0;
  };

  return React.createElement(
    'div',
    { className: 'ss-root ss-main', ref: rootRef, onScroll: handleRootScroll },
    React.createElement(
      'div',
      { className: 'ss-page ss-page-main' },
      React.createElement(
        'div',
        { className: 'ss-head' },
        React.createElement(
          'div',
          { className: 'ss-headmain' },
          React.createElement(Logo, { size: 36 }),
          React.createElement(
            'div',
            null,
            React.createElement('h1', { className: 'ss-title' }, t('mainTitle')),
            React.createElement('div', { className: 'ss-sub' }, t('mainSubtitle')),
          ),
        ),
        React.createElement(
          'div',
          { className: 'ss-headside' },
          React.createElement(
            'div',
            { className: 'ss-actions' },
            runningCount > 0 ? React.createElement('span', { className: 'ss-badge running' }, `${t('running')} ${runningCount}`) : null,
            busy ? React.createElement('span', { className: 'ss-badge' }, t('busy')) : null,
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-iconbtn',
              'aria-label': t('settingsHint'),
              onClick: openSettings,
            },
            React.createElement(GearIcon, { size: 16 }),
          ),
        ),
      ),
      hidden.has(PANEL_ID)
        ? React.createElement(
            'div',
            { className: 'ss-banner' },
            React.createElement('span', null, t('entryHidden')),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'ss-btn',
                onClick: () => {
                  const next = new Set(hidden);
                  next.delete(PANEL_ID);
                  saveHidden(next);
                },
              },
              t('showEntry'),
            ),
          )
        : null,
      React.createElement(
        'div',
        { className: 'ss-tabs', role: 'tablist' },
        tabs.map((item) =>
          React.createElement(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id ? 'true' : 'false',
              className: cx('ss-tab', tab === item.id && 'active'),
              onClick: () => {
                hideRowPreview();
                setTab(item.id);
                setShowBackTop(false);
              },
            },
            item.label,
          ),
        ),
      ),
      !boot
        ? React.createElement(BootstrapSkeleton)
        : React.createElement(
            'div',
            { key: tab, className: 'ss-pane ss-pane-main ss-fade' },
            tab === 'panels'
              ? React.createElement('div', { className: 'ss-panelswrap' }, renderPanelsTab())
              : React.createElement(
                  'div',
                  { className: 'ss-tabscroll', ref: paneRef, onScroll: handleRootScroll },
                  React.createElement(
                    'div',
                    { className: 'ss-tabinner' },
                    tab === 'sessions'
                      ? renderSessionsTab()
                      : tab === 'trash'
                        ? renderTrashTab()
                        : renderNotifyTab(),
                  ),
                ),
          ),
    ),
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
          status:
            outcome.live === true && updatePhase
              ? (() => {
                  // The host reports a step only when it moves; a label that has
                  // not changed for a while reads as "still checking", so parks on
                  // a neutral wording instead of naming a stale step.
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
              : null,
          onCancel: outcome.onCancel || (() => setOutcome(null)),
          onConfirm: outcome.onConfirm || (() => setOutcome(null)),
        })
      : null,
    exportTarget || exportMerge
      ? React.createElement(ExportDialog, {
          t,
          formats: exportMerge ? mergeExportFormats() : EXPORT_FORMATS,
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
          blankCount: blankSessions.length,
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
    showBackTop
      ? React.createElement(
          Tip,
          { text: t('backToTop') },
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'ss-backtop',
              'aria-label': t('backToTop'),
              onClick: backToTop,
            },
            React.createElement(ArrowUpIcon, { size: 16 }),
          ),
        )
      : null,
    searchOpen || searchClosing
      ? React.createElement(
          React.Fragment,
          null,
          React.createElement('div', {
            className: 'ss-drawerscrim' + (searchClosing ? ' is-closing' : ''),
            style: searchScrimStyle || undefined,
            onClick: closeSearch,
          }),
          React.createElement(
            'aside',
            {
              className: 'ss-drawer' + (searchClosing ? ' is-closing' : ''),
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('searchTitle'),
              style: searchDrawerStyle || undefined,
            },
            searchRect
              ? React.createElement('div', {
                  className: 'ss-drawerresize',
                  role: 'separator',
                  'aria-orientation': 'vertical',
                  'aria-label': t('drawerResize'),
                  onPointerEnter: showDrawerTip,
                  onPointerMove: moveDrawerTip,
                  onPointerLeave: hideDrawerTip,
                  'aria-valuenow': searchDrawerWidth,
                  'aria-valuemin': DRAWER_MIN_WIDTH,
                  'aria-valuemax': Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, searchRect.width - 100)),
                  tabIndex: 0,
                  onPointerDown: (event) => {
                    hideDrawerTip();
                    startDrawerResize(event, searchRect);
                  },
                  onDoubleClick: resetDrawerWidth,
                  onKeyDown: (event) => onDrawerResizeKeyDown(event, searchRect),
                })
              : null,
            React.createElement(
              'div',
              { className: 'ss-drawerhead' },
              React.createElement('h3', null, t('searchTitle')),
              React.createElement(
                'div',
                { className: 'ss-draweractions' },
                Math.round(drawerWidth) !== DRAWER_DEFAULT_WIDTH
                  ? React.createElement(
                      'button',
                      { type: 'button', className: 'ss-btn quiet ss-icontextbtn ss-drawerreset', onClick: resetDrawerWidth },
                      t('drawerResetWidth'),
                    )
                  : null,
                React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet ss-iconbtn', 'aria-label': t('close'), onClick: closeSearch },
                  React.createElement('span', { className: 'ss-drawerclose', 'aria-hidden': 'true' }, '×'),
                ),
              ),
            ),
            React.createElement('div', { className: 'ss-drawerbody' }, renderSearchBody()),
          ),
        )
      : null,
    statsOpen || statsClosing
      ? React.createElement(
          React.Fragment,
          null,
          React.createElement('div', {
            className: 'ss-drawerscrim' + (statsClosing ? ' is-closing' : ''),
            style: statsScrimStyle || undefined,
            onClick: closeStats,
          }),
          React.createElement(
            'aside',
            {
              className: 'ss-drawer' + (statsClosing ? ' is-closing' : ''),
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('tabStats'),
              style: statsDrawerStyle || undefined,
            },
            statsRect
              ? React.createElement('div', {
                  className: 'ss-drawerresize',
                  role: 'separator',
                  'aria-orientation': 'vertical',
                  'aria-label': t('drawerResize'),
                  onPointerEnter: showDrawerTip,
                  onPointerMove: moveDrawerTip,
                  onPointerLeave: hideDrawerTip,
                  'aria-valuenow': statsDrawerWidth,
                  'aria-valuemin': DRAWER_MIN_WIDTH,
                  'aria-valuemax': Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, statsRect.width - 100)),
                  tabIndex: 0,
                  onPointerDown: (event) => {
                    hideDrawerTip();
                    startDrawerResize(event, statsRect);
                  },
                  onDoubleClick: resetDrawerWidth,
                  onKeyDown: (event) => onDrawerResizeKeyDown(event, statsRect),
                })
              : null,
            React.createElement(
              'div',
              { className: 'ss-drawerhead' },
              React.createElement('h3', null, t('tabStats')),
              React.createElement(
                'div',
                { className: 'ss-draweractions' },
                React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet ss-icontextbtn', onClick: exportStatsCsv },
                  t('statsExport'),
                ),
                Math.round(drawerWidth) !== DRAWER_DEFAULT_WIDTH
                  ? React.createElement(
                      'button',
                      { type: 'button', className: 'ss-btn quiet ss-icontextbtn ss-drawerreset', onClick: resetDrawerWidth },
                      t('drawerResetWidth'),
                    )
                  : null,
                React.createElement(
                  'button',
                  { type: 'button', className: 'ss-btn quiet ss-iconbtn', 'aria-label': t('close'), onClick: closeStats },
                  React.createElement('span', { className: 'ss-drawerclose', 'aria-hidden': 'true' }, '×'),
                ),
              ),
            ),
            React.createElement('div', { className: 'ss-drawerbody' }, renderStatsTab()),
          ),
        )
      : null,
    drawerTip
      ? React.createElement(
          'div',
          {
            className: 'ss-drawertip',
            role: 'tooltip',
            style: {
              left: Math.min(
                drawerTip.x + 14,
                Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 0) - 230),
              ),
              top: drawerTip.y + 18,
            },
          },
          t('drawerResizeHint'),
        )
      : null,
    toast
      ? React.createElement(Toast, {
          text: toast.text,
          actionLabel: toast.undoValue ? t('undo') : null,
          onAction: undo,
          onMouseEnter: () => setToastHovered(true),
          onMouseLeave: () => setToastHovered(false),
        })
      : null,
  );
}

/* ---------------------------------------------------------- settings page */

function backupFileNameNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `dsh-keeper-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.tar.gz`;
}

function BackupDialog(props) {
  const { t, bridge, pickDirectory, mode, preview, fallbackDir, onClose, onChanged } = props;
  const [panel, setPanel] = React.useState(mode === 'export' ? 'export' : 'list');
  const [list, setList] = React.useState([]);
  const [selected, setSelected] = React.useState('');
  const [info, setInfo] = React.useState(null);
  const [include, setInclude] = React.useState({ settings: true, trash: true, notifications: true, plugins: true });
  const [conflict, setConflict] = React.useState('skip');
  const [busy, setBusy] = React.useState(false);
  const [stages, setStages] = React.useState(null);
  const [pluginStates, setPluginStates] = React.useState({});
  const [done, setDone] = React.useState(false);
  const [restoreResult, setRestoreResult] = React.useState(null);
  const [error, setError] = React.useState('');
  const [saveDir, setSaveDir] = React.useState('');
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteAnchor, setDeleteAnchor] = React.useState(null);
  const [deletePos, setDeletePos] = React.useState(null);
  const deletePopRef = React.useRef(null);
  const deleteCancelRef = React.useRef(null);
  const fileInputRef = React.useRef(null);
  const [installCopied, setInstallCopied] = React.useState(false);
  const installCopiedRef = React.useRef(null);
  const closeDelete = () => { setDeleteTarget(null); setDeleteAnchor(null); setDeletePos(null); };
  const [backupName] = React.useState(() => backupFileNameNow());
  const [pathError, setPathError] = React.useState('');
  const cancelRef = React.useRef(false);

  let noticeCount = 0;
  try { noticeCount = readNotifyLog().length; } catch { noticeCount = 0; }
  const trashSize = Number(preview?.trash?.size) || 0;
  const estimate = 0.2 + trashSize / 1048576 + (include.notifications ? 0.05 : 0) + (include.plugins ? 0.02 : 0);
  const defaultDir = preview?.backupDir || fallbackDir || '';
  const effectiveDir = saveDir || defaultDir;
  const introParts = String(t('backupExportIntro')).split('{fmt}');

  React.useEffect(() => {
    if (mode !== 'restore') return undefined;
    let alive = true;
    (async () => {
      try {
        const files = await bridge.api('backupList', {});
        if (!alive) return;
        setList(Array.isArray(files) ? files : []);
        if (files && files[0]) setSelected(files[0].name);
      } catch (e) { if (alive) setError(e?.message || String(e)); }
    })();
    return () => { alive = false; };
  }, []);

  React.useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  React.useEffect(() => {
    if (!deleteTarget) return undefined;
    const onDown = (event) => {
      if (deletePopRef.current && deletePopRef.current.contains(event.target)) return;
      if (deleteAnchor && deleteAnchor.contains && deleteAnchor.contains(event.target)) return;
      closeDelete();
    };
    const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); closeDelete(); } };
    const onScroll = () => closeDelete();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [deleteTarget, deleteAnchor]);

  React.useLayoutEffect(() => {
    if (!deleteTarget || !deleteAnchor || !deletePopRef.current) return;
    const a = deleteAnchor.getBoundingClientRect();
    const b = deletePopRef.current.getBoundingClientRect();
    const margin = 8;
    let left = a.left + a.width / 2 - b.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - b.width - margin));
    let top = a.top - b.height - margin;
    let side = 'top';
    if (top < margin) { top = a.bottom + margin; side = 'bottom'; }
    setDeletePos({ left, top, side });
  }, [deleteTarget, deleteAnchor, deleting]);

  React.useEffect(() => {
    if (deleteTarget && deleteCancelRef.current) deleteCancelRef.current.focus();
  }, [deleteTarget]);

  const doExport = async () => {
    setBusy(true); setError('');
    try {
      const result = await bridge.api('backupCreate', {
        trash: include.trash,
        notifications: include.notifications,
        notificationLog: include.notifications ? readNotifyLog() : [],
        plugins: include.plugins,
        dir: effectiveDir || undefined,
        name: backupName,
      });
      if (onChanged) onChanged();
      onClose();
      showActionNote(
        null,
        t('backupExportedToast').replace('{name}', String(result?.name || t('backupExportTitle'))),
        false,
      );
    } catch (e) { setError(e?.message || String(e)); }
    finally { setBusy(false); }
  };

  const deleteBackup = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true); setError('');
    try {
      await bridge.api('backupDelete', { name: deleteTarget.name });
      closeDelete();
      const files = await bridge.api('backupList', {});
      const next = Array.isArray(files) ? files : [];
      setList(next);
      setSelected((current) => next.some((file) => file.name === current) ? current : (next[0]?.name || ''));
      if (onChanged) onChanged();
    } catch (e) { setError(e?.message || String(e)); }
    finally { setDeleting(false); }
  };

  const pick = async (name) => {
    setSelected(name);
    if (mode !== 'restore') return;
    setBusy(true); setError('');
    try {
      const value = await bridge.api('backupInspect', { name });
      setInfo(value);
      setPanel('preview');
    } catch (e) { setError(e?.message || String(e)); }
    finally { setBusy(false); }
  };

  const chooseOtherFile = () => {
    if (busy) return;
    if (!fileInputRef.current) return;
    fileInputRef.current.value = '';
    fileInputRef.current.click();
  };

  const onFilePicked = async (event) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    if (input) input.value = '';
    if (!file) return;
    if (!/\.tar\.gz$/i.test(file.name)) { setError(t('backupPickOtherInvalid')); return; }
    setSelected('');
    setBusy(true); setError('');
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('read failed'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : '';
      if (!base64) throw new Error(t('backupPickOtherInvalid'));
      const imported = await bridge.api('backupImport', { name: file.name, data: base64 });
      const inspected = await bridge.api('backupInspect', { name: imported.name });
      setList((current) => [{ name: imported.name, size: imported.size, mtime: Date.now() }].concat(current.filter((item) => item.name !== imported.name)));
      setInfo(inspected);
      setPanel('preview');
      if (onChanged) onChanged();
    } catch (e) {
      const message = e?.message || String(e);
      setError(/Unknown method:\s*backupImport/.test(message) ? t('backupNeedRestart') : message);
    }
    finally { setBusy(false); }
  };

  const copyInstallCommands = () => {
    const missing = (info?.plugins || []).filter((item) => !item.installed);
    const text = missing.length
      ? missing.map((item) => `pnpm add ${item.name}@${item.version || 'latest'}`).join('\n')
      : t('backupNoMissingPlugins');
    void copyPlainText(text).then(() => {
      setInstallCopied(true);
      if (installCopiedRef.current) clearTimeout(installCopiedRef.current);
      installCopiedRef.current = setTimeout(() => setInstallCopied(false), 1800);
    });
  };

  const chooseDir = async () => {
    if (busy) return;
    if (typeof pickDirectory !== 'function') {
      setSaveDir(defaultDir);
      setPathError(t('backupPickDirFailed'));
      return;
    }
    try {
      const picked = await pickDirectory();
      if (typeof picked === 'string' && picked.trim()) {
        setSaveDir(picked.trim());
        setPathError('');
        return;
      }
      // 用户取消：保持当前路径，不报错。
      setPathError('');
    } catch {
      setSaveDir(defaultDir);
      setPathError(t('backupPickDirFailed'));
    }
  };

  const runRestore = async () => {
    setBusy(true); setError('');
    cancelRef.current = false;
    setPluginStates({});
    setDone(false);
    setRestoreResult(null);
    const plan = {
      settings: include.settings ? 'pending' : 'skip',
      trash: include.trash ? 'pending' : 'skip',
      notifications: include.notifications ? 'pending' : 'skip',
      plugins: include.plugins && Array.isArray(info?.plugins) && info.plugins.length > 0 ? 'pending' : 'skip',
    };
    setStages({ ...plan });
    const base = { name: selected, path: info?.source || undefined, conflict };
    const merged = { settings: false, trash: { added: 0, skipped: 0, overwritten: 0, renamed: 0 }, notifications: [], plugins: [] };
    const publish = () => setRestoreResult({ ...merged, trash: { ...merged.trash }, notifications: [...merged.notifications], plugins: [...merged.plugins] });
    const runStep = async (step, flags) => {
      if (plan[step] === 'skip') return null;
      setStages((s) => ({ ...s, [step]: 'running' }));
      try {
        const value = await bridge.api('backupRestore', { ...base, ...flags, step });
        setStages((s) => ({ ...s, [step]: 'done' }));
        return value;
      } catch (e) {
        setStages((s) => ({ ...s, [step]: 'fail' }));
        throw e;
      }
    };
    try {
      const settingsValue = await runStep('settings', { settings: true });
      if (settingsValue) { merged.settings = true; publish(); }
      const trashValue = await runStep('trash', { trash: true });
      if (trashValue?.trash) { merged.trash = { ...merged.trash, ...trashValue.trash }; publish(); }
      const notifyValue = await runStep('notifications', { notifications: true });
      if (notifyValue) {
        merged.notifications = Array.isArray(notifyValue.notifications) ? notifyValue.notifications : [];
        publish();
        try {
          const current = readNotifyLog();
          const ids = new Set(current.map((item) => item.id));
          const incoming = merged.notifications.filter((item) => item && item.id && !ids.has(item.id));
          if (incoming.length > 0) publishNotifyLog([...incoming, ...current].slice(0, 500));
        } catch {
          /* notification merge is best-effort */
        }
      }
      if (plan.plugins !== 'skip') {
        setStages((s) => ({ ...s, plugins: 'running' }));
        const plugins = Array.isArray(info?.plugins) ? info.plugins : [];
        let failed = 0;
        for (const item of plugins) {
          if (cancelRef.current) {
            setPluginStates((s) => ({ ...s, [item.name]: { status: 'cancelled' } }));
            continue;
          }
          if (item.installed) {
            setPluginStates((s) => ({ ...s, [item.name]: { status: 'keep', version: item.currentVersion } }));
            continue;
          }
          setPluginStates((s) => ({ ...s, [item.name]: { status: 'installing' } }));
          try {
            const value = await bridge.api('installPlugin', { name: item.name, version: item.version, enabled: item.enabled !== false });
            if (value?.ok) setPluginStates((s) => ({ ...s, [item.name]: { status: 'ok' } }));
            else { failed += 1; setPluginStates((s) => ({ ...s, [item.name]: { status: 'err', message: value?.result?.message || '' } })); }
          } catch (e) {
            failed += 1;
            setPluginStates((s) => ({ ...s, [item.name]: { status: 'err', message: e?.message || String(e) } }));
          }
        }
        setStages((s) => ({ ...s, plugins: failed ? 'fail' : 'done' }));
      }
      setDone(true);
      if (onChanged) onChanged();
    } catch (e) {
      setError(e?.message || String(e));
      setDone(true);
    } finally { setBusy(false); }
  };

  const h = React.createElement;
  const closeBtn = h('button', { type: 'button', className: 'ss-bkclose', 'aria-label': t('backupClose'), onClick: () => { if (!busy) onClose(); } },
    h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': 'true' },
      h('path', { d: 'M3 3l6 6M9 3l-6 6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' })));

  const backupPluginName = (item) => item?.titleZh || item?.titleEn || (typeof item?.title === 'string' ? item.title : '') || item?.name || '';
  const backupPluginLabel = (item) => {
    const title = backupPluginName(item);
    const name = String(item?.name || '');
    const withPkg = Boolean(name) && title !== name && !title.toLowerCase().includes(name.toLowerCase());
    const text = withPkg ? `${title}（${name}）` : title;
    return h(Tip, { text, overflowOnly: true, delay: 300, bubbleClass: 'ss-tip-name' },
      h('span', { className: 'pnamemain' }, title, withPkg ? h('span', { className: 'pkg' }, `（${name}）`) : null));
  };

  const checkbox = (key, label, hint, meta, disabled) => h('label', { className: 'ss-bkcheck' },
    h('input', { type: 'checkbox', checked: include[key], disabled: disabled || busy, onChange: (e) => setInclude((s) => ({ ...s, [key]: e.target.checked })) }),
    h('span', { className: 'ss-bkmain' }, label,
      hint ? h('span', { className: 'ss-bkmeta', style: { display: 'block', marginTop: 2 } }, hint) : null),
    meta ? h('span', { className: 'ss-bkcheckmeta' }, meta) : null);

  const stageRow = (label, status, meta) => h('div', { className: 'ss-bkstage' + (status ? ' ' + status : '') },
    h('span', { className: 'sicon' }, status === 'done' ? '✓' : status === 'fail' ? '!' : ''),
    h('span', null, label),
    h('span', { className: 'smeta' }, meta || ''));

  const restoreStarted = Boolean(stages);
  const failedPluginCount = Object.values(pluginStates).filter((value) => value.status === 'err').length;
  const keepText = (item) => (item.currentVersion ? t('backupKeep').replace('{v}', item.currentVersion) : t('backupKept'));
  const pluginStatusOf = (item) => {
    if (!restoreStarted) {
      return !item.installed ? t('backupInstall') : item.currentVersion === item.version ? t('backupAlready') : keepText(item);
    }
    const state = pluginStates[item.name]?.status || (item.installed ? 'keep' : 'pending');
    if (state === 'installing') return t('loading');
    if (state === 'ok') return t('backupInstalled');
    if (state === 'err') return t('backupInstallFailed').replace('{reason}', pluginStates[item.name]?.message || '');
    if (state === 'cancelled') return t('backupCancelled');
    if (state === 'keep') return keepText(item);
    return t('backupInstall');
  };
  const pluginStatusClass = (item) => {
    if (!restoreStarted) return '';
    const state = pluginStates[item.name]?.status;
    return state === 'ok' ? ' ok' : state === 'err' ? ' err' : '';
  };
  const installedNow = Object.values(pluginStates).filter((value) => value.status === 'ok').length;
  const failedNow = Object.values(pluginStates).filter((value) => value.status === 'err').length;
  const trashRestored = restoreResult
    ? (Number(restoreResult.trash?.added || 0) + Number(restoreResult.trash?.overwritten || 0) + Number(restoreResult.trash?.renamed || 0))
    : 0;
  const trashTotal = Number(info?.manifest?.contents?.trash?.count || 0);
  const mergedCount = Number(restoreResult?.notifications?.length || 0);
  const stageMetaFor = (name, status) => {
    if (status === 'running') {
      if (name === 'notifications') return t('backupStageMerging');
      if (name === 'plugins') return t('backupStageInstalling');
      return t('backupStageRunning');
    }
    if (status === 'skip') return t('backupStageSkipped');
    if (status === 'fail') return t('backupStageFailed');
    if (status !== 'done') return t('backupStageWaiting');
    if (name === 'settings') return t('backupStageDone');
    if (name === 'trash') return trashTotal > 0 ? `${trashRestored}/${trashTotal}` : t('backupStageDone');
    if (name === 'notifications') return mergedCount > 0 ? t('backupMergedCount').replace('{n}', String(mergedCount)) : t('backupStageDone');
    return (installedNow > 0 || failedNow > 0)
      ? (installedNow > 0 ? t('backupInstalledCount').replace('{n}', String(installedNow)) : '') + (failedNow > 0 ? t('backupFailedCount').replace('{n}', String(failedNow)) : '')
      : t('backupStageDone');
  };
  const stageStatuses = stages ? [stages.settings, stages.trash, stages.notifications, stages.plugins] : [];
  const progressPct = done ? 100 : stages
    ? Math.min(99, stageStatuses.filter((status) => status === 'done' || status === 'skip').length * 25 + (stageStatuses.includes('running') ? 12 : 0))
    : 0;

  const optionRow = (key, label, hint, meta, disabled) => h('label', { className: 'ss-bkoption' },
    h('input', { type: 'checkbox', checked: include[key], disabled: disabled || busy, onChange: (e) => setInclude((s) => ({ ...s, [key]: e.target.checked })) }),
    h('span', { className: 'ss-bkoptionlabel' }, label),
    hint ? h('span', { className: 'ss-bkoptionhint' }, hint) : null,
    meta ? h('span', { className: 'ss-bkoptionmeta' }, meta) : null);

  const exportPanel = h(React.Fragment, null,
    h('div', { className: 'ss-bkhead' }, h('div', null, h('h3', null, t('backupExportTitle')), h('p', null, introParts[0], h('span', { className: 'ss-bkfiletype' }, '.tar.gz'), introParts[1])), closeBtn),
    h('div', { className: 'ss-bkbody' },
      optionRow('settings', t('backupSettings'), t('backupSettingsHint'), h('span', { className: 'ss-bktag' }, t('backupMust')), true),
      optionRow('trash', t('backupTrash'), t('backupTrashHintLine'), t('backupTrashHint').replace('{n}', String(preview?.trash?.count ?? 0)).replace('{size}', fmtBytes(trashSize))),
      optionRow('notifications', t('backupNotifications'), t('backupNotificationsHintLine'), t('backupNotificationsHint').replace('{n}', String(noticeCount))),
      optionRow('plugins', t('backupPlugins'), t('backupPluginsHintLine'), t('backupPluginsHint').replace('{n}', String(preview?.plugins?.length ?? 0))),
      h('div', { className: 'ss-bkestimate' },
        h('div', { className: 'ss-bkestmain' }, t('backupEstimate').replace('{size}', estimate.toFixed(1) + ' MB')),
        h('div', { className: 'ss-bkesthint' }, t('backupEstimateHint'))),
      h('div', { className: 'ss-bkpath' },
        h('div', { className: 'ss-bkpathhead' },
          h('span', { className: 'ss-bkpathlabel' }, t('backupSaveDirLabel')),
          h('span', { className: 'ss-bkpathactions' },
            h('button', { type: 'button', className: 'ss-btn tiny', disabled: busy, onClick: () => setSaveDir(defaultDir) }, t('backupRestoreDefault')),
            h('button', { type: 'button', className: 'ss-btn tiny', disabled: busy, onClick: () => { if (!busy) void chooseDir(); } }, t('backupChange')))),
        h('div', { className: 'ss-bkpathvalue' }, effectiveDir ? `${effectiveDir.replace(/[\\/]+$/, '')}\\${backupName}` : backupName)),
      pathError ? h('div', { className: 'ss-bkwarn' }, pathError) : null,
      error ? h('div', { className: 'ss-bkwarn' }, error) : null),
    h('div', { className: 'ss-bkfoot' },
      h('button', { type: 'button', className: 'ss-btn', onClick: () => { if (!busy) onClose(); } }, t('cancel')),
      h('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: doExport }, busy ? t('loading') : t('backupExportSave'))));

  const listPanel = h(React.Fragment, null,
    h('input', { ref: fileInputRef, type: 'file', accept: '.tar.gz,.tgz,application/gzip', style: { display: 'none' }, onChange: onFilePicked }),
    h('div', { className: 'ss-bkhead' }, h('div', null, h('h3', null, t('backupRestoreTitle')), h('p', null, t('backupRestoreIntro'))), closeBtn),
    h('div', { className: 'ss-bkbody' },
      h('div', { className: 'ss-bkselectcard' },
        h('div', { className: 'ss-bkgroup' }, t('backupSelect')),
        list.length === 0 ? h('div', { className: 'ss-bkempty' }, t('backupEmpty')) : h('div', { className: 'ss-bklist' }, list.map((item) => h('div', { key: item.name, className: 'ss-bkrow' + (selected === item.name ? ' on' : ''), onClick: () => { if (!busy) setSelected(item.name); }, onDoubleClick: () => { if (!busy) void pick(item.name); } },
          h('div', { className: 'ss-bkname' }, item.name, h('div', { className: 'ss-bkrowmeta' }, fmtBytes(item.size) + ' · ' + new Date(item.mtime).toLocaleString())),
          h('button', { type: 'button', className: 'ss-bkdel', disabled: busy, 'aria-label': t('backupDeleteAria').replace('{name}', item.name), title: t('backupDelete'), onClick: (event) => { event.stopPropagation(); if (busy) return; if (deleteTarget && deleteTarget.name === item.name) { closeDelete(); return; } setDeletePos(null); setDeleteAnchor(event.currentTarget); setDeleteTarget(item); } },
            h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
              h('path', { d: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))),
          h('span', { className: 'ss-bkpick' })))),
        h('div', { className: 'ss-bkpickerfoot' },
          h('div', null, t('backupListHint').replace('{n}', String(list.length))),
          h('span', { className: 'ss-link', onClick: () => { if (!busy) void chooseOtherFile(); } }, t('backupFromOther')))),
      error ? h('div', { className: 'ss-bkwarn' }, error) : null),
    h('div', { className: 'ss-bkfoot' },
      h('button', { type: 'button', className: 'ss-btn', onClick: () => { if (!busy) onClose(); } }, t('cancel')),
      h('button', { type: 'button', className: 'ss-btn primary', disabled: busy || !selected, onClick: () => { if (selected) void pick(selected); } }, t('backupOk'))));

  const previewPanel = h(React.Fragment, null,
    h('div', { className: 'ss-bkhead' }, h('div', null, h('h3', null, t('backupRestoreTitle')), h('p', null, t('backupRestoreIntro'))), closeBtn),
    h('div', { className: 'ss-bkbody' },
      h('dl', { className: 'ss-bkkv' },
        h('dt', null, t('backupFileLabel')), h('dd', { className: 'ss-bkfile' }, h('span', null, info?.name || ''), h('span', { className: 'ss-link', onClick: () => { if (!busy) setPanel('list'); } }, t('backupReselect'))),
        h('dt', null, t('backupInfo')), h('dd', null, fmtBytes(info?.size || 0), ' ', h('span', { className: 'ss-bktag' }, t('backupCheckOk')), ' · ', info?.manifest?.createdAt ? new Date(info.manifest.createdAt).toLocaleString() : ''),
        h('dt', null, t('backupSource')), h('dd', null, t('backupSourceValue').replace('{v}', info?.manifest?.pluginVersion || '').replace('{host}', info?.manifest?.dshVersion || ''))),
      h('div', { className: 'ss-bkrule' }),
      h('div', { className: 'ss-bkgroup' }, t('backupContents')),
      checkbox('settings', t('backupSettings'), null, t('backupSettingsMeta'), !info?.manifest),
      checkbox('trash', t('backupTrash'), null, info?.manifest?.contents?.trash ? t('backupTrashHint').replace('{n}', String(info.manifest.contents.trash.count)).replace('{size}', fmtBytes(info.manifest.contents.trash.size)) : null, !info?.manifest?.contents?.trash),
      checkbox('notifications', t('backupNotifications'), null, info?.notificationCount ? t('backupNotificationsMeta') : null, !info?.notificationCount),
      h('div', { className: 'ss-bkrule' }),
      h('div', { className: 'ss-bkgroup ss-bkconflictrow' }, h('span', null, t('backupConflict')), h('div', { className: 'ss-bkradios' }, [['skip', t('backupSkip')], ['overwrite', t('backupOverwrite')], ['rename', t('backupRename')]].map(([id, label]) => h('label', { key: id, className: 'ss-bkradio' }, h('input', { type: 'radio', name: 'ss-bk-conflict', checked: conflict === id, disabled: busy, onChange: () => setConflict(id) }), label)))),
      h('div', { className: 'ss-bkmeta ss-bkconflicthint' }, t('backupConflictHint')),
      info?.plugins?.length ? h(React.Fragment, null,
        h('div', { className: 'ss-bkrule' }),
        h('div', { className: 'ss-bkgroup' }, h('span', null, t('backupPluginsTitle')), h('button', { type: 'button', className: 'ss-btn tiny', onClick: copyInstallCommands }, installCopied ? t('backupCopied') : t('backupCopyInstall'))),
        h('div', { className: 'ss-bkmeta ss-bkpluginshint' }, t('backupPluginsHint2')),
        h('div', { className: 'ss-bkplugins' }, info.plugins.map((item) => h('div', { key: item.name, className: 'ss-bkplugin' },
          h('div', { className: 'pnamecell' }, backupPluginLabel(item)),
          h('span', { className: 'pver' }, item.version || ''),
          h('span', { className: 'pstate' + (item.enabled ? '' : ' off') }, item.enabled ? t('tagEnabled') : t('tagDisabled')),
          h('span', { className: 'pstatus' + pluginStatusClass(item) }, pluginStatusOf(item)))))) : null,
      restoreStarted ? h('div', { className: 'ss-bkprogress' },
        h('div', { className: 'ss-bkprogresshead' },
          h('span', null, t('backupProgress')),
          h('span', { className: 'ss-bkprogressmeta' },
            done
              ? (error ? t('backupInterrupted') : h(React.Fragment, null, t('backupDataRestored'), failedPluginCount ? h('span', { className: 'bad' }, t('backupFailedCount').replace('{n}', String(failedPluginCount))) : null))
              : t('backupInProgress'))),
        stageRow(t('backupStageSettings'), stages.settings, stageMetaFor('settings', stages.settings)),
        stageRow(t('backupStageTrash'), stages.trash, stageMetaFor('trash', stages.trash)),
        stageRow(t('backupStageNotifications'), stages.notifications, stageMetaFor('notifications', stages.notifications)),
        stageRow(t('backupStagePlugins'), stages.plugins, stageMetaFor('plugins', stages.plugins)),
        h('div', { className: 'ss-bkprogressbar' }, h('i', { style: { width: progressPct + '%' } })),
        stages.plugins === 'running' && !cancelRef.current ? h('div', { className: 'ss-bkprogressactions' }, h('button', { type: 'button', className: 'ss-btn tiny', onClick: () => { cancelRef.current = true; } }, t('backupCancelRemaining'))) : null) : null,
      h('div', { className: 'ss-bkwarn' }, t('backupWarn')),
      error ? h('div', { className: 'ss-bkwarn' }, error) : null),
    h('div', { className: 'ss-bkfoot' },
      !restoreStarted ? h(React.Fragment, null,
        h('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => setPanel('list') }, t('backupBack')),
        h('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: runRestore }, busy ? t('loading') : t('backupStart')))
      : done ? h(React.Fragment, null,
        h('button', { type: 'button', className: 'ss-btn', onClick: onClose }, t('backupClose')),
        h('button', { type: 'button', className: 'ss-btn primary', onClick: onClose }, t('backupDone')))
      : h(React.Fragment, null,
        h('button', { type: 'button', className: 'ss-btn primary', disabled: true }, t('backupInProgress')))));

  const body = panel === 'export' ? exportPanel : panel === 'list' ? listPanel : previewPanel;
  const deleteBubble = deleteTarget ? h('div', { ref: deletePopRef, className: 'ss-bkdeletepop' + (deletePos?.side === 'bottom' ? ' bottom' : ''), style: { left: deletePos?.left ?? 0, top: deletePos?.top ?? 0, visibility: deletePos ? 'visible' : 'hidden' }, role: 'dialog', 'aria-modal': 'false', 'aria-label': t('backupDeleteTitle') },
    h('div', { className: 'ss-bkdeletepoptitle' }, t('backupDeleteTitle')),
    h('div', { className: 'ss-bkdeletepopname' }, deleteTarget.name),
    h('div', { className: 'ss-bkdeletepophint' }, t('backupDeleteHint')),
    h('div', { className: 'ss-bkdeletepopactions' },
      h('button', { ref: deleteCancelRef, type: 'button', className: 'ss-btn', onClick: closeDelete }, t('cancel')),
      h('button', { type: 'button', className: 'ss-btn danger', disabled: deleting, onClick: () => void deleteBackup() }, deleting ? t('loading') : t('backupDelete')))) : null;
  return h('div', { className: 'ss-overlay', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose(); } }, h('div', { className: 'ss-bkmodal' }, body, deleteBubble));
}

function SettingsPage(props) {
  const { t, bridge, pickDirectory } = props;
  const [boot, setBoot] = React.useState(() => settingsBootstrapCache || readBootstrapCache());
  const [error, setError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState(null);
  const [confirm, setConfirm] = React.useState(null);
  const [settingsDraft, setSettingsDraft] = React.useState(null);
  const [trashDraft, setTrashDraft] = React.useState(null);
  const [backupInfo, setBackupInfo] = React.useState(null);
  const [backupOpen, setBackupOpen] = React.useState(null);
  const [backupTick, setBackupTick] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const value = await bridge.api('backupPreview', {});
        if (alive) setBackupInfo(value);
      } catch {
        /* backup preview is optional */
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [backupTick]);

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const value = await bridge.api('settingsBootstrap', {});
        if (alive) {
          settingsBootstrapCache = value;
          setBoot(value);
          setError(null);
        }
      } catch {
        try {
          const value = await loadBootstrap(bridge, {});
          if (alive) {
            settingsBootstrapCache = value;
            setBoot(value);
            setError(null);
          }
        } catch (loadError) {
          if (alive) setError(loadError?.message || String(loadError));
        }
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const settings = {
    ...(boot?.state?.settings ?? { deleteMode: 'trash', confirmPurge: true }),
    ...(settingsDraft ?? {}),
  };
  const deleteMode = settings.deleteMode === 'delete' ? 'delete' : 'trash';
  const rowPreviewPref = settings.rowPreview ?? { enabled: true, delay: 400 };
  const hidden = new Set(boot?.state?.hiddenPanels ?? []);
  const paths = boot?.paths ?? {};
  const version = boot?.version ?? '0.4.2';
  const trash = Array.isArray(trashDraft) ? trashDraft : (Array.isArray(boot?.trash) ? boot.trash : []);
  const trashCount = trash.length;

  const call = async (work, message, target) => {
    try {
      const value = await work();
      if (message) {
        if (target) showActionNote(target, message, false);
        else setToast({ text: message });
      }
      return value;
    } catch (callError) {
      const text = callError?.message || String(callError);
      if (target) showActionNote(target, text, true);
      else setToast({ text });
      return null;
    }
  };

  const applyServerState = (value) => {
    if (!value || !value.state) return;
    setBoot((previous) => {
      const next = previous ? { ...previous, state: value.state } : previous;
      if (next) settingsBootstrapCache = next;
      return next;
    });
  };

  const saveSettings = async (patch) => {
    const previous = settingsDraft;
    // 先本地生效，避免受控开关/单选在接口返回前回弹造成闪烁；失败再回滚。
    setSettingsDraft((current) => ({ ...(current ?? {}), ...patch }));
    try {
      await bridge.api('saveSettings', { settings: patch });
      publishSettingsPatch(patch);
    } catch (callError) {
      setSettingsDraft(previous);
      setToast({ text: callError?.message || String(callError) });
    }
  };

  const setConfirmPurge = (value) => saveSettings({ confirmPurge: value });

  const exportFormatOptions = [
    { id: 'md', labelKey: 'exportFormatMd' },
    { id: 'txt', labelKey: 'exportFormatTxt' },
    { id: 'html', labelKey: 'exportFormatHtml' },
    { id: 'jsonl', labelKey: 'exportFormatJsonl' },
    { id: 'zstd', labelKey: 'exportFormatZstd' },
  ];
  const setDefaultExportFormat = (format) => saveSettings({ defaultExportFormat: format });

  const clearTranslations = (event) =>
    call(async () => {
      await bridge.api('clearTranslationCache', {});
    }, t('translationCacheCleared'), event && event.currentTarget);

  const openDataDirectory = (event) =>
    call(async () => {
      const value = await bridge.api('openWorkspacePath', { path: paths.dataDir });
      if (!value || value.opened !== true) throw new Error(t('openDataDirFailed'));
    }, undefined, event && event.currentTarget);

  const setEntryVisible = (visible) =>
    call(async () => {
      const next = new Set(hidden);
      if (visible) next.delete(PANEL_ID);
      else next.add(PANEL_ID);
      const value = await bridge.api('setHiddenPanels', { hiddenPanels: [...next] });
      bridge.applyHide([...next], bridge.listPanels());
      applyServerState(value);
    });

  const [qjKeys, setQjKeys] = React.useState(() => (typeof bridge?.shortcutKeys === 'function' ? bridge.shortcutKeys() : []));
  React.useEffect(() => {
    if (typeof bridge?.subscribeShortcutKeys !== 'function') return undefined;
    return bridge.subscribeShortcutKeys((keys) => setQjKeys(Array.isArray(keys) ? keys : []));
  }, []);
  const [recordingShortcut, setRecordingShortcut] = React.useState(false);
  const [shortcutCleared, setShortcutCleared] = React.useState(false);
  const refreshShortcutKeys = () => {
    if (typeof bridge?.shortcutKeys !== 'function') return;
    const next = bridge.shortcutKeys();
    setQjKeys(Array.isArray(next) ? next : []);
  };
  const stopShortcutRecording = () => {
    setRecordingShortcut(false);
    if (typeof bridge?.setShortcutRecording === 'function') void bridge.setShortcutRecording(false);
  };
  // 快捷键保存/清除/重置与「恢复默认设置」「清除翻译缓存」使用同一套顶部提示。
  const settingsNotice = (text, error) => {
    const root = typeof document === 'undefined' ? null : document.querySelector('.ss-settings');
    showActionNote(root, text, error === true);
  };
  React.useEffect(() => {
    if (!recordingShortcut) return undefined;
    if (typeof bridge?.setShortcutRecording === 'function') void bridge.setShortcutRecording(true);
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        stopShortcutRecording();
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const binding = shortcutBindingFromEvent(
        event,
        typeof bridge?.shortcutPlatform === 'function' ? bridge.shortcutPlatform() : 'windows',
      );
      if (!binding) {
        setToast({ text: t('shortcutRecordModifier') });
        return;
      }
      const info = typeof bridge?.describeShortcut === 'function' ? bridge.describeShortcut(binding) : null;
      if (!info || info.issue) {
        setToast({ text: t('shortcutRecordInvalid').replace('{reason}', String(info?.issue ?? 'invalid')) });
        return;
      }
      if (Array.isArray(info.conflicts) && info.conflicts.length > 0) {
        setToast({ text: t('shortcutRecordConflict').replace('{names}', info.conflicts.join('、')) });
        return;
      }
      if (typeof bridge?.saveShortcut !== 'function') {
        setToast({ text: t('shortcutSaveFailed').replace('{message}', 'unsupported') });
        stopShortcutRecording();
        return;
      }
      void bridge.saveShortcut(binding).then(
        () => {
          stopShortcutRecording();
          setShortcutCleared(false);
          refreshShortcutKeys();
          settingsNotice(t('shortcutSaved'));
        },
        (error) => {
          stopShortcutRecording();
          settingsNotice(t('shortcutSaveFailed').replace('{message}', String(error?.message ?? error)), true);
        },
      );
    };
    window.addEventListener('keydown', onKey, true);
    const onPointerDown = (event) => {
      const target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('.ss-kbdbtn')) return;
      stopShortcutRecording();
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onPointerDown, true);
      if (typeof bridge?.setShortcutRecording === 'function') void bridge.setShortcutRecording(false);
    };
  }, [recordingShortcut]);
  const clearShortcut = () => {
    if (recordingShortcut || busy || typeof bridge?.saveShortcut !== 'function') return;
    void bridge.saveShortcut(null).then(
      () => {
        setShortcutCleared(true);
        refreshShortcutKeys();
        settingsNotice(t('shortcutCleared'));
      },
      (error) => settingsNotice(t('shortcutSaveFailed').replace('{message}', String(error?.message ?? error)), true),
    );
  };
  const resetShortcutDefault = () => {
    if (busy || typeof bridge?.resetShortcut !== 'function') return;
    stopShortcutRecording();
    void bridge.resetShortcut().then(
      () => {
        setShortcutCleared(false);
        refreshShortcutKeys();
        setTimeout(refreshShortcutKeys, 120);
        settingsNotice(t('shortcutResetDone'));
      },
      (error) => settingsNotice(t('shortcutSaveFailed').replace('{message}', String(error?.message ?? error)), true),
    );
  };

  const resetSettings = (event) =>
    call(async () => {
      const value = await bridge.api('resetSettings', {});
      setSettingsDraft(null);
      applyServerState(value);
    }, t('resetSettingsDone'), event && event.currentTarget);

  const resetPanels = (event) =>
    call(async () => {
      const value = await bridge.api('resetPanels', {});
      bridge.applyHide([], bridge.listPanels());
      applyServerState(value);
    }, t('panelsSaved'), event && event.currentTarget);

  const emptyTrashNow = (event) => {
    if (busy || trash.length === 0) return;
    const target = event && event.currentTarget;
    const size = trash.reduce((sum, entry) => sum + (Number(entry.sizeBytes) || 0), 0);
    const workspaceNames = [...new Set(trash.map((entry) => entry.workspaceTitle || entry.workspaceId || '').filter(Boolean))];
    const details = [];
    if (workspaceNames.length > 0) {
      details.push(React.createElement('div', null, t('deleteWorkspaces').replace('{names}', workspaceNames.join('、'))));
    }
    const items = trash
      .slice()
      .sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0))
      .map((entry) => ({
        key: entry.sessionId,
        title: entry.title || entry.sessionId,
        meta: fmtBytes(Number(entry.sizeBytes) || 0),
      }));
    const runEmpty = async () => {
      setBusy(true);
      try {
        const result = await bridge.api('emptyTrash', {});
        const errors = result?.errors ?? [];
        if (errors.length > 0) {
          const done = (result?.done ?? []).length;
          showActionNote(
            target,
            t('purgePartial').replace('{ok}', String(done)).replace('{fail}', String(errors.length)),
            true,
          );
        } else {
          showActionNote(target, t('trashEmptied'), false);
        }
        const doneIds = new Set((result?.done ?? []).map((item) => item.sessionId));
        setTrashDraft((current) => (current ?? trash).filter((entry) => !doneIds.has(entry.sessionId)));
      } catch (callError) {
        showActionNote(target, callError?.message || String(callError), true);
      } finally {
        setBusy(false);
      }
    };
    if (!settings.confirmPurge) {
      void runEmpty();
      return;
    }
    setConfirm({
      title: t('confirmEmptyTitle'),
      icon: TrashIcon,
      body: t('confirmEmptyBody').replace('{n}', String(trash.length)).replace('{size}', fmtBytes(size)),
      details,
      items,
      danger: true,
      onConfirm: () => {
        setConfirm(null);
        void runEmpty();
      },
    });
  };

  const field = (label, hint, control) =>
    React.createElement(
      'div',
      { className: 'ss-field' },
      React.createElement('div', { className: 'ss-fieldlabel' }, label, hint ? React.createElement('small', null, hint) : null),
      control,
    );

  if (error && !boot) {
    return React.createElement(
      'div',
      { className: 'ss-root ss-settings' },
      React.createElement(
        'div',
        { className: 'ss-page ss-fade' },
        React.createElement('div', { className: 'ss-error' }, t('loadFailed').replace('{msg}', error)),
      ),
    );
  }

  return React.createElement(
    'div',
    { className: 'ss-root ss-settings' },
    React.createElement(
      'div',
      { className: 'ss-page ss-fade' },
      React.createElement(
        'div',
        { className: 'ss-settingshead' },
        React.createElement('h2', { className: 'ss-title' }, t('settingsTitle')),
      ),
      !boot
        ? React.createElement('div', { className: 'ss-empty' }, t('loading'))
        : React.createElement(
            'div',
            null,
            field(
              iconLabel(React.createElement(TrashIcon), t('defaultDeleteMode')),
              t('deleteModeHint'),
              React.createElement(
                'div',
                { className: 'ss-radios' },
                [
                  { id: 'trash', label: t('modeTrash') },
                  { id: 'delete', label: t('modeDelete') },
                ].map((option) =>
                  React.createElement(
                    'label',
                    { className: 'ss-radio', key: option.id },
                    React.createElement('input', {
                      type: 'radio',
                      name: 'ss-delete-mode',
                      checked: deleteMode === option.id,
                      disabled: busy,
                      onChange: () => saveSettings({ deleteMode: option.id }),
                    }),
                    option.label,
                  ),
                ),
              ),
            ),
            field(
              iconLabel(React.createElement(ShieldIcon), t('confirmPurgeLabel')),
              t('confirmPurgeHint'),
              React.createElement(Switch, {
                checked: settings.confirmPurge !== false,
                label: t('confirmPurgeLabel'),
                disabled: busy,
                onChange: (value) => setConfirmPurge(value),
              }),
            ),
            React.createElement(
              'div',
              { className: 'ss-previewmodule' },
              field(
                iconLabel(React.createElement(EyeIcon), t('rowPreviewEnabled')),
                t('rowPreviewEnabledHint'),
                React.createElement(Switch, {
                  checked: rowPreviewPref.enabled !== false,
                  label: t('rowPreviewEnabled'),
                  disabled: busy,
                  onChange: (value) => saveSettings({ rowPreview: { ...rowPreviewPref, enabled: value } }),
                }),
              ),
              rowPreviewPref.enabled !== false
                ? React.createElement(
                    'div',
                    { className: 'ss-field ss-previewdelay' },
                    React.createElement(
                      'div',
                      { className: 'ss-fieldlabel' },
                      t('rowPreviewDelay'),
                      React.createElement('small', null, t('rowPreviewDelayHint')),
                    ),
                    React.createElement(
                      'div',
                      { className: 'ss-radios ss-radiosrow' },
                      [300, 400, 600, 800].map((ms) =>
                        React.createElement(
                          'label',
                          { className: 'ss-radio', key: ms },
                          React.createElement('input', {
                            type: 'radio',
                            name: 'ss-row-preview-delay',
                            checked: rowPreviewPref.delay === ms,
                            disabled: busy,
                            onChange: () => saveSettings({ rowPreview: { ...rowPreviewPref, delay: ms } }),
                          }),
                          t('rowPreviewDelayValue').replace('{ms}', String(ms)),
                        ),
                      ),
                    ),
                  )
                : null,
            ),
            field(
              iconLabel(React.createElement(KeyboardIcon), t('shortcutTitle')),
              t('shortcutHint'),
              React.createElement(
                'span',
                { className: `ss-kbdrow${shortcutCleared ? ' is-cleared' : ''}` },
                React.createElement(
                  'span',
                  {
                    role: 'button',
                    tabIndex: 0,
                    className: `ss-kbdbtn${recordingShortcut ? ' recording' : ''}`,
                    title: qjKeys.length > 0 ? '' : (typeof bridge?.shortcutError === 'function' ? bridge.shortcutError() : ''),
                    onClick: () => {
                      if (recordingShortcut) return;
                      setRecordingShortcut(true);
                    },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        if (!recordingShortcut) setRecordingShortcut(true);
                      }
                    },
                  },
                  React.createElement(
                    'span',
                    { className: 'ss-kbdtext' },
                    recordingShortcut
                      ? t('shortcutRecording')
                      : (qjKeys.length > 0 ? formatShortcutKeys(qjKeys) : t('shortcutEmptyText')),
                  ),
                  !recordingShortcut && qjKeys.length > 0
                    ? React.createElement(
                        'button',
                        {
                          type: 'button',
                          className: 'ss-kbdclear',
                          'aria-label': t('shortcutClear'),
                          title: t('shortcutClear'),
                          onClick: (event) => {
                            event.stopPropagation();
                            clearShortcut();
                          },
                        },
                        '×',
                      )
                    : null,
                ),
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: `ss-btn ghost ss-kbdreset${shortcutCleared ? ' is-on' : ''}`,
                    disabled: !shortcutCleared,
                    'aria-hidden': !shortcutCleared,
                    onClick: resetShortcutDefault,
                  },
                  t('shortcutReset'),
                ),
              ),
            ),
            field(
              iconLabel(React.createElement(SidebarIcon), t('entryVisible')),
              t('entryVisibleHint'),
              React.createElement(Switch, {
                checked: !hidden.has(PANEL_ID),
                label: t('entryVisible'),
                disabled: busy,
                onChange: (value) => setEntryVisible(value),
              }),
            ),
            field(
              iconLabel(React.createElement(ExportFileIcon), t('exportDefaultFormat')),
              t('exportDefaultFormatHint'),
              React.createElement(
                'div',
                { className: 'ss-radios' },
                exportFormatOptions.map((option) =>
                  React.createElement(
                    'label',
                    { className: 'ss-radio', key: option.id },
                    React.createElement('input', {
                      type: 'radio',
                      name: 'ss-export-format',
                      checked: settings.defaultExportFormat === option.id,
                      disabled: busy,
                      onChange: () => setDefaultExportFormat(option.id),
                    }),
                    t(option.labelKey),
                  ),
                ),
              ),
            ),
            field(
              iconLabel(React.createElement(EraserIcon), t('clearTranslationCache')),
              t('clearTranslationCacheHint'),
              React.createElement(
                'button',
                { type: 'button', className: 'ss-btn', disabled: busy, onClick: clearTranslations },
                t('clearTranslationCache'),
              ),
            ),
            field(
              iconLabel(React.createElement(FolderIcon), t('openDataDir')),
              t('openDataDirHint'),
              React.createElement(
                'button',
                { type: 'button', className: 'ss-btn', disabled: busy || !paths.dataDir, onClick: openDataDirectory },
                t('openDataDir'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'ss-backupcard' },
              React.createElement(
                'div',
                { className: 'ss-bkcardhead' },
                React.createElement('h4', null, t('backupTitle')),
                React.createElement(
                  'div',
                  { className: 'ss-bkcardmeta' },
                  React.createElement('span', { className: 'ss-bkchip' }, '.tar.gz'),
                  React.createElement('span', null, t('backupCardMeta')),
                ),
              ),
              React.createElement('div', { className: 'ss-bkhint' }, t('backupHint')),
              React.createElement(
                'div',
                { className: 'ss-bkactions' },
                React.createElement('button', { type: 'button', className: 'ss-btn primary', disabled: busy, onClick: () => setBackupOpen('export') }, t('backupExportButton')),
                React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: () => setBackupOpen('restore') }, t('backupRestore')),
              ),
              backupInfo?.lastBackup
                ? React.createElement(
                    'div',
                    { className: 'ss-bkbar ok' },
                    React.createElement('span', { className: 'ss-bkdotline' }),
                    React.createElement('span', null, t('backupLast').replace('{time}', new Date(backupInfo.lastBackup.mtime).toLocaleString()).replace('{size}', fmtBytes(backupInfo.lastBackup.size))),
                    React.createElement('span', { className: 'ss-link', onClick: (event) => {
                      const dir = backupInfo?.backupDir || (paths.dataDir ? paths.dataDir + '\\backups' : '');
                      if (!dir) return;
                      bridge.api('openWorkspacePath', { path: dir }).catch(() => {});
                    } }, t('backupOpenFolder')),
                  )
                : React.createElement(
                    'div',
                    { className: 'ss-bkbar warn' },
                    React.createElement('span', { className: 'ss-bkdotline' }),
                    React.createElement('span', null, t('backupNever')),
                    React.createElement('span', { className: 'ss-link', onClick: () => setBackupOpen('export') }, t('backupExportNow')),
                  ),
              backupOpen ? React.createElement(BackupDialog, {
                t, bridge, pickDirectory, mode: backupOpen, preview: backupInfo,
                fallbackDir: paths.dataDir ? paths.dataDir + '\\backups' : '',
                onClose: () => setBackupOpen(null),
                onChanged: () => {
                  setBackupTick((value) => value + 1);
                  setSettingsDraft(null);
                  setTrashDraft(null);
                  bridge.api('bootstrap', {}).then((value) => setBoot(value)).catch(() => {});
                },
              }) : null,
            ),
            field(
              iconLabel(React.createElement(TrashIcon), t('tabTrash')),
              trashCount > 0 ? t('trashHint') : t('emptyTrashDisabled'),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-btn',
                  disabled: busy || trashCount === 0,
                  onClick: emptyTrashNow,
                },
                trashCount > 0 ? `${t('emptyTrash')} (${trashCount})` : t('emptyTrash'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'ss-toolbar', style: { marginTop: 18 } },
              React.createElement('button', { type: 'button', className: 'ss-btn', disabled: busy, onClick: resetSettings }, t('resetSettings')),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'ss-btn',
                  disabled: busy || hidden.size === 0,
                  onClick: resetPanels,
                  style: { marginLeft: 'auto' },
                  title: t(hidden.size === 0 ? 'resetPanelsAllShown' : 'resetPanelsHint'),
                },
                t('resetPanels'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'ss-card', style: { marginTop: 20 } },
              React.createElement('h4', null, t('about')),
              React.createElement('div', { className: 'ss-kpis', style: { marginBottom: 8 } }, t('version').replace('{v}', String(version))),
            ),
          ),
      confirm
        ? React.createElement(ConfirmDialog, {
            t,
            title: confirm.title,
            body: confirm.body,
            details: confirm.details,
            items: confirm.items ?? null,
            preview: confirm.preview,
            danger: confirm.danger === true,
            icon: confirm.icon ?? null,
            confirmLabel: confirm.confirmLabel,
            onCancel: () => setConfirm(null),
            onConfirm: confirm.onConfirm,
          })
        : null,
      toast ? React.createElement(Toast, { text: toast.text }) : null,
    ),
  );
}

/* --------------------------------------------------------------- apply */

function apply(ctx) {
  migrateLegacyStorage();
  const t = ctx.locale.bind(NS);
  ctx.effect(() => ctx.locale.register(NS, DICT), 'dsh-keeper: dictionaries');
  ctx.effect(() => {
    if (typeof window === 'undefined') return undefined;
    const write = (kind, value) => {
      try {
        const text = value && value.stack ? value.stack : typeof value === 'string' ? value : JSON.stringify(value);
        void bridge.api('debugLog', { message: `client-${kind}: ${String(text).slice(0, 1800)}` });
      } catch (error) {
        /* ignore */
      }
    };
    const onError = (event) => write('error', event.error || event.message);
    const onRejection = (event) => write('rejection', event.reason);
    const origError = console.error;
    console.error = (...args) => {
      try {
        write('console', args.map((arg) => (arg && arg.stack) || String(arg)).join(' '));
      } finally {
        origError.apply(console, args);
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      console.error = origError;
    };
  }, 'dsh-keeper: client error log');

  ctx.effect(
    () => {
      const style = document.createElement('style');
      style.id = 'dsh-keeper-style';
      style.textContent = CSS;
      document.head.appendChild(style);
      return () => style.remove();
    },
    'dsh-keeper: styles',
  );

  const hideStyle = document.createElement('style');
  hideStyle.id = 'dsh-keeper-hide';
  document.head.appendChild(hideStyle);
  ctx.effect(
    () => () => {
      hideStyle.remove();
    },
    'dsh-keeper: hide styles',
  );

  // The settings nav glyph is slot content now: `settings.section.icon` is a
  // keyed-by-section-id list owned by the settings shell (DSH >= 0.2.2), which
  // renders the matching registration in place of its generic gear fallback.

  const setHideRules = (rules) => {
    hideStyle.textContent = [...new Set((rules ?? []).filter(Boolean))].join('\n');
  };

  const rowRule = (selector, label) =>
    `${selector}[aria-label="${cssAttr(label)}"]{display:none!important}`;

  // Other plugins may also register rows into the More menu. Their rows are not
  // ours to toggle, so an auto-hidden More would bury them too.
  const hasForeignMoreRows = () => {
    try {
      if (!ctx.slots || typeof ctx.slots.entriesOfSlot !== 'function') return false;
      const entries = ctx.slots.entriesOfSlot('sidebar.panellist.actions') ?? [];
      return entries.some((entry) => {
        const options = entry && typeof entry === 'object' && entry.options ? entry.options : entry;
        const id = String(options?.id ?? '');
        return id !== '' && id !== 'entry-customization';
      });
    } catch {
      return false;
    }
  };

  const registerMoreMenuRowMarkers = () => {
    const labelsFor = () => ({
      browse: [t('moreBrowse'), 'Browse other plugins', '浏览更多插件'],
      create: [t('moreCreate'), 'Create your plugin', '创建你的插件'],
    });
    const norm = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    let frame = 0;
    const sync = () => {
      frame = 0;
      const labels = labelsFor();
      const nodes = document.querySelectorAll(
        '[class*="moreMenu"] button, [class*="moreMenu"] [role="menuitem"]',
      );
      nodes.forEach((node) => {
        const text = norm(node.textContent);
        let row = '';
        if (labels.browse.some((label) => text.includes(norm(label)))) row = 'browse';
        else if (labels.create.some((label) => text.includes(norm(label)))) row = 'create';
        if (row) node.setAttribute(MORE_ROW_MARKER, row);
        else node.removeAttribute(MORE_ROW_MARKER);
      });
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(sync);
    };
    sync();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const offLocale = typeof ctx.locale.subscribe === 'function' ? ctx.locale.subscribe(schedule) : () => {};
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      try {
        offLocale();
      } catch {
        /* ignore */
      }
      document.querySelectorAll(`[${MORE_ROW_MARKER}]`).forEach((el) => el.removeAttribute(MORE_ROW_MARKER));
    };
  };
  ctx.effect(() => registerMoreMenuRowMarkers(), 'dsh-keeper: more menu row markers');

  // Some controls still carry the native `title` attribute (tags, switches,
  // disabled buttons). Replace the browser popup with the same bubble, the same
  // TIP_DELAY and the same geometry the React Tip component uses.
  const registerNativeTitleTips = () => {
    if (typeof document === 'undefined' || !document.body) return () => {};
    const bubble = document.createElement('div');
    bubble.className = 'ss-tip';
    bubble.setAttribute('role', 'tooltip');
    bubble.setAttribute('data-side', 'top');
    bubble.style.visibility = 'hidden';
    document.body.appendChild(bubble);
    let active = null;
    let frame = 0;
    let timer = 0;
    let shown = false;

    const restore = () => {
      if (!active) return;
      const saved = active.getAttribute('data-ss-saved-title');
      if (saved !== null) {
        active.setAttribute('title', saved);
        active.removeAttribute('data-ss-saved-title');
      }
    };
    const hide = () => {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      bubble.style.visibility = 'hidden';
      bubble.textContent = '';
      shown = false;
      restore();
      active = null;
    };
    const place = () => {
      frame = 0;
      if (!shown || !active || !bubble.textContent) return;
      const layout = computeTipLayout(active.getBoundingClientRect(), bubble);
      bubble.setAttribute('data-side', layout.side);
      bubble.style.left = `${layout.left}px`;
      bubble.style.top = `${layout.top}px`;
      bubble.style.visibility = 'visible';
    };
    const schedule = () => {
      if (!shown || frame) return;
      frame = requestAnimationFrame(place);
    };
    const closestTitle = (target) => (target && typeof target.closest === 'function' ? target.closest('[title]') : null);
    const arm = (node) => {
      const text = node.getAttribute('title');
      if (!text) return;
      active = node;
      node.setAttribute('data-ss-saved-title', text);
      node.removeAttribute('title');
      bubble.textContent = text;
      shown = false;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = 0;
        shown = true;
        place();
      }, TIP_DELAY);
    };
    const over = (event) => {
      const node = closestTitle(event.target);
      if (!node || node.closest('[data-tip]') || !node.closest('.ss-root')) return;
      if (node === active) return;
      hide();
      arm(node);
    };
    const out = (event) => {
      if (!active) return;
      if (event.relatedTarget && typeof active.contains === 'function' && active.contains(event.relatedTarget)) return;
      hide();
    };
    const onfocus = (event) => {
      const node = closestTitle(event.target);
      if (!node || node.closest('[data-tip]') || !node.closest('.ss-root')) return;
      hide();
      arm(node);
    };
    document.addEventListener('mouseover', over, true);
    document.addEventListener('mouseout', out, true);
    document.addEventListener('focusin', onfocus, true);
    document.addEventListener('focusout', out, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseover', over, true);
      document.removeEventListener('mouseout', out, true);
      document.removeEventListener('focusin', onfocus, true);
      document.removeEventListener('focusout', out, true);
      window.removeEventListener('scroll', hide, true);
      if (frame) cancelAnimationFrame(frame);
      hide();
      bubble.remove();
    };
  };
  ctx.effect(() => registerNativeTitleTips(), 'dsh-keeper: native title tooltips');

  const getLocaleId = () => {
    try {
      const snapshot = ctx.locale.getSnapshot();
      const id =
        snapshot?.active ??
        snapshot?.id ??
        snapshot?.locale ??
        snapshot?.lang ??
        snapshot?.language;
      if (typeof id === 'string' && id) return id;
    } catch {
      /* fall through */
    }
    try {
      const locale = typeof ctx.locale.getLocale === 'function' ? ctx.locale.getLocale() : null;
      const id = typeof locale === 'string' ? locale : locale?.active;
      if (typeof id === 'string' && id) return id;
    } catch {
      /* fall through */
    }
    return 'en';
  };

  const listPanels = () => {
    let entries = [];
    try {
      if (ctx.slots && typeof ctx.slots.entriesOfSlot === 'function') {
        entries = ctx.slots.entriesOfSlot('sidebar.panellist') ?? [];
      }
    } catch {
      entries = [];
    }
    const locale = getLocaleId();
    // entriesOfSlot yields StoredEntry records ({component, options, ...}); older
    // builds handed the flat options object, so accept both shapes.
    return entries
      .map((entry) => {
        const options = entry && typeof entry === 'object' && entry.options ? entry.options : entry;
        return {
          id: String(options?.id ?? ''),
          order: Number(options?.order ?? 100),
          label: resolveLabel(options, t, locale),
          component: entry && entry.component ? entry.component : null,
          registrant: entry && typeof entry.registrant === 'string' ? entry.registrant : '',
        };
      })
      .filter((panel) => panel.id !== '')
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  };

  const listSettingsSections = () => {
    let entries = [];
    try {
      if (ctx.slots && typeof ctx.slots.entries === 'function') {
        entries = ctx.slots.entries('settings.section') ?? [];
      }
    } catch {
      entries = [];
    }
    if ((!Array.isArray(entries) || entries.length === 0) && ctx.slots && typeof ctx.slots.entriesOfSlot === 'function') {
      try {
        entries = ctx.slots.entriesOfSlot('settings.section') ?? [];
      } catch {
        entries = [];
      }
    }
    const locale = getLocaleId();
    return entries
      .map((entry) => {
        const options = entry && typeof entry === 'object' && entry.options ? entry.options : entry;
        const id = String(options?.id ?? '');
        return {
          id,
          order: Number(options?.order ?? 100),
          label: resolveLabel(options, t, locale) || id,
        };
      })
      .filter((section) => section.id !== '')
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  };

  let lastHidden = [];

  const applyHide = (hiddenIds, panels) => {
    const set = new Set((hiddenIds ?? []).filter((id) => typeof id === 'string'));
    lastHidden = [...set];
    const rules = [];
    for (const panel of panels ?? listPanels()) {
      if (set.has(panel.id)) {
        rules.push(rowRule('button[class*="panelRow"]', panel.label || panel.id));
      }
    }
    const moreChildrenVisible = !set.has(MORE_ROW_BROWSE) || !set.has(MORE_ROW_CREATE);
    const moreHidden =
      set.has(MORE_PANEL_ID) || (!moreChildrenVisible && !hasForeignMoreRows());
    if (moreHidden) {
      // The More launcher carries the sidebar's own localized label.
      for (const label of ['更多', 'More']) {
        rules.push(rowRule('button[class*="panelRow"]', label));
      }
    }
    if (set.has(MORE_ROW_BROWSE)) {
      rules.push(`[${MORE_ROW_MARKER}="browse"]{display:none!important}`);
    }
    if (set.has(MORE_ROW_CREATE)) {
      rules.push(`[${MORE_ROW_MARKER}="create"]{display:none!important}`);
    }
    setHideRules(rules);
  };

  const subscribePanels = (callback) => {
    const offs = [];
    const wrap = (register) => {
      try {
        const off = register();
        if (typeof off === 'function') offs.push(off);
      } catch {
        /* slot/locale subscription is optional */
      }
    };
    wrap(() => ctx.slots.subscribe('sidebar.panellist', callback));
    wrap(() => ctx.slots.subscribe('sidebar.panellist.actions', callback));
    wrap(() => ctx.locale.subscribe(callback));
    return () => {
      for (const off of offs) {
        try {
          off();
        } catch {
          /* ignore */
        }
      }
    };
  };

  const api = async (method, payload) => {
    let url;
    try {
      url = new URL(`${API_BASE}${method}`, document.baseURI).toString();
    } catch {
      url = `${API_BASE}${method}`;
    }
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`HTTP ${response.status}`);
    }
    if (!data || data.ok !== true) {
      throw new Error(data?.error?.message || `HTTP ${response.status}`);
    }
    return data.value;
  };

  const openSession = async (sessionId) => {
    try {
      if (ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function') {
        const result = ctx.uiWorkspace.openSession(sessionId);
        if (result && typeof result.then === 'function') await result;
        return true;
      }
    } catch (error) {
      console.warn('[dsh-keeper] openSession failed:', error);
    }
    /* Never fall back to selecting the conversation panel: that would show a
       fresh blank session instead of the one the user asked for. */
    return false;
  };

  const openPanel = (panelId) => {
    try {
      if (ctx.layout && typeof ctx.layout.selectPanel === 'function') {
        ctx.layout.selectPanel(panelId);
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  };

  const copyText = async (text) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(String(text));
      }
    } catch {
      /* clipboard is optional */
    }
  };

  /**
   * Open the host settings modal on our section. The shell owns the modal state
   * in a slot-scoped store (`sidebar.settings` → `store.actions.openSection`)
   * and exposes no client service, so resolve that store through the slot host
   * face; if the internals move, click the host's own sidebar trigger and pick
   * our marked nav row once the dialog mounts. Returns false when neither path
   * exists, letting the caller fall back to the hint toast.
   */
  const openSettings = () => {
    try {
      const slots = ctx.slots;
      const entries = slots && typeof slots.entriesOfSlot === 'function' ? slots.entriesOfSlot('sidebar.settings') : null;
      const entry = (entries || []).find((candidate) => candidate && candidate.store !== undefined);
      const host = slots && typeof slots.hostFace === 'function' ? slots.hostFace() : null;
      const store = host && typeof host.storeOf === 'function' && entry ? host.storeOf(entry) : null;
      const actions = store && store.actions;
      if (actions && typeof actions.openSection === 'function') {
        actions.openSection(PANEL_ID);
        return true;
      }
      if (actions && typeof actions.open === 'function') {
        actions.open();
        return true;
      }
    } catch (error) {
      console.warn('[dsh-keeper] settings store route unavailable:', error);
    }

    try {
      if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false;
      const trigger =
        document.querySelector('[class*="settingsArea"] button[aria-haspopup="dialog"]') ||
        document.querySelector('button[aria-haspopup="dialog"][aria-keyshortcuts]');
      if (!trigger || typeof trigger.click !== 'function') return false;
      trigger.click();
      let attempts = 0;
      const focusSection = () => {
        if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
        if (!document.querySelector('[role="dialog"]')) {
          attempts += 1;
          if (attempts < 40 && typeof requestAnimationFrame === 'function') requestAnimationFrame(focusSection);
          return;
        }
        const wanted = String(t('settingsNav') ?? '').replace(/\s+/g, '');
        let nav = null;
        document.querySelectorAll('[role="dialog"] nav button').forEach((button) => {
          if (wanted !== '' && String(button.textContent ?? '').replace(/\s+/g, '').endsWith(wanted)) {
            nav = button;
          }
        });
        if (nav && typeof nav.click === 'function') {
          nav.click();
          return;
        }
        attempts += 1;
        if (attempts < 40 && typeof requestAnimationFrame === 'function') requestAnimationFrame(focusSection);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusSection);
      return true;
    } catch (error) {
      console.warn('[dsh-keeper] settings trigger fallback unavailable:', error);
      return false;
    }
  };

  const openSettingsSection = (sectionId) => {
    const id = String(sectionId || '');
    if (!id) return false;
    try {
      const slots = ctx.slots;
      const entries = slots && typeof slots.entriesOfSlot === 'function' ? slots.entriesOfSlot('sidebar.settings') : null;
      const entry = (entries || []).find((candidate) => candidate && candidate.store !== undefined);
      const host = slots && typeof slots.hostFace === 'function' ? slots.hostFace() : null;
      const store = host && typeof host.storeOf === 'function' && entry ? host.storeOf(entry) : null;
      const actions = store && store.actions;
      if (actions && typeof actions.openSection === 'function') {
        actions.openSection(id);
        return true;
      }
      if (actions && typeof actions.open === 'function') {
        actions.open();
        return true;
      }
    } catch (error) {
      console.warn('[dsh-keeper] settings section route unavailable:', error);
    }
    return false;
  };

  // Remember which plugins owned a sidebar panel, so a plugin disabled at
  // runtime can keep its row (and Enable button) even after a page reload.
  const PANEL_MEMORY_KEY = 'dsh-keeper:panel-memory';
  const readPanelMemory = () => {
    try {
      const raw = window.localStorage.getItem(PANEL_MEMORY_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      return {};
    }
  };
  const writePanelMemory = (entries) => {
    try {
      window.localStorage.setItem(PANEL_MEMORY_KEY, JSON.stringify(entries));
    } catch (error) {
      // Best effort only: the in-memory map still works for this session.
    }
  };

  let quickJump = null;
  let quickJumpShortcuts = null;
  let quickJumpShortcutError = '';
  let quickJumpRecording = false;
let pendingTabSwitch = null;
  const quickJumpKeyListeners = new Set();
  const readQuickJumpKeys = () => {
    try {
      const entries = quickJumpShortcuts && typeof quickJumpShortcuts.catalog?.getSnapshot === 'function'
        ? quickJumpShortcuts.catalog.getSnapshot()
        : null;
      const row = Array.isArray(entries) ? entries.find((entry) => entry && entry.id === QUICK_JUMP_ID) : null;
      return Array.isArray(row?.keys) ? row.keys : [];
    } catch (error) {
      return [];
    }
  };
  const publishQuickJumpKeys = () => {
    const keys = readQuickJumpKeys();
    for (const listener of quickJumpKeyListeners) {
      try {
        listener(keys);
      } catch (error) {
        /* ignore listener errors */
      }
    }
  };

  const bridge = {
    api,
    listPanels,
    listSettingsSections,
    getLocaleId,
    openPanel,
    openSettingsSection,
    setPendingTab: (payload) => {
      pendingTabSwitch = payload && typeof payload === 'object' ? payload : null;
    },
    takePendingTab: () => {
      const value = pendingTabSwitch;
      pendingTabSwitch = null;
      return value;
    },
    openSettings,
    copyText,
    applyHide,
    subscribePanels,
    hasForeignMoreRows,
    openSession,
    quickJump: () => {
      if (quickJump) quickJump.toggle();
    },
    shortcutKeys: readQuickJumpKeys,
    shortcutError: () => quickJumpShortcutError,
    shortcutPlatform: () => {
      try {
        return quickJumpShortcuts && typeof quickJumpShortcuts.platform === 'string'
          ? quickJumpShortcuts.platform
          : 'windows';
      } catch (error) {
        return 'windows';
      }
    },
    describeShortcut: (binding) => {
      try {
        if (!quickJumpShortcuts || typeof quickJumpShortcuts.describeBinding !== 'function') return null;
        const info = quickJumpShortcuts.describeBinding(binding);
        if (!info) return null;
        const conflicts = Array.isArray(info.conflicts)
          ? info.conflicts.filter((id) => id !== QUICK_JUMP_ID)
          : [];
        return { ...info, conflicts };
      } catch (error) {
        return null;
      }
    },
    saveShortcut: async (binding) => {
      const shortcuts = quickJumpShortcuts;
      if (!shortcuts || typeof shortcuts.edit !== 'function') throw new Error('shortcut service unavailable');
      const snapshot = shortcuts.config && typeof shortcuts.config.getSnapshot === 'function'
        ? shortcuts.config.getSnapshot()
        : null;
      if (!snapshot || snapshot.revision === undefined) throw new Error('shortcut config unavailable');
      const result = await shortcuts.edit({ type: 'set', id: QUICK_JUMP_ID, binding }, snapshot.revision);
      if (result && result.status === 'saved') return result;
      const reason = result && result.issue
        ? String(result.issue)
        : result && Array.isArray(result.conflicts) && result.conflicts.length > 0
          ? result.conflicts.join(',')
          : String((result && result.status) || 'unknown');
      throw new Error(reason);
    },
    resetShortcut: async () => {
      if (!quickJumpShortcuts || typeof quickJumpShortcuts.edit !== 'function') {
        throw new Error(quickJumpShortcutError || 'shortcut service unavailable');
      }
      const snapshot = quickJumpShortcuts.config?.getSnapshot?.();
      const revision = snapshot?.revision;
      if (revision === undefined) throw new Error('shortcut config not ready');
      const result = await quickJumpShortcuts.edit({ type: 'reset', id: QUICK_JUMP_ID }, revision);
      if (!result || result.status !== 'saved') {
        throw new Error(
          result?.issue
            ?? (result?.conflicts?.length ? `conflicts: ${result.conflicts.join(', ')}` : result?.status ?? 'reset failed'),
        );
      }
      return result;
    },
    setShortcutRecording: (active) => {
      quickJumpRecording = active === true;
      try {
        if (quickJumpShortcuts && typeof quickJumpShortcuts.recording === 'function') {
          return Promise.resolve(quickJumpShortcuts.recording(active === true)).catch(() => {});
        }
      } catch (error) {
        /* ignore */
      }
      return Promise.resolve();
    },
    subscribeShortcutKeys: (listener) => {
      if (typeof listener !== 'function') return () => {};
      quickJumpKeyListeners.add(listener);
      listener(readQuickJumpKeys());
      return () => quickJumpKeyListeners.delete(listener);
    },
    panelMemory: readPanelMemory(),
    rememberPanels: writePanelMemory,
    ...makeStyles(),
  };
  quickJump = createQuickJump(bridge, t);

  // Session-wide quick jump: Ctrl+Alt+K (Cmd+Option+K on macOS) on desktop.
  // On Web the host registers Ctrl+Alt+K for its sidebar search, so Web keeps
  // Ctrl+Alt+J to avoid a shortcut conflict. Web/Linux only admits
  // Slash/Comma/Period defaults, so no web:linux binding is declared.
  try {
    if (typeof ctx.inject === 'function') {
      ctx.inject(['shortcuts'], (scope) => {
        scope.effect(() => {
          const shortcuts = scope.shortcuts;
          if (!shortcuts || typeof shortcuts.register !== 'function') return () => {};
          quickJumpShortcuts = shortcuts;
          const defaults = {
            'desktop:macos': { code: 'KeyK', modifiers: ['primary', 'alt'] },
            'desktop:windows': { code: 'KeyK', modifiers: ['primary', 'alt'] },
            'desktop:linux': { code: 'KeyK', modifiers: ['primary', 'alt'] },
            'web:macos': { code: 'KeyJ', modifiers: ['primary', 'alt'] },
            'web:windows': { code: 'KeyJ', modifiers: ['primary', 'alt'] },
          };
          let dispose = () => {};
          try {
            dispose = shortcuts.register({
              id: QUICK_JUMP_ID,
              label: () => t('quickJump'),
              aliases: ['jump', 'quick jump', '快速跳转', 'palette'],
              defaults,
              regions: ['page', 'editable'],
              modals: [],
              resolve: () => (quickJumpRecording
                ? { status: 'pass' }
                : {
                    status: 'handled',
                    run: () => {
                      if (quickJump) quickJump.toggle();
                    },
                  }),
            });
            quickJumpShortcutError = '';
          } catch (error) {
            quickJumpShortcutError = String(error?.message ?? error);
            console.warn('[dsh-keeper] quick jump shortcut registration failed:', error);
          }
          const offCatalog = shortcuts.catalog && typeof shortcuts.catalog.subscribe === 'function'
            ? shortcuts.catalog.subscribe(() => publishQuickJumpKeys())
            : () => {};
          publishQuickJumpKeys();
          return () => {
            try {
              dispose();
            } catch (error) {
              /* ignore */
            }
            try {
              offCatalog();
            } catch (error) {
              /* ignore */
            }
            quickJumpShortcuts = null;
          };
        }, 'dsh-keeper: quick jump shortcut');
      });
    }
  } catch (error) {
    console.warn('[dsh-keeper] quick jump shortcut unavailable:', error);
  }

  /** Register without taking the whole plugin down if a host lacks a slot. */
  const safeRegister = (options, component) => {
    try {
      return ctx.slots.register(options, component);
    } catch (error) {
      console.warn('[dsh-keeper] slot registration failed:', options?.name, error);
      return () => {};
    }
  };

  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 2,
          label: () => t('panelName'),
          locale: NS,
        },
        (owner) => React.createElement(SidebarLauncher, {
          size: owner?.size ?? 16,
          active: Boolean(owner?.active),
          t,
        }),
      ),
    'dsh-keeper: panel launcher',
  );

  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ t, bridge, getSessions: () => ctx.sessions }),
        },
        MainPanel,
      ),
    'dsh-keeper: main panel',
  );

  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'settings.section',
          id: 'dsh-keeper',
          order: 60,
          label: () => t('settingsNav'),
          locale: NS,
          inject: () => ({
            t,
            bridge,
            pickDirectory: () =>
              ctx.uiWorkspace && typeof ctx.uiWorkspace.pickDirectory === 'function'
                ? ctx.uiWorkspace.pickDirectory()
                : Promise.reject(new Error('directory picker is unavailable')),
          }),
        },
        SettingsPage,
      ),
    'dsh-keeper: settings page',
  );

  // DSH >= 0.2.2: the settings shell asks `settings.section.icon` for the row
  // glyph, filtered by the matching settings.section id. Same mark as the
  // sidebar launcher, and no DOM patching needed.
  ctx.effect(
    () =>
      safeRegister(
        {
          name: 'settings.section.icon',
          id: 'dsh-keeper',
          locale: NS,
        },
        (owner) => React.createElement(PanelIcon, { size: owner?.size ?? 16, active: Boolean(owner?.active) }),
      ),
    'dsh-keeper: settings section icon',
  );

  ctx.effect(() => {
    const reapply = () => applyHide(lastHidden, listPanels());
    const off = subscribePanels(reapply);
    // Warms the module-level snapshot cache before the panel is first opened,
    // which also lets the hidden-panel CSS apply from the same response.
    loadBootstrap(bridge)
      .then((value) => {
        lastHidden = Array.isArray(value?.state?.hiddenPanels) ? value.state.hiddenPanels : [];
        reapply();
      })
      .catch(() => {
        /* the panel list stays visible when state cannot be read */
      });
    return off;
  }, 'dsh-keeper: hidden panel state');

  // Runs for the whole app session, not only while the plugin page is mounted.
  ctx.effect(() => startNotifier(bridge, t, ctx), 'dsh-keeper: notification notifier');
}

window.__ModuleLoader__.load({
  id: 'dsh-keeper-plugin',
  factory(require) {
    React = require('react');
    return { name: 'dsh-keeper', inject: ['slots', 'locale', 'theme', 'layout', 'sessions', 'uiWorkspace'], apply };
  },
});
})();

