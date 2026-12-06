<p align="center">
  <img src="https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/icon.svg" width="72" height="72" alt="DSH Keeper icon">
</p>

<h1 align="center">DSH 管家 · DSH Keeper</h1>

<p align="center">
  统一管理 DeepSeek Harness 的工作区会话、插件、侧栏入口与任务通知。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-keeper-plugin"><img alt="npm" src="https://img.shields.io/npm/v/dsh-keeper-plugin.svg"></a>
  <a href="https://www.npmjs.com/package/dsh-keeper-plugin"><img alt="npm downloads" src="https://img.shields.io/npm/dt/dsh-keeper-plugin.svg"></a>
  <a href="https://github.com/swrabbit/dsh-keeper/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="DSH" src="https://img.shields.io/badge/DSH-%3E%3D0.2.2--rc.1-6f5cff.svg">
</p>

DSH 管家是一个带左侧栏入口的 DSH 插件。它把散落在 DSH 各处的事情收进一个管理页：
按工作区查看和清理会话、查看插件与侧栏入口、管理删除后的回收站，以及设置任务完成、
失败或等待操作时的提醒。通知中心会保留本机提醒历史，静音规则可以按时段、提醒类型或
工作区只留记录、不打扰。

> 插件不主动联网，也不含遥测；所有数据都留在本机，唯一的外发是点击「译成中文」时经 DSH 的模型服务发送插件描述。

## 界面预览

| 会话管理 | 通知中心 |
| --- | --- |
| ![会话管理](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/01-sessions.png?v=0.1.8) | ![通知中心](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/02-notifications.png?v=0.1.8) |

| 插件管理 | 回收站 |
| --- | --- |
| ![插件管理](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/03-plugins.png?v=0.1.8) | ![回收站](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/04-trash.png?v=0.1.8) |

<details>
<summary>更多界面截图</summary>

| 任务状态通知 | 静音规则 |
| --- | --- |
| ![任务状态通知](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/05-notify-tasks.png?v=0.1.8) | ![静音规则](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/06-notify-quiet.png?v=0.1.8) |

