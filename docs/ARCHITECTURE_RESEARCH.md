# ARCHITECTURE_RESEARCH — OpenCode 多 Session 分屏看板架构调研

> 文档版本：v1.0 | 编写日期：2026-12-27 | 涉及模块：官方 OpenCode Server/Client/Web 前端、OpenCodeUI、opencode-deck
> 功能范围：回答「单 Server 能否同时驱动 2～4 个独立 Session 的同屏 ChatPane、各自独立目录/模型/Agent/权限」这一核心问题，并给出源码证据。
> 性质：只读调研，未修改任何仓库源码，未编写业务代码。

## 调研对象与版本基线（已实测）

| 仓库 | HEAD | 版本 | License | 规模 |
|---|---|---|---|---|
| 官方 `anomalyco/opencode` → `research/opencode/` | `e35c4f7d9e9054b575b104c08826ea04d599c7e0` | 2.6.7（根 `package.json`） | MIT | 18266 文件，30 包 monorepo |
| `lehhair/OpenCodeUI` → `research/OpenCodeUI/` | `391011336522e85fdb69b723e981fce9bb119f3b` | 0.7.30 | **GPL-3.0-only** | 923 文件，React 前端 |
| `hiwow/opencode-deck` → `research/opencode-deck/` | `a65057be907a401bc8bca024437bcf8d0e05bf8a` | 0.1.0，单提交 | MIT | 52 文件，约 7.3k 行 |

本机已安装二进制为 **opencode v2.6.7**（`opencode --version` 实测），与克隆版本一致，因此下文官方端点命名适用于当前部署版本。行号均基于上表 HEAD。

---

## 一、功能介绍

### 1.1 功能概述

目标产品：浏览器单窗口内 2～4 个独立 ChatPane，每个 Pane = 一个独立 OpenCode Session（可不同项目目录、模型、Agent），消息/输入/权限/运行状态互不串扰，自由拖拽分屏，并可查看各 Session 的 Git Diff。

### 1.2 设计目标

尽可能复用官方 Server API 与 Agent Runtime（Session 执行、工具调用、权限审批、消息协议全部在服务端），前端只做多 Pane 编排与事件路由，不自研执行引擎。

### 1.3 必须区分的三种能力（贯穿全文）

| 能力 | 含义 | 官方现状 |
|---|---|---|
| 多 Session Tabs | 多个会话以标签页存在，点击切换整页 | ✅ 已有（单例路由切换，见 §三.6） |
| 多项目管理 | 切换/打开不同项目目录 | ✅ 已有（整窗替换，Location 按请求路由） |
| 多 ChatPane 同屏 | ≥2 个会话在同一窗口并排、同时流式输出 | ❌ 官方无；OpenCodeUI 有（有缺陷）；Deck 无（单列交织流） |

---

## 二、三项目技术栈与架构对比

### 2.1 官方 OpenCode（`research/opencode/`）

| 层 | 技术 | 证据 |
|---|---|---|
| 语言/运行时 | TypeScript + Bun 1.4.4 workspaces + Turbo；Desktop 侧 Rust | 根 `package.json:7-8,35-41` |
| 后端 | **Effect HttpApi**（非 Hono）：`HttpApiBuilder.layer(Api,{openapiPath:"/openapi.json"})` | `packages/server/src/routes.ts:267`；协议定义 `packages/protocol/src/api.ts:169-211` |
| HTTP | Effect `NodeHttpServer` + `node:http` | `packages/server/src/process.ts:3,21,266` |
| 存储 | SQLite + Drizzle；`session_v2(directory NOT NULL)`、`session_message`、`session_part`、`session_inbox` | `packages/core/src/session/sql.ts:39-56,102-170` |
| 客户端 | `@opencode/client`：Promise（生成代码）/`./solid`/`./effect` 三入口 | `packages/client/package.json:19-28`；`packages/client/src/promise/client.ts:10-18` |
| Web 前端 | **Rust/WASM（Rune 框架，WebGPU）**，非 Solid/React/Vite | `packages/desktop/apps/web/index.html:16`（boot.js→wasm）；`packages/desktop/apps/web/src/web.rs:1-6` |
| 桌面前端 | 同一份 Rune 代码原生编译 | `packages/desktop/ARCHITECTURE.md`、`packages/desktop/apps/desktop/` |

> ⚠️ 关键前提：此版本**没有**老 v1 的 `packages/app`（Solid Web 前端）、`/global/event`、`prompt_async`（全仓 grep 无结果，已实测）。网上大量 v1 文档的端点名在此版本全部不适用。

