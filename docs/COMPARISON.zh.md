# 任务舱 vs Tower（以及邻居们）— v0.10.1

你本机若装了 `dsh-tower`，两者只在**一个想法**上重叠——「没有证据就不算完成」——其余地方完全是两条路。一句话：**Tower 是面向 Git 任务的「控制塔」，任务舱是面向任意会话的「回执本」。**

## 重叠的部分

| 想法 | Tower | 任务舱 |
|---|---|---|
| 有冻结范围的任务 | 有（plan 字段、shape 注册表） | 有（目标 + 1–12 条验收；可选计划只记录、不审批） |
| 完成前要有证据 | `tower_verify` 回执、red proof、评审结论 | `mission_evidence` 证据；实测绑定 HEAD，带 `stale` / `unverifiable` 判定 |
| 「交付」前的检查 | 合并门禁（40 个 blocker code）+ 必需评审 | `mission_close(delivered)` 缺新鲜实测证据，或 `review` / `acceptance` 关闭策略未通过，即拒绝 |
| 持久状态 | `.git/dsh-tower/state.json`（schema v5） | `~/.dsh/mission-deck/<会话>-<hash>.jsonl` |
| 进度视图 | `tower_inspect` + MISSIONS.md + 可选 UI bundle | 聊天卡（只读快照）+ 右侧栏唯一实时「任务卡」+ 悬浮摘要 + `/deck status` + 任务条 |

只看「任务 + 证据 + 检查」，两者会很像。差别在下面。

## 任务舱不一样的地方

- **跑起来不强制 Git，交付需要 Git。** Tower 是关于代码的：worktree、分支 tip、合并。任务舱对文档、调研、运维或代码改动都成立；让证据可核验的是 Git。Git 仓库里实测证据自动绑定 HEAD（HEAD 走过就标 `stale`）；没有可验证指纹的记录、以及非 Git 工作区里的所有实测记录，都是 `unverifiable`、永不算覆盖，所以非 Git 任务只能以 `partial` / `abandoned` 收尾，不能 `delivered`。
- **一条路、七个工具。** 不用进模式、不用 preset、没有 23 个工具：四个核心工具（`mission_start`、`mission_plan`、`mission_evidence`、`mission_status`）、`mission_close`，以及复核对 `mission_review` / `mission_verdict`（`mission_verdict` 只给 reviewer 用）。`/deck status` 与右侧栏「任务卡」读的是同一份 journal。
- **不做编排。** 没有 `tower_spawn`、worktree、评审循环、合并，也不接管会话。`mission_review` 通过 Host 的 `subagents` 服务拉起一个只读复核子 agent 来判断任务卡；简报要求它只读、只调 `mission_verdict`，但平台层没有工具白名单。你照常用 subagent / workflow / swarm / Tower，卡片只记「交付了什么」。
- **计划审批归 DSH plan mode，不归任务卡。** 批准计划是 DSH 的事：`/plan` 让模型通过 `exit_plan_mode` 呈交计划，用户在那次评审里批准或要求修改。`mission_plan` 只在任务卡上记录计划，永不拦证据、永不拦关闭，任务舱也不读取 plan-mode 状态。v0.4 曾自带一套计划门禁与 `/deck approve` / `/deck reject` 命令；v0.8 已移除（breaking），避免在 DSH plan mode 旁边再放第二套审批机制。
- **不接管会话。** 一段简短的常驻系统提示告诉模型何时冻结、在卡上记录计划、记证据（并说明 Git 证据会自动绑定 HEAD）、发起复核、核对、关闭；Tower 在 `/tower` 后会 deny 掉 `subagent`、`workflow`、`goal`、`todo_write` 并清掉 plan mode。
- **只读界面，用户独占决定权。** 面板与 `/deck` 的读路径不改 journal、会话或工作区（平台解析会话目录时的 `ensure` 可能修复缺失目录，那是平台副作用）；唯一的写是本会话 journal、journal 目录下的归档卡与 reviewer 映射（`0600`），以及用户自己的 `/deck resume` 动作和关闭时 `acceptance: user` 的确认。计划审批发生在 DSH plan mode，不在这套界面上。
- **界面更安静，也更好查（v0.7；v0.10 收敛）。** 记账类调用（`mission_start`、`mission_evidence`、`mission_plan`、`mission_review`）在聊天里只显示一行紧凑摘要；`mission_status` 与 `mission_close` 在 v0.10 改为摘要式只读快照，不再是完整交互卡。右侧栏「任务卡」是唯一实时完整卡（2.5 秒轮询、只读）；悬浮面板只做「当前任务」摘要；输入框上方的任务条只在任务未关闭时显示，绝不自己打开标签页；三处入口都直达右侧栏。v0.10 在右侧栏加入覆盖环、证据构成图、验收 / 证据筛选联动与反查、下一步引导、显示全部、复制 ref 与打开文件证据。
- **唯一实时卡与证据联动（v0.10）。** 右侧栏「任务卡」是唯一实时完整卡；任务条、悬浮面板与聊天快照都只是摘要或只读快照，三处入口统一直达右侧栏。覆盖用分段环、证据构成用四段条（实测 / 自述 / 已过期 / 不可验证），二者都只用 DSH token、不引图表库；验收筛选、证据筛选、证据↔验收反查、按实际关闭策略判断复核是否阻塞的下一步引导、显示全部、复制 ref 与打开文件证据都在同一张卡里完成，且全部只读。
- **证据可核验（v0.7）。** 显式 `tip` 校验为真实提交；`file` 引用必须存在；缺指纹记为 `unverifiable`，不再默默当新鲜；`note` 仍是自述、永不算覆盖。`review: required` 需要当前证据摘要上的新鲜 `pass`，迟到的旧 reviewer 不能覆盖新裁决。
- **计划随卡续接、覆盖关闭冻结、cwd 统一（v0.8）。** `/deck resume` 与 `mission_start({ resumeFrom })` 把归档计划恢复为 `recorded` 计划，证据仍从零开始。`mission/closed` 冻结关闭时的 covered/total，`history` 与 `/deck list` 在 HEAD 变化后不再掉覆盖（旧日志回退当前 HEAD；已关闭任务自己的验收行仍跟随 HEAD）。`/deck`、面板与工具走同一套 cwd 解析（v0.10.1 起优先会话投影 / header）。账本暂不投影进会话日志——DSH 不允许插件追加新的事件类型，`appendPluginRecord` 只保留给 DSH 的实验包——journal 仍是唯一账本。

