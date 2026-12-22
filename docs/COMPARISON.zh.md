# 任务舱 vs Tower（以及邻居们）

你本机装着 `dsh-tower` 2.12.0。两者只在**一个想法**上重叠——「没有证据就不算完成」——其余地方完全是两条路。一句话：**Tower 是面向 Git 任务的「控制塔」，任务舱是面向任意会话的「回执本」。**

## 重叠的部分

| 想法 | Tower | 任务舱 |
|---|---|---|
| 有冻结范围的任务 | 有（plan 字段、shape 注册表） | 有（目标 + 1–12 条验收） |
| 完成前要有证据 | `tower_verify` 回执、red proof、评审结论 | `mission_evidence` 证据、stale 检测 |
| 「交付」的门禁 | 合并门禁（40 个 blocker code）+ 必需评审 | `mission_close(delivered)` 缺新鲜实测证据即拒绝 |
| 持久状态 | `.git/dsh-tower/state.json`（schema v5） | `~/.dsh/mission-deck/<会话>-<hash>.jsonl` |
| 进度视图 | `tower_inspect` + MISSIONS.md + 可选 UI bundle | 聊天卡片 + 右侧栏面板 + `/deck status` |

只看「任务 + 证据 + 门禁」，两者会很像。差别在下面。

## 任务舱不一样的地方

- **不需要 Git。** Tower 是关于代码的：worktree、分支 tip、合并。任务舱对文档、调研、运维或代码改动都成立；Git 只在存在时参与 stale 判定。
- **一条路、四个工具。** 不用进模式、不用 preset、没有 23 个工具。`/deck status` 与右侧栏面板读的是同一份 journal。
- **不做编排。** 没有 spawn、worktree、评审循环、合并；你照常用 subagent / workflow / swarm / Tower，卡片只记「交付了什么」。
- **不接管会话。** 一段约 190 字的系统提示告诉模型何时冻结/记证据/核对/关闭；Tower 在 `/tower` 后会 deny 掉 `subagent`、`workflow`、`goal`、`todo_write` 并清掉 plan mode。
- **只读界面。** 面板与 `/deck` 不改任何东西；只追加本会话的 journal（`0600`）。

## Tower 更深的地方

- worktree 隔离、评审轮次（每个 reviewer 最多 5 轮）、绑定 commit 的结论与 `tip-moved`、带 40 个稳定 blocker code 的只读 preflight、两阶段 `--no-ff` 合并、red proof A/B、「人类接受」走 `userQuestions`、shape 注册表（build / survey / artifact）、状态锁 + CAS + 恢复对账。
- 如果任务是「让这个分支安全落地」，该用 Tower，不该让任务舱去做。

## 结论

不是替代关系。重叠止步于「证据 + 完成门禁」。通用、低仪式感的会话（文档、调研、混合任务、单个功能）用任务舱更轻；多 agent 的代码交付、分支与评审用 Tower 更强。两者可以并存：任务舱只记账，从不拦别人的工具。

## 已经借鉴 / 还要借鉴的

已经采纳：实测与自述分离、提交指纹的 stale 检测、`delivered` 缺覆盖就拒绝、带类型的 outcome（`delivered` / `partial` / `abandoned`）、显式历史、只读视图（列出缺口而不是堆日志）。

下一步值得借（都很小、无依赖）：

1. **稳定错误码 + next action**：拒绝时给 `mission/unmet-acceptance` + 缺口 id，模型可以按 code 分支；Tower 的 `[tower:<code>] … next: …` 是范本。
2. **用 `git rev-parse --verify <tip>^{commit}` 校验 tip**，不让任意 hex 冒充 commit；没有 tip 的证据标成「不可验证」而不是默认新鲜。
3. **`delivered` 的人类接受**：用户要求审批时，走 `userQuestions` 的固定选项（Tower 的做法）。
4. **shape 注册表**：如果以后有 `build` / `survey` / `artifact` 这类任务类型，让状态机按类型声明，而不是到处 `if (kind === …)`。

刻意不借：worktree、合并门禁、评审轮次、23 个工具、会话接管。那些是 Tower 的地盘；照抄就是轻插件变重的开始。