核心包分工（`AGENTS.md:4` 声明依赖方向 `Schema → Core/Protocol → Server`）：

```
packages/schema    线缆 Schema：Session.Info、消息/Part、事件、Permission
packages/protocol  HttpApi 路由定义（groups/*.ts）、OpenAPI 生成（openapi.json ~1.1MB）
packages/core      业务核心：Session 执行、Bus 事件总线、Location 服务图、SQLite
packages/server    路由实现、鉴权、Location 中间件、SSE EventFeed
packages/cli       opencode serve/service/run 命令，挂载 Web UI
packages/client    @opencode/client（Promise/Solid/Effect）
packages/desktop   Rust Rune 前端（Web wasm + 桌面原生共用）
packages/tui       终端 UI（Solid/OpenTUI）
```

客户端数据层（官方 TS）：`packages/client/src/solid/data.ts:130-158` 的 Store **本就是按 sessionID 键控的**：`info/message/pending/permission/active: Record<sessionID,…>`、`location: Record<locationKey,…>`；`createClientConnection`（`solid/connection.ts:41`）单连接收全部事件后在应用层按 `event.data.sessionID` 分发。这是分屏前端可直接沿用的官方范式。

### 2.2 OpenCodeUI（`research/OpenCodeUI/`）

- 定位：第三方独立 Web 前端（非官方 fork），连官方 `opencode serve` 即可使用；Docker/Gateway 把 `/api/*` 反代到后端 :4096（`README.md:118-127`，开发代理 `vite.config.ts:116-125`）。
- 栈：React 19.2 + TS 5.9 + Vite 8 + Tailwind v4；API 全部走官方 `@opencode/client ^2.0.21` 的 SDK（`src/api/sdk.ts:211-229` 按 serverId 缓存实例，Basic Auth 注入 `:197-204`），无手写 REST 层。无 zustand/redux/react-resizable-panels：状态是手写 `useSyncExternalStore` 单例 store 集合。
- 形态：React 复刻官方语义层（`src/store/messageStore.ts:9-12` 明言对齐官方 `packages/client/src/solid/data.ts`，1946 行），自带 Tauri 桌面壳（Web 版不需要）与多服务器体系（`serverStore` 1465 行）——完整产品，不是最小分屏样例。
- 许可：**GPL-3.0-only**（`package.json:5`），与官方 MIT 不兼容，直接拷贝代码会把整个项目拖入 GPL。

### 2.3 opencode-deck（`research/opencode-deck/`）

- 形态：本地有状态聚合守护进程（Node ≥22 原生 http，无框架），不是代理也不是桌面应用。React 19 + Vite 6 + Tailwind 4 前端只连 deck 自己的 `/api/*`，浏览器不接触上游密码（`server/config.ts:90-106` 只给 `hasPassword` 布尔）。
- 拓扑：`Browser ──SSE/REST──► Deck Hub(server/hub.ts) ──fetch+Basic──► OpenCode server`；三种连接模式 shared / manual / dedicated（一槽一子进程，`server/service.ts:250-391`）。另有 8s 轮询兜底对账。
- 成熟度：单提交、零测试、无 CI；README 自承仅 Windows 11 + v2.2.6 验证过真实链路。属「机制可借鉴、形态需替换」的样例。

### 2.4 对比结论

| 维度 | 官方 | OpenCodeUI | deck |
|---|---|---|---|
| 多目录单 Server | ✅ 原生（见 §三.2） | ✅（经官方 API） | ✅（shared 模式） |
| 同屏多 Pane | ❌ 单例路由 | ✅（有 3 处关键缺陷） | ❌ 单列交织流 |
| 每槽多会话 | —（Tabs 切换） | ✅（切换会话） | ❌ 每槽 1 会话写死 |
| 事件路由 | 单连接广播，客户端分发 | per-server 单连接 + consumer 注册表 | 上游单连接扇出 + 丢弃非当前会话事件 |
| 权限全局收件箱 | 无（单页弹窗） | 按 Pane 弹窗 | ✅ 全局扁平待办条（最值得抄） |
| Git Diff 分屏 | ❌（单会话面板） | ❌（仅焦点 Pane） | ❌ 无 |
| 许可证 | MIT | GPL-3.0-only | MIT |

---

## 三、官方 OpenCode 深入分析

### 3.1 Server 启动与 API 结构

