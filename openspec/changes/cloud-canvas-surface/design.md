# Design

## Context

动机见 `proposal.md`。以下既有事实约束本次实现：

- 云端模式由构建开关决定：`apps/web/src/main.tsx` 在 `VITE_RUNTIME_MODE !== "local"` 时执行 `startCloud`，否则执行本地启动。`startCloud` 会在应用挂载前完成 `initializeStorage(createCloudStorage(...))`，因此进入页面渲染后 `storage.kind === "cloud"` 是稳定、可靠的云端判定。
- 画布页与配置面板都是共享代码：Web 云端的画布路由、CLI/Desktop 与本地浏览器共用 `packages/workbench/src/` 下的同一套组件与贡献注册。任何裁剪必须放在渲染或菜单变换阶段，不能用环境分支拆组件，也不能删除贡献。
- 画布菜单与入口都通过插件扩展点装配：项目菜单由 `menus` 的 `canvas.projectMenu` 变换组装，右上角由 `applicationActions` 的 `status` 区域组装，配置页签是 `app-config-modal.tsx` 内的静态列表。菜单项与内容项支持 `hidden`，`resolvePluginMenu` 会过滤隐藏项。
- 音频节点是内置节点定义之一（`builtin-nodes.tsx`，`type: CanvasNodeType.Audio`），创建入口分布在底部节点区（`canvas.toolbar`）、画布创建菜单（`canvas.create`）、连线创建菜单（`canvas.connectionCreate`）与扩展菜单（`canvas.extensions`）。创建菜单按定义字段隐藏，但当前硬编码的工具栏与连线选择列表没有读取定义上的 `showInCreateMenu`。
- 音频文件入库走 `media-import.ts`（导入、拖入、替换）与 `asset-insert.ts`（素材库插入）；两者都在云端复用 change 3 的媒体上传。节点面板由 `use-plugin-host.tsx` 渲染：内置面板 `CanvasNodePromptPanel` 已按 `ctx.readOnly` 裁剪，第三方 `Panel` 目前原样渲染。
- 只读由会话层阻断写入：`ctx.readOnly` 对第三方插件已经可用，但插件可以选择不遵守。宿主必须在界面上给出对应状态。
- e2e 云端组使用生产 Origin `https://ucgc.le.com` + 本机 CONNECT 代理；本地组用 `VITE_RUNTIME_MODE=local` 的 3000 端口。云端写操作只允许 `group_id=3`、`project_id=61`，并必须自清理。

## Goals / Non-Goals

**Goals:**

- 云端画布页只暴露云端真实可用的菜单、Agent、配置页签与配置操作，避免断链与本机能力误导。
- 云端不提供任何新增音频节点的路径（不只是入口）。项目未上线、无历史数据，云端画布不会出现音频节点，因此**不写旧节点渲染兼容、不做迁移兜底**。
- 只读画布下第三方插件面板与内置面板语义一致：看得见、点不动、没有伪可用的提交按钮。
- 全部裁剪可在本地模式回退，不删除实现代码，不影响 CLI/Desktop。

**Non-Goals:**

- 不做页面路由级裁剪、不改后端、不做模型网关与余额（第 5 个 change）。
- 不删除 Agent、插件、本地存储、配置导入导出等能力本身；不为隐藏的页签提供云端替代入口。
- 不删除音频节点组件与驱动、不做音频节点迁移、不清理旧画布的音频节点、不做云端媒体或存储清理入口。
- 不改变画布保存节奏、只读的写阻断规则与媒体读取链路。

## Decisions

### D1 云端判定使用运行时存储类型

新增 `isCloudMode()`（`services/cloud/session.ts`）返回 `storage?.kind === "cloud"`。理由：

- 构建开关最终体现为云端存储适配器；本地浏览器、CLI/Desktop 都不是 cloud，不需要再读 `VITE_RUNTIME_MODE`，避免两套判定。
- 该函数只读、无副作用，可在菜单变换、配置面板渲染、节点定义投影与导入命令中调用；不能在模块顶层求值，以免早于存储初始化。
- 同一次页面会话内模式不变，按首次渲染求值即可；不做运行时热切换。

备选：读取 `import.meta.env.VITE_RUNTIME_MODE`。→ 否决：会把 Web 构建细节带进共享工作台代码，且 CLI/Desktop 没有该变量。

### D2 用 hidden / 白名单隐藏入口，不删除贡献

