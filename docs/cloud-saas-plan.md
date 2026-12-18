# 云端 SaaS 化规划

> 本文只记录**拆分顺序、各 change 的边界与已拍定的决策**，不承载规格与实现细节。
> 对外行为契约写在各 change 的 `specs/`；接口字段、技术决策与风险写在各自的 `design.md`。

## 一、目标与形态

把本地单机版画布改造为云端 SaaS（多用户、多租户），做到最小侵入。后端（`ucgc.le.com/drama_forge/v1`）已具备身份、团队、项目与画布能力，前端当前**零接入**，因此改造重心在 Web 端。

| 决策 | 结论 |
| --- | --- |
| 产品形态 | **Web 默认云端**；CLI / Desktop 保持本地不动，双线并存 |
| 本地模式 | 构建期开关显式关闭云端后才回到浏览器本地模式 |
| 插件链路 | 一期不碰；代价是插件不跟随账号 |
| 身份来源 | 复用后端 `sso_tk`，同源 Cookie 自动携带，前端不读取、不存储、不传递 token |
| 实时协作 | 一期不做；后端当前语义是 owner 独占写、同组成员只读 |
| 账号与计费 | 不做，全部复用后端 |
| 本地数据迁移 | 不做（项目未上线，无兼容旧数据的必要） |
| 可见页面 | 云端只暴露画布页 |

## 二、change 拆分与顺序

一次只做一个，前一个归档后再开下一个。

| 序 | change | 状态 | 交付 |
| --- | --- | --- | --- |
| 1 | `cloud-auth-identity` | 已归档 | 云端入口、上下文、只读加载、可见范围 |
| 2 | `cloud-canvas-store` | 已归档 | 画布保存、保存节奏、失败提示、非创建者只读 |
| 3 | `cloud-media-files` | 已归档 | 媒体上传与对象键、按需换链、本地缓存 |
| 4 | `cloud-canvas-surface` | 已归档 | 画布内与配置面板裁剪、音频节点不可用、只读插件面板 |
| 5 | `cloud-model-gateway` | 已归档 | 网关渠道、模型清单、余额、三类生成真实通过 |
| 6 | `cloud-asset-library-scope` | 已归档 | 资产库按项目分组 |
| 7 | `cloud-entry-context-403` | 已归档 | 入口上下文键改为 `group_id`/`project_id`，缺少上下文显示 403 无权限 |

### 1. `cloud-auth-identity`（已归档）

- 归档：`openspec/changes/archive/2026-12-11-cloud-auth-identity`（主 specs 已新增 `cloud-entry`）
- 范围：云端模式默认识别、团队/项目/画布上下文来源、**打开已有画布的只读加载**、未登录跳转、可见页面范围
- 不包含：画布保存与写入、媒体、界面裁剪、模型网关
- 依赖：后端 `GET /projects`、`GET /projects/{id}`、`GET /canvas/health`、`GET /canvases`
- 理由：前置页「项目管理」会携带 `canvasId` 直接进入已有画布，若只做空占位会让用户误以为内容丢失，因此读取必须与入口同批交付

### 2. `cloud-canvas-store`（已归档）

- 归档：`openspec/changes/archive/2026-12-11-cloud-canvas-store`（主 specs 新增 `cloud-canvas-store`，`cloud-entry` 扩至 9 条 requirement）
- 范围：画布保存与保存节奏、首次保存时创建远端画布记录、冲突与失败提示、非创建者只读查看
- 不包含：媒体原件、界面裁剪
- 依赖：`POST /canvases`、`DELETE /canvases/{canvas_id}`
- 必须注意：后端每次保存即一次独立上传，因此不能沿用本地的高频自动保存

### 3. `cloud-media-files`（已归档）

