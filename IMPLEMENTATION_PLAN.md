# IMPLEMENTATION_PLAN — OpenCode 多 Session 分屏看板分阶段实施计划

> 文档版本：v1.1 | 编写日期：2026-12-27 | 状态：Phase 0–7 已实现并提交（见 git log；Phase 2/4 并发隔离由 `scripts/probe-sessions.mjs` 实测通过）。基座结论：Fork 官方 OpenCode（MIT，取 Server+Client），前端独立新建（React+Vite 消费 `@opencode/client`，独立仓库 `Seven_agents_dashboard`）；OpenCodeUI 作行为参照、deck 借机制。详见 `ARCHITECTURE_RESEARCH.md` §九。
> 原则：官方源码尽量零改动；一切改造发生在新前端 + 可选的官方 client 薄封装层。每个 Phase 给出目标 / 修改模块 / 新增组件或接口 / 依赖 / 验收标准 / 主要风险。

## 模型分流（本项目适用全局调度规则）

全局默认 Muse Ember 1.1（主力）/ DeepSeek V4.1 Flash（复杂推理）。本项目第一阶段是常规 Web 工程、无编译器核心算法，两模型初始份额不按全局 70/30 切分——**第一阶段 100% Muse，DeepSeek 只在升级触发时介入**，不为多模型协作人为拆分workflow。

| 任务 | 模型 | 说明 |
|---|---|---|
| React/Solid 组件、CSS/布局/拖拽分屏、Session 列表与管理 UI、OpenCode API 接入、SSE 展示、权限审批 UI | Muse | Level 1–2：目标明确、有参照实现、可本地验证 |
| 多 Pane 状态隔离（Phase 4 分片 store、草稿/模型按 paneId 键） | Muse 优先 | 有官方键控数据层与 OpenCodeUI 键控清单为参照 |
| 跨 Session 事件串流、SSE 事件丢失/竞态、状态污染、并发控制（同项目多 Agent 改文件冲突） | Muse 先做，触发升级后 DeepSeek | 本仓最难三点：会话隔离、SSE 路由、并发；先实现+本地并发测试，未果再升级 |

升级触发（任一）：连续两轮未找到合理根因；测试持续失败且无法解释；涉及多个相互依赖模块；需重设计架构/路由算法；发现并发/布局约束问题；关键结论缺源码证据。升级时必须携带：原始任务、已查源码路径、当前根因假设、已尝试修改、编译/测试结果、未解决问题，禁止让升级模型从头重复劳动。派发 subagent 时不猜测 DeepSeek 的 provider/model 精确 ID，须先查 models 列表确认；查不到则向用户说明并请其指定，不得默认用 Muse 冒充 DeepSeek。任何模型产出以本地 build/test/SSE 并发验证为准。

## 总览与依赖关系

```
Phase 0 环境与基线锁定
  └─► Phase 1 接入官方 Server（契约、鉴权、CORS、Location 请求头）
        └─► Phase 2 多 Session 管理（Pane.directory 自有状态，两会话管理）
              ├─► Phase 3 两~四 Pane 分屏（二叉树 + 拖拽）
              └─► Phase 4 状态隔离与 SSE 路由（最小子集必须前置到 Phase 2 末）★
                    └─► Phase 5 模型/Agent 切换 + 权限审批
                          ├─► Phase 6 Git Diff 与 Worktree 隔离
                          └─► Phase 7 布局持久化、交互与稳定性打磨
```

★ Phase 4 的最小子集（单连接 + 按 sessionID 分片）是 Phase 2 能工作的前提：第 4 节先立 store 与路由，完整可靠性（缺口对账、重连补偿）随后补全。Diff（Phase 6）与布局打磨（Phase 7）可并行。

---

## Phase 0：开发环境和基础设施

- **目标**：可复现的本地开发基线——锁定官方版本、前端脚手架、契约快照。
- **修改模块**：本仓 `Seven_agents_dashboard/`（工作目录，含三份设计文档）从零搭建前端；官方仓 `~/Lab/opencode-dashboard/research/opencode/` 只读参照，不改。
- **新增组件或接口**：
  - Vite + React 19 + TS 脚手架（与 OpenCodeUI/deck 同栈，降低参照迁移成本）；Tailwind v4。
  - 依赖锁定 `@opencode/client`（与服务端 2.6.7 对齐版本）；`.nvmrc`/bun 版本固定。
  - 契约脚本：拉取 `GET /openapi.json` 落盘 diff 检查（官方协议 Experimental，见风险）。
