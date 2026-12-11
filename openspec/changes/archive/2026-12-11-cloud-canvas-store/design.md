# Design

## Context

动机见 `proposal.md`。以下既有事实约束本次实现方式：

- 云端模式已有 `CloudSession`（`groupId`、`projectId`、可选 `canvasId`）与云端 HTTP 客户端 `services/cloud/api.ts`；`loadCloudCanvas` 目前只读取列表项与 JSON，并把文档 id 改写为项目 id。
- 云端画布存储适配器 `services/cloud/storage.ts` 只用内存文档承载 `projects.getItem/iterate`，`setItem/removeItem` 一律抛出存储错误；画布状态层因此无法保存。
- 画布保存由 `use-canvas-store` 统一调度：编辑后 `schedule` 400ms 防抖，`flushProject` 调用 `projects.setItem`，串行在途写入，状态显示已保存/待保存/保存中/未保存。
- 本地保存语义（浏览器 localforage、CLI/Desktop 文件存储）不能因本 change 改变。
- `POST /canvases` 是 multipart：`project_id`、`canvas_id`（≤64）、`title`（≤255）、`file`；不存在则创建、存在则更新同一条，owner 才能更新；后端每次保存都会新增一个 JSON 文件。
- 画布列表项包含 `isOwner`，用于区分创建者与同组其他成员。
- 未登录有两种形态（真实 HTTP 401、HTTP 200 + `code 40101`），统一出口已跳转 `https://ucgc.le.com`；`40102` 无权限；`40046` 非 owner 修改。
- 同一画布多窗口编辑按「最后一次保存生效」，不引入版本号、冲突拦截或 CRDT。

## Goals / Non-Goals

**Goals:**

- 让云端画布的编辑真正保存到后端，首次保存创建记录，后续保存更新同一条记录。
- 把保存频率压到可接受水平，并在页面隐藏/离开时尽量保存。
- 保存失败可被用户看见、可重试，权限与登录异常有明确出口。
- 非创建者不会产生「编辑了但保存不上」的体验。
- 新画布首次保存后刷新仍回到同一画布。

**Non-Goals:**

- 不做媒体上传与换链、不做界面入口裁剪、不做旧 JSON 文件清理。
- 不做离线队列、后台续传、跨窗口冲突检测或实时协作。
- 不改造本地浏览器模式与 CLI/Desktop 的保存行为，不新增画布删除入口。

## Decisions

### D1 云端保存独立成模块，不改本地存储实现

新增 `services/cloud/save.ts`：`saveCloudCanvas` 用 `FormData` 提交 `project_id`、`canvas_id`、`title`、`file`（`canvas.json`，`application/json`），复用 `cloudJson` 的同源 Cookie 与错误出口。画布内容由状态层已有的 `serializeCanvasDocument` 生成，不为云端另写一份序列化。

- 备选：改造 `services/storage/http.ts` 适配云端。→ 否决，本地路由与错误语义不同，回归面大。
- 标题：输入框限制 255 字符，保存时再按 255 截断兜底，避免后端 `40006` 卡住整个保存链路。
- 画布标识：启动时生成/沿用，长度由入口校验限制在 64 内。

### D2 云端存储适配器承接真实写入与删除映射

`createCloudStorage` 改为持有当前文档、画布标识与会话信息：

- `projects.setItem` 校验文档 id 与项目 id 一致后调用 `saveCloudCanvas`，成功后更新内存文档与最近一次 `jsonFileId`。
- `removeItem` / `deleteProject` 映射到 `DELETE /canvases/{canvas_id}?project_id=`，软删除语义与后端一致；云端界面不提供删除入口，这两个方法只保证适配器语义完整（测试清理仍直接调用后端接口）。
- 首次保存成功后若会话原本没有画布标识，则回填会话与地址栏（见 D4）。
- 其余集合继续使用浏览器实现承载本地偏好、缓存与聊天记录，不在本 change 扩到云端。

### D3 保存节奏放在状态层，本地模式保持不变

`createCanvasStore` 增加可选保存策略 `{ delay, maxWait }`，单例在 `storage.kind === "cloud"` 时传入 `{ delay: 2000, maxWait: 15000 }`，本地维持 400ms：

