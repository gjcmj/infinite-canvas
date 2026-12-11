# Design

## Context

动机见 `proposal.md`。以下是约束本次实现方式的既有事实：

- **模式由入口注入，不是配置字段**：Web 调 `startBrowser`（`kind:"browser"`），CLI/Desktop 调 `startLocal`（`kind:"server"`）；`StorageAdapter.kind` 是契约层唯一的模式判别字段（`packages/shared/src/runtime.ts:1`、`packages/shared/src/storage.ts:30`）。
- **同源**：画布页面部署于 `https://ucgc.le.com/canvas`，后端 API 为 `https://ucgc.le.com/drama_forge/v1`，同源（同 scheme + host + port）。浏览器自动携带 `sso_tk` Cookie。
- **后端错误约定**：业务错误 HTTP 状态码仍为 200，错误体现在 `data.code`；**例外是鉴权失败走真实 HTTP 401**（文档 1.2）。因此未登录有两个可观察形态。
- **后端无新增依赖**：本 change 只读 `GET /projects`、`GET /projects/{id}`、`GET /canvas/health?group_id=`。
- **既有准入模型**：本地服务靠「回环主机名 + 同源」把守（`packages/server/src/server/http.ts:26,32`），云端沿用同源信任，不引入新的前端鉴权机制。

## Goals / Non-Goals

**Goals:**

- 让 Web 能以云端模式启动，并把「团队 + 项目」上下文从本地存储接进会话。
- 把未登录的处理收敛到一个可测的统一出口。
- 让云端界面的可达页面只有画布页（不是仅隐藏按钮）。

**Non-Goals:**

- 不实现登录、不接触 token、不做跨域桥接（后端与页面同源）。
- 不改动 CLI / Desktop 启动路径与其本地存储语义。
- 不在本 change 落地画布读写、媒体存取、模型网关（由后续 change 承接）。

## Decisions

### D1 新增第三种运行模式，而不是复用 `server`

`kind` 增加 `"cloud"`。`server` 模式的语义是「本机/localhost 的本地工作区 HTTP 服务」——它的路由（`/api/storage/:collection`、`/api/models/execute`）、目录与密钥假设都与云端不同；复用会让本地实现的假设混入云端。

- 备选：复用 `server` 并替换 baseUrl。→ 否决，路径与语义不兼容，且会让本地模式的行为被云端需求牵动。
- 影响面：`StorageMode` 联合类型新增一项，所有 `kind === "server"` 判断需要复核，避免把云端误当本地。

### D2 云端 HTTP 客户端独立成模块，不改 `services/storage/http.ts`

新增云端客户端模块（`/drama_forge/v1` 协议），本地 `http.ts` 原样保留。理由：本地实现已在 CLI/Desktop 上稳定运行，混改会扩大回归面；两者路由前缀与错误语义都不同。

### D3 未登录判定收敛到单点

在一个统一的响应处理函数里同时处理两种形态：HTTP 401 且无业务体、或 HTTP 200 + `data.code === 40101`。判为未登录即 `location.assign("https://ucgc.le.com")`。`40102` 与之明确区分：只提示、不跳转。

- 理由：分散判定必然漏点；而两种形态混用是后端既有事实。
- 备选：让上层组件各自判断。→ 否决，新增接口时会再次漏。

### D4 页面范围用路由裁剪，不用按钮隐藏

云端模式在路由注册层不注册非画布路由，同时对非画布路径做重定向回画布入口。仅隐藏按钮会让 URL 仍可达，且后续新增页面会重犯。

### D5 默认云端，构建期变量只用于关闭

`apps/web` **默认以云端模式运行**；构建期变量（如 `VITE_CLOUD_MODE`）只用于显式关闭云端模式、回到浏览器本地模式。

- 理由（用户已确认）：Web 端就是云端产品形态，默认入口必须是云端。
- 连带代价：既有 `e2e/smoke.spec.ts` 断言的是本地工作台首页（页面标题「无限画布」+ 主导航），默认云端后必然失败 → e2e 必须按模式拆成两组（本地组显式关闭云端、云端组显式开启）。
- 备选：默认本地、云端构建再开启。→ 用户否决，与产品形态不符。
- 备选：按 `window.location.pathname` 运行期判定。→ 否决，本地与云端会争抢判定权，且易被绕过。

### D6 上下文读取与校验

`groupId`、`projectId` 取自 `localStorage` 同名键，必须为正整数；任一缺失则不进入画布并提示。值类型以字符串存储、读取后转数字，避免后端 int64 字段类型不匹配。

联调与测试所需的键值（`groupId=3`、`projectId=61`）只在开发会话与 e2e 初始化脚本中注入，**不写入业务代码、不进入仓库**，避免测试值被当成默认配置。

## Risks / Trade-offs

- **[未登录形态混用]** 后端 HTTP 401 与 `code 40101` 并存 → 统一出口同时处理两种，并用单测/用例覆盖两者。
- **[项目类型不匹配]** `/canvases` 仅对 `projectKind=2` 生效，否则 `40049`。前置页传错项目会导致画布全挂 → 本 change 在进入画布前只读校验项目类型，不匹配则提示并阻断。
- **[模式分支扩散]** 三种模式会让 `kind` 判断变多 → 收敛为单处模式判定 + 单处能力映射，避免散落 if。
- **[本地模式被误改]** 云端需求若渗入 `services/storage/http.ts` 会连带影响 CLI/Desktop → 云端逻辑只进新模块。
- **[测试数据写入生产]** 后续 change 的 e2e 会真实写库 → 只用 group_id 3、project_id 61 的测试项目，并对产生的画布与文件做清理。
- **[既有 smoke 用例失效]** 默认云端后 `e2e/smoke.spec.ts` 的本地首页断言不成立 → 拆分两个 Playwright 运行模式，各自显式设置开关，本地组继续覆盖原断言。

## Migration Plan

- 部署：云端构建产物挂到 `/canvas`；回滚即切回原构建产物，后端无 schema 变更。
- 数据：本 change 不迁移任何本地数据（迁移已列为非目标）。
- 兼容：`kind` 新增枚举值属于内部契约变更，需同步检查所有 `.kind` 比较点。
- 联调：本地用 hosts 绑定 `ucgc.le.com → 127.0.0.1`，以 `https://ucgc.le.com:3000/canvas` 打开页面；开发服务器把 `/drama_forge` 代理到真实后端（目标用真实 IP、跳过自签证书校验、Host 保持 `ucgc.le.com`），使页面与 API 同为 `:3000` 端口 —— 完全同源，`sso_tk` Cookie 自动携带且无 CORS 问题。最终部署形态为 Docker，本次不做。

## Open Questions

- 前置页写入的 `groupId`/`projectId` 被清除后的恢复路径（是跳回入口页还是给出提示）留到联调时按对方实现确定，不影响本 change 规格。
