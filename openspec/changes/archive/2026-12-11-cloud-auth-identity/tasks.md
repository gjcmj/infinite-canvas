# Tasks

## 1. 云端模式骨架

- [x] 1.1 在共享运行模式契约中新增云端模式取值，并复核全部模式比较点（验证：`grep -rn "kind === \"server\"\|kind: \"browser\"" packages apps` 逐条确认没有把云端误并入本地判断）
- [x] 1.2 新增云端启动路径，注入云端能力实现，不改动现有 browser / server 两个启动入口（验证：CLI 与本地启动入口的调用关系保持不变）
- [x] 1.3 增加构建期模式开关并默认云端，仅显式关闭时回到浏览器本地模式（验证：不设开关启动后直接进入云端画布入口；显式关闭后首页仍是本地工作台）
- [x] 1.4 按模式拆分 Playwright 运行方式：本地组显式关闭云端、云端组显式开启（验证：`pnpm test:e2e` 中既有 `smoke.spec.ts` 仍在本地模式下通过，云端组用例以云端模式启动）

## 2. 云端客户端与未登录出口

- [x] 2.1 新增云端 HTTP 客户端模块，统一 `/drama_forge/v1` 基地址与同源 Cookie 请求，不修改 `packages/workbench/src/services/storage/http.ts`（验证：本地模式调用路径与其路由前缀保持不变）
- [x] 2.2 实现统一响应处理：HTTP 401 与 `data.code === 40101` 均跳转 `https://ucgc.le.com`；`40102` 只提示不跳转（验证：e2e 用例覆盖两种未登录形态与 40102 分支）
- [x] 2.3 新增 e2e 用例 `e2e/cloud-entry.spec.ts`：拦截后端响应模拟 `40101`，断言页面跳转到 `https://ucgc.le.com`（验证：`pnpm test:e2e` 中该用例通过）

## 3. 上下文与只读加载

- [x] 3.1 从 `localStorage` 读取 `groupId` 与 `projectId`，按正整数校验；从地址栏读取可选 `canvasId`（验证：缺失或非法时页面给出提示且不加载画布）
- [x] 3.2 进入画布前只读校验项目类型为画布项目（`projectKind=2`），不匹配时阻断并提示（验证：以工作流项目注入时，页面不进入画布并提示项目类型不支持）
- [x] 3.3 有 `canvasId` 时按项目画布列表定位该条并下载其内容，校验文档结构后渲染；文档 id 统一改写为项目 id（验证：e2e 中画布不存在时明确提示，不做空白降级）
- [x] 3.4 无 `canvasId` 时以空白画布进入，生成项目内唯一画布标识，且不向远端写入（验证：e2e 中不带 `canvasId` 仍能进入画布页）
- [x] 3.5 在 `e2e/cloud-entry.spec.ts` 覆盖缺失上下文、项目类型不匹配、画布不存在三类阻断（验证：`pnpm test:e2e` 中三条用例通过）

## 4. 可见页面范围

- [x] 4.1 云端模式只注册画布路由，非画布路径重定向回画布入口（验证：直接访问 `/create` 时回到 `/canvas/{projectId}`，且不出现主导航）
- [x] 4.2 在 `e2e/cloud-entry.spec.ts` 增加页面范围用例，断言非画布路径不可达（验证：`pnpm test:e2e` 中该用例通过）

## 5. 集成验收

- [x] 5.1 运行 `pnpm test:e2e` 并记录结果与 `test-results/` 下的失败截图路径（验证：实际执行 6 条用例全部通过）
- [x] 5.2 用浏览器级 DNS 覆盖（`--host-resolver-rules=MAP ucgc.le.com 127.0.0.1`）+ HTTPS 页面 + `/drama_forge` 同源代理连真实后端，真实登录态进入项目 `61`（`projectKind=2`、`group_id=3`）（验证：`pnpm test:e2e` 中「真实登录态进入画布」用例通过，不修改系统 hosts）
- [x] 5.3 运行 `openspec validate cloud-auth-identity --strict` 确认规划文件有效（验证：命令输出为 valid）

## Workflow follow-up

- 用户审阅 proposal 与 specs 后进入 apply；实现完成再走 verify / sync / archive。
- 云端保存尚未接入：编辑后保存会明确失败，属预期中间态，由 `cloud-canvas-store` 承接。
- 后续 change 的写请求限于测试项目 `projectId=61`、`groupId=3`，并需清理产生的画布与文件。
