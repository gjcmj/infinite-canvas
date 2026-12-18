<p align="center">
  <img src="docs/logo.png" width="96" alt="infinite-canvas logo">
</p>

<h1 align="center">无限画布 · 云端 SaaS 版</h1>

本仓库是公司内部基于上游 [infinite-canvas](https://github.com/basketikun/infinite-canvas)（MIT）二次开发的云端 SaaS 分支。Web 端默认进入云端模式；账号、团队、项目、画布与媒体由后端管理，模型调用统一走后端系统网关。

本仓库当前只维护与部署云端 Web 版；CLI / Desktop 本地版不在本文档与发布范围内。

## 一期能力

一期已完成并归档 6 个 openspec change：

| 阶段 | change | 交付 |
| --- | --- | --- |
| 1 | `cloud-auth-identity` | 云端入口（同源 `sso_tk` Cookie）、团队/项目/画布上下文、已有画布只读加载、未登录跳转与可见页面收敛 |
| 2 | `cloud-canvas-store` | 画布按后端保存（空闲 2 秒、最长 15 秒）、首次保存创建远端画布、保存失败提示与同组只读 |
| 3 | `cloud-media-files` | 媒体上传后端对象存储并只保存对象键、按需批量换链、浏览器本地缓存、过期/403 重签与失败提示 |
| 4 | `cloud-canvas-surface` | 云端画布与配置面板裁剪（只保留渠道、外观、偏好设置）、隐藏音频节点与 Agent/内置聊天入口、只读插件面板 |
| 5 | `cloud-model-gateway` | 渠道收敛为只读系统网关、模型选择由网关清单驱动、余额展示、文本/图片/视频三类生成走网关 |
| 6 | `cloud-asset-library-scope` | 资产库按项目分组，同一项目的多个画布共享同一份资产 |

## 云端模式约定

- 后端地址：`https://ucgc.le.com/drama_forge/v1`；登录入口：`https://ucgc.le.com`。身份复用后端 `sso_tk`（同源 Cookie，前端不读取、不存储、不传递 token）。
- 数据存储：云端画布、媒体与资产保存在后端，浏览器只保留媒体等本地缓存。
- 模型：只走系统网关并展示团队余额，不保存浏览器侧的模型密钥。
- 可见范围：云端只保留画布页，隐藏主页、我的画布、导出、内置聊天/Agent、插件、提示词来源、对象存储等入口。
- 暂不支持：实时协作、账号与计费、旧本地数据迁移；画布同组非创建者只读；画布历史版本/回退、资产库跨设备同步属于二期。

## 开发

需要 Node.js 22 或更高版本，使用 pnpm 12.6.0：

```bash
git clone git@legitlab.letv.cn:ucai/canvas.git
cd canvas
git checkout dev
pnpm install --frozen-lockfile
pnpm dev:web
```

`pnpm dev:web` 默认启动云端模式；仅在需要对比本地版能力时，显式设置 `VITE_RUNTIME_MODE=local`。

### 端到端测试

```bash
pnpm test:e2e
```

云端组需要本地 `.env.e2e` 提供 `CLOUD_SSO_TK`（该文件不提交）；测试基线为 `group_id=3`、`project_id=61`。写用例必须使用 `e2e-` 前缀并清理产生的画布与文件；云端验收只认 `e2e/*.spec.ts` 的 Playwright 实跑结果。

## 构建与部署

- Web 构建：`VITE_BASE=/canvas/ pnpm --filter @infinite-canvas/web build`，产物在 `apps/web/dist`，静态资源前缀为 `/canvas/`（部署在 `https://ucgc.le.com/canvas`）。
- 公司构建：见 [Jenkinsfile](Jenkinsfile)，使用 `reg-sre.lecloud.com/usercenter/node-cn:24` 执行 pnpm 安装与 Web 构建，产物发布到 `/letv/mount/drama-forge/canvas-fe`（保留部署目录已有的 `static/`）。
- [Dockerfile](Dockerfile) 只定义 `node-cn:24` 构建阶段，不包含运行用镜像。

## 文档

- 云端 SaaS 规划、change 边界与未验证台账：[docs/cloud-saas-plan.md](docs/cloud-saas-plan.md)
- 对外行为契约：`openspec/specs/`（`cloud-entry`、`cloud-canvas-store`、`cloud-media-files`、`cloud-canvas-surface`、`cloud-model-gateway`、`cloud-asset-library-scope`）
- 各阶段历史记录：`openspec/changes/archive/`
- Bug 修复对话流程与交接模板：[docs/bugfix-workflow.md](docs/bugfix-workflow.md)
- 上游通用文档保留在 `apps/docs/`（内容以本地版为主；与云端行为的差异以本 README 和 `docs/cloud-saas-plan.md` 为准）

## 开源协议

本项目基于 MIT 协议的上游项目二次开发，许可证见 [LICENSE](LICENSE)；保留原作者信息与前端页面标识。
