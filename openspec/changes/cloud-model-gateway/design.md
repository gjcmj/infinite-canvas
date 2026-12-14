# Design

## Context

云端启动入口 `packages/workbench/src/startup/cloud.ts` 目前和本地浏览器模式一样注入浏览器渠道与浏览器模型执行器，并从 localforage 读取本地渠道。配置层以 `ModelChannel` / `ModelGroup` / `ChannelModel` 组织模型：模型选择值使用 `groupId::model` 编码，生成前由 `getModelConfigIssue` 校验渠道地址、密钥与调用脚本，图片/视频/文本服务再经 `ModelAdapter` 执行。

后端网关与既有云接口的响应格式不同：模型清单与 `GET /canvas/health` 使用 `{ code, msg, data }`；`/general/v1/responses`、`/general/v1/images/generations`、`/general/v1/videos` 使用 OpenAI 风格成功对象，错误统一为 `{ error: { message, type, param, code } }` 并配真实 HTTP 状态码。云端媒体已由 `cloud-media-files` 落到对象键，网关参考素材接受 COS Key 或公网 URL，生成结果返回预签名地址。

约束：页面与后端同源（生产为 `ucgc.le.com`），云端不读取、不保存用户密钥；云端隐藏 Agent 与内置聊天，文本只用于单轮画布生成。详见 `proposal.md` 与 `specs/cloud-model-gateway/spec.md`。

## Goals / Non-Goals

**Goals:**
- 用一份合成渠道把网关模型接入现有选择器、默认模型、生成记录与视频任务身份，不重写选择器。
- 让云端请求路径、就绪判断与错误映射集中在云端适配层，本地分支保持原样。

**Non-Goals:**
- 不新增模型服务商、不实现计费或余额充值入口。
- 不在云端恢复 Agent、聊天或多轮文本；不为网关补齐图片输入的文本能力。
- 不改本地 Seedance 等调用脚本，不做本地渠道数据迁移。

## Decisions

### 1. 云端用单一合成渠道接入现有配置模型

新增 `services/channels/cloud.ts`：`load()` 请求 `GET /general/v1/api/models`，返回唯一渠道 `{ id: "cloud-gateway", name: "系统网关", baseUrl: "/general/v1", groups: [{ id: "cloud-team", name: "平台模型", apiKey: "", models }] }`；`save()` 直接拒绝写入，`listModels()` 返回已加载清单。模型只保留 `text` / `image` / `video`，按名称去重，`audio` 一律丢弃。

渠道与分组使用**固定标识**：视频任务指纹与画布任务证明会写入渠道/分组标识，固定值保证刷新后继续查询同一任务。启动时不再调用读取 localforage 的 `loadChannelConfig()`，改为加载云端渠道并把结果写入 `useConfigStore`；合成渠道只存在内存，`persist` 的 `partialize` 已剥离 `channels`/`models`，不会落本地长期存储。

备选方案是新增独立的 `cloudModels` 状态并改写所有选择器与生成记录，代价更高且容易漏改；合成渠道可复用 `selectableModelsByCapability`、`findGroupModel`、默认模型与 `modelOptionLabel`。

### 2. 就绪判断与请求配置按运行模式分流

`getModelConfigIssue` 在云端只校验「所选模型存在于网关清单且 capability 匹配」，跳过渠道地址、密钥与调用脚本；`resolveModelRequestConfig` 在云端返回固定 `scriptId: "cloud-gateway"`、`script: "cloud-gateway"`、`baseUrl: "/general/v1"`、空 `apiKey` 的请求配置。`scriptId`/`script` 不执行，只用于满足画布视频任务 schema 与身份摘要的非空要求；云端 `queryVideoTask` 忽略脚本字段。

备选方案是给调用脚本模板注入 `group_id`/`project_id` 并让脚本直接请求网关，但会把云端参数与 Cookie 鉴权泄漏到本地脚本界面，且脚本选择器仍会出现在云端渠道页，违背只读网关的边界。

### 3. 云端模型适配器直接实现网关协议

新增 `services/api/models/cloud.ts`，由 `startCloud` 注入，替换浏览器模型执行器：

- 文本：取 `system` 消息为 `instructions`、最后一条用户文本为 `input`，`stream: false`；`reasoningEffort` 非 `auto` 时附带 `reasoning.effort`。响应 `output[].content[].text` 拼接后通过 `onEvent` 一次性推送完整文本。消息中的图片部分直接丢弃，只发文字，不因图片存在而失败。
- 图片：`prompt`、`model`、`size`、`image`（参考素材优先用对象键，否则用可访问 URL）；`count > 1` 时使用 `sequential_image_generation: "auto"` 与 `max_images`；逐张下载 `data[].url` 为 data URL，交回既有画布上传与裁剪流程。不使用 `quality`/`background` 等网关未声明参数。
- 视频：提交 `{ model, content, duration, resolution, ratio, group_id, project_id }`；文本一项，参考图统一 `reference_image`，参考视频 `reference_video`，参考音频 `reference_audio`；不发送首尾帧角色、`generate_audio`、`watermark`、像素尺寸。`ratio` 为 `auto` 时发 `adaptive`；分辨率 `480`/`720`/`1080` 发 `480p`/`720p`/`1080p`，其它值按 `2160` → `4k` 处理。查询 `GET /general/v1/videos/{id}`，`queued`/`running` → pending，`succeeded` → completed 并取 `content.video_url`，`failed` → failed 并带 `error.message`。
- `fetchText`（Agent 用）在云端直接报不可用；云端已无 Agent 入口。

