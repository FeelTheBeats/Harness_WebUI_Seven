<div align="center">

# Seven Agents Dashboard

**OpenCode 多 Session 分屏看板** — 一个浏览器窗口里同时运行、切换、批阅多个独立会话

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.1-3178C6?style=flat-square&logo=typescript&logoColor=white)
![OpenCode](https://img.shields.io/badge/OpenCode-2.6.7-000000?style=flat-square)

每个窗格都有自己的目录、模型、智能体与审批；服务端零改动，纯前端消费官方 `@opencode/client` SDK。

</div>

![Dashboard](docs/assets/dashboard.png)

## 特性

| 区域 | 能力 |
| --- | --- |
| 多窗格工作区 | 二分任意分屏（向右/向下），最多 6 格（3×2）；按窗格数与窗口方向自动排网格（横屏 3×2、竖屏 2×3），分屏/关闭/旋转时自动重新排布，也可一键「均分」；拖拽可调比例 |
| 左侧会话栏 | 「存活中」（正在运行 / 已在窗格打开 / 最近 24 小时活跃）与「全部历史」两个标签，手动切换不被后台状态篡改；可搜索、新在前；卡片带状态、备注编辑、已打开标记；收起时是贴边窄竖条，窄屏自动变覆盖式抽屉 |
| 会话对话 | 流式文本与推理过程实时呈现；生成中有「正在生成…」提示；助手消息可**回复**（引用进输入框）、**复制**；工具调用、权限请求、差异面板就地呈现 |
| 目录栏（独立区域） | 路径选择与对话解耦：点到才弹出输入框，`cd/ls/pwd/open/fav/note/new/clear/help` 输出在弹出框里显示，失焦即收起 |
| 会话续接 | 窗格头「分叉新建」基于当前会话内容创建一个新会话并切换过去（上下文接近上限时使用，原会话不受影响） |
| 看板模式 | 全部会话按目录分组的卡片墙，点卡片在聚焦窗格打开（`Alt+B` 切换） |
| 外观与语言 | 深色/浅色主题、中英文界面（ENG/CN 一键切换并记忆）；高度锁定视口、窗格内部滚动，长对话限宽居中 |
| 设置中心 | 页眉 ⚙ 设置弹窗统一管理：连接、主题/语言、通用偏好（每页消息数、消息列宽、发送键、跟随流式滚动、推理默认展开、完成通知）、诊断（默认折叠） |

默认行为偏好均可在「设置 › 通用」调整并本地保存：每页消息数（25/50/100/200）、消息列宽（窄/标准/宽/全宽）、回车发送开关、自动跟随最新消息、推理默认展开、会话完成浏览器通知。

## 快速开始

前置：Node.js ≥ 20.19（见 `.nvmrc`）、本机 OpenCode 服务（`opencode service status` 查看地址，`opencode service get password` 取密码）。

```bash
git clone https://github.com/FeelTheBeats/Harness_WebUI_Seven.git
cd Harness_WebUI_Seven
npm install
npm run dev        # http://127.0.0.1:5173
```

开发模式下，页面会自动读取本机 OpenCode 服务的地址与密码并连接，无需手动填写。其他服务地址可在「设置 › 连接」中手动填写（仅保存在本浏览器）。

生产构建：

```bash
npm run build      # 类型检查 + 打包到 dist/
npm run preview    # 预览构建产物
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发服务器（5173 端口） |
| `npm run build` | 类型检查 + 生产构建 |
| `npm run typecheck` | 仅类型检查（`tsc -b`） |
| `npm run lint` | oxlint 检查 |
| `npm run contract` | OpenAPI 契约漂移检查 |
| `npm run probe` | 只读服务探针（info/项目/目录目录，无模型调用） |
| `npm run preview` | 预览生产构建 |

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Alt+T` / `Ctrl+\`` | 聚焦目录栏输入 |
| `Alt+N` | 在当前目录新建会话 |
| `Alt+B` | 极客模式 ⇄ 看板模式 |
| `Alt+L` | 切换浅色/深色主题 |
| `Ctrl+L`（输入框内） | 跳到目录栏 |
| `Ctrl+Enter`（目录栏内） | 立即在当前目录新建会话 |

目录栏终端命令：`cd <路径>`、`ls [路径]`、`pwd`、`open <n>`、`fav <n>`、`note <n> [文本]`、`new`、`clear`、`help`；支持 Tab 静默补全、方向键选择会话。

## 项目结构

```
├── config/              # tsconfig.app.json / tsconfig.node.json
├── docs/                # 架构调研、代码地图、实施计划与截图资源
├── public/              # 静态资源
├── scripts/             # 契约检查与服务探针脚本
├── src/
│   ├── api/             # 会话/消息/事件/权限/文件等 SDK 封装
│   ├── components/      # Dashboard、会话侧栏、设置弹窗、窗格与对话组件
│   ├── features/        # useChatSession：单窗格会话逻辑
│   ├── hooks/           # 服务连接、主题
│   ├── lib/             # 语言（i18n）、主题、路径、偏好设置
│   └── store/           # 窗格布局、消息、会话、权限、终端行、备注等状态层
├── index.html
├── vite.config.ts
└── package.json
```

根目录保留的都是工具链必需文件（`package.json`、Vite/TS/lint 配置等）；文档归 `docs/`，TS 配置归 `config/`。

## 深入文档

- [架构调研](docs/ARCHITECTURE_RESEARCH.md) — 为什么选官方 Server + 独立前端分叉路线
- [代码地图](docs/CODE_MAP.md) — 每个源码文件的职责与改动定位
- [实施计划](docs/IMPLEMENTATION_PLAN.md) — Phase 0–7 分阶段落地与验收标准

## 技术栈

React 19 · Vite 8 · TypeScript · Tailwind CSS v4 · `@opencode/client` 2.6.7（精确锁定，与本机 OpenCode 服务同版本）

> 单窗口一根 SSE 事件流按会话路由；消息以服务端快照为准对账，流式增量做实时覆盖层；所有跨窗格状态隔离，单个窗格的目录、草稿、模型选择互不影响。
