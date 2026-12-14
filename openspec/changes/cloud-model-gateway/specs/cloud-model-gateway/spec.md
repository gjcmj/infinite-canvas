# Spec Delta

## Purpose

定义云端 SaaS 模式的模型来源与消费边界：云端只使用后端系统网关提供的模型清单与生成能力，以团队余额与网关错误呈现可用性，并让本地模式的渠道、密钥与调用脚本链路保持独立不受影响。

## ADDED Requirements

### Requirement: 云端唯一系统网关渠道

云端模式下，配置面板「渠道」页 SHALL 只呈现一个只读的系统网关渠道，展示网关名称、团队名称、团队余额与可用模型清单。系统 MUST NOT 提供新增、编辑、删除渠道或分组，也 MUST NOT 提供 API Key、服务地址、列表格式、赞助商与拉取模型列表等渠道配置入口。

#### Scenario: 云端渠道页只读
- **WHEN** 用户在云端模式打开配置面板的「渠道」页
- **THEN** 页面只显示系统网关、团队余额与模型清单，不出现新增/删除渠道、编辑分组、API Key、服务地址或拉取模型列表

#### Scenario: 云端渠道不被本地配置污染
- **WHEN** 同一浏览器此前在本地模式配置过多渠道与密钥，随后以云端模式打开页面对应页面
- **THEN** 「渠道」页只显示系统网关，不显示任何本地渠道名称、地址或密钥

### Requirement: 网关模型清单驱动模型选择

云端模式 SHALL 从 `GET /general/v1/api/models` 读取模型清单，并以该清单作为所有模型选择器的唯一来源。清单中的文本、图片与视频模型 SHALL 可按 `capability` 选择；音频模型 MUST NOT 出现在清单、渠道页或任何模型选择器中。清单加载失败时 SHALL 明确提示并提供重试，MUST NOT 回退到本地渠道或允许选择清单之外的模型。

#### Scenario: 画布模型选择只含网关模型
- **WHEN** 用户在云端画布节点面板或偏好设置中打开模型选择器
- **THEN** 可选项只来自网关清单，并按文本、图片、视频用途区分

#### Scenario: 清单不含音频模型
- **WHEN** 云端模式加载模型清单
- **THEN** 渠道页与所有模型选择器都不出现音频模型，音频相关配置入口不存在

#### Scenario: 清单加载失败
- **WHEN** `GET /general/v1/api/models` 返回错误或网络失败
- **THEN** 页面提示模型清单加载失败并提供重试，不显示任何可用模型，也不改用本地渠道

#### Scenario: 重试后恢复
- **WHEN** 用户在失败提示中触发重试且网关恢复可用
- **THEN** 模型清单重新出现，模型选择器恢复为网关清单中的模型

### Requirement: 云端模型请求经系统网关

云端模式的文本、图片与视频生成 SHALL 经后端系统网关提交：文本使用 `POST /general/v1/responses`，图片使用 `POST /general/v1/images/generations`，视频使用 `POST /general/v1/videos`。请求 SHALL 携带当前团队 `group_id`、项目 `project_id` 与所选模型名，MUST NOT 携带或要求用户 API Key、渠道地址或本地调用脚本。就绪判断 MUST 只要求所选模型存在于网关清单，MUST NOT 因缺少渠道地址、密钥或调用脚本阻止生成。

#### Scenario: 文本生成经网关
- **WHEN** 用户在云端画布触发文本生成并已选择网关文本模型
- **THEN** 页面向 `/general/v1/responses` 提交所选模型、`group_id` 与 `project_id`，并把返回文本写入画布

#### Scenario: 图片生成经网关
- **WHEN** 用户在云端画布触发图片生成并已选择网关图片模型
- **THEN** 页面向 `/general/v1/images/generations` 提交所选模型、提示词、参考素材、`group_id` 与 `project_id`，并把返回图片写入画布

#### Scenario: 视频生成经网关
- **WHEN** 用户在云端画布触发视频生成并已选择网关视频模型
- **THEN** 页面向 `/general/v1/videos` 提交任务，并通过 `GET /general/v1/videos/{video_id}` 轮询结果

#### Scenario: 不使用用户密钥与本地脚本
- **WHEN** 云端模式发起任意模型请求
- **THEN** 请求不包含用户 API Key，也不读取或执行本地渠道的调用脚本

### Requirement: 视频接口契约适配

云端视频生成 SHALL 按网关视频对象契约提交与查询：请求只使用网关支持的 `content` 文本、参考图、参考视频与参考音频角色，不发送本地 Seedance 脚本的首尾帧角色、生成音频或水印参数。提交成功 SHALL 以返回的 `video_*` 标识轮询；`queued`、`running` 视为进行中，`succeeded` 取 `content.video_url` 作为结果，`failed` 展示网关 `error.message`。

