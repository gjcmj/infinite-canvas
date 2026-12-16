# Spec Delta

## MODIFIED Requirements

### Requirement: 团队、项目与画布上下文来源

云端模式的团队与项目取自前置页面写入的本地存储键 `group_id` 与 `project_id`；画布取自地址栏查询参数 `canvasId`（可缺省）。系统 MUST NOT 把 `groupId`、`projectId` 或其它键名当作有效上下文，也不做旧键迁移或兼容。系统 MUST NOT 在画布内提供切换团队、切换项目或切换画布的入口。

#### Scenario: 上下文齐备且带画布标识
- **WHEN** 本地存储存在 `group_id`、`project_id`，且地址栏带 `canvasId`
- **THEN** 系统以该团队、该项目、该画布作为当前会话上下文

#### Scenario: 缺少团队或项目
- **WHEN** 本地存储缺少 `group_id` 或 `project_id`（即使浏览器存在 `sso_tk` Cookie）并访问画布入口
- **THEN** 系统显示明确的 403/无权限错误，提示缺少团队或项目信息且需从项目入口进入，不加载画布，也不跳转登录页

#### Scenario: 旧键不再作为上下文生效
- **WHEN** 本地存储只有 `groupId` 或 `projectId`，没有 `group_id`、`project_id`
- **THEN** 系统按缺少团队或项目处理，显示 403/无权限错误，且不跳转登录页
