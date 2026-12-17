# 云端新建画布流程

> 用于排查云端新建画布链路的问题。相关规格：`openspec/specs/cloud-entry/spec.md`、`openspec/specs/cloud-canvas-store/spec.md`。

## 入口约定

- localStorage 只保存团队与项目：`group_id`、`project_id`（正整数字符串），**不保存画布 id**。
- 画布 id 只通过地址栏查询参数 `canvasId` 传入；没有 `canvasId` 即为新建画布。
- URL 路径 `/canvas/{projectId}` 里的 `:id` 是**项目 id**，不是画布 id。
- 登录态 `sso_tk` 由同源 Cookie 自动携带，前端不读取、不存储、不主动追加。

## 1. 进入入口

示例入口：

```text
https://ucgc.le.com/canvas
```

启动链路：

1. `startCloud()`（`packages/workbench/src/startup/cloud.ts`）调用 `readCloudSession(location.search)`（`packages/workbench/src/services/cloud/context.ts`）：
   - 从 localStorage 读取 `group_id`、`project_id`；缺失时在入口错误页显示无权限卡片。
   - 从 `location.search` 读取 `canvasId`；没有则为 `null`（超过 64 字符会报 `INVALID_CANVAS_ID`）。
2. `assertCanvasProject()` 请求 `GET /projects/{project_id}`，要求 `projectKind === 2`（画布项目）。
3. `loadCloudCanvas()`（`packages/workbench/src/services/cloud/canvas.ts`）按 `canvasId` 分流：
   - **没有 `canvasId`（新建）**：在内存中用 `nanoid()` 生成新的 `canvasId`；用空白文档启动，`document.id` 为 `String(projectId)`；不调用任何写接口。
   - **带 `canvasId`（打开已有）**：分页请求 `GET /canvases?project_id={projectId}&page=N&pageSize=200`，按 `canvasId` 找记录；找不到报 `CANVAS_NOT_FOUND`；再请求记录的 `jsonUrl` 拉取并校验画布 JSON，失败报 `CANVAS_UNREADABLE`。
4. `setCloudSession()` 保存会话；`createCloudStorage({ projectId, canvasId, document, adoptCanvasId: session.canvasId === null, isOwner })`（`packages/workbench/src/services/cloud/storage.ts`）初始化云端存储适配器，画布文档在适配器内按项目 id 映射成单个文档。
5. 路由（`apps/web/src/router.tsx`）：云端模式将 `/canvas` 等非 `/canvas/:id` 路径重定向到 `/canvas/{projectId}`，并保留原 query 参数。

## 2. 首次保存

用户编辑画布后，画布状态层按云端保存策略触发保存（空闲约 2 秒；持续编辑最长 15 秒保底一次）。

`saveCloudCanvas()`（`packages/workbench/src/services/cloud/save.ts`）发起：

```http
POST /drama_forge/v1/canvases
Content-Type: multipart/form-data
```

| 表单字段 | 值 |
| --- | --- |
| `project_id` | 当前项目 id |
| `canvas_id` | 当前 `canvasId`：新建画布为 `nanoid()` 生成值，已有画布为 URL 传入值 |
| `title` | 画布标题（保存前截断到 255 字符） |
| `file` | 画布 JSON 文件（`canvas.json`） |

后端按 `project_id + canvas_id` 写入或更新记录；首次保存才会创建远端画布记录，画布对象键为 `canvas/<project_id>/<canvas_id>.json`。

保存结果由 `saveCloudCanvas` 返回 `{ canvasId, jsonFileId, isOwner }`；失败时按错误码转换为存储错误：`40101` 未登录、`40102` 无权限、`40046` 非创建者、`40006`/`40049` 被拒绝、其余为云端不可用。

## 3. 保存成功后写回地址栏

在 `createCloudStorage()` 的 `projects.setItem()` 中（`packages/workbench/src/services/cloud/storage.ts`）：

