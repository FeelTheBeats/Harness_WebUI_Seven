<div align="center">

# Seven Agents Dashboard

**OpenCode / Claude Code 多 Session 分屏看板** — 一个浏览器窗口里同时运行、切换、批阅多个独立会话

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.1-3178C6?style=flat-square&logo=typescript&logoColor=white)
![OpenCode](https://img.shields.io/badge/OpenCode-2.6.7-000000?style=flat-square)

每个窗格都有自己的目录、模型、智能体与审批；服务端零改动，纯前端消费官方 `@opencode/client` SDK。

![Dashboard](docs/assets/dashboard.png)

</div>

## 目录

- [特性](#特性)
- [快速开始](#快速开始)
- [使用指南](#使用指南)
- [常用命令](#常用命令)
- [快捷键](#快捷键)
- [项目结构](#项目结构)
- [深入文档](#深入文档)
- [技术与架构](#技术与架构)

## 特性

| 区域 | 能力 |
| --- | --- |
| 多窗格工作区 | 任意分屏（向右/向下），最多 6 格（3×2）；按数量与窗口方向自动排等大网格（横屏 3×2、竖屏 2×3），拖拽可调比例，一键「均分」 |
| 左侧会话栏 | 「存活中」（正在运行 / 已在窗格打开 / 最近 24 小时活跃）与「全部历史」两个标签，仅手动切换；可搜索，卡片分行完整显示标题/目录/时间/智能体/模型/状态/备注；卡片 ☆ 收藏（收藏会话在历史列表置顶）；副对话分叉与子会话不进存活列表；收起是贴边窄竖条（折叠后 `Alt+↑/↓` 仍可用），窄屏变覆盖抽屉 |
| 会话对话 | Markdown 渲染（表格/列表/引用/链接/代码高亮/复制按钮）与 Mermaid 图表（跟随主题重绘）；流式文本与推理过程实时呈现；等待阶段文案（等待/思考/工具/生成）与已等待计时；贴底跟随滚动；助手消息支持**回复引用**与**复制**；工具调用、权限请求、差异面板就地呈现；Agent 提问/表单（`question` 等阻塞工具）就地作答（选项/自定义输入/提交/取消，表单区可滚动）；长系统通知自动折叠；上下文到限自动提示一键「续接新建」并保留前后会话链接 |
| 多后端 | 同时支持 **OpenCode**（官方 SDK + SSE）与 **Claude Code**（接入 agents-board-seven HTTP API）：会话侧栏/看板/空窗格列表统一展示并带来源徽标；Claude 会话可在窗格中查看消息、发送、审批权限、查看活动状态，并可在 Alt+N 新建窗口中启动 Claude Code 托管会话；出错会话提供错误横幅、策略失败提示与「重试上一条消息 / 继续新会话」恢复动作 |
| 输入增强 | `/` 技能与命令选择器（OpenCode 官方 skill/command 目录、Claude 技能目录，Tab/回车补全，发送时改写为技能指令）；输入法组合态回车不误发送；长文本自动转为 `.md` 附件；模型/智能体选择立即同步并持久化（刷新恢复，未绑定窗格按窗格记忆）；模型旁 ☆ 收藏到「常用模型」分组置顶；隐藏 Agent Plan（火山引擎）订阅模型组；未读徽标 + 提示音 + 标题闪烁 + 桌面通知（完成 / 需要授权） |
| 附件 | 输入框支持文件选择、粘贴、拖放（图片显示预览）；服务端上限 20 MB |
| 副对话子窗口 | 每个窗格内可开/合的子窗口（右侧横向并列，拖拽左边缘调宽、双击复位、可弹出独立窗口且全局单例）：独立分叉会话、界面初始为空、继承主会话的智能体/模型，每次提问前注入主会话最新快照；双向短 ID 芯片互跳；绑定按主会话持久化（切换/收起/窗格重建后恢复同一分叉，自动迁移旧键并收养服务端已有分叉）；同样支持表单作答 |
| 独立窗口 | 窗格标题栏 ↗ 或侧栏卡片 ↗ 在单独浏览器窗口打开该会话（`?session=&directory=` 直达单窗格视图，自带实时事件同步；跨窗口同步主题/语言/偏好/布局） |
| 目录栏 | 与对话解耦的独立区域：点到才弹出输入框，`cd/ls/pwd/open/fav/note/new/clear/help` 输出在弹出框内显示，支持 Tab 补全与上下键选会话 |
| 看板模式 | 无对话框、无侧栏的卡片墙（按目录分组）；内部「存活中/全部历史」切换，默认存活；按智能体（Claude Code / OpenCode 各 agent）筛选卡片；卡片点正文不跳转，用显式「打开 / ↗ / ✕（长按关闭会话）」进入，长按卡片正文不会误关；卡片 ☆ 收藏，历史页收藏置顶并支持「只看收藏」；窗格头 ✕ 只关窗格不关闭会话 |
| 电脑资源看板 | 工具栏中间横条：CPU 负载、DDR、硬盘（dev 接口每 3 秒刷新）与 Agents 并行度（主/子计数，副对话计为子） |
| 外观与语言 | 设置中可选 12 套主题（8 深色 + 4 浅色，参考 GitHub Primer / Catppuccin / Tokyo Night / Gruvbox / Rosé Pine / Nord / Dracula；默认石墨 Graphite / 暖纸 Paper），卡片实时切换并记住；顶部主题按钮 / `Alt+L` 在最近使用的深/浅主题间切换；主题变量驱动焦点与状态光效，均带环境光晕、胶片噪点、毛玻璃面板与深度阴影质感层；中英文界面单键切换（含更新日志双语）；高度锁定视口、窗格内部滚动，长对话限宽居中 |
| 更新日志 / 快捷键 | 更新日志由 git 历史自动生成（`npm run changelog`，先提交再生成），更新后自动弹出一次（可关闭）；输入框外按 `?` 打开快捷键参考 |
| 设置中心 | 页眉 ⚙ 设置弹窗统一管理 OpenCode 与 Claude Code 连接、主题选择/语言、通用偏好（每页消息数、列宽、发送键、跟随流式、推理默认展开、完成/授权通知、提示音、更新日志自动弹出）与折叠的诊断区；偏好保存在本地 |

## 快速开始

前置：Node.js ≥ 20.19（见 `.nvmrc`）、本机 OpenCode 服务在运行（`opencode service status` 查看地址端口）。

```bash
git clone https://github.com/FeelTheBeats/Harness_WebUI_Seven.git
cd Harness_WebUI_Seven
npm install
npm run dev        # http://127.0.0.1:5173
```

开发模式会自动读取本机服务的地址与密码并连接。手动连接在「⚙ 设置 › 连接」填写（仅保存在本浏览器）；密码可用 `opencode service get password` 获取。

**Claude Code（可选）**：看板同时可接入 `agents-board-seven` 的 HTTP API（默认 `http://127.0.0.1:8787`）。开发模式下自动从本机 `.data/board_token.txt` 读取令牌并填入；其他环境在「⚙ 设置 › Claude Code 连接」填写地址与令牌即可。未配置时仅显示 OpenCode 会话。生产构建：

```bash
npm run build      # 类型检查 + 打包到 dist/
npm run preview    # 预览构建产物
```

## 使用指南

完整操作手册见 [使用指南](docs/GUIDE.md)：界面导览、会话管理、侧栏、分屏网格规则、目录栏命令、消息回复/复制、看板模式、权限与差异面板、设置项详解、快捷键与常见问题（含连接失败、找不到会话、推理不显示等排查）。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发服务器（5173 端口） |
| `npm run build` | 类型检查 + 生产构建 |
| `npm run typecheck` | 仅类型检查（`tsc -b`） |
| `npm run lint` | oxlint 检查 |
| `npm run contract` | OpenAPI 契约漂移检查 |
| `npm run probe` | 只读服务探针（无模型调用） |
| `npm run changelog` | 从 git 历史重新生成 `src/generated/changelog.ts`：**先 commit 再运行**；中文覆盖表 `scripts/changelog_zh.json` 的 key 是完整 commit subject；生成文件与覆盖表一并提交 |
| `npm run preview` | 预览生产构建 |

无单元测试套件，验证以 `typecheck` / `lint` / `build` / `contract` / `probe` 与无头浏览器实测为主；`node scripts/probe-sessions.mjs [--keep]` 可实测双会话并发隔离（会发送真实 prompt，注意清理测试会话）。

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Alt+T` / `Ctrl+\`` | 聚焦目录栏 |
| `Alt+N` | 弹出新建会话窗口（当前窗格目录，选标题/智能体/模型，回车创建） |
| `Alt+B` | 极客模式 ⇄ 看板模式 |
| `Alt+L` | 在最近使用的深色/浅色主题间切换（默认石墨 Graphite ↔ 暖纸 Paper） |
| `Alt+I` / `Alt+P` | 聚焦消息输入框（`Alt+↑/↓` 切换会话后亦自动落焦） |
| `Alt+↑` / `Alt+↓` | 在存活会话间循环切换（当前窗格） |
| `Ctrl+L`（消息输入框内） | 跳到目录栏 |
| `Ctrl+Enter`（目录栏内） | 立即在当前目录新建会话 |
| `Ctrl+Enter`（输入框外） | 聚焦消息输入框 |
| `?`（输入框外） | 打开快捷键参考 |

## 项目结构

```
├── config/                  # tsconfig.app.json / tsconfig.node.json
├── docs/                    # 架构调研 / 代码地图 / 实施计划 / 使用指南 / 截图资源
├── public/                  # 静态资源
├── scripts/                 # 契约检查、服务探针、更新日志生成脚本
├── src/
│   ├── api/                 # OpenCode SDK 封装、Claude Code board API 客户端、表单 API（forms.ts）
│   ├── components/          # Dashboard、会话侧栏、设置弹窗、窗格/对话组件、FormBar、LongPressCloseButton 等
│   ├── features/            # useChatSession / useClaudeSession：单窗格会话逻辑
│   ├── generated/           # 自动生成的更新日志
│   ├── hooks/               # 服务连接、主题、长按 hooks
│   ├── lib/                 # 语言、主题注册表（theme.ts）、模型目录（modelCatalog.ts）、路径、偏好、Claude 适配等
│   └── store/               # 窗格布局、消息、会话、权限、表单、收藏模型、Claude agents、未读与备注等状态层
├── index.html
├── vite.config.ts
└── package.json
```

根目录保留的都是工具链必需文件（`package.json`、Vite/TS/lint 配置等）；文档归 `docs/`，TS 配置归 `config/`。

## 深入文档

- [使用指南](docs/GUIDE.md) — 界面导览与全部操作说明、设置详解、常见问题
- [架构调研](docs/ARCHITECTURE_RESEARCH.md) — 为什么选官方 Server + 独立前端路线
- [代码地图](docs/CODE_MAP.md) — 初始实现规划文件清单与落地后实际模块对照
- [实施计划](docs/IMPLEMENTATION_PLAN.md) — Phase 0–7 分阶段落地与验收标准

## 技术与架构

React 19 · Vite 8 · TypeScript · Tailwind CSS v4 · `@opencode/client` 2.6.7（与本机 OpenCode 服务精确同版本）。

- 单窗口一根 SSE 事件流，按 `sessionID` 路由到对应窗格；流式增量先进实时覆盖层，持久事件触发消息列表对账拉取，断线重连自动愈合。
- 窗格状态隔离：目录、草稿（按窗格 ID）、模型/智能体选择、权限审批互不串扰；模型/智能体选择会立即写入服务端会话并跨刷新恢复（未绑定会话的窗格按窗格本地记忆）；全局仅共享布局树、消息/会话元信息与权限收件箱等只读型状态。
- 主题系统：`src/lib/theme.ts` 以种子色生成完整 Tailwind v4 调色板变量并内联应用到 `<html>`；12 套主题可即时切换、跨窗口同步，旧版 `seven.theme.v1` 的 `dark/light` 自动迁移到石墨/暖纸，`Alt+L` 与顶栏按钮在最近使用的深/浅主题间往返切换。
- 独立窗口（`?session=`）自带一根 SSE 订阅，回复与主窗口同样实时；副对话是主会话的分叉，提问前注入主会话最新快照（标题/ID/模型/状态/最近对话）使其能读取主会话的当前信息，界面历史按分叉时刻截断保持空窗；副对话绑定按主会话持久化（旧版按窗格 ID 的键自动迁移），打开时可自动收养服务端已验证的 Side chat 分叉。
- Agent 表单：`form.created` SSE + `session.form.list/reply/cancel` 驱动窗格内 FormBar（与权限条并列，主对话/副对话通用），问题与选项过多时可滚动。
- 本地存储：布局、侧栏偏好、主题选择及最近深浅记忆、语言、消息备注/收藏、常用模型（`seven.favoriteModels.v1`）、通用偏好与更新日志已读标记均只存浏览器 `localStorage`，服务端与会话数据不做任何写入（除正常发送与操作指令外）。
