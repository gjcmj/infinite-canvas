# Tasks

## 1. 网关渠道与模型清单

- [x] 1.1 在 `packages/workbench/vite.e2e.ts` 为云端联调增加 `/general` 同源代理，并在 `playwright.config.ts` 的 `cloud` project 匹配规则中加入 `cloud-model-gateway`；验证：`pnpm test:e2e` 能运行新用例文件。
- [x] 1.2 新增 `packages/workbench/src/services/cloud/models.ts`：封装 `GET /general/v1/api/models` 与 `GET /canvas/health?group_id=` 的 envelope 请求、网关模型清单类型、音频过滤与去重；验证：真实登录态用例读到非空清单且不含 `audio`。
- [x] 1.3 新增 `packages/workbench/src/services/channels/cloud.ts`：固定 `cloud-gateway` / `cloud-team` 标识的合成渠道，`load` 返回网关清单，`save` 拒绝写入；验证：云端用例启动后渠道页只显示一个系统网关。
- [x] 1.4 改造 `packages/workbench/src/startup/cloud.ts` 与 `stores/use-config-store.ts`：云端启动加载网关清单替代 `loadChannelConfig`，`getModelConfigIssue` 与 `resolveModelRequestConfig` 增加云端分支，不要求地址、密钥与脚本；验证：云端生成用例能直接提交，本地用例仍按原渠道流程保存。
- [x] 1.5 改造配置面板：新增 `components/layout/config-cloud-gateway.tsx` 并在云端渠道页替换本地渠道管理，展示网关、团队名称、余额与按能力分组的模型清单，隐藏新增/删除渠道与分组、密钥、地址、列表格式、赞助商与拉取入口，清单失败时显示重试；验证：`e2e/cloud-model-gateway.spec.ts` 的只读布局与失败重试用例通过。
- [x] 1.6 新增 `e2e/cloud-model-gateway.spec.ts` 的清单与余额用例：真实登录态打开云端渠道页，断言只读布局、模型选项目录、真实模型数量与团队余额；校验失败与重试用路由拦截构造；验证：4 条相关云端用例通过，截图留在 `test-results/`。

## 2. 网关生成链路

- [x] 2.1 新增 `packages/workbench/src/services/api/models/cloud.ts` 的文本分支：映射 `instructions` / `input` / `reasoning.effort`，把完整响应一次性推给 `onEvent`；验证：云端文本节点提交真实网关请求。
- [x] 2.2 在 `components/canvas/canvas-node-prompt-panel.tsx` 对云端文本模式隐藏 `CanvasNodeReferenceBar`（悬浮面板与放大编辑弹窗均隐藏），并把 `canUseReferences` 视为 `false`；验证：云端文本节点两个入口都不出现「参考内容」。
- [x] 2.3 实现同一适配器的图片分支：提交模型、提示词、尺寸、参考素材与 `count`，逐张下载预签名地址为 data URL；验证：云端图片节点请求体含 `group_id`、`project_id`、`model` 与提示词。
- [x] 2.4 实现视频提交与查询分支：`content` 使用参考角色，`duration` / `resolution` / `ratio` 适配，状态映射 `queued` / `running` / `succeeded` / `failed`；验证：视频提交体含文本与 `reference_image`，不发送首尾帧、生成音频与水印参数。
- [x] 2.5 实现网关错误映射（`401` 跳登录、`429` 余额不足、`403` / `400` / `503` 展示上游说明、同步请求不重试），并在 `startup/cloud.ts` 注入云端模型适配器；验证：路由构造 `429` 与 `503`，节点分别显示余额不足与上游错误说明。
- [x] 2.6 云端视频设置隐藏首尾帧模式并强制参考模式；验证：云端视频节点设置不出现「首尾帧模式」，按钮显示「全能参考模式」。
- [x] 2.7 在 `e2e/cloud-model-gateway.spec.ts` 增加生成用例：断言云端文本节点没有参考内容入口，真实网关提交一条非法模型的文本请求以验证鉴权、请求路径与错误原文，图片与视频提交用路由拦截断言请求体；验证：该文件 5 条云端用例全部通过。
- [x] 2.8 在 `CHANGELOG.md` 的 `Unreleased` 追加一条 `[调整]` 记录；验证：条目位于 `Unreleased` 且为单行中文归纳，不混入本地版描述。

## 3. 验收与交接

- [x] 3.1 运行 `openspec validate cloud-model-gateway --strict`；验证：无 error 与 warning。
- [x] 3.2 运行 `pnpm test:e2e`，保留原始输出与 `test-results/` 证据；验证：37 条用例全部通过。
- [x] 3.3 核对测试数据清理：`GET /canvases?project_id=61` 无本次 `e2e-` 前缀残留，`GET /files?store_name=e2e-&pageSize=200` 无本次上传文件；验证：两个接口均返回空列表。
- [x] 3.4 逐项勾选 `tasks.md` 并按阶段提交 git；验证：实现提交 `e95ac57`，提交只含本 change 涉及文件。
- [x] 3.5 填写本文末尾「## 未验证事项」，把未完成或未自动验证的内容与原因逐条写入；验证：该节存在且与聊天回报一致。

## 8. 后端修复后的真实复测（未完成）

- [x] 8.1 文本与图片真实成功路径已跑通：curl 文本 200（113s）、图片 200（38.7s）；前端 e2e「真实网关文本生成成功并写回画布」(46.7s)、「真实网关图片生成成功并写回画布」(27.1s) 均通过。图片默认模型 `Doubao-Seedream-5.0-lite` 上游 `InvalidEndpoint.ClosedEndpoint`，后端已从清单移除，默认模型现为 `Doubao-seedream-5.0-pro`。
- [ ] 8.2 视频成功路径复核：**失败**。真实提交返回 200 `queued`，但 420 秒内节点 `metadata.storageKey` 始终为空，页面显示「无法核实视频任务原来使用的连接」。根因：`web-video-task.ts:93` 依赖 `storage.canvasVideoConnection`，云端 `createCloudStorage` 未实现该方法，返回空后在第 102 行抛 `MODEL_VIDEO_CONNECTION_UNVERIFIED`，轮询从未启动。需在云端 StorageAdapter 补实现（云端单一网关，连接指纹可返回稳定值）后复测。

## Workflow follow-up

- 用户审阅通过后进入实现；本 change 不执行 `openspec archive`、不更新 `docs/cloud-saas-plan.md` 状态表，留给主对话。
- 归档前由主对话独立重跑 `pnpm test:e2e` 并核对规格。

## 未验证事项

- 真实图片生成成功路径未执行：预签名地址下载、COS CORS、写入既有云端媒体流程只做了请求体与错误映射断言；未真实出图、未验证批量张数。
- 真实视频生成成功路径未执行：只验证提交请求体与提交失败提示；`queued` / `running` / `succeeded` 轮询、`content.video_url` 读取、真实出片与刷新后续查均未验证。
- 真实文本生成成功路径未执行：用真实网关的非法模型请求验证了鉴权、请求路径与错误原文，未验证 200 响应文本写回画布。
- 真实扣费与余额变化未验证：余额读取为真实接口，生成后的余额刷新与扣费结果未测。
- 网关端点自身返回 401 的登录跳转未单独自动化；项目接口 401 跳转沿用既有 `cloud-entry` 用例。
- 本地模式文本节点保留参考内容未单独自动化；云端用例只覆盖隐藏分支，本地组未新增文本节点参考内容用例。
- 云端生成后的余额不会自动刷新，需要重新打开渠道页；这是当前实现的已知表现，未列入自动化。
