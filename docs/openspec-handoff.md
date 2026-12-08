# OpenSpec 交接摘要（infinite-canvas → 云端 SaaS）

> 用途：新会话第一句直接 `@docs/openspec-handoff.md 按这份交接执行`。
> 定稿：2026-12-08，由用户与 agent 共同确认。

## 一、环境（已装好，不要重装、不要改全局配置）

- openspec 2.3.0 已装在 `/opt/homebrew/bin/openspec`（已在 PATH）
- 全局 profile = custom，12 个 workflow 全选 → 每个新项目 init 生成 13 个 skill
- 全局配置 `~/.config/openspec/config.json`，除非用户明确要求否则不要修改
- 技能是项目级的：必须在项目目录内 init，DSH 才会发现 `.agents/skills`
- 如需关闭匿名统计：`openspec config set telemetry.enabled false`

## 二、语言

- 本项目 init 时加 `--language 中文`（写入项目 `openspec/config.yaml` 的 context）
- 已 init 过的项目不能再加该参数，改为手动往 `config.yaml` 的 context 补三行

## 三、项目与目标

已知事实（可直接使用）：

- 项目：本地开源无线画布 infinite-canvas 的 fork
- 本地克隆：`/Users/ky/Workspace/le/Canvas/infinite-canvas`
- 分支约定：main 只镜像上游 `basketikun/infinite-canvas`；所有二开提交落在 `dev`
- 工具链：pnpm 12.6.0，依赖已装；Docker 仅作可选的干净验证通道
- 目标：把本地单机版画布改为云端 SaaS(多用户、多租户), 需要深入理解本地源码, 尤其插件机制等做到最小侵入改动.
- 项目现状（2026-12-08 核对）：`dev` 分支，工作区干净；尚无 `openspec/`；
  `.agents/skills/` 已有 `frontend-design`、`vercel-react-best-practices` 两个非 OpenSpec 技能，
  init 只会新增 `openspec-*`，不会删除它们（预期总数 2 + 13 = 15）

待 explore 后才确认（现在不要假设，不要写进 proposal）：

- 第一期做哪几块、优先级排序（账号/组织、云端存储、实时协作、分享权限、计费……）
- 明确不做什么（非目标清单）
- 画布数据模型如何云端化、旧本地数据怎么迁移
- 实时协作模型：冲突合并方式、断线恢复、是否支持离线
- 部署形态与成本上限、合规要求（私有化？数据驻留？）
- 一期验收标准（怎样算可用）

探索纪律：

- 先 explore（只读、不改文件、不写代码），产出四样东西：
  现状盘点 / 候选方案与取舍 / 风险与未知 / change 拆分建议
- 拆分清单经用户确认后，才 propose 第一个 change
- proposal 里的范围与非目标，必须来自用户确认；不要用通用 SaaS 模板自行填充

## 四、参考资料（只读输入，不等于需求事实）

### 4.1 后端接口文档

- 位置：`docs/backend-api/`（本地参考，已加入 `.gitignore`，不随仓库提交）：
  - `AI模型代理服务API文档.md`：模型代理服务接口
  - `AI漫剧接口文档-项目类型与无限画布.md`：漫剧与画布相关接口、项目类型
  - `兼容接口测试cURL.md`：兼容性测试的 cURL 样例
  这三份是 explore 的必读输入；文档与实现不一致时以实现为准
- 状态：后端已实现，文档以现有实现为准；它是当前系统的既有能力，作为 explore 盘点的基线
  - 文档与代码/实际调用不一致时，以实现对得上的一方为准，并把差异单独列给用户确认
  - 文档可能滞后于实现，不允许只凭文档推断行为
- 可变更：接口可以按项目需要调整（新增、改字段、改语义），但必须走流程：
  1. 提出变更点与理由
  2. 后端同学确认（具体由谁拍板以用户指定为准）
  3. 更新接口文档
  4. 在 `design.md` 记录变更与影响
  不得在实现中静默偏离文档；未确认的调整一律标为「待确认」，不写进 spec