启动链：`opencode serve` → `packages/cli/src/commands/handlers/serve.ts:6-16` → `ServerProcess.run`（`packages/cli/src/server-process.ts:33,85,102`）→ `@opencode/server/process` 的 `start()`（`packages/server/src/process.ts:118`；**无密码直接 fail**，`:124-125`）。默认绑定 `127.0.0.1`，前台端口从 4096 起逐个试（`process.ts:248-255`），`--service` 通道端口为 49374（`service-config.ts:69-81`）。鉴权为 Basic、用户名固定 `opencode`（`packages/server/src/auth.ts:20-43`）；CORS 仅放行 localhost/127.0.0.1 等或 `--cors` 显式列表（`packages/server/src/cors.ts:11-22`）——独立前端域名必须启动时加 `--cors`。

Session 相关端点全表（定义：`packages/protocol/src/groups/session.ts`，路径均为字面量，已复核）：

| 操作 | 方法+路径 | 证据 |
|---|---|---|
| 列表 | `GET /api/session`（limit/search/directory/project/cursor） | `:147` |
| 创建 | `POST /api/session` `{location?{directory},parentID?,agent?,model?,permissions?,title?}` | `:196-218` |
| 获取/更新/删除 | `GET` / `PATCH` / `DELETE /api/session/:sessionID` | `:279/:348/:292` |
| Fork | `POST /api/session/:sessionID/fork`（建子会话） | `:305-317` |
| 活跃列表 | `GET /api/session/active` | `:267` |
| 切 Agent/Model | `POST …/agent`、`/model` | `:320/:334` |
| 发消息 | `POST …/prompt` → 仅入队，返回 `{data: SessionInbox.User}` | `:384-414` |
| 命令/技能/合成/shell/压缩/移动 | `…/command`、`…/skill`、`…/synthetic`、`…/shell`、`…/compact`、`…/move {directory}` | `:370,417,441,460,494,514` |
| 中断 | `POST …/interrupt?resume=` | `:850-872` |
| 收件箱/消息/上下文 | `GET …/inbox`、`GET …/message`（cursor）、`GET …/context` | `:708`、`message.ts:100-118`、`:670` |
| 导入导出/环境/已读 | `POST /api/experimental/session/import`、`PUT …/environment`、`POST …/view` | `:231/:983/:997` |
| 分享 | **无 HTTP 端点**（仅 DB 遗留列 `share_url`，`sql.ts:56`） | grep 无结果 |

权限端点（`packages/protocol/src/groups/permission.ts`）：`GET /api/session/:sessionID/permission`（`:118`）、`POST …/permission/:requestID/reply {decision:"once"|"always"|"reject",message?}`（`:146-162`）、全局列表 `GET /api/permission/request?location[directory]=…`（`:29`）、保存规则 CRUD（`:44-90`）。

Location 作用域端点（provider/model/agent/config/fs/vcs）：均挂 `locationMiddleware`（`protocol/api.ts:172-202`），见 §3.2 第 3 条。

### 3.2 Session 生命周期与目录绑定 ★（Q1/Q2 的决定性证据）

**结论：一台 `opencode serve` 进程可同时服务多个不同目录的独立 Session。** 三层证据：

1. **创建时目录烤入 Session**：`POST /api/session` 的 `location.directory` 缺省 `process.cwd()`、有 `parentID` 则继承父位置（`session.ts:208-210`；handler `handlers/session.ts:160,180`），落库为 `session_v2.directory` 列。
2. **Session 级请求按 sessionID 反查位置**（决定性）：`packages/server/src/middleware/session-location.ts:22-27` 从路由参数取 `sessionID` → 查 Session 记录 → `instances.provide(session)`；底层是 `Effect.provide(locations.get(session.location))`（`packages/core/src/location-services.ts:40-45`）。已复核该中间件源码。
3. **非 Session 请求按 per-request Location**：`packages/server/src/location.ts:73-86 requestRef` 优先 query `location[directory]`，其次头 `x-opencode-directory`，最后回退 cwd；`:96-110` 用 `LocationServiceMap.get(requestRef(...))` 逐请求提供服务图。Location 服务图按 canonical `(directory,workspaceID)` 缓存整套 Instance 服务、闲置不淘汰（`location-services.ts:125-251`）。

含义：**Pane 持有 `sessionID` 即可调全部 Session 端点（prompt/中断/权限回复/消息/diff），无需带目录；但 agent/model/provider/config/fs/vcs 的 Location 端点每条请求必须带该 Pane 的 `location[directory]`**（生成客户端已有必填/可选 `location` 入参）。同目录多 Pane 共享一套 Location 服务（watcher/MCP 等），目录互斥问题见 §五 Q7。

### 3.3 SSE 事件机制（Q3）