- 归档：`openspec/changes/archive/2026-12-12-cloud-media-files`（主 specs 新增 `cloud-media-files`，6 条 requirement）
- 范围：媒体上传到后端并由节点保存对象键；按需批量换取访问地址；本地缓存二进制本体
- 不包含：预签名地址的持久化（地址有时效，只能按需申请）
- 依赖：`POST /files/upload`、`POST /files/urls`

### 4. `cloud-canvas-surface`（已归档）

- 归档：`openspec/changes/archive/2026-12-14-cloud-canvas-surface`（主 specs 新增 `cloud-canvas-surface` 9 条 requirement，`cloud-entry` 修改 1 条）
- 范围：画布内入口裁剪（隐藏「主页」「我的画布」「导出当前画布」与右上角 Agent）、配置面板页签裁剪、音频节点不可建立
- 不包含：功能删除；本地版仍需完整保留
- 依赖：无后端依赖
- **已定的处置清单**（云端模式生效，只隐藏入口不改代码）：
  - 画布左上角菜单：`builtin:home`（主页）、`builtin:projects`（我的画布）、`builtin:export`（导出当前画布）隐藏
  - 右上角：`builtin:agent`（Agent）隐藏，连带 Agent 面板与内置聊天入口
  - 配置面板云端只保留 3 个页签：**渠道**（本 change 先不做，留给第 5 个 change 改为只读网关）、**外观**（保留）、**偏好设置**（保留，但删除「默认音频模型」一项）
  - 配置面板隐藏：`builtin:external-agent`（Agent配置）、`builtin:plugins`（插件）、`builtin:local-proxy`（本地代理）、`builtin:object-storage`（对象存储）、`builtin:prompt-sources`（提示词来源）、`builtin:local-storage`（本地存储）
  - 配置面板底部「导入配置 / 导出配置」隐藏（含密钥，云端无此概念）
  - **插件面板同步只读**：第 3 个 change 显式留下的缺口——只读画布下第三方插件面板的编辑控件与提交按钮必须禁用或隐藏，避免「点了没反应」
  - 音频节点在云端**完全不存在**：所有新增路径（创建菜单、上传/拖入/替换、素材库插入、复制/粘贴、插件命令、Agent/MCP）统一拒绝，文档操作层兜底；**不写旧节点渲染兼容、不做迁移或清理兜底**——项目未上线，云端不存在含音频节点的画布
  - 页签与入口的隐藏必须可回退：本地模式保持完整能力，不删除任何功能代码

### 5. `cloud-model-gateway`（已归档·经返工复测）

- 归档：`openspec/changes/archive/2026-12-14-cloud-model-gateway`（主 specs 新增 8 条 requirement）
- 过程：曾误归档 → 撤销 → 后端修复网关代理时长（600s）→ 补验文本/图片真实生成 → 发现并修复云端视频轮询缺失（`canvasVideoConnection`）→ 视频真实通过 → 归档
- 范围：渠道收敛为唯一系统网关、以网关模型清单驱动所有模型选择、余额展示、视频接口契约适配；**第 4 个 change 留给本 change 的边界项：渠道页里的音频模型配置随网关收敛一并清除**
- 不包含：新增模型服务商、自建计费
- 依赖：`GET /general/v1/api/models`、`/general/v1/responses`、`/general/v1/images/generations`、`/general/v1/videos`、`GET /canvas/health`
- **前置（开工前先改 AGENTS.md 的三条系统行为描述）**——按「只写长期约定、系统行为以 spec 为准」的规则，这三条已过时，且本 change 会直接踩到，必须在 propose 之前改掉：
  1. 「浏览器本地模式的模型密钥在浏览器，由浏览器直接请求模型服务」→ 改为分模式：云端经后端网关、不使用用户密钥；浏览器本地模式与本地服务模式保持原描述。
  2. 「内置聊天……浏览器本地模式直连模型」→ 补齐云端不提供内置聊天与 Agent 入口（第 4 个 change 已隐藏），该条只适用于本地模式。
  3. 「画布聊天记录……Web 使用浏览器 localforage」→ 限定为本地模式；云端不产生聊天记录，localforage 在云端只作为媒体等本地缓存。

