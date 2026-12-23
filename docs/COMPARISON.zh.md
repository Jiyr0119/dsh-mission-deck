# 任务舱 vs Tower（以及邻居们）

你本机若装了 `dsh-tower`，两者只在**一个想法**上重叠——「没有证据就不算完成」——其余地方完全是两条路。一句话：**Tower 是面向 Git 任务的「控制塔」，任务舱是面向任意会话的「回执本」。**

## 重叠的部分

| 想法 | Tower | 任务舱 |
|---|---|---|
| 有冻结范围的任务 | 有（plan 字段、shape 注册表） | 有（目标 + 1–12 条验收） |
| 完成前要有证据 | `tower_verify` 回执、red proof、评审结论 | `mission_evidence` 证据；实测绑定 HEAD，带 `stale` / `unverifiable` 判定 |
| 「交付」的门禁 | 合并门禁（40 个 blocker code）+ 必需评审 | `mission_close(delivered)` 缺新鲜实测证据，或 `gate` / `review` / `acceptance` 策略未通过，即拒绝 |
| 持久状态 | `.git/dsh-tower/state.json`（schema v5） | `~/.dsh/mission-deck/<会话>-<hash>.jsonl` |
| 进度视图 | `tower_inspect` + MISSIONS.md + 可选 UI bundle | 聊天卡片 + 右侧栏面板 + `/deck status` + 任务条 |

只看「任务 + 证据 + 门禁」，两者会很像。差别在下面。

## 任务舱不一样的地方

- **跑起来不强制 Git，交付需要 Git。** Tower 是关于代码的：worktree、分支 tip、合并。任务舱对文档、调研、运维或代码改动都成立；让证据可核验的是 Git。Git 仓库里实测证据自动绑定 HEAD（HEAD 走过就标 `stale`）；没有可验证指纹的记录、以及非 Git 工作区里的所有实测记录，都是 `unverifiable`、永不算覆盖，所以非 Git 任务只能以 `partial` / `abandoned` 收尾，不能 `delivered`。
- **一条路、七个工具。** 不用进模式、不用 preset、没有 23 个工具：四个核心工具（`mission_start`、`mission_plan`、`mission_evidence`、`mission_status`）、`mission_close`，以及复核对 `mission_review` / `mission_verdict`（`mission_verdict` 只给 reviewer 用）。`/deck status` 与右侧栏面板读的是同一份 journal。
- **不做编排。** 没有 `tower_spawn`、worktree、评审循环、合并，也不接管会话。`mission_review` 通过 Host 的 `subagents` 服务拉起一个只读复核子 agent 来判断任务卡；简报要求它只读、只调 `mission_verdict`，但平台层没有工具白名单。你照常用 subagent / workflow / swarm / Tower，卡片只记「交付了什么」。
- **不接管会话。** 一段简短的常驻系统提示告诉模型何时冻结、提交计划、记证据（并说明 Git 证据会自动绑定 HEAD）、发起复核、核对、关闭；Tower 在 `/tower` 后会 deny 掉 `subagent`、`workflow`、`goal`、`todo_write` 并清掉 plan mode。
- **只读界面，用户独占决定权。** 面板与 `/deck` 的读路径不改任何东西；唯一的写是本会话 journal、journal 目录下的归档卡与 reviewer 映射（`0600`），以及用户自己的 `/deck approve|reject|resume` 决定。
- **界面更安静（v0.7）。** 记账类调用（`mission_start`、`mission_evidence`、`mission_plan`、`mission_review`）在聊天里只显示一行紧凑摘要；只有 `mission_status` 与 `mission_close` 显示完整卡。输入框上方的任务条只在任务未关闭时显示，绝不自己打开右侧栏标签页；面板仍只读、可见时轮询。
- **证据可核验（v0.7）。** 显式 `tip` 校验为真实提交；`file` 引用必须存在；缺指纹记为 `unverifiable`，不再默默当新鲜；`note` 仍是自述、永不算覆盖。`review: required` 需要当前证据摘要上的新鲜 `pass`，迟到的旧 reviewer 不能覆盖新裁决。

## Tower 更深的地方

- worktree 隔离、评审轮次（每个 reviewer 最多 5 轮）、绑定 commit 的结论与 `tip-moved`、带 40 个稳定 blocker code 的只读 preflight、两阶段 `--no-ff` 合并、red proof A/B、「人类接受」走 `userQuestions`、shape 注册表（build / survey / artifact）、状态锁 + CAS + 恢复对账。
- 如果任务是「让这个分支安全落地」，该用 Tower，不该让任务舱去做。

## 结论

不是替代关系。重叠止步于「证据 + 完成门禁」。通用、低仪式感的会话（文档、调研、混合任务、单个功能）用任务舱更轻；多 agent 的代码交付、分支与评审用 Tower 更强。两者可以并存：任务舱只记账，从不拦别人的工具——只是它自己的 `delivered` 需要可核验的证据，非 Git 工作只能以 `partial` / `abandoned` 收尾。

## 已经借鉴 / 还要借鉴的

已经采纳：

- 实测与自述分离、提交指纹的 stale 检测、`delivered` 缺覆盖就拒绝、带类型的 outcome（`delivered` / `partial` / `abandoned`）、显式历史、只读视图（列出缺口而不是堆日志）；
- 0.2.1：**稳定错误码 + next action**（`[mission:<CODE>] … next: …`，如 `UNMET_ACCEPTANCE` 带缺口 id）与 **tip 提交校验**（`git rev-parse --verify <tip>^{commit}`，归一化为完整 sha；非提交用 `TIP_NOT_COMMIT` 拒绝）；
- 0.4：**人类接受**（`userQuestions` 固定选项，工具参数无法伪造）；
- 0.6：**独立复核子 agent**（`mission_review` / `mission_verdict`）与 `review: required` 门禁——只对任务卡做单次只读复核，不是多轮分支评审；
- 0.7：**自动绑定 HEAD + `unverifiable` 证据**（无可验证指纹永不算覆盖；`file` 引用做存在校验）、**复核会话绑定**（迟到/被取代的 reviewer 不能覆盖新裁决；新一轮复核清掉旧映射）、**`canClose` 对齐关闭门禁**、**界面降噪**（不自动开标签页、任务条仅进行中显示、聊天卡紧凑摘要）。

下一步仍值得借：

1. **shape 注册表**：如果以后有 `build` / `survey` / `artifact` 这类任务类型，让状态机按类型声明，而不是到处 `if (kind === …)`。

刻意不借：worktree、合并门禁、分支评审轮次、23 个工具、会话接管。那些是 Tower 的地盘；照抄就是轻插件变重的开始。
