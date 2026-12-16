# Proposal

## Why

一期发布后发现两个入口问题：前置页面写入的 `group_id`、`project_id` 没有被画布读取，正常从项目入口进入反而会被判定为缺少上下文；直接访问 `/canvas` 且缺少团队或项目时，页面只提示「缺少团队或项目信息」，没有给出明确的 403 无权限错误。项目未上线，不需要兼容旧的 `groupId`、`projectId` 键。

## What Changes

- **BREAKING** 云端入口改用本地存储键 `group_id`、`project_id` 读取团队与项目，不再读取 `groupId`、`projectId`，不做旧键迁移或兼容。
- 缺少 `group_id` 或 `project_id` 时，入口错误页显示明确的 403/无权限错误，不加载画布，也不跳转登录页；即使浏览器存在 `sso_tk` Cookie 也按同一规则处理。
- 更新云端 e2e 中所有 localStorage 上下文初始化，并补充新键正常进入、缺上下文 403、旧键不再生效的用例。
- 同步 `docs/cloud-saas-plan.md` 中「前置页写入」的 localStorage 键说明。

明确不做：不修改已归档 change 的历史文档；不实现服务器 HTTP 403 状态码（本次只做前端入口错误页）；不迁移或兼容旧键数据。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `cloud-entry`：团队、项目与画布上下文来源改用 `group_id`、`project_id`；缺少上下文时显示 403/无权限错误且不跳转登录页。

## Impact

- 代码：`packages/workbench/src/services/cloud/context.ts`、`apps/web/src/main.tsx`。
- 测试：`e2e/cloud-entry.spec.ts` 及另外五个云端用例中的 localStorage 初始化。
- 文档：`docs/cloud-saas-plan.md`、`CHANGELOG.md`；新增本 change 的 OpenSpec 文档。
- 接口：无后端接口变更，也不改变后端对登录态与权限的判定。