### 6. `cloud-asset-library-scope`（已归档）

- 归档：`openspec/changes/archive/2026-12-15-cloud-asset-library-scope`（主 specs 新增 3 条 requirement）
- 范围：资产库作用域按 `project_id` 分组，使同一项目下的多个画布共享同一份资产
- 不包含：跨项目共享、资产库的云端同步策略
- 依赖：无新增后端接口

### 7. `cloud-entry-context-403`（已归档·一期后修复）

- 归档：`openspec/changes/archive/2026-12-16-cloud-entry-context-403`（主 specs 修改 `cloud-entry` 1 条 requirement）
- 范围：入口上下文键改为 `group_id`、`project_id`，不兼容旧键；缺少任一键时入口错误页显示 403/无权限，不跳转登录页、不加载画布
- 验证：e2e 覆盖新键正常进入、带 `sso_tk` 缺上下文显示 403、旧键不生效；主对话独立复跑 `pnpm test:e2e` 为 56 passed + 1 skipped，写库测试残留 0
- 说明：403 仅为前端入口错误页提示（用户已确认不要求服务器 HTTP 403 状态码）

## 三、验收口径

- 端到端唯一验收方式：Playwright 用例，命令 `pnpm test:e2e`，证据留在 `test-results/`；未实际执行的一律不得写作「已验证」
- 云端默认化之后，e2e 必须分两组运行：本地组显式关闭云端（保留原有工作台用例），云端组显式开启
- 测试基线：`group_id=3`、`project_id=61`（画布项目）。只读用例不产生数据；写用例必须清理产生的画布与文件
- 联调方式：**每个 change 都必须带自己的真实联调用例**，不以 mock 替代。做法是用浏览器级 DNS 覆盖（`--host-resolver-rules`）把 `ucgc.le.com` 指向本机，页面以 HTTPS 暴露，开发服务器把 `/drama_forge` 代理到真实后端，页面与接口同源；**不修改系统 hosts**，不影响日常浏览
- mock 只用于难以构造的分支（未登录、项目类型不符、画布不存在），真实链路必须有独立用例
- 测试用凭证与键值只在测试脚本与本地会话注入，不进入仓库、不写入业务代码
- **验收只认 e2e**：交接文档第 10 节规定端到端是唯一可接受的验收方式，**不接受「人工逐项点」**。因此 `apps/docs/content/docs/progress/pending-test.mdx` **不承载云端改造的验收项**；确实无法自动化的场景写进本文第九节「未验证台账」，不写成人工验收清单。该文件中的本地版历史条目保持原样。
- **凭证与运行方式（跨对话必需）**：`CLOUD_SSO_TK` 由本地 `.env.e2e`（已被 `.gitignore` 的 `.env*` 规则忽略）提供，`playwright.config.ts` 启动时自动加载。因此**任何对话直接执行 `pnpm test:e2e` 即可完成真实联调，不得向用户索取凭证**，也不得把凭证写入仓库、业务代码或测试源文件
- **跨对话事实清单**：同源联调环境（`packages/workbench/vite.e2e.ts`）、HTTPS 自签、`/drama_forge` 代理、浏览器级 DNS 覆盖、测试基线 `group_id=3`/`project_id=61` 均已在仓库中，新对话不需要也不应重新搭一遍
- **COS 预签名地址的 CORS（已实测）**：白名单不含端口。生产页面 `https://ucgc.le.com`（无端口）可正常跨域读取；带端口的 Origin 不返回 `Access-Control-Allow-Origin`，浏览器会拒绝。因此云端 e2e **不改写 Origin**：由本机 CONNECT 代理（`e2e/support/cloud-origin-proxy.mjs`）把浏览器到 `ucgc.le.com:443` 的连接转到本机 HTTPS 开发服务器，其它主机（含 COS）直连真实地址——页面 Origin 始终是生产值，CORS 校验与预签名都保持真实。禁止用改写 URL、代取响应等方式绕过 CORS，也不得占特权 443 端口或修改系统 hosts。**媒体文件**（`POST /files/urls` 返回的预签名地址、浏览器直连 COS）同样走这套方案，不要另建代理或代取手段。