- 端点：**`GET /api/event`**（`packages/protocol/src/groups/event.ts:69`），SSE，首帧 `server.connected`，15 秒心跳注释帧（`handlers/event.ts:11-43`）；订阅队列容量 4096，慢消费者溢出断流（`event-feed.ts:8,66-70`）。
- **过滤能力**:只有按事件 `type` 过滤（query `types[]`，`event.ts:46-61`），服务端在 `EventFeed.publish` 里丢弃不匹配类型（`event-feed.ts:72-76`）。**没有 per-sessionID 订阅参数**——它是全服广播。原因是 EventFeed 挂在全局 Bus 监听器上（`event-feed.ts:144-150`），事件信封自带 `location?` 与 `data.sessionID`（`schema/event.ts:67-78`、session 事件 Base `session-event.ts:29-31`），由客户端路由。
- 官方客户端惯例即为此设计：Solid 层 `createClientConnection` 一连接收全部后按 sessionID 分发；Rust 客户端 `hub.rs:3-4` 明言「`/api/event` is read once per server」。
- 可靠性：`session.text.delta` 等增量是 ephemeral（断连即丢），`*.ended/success` 是 durable；官方 Solid 层在发现 durable 事件序号缺口时标记该 Session 消息失效并重拉（`data.ts:751-770` 的 `message.missed → invalidate/sync`）。另有每 Session 的 `GET …/log?after=&follow=` 持久日志流，但默认 serve 下是否落库重放深度 **待验证**（`bus.ts:247` 的 `persist` 默认 false），看板应以 `message.list`（支持 cursor 增量）对账，不要依赖 log 重放。

→ **看板铁律：全窗口只开一根 `/api/event` 连接，前端按 `data.sessionID` 路由到 Pane。** 每 Pane 一根流是反模式。

### 3.4 消息发送与流式（无 prompt_async）

只有 `POST /api/session/:sessionID/prompt`，且本身就是异步入队语义（描述明说返回仅入队，等待用 `…/wait` 或 `session.execution.*` 事件，`:411-412`）；`resume:false` 只入收件箱不唤醒；同一 `id` 重放幂等、跨 Session 复用 409（`:387-390`）。流式答案全部经 `/api/event` 的 session 事件（§3.5）。`POST /api/experimental/session/:id/wait`（204）可等完成。

### 3.5 ToolCall / Message / Part 数据结构（已变模型，勿按 v1 理解）

v2 **没有旧的 Part 列表模型**，改为「消息即投影、内容内嵌数组」（`packages/schema/src/session-message.ts`）：消息判别联合 `Info`（`:318-330`，含 `user|assistant|system|shell|compaction|…`）；Assistant 内容 `AssistantContent[]`（`:208-211`）：`{type:"text"}`、`{type:"reasoning"}`、`{type:"tool",id,name,executed?,state,time}`；工具状态 `ToolState`（`:137-172`）：`streaming{input:原始JSON增量} | running | completed{content[]} | error`。事件层（`session-event.ts`）：text `:408-444`（started/delta ephemeral/ended durable）、reasoning `:446-483`、tool `:485-598`、step `:333-406`，全部事件带 `data.sessionID + data.assistantMessageID`。

### 3.6 权限机制（Q5）

类型 `Permission.Request{id,sessionID,action,resources,save?,metadata?,source?,message?}`、`Reply="once"|"always"|"reject"`（`packages/schema/src/permission.ts:26-67`）。工具索要权限时发布 ephemeral 事件 **`permission.asked`**（`:45`），回复后发布 **`permission.replied`**（`:47`）——注意 v2 是 `.asked/.replied`，不是旧 `.updated`。载荷含 sessionID，客户端按 sessionID 分发到对应 Pane 弹窗即可天然隔离。另有 form/elicitation 机制（`session.ts:901-981`），含 `sessionID==="global"` 哨兵会话的 MCP 表单（`server/api.ts:8-9`），看板需给全局表单单列一区，**待验证**其在多 Pane 下的呈现。

### 3.7 Git Diff API（两套，Q8 相关）

1. **按轮次**（Pane 内 Review 用）：`GET /api/session/:sessionID/diff?from=&to=&context=` → `FileDiff.Info[]{file,patch,additions,deletions,status}`（`session.ts:683-706`，类型 `file-diff.ts:6-15`）。**无目录参数**，目录由 sessionID 决定——多目录分屏天然正确。
2. **按 VCS 状态**（文件面板用）：`GET /api/vcs/status|branch|diff?mode=working|branch|committed`（`vcs.ts:53-125`），全部 Location 作用域，**必须带 Pane 的 `location[directory]`**。

