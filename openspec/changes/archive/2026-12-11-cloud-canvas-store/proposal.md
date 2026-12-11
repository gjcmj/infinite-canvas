# Proposal

## Why

云端入口与只读加载已归档，但云端模式下画布写入仍会直接失败：画布存储适配器对写操作一律返回本地存储错误，用户编辑后无法上云，也无法判断内容是否已经保存。后端每次保存都是一次独立的画布 JSON 上传（同一 `canvas_id` 覆盖同一条记录），沿用本地 400ms 自动保存会把一次正常编辑拆成大量上传。

因此第 2 个 change 要补齐「保存链路 + 保存节奏 + 失败提示 + 权限边界」，让云端画布从只能看变成可以正常编辑和保存。

## What Changes

- **云端画布写入后端**：编辑后以 multipart 保存当前画布内容（节点、连线、画布名称），同一画布标识更新同一条远端记录；首次保存时创建记录。
- **首次保存后画布标识落地址栏**：不带 `canvasId` 新建的画布，在第一次保存成功后把生成的标识写入地址栏查询参数，刷新或重开回到同一画布；首次保存前不写入，避免刷新进入尚不存在的画布。
- **云端保存节奏**：停止编辑 2 秒后保存；持续编辑时最长 15 秒保存一次；同一画布同一时刻只有一个保存在途，在途期间的编辑合并到下一笔；页面隐藏或离开时触发保存，未保存时提示离开。
- **保存状态与失败提示**：顶部显示已保存 / 待保存 / 保存中 / 未保存；失败时说明原因（网络、无权限、未登录跳转）并提供重试，不静默丢弃修改。
- **非 owner 只读查看**：打开同组他人的画布时，节点内容可见、可点选查看、可缩放平移；点击节点仍打开原编辑面板，但面板为只读（输入不可编辑、模型与设置不可修改），并移除面板右下角的生成/提交按钮；不发起任何写入与保存；不显示保存、重试保存、另存为新画布入口；页面明示仅可查看。
- **多窗口覆盖策略**：同一画布在多个窗口编辑时以最后一次成功保存为准，不拦截保存、不弹内容更新提示（与项目既有「最后保存生效」约定一致）。

明确不做：媒体原件上传与换链（第 3 个 change `cloud-media-files`）、画布内与配置面板入口裁剪（第 4 个 change `cloud-canvas-surface`）、旧版本画布 JSON 文件清理、离线队列或后台续传、实时协作与冲突合并、画布删除入口（云端不暴露画布列表）。

## Capabilities

### New Capabilities

- `cloud-canvas-store`: 云端画布保存、保存节奏、首次创建远端记录、保存状态与失败提示、多窗口覆盖关系。

### Modified Capabilities

- `cloud-entry`: 新增「非 owner 只读查看」与「新建画布标识在首次保存后持久化」两个要求。

## Impact

- 云端存储适配器：`packages/workbench/src/services/cloud/storage.ts` 由只读占位改为真实保存；新增云端保存客户端模块。
- 云端启动与会话：`packages/workbench/src/startup/cloud.ts`、`packages/workbench/src/services/cloud/{canvas,session}.ts`（接管首次保存生成的画布标识、记录 owner 信息）。
- 画布状态层：`packages/workbench/src/stores/canvas/use-canvas-store.ts`（可配置保存节奏、失败原因记录）。
- 画布会话与页面：`packages/workbench/src/lib/canvas/canvas-session.ts`、`packages/workbench/src/pages/canvas/project.tsx`、`packages/workbench/src/components/canvas/canvas-node.tsx`（只读查看边界）。
- 全局提示：`packages/workbench/src/components/layout/storage-notice.tsx`、`packages/workbench/src/components/layout/builtin-canvas-leading-actions.tsx`（云端失败文案、只读状态）。
- 共享错误契约：`packages/shared/src/storage-data.ts`（新增云端保存失败码）。
- 测试：新增 `e2e/cloud-canvas-store.spec.ts` 并扩展 `playwright.config.ts` 云端分组；写用例只操作 `group_id=3`、`project_id=61`，以 `e2e-save-` 标题定位并自清理。
- 依赖：后端既有 `POST /canvases`、`DELETE /canvases/{canvas_id}`、`DELETE /files/{id}`（后两者仅用于 e2e 自清理，不新增产品入口）。
- 不影响：CLI / Desktop 启动与本地保存语义、本地浏览器模式的 400ms 自动保存、插件体系、媒体链路。
