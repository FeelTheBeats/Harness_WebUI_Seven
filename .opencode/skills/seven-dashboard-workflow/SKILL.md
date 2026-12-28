---
name: seven-dashboard-workflow
description: 在 Seven_agents_dashboard 仓库（OpenCode 多 Session 分屏看板）做任何开发、修复、验证时使用。覆盖本地环境事实、快速验证回路、无头 Chrome 测试规范、浏览器兼容坑清单与子 Agent 使用边界。触发词：继续开发本项目、改看板、修 bug、验证、跑测试、启动调试。
---

# Seven Dashboard 工作流（项目专属，反慢迭代）

## 环境事实（不用每次重新摸索）

- 工作目录：`/root/Lab/my_github/Seven_agents_dashboard`（git 仓，main 分支）。启动别名：`mydashboard`（~/.bashrc，cd + 打印 service 地址 + `npm run dev`）。
- 前端：Vite 8 + React 19 + TS + Tailwind v4，端口 **5173**。Node 20.20（经 nvm），注意 `Promise.withResolvers` 缺失——`src/lib/polyfills.ts` 已补，新增依赖时别假设 ES2024 可用。
- OpenCode 服务：本机二进制 v2.6.7，`@opencode/client` 精确锁 **2.6.7**。共享 service 端口**动态**（`opencode service status` 获取），standalone 模式 4096。鉴权 Basic，用户固定 `opencode`。
- 开发自动填充：Vite 插件端点 `GET /__seven__/service-auth`（仅 dev、仅本机源），前端在无已存密码时自动取 URL+密码连接。守卫见下「浏览器坑 #1」。
- 模型分流（见 docs/IMPLEMENTATION_PLAN.md）：默认 Muse 全程；仅两轮未解的串流/竞态/架构问题升 DeepSeek，派发前查 models 列表确认精确 ID，不猜。

## 快速验证回路（每次改动按序执行，别跳步）

慢的主因是验证轮次贵且有假阴性。固定顺序，每步失败立即停：

1. `npx tsc -b` —— 类型最先、最快。
2. `npm run build` —— 完整构建。
3. **查下发模块是否新鲜**（最容易假阴性的一步）：
   `curl -s http://127.0.0.1:5173/src/<改动文件路径> | grep -c <新逻辑标记字符串>`
   为 0 说明开发服务器在吃旧 transform（HMR 缓存/模块过期，本项目已多次踩到）：不要基于此继续调试，杀掉 5173 进程重启 dev server 再查。改了 `vite.config.ts` 必须重启（HMR 不换配置）。
4. 行为验证：优先用已有脚本（`npm run contract`、`npm run probe`）；UI 行为才上无头 Chrome（见下），且**一轮测试里合并所有相关断言**，不要一个小改动跑一整轮浏览器。
5. 提交：一个逻辑修复一个 commit，提交前工作树只应包含该修复文件；汇报时注明未推送的提交数。

### 无头 Chrome 测试规范（已实证配方）

- 启动（复用，别每轮重启）：dev server 与 Chrome 各一个，反复使用；仅当改了 `vite.config.ts` 或模块检查不过才重启。
  ```bash
  nohup npm run dev -- --port 5173 --host 127.0.0.1 > /tmp/opencode/vite.log 2>&1 &
  nohup google-chrome --headless=new --no-sandbox --disable-gpu \
    --user-data-dir=/tmp/opencode/chrome-<task> --remote-debugging-port=9222 about:blank \
    > /tmp/opencode/chrome.log 2>&1 &
  ```
  **必须** `--user-data-dir=/tmp/opencode/chrome-*` 隔离配置：默认配置目录会触发 GNOME 钥匙环弹窗、污染用户真实 Chrome。
- 驱动：Node 20 需 `node --experimental-websocket` 连 CDP；用 `Runtime.evaluate` 派发原生 setter + `input` 事件改受控组件值、派发 `keydown` 事件测键盘流。
- **等待用轮询不要用固定 sleep**：循环 evaluate 直到条件成立（如选择器存在/文本包含）或超时 15s——固定 10s 等待是主要耗时浪费。
- 清理进程按端口取 pid：`ss -ltnp | grep :5173` 取 pid 再 kill。**禁止 `pkill -f <pattern>`**：pattern 会匹配到自己命令行里的字符串，误杀当前 shell（已踩，exit 143）。
- 程序化 `input.focus()` 不触发 React 合成 `onFocus`（测试假象）：测聚焦逻辑时额外派发 `new FocusEvent('focusin', {bubbles:true})`。真实鼠标点击会触发，不必为此改应用代码。