#### Scenario: 提交后按标识轮询
- **WHEN** 云端视频任务提交成功
- **THEN** 页面保存返回的 `video_*` 标识，并持续查询同一标识直到完成或失败

#### Scenario: 进度状态映射
- **WHEN** 查询返回的状态为 `queued` 或 `running`
- **THEN** 节点保持生成中，不提前写入结果

#### Scenario: 成功取回视频地址
- **WHEN** 查询返回 `succeeded` 且带 `content.video_url`
- **THEN** 页面以该地址读取视频并进入既有画布媒体保存流程

#### Scenario: 失败展示原因
- **WHEN** 查询返回 `failed`
- **THEN** 节点显示网关返回的失败原因，不把失败状态当作成功结果

#### Scenario: 云端不提供首尾帧模式
- **WHEN** 用户在云端模式打开视频设置
- **THEN** 只提供按参考素材生成的方式，不出现首尾帧模式选项

### Requirement: 云端文本节点参考内容裁剪

云端模式下，文本节点的生成面板与放大编辑 MUST NOT 展示「参考内容」区域、参考缩略图与添加参考节点入口。文本生成 SHALL 只提交提示词文本，MUST NOT 提交参考图片、参考视频或参考音频，也 MUST NOT 因存在这些连接而阻止生成。本地浏览器模式与 CLI/Desktop SHALL 保留完整的参考内容功能。

#### Scenario: 云端文本节点没有参考内容入口
- **WHEN** 用户在云端模式打开文本节点的生成面板或放大编辑
- **THEN** 不出现「参考内容」标题、参考缩略图与添加参考节点按钮

#### Scenario: 云端文本生成只提交文字
- **WHEN** 云端文本节点已有上游图片连接并触发生成
- **THEN** 请求只携带提示词文本，不携带图片，生成照常进行

#### Scenario: 本地保留文本参考内容
- **WHEN** 用户以显式关闭云端的构建打开文本节点生成面板
- **THEN** 「参考内容」区域、缩略图与添加参考节点入口都存在且可用

### Requirement: 网关错误呈现

云端网关请求返回 HTTP `401` 或业务码 `40101` 时 SHALL 跳转登录页；返回 `429 insufficient_quota` 时 SHALL 明确提示余额不足；其它错误 SHALL 尽量展示后端原始说明。系统 MUST NOT 对同步生成请求自动重试。

#### Scenario: 登录态失效跳转
- **WHEN** 云端网关请求返回 HTTP `401`
- **THEN** 页面跳转到登录页，不再继续当前生成

#### Scenario: 余额不足提示
- **WHEN** 云端网关请求返回 `429 insufficient_quota`
- **THEN** 页面提示余额不足，节点不进入成功状态

#### Scenario: 同步请求不自动重试
- **WHEN** 云端文本或图片请求超时或返回服务端错误
- **THEN** 请求以失败结束并展示原因，页面不自动再次提交同一请求

#### Scenario: 无写权限提示
- **WHEN** 云端网关请求返回 `403 permission_denied`
- **THEN** 页面展示后端返回的权限说明，不跳转登录页

### Requirement: 团队余额展示

云端模式 SHALL 通过 `GET /canvas/health?group_id=` 读取并展示当前团队名称与余额，余额在打开「渠道」页时可见。余额读取失败时 SHALL 显示不可用状态，MUST NOT 阻止画布编辑、模型清单加载或生成请求。

#### Scenario: 渠道页显示团队与余额
- **WHEN** 用户在云端模式打开「渠道」页且余额接口可用
- **THEN** 页面显示该团队的名称与余额数值

#### Scenario: 余额读取失败不阻塞
- **WHEN** 余额接口返回错误或网络失败
- **THEN** 渠道页显示余额不可用，模型清单与画布生成仍可使用

### Requirement: 本地模式保持原模型链路

本地浏览器模式与 CLI/Desktop SHALL 继续使用各自的渠道、密钥、调用脚本与本地模型执行链路。本 change 的网关渠道、清单与请求替换 MUST NOT 改变本地模式的模型选择、渠道管理与生成行为。

#### Scenario: 本地渠道管理保留
- **WHEN** 用户以显式关闭云端的构建打开「渠道」页
- **THEN** 新增、编辑、删除渠道与分组、填写密钥、拉取模型与选择调用脚本都保持可用

#### Scenario: 本地生成链路不变
- **WHEN** 用户以显式关闭云端的构建发起文本、图片或视频生成
- **THEN** 请求仍按本地渠道与所选调用脚本发出，不经过系统网关
