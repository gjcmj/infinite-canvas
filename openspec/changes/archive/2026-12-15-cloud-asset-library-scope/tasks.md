# Tasks

## 1. 云端资产库项目作用域

- [x] 1.1 让浏览器存储工厂支持传入资产库存储键（缺省保持原键），并让云端存储适配器用当前会话 `project_id` 生成资产库分区键；验证：同项目不同画布读取同一键，不同项目读取不同键，本地模式不带参数时仍使用原键。
- [x] 1.2 确保 `state` 读写、持久化中间件、`readAssetsForSync` 与 `editAssetLibrary` 使用同一分区键，且其它 `state` 键不受影响；验证：源码检索所有资产库读写路径并运行相关云端用例。

## 2. 端到端用例

- [x] 2.1 新增 `e2e/cloud-asset-library-scope.spec.ts`，并在 `playwright.config.ts` 的 `cloud` project 匹配规则中加入该文件；验证：`pnpm test:e2e` 能运行新用例。
- [x] 2.2 编写真实联调用例：在 `group_id=3`、`project_id=61` 的画布 A 上传 `e2e-` 前缀图片并登记资产，打开同项目画布 B 断言资产库可见；结束清理画布、JSON 文件与上传媒体文件；验证：用例通过且 `GET /canvases?project_id=61`、`GET /files?store_name=e2e-&pageSize=200` 无本次残留。
- [x] 2.3 编写不同项目隔离用例：用路由拦截仅构造第二个项目的 `/projects/{id}` 元数据，断言项目 61 的资产不会出现在该项目资产库；不向其它真实项目发起写请求；验证：用例通过。
- [x] 2.4 运行 `pnpm test:e2e`，确认本地组与云端组全部通过并保留 `test-results/` 证据；验证：原始输出与截图/报告可查。

## 3. 文档与交接

- [x] 3.1 在 `CHANGELOG.md` 的 `Unreleased` 追加一条 `[调整]` 记录；核对 `apps/docs/content/docs/progress/todo.mdx` 与 `pending-test.mdx` 是否需要更新。
- [x] 3.2 运行 `openspec validate cloud-asset-library-scope --strict`；验证：无 error 与 warning。
- [x] 3.3 按实现与用例阶段分别提交 git；验证：提交只包含本 change 涉及文件。
- [x] 3.4 填写本文末尾「## 未验证事项」，逐项说明未自动覆盖或未执行的内容与原因；验证：与聊天回报一致。

## 未验证事项

- 资产库跨设备、跨账号共享未实现：资产库仍是本机元数据，按规划不属于本 change；已自动验证的“同项目共享”限于同一浏览器会话内。
- 不同项目隔离用例的第二个项目通过路由拦截仅构造 `/projects/999999` 元数据，未读取或写入其它真实项目（测试写约束只允许 `project_id=61`）；项目 61 的资产库使用真实存储与真实云端上传。
- 旧版云端全局资产库（未分区键）的数据不迁移、不展示，e2e 未构造旧数据验证；项目未上线，按不兼容旧数据约定处理。
- 未执行构建（按项目约定由用户发版前执行）；本轮执行了 `tsc -p packages/workbench/tsconfig.json --noEmit` 与 `tsc -p packages/shared/tsconfig.json --noEmit`，本次改动文件无新增类型错误（`packages/workbench` 有 26 条既有历史错误，`packages/shared` 为 0 条）。
- `pnpm test:e2e` 中既有云端真实视频生成用例因未设置 `CLOUD_REAL_VIDEO` 跳过（1 skipped），不属于本 change 的验证范围。