## 四、外部依赖与约定

| 项 | 约定 |
| --- | --- |
| 前置页写入 | `localStorage` 的 `group_id`、`project_id` 两个键 |
| 画布标识 | 画布 id 由前端生成，项目内唯一，长度受限 |
| 项目类型 | 画布接口只对画布项目生效，类型创建后不可改 |
| 未登录形态 | 后端同时存在「真实 HTTP 401」与「HTTP 200 + 业务码 40101」两种表达，前端必须都处理 |
| 登录入口 | `https://ucgc.le.com` |

新建画布从入口生成 id、首次保存提交 `canvas_id` 到写回地址栏的完整流程见 [cloud-new-canvas-flow.md](cloud-new-canvas-flow.md)。

## 五、文档分工

| 文档 | 承载内容 |
| --- | --- |
| 各 change 的 `proposal.md` | 该 change 的动机、范围、影响 |
| 各 change 的 `specs/` | 对外可观察行为与场景 |
| 各 change 的 `design.md` | 接口字段、技术决策、风险、联调方式 |
| 各 change 的 `tasks.md` | 任务、验证方式、e2e 用例与命令 |
| 本文 | 仅规划：拆分顺序、边界与交接状态 |

## 六、执行与交接约定

- **主对话**：负责范围与顺序、跨 change 一致性检查、sync 与 archive、最终验收；不在主对话里写业务代码。
- **每个 change 一个独立对话**：标题直接用 change 名，由用户手动创建。开场指令固定为：

  `@docs/cloud-saas-plan.md 按第 N 个 change 执行（<name>），前置 change 已归档。`

- **串行执行**：一次只做一个 change，禁止两个对话同时修改同一工作区。
- **交棒条件（6 项，缺一不可）**：

  1. propose 产物齐全，且 `openspec validate <change> --strict` 通过
  2. 用户审阅通过；要改就在这一步走 update-change，不带着改往下做
  3. 代码实现完成，`tasks.md` 的实现与用例条目逐项勾选
  4. 该 change 自己的真实联调用例通过（`pnpm test:e2e` 实跑，含真实后端用例；写库按第七节清理）
  5. 已提交 git，按阶段独立提交
  6. 回报 commit hash、`pnpm test:e2e` 原始输出、tasks 勾选情况，以及**明确列出未完成或未验证的事项**；这些事项必须同时写进该 change 的 `tasks.md` 末尾「## 未验证事项」一节——**只写在聊天回报里不算完成**，因为主对话看不到其它对话的聊天记录

- **change 对话不做**（留给主对话）：verify、`openspec archive`、更新本文状态表、跨 change 一致性检查。verify 由主对话独立重跑测试并逐条对照规格，不采信 change 对话的自测结论。

- **必须停下回报的三种情况**：范围需要变更；需要后端确认的接口变更；真实联调失败且原因不明（不得为了通过而放宽断言或改测试数据）。