### 3.8 官方 Web 前端可改造性 ★（Q9 的决定性证据）

**结论：官方前端不适合作为分屏改造基础，应直连 Server 自研独立前端。** 证据（均已复核）：

- Web 版就是 Rust Rune 桌面应用的 wasm 版，共用同一 `App`（`packages/desktop/apps/web/src/web.rs:1-6`，页面靠 `?server=&session=` query 指定服务器）。
- **路由单例**：`App.route: Tracked<Route>` 只有一个值（`app.rs:96`），`Route` 是单值枚举 `Home | Automations | Session{server,id} | Draft(String)`（`shell/nav/route.rs:62-73`）；主视图 `match route { Session => session_page(...) }`（`shell/view/mod.rs:564-577`）——同一时刻只渲染一个 Session 页。
- **Composer 单例**：`App.composer: Tracked<TextEdit>`（`app.rs:134`），草稿按当前 route 的 Draft id 切换，不并存。
- **视图半参数化但读全局**：`session_page(s:&App,p:&Pal,id:&str)`（`shell/view/session.rs:35`）虽接受 sessionID，但内部多处直接读 `s.route`，且列宽/渲染档位走 thread-local（注释直言 "thread-locals lower views read too"，`:71-75`）——同进程多实例并排渲染会互相踩。
- **已有的「Split」不是聊天分屏**：`features/panels` 的 `SessionPane::{Side,Split,Bottom}`（`lib.rs:69-96`）是会话右侧工具面板（Browser/Changes/Files/Terminal），`split` 只是工具区上下二分，**不能放第二个 Session 的 timeline**。
- App 结构 180+ 字段。fork 它做 2～4 分屏 ≈ 在 Rust 里把 route/composer/thread-local 全部按 Pane 化重构，成本最高、收益最低。

好消息：**服务端与官方 TS 客户端数据层本来就按 sessionID 键控**（§2.1），改造对象是自研新 ChatPane 组件，不需要动官方前端。

---

## 四、OpenCodeUI 多 Pane 实现分析

### 4.1 SplitContainer 与布局（可迁移的核心资产）

- 文件 `src/features/chat/SplitContainer.tsx`（211 行），props 仅 `{node, renderLeaf(paneId,sessionId), fullscreenPaneId}`（`:46-51`）。
- **布局模型是递归二叉树**：`PaneNode = PaneLeaf | PaneSplit{direction, ratio, first, second}`（`src/store/paneLayoutStore.ts:19-35`，已复核）。不是 2/3/4 宫格预设，反复 split 即可得任意 Pane 数，无数量上限常量。
- 增删逻辑全在该 store：`splitPane`（`:319-340`）、`splitPaneToSide`（`:349-378`，拖到边缘四向分屏）、`closePane`（`:384-409`，兄弟顶替）、`swapPanes`（`:414-418`）。纯函数部分（`:62-177`）无框架依赖，**是全仓最值得迁移的资产**（重写语言框架时逻辑可近原文移植）。
- 拖拽自研（无库）：CSS grid `fr` + 拖拽期直接写 DOM 并 rAF 节流、`pointerup` 才提交 ratio（`SplitContainer.tsx:82-143`）——框架无关的性能技巧，Solid/React 下都适用。
- 全屏：树全量渲染保状态，非全屏叶 `content-visibility:hidden` 隐藏（`:152-177`）。
- **缺陷：布局纯内存，不持久化**（`paneLayoutStore` 从不写 localStorage，已复核 grep 无结果），URL 只反映焦点 Pane 的 session，刷新即丢分屏。

### 4.2 ChatPane 与 useChatSession：真隔离与假隔离并存

- `ChatPane`（`src/features/chat/ChatPane.tsx`，1394 行，memo）：props 为 `{paneId, sessionId（复合 key "serverId::sessionId"）, isFocused, displayMode, navigatePaneToSession/Home…}`（`:53-68`）——**没有 directory prop**，目录在组件内部派生（见下）。
- `useChatSession`（1712 行，签名 `:109-137`）：per-instance 状态（忙碌投递、队列编辑、权限数组等 hook 内 `useState`）是**真隔离**的；但消息/流式/目录/模型经 `useSessionState(routeSessionId)`（`:220-236`）读全局 `messageStore`（模块单例，`messageStore.ts:1946`，内部 `Map<sessionId,SessionState>` `:219`，最多缓存 10 个会话淘汰 `:107`）。即其隔离模式是「全局单例 store 按 sessionID 分片 + hook 实例状态」混合体，两实例能共存是明确设计目标（CHANGELOG 记载 "parameterize useChatSession for multi-instance support"）。
- **关键缺陷（与目标直接冲突）**：`effectiveDirectory = sessionDirectory || currentDirectory`（`useChatSession.ts:324`，已复核）。已有会话的 Pane 目录真隔离（取 `session.location.directory`）；但**空 Pane 共用全局 `currentDirectory`（URL 派生、只反映焦点 Pane）**，两个新建 Pane 无法各选一个工作目录先建会话。连带：草稿按 `srv:draft:${sessionId}` 或 `srv:draft:workspace:${directory}` 持久化（`input/usePersistedDraft.ts:104-108`），同目录双空 Pane 草稿互相覆盖（推断，**待验证**）；模型选择为全局单键 + per-session 键（`useModelSelection.ts:51,111-114`），同会话双开/双空 Pane 互相覆盖；右侧 Diff 面板是全局单例只绑焦点 Pane（`App.tsx:1054-1060`），非 per-pane。

