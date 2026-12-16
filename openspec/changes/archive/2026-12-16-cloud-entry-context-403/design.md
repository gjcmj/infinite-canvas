# Design

## Context

- 一期云端入口由 `readCloudSession` 从 localStorage 读取团队与项目，当前键名仍是 `groupId`、`projectId`；前置页面按 `docs/cloud-saas-plan.md` 的约定写入 `group_id`、`project_id`，导致正常入口被判定为缺少上下文。
- `startCloud` 在发起任何云端请求前先调用 `readCloudSession`；缺少上下文时抛出 `CloudEntryError("MISSING_CONTEXT")`，由 `apps/web/src/main.tsx` 的入口错误页展示。该路径不经过未登录跳转逻辑。
- 用户已确认本次 403 采用前端入口错误页显示明确的 403/无权限提示，不要求服务器返回 HTTP 403；若后续要求服务端 HTTP 状态码需另行确认。

## Decisions

### D1 直接切换到新键，不保留旧键兼容

`cloudContextKeys` 的本地存储键改为 `group_id`、`project_id`，读取时只查这两个键。项目未上线，按既有约定不做旧键迁移、回退或兼容。

### D2 缺少上下文在前端入口错误页显示 403/无权限

`MISSING_CONTEXT` 的提示改为包含「403」「无权限」以及缺少团队或项目信息、需从项目入口进入的说明。该错误在画布加载和所有云端请求之前抛出，因此不会加载画布、不会发起请求，也不会跳转登录页；`sso_tk` Cookie 是否存在不影响这一处理。

### D3 用例覆盖

- 真实登录态使用 `group_id=3`、`project_id=61` 正常进入画布。
- 带 `sso_tk` Cookie 但缺少 `group_id`/`project_id` 访问 `/canvas`，断言 403/无权限、停留画布地址、无云端请求、不加载画布。
- 仅写旧键 `groupId`/`projectId` 时按缺少上下文处理，断言旧键不再生效。
- 六个云端 e2e 文件的 localStorage 初始化全部切到新键；资产库跨项目用例中途改写 `project_id` 后刷新，仍按新分区读取。

## Risks / Trade-offs

- [旧键失效] 依赖 `groupId`、`projectId` 的页面或脚本将无法进入云端画布。→ 项目未上线，且用户明确要求不兼容旧键。
- [不是 HTTP 403] 浏览器看到的是前端错误页上的 403 文案，HTTP 导航本身仍为 200。→ 已按用户确认的范围实现；如需要真实 HTTP 状态码应先停下确认。

## Migration Plan

无数据迁移、无后端变更。前置页面与画布统一使用 `group_id`、`project_id`，旧键数据留在浏览器中但不读取。

## Open Questions

无。