- 每次编辑重置 2 秒空闲计时；同时记录该画布本轮第一次变脏的时刻，用最短 15 秒上限兜底，持续编辑（如长时间拖动）也会保存一次。
- 已有 `pending` 串行机制保证同一画布同时只有一个保存在途；在途期间的编辑自然落到下一笔。
- 页面 `visibilitychange` 立即 `flush`；`beforeunload` 已有「状态非已保存则提示」逻辑继续生效。
- 备选：让云端适配器自己延迟上传。→ 否决，状态层无法知道真实保存时刻，失败与重试语义会失真。

### D4 首次保存回填画布标识与地址栏

- `loadCloudCanvas` 返回实际使用的 `canvasId` 与 `isOwner`；`startCloud` 把这些写入 `CloudSession` 与云端存储。
- 已有画布：地址栏本来就有 `canvasId`，保存沿用。
- 新画布：首次保存成功后，把生成的标识写入会话，并用 `history.replaceState` 合并 `canvasId` 查询参数；刷新即可重新读取同一条记录。
- 首次保存失败前不写地址栏，避免刷新进入不存在画布（符合 `cloud-entry` 已定语义）。
- 新画布的 owner 视为当前账号；已有画布以列表项 `isOwner === true` 判定创建者，缺失或 false 一律按只读处理，避免误放开写入。

### D5 保存失败用云端错误码贯通到提示层

`StorageError` 增加云端保存失败码：

| 码 | 场景 | 提示 |
| --- | --- | --- |
| `CLOUD_UNAVAILABLE` | 网络失败、5xx、未知错误 | 云端保存失败，请检查网络后重试 |
| `CLOUD_UNAUTHORIZED` | HTTP 401 / `40101` | 账号未登录（客户端已跳转登录页） |
| `CLOUD_FORBIDDEN` | `40102` | 当前账号没有该项目的权限 |
| `CLOUD_NOT_OWNER` | `40046` | 只有画布创建者可以保存修改 |

- `CloudApiError` 在保存模块内映射为上述 `StorageError`；状态层已经在失败分支保留脏数据并发出 `document.saveFailed`，插件事件里的 code 也随扩展。
- 状态层新增按画布的失败码，供全局提示读取；`storage-notice` 在云端按失败码展示文案，不再提示「确认保存位置可用」，并隐藏云端不适用的「另存为新画布」。
- 未登录跳转仍由 `cloudJson` 统一处理，保存模块只负责把失败映射回状态层。

### D6 非创建者只读查看

- `CanvasSession` 增加只读选项：允许选中、视口变化与订阅，阻断一切文档变更（`transact`、`updateDocument`、`beginPreview`、`undo/redo`、媒体结果写回）并返回当前快照；不产生脏数据，也就不会触发保存。
- `CanvasNode` 增加只读属性：不显示缩放角、连线端点与节点改名，禁止拖动与右键菜单；节点仍可点击选中并打开原编辑面板；节点内容中的编辑类交互关闭，图片/视频的查看与播放保留。
- 原编辑面板通过 `CanvasNodeContext.readOnly` 感知只读：富文本输入不可编辑，模型、尺寸、数量等设置与提示词库入口不可修改，参考内容只展示不可增删，展开编辑只读；面板右下角的生成/提交按钮（用户截图中红圈处）不渲染，其余查看类功能保留。
- 画布页在只读时隐藏新建菜单、底部工具栏、悬浮编辑工具条、多选工具条、右键菜单和拖放，停用写快捷键与画布标题改名；顶部常驻「他人画布，仅可查看」提示，保存状态显示为「仅可查看」。
- 第三方插件面板的写操作由会话层兜底拦截；插件界面裁剪留给第 4 个 change，不在本 change 扩大范围。

### D7 冲突与多窗口

后端是 owner 独占的 upsert，没有版本号；同一画布的保存按请求完成顺序覆盖。本 change 不读取远端版本、不比较内容、不拦截保存、不弹更新提示，与项目既有「多窗口最后保存生效」约定一致。同标签页内由状态层串行，跨标签页由后端最后写入胜出。

## Risks / Trade-offs