| 其他已加载插件 | 插件详情 |
| --- | --- |
| ![其他已加载插件](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/07-plugins-other.png?v=0.1.8) | ![插件详情](https://raw.githubusercontent.com/swrabbit/dsh-keeper/main/docs/screenshots/08-plugin-detail.png?v=0.1.8) |

</details>

## 功能

### 会话管理

- 按工作区分组展示会话：标题、最后活动时间、消息数、日志占用，以及运行中、已归档、
  空会话等状态徽标。
- 搜索、按活动时间 / 大小 / 标题排序；当前工作区高亮；列表自动刷新，会话变化及时同步。
- 悬停会话行可查看摘要卡片：标题、工作区与路径、消息数 / 大小 / 最后更新时间、运行中 / 已归档 / 空会话徽标，以及右侧按钮可执行的操作；卡片跟随光标、不会遮住右侧按钮，窗口较窄时自动落到行下方。默认 400ms 触发，可在设置中关闭，或改为 300 / 400 / 600 / 800 毫秒。
- 列表「删除会话」的行为可在设置中二选一，默认移入回收站：
  - **归档**：只从侧栏隐藏，随时可以取消归档，不移动磁盘文件。
  - **移入回收站**（默认）：先把运行中的会话解绑，再把日志目录移入插件回收站；可以恢复，
    删除后还有撤销提示。
  - **永久删除**：直接删除会话日志目录，并同步清理投影缓存、溢出缓存、工作区挂载、
    归档/置顶状态与会话索引；运行中的会话禁止删除。
  - 删除前是否弹确认框由设置「删除前二次确认」统一控制，覆盖列表删除、彻底删除、清空回收站与清理空会话。
- 批量选择、批量归档、批量删除。
- 清理空会话（仍先移入回收站）、「空间占用排行」Top 5、删除前导出会话日志。
- 会话自动整理：会话管理工具栏入口；弹窗内设置闲置天数、大小阈值、是否包含空会话、排除工作区与执行动作（归档 / 移入回收站），规则摘要与候选列表实时预演；启用后可勾选并执行，默认关闭。
- 侧栏显示预设：精简 / 全部显示。

### 统计

- 会话管理工具栏的统计入口（柱状图图标）会从右侧打开统计抽屉，抽屉只覆盖当前面板。
- 时间范围：全部 / 近 7 天 / 近 30 天（按最近活动），可按工作区筛选。
- 汇总卡片：会话总数、运行中、空会话、已归档、总占用、总消息数。
- Top 10 排行：按大小或消息数排序，带占用条；按工作区表格展示会话数、运行中、占用、消息数与最近活动。
- 抽屉右上角可导出当前筛选结果的 CSV（UTF-8 BOM，字段：会话、工作区、状态、大小、消息数、最近活动、创建时间）。

### 通知管理

- 任务完成、任务失败、等待操作/审批时提醒；已处理 DSH 审批请求的 waterfall 短路问题，
  等待审批也能收到提醒。
- 提醒方式：
  - **横幅**：仅当 DSH 在后台或窗口失焦时出现；窗口在前台时不弹横幅。
  - **声音**：前台、后台都会播放，可单独关闭。
- **桌面通知权限**：横幅需要先授权系统通知；「桌面通知」卡片顶部显示授权状态（已授权 / 尚未授权 / 已被拒绝 / 不支持），可随时「重新检测」；被拒绝时「如何开启」会弹出分平台步骤（Windows / macOS / Web），Windows 桌面端还可复制设置路径。
- 音量滑杆与数字输入；内置提示音试听；支持自定义 mp3 / wav / ogg。
- **通知中心**：提醒历史保存在本机，区分未读 / 已读；支持整体收起 / 展开、「全部标为已读」「清空记录」（清空前会二次确认），
  点击条目直接打开对应会话；未读数显示在「通知管理」标签与通知中心标题上，侧栏入口在有未读时也会显示一个状态圆点（完成绿🟢、等待输入琥珀🟡、失败或中断红🔴）。
  默认渲染最近 30 条，滚动到底自动加载更多，并在列表底部提示已加载条数。
  可切换是否记录历史，并设置保留时长（7 / 30 / 90 天或永久，默认 30 天、最多 500 条）。
- **未读判定**：窗口在后台、失焦、不在当前会话，或插件面板挡住会话时，通知记为未读；
  回到前台且当前会话可见时自动标为已读；重连后会话状态未知时先按未读处理；空会话不记录。
- **静音规则**（只抑制提醒；开启记录时，通知中心仍会记录）：
  - **免打扰时段**：每天在设定时间段内不弹横幅、不响提示音；开始时间晚于结束时间表示跨天，
    例如 22:00–08:00。
  - **静音「任务完成」提醒**：只静音「任务完成」这一类；失败、异常打断、等待操作不受影响，
    照常提醒。
  - **按工作区静音**：勾选的工作区只写入通知中心，不弹横幅、不响提示音；未勾选的工作区不受影响。
- **快速跳转**：按 `Ctrl+Alt+K`（macOS `⌘+Option+K`，可在「设置 → DSH 管家 → 快捷键」修改）打开面板；支持跨工作区搜索会话、工作区、设置分页、插件入口与操作，并可用 chips 在全部 / 管家 / 设置 / 插件 / 工作区 / 会话之间过滤，按最近使用排序，列表滚动到底自动加载。会话管理页工具栏也有入口。
  可直接打开各管理标签、宿主设置分页、对应插件面板（失败时回退到插件管理并带过滤）、恢复回收站会话、复制 Session ID，以及全部标为已读 / 清空通知历史 / 打开数据目录 / 刷新数据。
- 点击通知直接切换到对应会话；可一键恢复默认设置。
- 桌面通知不可用时，自动回落到应用内角标提示。

### 插件管理

- 查看当前 profile 的插件清单、版本、来源、bundle 信息和注册的侧栏入口；行内徽标区分
  内置 / 官方 / 第三方 / 本地插件 / 预设，并显示自身兼容性（兼容 / 未声明 / 未知）。
- 按状态（全部 / 已启用 / 已禁用）与来源（全部来源 / 内置 / 官方 / 第三方 / 本地插件 / 预设）筛选，
  支持「全部展开」；搜索可按插件名称、包名或入口 id 过滤。
- 展开插件行查看详情：完整包名、入口 id、版本、来源、安装方式、作用域、所属预设、加载状态、
  只读原因、是否可卸载，以及兼容范围（`engines.dsh`）与兼容性原因。
- 逐项开关侧栏入口，即时生效并持久化；可禁用 / 启用插件，或卸载插件（带图标与二次确认）。
- 只隐藏入口，不会停用插件本体；内置插件入口始终保留，内置插件与官方插件的可操作性会区分提示。

### 回收站

- 列出已删除会话的原工作区、原路径、大小和删除时间。
- 恢复到原路径并重新挂回工作区；也可以单项或批量彻底删除、清空回收站。
- 回收站元数据保存在每个条目的 `~/.dsh/storages/dsh-keeper/trash/<trashId>/.dsh-keeper-trash.json`，不碰 DSH 自己的会话存储格式。

### 界面与本地化

- 中 / 英双语，跟随 DSH 语言自动切换。
- 使用 DSH 主题 token，自动适配 light / dark；设置页与通知页的关键行使用统一的线性图标。
- 设置页位于「设置 → DSH 管家」，与侧栏入口使用同一枚管家图标。

## 安装

### 从插件市场安装（推荐）

DSH 管家已收录到 awesome-dsh-plugin 索引，可直接在 DSH 的插件市场中搜索安装：

1. 打开 DSH 的「设置 → 插件市场」。
2. 搜索 **DSH 管家** 或 `dsh-keeper-plugin`，点击安装。
3. 安装后完全退出并重新启动 DSH。

> 如果市场里搜不到，先在「插件市场 → 发现」中添加索引源
> <https://bruc3van.com/dsh-plugins/index.json>，再搜索；也可以直接使用下面的 npm 或 CLI 方式安装。

### 从 npm 安装

在 DSH 的插件管理器中选择「安装 bundle / 从 npm 安装」，输入：

```text
dsh-keeper-plugin
```

安装完成后完全退出并重启 DSH。插件会以 bundle 形式并入当前 profile。

### 使用 dsh CLI 安装

```sh
# 安装
dsh plugin --profile desktop add dsh-keeper-plugin

# 或更新到最新版
dsh plugin --profile desktop update dsh-keeper-plugin@latest
```

`--profile` 后填你在用的 profile 名（DSH Desktop 默认是 `desktop`）。安装完成后重启 DSH Desktop；
如果用的是 `dsh web` 启动的 Web UI，刷新页面即可，无需构建。

## 使用指南

安装后重启 DSH（Web UI 刷新页面即可），左侧栏底部会出现「DSH 管家」入口；点击后在主工作区打开管理页。顶部标签依次为：

- **会话管理**：按工作区查看和清理会话，支持删除（移入回收站 / 永久删除）、批量归档、清理空会话；工具栏也提供快速跳转入口。
- **通知管理**：提醒历史与未读状态、记录开关与保留时长、「桌面通知」权限状态与提醒方式（横幅 / 声音）、静音规则和自定义提示音。
- **插件管理**：查看已安装插件与侧栏入口，按状态 / 来源筛选，展开详情查看版本、来源与兼容性，逐项开关入口、禁用 / 启用或卸载插件；插件描述可「译成中文」。
- **回收站**：恢复已删除的会话，或彻底删除 / 清空。

标签上会显示会话数与回收站条数，通知有未读时显示未读数；侧栏入口也会出现状态圆点（颜色随未读类型变化）。任意页面按 `Ctrl+Alt+K`（macOS `⌘+Option+K`）打开快速跳转面板，键位可在「设置 → DSH 管家 → 快捷键」重新录制；入口被隐藏后，可从「设置 → DSH 管家 → 显示侧栏入口」恢复。

设置页在「设置 → DSH 管家」，包含删除会话行为、删除前二次确认、会话行悬停预览与预览延迟、快捷键、显示侧栏入口、默认导出格式、清除翻译缓存、打开数据目录、清空回收站，以及「恢复默认设置」/「恢复侧栏入口显示」与「关于」（仅版本号）。提醒方式、声音和静音规则在「通知管理」标签内。

## 数据与权限

插件的数据都保存在本机；下表是默认位置（`~` 为用户主目录，设置了 `DSH_HOME` 时以它为准）。

| 内容 | 位置 |
| --- | --- |
| 插件设置、侧栏隐藏项、通知设置 | `~/.dsh/storages/dsh-keeper/state.json` |
| 回收站 | `~/.dsh/storages/dsh-keeper/trash/<trashId>/` |
| 回收站条目元数据 | `~/.dsh/storages/dsh-keeper/trash/<trashId>/.dsh-keeper-trash.json` |
| 自定义提示音 | `~/.dsh/storages/dsh-keeper/sounds/<normal 或 interrupt>.<mp3 / wav / ogg>`（单个文件最大 2 MB） |
| 插件描述翻译缓存 | `~/.dsh/storages/dsh-keeper/translations.json`（最多 400 条，保留 90 天） |
| 通知诊断日志 | `~/.dsh/storages/dsh-keeper/notify-debug.log`（最大 512 KB） |
| 通知历史与已读状态 | 本机 `localStorage`（键 `dsh-keeper:notify-log`，默认保留 30 天、最多 500 条，可在通知管理页调整或关闭），以及同前缀的界面偏好、最近使用等记录 |
| 会话日志 | `~/.dsh/sessions/<workspace>/session-<uuid>/session.v4.jsonl.zstd`（由 DSH 管理；插件只读取内容，删除或恢复时移动 / 删除目录） |

读写都通过 DSH 的 Host 服务完成，本机接口只接受同源 POST 并做连接信任校验。点击插件详情里的「译成中文」时，待翻译的插件描述会经 DSH 的模型服务发送一次，译文缓存在本机。

插件**不会**：

- 上传会话内容、日志或工作区路径；
- 读取与插件功能无关的文件；
- 修改 DSH 安装目录或全局 npm 包；
- 在后台自动删除任何会话。

需要彻底清理插件数据时，删除 `~/.dsh/storages/dsh-keeper/` 目录，并清除本机 `dsh-keeper:` 开头的 `localStorage`；回收站里的会话会一并丢失。

从旧版本升级时，首次加载会把旧数据目录、回收站元数据和界面偏好迁移到 `dsh-keeper`，旧目录保留一版作为回退。

## 兼容性

- 开发和主要验证环境：**DSH Desktop 0.2.2-rc 系列（Windows）**。
- DSH Desktop 目前提供 **Windows 与 macOS** 安装包；Linux 没有桌面端，请使用 `dsh web` 启动的 Web UI，本插件在 Web UI 中同样可用。
- `package.json` 声明 `engines.dsh: ">=0.2.2-rc.1"`。macOS 桌面端与 Web 端尚未做完整回归，更新的 0.2.3 与 0.3 版本也尚未逐版验证；遇到平台差异或兼容问题，欢迎提 issue。
- 插件页会显示自身的兼容状态（兼容 / 不兼容 / 未声明 / 未知）；判定基于 `engines.dsh` 与 semver 范围。

### 注意事项

- **侧栏入口依赖宿主界面**：入口的显示/隐藏基于 DSH 客户端样式实现；宿主更新导致类名变化时，入口可能重新出现，但不会报错，也不影响插件本体。
- **永久删除不可撤销**：会直接删除会话日志目录，无法撤销；需要保留恢复余地时请使用「移入回收站」。运行中的会话不能永久删除，需先停止任务或等待结束。
- **通知历史只保存在本机**：记录存于 `localStorage`（默认保留 30 天、最多 500 条，可在通知管理页调整或关闭），清理站点数据会一并清除。
- **快捷键可能被宿主占用**：快速跳转默认 `Ctrl+Alt+K`（macOS `⌘+Option+K`）；Web 端该组合被占用时会自动改用 `Ctrl+Alt+J`，也可在设置页的「快捷键」行直接录制新键位。工具栏按钮不受影响。
- **插件兼容徽标只针对本插件**：插件页的「兼容性」基于 DSH 管家的 `engines.dsh` 判断；其他插件未声明 `engines` 时显示「未声明」或「未知」，仅表示无法判断，不代表不能运行。

## 更新日志

### 未发布

**新增**

- 会话自动整理执行后，结果会写入通知中心（「自动整理」类型，按已读记录，受记录开关与保留时长约束）。
- 新增 node:test 单元测试与 GitHub Actions CI（自动整理候选、通知策略、统计聚合、语法与打包校验）。
- 会话管理工具栏新增「统计」入口：右侧抽屉按时间范围 / 工作区汇总会话数、运行中、空会话、归档、占用与消息数，提供 Top 10 排行、按工作区表格与 CSV 导出；抽屉带滑入 / 滑出过渡，支持 Esc 与点击遮罩关闭。

**优化**

- 会话自动整理默认大小阈值从 100 MB 调整为 10 MB。
- 删除会话、清理空会话、清空回收站与彻底删除的确认框会逐项列出会话名与大小；长列表限高滚动。

### 0.1.8 - 2026-12-04

**新增**

- 会话自动整理：「会话管理」工具栏新增「会话自动整理」入口，按闲置天数、大小阈值、空会话找出可归档或移入回收站的会话；先预演、勾选后再执行，支持排除工作区；默认关闭，规则保存在本机。

**优化**

- 桌面通知：权限状态、重新检测与开启指引合并到「桌面通知」卡片顶部，被拒绝时可直接查看各平台开启步骤。
- 操作提示：按成功 / 警告 / 错误区分图标，多条依次排列；「重新检测」「发送测试」会按当前状态给出下一步建议。
- 通知中心：卡片支持整体收起 / 展开，标题行保留记录数与箭头，收起 / 展开带过渡动画，页脚按钮与统计保持单行。
- 插件管理：列表与详情信息更精简（来源「本地插件」改称「本地」、版本与来源合并为一行、加载状态直接显示禁用原因），并修正内置插件的来源与只读原因显示。
- 插件管理：兼容性说明更简洁，状态标签与操作按钮之间增加分隔，禁用 / 启用与卸载的图标更直观。
- 会话自动整理：规则改为 2×2 布局、开关置顶；关闭时规则与列表只读，底部只显示「关闭」；排除工作区支持展开 / 收起与单个全选切换；规则摘要超过 3 个时截断、悬浮显示完整规则。
- 会话自动整理：结果弹窗收窄并显示状态统计；规则摘要分层配色，排除工作区的全选改为单个切换按钮。
- 会话管理：工具栏按「搜索 / 排序」「筛选」「动作」分组；刷新改为图标并在点击后轻提示，快速跳转不再常驻显示快捷键，统计并入筛选行。

**修复**

- 通知中心收起后，页脚按钮与统计因内边距反馈而竖排 / 错位。

更早版本见 [CHANGELOG.md](https://github.com/swrabbit/dsh-keeper/blob/main/CHANGELOG.md) 与 [GitHub Releases](https://github.com/swrabbit/dsh-keeper/releases)。

## 反馈

- Issue：<https://github.com/swrabbit/dsh-keeper/issues>
- 插件市场：已收录到 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 索引，
  可在 DSH 插件市场搜索「DSH 管家」或 [`dsh-keeper-plugin`](https://github.com/swrabbit/dsh-keeper)；也欢迎在收录仓库点个 Star ⭐。

## License

[MIT](https://github.com/swrabbit/dsh-keeper/blob/main/LICENSE) © 2026 supaleyer