- **主对话 verify 清单**：核对 diff 未越界（未顺手改无关文件）；逐条对照 `spec.md` 的 requirement；独立重跑 `pnpm test:e2e`；写库 change 额外核对 `GET /canvases?project_id=61` 无残留测试数据；通过后 `archive` 并更新状态表。
- **决策落盘**：对话里确定的范围、接口取舍与风险必须写进该 change 的 `proposal.md` / `spec.md` / `design.md`，不得只留在聊天记录，否则下一个对话无法复用。
- **delta 规范**：**新增** capability 的 delta 以 `## Purpose` 开头（50 字符以上）；修改**已有** capability 时不要写 `## Purpose`，它会被忽略并产生归档 warning，直接写 `## ADDED Requirements` / `## MODIFIED Requirements`。
- **归档归属**：由主对话执行 `openspec archive`（合并 delta 进主 specs 并移入 `changes/archive`），归档后把本文状态改为「已归档」。
- **一期后 bug 修复**：同样走独立对话和 OpenSpec change（`fix-<slug>`；不改变对外契约时在 `.openspec.yaml` 设 `skip_specs: true`）。修复对话必须把验证结果、未验证事项、commit/推送状态和主对话待办写进 `tasks.md` 末尾；只写在聊天里不算交棒。修复对话把 `dev` 同时推到 `company/dev` 与 `origin/dev`；`main` 合并、发版与 tag 必须等用户明确同意后由主对话核验并执行。详细流程见 [bugfix-workflow.md](bugfix-workflow.md)。

## 七、写操作约束（云端阶段）

从第 2 个 change 起会真实写生产后端，以下三条对所有写库 change 生效：

1. **只允许写测试项目**：`group_id=3`、`project_id=61`；禁止创建或改动任何其它项目、团队与文件归属。
2. **可识别前缀**：e2e 产生的 `canvasId` 与上传文件名统一加 `e2e-` 前缀（如 `e2e-save-<时间戳>`），便于事后核对与批量清理。
3. **媒体上传固定参数**：`POST /files/upload` 必须带 `cos_stored=1`（不传会落 `generate/` 并随 TTL 被清理）与 `group_id=3`（不传则文件无归属，组权限收口后会成为孤儿）；画布 JSON 由后端固定存 `generate_store/`。
4. **用例自清理**：每个写用例结束必须调用 `DELETE /canvases/{canvas_id}?project_id=61`，并对应 `DELETE /files/{jsonFileId}` 以及上传的媒体文件（仅上传者本人可删）；清理失败要在测试输出里显式报出，不得静默跳过。

补充说明：

- 后端删除是**软删除**，记录仍会留痕，因此前缀是事后核对的唯一依据，必须坚持。
- 归档前由主对话核对一次：`GET /canvases?project_id=61` 中不应残留 `e2e-` 前缀之外的测试数据；`GET /files?store_name=e2e-&pageSize=200` 中不应残留本次 e2e 上传的文件。
- 读操作不受此约束，但仍只读测试项目。

## 八、待决事项

### 画布 JSON 旧文件清理（已解决·后端固定 key 覆盖写）

- **原问题（已实测）**：画布记录按 `project_id + canvas_id` 更新同一条（`id`、`owner` 不变）；但旧实现每次 `POST /canvases` 的 `file` 会**新建一个 JSON 文件**并把 `jsonFileId` 指向它（同一 `canvas_id` 连存两次：`jsonFileId` 9374 → 9375，旧文件仍可 GET 200），旧 JSON 成为孤儿且不随 TTL 清理。
- **后端已改（2026-12-15）**：对象键固定为 `LLM/generate_store/canvas/<project_id>/<canvas_id>.json`，覆盖写同一个对象；同一画布恒定 1 个 COS 对象 + 1 条 `ai_files` 记录，`jsonFileId` 不再变化；内容未变时按 md5+大小跳过上传；老画布沿用已有 `storage_path`、不迁移；不保留历史版本；并发保存最后写入者生效。
- **复测（主对话实测）**：同一 `canvas_id`（`e2e-keycheck-1797320053`）连续保存两次不同内容 → 记录 `id` 不变、`jsonFileId` 均为 **9381**、对象键两次相同、取回内容为第二次内容；测试数据已清理。前端无需改动（仍传 `canvas.json`，读仍走 `jsonUrl`）。
- **注意**：按后端策略「不保留历史版本」，覆盖后旧内容不可恢复；**画布历史版本 / 回退能力已列入 2 期需求**，如需回到上一版由 2 期另行设计版本表。

