# CODE_MAP — 未来真正需要修改/新增的源码文件清单

> 文档版本：v1.0 | 编写日期：2026-12-27
> ⚠️ 状态说明（2027-01-02）：本文是实现前的历史规划清单，文中「拟 / 尚未创建」已过时；当前实际模块路径与新增模块见文末「十二、落地后实际模块对照」。
> 核心结论先行：**官方 Server 侧预计零改动**（多目录、多会话、事件、权限、diff API 全部现成，证据见 `ARCHITECTURE_RESEARCH.md` §三）。所谓「修改官方文件」在本项目里几乎不存在——工作量集中在**新前端仓的 Chat 组件、状态层、布局层**，官方仓只在维护期跟随升级。下表按用户要求分类，逐项标注：当前职责 / 为何涉及 / 预计动作 / 能否复用 OpenCodeUI 设计。
> 路径说明：`research/opencode/…` 为官方仓相对路径；新前端文件为独立仓 `Seven_agents_dashboard` 内的**拟定**路径（尚未创建）。行号基于克隆 HEAD `e35c4f7`（官方）/ `3910113`（OpenCodeUI）/ `a65057b`（deck）。
> ⚠️ License 红线：OpenCodeUI 是 **GPL-3.0-only**，下文「复用」一律指**按其设计/逻辑重写**，不得直接拷贝代码进 MIT 项目；除非明确接受 GPL 并整仓 fork（见 RESEARCH §九）。deck 是 MIT，其机制可移植并注明出处。

---

## 一、Server API（官方）— 预计不改，仅消费与契约锁定

| 文件 | 当前职责 | 为何涉及 | 预计修改方式 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/protocol/src/groups/session.ts` | Session 全部端点定义（create `:196`、prompt `:384`、interrupt `:850`、diff `:683`） | 看板全部 Session 操作的服务端契约 | **不改**。前端逐端点消费；用 `GET /openapi.json` 做契约快照防上游漂移 | 否——直接用官方 `@opencode/client` 生成类型，不照搬其 `src/api/session.ts` 封装（含复合 key 包袱） |
| `packages/protocol/src/groups/event.ts` | `GET /api/event` SSE 定义（只能按 `types[]` 过滤 `:46-71`） | 事件入口 | **不改**。前端单连接订阅 + 按 `data.sessionID` 路由（官方范式） | 模式复用其连接层策略（重写），非代码 |
| `packages/protocol/src/groups/permission.ts` | 权限列表/回复/保存规则（`:29,118,146`） | 权限审批通道 | **不改** | 否 |
| `packages/protocol/src/groups/fs.ts`、`vcs.ts` | 文件读写、VCS 状态/diff（Location 作用域） | Diff 面板与文件区（Phase 6） | **不改**；前端每请求带 Pane `location[directory]` | 否 |
| `packages/cli/src/server-process.ts` + `packages/server/src/process.ts` | `serve` 启动、密码/CORS/端口、WebUI 挂载 | 启动参数面（`--cors`、密码环境变量） | **不改源码**；仅以启动参数/环境变量部署 | 不适用 |
| `packages/server/src/location.ts`、`middleware/session-location.ts` | per-request Location 与按 sessionID 反查 Location（`:73-86`、` :22-27`，多目录的根基） | 无——正是它保证「单 Server 多目录、Pane 只持 sessionID」 | **不改**；前端按此契约发请求即可 | 不适用（其存在已证明 OpenCodeUI 的 `locationParam` 唯一入口模式正确） |

> 例外条款：若 Phase 0 实测发现官方缺口（如 `session.log` 默认不落库导致重放不可用），优先用 `message.list` 对账绕过，**仍不改官方**；只有当缺口无前端 workaround 时才登记为「官方补丁候选」（见 §九）。

## 二、Session 管理（官方不改 → 新前端新增）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/core/src/session/sql.ts`、`store.ts` | `session_v2`（含 `directory` 列）、消息/Part/inbox 持久化 | 数据归属模型（会话与目录绑定） | **不改**；前端理解「目录在建会话时定格」即可 | 不适用 |
| 【新仓】`src/store/sessionStore.ts`（拟） | 按 sessionID 分片的 Session 视图（info/messages/status） | 多 Pane 状态容器 | **新增**。照官方 `packages/client/src/solid/data.ts:130-158` 的键控形状在 React 侧实现（或评估直接在 Solid 栈复用该数据层，见 §九备选） | 逻辑参照其 `messageStore`（`Map<sessionId,SessionState>`），**重写** |
| 【新仓】`src/api/session.ts`（拟） | create/prompt/interrupt/fork/move/remove 薄封装 | 生命周期操作 | **新增薄封装**，仅透传官方 client 方法 + 幂等 id 生成 | 否（其封装带 `serverId::sessionId` 复合 key 与未用 `_directory` 残参，剥离成本高于重写） |