1. 调用 `saveCloudCanvas(projectId, currentCanvasId, document)`；
2. 更新 `current` 与 `currentCanvasId = saved.canvasId`；
3. 仅新画布首次保存成功时（`adoptCanvasId && !adopted`），调用 `adoptCloudCanvasId(saved.canvasId)`（`packages/workbench/src/services/cloud/session.ts`）；
4. `adoptCloudCanvasId()` 用 `history.replaceState` 把 `canvasId` 写入当前地址的 query 参数，路径不变，并同步更新内存中的会话。

例如首次保存成功后：

```text
https://ucgc.le.com/canvas/61
→ https://ucgc.le.com/canvas/61?canvasId=<生成的 id>
```

之后刷新或打开该地址会带 `canvasId`，进入“打开已有画布”流程。

## 4. 嵌入项目管理工作台

公司项目管理工作台（如 `/canvas-project/62/canvasList`）的「新建画布」会跳到 `/infinite-canvas`，该路由用同源 iframe 加载画布应用 `/canvas`。因此浏览器外层地址栏显示的是 `https://ucgc.le.com/infinite-canvas`，不是画布应用自己的地址。

首次保存成功后，画布应用除更新 iframe 自身的地址外，还会把 `canvasId` 写入同源外层页面地址栏的查询参数（保持外层路径和其它参数不变）：

```text
https://ucgc.le.com/infinite-canvas
→ https://ucgc.le.com/infinite-canvas?canvasId=<生成的 id>
```

项目管理工作台的 iframe 读取外层 `canvasId` 并传给画布应用，因此刷新外层地址会重新打开同一画布。跨域嵌入时无法访问外层地址，只更新 iframe 自身地址。

## 关键点

- 新画布 id 由前端 `nanoid()` 生成，不是后端创建后返回。
- 首次保存之前新画布 id 只在内存中：不在 localStorage、不在 URL；首次保存前刷新会重新生成新的 id（按设计不保留未保存的新画布，也不创建远端记录）。
- 新建画布首次保存前右上角显示「未保存」，首次保存成功后变为「已保存」并写回 `canvasId`。
- 经项目管理工作台进入时画布运行在同源 iframe 中；保存成功后浏览器外层地址栏也会写入 `canvasId`，用于刷新外层页面回到同一画布。
- localStorage 只有 `group_id`、`project_id`，没有画布 id。
- URL 查询参数名是 `canvasId`（驼峰）；提交给后端的表单字段名是 `canvas_id`（下划线）；画布列表接口与保存接口返回的字段是 `canvasId`（驼峰）。
- URL 路径里的 `:id` 是 `projectId`，不是 `canvasId`。

## 相关文件

| 文件 | 作用 |
| --- | --- |
| `apps/web/src/router.tsx` | 云端路由：`/canvas` 重定向到 `/canvas/{projectId}` 并保留 query |
| `packages/workbench/src/startup/cloud.ts` | 云端启动顺序：解析上下文、校验项目、读取/生成画布、注入适配器 |
| `packages/workbench/src/services/cloud/context.ts` | 读取 localStorage 与 `canvasId` query |
| `packages/workbench/src/services/cloud/canvas.ts` | 项目校验、按 id 查找已有画布、无 id 时生成新画布 |
| `packages/workbench/src/services/cloud/storage.ts` | 云端存储适配器、首次保存后采纳 canvasId |
| `packages/workbench/src/services/cloud/save.ts` | `POST /canvases` 保存与错误码映射 |
| `packages/workbench/src/services/cloud/session.ts` | 会话与 `adoptCloudCanvasId()` 地址栏写回 |
| `e2e/cloud-canvas-store.spec.ts` | 新建画布保存后刷新回到同一画布的 e2e |

## 测试方式

- 全量：`pnpm test:e2e`（云端组需要 `.env.e2e` 的 `CLOUD_SSO_TK`，测试基线 `group_id=3`、`project_id=61`）。
- 新建画布相关用例：`新建画布保存后刷新仍回到同一画布`。
- 写库测试必须带 `e2e-` 前缀并自清理画布与 JSON/媒体文件。