- 使用方式：
  - explore 阶段通读并纳入现状盘点，列出「文档 / 代码 / 需求」三方不一致点
  - 接口的字段、路径、错误码、鉴权方式属于实现约束，只进 `design.md`，不进 `spec.md`
  - spec 只写对外可观察行为；接口细节以文档与实现为准，不要自己发明
  - 文档缺失或矛盾的地方停下来列问题给用户，不要用通用约定补全
  - 需要后端新增的接口，作为 `tasks.md` 里明确的依赖项，不要假设它已存在
- 读不到的情况：外部链接需要登录时先告诉用户，由用户导出到仓库或贴关键片段；
  没有原文时不得凭记忆或推测编写接口相关内容

### 4.2 其他参考资料（如有，同样只读处理）

- 现有项目的 README / 架构说明 / 部署脚本
- 旧本地版的数据样例（用于迁移分析）
- 产品原型或截图（只作参考，不替代文字需求）

## 五、流程（顺序不要跳）

0. `openspec init --tools dsh --language 中文 --scope project`
1. explore：只读盘点现状（含接口文档与代码）→ 候选方案与风险 → change 拆分清单
   （含边界与依赖顺序），交用户确认；此阶段不改任何文件
2. propose 第一个 change（一次只做一个）
3. 用户审阅 proposal + specs，design/tasks 扫一眼；要改就 update-change
4. apply：按 tasks 改代码并勾选
5. verify：核对实现与规格一致
6. sync：把 delta 合并进主 specs
7. archive：移入 `changes/archive`
8. 下一个 change 重复 2–7；全部完成后可 bulk-archive

## 六、边界

- 未经用户说「开始实现」不要 apply，也不要改业务代码
- 不要一次 propose 整个 SaaS；一个 propose 只对应一个 change
- 不要动 default-workspace 或其他工作区；项目文件只落在本项目目录
- 产物正文用中文，结构标题与 SHALL/MUST 保留英文
- 接口文档只读：不要修改后端同学维护的文档，有异议列出来找用户确认

## 七、交付要求

- propose 完先跑 `openspec validate --strict` 自查
- 把需要用户拍板的点压缩到不超过 3 条，附推荐答案，不要让用户通读四份文档
- 涉及接口与文档冲突的，单独列出「冲突点 + 两方说法 + 建议」

## 八、自检

- `openspec --version` → 2.3.0
- `openspec config list` → profile: custom
- 当前项目 `openspec list` 能正常返回

## 九、首轮停点

- 先只做第 0 步 init，完成后停下来汇报：生成了哪些文件、技能数量（应为 15）、
  `openspec list` 是否正常、`config.yaml` 的中文 context 是否写入
- 等用户确认后再进 explore

## 十、测试与验证

- 端到端为唯一可接受的验收方式：改动必须用 Playwright 用例验证，不接受「人工逐项点」作为验收依据
- 用例位置 `e2e/*.spec.ts`，配置 `playwright.config.ts`；运行 `pnpm test:e2e`
- 首次或换机器需安装浏览器：
  `PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright pnpm exec playwright install chromium`
- 断言以可观察行为为准（DOM 状态、接口响应、页面文案、持久化结果）；画布类视觉结果用关键状态断言 + 截图留证
- 证据：保留 `test-results/` 下的报告与截图路径，写进交付说明；没有跑过不许写「已验证」
- 每个 change 在 `tasks.md` 里写明：新增/更新哪些 e2e 用例、跑哪条命令、看什么结果
- OpenSpec 侧收尾：`openspec-verify-change` 核对实现与规格一致 + `openspec validate --strict` 校验规划文件
- 不得关闭用户已打开的浏览器窗口或标签页；Playwright 使用独立无头实例，不干扰用户页面