## 三、SSE 事件（官方不改 → 新前端新增事件层）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/core/src/bus.ts`、`packages/server/src/event-feed.ts` | Bus 发布订阅、SSE 广播（4096 队列溢出断流） | 事件总线语义（ephemeral delta vs durable ended） | **不改**；前端按 durable/ephemeral 分级处理 | 不适用 |
| 【新仓】`src/api/events.ts`（拟） | 每 server 一条连接、引用计数、代次防乱序、看门狗、重连 | 单连接铁律与自愈 | **新增**（策略重写 `OpenCodeUI/src/api/events.ts:63,585-651,956-972`） | 策略复用（看门狗/退避表/重连补偿），代码重写（React fetch 包装壳不同） |
| 【新仓】`src/store/globalEventRouter.ts`（拟） | consumer 注册表 `Map<paneId,{sessionId,callbacks}>` + 未路由缓存/flush | 权限/表单按 Pane 路由、解决竞态 | **新增**，模式照 `OpenCodeUI/useGlobalEvents.ts:81-246` 重写 | **模式复用**（这是其最宝贵的非代码资产） |
| 【新仓】`src/store/messageStore.ts`（拟） | 事件增量合并、序号缺口检测、重拉对账、按 sessionID 细粒度订阅 | 防串流与断线一致性 | **新增**。以官方 `solid/data.ts:751-770` 的 `message.missed→invalidate/sync` 为行为基线实现最小正确版 | 行为参照其 1946 行实现（勿抄；且避开其「全局清快照缓存」坑 `messageStoreHooks.ts:175-177`） |

## 四、Web 前端入口（官方前端不改 → 新前端入口）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/desktop/apps/web/index.html`、`src/web.rs` | 官方 wasm Web 入口（boot.js→Rune App） | 看板不使用此入口 | **不改、不 fork**。独立前端以 Vite 入口（`index.html`+`src/main.tsx`）启动 | 否 |
| `packages/desktop/apps/desktop/src/app.rs` | Rune 单例 `App`（`route:96`、`composer:134`、180+ 字段，视图遍地读 `s.route`） | 证明官方前端不可分屏改造 | **不动**（仅作反例参照） | 不适用 |
| 【新仓】`index.html`、`src/main.tsx`、`vite.config.ts`（拟） | 新前端入口与 `/api` 代理 | 开发期连本地 serve（代理参照 `OpenCodeUI/vite.config.ts:116-125`） | **新增** | 代理写法可参照（非 GPL 代码本体之布局逻辑，属配置惯例；仍建议自写） |

## 五、Chat 组件（全部新增，官方无可 fork 的 TS Chat 组件）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/ui`（Solid 组件库）、`packages/desktop/crates/opencode-code-view` | 官方 UI 基元与 Rust diff/code 查看 | 仅作视觉/语义参照 | **不接入**（栈不匹配） | 不适用 |
| 【新仓】`src/features/chat/ChatPane.tsx`（拟） | 单 Pane 容器：消息区 + Composer + 权限条，props `{paneId, sessionId\|null, directory, …}` | 分屏的原子组件 | **新增**。**关键修正**：`directory` 为 Pane 自有 prop（OpenCodeUI 无此 prop、空 Pane 共用全局目录 `useChatSession.ts:324`，新仓禁止） | 结构参照（`ChatPane.tsx:53-68` props 形状 + `:1340` 紧凑头），React 代码重写且补 directory |
| 【新仓】`src/features/chat/MessageList.tsx` / `ToolCard.tsx` / `Composer.tsx`（拟） | 消息渲染（text/reasoning/tool 三态）、工具卡、输入框（草稿按 paneId 键） | 流式与工具可视化 | **新增**。数据形状按 `packages/schema/src/session-message.ts:137-211`（ToolState streaming/running/completed/error） | 行为参照其 `ChatArea/InputBox` 与回合 diff 内嵌视图，代码重写 |
| 【新仓】`src/hooks/useChatSession.ts`（拟，瘦身版） | 每 Pane 会话交互状态机（busy/isStreaming/队列/权限数组） | Pane 逻辑核心 | **新增瘦身版**：只保留本仓需要的子集（发送/中断/权限/重连重拉），按 Phase 分步加 | 参照其分工（per-instance 状态清单），**不搬 1712 行本体** |