- **[旧 JSON 文件累积]** 每次保存都会新增一个 JSON 文件，本 change 不做产品侧清理 → COS 占用随保存次数增长。已通过减少保存频率控制增速；该事项已由主对话在 `docs/cloud-saas-plan.md` 第八节与 `todo.mdx` 登记为待决，本 change 不再评估或扩范围。
- **[离开页面无法保证上传完成]** `visibilitychange` 的保存与 `beforeunload` 提示都不能百分百保证请求完成 → 在未保存时提示用户，并在设计中接受这一浏览器的固有限制。
- **[2 秒 / 15 秒是行为边界]** 两个值已与用户确认；后续调整需重新确认。
- **[只读边界依赖会话层兜底]** 第三方插件仍可能展示写操作界面，会话层会阻断但界面表达可能不完整 → 由第 4 个 change 的入口裁剪补齐；本 change 不新增通用只读框架。
- **[标题长度]** 后端限制 255；输入框限长 + 保存前截断兜底，避免整次保存被标题卡死。
- **[真实写库]** e2e 会写生产后端 → 只操作 `group_id=3`、`project_id=61`，canvasId 带 `e2e-` 前缀，保存后删除画布与 JSON 文件，清理失败即测试失败。
- **[本机代理是额外测试设施]** 为了让页面保持生产 Origin（`https://ucgc.le.com`，不带端口）而不占用特权 443，e2e 启动一个监听 8899 的本机 CONNECT 代理：只把 `ucgc.le.com:443` 转到本机 3001 的 HTTPS 开发服务器，COS 等其它主机按真实地址直连。浏览器仍自己发起 COS 跨域请求，CORS 校验真实生效；代价是多一个测试进程与端口，Playwright 负责随测试结束回收。
- **[e2e 随机源覆盖]** 为满足 `e2e-` canvasId 前缀，测试页在初始化脚本中覆写随机源，生成的所有 id 都带 `e2e-` 前缀且由计数器保证唯一。该注入不进入业务代码，但不验证真实 nanoid 随机输出；依赖 nanoid 内部实现，若实现变化，用例会因断言「前缀」失败而显式报错，不会静默通过。

## Migration Plan

- 数据：无迁移；本地模式数据与云端记录互不影响。
- 回滚：切回上一构建产物即可，后端无 schema 变更；已上传 JSON 无需回滚。
- 兼容：`StorageError` 新增枚举值属于内部契约变更，需复核所有按 code 分支的位置；`CanvasSession` 只读选项、`CanvasNode` 只读属性与 `CanvasNodeContext.readOnly` 均为可选/新增字段，本地行为不变。

## Testing / 联调

- 沿用既有联调方式：`--host-resolver-rules` 把 `ucgc.le.com` 指向本机，HTTPS 页面 + `/drama_forge` 同源代理到真实后端，不修改系统 hosts；`playwright.config.ts` 的 `.env.e2e` 自动加载保持不动。
- 真实写用例：
  1. 新建画布 → 创建节点 → 等待已保存 → 地址栏出现带 `e2e-` 前缀的 `canvasId` → 列表出现该记录 → 读取 `jsonUrl` 校验内容 → 刷新保持。
  2. 已有画布保存：API 预置 `e2e-save-<ts>` 记录，UI 打开、修改标题/节点、保存，校验同一条记录更新且不新增。
  3. 保存节奏：短时间内连续修改两次，统计 `POST /canvases` 次数与最终内容，确认合并。
  4. 多窗口：同一记录两个页面先后保存，重载后为最后保存内容。
  5. 清理：每个写用例结束删除画布与列表返回的 `jsonFileId`；删除失败直接断言失败并打印残留标识。
- 新建画布的标识由前端生成，为满足 `e2e-` 前缀约束，写用例在页面初始化脚本中覆写本次测试会话的随机源，让生成的画布标识以 `e2e-` 开头；该注入只存在于 e2e 脚本，不进入业务代码，也不修改产品生成规则。
- e2e 页面以生产 Origin `https://ucgc.le.com` 打开：`e2e/support/cloud-origin-proxy.mjs` 在 8899 提供本机 CONNECT 代理，仅把 `ucgc.le.com:443` 隧道到本机 3001 的 HTTPS 开发服务器；COS 等其它主机仍然直连真实地址，浏览器自行完成跨域读取，不使用响应代取。测试结束后核对 8899 与 3001 均已释放。
- 其余用例可通过响应拦截覆盖只读、无权限、未登录、网络失败等难以构造的分支，但不得替代上述真实写用例。

## Open Questions

- 旧版本画布 JSON 的清理策略已由主对话在 `docs/cloud-saas-plan.md` 第八节与 `todo.mdx` 登记为待决事项；本 change 只降频、不清理，不再评估或扩范围。
- 同组非创建者是否需要在后续 change 中看到画布列表与分享入口；本 change 只保证直接打开画布时的只读边界。
