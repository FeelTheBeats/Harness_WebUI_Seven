// UI strings for en/cn. Components read through the React context in
// i18n.tsx (`useLanguage().t`); non-React code (api/errors) reads the
// persisted choice via `translateStored`. Session content, file names
// and server-provided values are data, not UI chrome — never translated.

export type Language = 'en' | 'cn';

export const LANGUAGE_STORAGE_KEY = 'seven.language.v1';
export const DEFAULT_LANGUAGE: Language = 'en';

export function getStoredLanguage(): Language {
  try {
    const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY);
    return stored === 'cn' ? 'cn' : 'en';
  } catch {
    return 'en';
  }
}

export function storeLanguage(language: Language): void {
  try {
    globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage unavailable — language just won't persist.
  }
}

const en = {
  // app shell
  'app.title': 'Seven Agents Dashboard',
  'app.heading': 'Seven Agents Dashboard',
  'app.tagline':
    'Multiple independent OpenCode sessions, side by side — each pane owns its directory, model, agent, and approvals.',
  'app.connectPrompt':
    'Connect a server above — then panes appear here, one independent session each.',
  'app.changelog': 'Changelog',
  'app.shortcuts': 'Shortcuts',

  // connection panel
  'connection.statusDisconnected': 'Not connected',
  'connection.statusConnecting': 'Connecting…',
  'connection.statusConnected': 'Connected',
  'connection.statusFailed': 'Connection failed',
  'connection.serverTitle': '{url} (server) — username {username}',
  'connection.switchToLightTitle': 'Switch to light theme (Alt+L)',
  'connection.switchToDarkTitle': 'Switch to dark theme (Alt+L)',
  'connection.switchToLight': 'Switch to light theme',
  'connection.switchToDark': 'Switch to dark theme',
  'connection.themeLight': '☀ Light',
  'connection.themeDark': '☾ Dark',
  'connection.autofillUnavailable':
    'Local auto-fill unavailable — enter URL and password manually.',
  'connection.manualSettings': 'Manual connection settings',
  'connection.baseUrl': 'Base URL',
  'connection.baseUrlHint': '(service mode port: `opencode service status`)',
  'connection.username': 'Username',
  'connection.password': 'Password',
  'connection.passwordHint': '(stored only in this browser)',
  'connection.saveTest': 'Save & test connection',
  'connection.disconnectClear': 'Disconnect & clear',
  'connection.helpA': 'Start a server with',
  'connection.helpB': 'or use the shared background service (',
  'connection.helpC':
    '). Localhost origins are allowed by default — no',
  'connection.helpD':
    'needed. In dev mode the local service URL + password are auto-filled on open.',

  // settings dialog
  'settings.title': 'Settings',
  'settings.connection': 'Connection',
  'settings.appearance': 'Appearance',
  'settings.theme': 'Theme',
  'settings.language': 'Language',
  'settings.diagnostics': 'Diagnostics',
  'settings.close': 'Close',
  'settings.general': 'General',
  'settings.pageSize': 'Messages per page',
  'settings.columnWidth': 'Message column width',
  'settings.colNarrow': 'Narrow',
  'settings.colStandard': 'Standard',
  'settings.colWide': 'Wide',
  'settings.colFull': 'Full width',
  'settings.enterToSend': 'Enter sends (Ctrl/⌘+Enter when off)',
  'settings.followStreaming': 'Auto-follow latest message',
  'settings.expandReasoning': 'Expand reasoning by default',
  'settings.notifyComplete': 'Browser notification when a session finishes',
  'notify.finishedBody': 'The agent finished responding.',
  'notify.failedBody': 'The agent run failed.',
  'messages.jumpToLatest': 'Jump to latest',

  // dashboard chrome
  'dashboard.modeAria': 'Dashboard mode',
  'dashboard.geek': 'Geek mode',
  'dashboard.geekTitle': 'Terminal split-pane mode (Alt+B)',
  'dashboard.board': 'Board mode',
  'dashboard.boardTitle': 'Session card board (Alt+B)',
  'dashboard.paneOne': '{count} pane',
  'dashboard.paneMany': '{count} panes',
  'dashboard.splitRight': 'Split right',
  'dashboard.splitDown': 'Split down',
  'dashboard.swapSessions': 'Swap sessions',
  'dashboard.equalize': 'Equalize',
  'dashboard.swapTitle': 'Swap the sessions of the first two panes',
  'dashboard.exitFullscreen': 'Exit fullscreen',

  // permissions (per-pane bar + global inbox)
  'permission.allowOnce': 'Allow once',
  'permission.once': 'Once',
  'permission.always': 'Always',
  'permission.alwaysAllow': 'Always allow',
  'permission.reject': 'Reject',
  'permission.required': 'Permission required:',
  'inbox.title': 'Needs your approval ({count})',

  // composer
  'composer.placeholderReady': 'Message… (Enter send · /cd <path> · Ctrl+L directory)',
  'composer.placeholderCtrlEnter': 'Message… (Ctrl+Enter send · /cd <path> · Ctrl+L directory)',
  'composer.placeholderLoading': 'Message… (catalogs loading for this directory)',
  'composer.agent': 'Agent',
  'composer.agentTitle': 'Agent (applies to the next message)',
  'composer.agentPlaceholder': 'agent…',
  'composer.model': 'Model',
  'composer.modelTitle': 'Model (applies to the next message)',
  'composer.modelPlaceholder': 'model…',
  'composer.primaryGroup': 'Primary',
  'composer.subagentGroup': 'Subagent',
  'composer.interrupt': 'Interrupt',
  'composer.sending': 'Sending…',
  'composer.send': 'Send',
  'composer.attach': 'Attach',
  'composer.attachTitle': 'Attach files (or paste / drop into the composer)',
  'composer.removeAttachment': 'Remove attachment',
  'composer.attachmentTooLarge': 'Attachment "{name}" exceeds the 20 MB server limit and was skipped.',
  'composer.shortcutsHint': 'Tip: press ? outside the input box to view shortcuts',

  // message list
  'messages.truncatedSuffix': '… (truncated, {count} chars)',
  'messages.reasoning': 'Reasoning',
  'messages.attachments': '{count} attachment(s)',
  'messages.showDetail': 'Show detail',
  'messages.hideDetail': 'Hide detail',
  'messages.skill': 'skill',
  'messages.exitCode': ' · exit {code}',
  'messages.agentSwitched': 'agent → {agent}',
  'messages.modelSwitched': 'model → {model}',
  'messages.directorySwitched': 'directory → {directory}',
  'messages.compactionFailed': 'Compaction failed: {message}',
  'messages.compactionLabel': 'Compaction (',
  'messages.compactionDone': ', done',
  'messages.compactionRunning': ', running',
  'messages.noSession':
    'No session in this pane yet. Pick a recent session below, or type a message to start a new one in this directory.',
  'messages.noMessages': 'No messages yet.',
  'messages.showEarlier': 'Show earlier messages ({count} hidden)',
  'messages.reply': 'Reply',
  'messages.copy': 'Copy',
  'messages.copied': 'Copied',
  'messages.waiting': 'Generating…',

  // chat pane header + terminal commands
  'pane.diff': 'Diff',
  'pane.secondary': 'Side chat',
  'pane.secondaryTitle': 'Open side chat in its own pane on the right (independent fork)',
  'pane.openExternal': 'Open in window',
  'pane.openExternalTitle': 'Open this session in a separate browser window',
  'pane.deleteSession': 'Delete session',
  'pane.deleteSessionTitle': 'Delete this session permanently (removes it from all lists)',
  'pane.deleteConfirm': 'Delete this session? It will be permanently removed and cannot be reopened.',
  'pane.new': 'New',
  'pane.fork': 'Fork',
  'pane.forkTitle': 'Fork into a new session carrying this conversation',
  'pane.forked': 'Forked into a new session: {title}',
  'pane.maxPanes': 'Maximum 6 panes (3×2)',
  'pane.fullscreen': 'Fullscreen pane',
  'pane.closeTitle': 'Close pane',
  'pane.newSession': 'New session',
  'pane.retrying': 'retry…',
  'pane.running': 'running',
  'pane.idle': 'idle',
  'pane.noSessionStatus': 'no session',
  'pane.deletedTitle': 'This session was deleted.',
  'pane.detach': 'Detach',
  'pane.termEmpty': '(empty)',
  'pane.termInvalidPath': 'ls: invalid path: {path}',
  'pane.termUsageFav': 'Usage: fav <n>  (toggle favorite on listed session n)',
  'pane.termListNotOpen': 'Session list not open — detach the current session first',
  'pane.termNoSessionN': 'No session #{n} on this page',
  'pane.termUsageNote': 'Usage: note <n> [text]  (no text clears the note)',
  'pane.dirGone': 'Directory no longer exists: {from} — moved to {to}',
  'pane.moreLines': '… {count} more',
  'pane.helpLines': [
    'Commands:',
    '  cd <path>   change directory (paths, cd .., cd -, cd ~ also work)',
    '  ls [path]   list files in current or given directory',
    '  pwd         print working directory (new sessions open here)',
    '  open <n>    open session n from the list (or ↑↓ + Enter)',
    '  fav <n>     toggle favorite on session n (★)',
    '  note <n> t  set/clear note on session n',
    '  new         new session here (focus message box)',
    '  clear       clear this output',
    'Shortcuts: Alt+T (or Ctrl+`) focus terminal · Alt+N / Ctrl+Enter in prompt: create session here',
  ].join('\n'),

  // directory field
  'dir.barTitle': 'Focused pane directory',
  'dir.placeholder': 'cd <path> · ls · pwd · open <n> · help',
  'dir.ariaLabel':
    'Pane terminal prompt (cd/ls/pwd/open commands, Tab completes, arrows select session)',
  'dir.title':
    'Terminal prompt — type cd/ls/pwd/open commands. ↑/↓ select a session, Tab silently completes the path, Enter runs/opens, Esc clears the line.',

  // session browser + board cards (shared bits)
  'browser.openSessionAria': 'Open session {title}',
  'browser.child': 'child',
  'browser.favorite': 'Favorite',
  'browser.unfavorite': 'Unfavorite',
  'browser.editNote': 'Edit note',
  'browser.notePlaceholder': 'Note (Enter to save, Esc to cancel)…',
  'browser.noteAria': 'Session note',
  'browser.sessionsInAria': 'Sessions in {directory}',
  'browser.sessionsIn': 'Sessions in {name}',
  'browser.favOnlyTitle': 'Show only favorites on this page',
  'browser.favorites': 'Favorites',
  'browser.childrenTitle': 'Show child sessions',
  'browser.includeChildren': 'Incl. child',
  'browser.prevPage': 'Previous page',
  'browser.nextPage': 'Next page',
  'browser.pageNumberAria': 'Page number',
  'browser.pageTitle': 'Type a page number and press Enter to jump',
  'browser.newHereAria': 'New session here',
  'browser.newHere': '＋ New session here',
  'browser.loadingSessions': 'Loading sessions…',
  'browser.noSessions': 'No sessions in this directory yet.',
  'browser.noFavoritesOnPage':
    'No favorites on this page — favorite with ☆ on another page, or switch to board mode to see all favorites',
  'browser.subdirOne': '{count} session',
  'browser.subdirMany': '{count} sessions',
  'browser.changeDirAria': 'Change directory to {name}',
  'browser.favorited': 'favorited',
  'browser.unfavorited': 'unfavorited',
  'browser.noteSet': 'note #{n}: {note}',
  'browser.noteCleared': 'note #{n} cleared',

  // session sidebar (quick-open)
  'sidebar.title': 'Sessions',
  'sidebar.tabLive': 'Live',
  'sidebar.tabHistory': 'All history',
  'sidebar.searchPlaceholder': 'Search title / directory / model…',
  'sidebar.refreshTitle': 'Refresh list',
  'sidebar.collapse': 'Collapse',
  'sidebar.expand': 'Sessions',
  'sidebar.noLive': 'No live sessions right now — switch to All history.',
  'sidebar.noHistory': 'No sessions yet.',
  'sidebar.noMatch': 'No matching sessions.',
  'sidebar.openBadge': 'Open',
  'stats.title': 'Host resources',
  'stats.cpu': 'CPU',
  'stats.memory': 'DDR',
  'stats.disk': 'Disk',
  'stats.agents': 'Agents',
  'stats.agentsDetail': 'main {main} · sub {sub}',
  'stats.total': 'total',
  'sidebar.statusRunning': 'Running',
  'sidebar.statusRetry': 'Retrying',
  'sidebar.statusIdle': 'Idle',

  // board mode
  'board.notePrefix': 'Note: {note}',
  'board.notePlaceholder': 'Write a note, Enter to save…',
  'board.searchPlaceholder': 'Search sessions (title / directory / model / note)…',
  'board.searchAria': 'Search sessions',
  'board.favOnlyTitle': 'Show only favorite sessions',
  'board.favOnly': '★ Favorites only',
  'board.noFavorites':
    'No favorite sessions yet — star a card with ☆ at its top right and it will appear here',
  'board.noSessions':
    'No sessions yet — switch to geek mode, cd to a directory, and type a message to create one',
  'board.noLive': 'No live sessions right now — running, open-in-pane, or active within 24h sessions will appear here',
  'board.open': 'Open',

  // diff panel
  'diff.noChanges': 'No changes.',
  'diff.more': ' (more)',
  'diff.sessionTab': 'Session diff',
  'diff.workingTab': 'Working tree',
  'diff.noSessionHint':
    'Start a session to see its per-turn diff, or use the working-tree tab.',

  // projects + directory probe (diagnostics)
  'projects.title': 'Projects',
  'projects.noProjects': 'No projects yet.',
  'probe.noDataYet': 'No data yet — a new directory may still be loading. Retry shortly.',
  'probe.directoryLabel': 'Directory {label}',
  'probe.loadCatalogs': 'Load catalogs',
  'probe.agents': 'Agents',
  'probe.models': 'Models',
  'probe.providers': 'Providers',
  'probe.heading': 'Location check',
  'probe.headingSub': '(one server, two directories)',

  // split container
  'split.resizeH': 'Resize panes horizontally',
  'split.resizeV': 'Resize panes vertically',

  // shared
  'common.loading': 'Loading…',
  'common.refresh': 'Refresh',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.retry': 'Retry',

  // relative time
  'time.justNow': 'just now',
  'time.minutes': '{count}m',
  'time.hours': '{count}h',

  // normalized errors (api/errors.ts)
  'error.authFailedTitle': 'Authentication failed (401)',
  'error.authHint':
    'Fill in the server password (start the server with OPENCODE_PASSWORD, or use `opencode service get password`).',
  'error.unreachableTitle': 'Cannot reach the server',
  'error.unreachableHint':
    'Check the URL/port, then run `opencode service status` (service mode, dynamic port) or `opencode serve --port 4096`.',
  'error.timeoutTitle': 'Request timed out (60s)',
  'error.timeoutHint':
    'The server did not respond in time. Check whether it is still running and retry.',
  'error.aborted': 'Request aborted',
  'error.unknown': 'Unknown error',
  'error.requestFailed': 'Request failed',
} as const;

