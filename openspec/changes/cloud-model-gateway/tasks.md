# Tasks

## 1. 网关渠道与模型清单

- [ ] 1.1 在 `packages/workbench/vite.e2e.ts` 为云端联调增加 `/general` 同源代理，并在 `playwright.config.ts` 的 `cloud` project 匹配规则中加入 `cloud-model-gateway`；验证：启动 `pnpm test:e2e --list` 能看到新用例文件且配置无报错。
- [ ] 1.2 新增 `packages/workbench/src/services/cloud/models.ts`：封装 `GET /general/v1/api/models` 与 `GET /canvas/health?group_id=` 的 envelope 请求、网关模型清单类型、音频过滤与去重；验证：用真实登录态在浏览器控制台调用一次，清单非空且不含 `audio`。
- [ ] 1.3 新增 `packages/workbench/src/services/channels/cloud.ts`：固定 `cloud-gateway` / `cloud-team` 标识的合成渠道，`load` 返回网关清单，`save` 拒绝写入；验证：云端启动后 `useConfigStore` 的 `channels` 只有一个渠道，且刷新页面标识不变。
- [ ] 1.4 改造 `packages/workbench/src/startup/cloud.ts` 与 `stores/use-config-store.ts`：云端启动加载网关清单替代 `loadChannelConfig`，`getModelConfigIssue` 与 `resolveModelRequestConfig` 增加云端分支，不要求地址、密钥与脚本；验证：云端选择任一清单模型后 `getModelConfigIssue` 返回 `null`，本地模式仍按原规则报缺失。
- [ ] 1.5 改造 `components/layout/config-channels.tsx` 并新增云端只读网关面板：展示网关、团队名称、余额与按能力分组的模型清单，隐藏新增/删除渠道与分组、密钥、地址、列表格式、赞助商与拉取入口，清单失败时显示重试；验证：浅深主题下打开渠道页，云端不出现任何编辑控件，本地构建仍显示完整渠道管理。
- [ ] 1.6 新增 `e2e/cloud-model-gateway.spec.ts` 的清单与余额用例：真实登录态打开云端渠道页，断言只读布局、模型选项目录、成本较低的网关调用路径与团队余额；校验失败与重试用路由拦截构造；验证：`pnpm test:e2e --project=cloud e2e/cloud-model-gateway.spec.ts` 通过，截图留在 `test-results/`。

## 2. 网关生成链路

- [ ] 2.1 新增 `packages/workbench/src/services/api/models/cloud.ts` 的文本分支：映射 `instructions` / `input` / `reasoning.effort`，把完整响应一次性推给 `onEvent`，消息中的图片部分直接丢弃；验证：云端文本节点生成写入返回文本，上游连接图片时请求仍只含文字。
- [ ] 2.2 在 `components/canvas/canvas-node-prompt-panel.tsx` 对云端文本模式隐藏 `CanvasNodeReferenceBar`（悬浮面板与放大编辑弹窗均隐藏），并把 `canUseReferences` 视为 `false`；验证：云端文本节点两个入口都不出现「参考内容」，本地构建仍显示。
- [ ] 2.3 实现同一适配器的图片分支：提交模型、提示词、尺寸、参考素材与 `count`，逐张下载预签名地址为 data URL；验证：云端图片节点请求体含 `group_id`、`project_id`、`model` 与 `image`，结果进入既有媒体上传流程。
- [ ] 2.4 实现视频提交与查询分支：`content` 使用参考角色，`duration` / `resolution` / `ratio` 适配，状态映射 `queued` / `running` / `succeeded` / `failed`；验证：提交返回 `video_*` 并写入画布任务，轮询完成后节点得到视频。
- [ ] 2.5 实现网关错误映射（`401` 跳登录、`429` 余额不足、`403` / `400` / `503` 展示上游说明、同步请求不重试），并在 `startup/cloud.ts` 注入云端模型适配器；验证：路由构造 `429` 与 `503`，节点分别显示余额不足与上游错误说明。
- [ ] 2.6 云端视频设置隐藏首尾帧模式并强制参考模式；验证：云端视频节点设置只有「全能参考模式」，本地构建仍有两个模式。
- [ ] 2.7 在 `e2e/cloud-model-gateway.spec.ts` 增加生成用例：断言云端文本节点没有参考内容入口，真实网关提交一条非法模型的文本请求以验证鉴权、请求路径与错误原文，图片与视频提交用路由拦截断言请求体；验证：同一文件云端用例全部通过，失败提示含后端原文。
- [ ] 2.8 在 `CHANGELOG.md` 的 `Unreleased` 追加一条 `[调整]` 记录；验证：条目位于 `Unreleased` 且为单行中文归纳，不混入本地版描述。

## 3. 验收与交接

- [ ] 3.1 运行 `openspec validate cloud-model-gateway --strict`；验证：无 error 与 warning。
- [ ] 3.2 运行 `pnpm test:e2e`，保留原始输出与 `test-results/` 证据；验证：本地组与云端组全部通过，失败项必须修复或登记。
- [ ] 3.3 核对测试数据清理：`GET /canvases?project_id=61` 无本次 `e2e-` 前缀残留，`GET /files?store_name=e2e-&pageSize=200` 无本次上传文件；验证：两个接口返回的列表为空或只剩非本次历史数据。
- [ ] 3.4 逐项勾选 `tasks.md` 并按阶段提交 git；验证：`git status` 干净、提交只含本 change 涉及文件，回报 commit hash。
- [ ] 3.5 填写本文末尾「## 未验证事项」，把未完成或未自动验证的内容与原因逐条写入；验证：该节存在且与聊天回报一致。

## Workflow follow-up

- 用户审阅通过后进入实现；本 change 不执行 `openspec archive`、不更新 `docs/cloud-saas-plan.md` 状态表，留给主对话。
- 归档前由主对话独立重跑 `pnpm test:e2e` 并核对规格。

## 未验证事项

实现与联调完成后填写；没有未验证项时写「无」。