- 项目菜单：在 `use-canvas-project-menu.tsx` 的默认项上，云端时给 `builtin:home`、`builtin:projects` 置 `hidden: true`；菜单解析器会跳过隐藏项，分隔符按既有规则合并。
- 导出：`use-canvas-project-export.tsx` 的变换在云端直接返回原 `items`，不再插入 `builtin:export`；`registerCanvasProjectExport` 注册的命令保留，供本地模式与既有调用方使用。
- Agent：`builtin-application-actions.tsx` 的 `builtin:agent` 内容项在云端置 `hidden: true`。Agent 面板组件仍在 `user-layout` 挂载，但不提供画布内入口；当前代码中 `useAgentStore.openPanel` 只有这一处调用，隐藏后没有其它打开路径。
- 配置页签：在 `app-config-modal.tsx` 的页签渲染处按云端白名单过滤（`builtin:channels`、`builtin:appearance`、`builtin:preferences`）；隐藏页签的组件与数据保留。`appearance` 继续沿用“没有外观插件时不出现”的既有过滤。
- 配置导入导出：云端不渲染底部的导入/导出按钮组与提示文案；`importAppConfig` / `exportAppConfig` 函数与隐藏文件输入保留在代码中但不暴露入口。
- 偏好设置：`config-preferences.tsx` 的默认模型列表在云端过滤 `audio` 能力项，其余模型与生成可选项不变。

以上均只影响入口是否呈现，不改变命令、存储与插件注册。

### D3 音频节点在云端完全不可插入

用户已明确：云端不提供音频节点，必须整体隐藏，而不是只减少入口。只要存在任何可新增音频节点的路径，就视为未满足要求。因此本 change 同时做“入口隐藏”和“统一拒绝”两层：

**统一拦截点（兜底）：**

- 在 `CanvasSession` 的 `prepare()` 与 `updateDocument()` 中，云端拒绝新增音频节点的文档操作，抛出 `PluginError("CLOUD_AUDIO_UNSUPPORTED")`：
  - `add_node` 直接检查 `node.type === CanvasNodeType.Audio`；
  - `replace_graph` 同样拒绝新增音频节点：云端不存在合法来源，不为旧画布留例外；
  - 加载画布、迁移与已有节点更新不走该检查。
- `nodeCreate`、`canvasApply`、`canvasInsertAsset`、`canvasImportMedia`、`nodeDuplicate`、`canvasPasteNodes` 等命令都经过 `session.transact`，因此被统一拦截点兜底；插件命令、Agent 与外部 MCP 也走同一条链路。
- 共享错误契约新增 `CLOUD_AUDIO_UNSUPPORTED`（文案「云端画布暂不支持音频，请改用图片或视频。」），各入口以该码展示提示。

**关联入口处置（逐项核对）：**

| 位置 | 云端处置 |
| --- | --- |
| `builtin-nodes.tsx` 音频定义 | 定义仍注册供本地模式使用；云端 `showInCreateMenu` 为 false，不依赖旧节点渲染 |
| `node-creation-menus.tsx` 四个创建位置 | 隐藏判断改为读取 `definition.showInCreateMenu`，覆盖底部节点区、画布创建、连线创建与扩展菜单 |
| `use-media-picker.ts` | `accept` 去掉音频格式，只保留图片与视频 |
| `pages/canvas/project.tsx` 拖入 | 过滤条件去掉音频；混在批次里的音频不进入导入命令并给出提示 |
| `media-import.ts` | 云端前置拒绝音频：不解析、不上传、不建节点；混合批次继续导入图片/视频；全部被拒时返回当前快照 |
| `asset-insert.ts` | 云端拒绝 `kind === "audio"` 并提示；统一拦截点兜底 |
| `side-panel/assets.tsx` | 云端去掉音频 `accept` 与音频类型判断，不产生音频资产 |
| `asset-picker-modal.tsx` | 云端过滤音频资产与「音频」筛选项；插入同样被统一拦截点拒绝 |
| `clipboard.ts` / `node-actions.ts` | 不加业务分支；统一拦截点拒绝含音频节点的复制、粘贴与复制节点，以错误码提示 |
| `canvas-agent-ops.ts`（Agent / MCP） | 不加业务分支；Agent、MCP 走 `canvasApply`，由统一拦截点拒绝 |
| `use-plugin-host.tsx` 节点面板 | 云端不渲染 `useBuiltinPanel.mode === "audio"` 的生成面板（防御性判定） |
| `builtin-media-tools.tsx` | 云端隐藏音频节点的上传/替换入口（防御性隐藏） |
| `config-preferences.tsx` | 隐藏「默认音频模型」与 `audioVoice`、`audioFormat`、`audioSpeed` 三个可选项分类 |
| `side-panel/nodes.tsx` 音频筛选 | 云端隐藏「音频」筛选（云端不存在音频节点），本地保留 |
| 旧音频节点与文档 | **不做兼容**：云端不存在音频节点，不写渲染跳过、不迁移、不清理；外部构造的含音频节点文档视为非法数据 |
| 视频「生成声音」与参考音频 | 保留「生成声音」（不产生音频节点）；参考音频在云端没有合法来源，相关入口随音频资产收口 |

