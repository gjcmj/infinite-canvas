# Proposal

## Why

云端入口（`cloud-auth-identity`）、画布保存（`cloud-canvas-store`）与媒体文件（`cloud-media-files`）已归档，画布现在可以打开、保存并携带媒体。但画布页与配置面板仍保留着本地版的完整入口：

- 画布左上角菜单里的「主页」「我的画布」「导出当前画布」指向本地工作台页面与本地导出能力；云端只暴露画布页，点击后要么跳回不存在的页面，要么导出本机数据，形成断链。
- 右上角 Agent 入口会打开依赖本地聊天与工具链的 Agent 面板；云端没有对应的模型与工具网关，入口存在即误导。
- 配置面板里的「Agent配置」「插件」「本地代理」「对象存储」「提示词来源」「本地存储」都作用于本机浏览器或 CLI/Desktop 能力，云端打开后没有使用场景；底部「导入配置 / 导出配置」还会读写含密钥的配置文件，与云端账号体系冲突。
- 「偏好设置」里的「默认音频模型」属于云端本期不提供的音频生成能力。
- **音频节点在云端必须整体隐藏**：云端本期不提供音频能力，但当前仍可从创建菜单、上传/拖入、素材库插入、复制/粘贴、Agent/MCP 与插件命令等路径建立音频节点。只隐藏菜单入口不足以满足“云端不出现音频节点”的要求，所有插入路径都要收口。
- 只读画布下，第三方插件提供的节点面板仍渲染可点击的编辑控件与提交按钮；会话层已阻断写入，但界面没有对应状态，用户点了没有反应。

这些都不是新功能，而是云端形态下必须收口的入口。第 4 个 change 只做入口裁剪，不删除任何功能代码，本地浏览器模式与 CLI/Desktop 保持完整能力。

## What Changes

- **画布菜单裁剪**：云端隐藏 `builtin:home`（主页）、`builtin:projects`（我的画布）与 `builtin:export`（导出当前画布）；菜单其余项（撤销、重做、插件扩展项）保持。
- **Agent 入口裁剪**：云端隐藏右上角 `builtin:agent`；Agent 面板与内置聊天不再有画布内入口。Agent 组件本身保留，不做删除。
- **配置面板裁剪**：云端只保留「渠道」「外观」「偏好设置」三个页签；隐藏 `builtin:external-agent`、`builtin:plugins`、`builtin:local-proxy`、`builtin:object-storage`、`builtin:prompt-sources`、`builtin:local-storage`；底部「导入配置 / 导出配置」一并隐藏。渠道页本 change 不改行为，留给第 5 个 change 改为只读网关。
- **偏好设置裁剪**：云端不显示「默认音频模型」，并隐藏音频生成可选项（声音、格式、语速）；图片、视频、文本的默认模型与选项不变。
- **关联入口收口**：云端媒体选择器与拖入过滤音频；画布素材面板不再接受音频添加、素材选择器不再提供音频筛选；音频节点的上传/替换入口不出现。
- **音频节点不可插入**：云端不提供任何音频节点建立路径：内置音频节点定义置 `showInCreateMenu: false`；创建菜单（画布创建、连线创建、底部节点区、扩展菜单）不再出现音频；导入、拖入、替换、素材库插入、复制/粘贴、插件命令与 Agent/MCP 的文档操作统一拒绝新增音频节点；音频文件不上传并给出提示；节点面板不展示音频生成入口。**由于项目未上线、无历史数据，云端画布不会出现音频节点，因此不写旧节点渲染兼容、不做迁移或清理兜底。**
- **只读插件面板收口**：只读画布下，第三方插件提供的节点面板以只读方式呈现，编辑控件与提交按钮被禁用或隐藏，与内置面板的只读语义一致。
- **可回退**：以上裁剪只在云端模式生效；本地浏览器模式、CLI/Desktop 的入口、页签与音频节点保持原样，不删除任何功能代码。

明确不做：删除音频节点组件或驱动、修改后端接口、路由级页面裁剪（已由 `cloud-entry` 承接）、模型网关与余额（第 5 个 change）、云端存储清理入口、插件在云端的安装/启停替代入口、旧数据兼容或迁移（云端不存在含音频节点的画布）、视频生成的“生成声音”开关（它不产生音频节点）。

## Capabilities

### New Capabilities

- `cloud-canvas-surface`: 云端画布页暴露的入口集合：画布菜单、Agent、配置面板页签与导入导出、偏好设置项、音频节点创建边界，以及本地模式的完整保留。

### Modified Capabilities

- `cloud-entry`: 「非创建者只读查看」扩展到第三方插件提供的节点面板，要求其编辑控件与提交按钮同样禁用或隐藏。

## Impact

- 云端模式判定：`packages/workbench/src/services/cloud/session.ts`（新增只读、无副作用的 `isCloudMode`）。
- 画布菜单与 Agent：`packages/workbench/src/pages/canvas/hooks/use-canvas-project-menu.tsx`、`use-canvas-project-export.tsx`、`packages/workbench/src/components/layout/builtin-application-actions.tsx`。
- 配置面板：`packages/workbench/src/components/layout/app-config-modal.tsx`、`config-preferences.tsx`。
- 音频节点边界：`packages/workbench/src/lib/canvas/node-registry.ts`、`node-creation-menus.tsx`、`media-import.ts`、`asset-insert.ts`、`canvas-session.ts`（文档操作层统一拒绝新增音频节点）、`clipboard.ts`、`node-actions.ts`；节点面板入口在 `packages/workbench/src/pages/canvas/hooks/use-plugin-host.tsx`。
- 音频关联入口：`use-media-picker.ts`、`pages/canvas/project.tsx`（拖入过滤）、`components/canvas/side-panel/assets.tsx`、`asset-picker-modal.tsx`、`components/canvas/nodes/builtin-media-tools.tsx`、`components/layout/config-preferences.tsx`。
- 错误契约：`packages/shared/src/plugins.ts` 新增云端音频拒绝提示码。
- 只读插件面板：`use-plugin-host.tsx` 中第三方 `Panel` 的渲染包装。
- 测试：新增 `e2e/cloud-canvas-surface.spec.ts` 与本地组入口断言；扩展 `playwright.config.ts` 云端分组匹配；e2e 通过 IndexedDB 注入测试插件，不新增产品测试钩子。
- 文档：`CHANGELOG.md`、`apps/docs/content/docs/progress/todo.mdx`、`pending-test.mdx` 按实际变更核对。
- 不影响：后端、画布保存与只读语义、媒体上传与换链、插件运行时与插件体系、模型调用协议、CLI/Desktop。

## 主对话已确认的边界事项

以下 4 项已由主对话拍板并写入 `design.md`：

1. ~~旧音频节点是否也要从云端画布隐藏~~ → **已确认：不保留旧节点，也不写兼容**。项目未上线、云端不存在含音频节点的画布。
2. ~~音频关联入口的裁剪范围~~ → **已确认纳入**：素材面板音频添加/筛选、素材选择器音频筛选项、音频工具栏的上传/替换、偏好设置音频生成可选项都在本 change 收口。
3. ~~视频生成的“生成声音”与旧音频参考~~ → **已确认**：保留「生成声音」（不产生音频节点）；参考音频在云端没有合法来源，随音频资产收口。
4. ~~渠道页音频模型配置~~ → **已确认由第 5 个 change 覆盖**，本 change 不改渠道页。

详见 `design.md`「待主对话确认的事项」。