### 4.3 SSE 路由与防重

- 连接层（`src/api/events.ts`）：**每 server 一条连接**（`connections: Map<serverId,ServerConnection>` `:63`），订阅者集合引用计数，0→1 建连、归零断开（`:956-972`）；SDK 自带 `event.subscribe()`（无原生 EventSource），连接代次防乱序（`:622`），45s 看门狗 + 重连补偿（`:585-651`）。
- 分发层（`useGlobalEvents.ts`）：模块级 `sessionConsumers: Map<paneId,{sessionId,callbacks}>`（`:81`）；流式消息事件直接写全局 messageStore 按复合 sessionId，Pane 靠订阅自动更新；permission/form/scroll/idle 回调按 session family（含子会话冒泡）路由到对应 Pane（`:114-124`）。依赖 Pane 先注册才投递的问题用「未路由缓存（上限 50/会话、500 总量）+ 关系建立后 flush」解决（`:179-246`）——这是多 Pane 路由的经典竞态，模式值得抄。
- 重连：成功后广播 `onReconnected` → 全局重拉 + 每 Pane `loadSession(force)` + 刷权限同步 inbox（`useChatSession.ts:614-632`）。

### 4.4 与官方 API 的耦合

全走 `@opencode/client` SDK（约 84 个 `sdk.*` 方法，集中在 `src/api/*.ts`），无请求级 directory 头：Session 作用域接口只按 sessionID，create/list 与 Location 级接口才传 `location:{directory}`（唯一入口 `src/api/location.ts:28-31`）。这与 §3.2 的官方机制吻合，反证「单 Server 多目录 + 前端按 Pane 传 location」路径成立。会话生命周期齐全：create/get/list、prompt（入队+前置 switchModel/Agent）、interrupt、fork、compact、move、remove、revert/inbox 均有封装。测试较厚（192 个测试文件，核心 hook/store 有 800~1200 行级测试），但 SplitContainer 无专门测试、paneLayoutStore 测试仅 21 行。

---

## 五、opencode-deck 可借鉴设计

桌面形态不适用（单列统一进度流 + 单 Composer，无并排 Pane、无 per-pane 输入框，`src/lib/feed.ts:21-69`），但四套机制值得移植：

1. **上游单例连接扇出**：`ServerRegistry` 按 `(url, 与密码哈希)` 去重，每上游连接一条 SSE 后扇出给所有浏览器（`server/service.ts:74-77,160-179,399-427`）。
2. **快照 + 增量分离协议**：新连接先收全量 `snapshot`，之后 `agent`（摘要）/ `messages`（整数组）分开发（`hub.ts:275-285,358-374`），避免摘要事件冲掉正文。
3. **轮询对账兜底**：8s 轮询按 `sessionUpdatedAt` 水位变化才重拉消息、执行终局后延迟 260~300ms 回拉（`hub.ts:701-726,1072-1115`）——SSE 不可达（standalone TUI、断线丢 delta）时仍可用。
4. **全局权限收件箱**：4 槽待办扁平化为顶部一条「需要你处理」列表，计数同步到顶栏/侧栏/页面标题，就地三键回复（`InteractionAlerts.tsx:312-361`、`App.tsx:38-63`）——多 Pane 场景下每个 Pane 内弹审批条 + 全局收件箱兜底，比纯逐 Pane 弹窗更稳。

必须改掉的：`AgentState` 每槽只盯**一个**会话（`hub.ts:41-66`，已复核）、非当前会话的事件被直接丢弃（`:954-964`）、回复权限用「当前会话 id」而非 `interaction.sessionID`（`:1405-1417`，切会话即发错）。这三点正是 split-pane 的前置改造对象（见 IMPLEMENTATION_PLAN）。