- **依赖关系**：无（起点）。
- **验收标准**：`opencode --version` = 2.6.7；脚手架可 `dev/build`；契约脚本对当前 serve 的 `/openapi.json` 输出基线文件；存在 `待验证` 清单对应的手动实测记录（多目录建会话、冷 Location 空表、log 重放深度——见 ARCHITECTURE_RESEARCH §八）。
- **主要风险**：官方协议随时删改路由（`AGENTS.md:188` 明言无别名）→ 版本锁 + 契约测试是全程保险绳；Windows/WSL 路径 canonical 化差异（目录键需归一化，参考 deck `hub.ts:70-80` 的 `normalizeDir`）。

## Phase 1：接入 OpenCode Server

- **目标**：前端能稳定连通一个官方 Server，会话级与 Location 级请求双通道打通。
- **修改模块**：新前端 `src/api/`（SDK 工厂、鉴权、CORS、Location 入参）；不改官方源码（`--cors` 为启动参数，`packages/cli/src/server-process.ts` 现成）。
- **新增组件或接口**：
  - `getSDKClient(server)`：`OpenCode.make({baseUrl, headers: Basic, fetch})` 按 server 缓存（参照 `OpenCodeUI/src/api/sdk.ts:211-229,197-204`）；自定义 fetch 做 60s 头超时、端点切换 abort 在途（参照 `sdk.ts:71-167`，但不搬其多服务器部分）。
  - `locationParam(directory)` 唯一入口（参照 `OpenCodeUI/src/api/location.ts:28-31`）：所有 Location 级请求（agent/model/provider/config/fs/vcs/权限全局列表）强制带该 Pane 目录；企鹅注意 Session 级请求**不带**目录，靠服务端按 sessionID 反查（`packages/server/src/middleware/session-location.ts:22-27`）。
  - 连接设置页：server URL + 密码（密码只存本地、前端不回传上游密码到任何第三方域）。
- **依赖关系**：Phase 0。
- **验收标准**：能列项目（`GET /api/project`）、能以两个不同 `location[directory]` 各列出 agent/model；跨域预检通过（`--cors` 生效）；冷 Location 空表时 UI 有「加载中/重试」而非报错（需等 `*.updated` 事件或重试）。
- **主要风险**：浏览器无法给 `<img>` 带 Basic 头取文件 → 文件预览走 blob 或 file ticket（`packages/server/src/auth.ts:74-96`）；密码轮换/serve 重启导致连接失效需可重连。

## Phase 2：实现多 Session 管理

- **目标**：Pane 与 Session 一一绑定，支持创建、恢复（按 sessionID 重挂）、中断、关闭；每 Pane 目录独立（修正 OpenCodeUI 缺陷）。
- **修改模块**：新前端 `src/store/sessionStore`（按 sessionID 分片视图）、`src/features/chat/ChatPane.tsx` 的 Pane 壳层；官方零改动（`POST /api/session {location:{directory}}`、`…/interrupt`、`DELETE …`、`…/fork` 现成）。
- **新增组件或接口**：
  - **Pane 状态契约（本仓最重要设计决策）**：`PaneState {paneId, directory（Pane 自有、建空 Pane 即定）, sessionId|null, serverId}`。directory 只由 Pane 自身经目录选择器改变，**不从全局 URL/焦点派生**（OpenCodeUI 的 `effectiveDirectory = sessionDirectory || currentDirectory` 在空 Pane 共用全局目录，老坑必须在这里绕开）。
  - `createSession(directory)`、`sendPrompt(sessionID, parts, {resume})`、`interrupt(sessionID)`、恢复（`session.get + message.list`）。
  - 会话标题/状态头：`session.info` 按 sessionID 分片订阅（官方 `solid/data.ts:132-145` 模型）。
- **依赖关系**：Phase 1；且 Phase 4 最小子集（单 SSE + 分片 store）须在 Phase 2 验收前就位。
- **验收标准**：两个 Pane 分属不同目录、各建一个 Session，互发消息不串扰（消息出现在各自 Pane）；任一 Pane `interrupt` 不影响另一 Pane 流式输出；刷新后按 sessionID 恢复会话（布局恢复在 Phase 7）。
- **主要风险**：子会话（subagent）事件冒泡需靠 parentID 归并显示策略（OpenCodeUI `belongsToSession` 模式）；同目录双 Pane 时 Location 服务共享、监听/事件可能重复投递（待验证）。

## Phase 3：实现 2～4 Pane 分屏