## 子 Agent 使用边界（提速而非走流程）

- 适合并行：≥3 个**文件互不重叠**的新文件、或纯只读调研（查接口形状/端点）。
- 不适合：单文件小改、强耦合改动（主线程 2 分钟能完，派发+整合反而更慢且易规格漂移）。
- 派发单必须写死：文件归属、导出签名、验证命令；返回后先看其签名惊喜项再整合。
- 每轮最多需要的并行调研先合并成一个问题清单，禁止多轮追加式派发。

## 浏览器/服务端坑清单（每条都踩过，改相关代码前先对照）

1. **同源 GET 无 Origin 头**：Chrome 对同源 GET fetch 不发送 `Origin`。服务端校验要 fallback 到 `Sec-Fetch-Site: same-origin` + Host 白名单（如 `/__seven__/service-auth`）。curl 手工带 Origin 能过 ≠ 浏览器能过。
2. **StrictMode 双挂载**：异步逻辑禁止用 cleanup 取消标记 + 一次性 boolean 守卫（会被模拟卸载吞掉且无法重试）。用模块级 Promise 去重 + 按配置指纹（`configFingerprint`）守卫；`null` 不能作“未选过”哨兵（未绑定会话时 `sessionId===null` 会撞上），用字符串哨兵。
3. **事件冒泡串扰**：嵌套控件（页码输入、备注输入）的 Enter/方向键会冒泡到容器处理函数。容器 `onKeyDown` 首行排除来自 `input,textarea,select` 的事件。
4. **失焦不执行**：终端输入行 blur 时**不提交、不清空**（切窗口保住半截指令）；只有回车执行并清行；外部目录变更（非聚焦时）才清行。
5. **消息 ID 必须 `msg_` 前缀**：服务端 inbox id 只校验 `isStartingWith("msg_")`，裸 UUID 会 400（曾导致网页发送全灭；Node 探针因没传 id 不受影响——UI 与探针路径要分别验证）。
6. **无效目录自愈**：cd 提交前先用 `listSubdirectoryNames` 验证存在；已存布局若指向不存在目录，ChatPane 会逐级向上退到有效父目录自愈。不要让 Pane 卡在假目录反复报错。
7. **冷目录空目录列表**：新建目录的 agent/model 可能暂为空（插件异步加载），当作加载中重试，不要当错误、不要用列表首项锁死默认选择。普通初始化顺序：会话自身值 → 服务端默认（`model.default` / 配置 `default_agent`）→ 兜底（Build / 首项），且用户手选过永不覆盖。
8. **分页游标语义**（SessionBrowser）：`order:'desc'` 时 `cursor.next` 往更旧翻、`cursor.previous` 精确回上一页；页码跳转向前需逐页走游标取 token。`parentID: null` 服务端过滤子会话（默认隐藏，列表头「含子会话」开关切回）。
9. **SSE 铁律**：全窗口一根 `/api/event`，按 `data.sessionID` 路由；`*.delta` 是临时流、`*.ended` 等持久事件触发 `message.list` 对账；Promise 客户端无自动重连（`src/api/events.ts` 自建退避）。不要每 Pane 开一根流。
10. **同一 Session 双开**：消息共享没问题，但模型/草稿曾有全局键冲突；草稿按 `paneId` 键存，禁止按 session/directory 存。

## 常用命令速查

```bash
mydashboard                  # 启动（打印 service 地址 + vite 5173）
npm run build                # 类型 + 生产构建
npm run lint                 # oxlint（fetch-on-mount 类警告可接受）
npm run contract             # OpenAPI 漂移检查（173 路径 / 213 操作基线）
npm run probe                # 只读探针：info/project/双目录目录列表（无 LLM 调用）
node scripts/probe-sessions.mjs  # 双会话并发隔离实测（会发 2 条真实 prompt，慎用、会留测试会话需确认清理）
opencode service status      # 当前 service 地址（动态端口）
opencode service get password  # 本地取密码（不要回显到日志/回复中）
```

## 迭代纪律（针对慢的主因）

- **先验证前提再写代码**：接口形状、事件名、ID 格式、游标语义先读生成类型/源码或用探针实测，再动手——本项目多次慢在假设错误（Origin、msg_ 前缀、null 哨兵）。
- **一轮一主题**：一个验证轮次里合并同一主题的全部改动（如分页+焦点修复同轮测），禁止改一点测一轮。
- **测试残留要清理**：CDP/探针创建的测试会话用完删除（`session.remove`）；不要往服务端留空会话污染用户历史列表。
- **HMR 不可信**：任何“改了没反应”先查第 3 步下发模块，再怀疑逻辑。