## Tower 更深的地方

- worktree 隔离、评审轮次（每个 reviewer 最多 5 轮）、绑定 commit 的结论与 `tip-moved`、带 40 个稳定 blocker code 的只读 preflight、两阶段 `--no-ff` 合并、red proof A/B、「人类接受」走 `userQuestions`、shape 注册表（build / survey / artifact）、状态锁 + CAS + 恢复对账。
- **分支/tip 评审仍归 Tower。** `mission_review` 只是对任务卡的只读判断，不是分支评审；如果任务是「让这个分支安全落地」，该用 Tower，不该让任务舱去做。

## 结论

不是替代关系。重叠止步于「证据 + 完成检查」。通用、低仪式感的会话（文档、调研、混合任务、单个功能）用任务舱更轻；多 agent 的代码交付、分支与评审用 Tower 更强。两者可以并存：任务舱只记账，从不拦别人的工具——它的计划只是记录，不是审批门禁——只是它自己的 `delivered` 需要可核验的证据，非 Git 工作只能以 `partial` / `abandoned` 收尾。

## 已经借鉴 / 还要借鉴的

已经采纳：

- 实测与自述分离、提交指纹的 stale 检测、`delivered` 缺覆盖就拒绝、带类型的 outcome（`delivered` / `partial` / `abandoned`）、显式历史、只读视图（列出缺口而不是堆日志）；
- 0.2.1：**稳定错误码 + next action**（`[mission:<CODE>] … next: …`，如 `UNMET_ACCEPTANCE` 带缺口 id）与 **tip 提交校验**（`git rev-parse --verify <tip>^{commit}`，归一化为完整 sha；非提交用 `TIP_NOT_COMMIT` 拒绝）；
- 0.4：**人类接受**（`userQuestions` 固定选项，工具参数无法伪造）；
- 0.6：**独立复核子 agent**（`mission_review` / `mission_verdict`）与 `review: required` 检查——只对任务卡做单次只读复核，不是多轮分支评审；
- 0.7：**自动绑定 HEAD + `unverifiable` 证据**（无可验证指纹永不算覆盖；`file` 引用做存在校验）、**复核会话绑定**（迟到/被取代的 reviewer 不能覆盖新裁决；新一轮复核清掉旧映射）、**`canClose` 对齐关闭检查**、**界面降噪**（不自动开标签页、任务条仅进行中显示、聊天卡紧凑摘要）；
- 0.8：**计划随续接携带**、**`history` / `/deck list` 关闭时冻结覆盖**、**cwd 解析统一**，以及**把计划审批交给 DSH plan mode** 而不是再维护一套审批机制；账本投影继续暂缓（journal 是唯一账本），等真实使用数据证明有必要再说。
- 0.10：**唯一实时卡 + 摘要视图**（聊天只读快照、悬浮「当前任务」摘要、三入口直达右栏）、**覆盖环 / 证据构成条**、**验收与证据的筛选联动与反查**、**下一步引导**、**复制 ref 与从右栏打开文件证据**。

下一步仍值得借：

1. **shape 注册表**：如果以后有 `build` / `survey` / `artifact` 这类任务类型，让状态机按类型声明，而不是到处 `if (kind === …)`。
2. **账本投影或证据可核验深化**：只有真实使用数据表明「只有 journal」确实是限制时才做；不加新的审批门禁。

刻意不借：worktree、合并门禁、分支评审轮次、计划审批（DSH plan mode 管）、23 个工具、会话接管。那些是 Tower 的地盘；照抄就是轻插件变重的开始。