**边界：** 画布素材面板与素材选择器属于画布侧入口，纳入本 change；全局 `/assets` 页面与创作页在云端不可见，不额外修改。渠道里的音频模型配置留给第 5 个 change。

### D4 音频节点在云端不存在

用户已明确：云端整体隐藏音频节点，且项目未上线、没有含音频节点的历史画布，因此既不需要「旧节点只读面板」，也不需要「渲染跳过」这类兼容逻辑。

- 云端没有任何音频节点来源：创建入口收口 + 文档操作层统一拒绝（D3）。
- 生成面板不渲染 `useBuiltinPanel.mode === "audio"` 的情况；由于云端不会出现音频节点，该分支实际不会命中，保留判定只作防御。
- 不实现：旧节点渲染跳过、数量提示、迁移或清理兜底。外部构造的含音频节点文档属于非法数据，不做兼容。

### D5 只读画布的第三方插件面板

用户已确认采用推荐方案 A：原生 `fieldset disabled` 包裹 + 宿主只读条与关闭按钮。

- `NodePanel` 渲染第三方 `Panel` 时，若 `ctx.readOnly` 为真，用禁用态的 `<fieldset disabled>` 包裹面板内容，利用浏览器原生表单禁用覆盖输入、选择、按钮等编辑控件；包裹外层由宿主渲染一条「只读查看」状态与宿主自己的关闭按钮，避免插件面板自带的关闭按钮被一并禁用后无法收起；不包裹内置面板（内置面板已有自己的只读裁剪，避免把“提示词库/放大编辑”等查看按钮一并禁用）。
- 不给整个面板加 `inert` 或 `pointer-events: none`：那会连滚动、复制和查看一起阻断，与“其余查看类功能保留”冲突。
- 已知限制：插件自定义的非表单控件（`div` + `onClick`）和通过 Portal 渲染到面板之外的控件不在 `fieldset` 生效范围内；写操作仍由会话层阻断。此限制写入未验证事项。
- 全局插件面板（`PluginPanels` 的 Sheet）在只读画布下没有可靠入口（只读会隐藏扩展菜单与工具条），本 change 不改其内容裁剪。

### D6 与既有 change 的边界

- `builtin:channels` 页签保留但行为不变，改为只读网关的工作留给 `cloud-model-gateway`。
- `builtin:local-storage` 只隐藏页签；云端不提供存储用量或清理入口，清理责任仍由规划第八节承接。
- `builtin:plugins` 隐藏后，云端没有插件安装/启停入口；已安装的插件仍由 `startCloud` 的浏览器插件适配器加载并运行。这是本 change 接受的取舍，不新增替代入口。
- 只读画布的第三方面板属于 `cloud-entry` 的只读契约扩展，因此以 MODIFIED requirement 落地；其余裁剪作为新的 `cloud-canvas-surface` capability。

### D7 测试与联调方式

- 云端组新增 `e2e/cloud-canvas-surface.spec.ts`，扩展 `playwright.config.ts` 的云端 `testMatch`；沿用生产 Origin + CONNECT 代理与真实后端，不另建代理。
- 第三方插件面板用例通过 `page.addInitScript` 向 `infinite-canvas-v1-plugins/plugin-manager` 注入一个最小测试插件（单文件源码 + 合法包清单），再以项目 61 的只读画布打开插件节点。测试插件只存在于浏览器 localforage，不进入仓库业务代码、不写后端。
- 云端写操作只创建/删除 `e2e-` 前缀画布与对应 JSON 文件；音频拒绝用例断言没有 `POST /files/upload`，不产生可清理文件；其余入口断言只读页面、不写库。
- 本地组扩展 `smoke.spec.ts`：在本地画布断言三个菜单项、Agent、全部配置页签与音频创建入口存在，防止裁剪泄漏到本地模式。
- 所有断言以 DOM、可见文案与请求行为为准；截图留在 `test-results/`。

## Risks / Trade-offs

