// Changelog modal: opened from the header button next to Settings.
// Entries mirror the git history (newest first) and exist in both UI
// languages — the dialog follows the dashboard language switch. The top
// section is the not-yet-committed batch.
import { useEffect } from 'react';

import { useLanguage } from '../lib/LanguageContext';
import type { Language } from '../lib/i18n';

interface ReleaseItem {
  en: string;
  cn: string;
}

interface Release {
  date: string;
  items: ReleaseItem[];
}

const RELEASES: Release[] = [
  {
    date: 'Unreleased',
    items: [
      {
        en: 'feat: prompt attachments — file picker, paste/drop into the composer, image previews (server `files` payload)',
        cn: '新增消息附件——文件选择、粘贴/拖放到输入框、图片预览（经服务端 `files` 字段发送）',
      },
      {
        en: 'fix: collapse long system/synthetic notices (e.g. instruction-catalog updates) to one line with expand, instead of dumping the whole payload into the transcript',
        cn: '修复：将长系统/合成通知（如指令目录更新）默认折叠为一行可展开，不再把整段载荷倾泻进会话记录',
      },
      {
        en: 'ui: header theme and language buttons now show the current value (single toggle), and a Changelog button joins the header cluster',
        cn: '界面：顶栏主题与语言按钮改为显示当前值（单个切换按钮），并新增「更新日志」按钮',
      },
      {
        en: 'feat: the changelog now has English and Chinese versions that follow the UI language',
        cn: '新增：更新日志提供中英文双语版本，随界面语言切换',
      },
      {
        en: 'fix: directory-bar popup layering — the bar now sits above panes/sidebar so its dropdown is never covered',
        cn: '修复：目录栏弹窗层级——目录栏提升到窗格/侧栏之上，补全弹窗不再被遮挡',
      },
      {
        en: 'feat: closing a pane (✕ or detach) moves its session to History and interrupts its backend execution — it leaves Live lists and the Alt+↑/↓ cycle until reopened',
        cn: '新增：关闭窗格（✕ 或分离）后该会话进入历史并停止后端执行——离开存活列表与 Alt+↑/↓ 循环，重新打开后恢复',
      },
      {
        en: 'fix: board mode hides the sidebar and is a passive card wall (Live/History toggle inside the board) — switching to it never opens a dialog; cards open sessions via explicit Open / ↗ buttons',
        cn: '修复：看板模式隐藏左侧会话栏，只显示卡片墙（看板内部可切换存活/历史）——切换到看板不再打开会话，卡片通过显式「打开 / ↗」按钮进入',
      },
      {
        en: 'fix: message list stays pinned to the latest message while at the bottom (follows height changes from streaming/tool cards); loading earlier messages keeps your place',
        cn: '修复：位于最新消息时保持贴底跟随（流式输出/工具卡片高度变化不再乱跳）；加载更早消息时保持当前阅读位置',
      },
      {
        en: 'feat: open any session in a standalone browser window (↗ in pane header or sidebar card)',
        cn: '新增：任意会话可在独立浏览器窗口打开（窗格标题栏或侧栏卡片的 ↗ 按钮）',
      },
      {
        en: 'feat: Alt+N opens a new-session dialog (directory/title/agent/model) for the current pane; pane-header New button removed',
        cn: '新增：Alt+N 打开新建会话窗口（当前目录/标题/智能体/模型，回车创建）；移除窗格内「新建」按钮',
      },
      {
        en: 'fix: standalone windows subscribe to realtime events (replies render live instead of stuck “generating”) and invalid session URLs deterministically show an error',
        cn: '修复：独立窗口订阅实时事件（回复即时渲染，不再卡在生成中）；无效的独立窗口会话链接确定性显示错误',
      },
      {
        en: 'fix: “New session here” in the session browser actually creates and binds a new session (was focus-only)',
        cn: '修复：会话列表里的「在此处新建会话」现在真正新建并绑定会话（之前仅聚焦输入框）',
      },
      {
        en: 'feat: pane headers show the session ID (click to copy); Live lists hide side-chat forks and child sessions',
        cn: '新增：窗格标题栏显示会话 ID（点击复制）；存活列表不再显示副对话分叉与子会话',
      },
      {
        en: 'feat: host resource board in the toolbar (CPU, DDR, disk, main/sub-agent parallelism)',
        cn: '新增：顶栏中间电脑资源看板（CPU、DDR、硬盘、主/子 Agent 并行度）',
      },
      {
        en: 'style: sidebar cards show full info across lines; Open badge removed from the Live tab',
        cn: '样式：侧栏卡片信息分行完整显示；存活中页签去掉「已打开」徽标',
      },
      {
        en: 'feat: Alt+I focuses the message composer (Alt+P / Ctrl+Enter outside inputs also work); Alt+↑/↓ session switching lands the cursor there too',
        cn: '新增：Alt+I 快速聚焦消息输入框（Alt+P、输入框外 Ctrl+Enter 同样有效）；Alt+↑/↓ 切换会话后光标自动落到输入框',
      },
      {
        en: 'feat: each conversation gains a side-chat sub-window inside its pane, beside the main conversation (independent fork; main-session snapshot injected before each question so it can read current main info; linked short IDs in both headers; empty view, main-inherited agent/model)',
        cn: '新增：每个对话可在原窗格内横向并列副对话子窗口（独立分叉；每次提问前注入主会话最新信息快照可读取主会话全部信息；双向短 ID 芯片直达；界面初始为空、Agent/模型跟随主会话）',
      },
      {
        en: 'feat: Alt+↑/Alt+↓ cycles the sidebar Live sessions in the focused pane, with a highlight ring',
        cn: '新增：Alt+↑/Alt+↓ 在侧栏「存活中」会话间循环切换（当前窗格，高亮环指示）',
      },
      {
        en: 'feat: press ? outside any input to open the shortcuts reference (hint under the composer); header shortcuts button removed',
        cn: '新增：在任意输入框外按 ? 打开快捷键参考（输入框底部有提示）；移除顶栏快捷键按钮',
      },
      {
        en: 'style: texture package for both themes — softened warm light palette, ambient glows, film grain, frosted glass, panel depth',
        cn: '样式：双主题质感包——浅色改为柔和暖纸色调，环境光晕、胶片噪点、毛玻璃面板与卡片深度阴影',
      },
    ],
  },
  {
    date: '2026-12-29',
    items: [
      {
        en: 'docs: standardize README structure and add comprehensive usage guide',
        cn: '文档：规范 README 结构并新增完整使用指南',
      },
      {
        en: 'chore: scrub local absolute paths from tracked files, ignore .env',
        cn: '清理：移除仓库文件中的本地绝对路径，并忽略 .env',
      },
      {
        en: 'docs: polished README with dashboard screenshot',
        cn: '文档：打磨 README 并加入看板截图',
      },
      {
        en: 'refactor: organize root files into docs/ and config/',
        cn: '重构：将根目录文件整理到 docs/ 与 config/ 下',
      },
      {
        en: 'feat: auto grid layout by pane count and viewport orientation (landscape 3x2, portrait 2x3)',
        cn: '功能：按窗格数量与窗口方向自动网格布局（横屏 3×2、竖屏 2×3）',
      },
      {
        en: 'feat: narrow vertical sidebar strip when collapsed; auto-equalize pane ratios on split/close plus Equalize button',
        cn: '功能：侧边栏折叠为窄条；分屏/关闭时自动均分比例，并新增「均分」按钮',
      },
      {
        en: 'feat: cap panes at 6 (3x2) with prune/disabled hints, compact spacing, full-bleed responsive layout',
        cn: '功能：窗格上限 6 个（3×2），超限给出修剪/禁用提示，紧凑间距全幅响应式布局',
      },
    ],
  },
  {
    date: '2026-12-28',
    items: [
      {
        en: 'fix: Live/History tab only changes on manual click (persisted), never from background polls',
        cn: '修复：「存活中/全部历史」仅在手动点击时切换（并持久化），后台刷新不再改变它',
      },
      {
        en: 'feat: general preferences (page size, column width, send key, follow streaming, reasoning default, completion notifications) + jump-to-latest',
        cn: '功能：通用偏好设置（每页条数、消息列宽、发送快捷键、跟随流式输出、推理默认展开、完成通知）+ 一键跳到最新消息',
      },
      {
        en: 'feat: fold settings diagnostics by default (state persisted locally)',
        cn: '功能：设置里的诊断区默认折叠，展开状态本地持久化',
      },
      {
        en: 'feat: settings gear button + dialog (connection, appearance, diagnostics); manual bar removed',
        cn: '功能：新增设置齿轮按钮与弹窗（连接、外观、诊断）；移除手动连接栏',
      },
      {
        en: 'feat: compact connection pill in header; theme toggle beside language switch',
        cn: '功能：顶栏改为紧凑连接状态胶囊；语言切换旁加主题切换',
      },
      {
        en: 'feat: sidebar card status+notes, assistant bubble polish with reply/copy, session fork',
        cn: '功能：侧边栏卡片状态+备注，助手气泡打磨（回复/复制），会话分叉',
      },
      {
        en: 'fix: lock app height to viewport so panes scroll internally instead of growing the page',
        cn: '修复：应用高度锁定视口，窗格内部滚动，页面不再被撑高',
      },
      {
        en: 'feat: render only latest 50 messages by default with show-earlier expansion',
        cn: '功能：默认只渲染最新 50 条消息，可展开更早的消息',
      },
      {
        en: 'fix: exclude child sessions from the Live tab',
        cn: '修复：「存活中」列表排除子会话',
      },
      {
        en: 'feat: cap message column at 896px centered for long conversations',
        cn: '功能：消息列宽上限 896px 居中，长会话更易读',
      },
      {
        en: 'fix: Live tab = running or open-in-pane or active within 24h, not only while generating',
        cn: '修复：「存活中」定义改为运行中、已在窗格打开或 24 小时内活跃，不再只算生成中',
      },
      {
        en: 'feat: directory input pops up on focus; terminal output moves to popup, no permanent pane terminal',
        cn: '功能：目录输入聚焦时弹出候选；终端输出移到弹窗，窗格内不再常驻终端',
      },
      {
        en: 'feat: left session quick-open sidebar (live/history tabs); directory bar decoupled from panes',
        cn: '功能：新增左侧会话快速打开栏（存活/历史双页签）；目录栏与窗格解耦',
      },
      {
        en: 'fix: visible light borders, compact path row, skip empty encrypted reasoning, generation progress',
        cn: '修复：边框更清晰可见、路径行更紧凑、跳过空的加密推理、增加生成中进度提示',
      },
      {
        en: 'feat: ENG/CN language toggle for the whole dashboard UI',
        cn: '功能：全界面中英文语言切换',
      },
      {
        en: 'fix: default pane directory to /root/Lab; migrate legacy unbound /root panes',
        cn: '修复：窗格默认目录改为 /root/Lab，并迁移旧的未绑定 /root 窗格',
      },
    ],
  },
  {
    date: '2026-12-27',
    items: [
      {
        en: 'docs: project workflow skill (fast verify loop, CDP recipe, browser pitfalls)',
        cn: '文档：项目工作流 skill（快速验证回路、CDP 配方、浏览器坑清单）',
      },
      {
        en: 'fix: msg_-prefixed prompt ids (bare UUID rejected by server); cap session list height with scroll',
        cn: '修复：提示消息 ID 加 `msg_` 前缀（裸 UUID 会被服务端拒绝）；会话列表限高滚动',
      },
      {
        en: 'feat: hide child sessions by default (server parentID filter + 含子会话 toggle)',
        cn: '功能：默认隐藏子会话（服务端 parentID 过滤 + 「含子会话」开关）',
      },
      {
        en: 'ui: premium polish — ambient gradient bg, glass panels, card shadows, glow focus, refined scrollbars',
        cn: '界面：高级感打磨——环境渐变背景、玻璃面板、卡片投影、发光焦点、精致滚动条',
      },
      {
        en: 'feat: header pager with page-number jump input; stable layout across pages',
        cn: '功能：顶部分页器带页码跳转输入；翻页时布局保持稳定',
      },
      {
        en: 'feat: session favorites + notes (board cards, terminal list, fav/note commands)',
        cn: '功能：会话收藏 + 备注（看板卡片、终端列表、fav/note 命令）',
      },
      {
        en: 'fix: keep cursor in terminal prompt after cd (focus moves only on empty Enter)',
        cn: '修复：cd 后光标保持在终端输入行（仅空回车时才转移焦点）',
      },
      {
        en: 'feat: ls output uses multi-column layout',
        cn: '功能：ls 输出改为多列布局',
      },
      {
        en: 'fix: terminal output visible in bound panes; Tab completes command names first',
        cn: '修复：已绑定会话的窗格也能看到终端输出；Tab 先补全命令名',
      },
      {
        en: 'refactor: remove completion popup — silent Tab completion only, ls for browsing',
        cn: '重构：移除补全弹窗——仅保留静默 Tab 补全，浏览用 ls',
      },
      {
        en: 'feat: board mode — session cards grouped by directory, click to enter (Alt+B toggles)',
        cn: '功能：看板模式——按目录分组的会话卡片，点击进入（Alt+B 切换）',
      },
      {
        en: 'fix: shell-prefix-aware Tab completion; blur no longer executes/clears half-typed line',
        cn: '修复：Tab 补全感知 shell 前缀；失焦不再执行/清空打了一半的行',
      },
      {
        en: 'fix: self-heal pane stranded in nonexistent directory (walk to valid ancestor)',
        cn: '修复：窗格目录不存在时自愈，逐级向上退到有效父目录',
      },
      {
        en: 'fix: validate cd target exists before switching; clear stale error banner on success',
        cn: '修复：切换目录前先验证目标存在；成功后清除过期错误横幅',
      },
      {
        en: 'feat: clear terminal prompt line after Enter executes a command',
        cn: '功能：命令回车执行后清空终端输入行',
      },
      {
        en: 'feat: terminal prompt defaults to /root with empty input (pwd shows path)',
        cn: '功能：终端提示默认 /root 且输入为空（pwd 显示当前路径）',
      },
      {
        en: 'feat: paginate session history (10/page, cursor prev/next, keyboard paging)',
        cn: '功能：会话历史分页（10 条/页，游标上一页/下一页，支持键盘翻页）',
      },
    ],
  },
];

function dateLabel(date: string, language: Language): string {
  return date === 'Unreleased' && language === 'cn' ? '未发布' : date;
}

export function ChangelogDialog({ onClose }: { onClose: () => void }) {
  const { t, language } = useLanguage();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      data-testid="changelog-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('app.changelog')}
        className="flex max-h-[86vh] w-[min(640px,92vw)] flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-neutral-100">{t('app.changelog')}</h2>
          <span className="flex-1" />
          <button
            type="button"
            autoFocus
            onClick={onClose}
            title={t('settings.close')}
            aria-label={t('settings.close')}
            className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {RELEASES.map((release) => (
            <section key={release.date}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-400">
                {dateLabel(release.date, language)}
              </h3>
              <ul className="space-y-1">
                {release.items.map((item) => (
                  <li key={item.en} className="flex gap-2 text-xs leading-relaxed text-neutral-300">
                    <span aria-hidden="true" className="text-emerald-500">
                      •
                    </span>
                    <span>{language === 'cn' ? item.cn : item.en}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
