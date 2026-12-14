# Proposal

## Why

云端模式目前仍沿用浏览器本地渠道实现：模型选择依赖用户自己填写的渠道、服务地址与 API Key，而云端页面既没有这些配置入口，也不应让用户自带密钥。后端已提供系统模型网关（模型清单、文本、图片、视频）与组余额接口，本期把它接成云端唯一模型来源，避免云端用户面对一份空渠道列表而无法生成。

## What Changes

- 云端「渠道」页收敛为**唯一只读系统网关**：不再新增、编辑、删除渠道或分组，不显示赞助商、API Key、服务地址与模型拉取入口；展示系统网关身份、模型清单（文本/图片/视频）与团队余额。
- 云端模型选择由 `GET /general/v1/api/models` 的网关清单驱动：启动时加载一次，画布节点、偏好设置等所有模型选择器只提供清单内的模型，按 `capability` 分组；**清单不含音频模型**，渠道页与偏好设置中的音频模型配置一并清除。
- 云端模型请求改走后端网关：文本走 `POST /general/v1/responses`，图片走 `POST /general/v1/images/generations`，视频走 `POST /general/v1/videos` 与 `GET /general/v1/videos/{video_id}`；请求只带模型名、`group_id`、`project_id` 与画布参数，**不使用、不保存用户密钥**。
- 云端文本节点裁剪参考内容：文本节点的生成面板与放大编辑 MUST NOT 再出现「参考内容」区域、参考缩略图与添加参考节点入口；文本生成只提交提示词文本。项目未上线，云端不存在含参考内容的旧文本节点，因此不做旧数据兼容或素材兜底。本地模式保留参考内容功能。
- 视频接口按 OpenAI 视频对象契约适配：提交后立即拿到 `video_*` 标识，轮询 `queued`/`running`/`succeeded`/`failed`，成功时取 `content.video_url`；不再复用本地 Seedance 脚本的 `first_frame`/`last_frame` 与生成音频、水印参数。
- 网关错误按统一约定呈现：`401`/`40101` 走登录跳转；`429 insufficient_quota` 明确提示余额不足；`403 permission_denied`、`503 server_error` 与 `400` 参数错误尽量展示上游原始说明，不自动重试同步请求。
- 本地浏览器模式与 CLI/Desktop 的渠道、模型选择、调用脚本与生成链保持不变。

## Capabilities

### New Capabilities

- `cloud-model-gateway`: 云端唯一的系统模型网关渠道、网关清单驱动的模型选择、经网关的文本/图片/视频调用、文本节点参考内容裁剪与余额展示。

### Modified Capabilities

无。`cloud-canvas-surface` 已把「渠道」页签保留给本 change，本 change 只改变渠道页在云端的内容，不修改该 capability 的 requirement。

## Impact

- 代码：`packages/workbench/src/startup/cloud.ts`、新增 `services/channels/cloud.ts` 与 `services/api/models/cloud.ts`、`services/cloud/`（网关请求与余额）、`stores/use-config-store.ts`（云端就绪判断与默认模型）、`components/layout/config-channels.tsx`（云端分支）与新增只读网关面板。
- 接口：新增依赖 `GET /general/v1/api/models`、`POST /general/v1/responses`、`POST /general/v1/images/generations`、`POST /general/v1/videos`、`GET /general/v1/videos/{video_id}`，复用 `GET /canvas/health?group_id=`。
- 测试：云端 e2e 需把 `/general` 加入同源代理并把新用例纳入 `cloud` project；模型清单与余额为真实链路，生成提交的真实性用真实后端校验（见 design 的联调取舍）。
- 文档：`CHANGELOG.md` 记一条云端模型网关调整；`docs/cloud-saas-plan.md` 状态由主对话更新，本 change 不改规划文档。
- 约束：模型、余额与生成结果都来自后端，前端不缓存模型清单到本地长期存储；视频任务续查依赖稳定网关标识与既有画布任务证明，不新增强制迁移。