---

## 六、十个架构问题逐项结论

| # | 问题 | 结论 | 关键证据 |
|---|---|---|---|
| 1 | 单 Server 管多 Session？ | ✅ 能。Session 执行全局按 sessionID 协调、不同 Session 并发 drain（`AGENTS.md:231-234`）；`GET /api/session/active` 可查活跃集 | `session.ts:267` |
| 2 | 不同 Session 不同目录？ | ✅ 能。目录烤入 Session 行、Session 请求按 sessionID 反查 Location；非 Session 请求按请求级 `location[directory]`/头路由 | `middleware/session-location.ts:22-27`；`location.ts:73-86`（均已复核） |
| 3 | 一根 SSE 收多 Session？如何路由？ | ✅ 一根 `GET /api/event` 全服广播（只能按 type 过滤），前端按 `data.sessionID`（+事件 `location`）分发；官方双客户端均如此 | `event.ts:46-71`；`event-feed.ts:72-76,144-150` |
| 4 | Pane 状态如何完全隔离？ | 服务端天然隔离（Session/Message/Permission 全按 sessionID）。前端照官方模式：全局 store 按 sessionID 分片 + Pane 本地状态（输入草稿、选中 Agent/Model 按 paneId 键）——OpenCodeUI 已验证此混合模式可行，其空 Pane 目录不隔离是其独有缺陷，非 API 限制 | `solid/data.ts:130-158`；OpenCodeUI `useChatSession.ts:324` |
| 5 | 多 Session 同时 Permission？ | ✅ 每条 `permission.asked` 自带 sessionID，按 sessionID 路由到对应 Pane；叠加全局收件箱 UI 兜底（Deck 模式）。回复 `POST …/session/:sid/permission/:rid/reply` | `permission.ts:45-47,118,146` |
| 6 | 如何防串流/重复订阅/污染？ | ①全窗口一根 SSE（引用计数）②路由键 = `data.sessionID`（子会话靠 parentID 冒泡）③每 Pane 独立 composer 草稿键（`paneId` 或 `sessionId`，双开同会话需防覆盖）④durable 缺口检测→重拉对账（官方 `message.missed` 范式）⑤未路由事件缓存+关系建立后 flush | `events.ts:956-972`；`useGlobalEvents.ts:81-246`；`solid/data.ts:751-770` |
| 7 | 两 Session 同操作一个 Git 目录的风险？ | 同 Location 共享 watcher/filesystem 服务；两 Agent 并发改同一工作树必然互相覆盖/冲突（git index 竞争），且事件层可能重复投递（**待验证**重复度）。同目录并行编辑应视为禁止，改为 Worktree 隔离（Q8） | `location-services.ts:125-172`（per-Location 共享服务） |
| 8 | 是否用 Git Worktree 隔离？ | **是，当同仓并行时**。每 Pane 一个 worktree 目录 = 一个独立 Location + 独立工作树，官方 `session.move {directory}` 与建会话时传 `location` 均支持，零服务端改造；不同项目（不同根目录）则天然隔离不需 worktree | `session.ts:208-210,370` |
| 9 | 官方 Web 前端适合直接改造？ | ❌ 不适合。Rust Rune 单例 `route/composer` + 全局读 `s.route` + thread-local 渲染状态（§3.8）。其数据层（TS client）才可复用 | `app.rs:96,134`（已复核）；`route.rs:62-73` |
| 10 | 成本太高是否独立前端？ | **是，独立前端是推荐路径**：直连官方 Server + `@opencode/client` 自研。OpenCodeUI 已证明 React 路径可跑通多 Pane（含 SQ 注：其消息 store 1946 行是主要工作量，官方 Solid 数据层可作更轻的选择） | §三.8、四 |

---

## 七、设计对比总表

| 维度 | 官方（基座） | OpenCodeUI（参照实现） | deck（机制借鉴） |
|---|---|---|---|
| 可复用资产 | Server 全部 API、Location 路由、事件模型、`@opencode/client`、Solid 数据层（键控） | 二叉树布局纯逻辑、consumer 注册表模式、per-pane 键控清单、重连补偿策略 | 单例扇出、snapshot/增量协议、轮询对账、全局权限收件箱 |
| 不可复用 | Rust 前端壳层 | React 组件/messageStore/api 层（与官方栈不同 + 多服务器包袱）、GPL 代码本体 | 单列 feed 形态、每槽单会话模型、4 槽写死 |
| License | MIT ✅ | GPL-3.0-only ⚠️（拷代码须接受 GPL） | MIT ✅ |
| 与目标差距 | 无多 Pane 壳（自研） | 空 Pane 目录不隔离、布局不持久、Diff 只跟焦点 | 无并排 Pane、无 worktree/diff |