## 六、状态管理（新增分片 store，官方数据层仅作参照）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/client/src/solid/data.ts` | 官方键控状态层（`Record<sessionID,…>` `:130-158`，消息操作全带 sessionID `:425-847`） | 正确模型的权威参照；Solid 栈下可直接复用 | React 栈下**只参照形状**重写；若改走 Solid 栈则直接依赖其 `createData`（见 §九备选） | 不适用 |
| `packages/client/src/solid/connection.ts` | 单连接 + 重连续传（`:41,99,129-135`） | 连接范式 | **参照重写**到 React 事件层 | 不适用 |
| 【新仓】`src/store/*`（拟）：`messageStore` / `sessionStore` / `paneLayoutStore` / `serverStore`（极简版） | 分片消息、会话视图、布局树、（单 server 的）连接配置 | 全仓状态面 | **新增**；`serverStore` 只留单 server 连接配置（URL/密码） | 多服务器体系（其 serverStore 1465 行）**不采用** |

## 七、权限审批（官方不改 → 组合新前端两级 UI）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| `packages/schema/src/permission.ts` | Request/Reply 与 `permission.asked/replied` 事件（`:26-54`） | 路由与回复契约 | **不改**；注意 v2 是 `.asked/.replied` 不是旧 `.updated` | 不适用 |
| `packages/core/src/permission.ts` | `Permission.assert` 发布 asked（`:395`） | 事件来源 | **不改** | 不适用 |
| 【新仓】`src/features/chat/PermissionBar.tsx`（拟） | Pane 内审批条（per-Pane pending 数组） | 并发权限各归其位 | **新增**。回复严格用 `interaction.sessionID`（禁 deck 式「当前会话 id」错误路径） | 参照 `usePermissionHandler.ts:108-134` 的 per-instance + 去重逻辑重写 |
| 【新仓】`src/features/global/PermissionInbox.tsx`（拟） | 全局待办扁平列表 + 顶栏/标题计数 | 兜底不漏办（浏览器外也能瞥见） | **新增**，借 deck 机制（MIT，可移植并注明出处）：`InteractionAlerts.tsx:312-361`、`App.tsx:38-63` | 不适用（deck 侧） |
| 【新仓】form 处理（拟并入上两组件） | 会话 form 与 `global` 哨兵表单 | MCP elicitation 单列区 | **新增**，global 表单待 Phase 5 实测后定呈现 | 参照 OpenCodeUI `QuestionDialog` 行为重写 |

## 八、布局管理（新增重写，OpenCodeUI 逻辑可迁移但代码受 GPL 约束）

| 文件 | 当前职责 | 为何涉及 | 预计动作 | 复用 OpenCodeUI? |
|---|---|---|---|---|
| 【新仓】`src/store/paneLayoutStore.ts`（拟） | `PaneNode` 二叉树与 split/close/swap 纯逻辑 + 持久化 | 分屏布局真值 | **新增重写**。逻辑规格参照 `OpenCodeUI/src/store/paneLayoutStore.ts:19-35,62-177,319-418`；补其缺失的 localStorage 持久化与恢复校验（Phase 7）；GPL 红线下不得逐行复制 | **逻辑复用、代码重写**（若接受 GPL 则可直接 fork 其仓起步） |
| 【新仓】`src/features/chat/SplitContainer.tsx`（拟） | grid `fr` + 直写 DOM 拖拽 + rAF 节流 + pointerup 提交 | 拖拽性能 | **新增**。技巧参照 `SplitContainer.tsx:82-143`；clamp 只留一处 0.15–0.85 | 技巧复用、代码重写 |
| 【新仓】`src/features/chat/PaneHeader.tsx`（拟） | 紧凑 Pane 头：标题/状态/分屏/全屏/关闭 | Pane 操作入口 | **新增** | 参照其 `:116-126` 入口语义重写 |

## 九、官方补丁候选（默认不启用，仅当实测缺口无前端 workaround）

| 候选 | 触发条件 | 涉及官方文件 | 说明 |
|---|---|---|---|
| `session.log` 持久化默认开启 | 实测默认 serve 下 `…/log?follow` 无历史且 `message.list` 对账不足以覆盖某场景 | `packages/core/src/bus.ts:247`、`packages/server/src/routes.ts:208`（`options.events.persist`） | 仅 CLI serve 透传开关的薄改；先穷尽前端对账 |
| Location 级端点支持 `sessionID` 寻址 | 实测某 Location 端点前端无法得知目录（正常不会，Pane 自持 directory） | `packages/protocol/src/groups/{agent,model,provider}.ts` + `location.ts` 中间件 | 预期不需要，仅登记备查 |
| 官方协议若新增 per-session SSE 过滤 | 上游升级带来 `sessionID` query 参数 | `packages/protocol/src/groups/event.ts`、`event-feed.ts` | 跟随上游而非自改；届时前端可从广播升级为定向订阅（需重做分发层开关） |

## 十、备选栈决策点（开工时二选一，默认按 React 走）

