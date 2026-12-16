# Tasks

## 1. 入口上下文与错误处理

- [x] 1.1 将 `packages/workbench/src/services/cloud/context.ts` 的本地存储键改为 `group_id`、`project_id`，读取逻辑只使用新键、不兼容旧键；验证：源码检索旧键不再作为应用读取键。
- [x] 1.2 修改 `apps/web/src/main.tsx` 的入口错误展示，使缺少上下文时显示明确的 403/无权限错误且不跳转登录页、不加载画布；验证：入口用例通过。

## 2. 端到端用例

- [x] 2.1 更新 `e2e/cloud-entry.spec.ts`、`cloud-canvas-store.spec.ts`、`cloud-media-files.spec.ts`、`cloud-canvas-surface.spec.ts`、`cloud-model-gateway.spec.ts`、`cloud-asset-library-scope.spec.ts` 中所有 localStorage 初始化到 `group_id`、`project_id`，包括资产库用例中途切换项目；验证：旧键初始化不再出现在 e2e。
- [x] 2.2 补充/改写入参用例：`sso_tk` 存在但缺少 `group_id`/`project_id` 时显示 403 无权限且不跳登录页、不加载画布；使用 `group_id`/`project_id` 正常进入画布；仅旧键 `groupId`/`projectId` 不再生效；验证：相关用例通过。
- [x] 2.3 运行 `pnpm test:e2e`（云端组真实联调），写库用例自清理且无本次残留；验证：`56 passed`、`1 skipped`（既有视频用例未设置 `CLOUD_REAL_VIDEO`），独立查询项目 61 无 e2e 画布/文件残留，完整原始输出见聊天回报与 `test-results/`。

## 3. 文档与交接

- [x] 3.1 同步 `docs/cloud-saas-plan.md` 中「前置页写入」的 localStorage 键为 `group_id`、`project_id`；在 `CHANGELOG.md` 的 Unreleased 追加一条记录；核对 `todo.mdx`、`pending-test.mdx` 无需更新。
- [x] 3.2 运行 `openspec validate cloud-entry-context-403 --strict`；验证：无 error 与 warning。
- [x] 3.3 提交 git，回报 commit hash、完整 e2e 输出与未验证事项；验证：提交只包含本 change 相关文件，不修改已归档 change。
- [x] 3.4 填写本文末尾「## 未验证事项」，与聊天回报一致。

## 未验证事项

- 服务器 HTTP 403 状态码未实现：本次按用户确认只做前端入口错误页的 403/无权限提示；直接访问 `/canvas` 时导航响应仍是 SPA 的 HTTP 200。
- `pnpm test:e2e` 中既有的「真实网关视频生成成功并写回画布」用例因未设置 `CLOUD_REAL_VIDEO` 跳过（1 skipped），不属于本 change 的验证范围。
- 未执行构建（`build:web` / `build:cli`），按项目约定由用户发版前执行。
- 未执行浏览器人工逐项验收，入口行为以本次 e2e 结果为唯一验收证据。