所有网关请求共用 `services/cloud/models.ts` 的 `cloudGatewayJson`：`credentials: "include"`、`cache: "no-store"`；`401` 或 `40101` 跳登录；`429` 映射为余额不足提示；`403`、`400`、`503` 优先取 `error.message`；不自动重试同步请求。

### 4. 云端文本节点隐藏参考内容

`CanvasNodePromptPanel` 在云端且 `mode === "text"` 时不渲染 `CanvasNodeReferenceBar`，画布内浮动面板与「放大编辑」弹窗都适用；同时把 `canUseReferences` 视为 `false`，生成按钮只按提示词是否为空判断。生成侧由云端文本适配器丢弃参考图片等非文本内容，因此即使画布上仍连着图片节点，也不会把图片提交给网关，生成照常完成。本地模式的参考内容区域与添加入口完全保留。

备选方案是保留区域、点击时提示不支持，但这会让用户先看到入口再吃闭门羹；隐藏入口更符合「云端没有该能力」的定位。

### 5. 视频设置与任务身份

云端视频只保留「全能参考模式」，`VideoSettingsPanel` 在云端隐藏首尾帧选项并强制 `videoMode = "reference"`；请求侧仍以参数记录模式，避免本地行为改变。任务身份中的 `model` 使用 `cloud-team::<模型名>`，`scriptId`/`script` 用固定占位值，`videoChannelFingerprint` 因固定渠道与空 `apiKey` 在刷新后保持一致，可继续查询原任务。若旧任务来自本地渠道，云端不会误认其指纹，按既有「连接已更改」提示处理。

### 6. 只读网关页与余额

`ConfigChannels` 在云端分支渲染新的只读面板：顶部显示网关名称、团队名称与余额，下面按文本/图片/视频列出模型；不渲染新增/删除/选择渠道、分组、密钥、地址、列表格式、赞助商与拉取按钮。余额来自 `GET /canvas/health?group_id=`，启动时读取一次，打开「渠道」页时刷新；读取失败显示「余额不可用」，不影响模型清单与生成。余额按后端原始数值展示，标注「站内代币」，不臆测人民币换算。

模型清单加载失败时面板显示失败原因与「重新加载」按钮；重试前不展示任何模型，也不回退本地渠道。模型清单只在本次会话内存与配置 store 中存在。

### 7. 同源联调与 e2e

生产页面与网关同源，直接使用相对路径 `/general/v1`。云端 e2e 的 Vite 配置新增 `/general` 代理到真实后端，沿用既有 CONNECT 代理与 `ucgc.le.com` Origin，不改写 URL、不代取 COS 响应。Playwright 的 `cloud` project 匹配规则加入新用例文件。

## Risks / Trade-offs

- [文本无流式与多轮] 云端文本一次性返回完整结果，画布文本节点逐字流式体验消失；Agent 已隐藏，单轮画布生成可接受。→ 不伪造流式分片，直接一次性推送。
- [云端文本无参考内容] 网关 `input` 只接受字符串，云端文本节点隐藏参考内容后不能再引用图片或视频。→ 只提交文字并把非文本参考丢弃；后续若后端扩展多模态输入，再恢复入口与请求映射。
- [同名模型跨能力] `ChannelModel` 以名称去重；若网关同时用同名模型提供两种能力，只会保留先出现的条目。→ 去重前按名称检查冲突并在清单加载日志中记录，必要时收敛规则。
- [批量图片内存] 网关返回预签名 URL，需逐张下载为 data URL 再上传云端；批量生成会抬高瞬时内存。→ 串行下载、及时释放 Blob；不缓存 URL（有效期约 24 小时）。
- [余额滞后] 生成完成后余额不会自动刷新，打开渠道页才更新。→ 规格只要求打开渠道页可见；后续可按需在生成回执后刷新。
- [视频能力矩阵由后端校验] 前端仍允许自定义分辨率/秒数，超出网关能力会返回 `400 invalid_value`。→ 前端不复制模型矩阵，直接展示后端说明，避免两处规则漂移。
- [网关模型清单变化] 启动时快照，后端新增模型需刷新页面或触发重试。→ 渠道页提供重新加载，不在本地持久化旧清单。
- [e2e 成本] 真实图片/视频生成会产生费用与长耗时。→ 清单、余额与错误路径走真实链路；图片/视频请求契约用路由拦截断言，并在未验证台账申报未真实出图。

## Migration Plan

无数据迁移。云端不读取本地渠道，切换到云端后旧渠道仍留在浏览器本地存储，仅本地模式可见。

## Open Questions

无。