- **目标**：二叉树任意分屏（水平/垂直、拖拽改比例、加/关/交换 Pane、单 Pane 全屏）。
- **修改模块**：新前端 `src/store/paneLayoutStore.ts` + `src/features/chat/SplitContainer.tsx`。**逻辑重写而非拷代码**（OpenCodeUI 为 GPL-3.0-only）：移植其纯逻辑模型 `PaneNode = PaneLeaf | PaneSplit{direction,ratio,first,second}` 与 `splitPane/closePane/swapPanes` 语义（参照 `OpenCodeUI/src/store/paneLayoutStore.ts:19-35,319-418`，在 RESEARCH §4.1 已述）。
- **新增组件或接口**：
  - 自研拖拽：grid `fr` + 拖拽期直写 DOM + rAF 节流 + `pointerup` 提交 ratio（框架无关技巧，参照 `SplitContainer.tsx:82-143`），clamp 统一一处（OpenCodeUI 组件层 0.1–0.9 与 store 层 0.15–0.85 两处不一致，新仓只留一处）。
  - 入口：PaneHeader 分屏按钮、四向拖入分屏（参照 `ChatPane.tsx:744-755`）、键盘快捷键（需经 paneController 只作用焦点 Pane）。
  - `canUseSplitPane` 门控（窄屏/触摸降级单 Pane，参照 `chatViewport.tsx:110-115`）。
- **依赖关系**：Phase 2（Pane 契约）；与 Phase 4 并行。
- **验收标准**：2/3/4 Pane 任意组合可拖拽缩放不丢消息与输入草稿；关 Pane 时会话不被误删（`closePane` 只解绑视图）；全屏单 Pane 时其余 Pane 保状态不重订阅。
- **主要风险**：无 Pane 数上限时多 Pane 全量挂载的性能（需草稿/消息虚拟化，OpenCodeUI 用 `@tanstack/react-virtual` + `useDeferredValue`，`ChatPane.tsx:364`）；焦点即全局副作用需在设计上先理清（目录、Diff、快捷键都跟谁走）——本仓原则：**一切 per-Pane 状态不跟焦点，只有「当前操作」跟焦点**。

## Phase 4：状态隔离和 SSE 事件路由

- **目标**：全窗口一根 SSE、按 sessionID 严格分发、断线可对账、权限不丢不串。
- **修改模块**：新前端 `src/api/events.ts`（连接层）+ `src/store/globalEventRouter.ts`（分发层）+ `src/store/messageStore.ts`（分片消息状态）。
- **新增组件或接口**：
  - 连接层：每 server 一条 `GET /api/event`，订阅引用计数（0→1 建连、归零断开）、代次防乱序、45s 空闲看门狗 + 建连停滞检测、重连退避（参照 `OpenCodeUI/src/api/events.ts:63,585-651,956-972` 的策略重写；官方队列 4096 溢出即断流，客户端必须合帧/背压，见 `packages/server/src/event-feed.ts:8,66-70`）。
  - 分发层：模块级 `Map<paneId, {sessionId, callbacks}>` consumer 注册表（参照模式 `useGlobalEvents.ts:81-246`）：流式事件写入分片 store；permission/form/scroll 回调按 session family 路由，**关系未建立时的事件先入未路由缓存（上限 + flush）**，解决「权限先到、Pane 后注册」竞态。
  - 消息 store：`Map<sessionID, SessionView>`；durable 事件序号缺口 → 标脏 → `message.list`（cursor）增量对账（官方范式 `packages/client/src/solid/data.ts:751-770`）。这是全仓最关键的状态机，实现时以「最小正确」为先（append/patch 按 messageID 去重 + 缺口重拉），不追求一步到位的复杂合并。
  - 隔离键清单：输入草稿键 `paneId`（不用 sessionId/directory，避免双开覆盖）、选中 Agent 按 paneId 持久化、Model 选择 per-session（发送 steer 时才 `switchModel`）。
- **依赖关系**：Phase 1（连接）、Phase 2（分片契约）。
- **验收标准**：4 Pane 同时流式输出长回答，各 Pane 消息严格单调不串；人为断网 10s 重连后各 Pane 消息经对账补齐（最终文本与服务端 `message.list` 一致）；权限事件在 Pane 注册前到达时，注册后被补投不丢。
- **主要风险**：ephemeral delta 断连即丢，只能靠 durable `*.ended` 全量或对账纠正（推理片段可能缺失，**待验证**范围）；多 Pane 流式时全局 store 变化互相触发重渲染（OpenCodeUI 有「任意变化清全部快照缓存」已知问题 `messageStoreHooks.ts:175-177`，新仓按 sessionID 做细粒度订阅）。

## Phase 5：模型、Agent 切换和权限审批

- **目标**：每 Pane 独立模型/Agent；多 Session 并发权限请求各归其位，附全局收件箱。
- **修改模块**：`ChatPane` 底部工具条 + 权限组件；Location 级 `GET /api/agent|model`（必带 Pane directory）；权限回复 `POST …/session/:sid/permission/:rid/reply`（官方现成）。不改官方源码。
- **新增组件或接口**：
  - 模型/Agent 选择：Pane 本地状态，选择器数据按 `(serverId, directory)` 缓存去重（参照 `useAgents.ts:9-40`）；进入已有会话时用会话 durable model 恢复（参照 `useSessionModelRestore`）；切模型在「steer 下一条」时生效（参照 `src/api/message.ts:501-517` 语义），不在流式中途硬切。
  - 权限：pending 数组 per-Pane 实例（参照 `usePermissionHandler.ts:108-110`）；Pane 内弹窗 + **全局收件箱**（deck `InteractionAlerts` 模式：跨 Pane 扁平待办条 + 顶栏/标题计数，就地三键回复）；回复必须带 `interaction.sessionID`（deck 现实现用「当前会话 id」是已知错位坑，`hub.ts:1405-1417`，新仓禁止）。
  - form/elicitation：会话级 form 同理路由；`sessionID==="global"` 的 MCP 全局表单单列「全局待办」区（**待验证**其呈现细节，`packages/server/src/api.ts:8-9`）。