### 云端媒体孤儿文件（已关闭·开发阶段可随时清理）

- **现状**：删除节点或删除画布只移除文档与记录，云端媒体文件仍然保留；后端删除文件是标识位软删（COS 对象不立即清除），且删除接口要求「仅上传者本人」、被引用（`deleted=0`）时拒绝 `40048`。
- **结论**：当前处于开发阶段，孤儿文件**随时可由后端清除，不存在迁移或历史存量问题**；前端不增加清理逻辑、不提供清理入口（第 4 个 change 只隐藏「本地存储」页的安排保持不变）。e2e 产生的文件仍由用例自清理（`DELETE /files/{id}`）。

### 模型网关生成不可用（已解决·记录教训）

- **现象**：曾用合法模型调用 `POST /general/v1/responses` 与 `POST /general/v1/images/generations`，返回 nginx **504**（约 3.1 秒）；异步的 `POST /general/v1/videos` 返回 200 `queued`，`GET /general/v1/api/models` 返回 200。
- **根因与解决**：同步接口的网关代理时长过短；后端调整为 **600 秒并确认为长期配置**（`兼容接口测试cURL.md` 第 798 条同步改为 600s）。调整后文本、图片、视频的成功路径均已真实验证通过（文本 113s / 图片 38.7s / 视频轮询至 `succeeded`），`cloud-model-gateway` 已归档。
- **契约点（已写入后端文档）**：`/general/v1/api/models` 的 `id` 不能作为生成接口的 `model`，必须传 `name`；`/responses` 必须带 `project_id`。两处已更新到 `AI模型代理服务API文档.md`。
- **鉴权（已写入后端文档）**：`兼容接口测试cURL.md` 的 Header `sso_tk` 仅本地直连可用，生产 nginx 会丢弃下划线 header 返回 401；已在该文档补充「生产请用 Cookie 或 Query」的提示。

### 二期需求（已确认）

- **画布历史版本 / 回退**：后端固定 key 覆盖写，不保留历史版本；如需回到上一版，2 期另行设计版本表。
- **资产库跨设备 / 跨账号同步**：资产库仍是本机元数据（`localforage`），同项目共享仅限同一浏览器；换设备或换浏览器看不到。本期不实现，云端资产库按项目分区的行为保持不变。
- 以上两项均已列入 **2 期需求开发列表**，本期不实现。

## 九、未验证台账

已归档但未自动覆盖的场景，按 change 记录，避免「以为测过」。

- 台账由主对话在归档时**从该 change 的 `tasks.md` 「## 未验证事项」摘录**，不依赖聊天转达；该节缺失时按「未验证事项未申报」处理。
- 主对话判断某项必须本次补测才能归档时，会**打回**而不是登记了事。

