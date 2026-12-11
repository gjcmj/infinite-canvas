# Proposal

## Why

本地版 infinite-canvas 没有任何身份与租户概念：数据只存在当前浏览器（IndexedDB/localforage）或当前机器的本地工作区目录，服务端仅靠「回环地址 + 同源校验」把守，一个访问者与另一个访问者完全等价。而后端平台（`ucgc.le.com/drama_forge/v1`）已经具备 `sso_tk` 登录态、团队 `group_id`、项目与画布接口，业务代码中却没有任何接入点。

因此「云端 SaaS 化」的第一步不是新写后端，而是让 Web 端先具备身份与租户入口：知道自己属于哪个团队、正在打开哪个画布项目，并且在未登录时把人送回登录页。没有这一层，后续画布读写、媒体存取、模型网关都无处落地。

## What Changes

- **新增 Web 云端运行模式并设为默认**：Web 默认以云端模式运行；与现有「浏览器模式」「本地服务模式」并存，本地浏览器模式仅在构建配置显式关闭时启用，CLI / Desktop 的行为不受影响。
- **复用同源登录态**：页面部署在 `ucgc.le.com` 下的 `/canvas` 路径，与后端 API 同源，浏览器自动携带 `sso_tk` Cookie；前端不读取、不存储、不传递 token。
- **读取入参**：从 `localStorage` 读取前置页面写入的 `groupId` 与 `projectId`，作为云端会话的团队与项目上下文；缺少任一项时不进入画布。
- **未登录统一跳转**：后端业务错误以 HTTP 200 + `data.code` 返回，识别到 `40101` 时统一跳转 `https://ucgc.le.com` 完成登录。
- **仅暴露画布页**：云端模式下只保留画布页面，主页、画布列表、创建页、提示词库等导航与入口不呈现给用户。
- **BREAKING（仅限云端模式）**：本地版的存储与模型行为在云端模式下被替换为后端接口；本地模式与 CLI / Desktop 的行为保持不变。

明确不做：账号注册与登录实现、token 的读取或存储、跨域登录态桥接、CLI / Desktop 的云端化；画布读写、媒体存取、画布内界面裁剪、模型网关与资产库作用域调整均由后续 change 承接，拆分顺序见 `docs/cloud-saas-plan.md`。

## Capabilities

### New Capabilities
- `cloud-entry`: 云端模式的入口与身份边界：运行模式识别、团队与项目上下文来源、未登录跳转、以及对用户可见的页面范围。

### Modified Capabilities

- 无。

## Impact

- 入口与启动：`apps/web/src/main.tsx`、`packages/workbench/src/startup/`（新增云端启动路径）
- 路由与导航：`apps/web/src/router.tsx`、`apps/web/src/navigation.ts`
- 服务注入：`packages/workbench/src/services/storage/runtime.ts`、`packages/workbench/src/services/api/models/runtime.ts`（新增云端实现的选择点）
- 新增云端 HTTP 客户端：项目查询、画布健康检查等只读调用的统一出入口与错误码识别
- 依赖：后端 `GET /projects`、`GET /projects/{id}`、`GET /canvas/health`（既有接口，无新增依赖）
- 不影响：CLI / Desktop 入口、本地存储结构、插件体系、e2e 既有 smoke 用例的本地路径