- **[云端没有插件管理入口]** 隐藏「插件」页签后，云端用户无法安装、更新或停用插件，但已装插件仍会运行；如果需要云端插件管理，应另开 change，不能在本 change 偷偷保留入口。
- **[只读插件面板覆盖不完整]** `fieldset disabled` 只作用于原生表单控件；插件用自定义可点击元素或 Portal 控件时仍可能“点了没反应”。写操作已被会话层阻断，但界面层无法完全兜底；登记为未验证/已知限制。
- **[统一拦截影响插件]** 插件或 Agent 若在云端尝试新增音频节点，会收到明确错误而不是静默失败；这是有意行为，但需要在插件/Agent 侧提示该限制对用户可理解。
- **[旧音频节点与旧音频资产]** 云端不写旧节点兼容，也不做迁移或清理；旧的浏览器本地音频资产只是不再出现在画布入口中。项目未上线，不构成实际影响。
- **[音频模型配置仍在]** 渠道页里的音频模型到第 5 个 change 才会收敛；本 change 不改渠道，避免与网关改造冲突。
- **[音频面板为防御性判定]** 云端不存在音频节点，`useBuiltinPanel.mode === "audio"` 的面板判定只作防御，不承担旧节点兼容。
- **[外观页签可能不出现]** 「外观」只在安装了主题/布局插件时出现，云端 e2e 不应断言它一定存在；验收以“只出现白名单页签”为准。
- **[隐藏项被插件重新加入]** 插件仍可通过扩展点贡献菜单项；本 change 只裁剪内置入口，不拦截插件自有贡献。
- **[本地回归风险]** 所有条件分支都落在共享代码，若判定写错会让本地入口消失；本地组用例必须覆盖菜单、Agent、配置页签与音频创建。

## Migration Plan

- 数据：无迁移。云端不存在音频节点，不做旧节点兼容或清理；本地模式的数据结构不受影响。
- 回滚：以显式关闭云端的构建重新打开即可恢复全部入口；已保存的云端画布不受影响。
- 兼容：`cloud-entry` 的只读要求是增量补充（第三方面板），不改变创建者与保存行为。

## Testing / 联调

云端组（`e2e/cloud-canvas-surface.spec.ts`）：

1. 创建者打开空白云端画布 → 断言项目菜单无「主页」「我的画布」「导出当前画布」，状态区无 Agent；打开配置面板断言只有白名单页签、底部无导入/导出、偏好设置无「默认音频模型」与音频生成可选项。
2. 断言创建入口无音频：底部节点区无 `create:audio`；双击画布打开创建菜单无音频项；已有连接打开连线创建菜单无音频项（按可稳定构造的入口覆盖）。
3. 导入、拖入与替换音频文件 → 断言提示可见、节点数不变、没有 `POST /files/upload`；媒体选择器的文件类型不包含音频。
4. 不覆盖“预置含音频节点的画布”：云端不存在该场景；外部构造的含音频节点文档视为非法数据，不做兼容。
5. 注入测试插件执行新增音频节点的画布操作 → 断言被拒绝并提示，节点数量不变；这条覆盖文档操作层统一拦截（素材库插入与 Agent/MCP 同链路）。
6. 画布素材面板与素材选择器 → 断言没有音频添加入口、没有「音频」筛选项。
7. 只读画布 + 注入测试插件 → 点击插件节点打开面板，断言输入与提交按钮处于禁用态、没有画布写请求。
8. 本地组：本地画布断言三个菜单项、Agent、全部配置页签、音频创建入口与上传、素材插入与复制粘贴均可用。

清理：云端用例结束删除 `e2e-` 画布与 JSON 文件；测试插件只存在于浏览器存储。

## 已确认的决策（用户明确）

1. **音频节点在云端整体隐藏**：不是只隐藏入口，而是任何新增音频节点的路径都不允许；包括创建菜单、上传/拖入/替换、素材库插入、复制/粘贴、插件命令、Agent 与外部 MCP。统一在文档操作层拒绝，并以明确提示返回。
2. **云端不存在音频节点**：项目未上线、无历史数据，不保留旧节点、不写渲染兼容、不做迁移或清理兜底；所有新增路径统一拒绝。
3. **关联音频入口一并收口**：媒体选择器、拖入、素材面板添加、素材选择器筛选、音频节点工具栏的上传/替换、偏好设置的默认音频模型与音频生成可选项都在云端隐藏；本地模式完整保留。
4. **只读第三方插件面板（Q3）**：采用方案 A——原生 `fieldset disabled` 包裹插件面板内容，宿主在外层渲染「只读查看」状态与自己的关闭按钮；不包裹内置面板，不使用整块 `inert`，不隐藏面板。

## 主对话已确认的边界事项（写入文件，避免转述歧义）

以下事项已由主对话拍板，change 对话据此实现：

1. ~~旧音频节点是否也要从云端画布隐藏~~ → **已确认**：不保留旧节点、不写兼容；plan 中「旧节点仍需正常渲染」的旧口径已更正。
2. ~~音频关联入口的裁剪范围~~ → **已确认纳入**，不属范围外扩张。
3. ~~视频生成的“生成声音”与参考音频~~ → **已确认保留「生成声音」**（不产生音频节点）；参考音频在云端无合法来源。
4. ~~渠道页里的音频模型配置~~ → **已确认由第 5 个 change 覆盖**，本 change 不改渠道页。

## Open Questions

无。Q1、Q2 已由用户明确为“音频节点云端整体隐藏”；Q3 已确认采用方案 A。