| change | 未验证项 | 原因 | 处置 |
| --- | --- | --- | --- |
| `cloud-canvas-store` | 旧 JSON 文件清理未做：用例只能删列表可见的最新文件与已知中间文件，更早的孤儿文件无法从列表发现 | 原因为每次保存新建 JSON 文件（实测 `jsonFileId` 9374→9375，旧文件仍可 GET 200） | **已解决**：后端改为固定 key 覆盖写（`canvas/<project_id>/<canvas_id>.json`），实测 `jsonFileId` 不变 |
| `cloud-canvas-store` | 浏览器原生 `beforeunload` 离开提示未自动化 | 原生弹窗难以稳定断言 | 保留人工确认；后续可用 dialog 事件补测 |
| `cloud-canvas-store` | 第三方插件面板未裁剪只读 UI | 会话层已阻断写入，界面裁剪留给第 4 个 change | 已补入第 4 个 change 的处置清单 |
| `cloud-canvas-store` | 媒体上传未接入 | 当时由第 3 个 change 承接 | **已由 `cloud-media-files` 覆盖** |
| `cloud-canvas-store` | `40006` 等错误码统一落到「检查网络」 | 未逐码映射，提示误导 | **已修复**：`40006`/`40049` → `CLOUD_REJECTED`，兜底文案改中性 |
| `cloud-media-files` | 单批 >100 个对象键的分块请求 | — | **已验证**：e2e「批量换链请求每批不超过 100 个对象键」——画布种子 101 个对象键节点，拦截 `/files/urls` 断言所有批次 ≤100、全量 101 个键均被申请（受下载并发 4 限制，实际批次为 4 键/批；验证的是上限与覆盖） |
| `cloud-media-files` | 换链地址过期后重签（内存 TTL；下载 401/403 重签一次） | 预签名地址有效期约 3 小时，e2e 无法等待；change 交棒时提过，归档台账漏记，现补回 | **已验证**：e2e「换链地址过期后重新申请地址」（拦截响应把有效期改为 31s）与「下载返回 403 时重新换链一次」 |
| `cloud-media-files` | 视频/音频首次播放（需完整下载） | e2e 只实测了图片 | 补一条视频播放用例 |
| `cloud-media-files` | 素材库插入、插件节点附件、Agent 插入、节点复制不重复上传 | 主路径已覆盖，分支未单测 | **部分验证**：节点复制/粘贴不重复上传已验证（e2e「复制粘贴节点不重复上传媒体」）；素材库插入、插件节点附件未单测；Agent 在云端已隐藏 |
| `cloud-media-files` | 媒体请求触发的 `40101` 跳转 | 沿用统一出口，保存用例已验证跳转 | **已验证**：e2e「媒体请求未登录时跳转登录页」 |
| `cloud-media-files` | 缓存参与存储统计、删除画布后缓存保留 | — | **已验证**：e2e「缓存参与存储统计并在删除画布后保留」——缓存原图写入 `image_files`，`storageInspection.usage()` 的 `images` 分类计入其字节；删除画布后本机缓存保留 |
| `cloud-media-files` | 后端拒绝（如超大文件）的提示 | 未构造大文件 | **已验证**：e2e「上传被后端拒绝时提示且不建节点」（mock 后端返回 `40006`） |
| `cloud-media-files` | 未执行构建 | 项目约定不跑构建 | 发版前由用户执行 |
| `cloud-canvas-surface` | 画布素材选择器（`asset-picker-modal`） | 该选择器仅在首页/创作页打开，云端只暴露画布路由，画布页没有打开它的入口，**云端不可达** | **已确认**：云端的素材音频筛选与插入拒绝改由素材面板 + 插入命令覆盖（见下两条） |
| `cloud-canvas-surface` | 拖入音频文件的手势 | — | **已验证**：e2e「云端拖入音频文件被拒绝且不建节点」（`DragEvent` + `DataTransfer`）；另补「云端素材面板过滤音频资产并拒绝添加」「云端素材插入命令拒绝音频」 |
| `cloud-canvas-surface` | 云端音频节点生成面板与上传/替换入口 | 云端不存在音频节点，判定为防御性 | 不构造非法节点；已知不测 |
| `cloud-canvas-surface` | 媒体选择器 `accept` 属性未直接断言 | Playwright `filechooser` 可绕过 `accept` | 拒绝逻辑已由导入命令覆盖，属性断言可选 |
| `cloud-canvas-surface` | 第三方插件面板只读包装仅覆盖原生表单控件 | `fieldset disabled` 对自定义 `div` 点击与 Portal 控件无效 | 已知限制；写操作仍由会话层阻断 |
| `cloud-canvas-surface` | 类型检查：`workbench` 26 条历史错误；未执行构建 | 改动文件未新增错误（`canvas-session` 4 条、`node-registry` 1 条保持不变） | **已解决**：独立对话完成类型检查清理，`packages/shared` / `packages/workbench` 均 0 错误、`lint:boundaries` 通过；构建仍按约定发版前由用户执行 |
| `cloud-model-gateway` | 真实图片生成成功路径 | — | **已验证**（curl 200/38.7s；e2e 27.1s，`storageKey` 写回） |
| `cloud-model-gateway` | 真实视频生成成功路径 | 曾因云端缺 `canvasVideoConnection` 无法轮询 | **已验证**（修复后 e2e 4.4m，`storageKey` 写回） |
| `cloud-model-gateway` | 真实文本生成成功路径 | — | **已验证**（curl 200/113s；e2e 43.5s，默认执行） |
| `cloud-model-gateway` | 真实扣费与余额变化的准确金额 | 验证了生成成功，未逐笔核对扣费数额 | 可选 |
| `cloud-model-gateway` | 网关端点自身 401 的登录跳转 | 沿用 `cloud-entry` 项目接口用例 | **已验证**：e2e「网关请求 401 时跳转登录页」 |
| `cloud-model-gateway` | 本地模式文本节点保留参考内容 | 云端用例只覆盖隐藏分支 | 补一条本地组用例 |
| `cloud-model-gateway` | 生成后余额不自动刷新，需重新打开渠道页 | 当前实现的已知表现 | **已验证**：e2e「生成后余额不自动刷新，重新打开渠道页才更新」（mock 网关，生成后 `health` 调用次数不变，重开渠道页后更新） |
| `cloud-asset-library-scope` | 资产库跨设备、跨账号共享 | 资产库仍是本机元数据，按规划不属于本 change | **已转入 2 期需求开发列表** |
| `cloud-asset-library-scope` | 跨项目隔离用例的第二个项目用路由拦截构造 `/projects/999999` | 写库约束只允许 `project_id=61`，未动其它真实项目 | 已足够，无需补 |
| `cloud-asset-library-scope` | 旧版云端全局资产库数据不迁移、不展示 | 项目未上线，按不兼容旧数据约定 | 不做 |
| `cloud-asset-library-scope` | 同项目共享仅验证同一浏览器会话 | 资产库本机元数据，未做云端同步 | 已知行为 |
| `cloud-asset-library-scope` | 未执行构建 | 项目约定不跑构建 | 发版前由用户执行 |
| 跨 change（e2e 卫生） | 失败提示用例自动保存可能晚于画布清理，导致画布被重建 | 并发运行时偶发（本次复测中实际出现 1 次，已清理残留并修复） | 已修复：清理前等待「已保存」 |

