# Bug 修复对话流程

> 适用于发布后的 bug 修复。目标：修复结果、验证证据、未验证事项和交付信息全部落在仓库里，主对话直接从 change 文档和代码核验，不再需要用户在中间转述聊天内容。

## 1. 开一个新对话

- 可以固定使用一个「bug 修复」对话按批次处理：每一批只包含同一修复范围，新建一个 `fix-<slug>` change；主对话核验并归档后，再在同一个对话开始下一批。
- 如果问题分属不同模块或链路，或当前对话上下文已经过长，另开对话；不要在一个 change 里混多个不相关 bug，也不要同时开多个对话修改同一工作区。
- 开场参考本文，并给出：问题现象、复现步骤、预期结果、实际结果、影响范围（环境/项目/是否生产）。

## 2. 修复对话内必须完成的动作

1. 新建 OpenSpec change：

   ```bash
   openspec new change fix-<短描述> --description "<问题简述>"
   ```

   - 如果改变了对外行为契约：在 `specs/<capability>/spec.md` 写 delta（ADDED/MODIFIED Requirements + Scenario）。
   - 如果只是实现修复、不改变对外契约：在该 change 的 `.openspec.yaml` 中加入 `skip_specs: true`，仍保留 `proposal.md`、`design.md`、`tasks.md`；用 `openspec validate fix-<短描述> --strict` 自查。
2. 在 `proposal.md` / `design.md` / `tasks.md` 写清根因、改动范围、不做的内容和验证方式。
3. 实现并按项目规则运行 `pnpm test:e2e`（改动落在 e2e 覆盖范围内时必须跑；写库用例自清理）。
4. 在 `tasks.md` 末尾固定写下面三节，内容必须与仓库状态一致：

   ```markdown
   ## 验证结果

   - [x] 验证项一：...
   - [x] 验证项二：...
   - 命令：`pnpm test:e2e`；结果：`XX passed / X skipped`，退出码 0
   - 测试残留：...

   ## 未验证事项

   - ...（没有则写「无」；写清原因与影响）

   ## 交付记录

   - commit：`<hash>`（已推送 company/dev / 未推送）
   - 分支与范围：...
   - 生产影响：是否需要重新构建部署、生产 host 是否需要配合
   - 主对话待办：verify / archive / 合并 main / 打 tag / 登记 plan
   ```

5. 提交所有相关文件（包含该 change 目录），把 `dev` 推送到 `company/dev` 和 `origin/dev`。**不要在修复对话里合并 `main`、打 tag 或改生产发布状态**，这些必须等用户明确同意后由主对话核验并统一做。

## 3. 交棒

- 修复对话结束时，只需要保证上述 change 文档和提交已落盘；聊天里的总结不作为交接依据。
- 主对话收到「修复完成」后：
  1. 读取对应 `openspec/changes/fix-<短描述>/tasks.md` 与 git diff；
  2. `openspec validate ... --strict`，独立重跑 `pnpm test:e2e`，核对测试残留；
  3. 通过后执行 `openspec archive`，在 `docs/cloud-saas-plan.md` 登记；
  4. 需要上线时合并 `main`、按发版流程打 tag，并确认 Jenkins 重新构建部署。

## 4. 为什么这样做

- `tasks.md` 是仓库内的唯一交接凭据，不受聊天上下文是否保留影响。
- 有对应 change 才能走统一的 verify / archive；不改变契约的修复用 `skip_specs: true` 避免为了凑 delta 改无关规格。
- 未验证事项写在 change 里，主对话可以决定补测、接受风险或在发版说明里注明，不再依赖用户转述。