---

## 八、待验证清单（开工前实测项）

1. 单进程多目录实测：对两个目录各建 Session 并发 prompt，核对事件 `location` 字段实际出现率与缺失时的路由结果（Schema 中为 optional）。—— ***已部分验证***：本机二进制 2.6.7 与研究版本一致；运行时路由仍需实测。
2. `session.log?follow=true` 在默认 serve 下的重放深度（`persist` 默认 false），确认不能依赖它做历史（预期以 `message.list` 对账）。
3. 冷 Location 的 agent/model/provider 空表持续时间与 `*.updated` 事件集合（`AGENTS.md:221-224` 插件异步加载），新建 Pane 拉目录可能先得空集。
4. 同目录多 Pane 时 `filesystem.changed` 是否重复投递；坏目录（无权限）Location boot 失败的影响面（`location-services.ts:169-171`，通过 `Instance.Error` 传播）。
5. 同一 Session 双开两 Pane：权限双弹、草稿/模型键冲突的真实表现（OpenCodeUI 侧推断，待验证）。
6. 官方协议为 Experimental（`protocol/api.ts:207` 自述、`AGENTS.md:188` 明言无别名变更）——必须锁 2.6.7 并对 `/openapi.json` 做契约测试，升级服务端即回归。

---

## 九、结论（Fork 基座与最小路径）

### 我应该 Fork 哪个仓库？

**Fork 官方 OpenCode 仓库（作 Server + Client 基座，MIT），前端独立新建，不 fork 官方 Rust 前端、不整仓 fork OpenCodeUI。**

理由：

1. **官方仓库的价值在运行时不在壳**：Server 的多目录 Location 路由、键控事件模型、权限/消息协议已完备且与分屏目标同构（§三）；其前端是 Rust 单例（§3.8），fork 它等于重写壳层。正确用法是「起官方 serve + 消费 `@opencode/client`」。
2. **OpenCodeUI 是行为规格，不是基座**：它的布局树（纯 TS）、consumer 注册表、per-pane 键控是已验证的设计，但 `ChatPane/useChatSession/messageStore` 无法进入官方栈（且官方栈本就无 React），多服务器/复合 key 包袱需剥离；加之 **GPL-3.0-only**，直接拷代码会污染整个项目许可。结论：按其设计重写，不搬代码——除非明确接受 GPL，则 OpenCodeUI 整仓 fork 是出原型最快的路径（需先修其 §4.2 三处缺陷）。
3. **deck 不是基座是零件库**（MIT）：单例扇出、快照/增量、轮询对账、权限收件箱可按需移植机制；其产品形态（每槽单会话 + 单列流）与目标相反。
4. 仓库落地建议：前端代码放在独立新仓（当前 `Seven_agents_dashboard` 空仓正合此形），以版本锁定的 `@opencode/client` 依赖官方 Server；无需整仓 fork 30 包 monorepo 迁移。若需单仓交付，再将前端作为 app 并入官方 fork。

### 最小可行改造路径（第一版：两 Session 同屏）

1. **锁版本起服务**：锁定 opencode 2.6.7，`opencode serve`（带密码 + `--cors` 指向本地前端域），先 curl `/openapi.json` + `/api/info` 验通契约（Phase 0/1）。
2. **一根 SSE + 按 sessionID 分片 store**：订阅 `/api/event` 全部事件 → `Map<sessionID, SessionView>`；durable 缺口时用 `message.list`（cursor）对账重拉（Phase 4 的最小子集前置）。
3. **Pane 组件契约先行**：`ChatPane {paneId, sessionId|null, directory}` —— **directory 是 Pane 自有状态（从建空 Pane 起独立）**，这是对 OpenCodeUI 缺陷的关键修正（Phase 2/3）。
4. **二叉树二分屏**：移植 `paneLayoutStore` 的纯逻辑模型做水平二分 + 拖拽 ratio（Phase 3）。
5. **权限与中断**：`permission.asked` 路由到对应 Pane 弹窗、回复带 sessionID；每 Pane 独立 `interrupt`（Phase 5）。

验收即一句话：**一个浏览器窗口、两个不同目录的 Session 同时流式输出，互发互不串扰，各自的权限弹窗出现在各自 Pane。** 详细分期见 `IMPLEMENTATION_PLAN.md`，文件级清单见 `CODE_MAP.md`。