### 类型检查处理规则

- **每个 change 交棒后、归档前由主对话跑一次**（不是开工前）：`tsc -p packages/workbench/tsconfig.json --noEmit` 与 `tsc -p packages/shared/tsconfig.json --noEmit`，与本次 `git diff --name-only` 比对。
- **只认本次改动文件**：把输出与 `git diff --name-only` 比对，**本次改动涉及的文件内不得新增类型错误**；其它文件的错误属仓库既有问题（`todo.mdx` 已登记），不修、不混算。
- **改动文件本身带既有错误时**：不要求本次强行修掉，但必须在回报里列出该文件的既有错误条数，并证明本次改动前后条数没有增加（例如 `canvas-prompt-chip-input.tsx` 等历史文件）。
- **构建不跑**：`build:web` / `build:cli` 按项目约定由用户发版前执行。
- **首次执行结果**：`cloud-media-files` 归档时跑出 `services/cloud/context.ts` 缺 `isOwner` 的类型错误（运行时已被 `startCloud` 补齐，仅签名不准），已修复；当时 `packages/shared` 为 0 错误，`packages/workbench` 剩 26 条历史错误。
- **后续清零**：独立对话完成历史类型错误与 `lint:boundaries` 清理（`4f1a27c` 等提交）；主对话复测 `tsc` shared 0 错误、workbench 0 错误、`lint:boundaries` 通过。
