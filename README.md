<div align="center">

# Seven Agents Dashboard

**OpenCode 多 Session 分屏看板** — 一个浏览器窗口里同时运行、切换、批阅多个独立会话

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
| 左侧会话栏 | 「存活中」（正在运行 / 已在窗格打开 / 最近 24 小时活跃）与「全部历史」两个标签，仅手动切换；可搜索，卡片分行完整显示标题/目录/时间/智能体/状态/备注；副对话分叉与子会话不进存活列表；收起是贴边窄竖条，窄屏变覆盖抽屉 |
| 会话对话 | 流式文本与推理过程实时呈现；贴底跟随滚动（流式/工具卡片高度变化自动保持最新）；助手消息支持**回复引用**与**复制**；工具调用、权限请求、差异面板就地呈现；长系统通知自动折叠；上下文到限可用「分叉新建」基于原会话开新会话 |
| 附件 | 输入框支持文件选择、粘贴、拖放（图片显示预览）；服务端上限 20 MB |
| 副对话子窗口 | 每个窗格内可开/合的子窗口（右侧横向并列）：独立分叉会话、界面初始为空、继承主会话的智能体/模型，每次提问前注入主会话最新快照；双向短 ID 芯片互跳，主对话运行时在此简单提问 |
| 独立窗口 | 窗格标题栏 ↗ 或侧栏卡片 ↗ 在单独浏览器窗口打开该会话（`?session=&directory=` 直达单窗格视图，自带实时事件同步） |
| 目录栏 | 与对话解耦的独立区域：点到才弹出输入框，`cd/ls/pwd/open/fav/note/new/clear/help` 输出在弹出框内显示，支持 Tab 补全与上下键选会话 |
| 看板模式 | 无对话框、无侧栏的卡片墙（按目录分组）；内部「存活中/全部历史」切换，默认存活；卡片点正文不跳转，用显式「打开 / ↗」进入 |
| 电脑资源看板 | 工具栏中间横条：CPU 负载、DDR、硬盘（dev 接口每 3 秒刷新）与 Agents 并行度（主/子计数，副对话计为子） |
| 外观与语言 | 深/浅双主题质感包（暖纸浅色、环境光晕、胶片噪点、毛玻璃面板与深度阴影），按钮显示当前值单键切换；中英文界面单键切换（含更新日志双语）；高度锁定视口、窗格内部滚动，长对话限宽居中 |
| 更新日志 / 快捷键 | 页眉「更新日志」双语弹窗；输入框外按 `?` 打开快捷键参考（输入框底部有提示） |
| 设置中心 | 页眉 ⚙ 设置弹窗统一管理连接、主题/语言、通用偏好（每页消息数、列宽、发送键、跟随流式、推理默认展开、完成通知）与折叠的诊断区；偏好保存在本地 |

## 快速开始

前置：Node.js ≥ 20.19（见 `.nvmrc`）、本机 OpenCode 服务在运行（`opencode service status` 查看地址端口）。

```bash
git clone https://github.com/FeelTheBeats/Harness_WebUI_Seven.git
cd Harness_WebUI_Seven
npm install
npm run dev        # http://127.0.0.1:5173
```

开发模式会自动读取本机服务的地址与密码并连接。手动连接在「⚙ 设置 › 连接」填写（仅保存在本浏览器）；密码可用 `opencode service get password` 获取。生产构建：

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
| `npm run preview` | 预览生产构建 |

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Alt+T` / `Ctrl+\`` | 聚焦目录栏 |
| `Alt+N` | 弹出新建会话窗口（当前窗格目录，选标题/智能体/模型，回车创建） |
| `Alt+B` | 极客模式 ⇄ 看板模式 |
| `Alt+L` | 切换浅色/深色主题 |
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
├── scripts/                 # 契约检查与服务探针脚本
├── src/
│   ├── api/                 # 会话/消息/事件/权限/文件等 SDK 封装
│   ├── components/          # Dashboard、会话侧栏、设置弹窗、窗格与对话组件
│   ├── features/            # useChatSession：单窗格会话逻辑
│   ├── hooks/               # 服务连接、主题
│   ├── lib/                 # 语言（i18n）、主题、路径、偏好设置
│   └── store/               # 窗格布局、消息、会话、权限、终端行与备注等状态层
├── index.html
├── vite.config.ts
└── package.json
```

根目录保留的都是工具链必需文件（`package.json`、Vite/TS/lint 配置等）；文档归 `docs/`，TS 配置归 `config/`。

## 深入文档

- [使用指南](docs/GUIDE.md) — 界面导览与全部操作说明、设置详解、常见问题
- [架构调研](docs/ARCHITECTURE_RESEARCH.md) — 为什么选官方 Server + 独立前端路线
- [代码地图](docs/CODE_MAP.md) — 每个源码文件的职责与改动定位
- [实施计划](docs/IMPLEMENTATION_PLAN.md) — Phase 0–7 分阶段落地与验收标准

## 技术与架构

React 19 · Vite 8 · TypeScript · Tailwind CSS v4 · `@opencode/client` 2.6.7（与本机 OpenCode 服务精确同版本）。

- 单窗口一根 SSE 事件流，按 `sessionID` 路由到对应窗格；流式增量先进实时覆盖层，持久事件触发消息列表对账拉取，断线重连自动愈合。
- 窗格状态隔离：目录、草稿（按窗格 ID）、模型/智能体选择、权限审批互不串扰；全局仅共享布局树、消息/会话元信息与权限收件箱等只读型状态。
- 独立窗口（`?session=`）自带一根 SSE 订阅，回复与主窗口同样实时；副对话是主会话的分叉，提问前注入主会话最新快照（标题/ID/模型/状态/最近对话）使其能读取主会话的当前信息，界面历史则按分叉时刻截断保持空窗。
- 本地存储：布局、侧栏偏好、主题、语言、消息备注/收藏、通用偏好均只存浏览器 `localStorage`，服务端与会话数据不做任何写入（除正常发送与操作指令外）。