export type TranslationKey = keyof typeof en;

const cn: Record<TranslationKey, string> = {
  'app.title': 'Seven Agents Dashboard · 多会话看板',
  'app.heading': 'Seven Agents Dashboard',
  'app.tagline':
    '多个独立的 OpenCode 会话并排运行——每个窗格都有自己的目录、模型、智能体与审批。',
  'app.connectPrompt': '在上方连接服务器——窗格将出现在这里，每个窗格对应一个独立会话。',
  'app.changelog': '更新日志',
  'app.shortcuts': '快捷键',

  'connection.statusDisconnected': '未连接',
  'connection.statusConnecting': '连接中…',
  'connection.statusConnected': '已连接',
  'connection.statusFailed': '连接失败',
  'connection.serverTitle': '{url}（服务器）— 用户名 {username}',
  'connection.switchToLightTitle': '切换到浅色主题 (Alt+L)',
  'connection.switchToDarkTitle': '切换到深色主题 (Alt+L)',
  'connection.switchToLight': '切换到浅色主题',
  'connection.switchToDark': '切换到深色主题',
  'connection.themeLight': '☀ 浅色',
  'connection.themeDark': '☾ 深色',
  'connection.autofillUnavailable': '本地自动填充不可用——请手动输入 URL 和密码。',
  'connection.manualSettings': '手动连接设置',
  'connection.baseUrl': '服务器地址',
  'connection.baseUrlHint': '（服务模式端口：`opencode service status`）',
  'connection.username': '用户名',
  'connection.password': '密码',
  'connection.passwordHint': '（仅保存在本浏览器）',
  'connection.saveTest': '保存并测试连接',
  'connection.disconnectClear': '断开并清除',
  'connection.helpA': '使用以下命令启动服务器',
  'connection.helpB': '或使用共享后台服务（',
  'connection.helpC': '）。本地来源默认允许，无需',
  'connection.helpD': '。开发模式下，打开页面会自动填入本地服务 URL 和密码。',

  'settings.title': '设置',
  'settings.connection': '连接',
  'settings.appearance': '外观',
  'settings.theme': '主题',
  'settings.language': '语言',
  'settings.diagnostics': '诊断',
  'settings.close': '关闭',
  'settings.general': '通用',
  'settings.pageSize': '每页显示消息数',
  'settings.columnWidth': '消息列宽',
  'settings.colNarrow': '窄',
  'settings.colStandard': '标准',
  'settings.colWide': '宽',
  'settings.colFull': '全宽',
  'settings.enterToSend': '回车发送（关闭时用 Ctrl/⌘+回车）',
  'settings.followStreaming': '自动跟随最新消息',
  'settings.expandReasoning': '默认展开推理过程',
  'settings.notifyComplete': '会话完成时浏览器通知',
  'notify.finishedBody': '智能体已回复完成。',
  'notify.failedBody': '智能体本轮运行失败。',
  'messages.jumpToLatest': '跳到最新',

  'dashboard.modeAria': '看板模式选择',
  'dashboard.geek': '极客模式',
  'dashboard.geekTitle': '终端分屏模式 (Alt+B)',
  'dashboard.board': '看板模式',
  'dashboard.boardTitle': '会话卡片看板 (Alt+B)',
  'dashboard.paneOne': '{count} 个窗格',
  'dashboard.paneMany': '{count} 个窗格',
  'dashboard.splitRight': '向右分屏',
  'dashboard.splitDown': '向下分屏',
  'dashboard.swapSessions': '交换会话',
  'dashboard.equalize': '均分',
  'dashboard.swapTitle': '交换前两个窗格的会话',
  'dashboard.exitFullscreen': '退出全屏',

  'permission.allowOnce': '允许一次',
  'permission.once': '允许一次',
  'permission.always': '总是允许',
  'permission.alwaysAllow': '总是允许',
  'permission.reject': '拒绝',
  'permission.required': '需要授权：',
  'inbox.title': '待你批准（{count}）',

  'composer.placeholderReady': '消息…（回车发送 · /cd <路径> · Ctrl+L 目录）',
  'composer.placeholderCtrlEnter': '消息…（Ctrl+回车发送 · /cd <路径> · Ctrl+L 目录）',
  'composer.placeholderLoading': '消息…（正在加载此目录的模型目录）',
  'composer.agent': '智能体',
  'composer.agentTitle': '智能体（下一条消息生效）',
  'composer.agentPlaceholder': '智能体…',
  'composer.model': '模型',
  'composer.modelTitle': '模型（下一条消息生效）',
  'composer.modelPlaceholder': '模型…',
  'composer.primaryGroup': '主智能体',
  'composer.subagentGroup': '子智能体',
  'composer.interrupt': '中断',
  'composer.sending': '发送中…',
  'composer.send': '发送',
  'composer.attach': '附件',
  'composer.attachTitle': '添加附件（也可粘贴/拖放到输入框）',
  'composer.removeAttachment': '移除附件',
  'composer.attachmentTooLarge': '附件「{name}」超过服务端 20 MB 上限，已跳过。',
  'composer.shortcutsHint': '提示：在输入框外按 ? 查看快捷键',

  'messages.truncatedSuffix': '…（已截断，共 {count} 字符）',
  'messages.reasoning': '推理过程',
  'messages.attachments': '{count} 个附件',
  'messages.showDetail': '展开详情',
  'messages.hideDetail': '收起详情',
  'messages.skill': '技能',
  'messages.exitCode': ' · 退出码 {code}',
  'messages.agentSwitched': '智能体 → {agent}',
  'messages.modelSwitched': '模型 → {model}',
  'messages.directorySwitched': '目录 → {directory}',
  'messages.compactionFailed': '上下文压缩失败：{message}',
  'messages.compactionLabel': '上下文压缩（',
  'messages.compactionDone': '，已完成',
  'messages.compactionRunning': '，进行中',
  'messages.noSession':
    '此窗格还没有会话。在下方选择一个最近会话，或输入消息在此目录新建会话。',
  'messages.noMessages': '暂无消息。',
  'messages.showEarlier': '显示更早的消息（{count} 条未显示）',
  'messages.reply': '回复',
  'messages.copy': '复制',
  'messages.copied': '已复制',
  'messages.waiting': '正在生成…',

  'pane.diff': '差异',
  'pane.secondary': '副对话',
  'pane.secondaryTitle': '在右侧独立窗格打开副对话（独立分叉会话）',
  'pane.openExternal': '独立窗口',
  'pane.openExternalTitle': '在独立浏览器窗口打开此会话',
  'pane.deleteSession': '删除会话',
  'pane.deleteSessionTitle': '永久删除此会话（从所有列表中移除）',
  'pane.deleteConfirm': '确定删除此会话吗？它将被永久移除，无法再次打开。',
  'pane.new': '新建',
  'pane.fork': '分叉新建',
  'pane.forkTitle': '基于当前会话内容分叉一个新会话',
  'pane.forked': '已分叉到新会话：{title}',
  'pane.maxPanes': '最多 6 个窗格（3×2）',
  'pane.fullscreen': '窗格全屏',
  'pane.closeTitle': '关闭窗格',
  'pane.newSession': '新会话',
  'pane.retrying': '重试中…',
  'pane.running': '运行中',
  'pane.idle': '空闲',
  'pane.noSessionStatus': '无会话',
  'pane.deletedTitle': '此会话已被删除。',
  'pane.detach': '分离',
  'pane.termEmpty': '（空）',
  'pane.termInvalidPath': 'ls：路径无效：{path}',
  'pane.termUsageFav': '用法：fav <n>（收藏/取消收藏列表中的第 n 个会话）',
  'pane.termListNotOpen': '会话列表未打开——请先分离当前会话',
  'pane.termNoSessionN': '本页没有第 {n} 个会话',
  'pane.termUsageNote': '用法：note <n> [文本]（不带文本则清除备注）',
  'pane.dirGone': '目录已不存在：{from}——已移动到 {to}',
  'pane.moreLines': '… 还有 {count} 行',
  'pane.helpLines': [
    '命令：',
    '  cd <路径>   切换目录（路径、cd ..、cd -、cd ~ 均可）',
    '  ls [路径]   列出当前目录或指定目录的文件',
    '  pwd         显示当前工作目录（新会话在此打开）',
    '  open <n>    打开列表中的第 n 个会话（或 ↑↓ + 回车）',
    '  fav <n>     收藏/取消收藏列表中的第 n 个会话（★）',
    '  note <n> t  为第 n 个会话设置/清除备注',
    '  new         在此处新建会话（聚焦消息框）',
    '  clear       清空此输出',
    '快捷键：Alt+T（或 Ctrl+`）聚焦终端 · Alt+N / 提示符中 Ctrl+Enter：在此处新建会话',
  ].join('\n'),

  'dir.barTitle': '当前窗格目录',
  'dir.placeholder': 'cd <路径> · ls · pwd · open <n> · help',
  'dir.ariaLabel': '窗格终端提示符（cd/ls/pwd/open 命令，Tab 补全，方向键选择会话）',
  'dir.title':
    '终端提示符——输入 cd/ls/pwd/open 命令。↑/↓ 选择会话，Tab 静默补全路径，回车执行/打开，Esc 清空该行。',

  'browser.openSessionAria': '打开会话 {title}',
  'browser.child': '子会话',
  'browser.favorite': '收藏',
  'browser.unfavorite': '取消收藏',
  'browser.editNote': '编辑备注',
  'browser.notePlaceholder': '备注（回车保存，Esc 取消）…',
  'browser.noteAria': '会话备注',
  'browser.sessionsInAria': '{directory} 中的会话',
  'browser.sessionsIn': '{name} 中的会话',
  'browser.favOnlyTitle': '只看本页收藏的会话',
  'browser.favorites': '收藏',
  'browser.childrenTitle': '显示子会话',
  'browser.includeChildren': '含子会话',
  'browser.prevPage': '上一页',
  'browser.nextPage': '下一页',
  'browser.pageNumberAria': '页码',
  'browser.pageTitle': '输入页码后回车跳转',
  'browser.newHereAria': '在此处新建会话',
  'browser.newHere': '＋ 在此处新建会话',
  'browser.loadingSessions': '正在加载会话…',
  'browser.noSessions': '此目录还没有会话。',
  'browser.noFavoritesOnPage':
    '本页没有收藏的会话——在其他页按 ☆ 收藏，或切到看板模式看全部收藏',
  'browser.subdirOne': '{count} 个会话',
  'browser.subdirMany': '{count} 个会话',
  'browser.changeDirAria': '切换目录到 {name}',
  'browser.favorited': '已收藏',
  'browser.unfavorited': '已取消收藏',
  'browser.noteSet': '备注 #{n}：{note}',
  'browser.noteCleared': '备注 #{n} 已清除',

  'sidebar.title': '会话',
  'sidebar.tabLive': '存活中',
  'sidebar.tabHistory': '全部历史',
  'sidebar.searchPlaceholder': '搜索标题 / 目录 / 模型…',
  'sidebar.refreshTitle': '刷新列表',
  'sidebar.collapse': '收起',
  'sidebar.expand': '会话',
  'sidebar.noLive': '当前没有存活的会话——切到「全部历史」查看。',
  'sidebar.noHistory': '还没有会话。',
  'sidebar.noMatch': '没有匹配的会话。',
  'sidebar.openBadge': '已打开',
  'stats.title': '电脑资源',
  'stats.cpu': 'CPU',
  'stats.memory': 'DDR 内存',
  'stats.disk': '硬盘',
  'stats.agents': 'Agents',
  'stats.agentsDetail': '主 {main} · 子 {sub}',
  'stats.total': '共',
  'sidebar.statusRunning': '运行中',
  'sidebar.statusRetry': '重试中',
  'sidebar.statusIdle': '空闲',

  'board.notePrefix': '备注：{note}',
  'board.notePlaceholder': '写个备注，回车保存…',
  'board.searchPlaceholder': '搜索会话（标题/目录/模型/备注）…',
  'board.searchAria': '搜索会话',
  'board.favOnlyTitle': '只看收藏的会话',
  'board.favOnly': '★ 只看收藏',
  'board.noFavorites': '还没有收藏的会话——点卡片右上角 ☆ 收藏后会出现在这里',
  'board.noSessions': '还没有会话——切到极客模式用 cd 选目录后输入消息创建',
  'board.noLive': '目前没有存活的会话——正在运行、已在窗格打开或 24 小时内活跃的会话会出现在这里',
  'board.open': '打开',

  'diff.noChanges': '无更改。',
  'diff.more': '（更多）',
  'diff.sessionTab': '会话差异',
  'diff.workingTab': '工作区',
  'diff.noSessionHint': '开始一个会话查看其逐轮差异，或使用工作区标签页。',

  'projects.title': '项目',
  'projects.noProjects': '暂无项目。',
  'probe.noDataYet': '暂无数据——新目录可能仍在加载，稍后重试。',
  'probe.directoryLabel': '目录 {label}',
  'probe.loadCatalogs': '加载目录',
  'probe.agents': '智能体',
  'probe.models': '模型',
  'probe.providers': '提供商',
  'probe.heading': '位置检查',
  'probe.headingSub': '（一个服务器，两个目录）',

  'split.resizeH': '水平调整窗格大小',
  'split.resizeV': '垂直调整窗格大小',

  'common.loading': '加载中…',
  'common.refresh': '刷新',
  'common.save': '保存',
  'common.cancel': '取消',
  'common.retry': '重试',

  'time.justNow': '刚刚',
  'time.minutes': '{count}分',
  'time.hours': '{count}时',

  'error.authFailedTitle': '身份验证失败 (401)',
  'error.authHint':
    '请填写服务器密码（使用 OPENCODE_PASSWORD 启动服务器，或运行 `opencode service get password`）。',
  'error.unreachableTitle': '无法连接服务器',
  'error.unreachableHint':
    '请检查 URL/端口，然后运行 `opencode service status`（服务模式，动态端口）或 `opencode serve --port 4096`。',
  'error.timeoutTitle': '请求超时 (60 秒)',
  'error.timeoutHint': '服务器未及时响应。请确认其仍在运行并重试。',
  'error.aborted': '请求已取消',
  'error.unknown': '未知错误',
  'error.requestFailed': '请求失败',
};

const dictionaries: Record<Language, Record<TranslationKey, string>> = { en, cn };

export type TranslationVars = Record<string, string | number>;

export function translate(
  language: Language,
  key: TranslationKey,
  vars?: TranslationVars,
): string {
  const template = dictionaries[language][key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    name in vars ? String(vars[name]) : `{${name}}`,
  );
}

/** Translate with the persisted language (for non-React callers). */
export function translateStored(key: TranslationKey, vars?: TranslationVars): string {
  return translate(getStoredLanguage(), key, vars);
}