| 选项 | 状态层来源 | 代价 | 触发切换条件 |
|---|---|---|---|
| **默认：React 19 + Vite**（本图所有拟定路径） | 自建分片 store（以官方 Solid 数据层为规格） | 需自实现消息合并/缺口对账（最难部分，Phase 4） | — |
| 备选：SolidJS | 直接依赖 `@opencode/client/solid` 的 `createData`/`createClientConnection`（`packages/client/src/solid/{data,connection}.ts`），不再自建 messageStore | 组件生态与团队熟练度为未知数；布局层逻辑仍需重写 | 若 Phase 4 自建 store 的对账 bug 超出预期、或团队本身是 Solid 栈，则在 Phase 4 前切换（此时 §五/六拟定文件大幅瘦身） |

## 十一、一句话清单

**官方仓改 0 个文件起步**（仅 serve 启动参数与依赖版本锁定）；新仓新增文件集中在四层——`src/api/`（连接+SDK+location 入口）、`src/store/`（分片消息/会话/布局）、`src/features/chat/`（ChatPane/SplitContainer/Composer/权限条）、`src/features/global/`（全局权限收件箱）；OpenCodeUI 只供逻辑规格（布局树、consumer 注册、per-pane 键控清单），deck（MIT）可移植四套机制；GPL 红线决定「重写」而非「拷贝」。

---

## 十二、落地后实际模块对照（2027-01-02 更新）

规划中的「新仓」文件已全部落地，实际目录与规划路径有几处不同，并新增了主题、表单、收藏模型等模块：

| 规划中的路径/名称 | 实际路径 | 职责 |
| --- | --- | --- |
| `src/store/globalEventRouter.ts` | `src/store/eventRouter.ts` | 全局 SSE 路由（含表单事件 `form.created/replied/cancelled`） |
| `src/features/chat/ChatPane.tsx` | `src/components/chat/ChatPane.tsx` | 单窗格容器（主对话 + 副对话子窗口、表单/权限条） |
| `src/features/global/PermissionInbox.tsx` | `src/components/GlobalPermissionInbox.tsx` | 全局权限收件箱 |
| `src/features/chat/PermissionBar.tsx` | `src/components/chat/PermissionBar.tsx` | 窗格内权限审批条 |
| `src/hooks/useChatSession.ts` | `src/features/chat/useChatSession.ts` | 单窗格会话状态机（含模型/智能体即时同步与窗格记忆） |
| `src/store/serverStore`（极简版） | `src/hooks/useServerConnection.ts` + `src/lib/connection.ts` | 单服务连接配置与自动连接 |
| form 处理（原拟并入权限条） | `src/api/forms.ts`、`src/store/formStore.ts`、`src/components/chat/FormBar.tsx` | Agent 提问/阻塞表单（列表/回复/取消，主/副对话通用，表单区与选项可滚动） |
| — | `src/lib/theme.ts`、`src/hooks/useTheme.ts` | 12 套主题注册表与调色板生成、持久化/迁移、跨窗口同步 |
| — | `src/lib/modelCatalog.ts`、`src/store/favoriteModels.ts` | 隐藏 Agent Plan（火山引擎）模型组；常用模型收藏（`seven.favoriteModels.v1`） |
| — | `src/hooks/useLongPress.ts`、`src/components/LongPressCloseButton.tsx` | 关闭按钮长按确认（正文长按不再误关） |
| — | `src/components/chat/SessionDiffPanel.tsx`、`src/components/HostStatsPanel.tsx` 等 | 差异面板、宿主机资源看板 |
| — | `scripts/generate-changelog.mjs`、`scripts/changelog_zh.json`、`src/generated/changelog.ts` | 更新日志生成（script + 中文覆盖表 + 生成产物） |
| — | `scripts/probe-sessions.mjs`、`scripts/probe-server.mjs`、`scripts/check-contract.mjs` | 双会话并发隔离探针、只读服务探针、OpenAPI 契约检查 |

其它当前实现要点：
- 副对话绑定按**主会话 ID**持久化在 `localStorage`（`seven.secondary.<mainId>`、`seven.secondaryAt.<mainId>`、`seven.secondaryOpen.<mainId>`），旧 `paneId.mainId` 键自动迁移；打开时通过 `findExistingSideFork` 可收养服务端已有 `Side chat` 合成快照的分叉。
- 主题选择存 `seven.theme.v1`（旧 `dark/light` 自动迁移），最近深浅主题记忆存 `seven.theme.last.v1`；`applyTheme` 将调色板变量内联写入 `<html>`，组件继续使用 Tailwind v4 palette 变量。
- 关闭会话：`LongPressCloseButton` 长按约 600ms 触发，窗格头 ✕ 仅释放窗格视图。
- 验证入口：`npm run typecheck` / `npm run build` / `npm run lint` / `npm run contract` / `npm run probe` / `npm run changelog`；Web 行为用无头 Chrome/CDP 实测（仓库无单元测试套件）。