- **依赖关系**：Phase 4。
- **验收标准**：两 Pane 选不同模型/Agent 同时发任务互不覆盖；两任务同时弹权限，各 Pane 回复只影响自己会话，点错 Pane 不发错会话；全局收件箱计数与各 Pane 待办之和一致。
- **主要风险**：同一 Session 双开两 Pane 时权限可能双弹、两边回复竞态无幂等（**待验证**服务端行为）；冷 Location 空模型表导致选择器短暂无数据。

## Phase 6：Git Diff 与 Worktree

- **目标**：每 Pane 看自己 Session 的轮次 Diff 与工作树状态；同仓多 Pane 并行编辑自动 worktree 隔离。
- **修改模块**：`ChatPane` 右侧/底部面板改为 **per-Pane**（修正 OpenCodeUI「Diff 只跟焦点 Pane」的全局单例，`App.tsx:1054-1060`）；官方零改动。
- **新增组件或接口**：
  - 按轮次 Diff：`GET /api/session/:sessionID/diff?from=&to=`（**无需目录参数**，服务端按 sessionID 定目录，`session.ts:683-706`）→ 自绘 patch 视图（或用 `@pierre/diffs`，根 catalog 已有，`package.json:67`）。
  - 工作树状态：`GET /api/vcs/status|branch|diff`（Location 作用域，必带 Pane `location[directory]`，`vcs.ts:53-125`）。
  - Worktree 管理：Pane 目录选择支持「同仓新建 worktree」选项——`git worktree add` 到独立目录后以该目录建会话（每 Pane 一目录 = 一 Location、一工作树）。多 Pane 同指一目录时 UI 警告「并发编辑同一工作树有互相覆盖风险」并建议改指 worktree（依据 RESEARCH Q7/Q8）。
- **依赖关系**：Phase 3（面板挂载位）、Phase 5（不依赖可先行）。
- **验收标准**：两 Pane（不同目录或同仓不同 worktree）各显示自己 Session 的 diff，互不混淆；新开 worktree Pane 后 Agent 改文件不出现在另一 Pane 的工作树状态里。
- **主要风险**：worktree 清理/孤儿管理（会话关闭后目录回收策略）；`session.move` 中途换目录会触发 location-switched 消息，需在 UI 明确提示而非静默。

## Phase 7：完善布局、交互和稳定性

- **目标**：从「能跑」到「敢用」——布局可恢复、交互顺手、异常可解释。
- **修改模块**：`paneLayoutStore`（持久化）、`PaneHeader/快捷键`、设置与帮助。
- **新增组件或接口**：
  - 布局持久化：`paneLayoutStore` 落 localStorage（树 + 每叶 `{directory, sessionId}`），恢复时逐叶校验 session 仍存在、目录仍在（OpenCodeUI 纯内存是其缺陷，见 RESEARCH §4.1）。
  - 稳定性：SSE 看门狗与重连提示、Location catalog 就绪重试整形、乐观发送失败回退（deck 的「按文本相等去重」是反例不可学，`hub.ts:741-743`）。
  - 交互：拖拽交换会话、双击全屏、键盘 1–4 聚焦 Pane、面板尺寸记忆。
- **依赖关系**：Phase 3–6。
- **验收标准**：刷新浏览器后分屏布局与各 Pane 会话恢复；杀掉 serve 再拉起，前端提示重连且消息对账一致；4 Pane 满载流式 5 分钟无明显卡顿（手工计时，虚拟化生效）。
- **主要风险**：恢复的 session 已被外部删除/归档 → 降级为空 Pane 并提示；多浏览器窗口同开同一批 session 的一致性（先假设单窗口，文档注明）。

---

## 里程碑映射（与用户目标对齐）

| 里程碑 | 涵盖 Phase | 交付物 |
|---|---|---|
| M1 最小双屏 | 0–2 + 4 最小子集 | 一个窗口、两个不同目录 Session 同时跑（本步目标） |
| M2 完整分屏 | 3、4、5 | 2～4 Pane 拖拽、模型/Agent/权限独立 |
| M3 工作台 | 6、7 | per-Pane Diff、worktree 隔离、布局恢复与稳定性 |
