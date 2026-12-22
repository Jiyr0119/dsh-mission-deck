# 任务舱 · 设计说明（v0.2）

## 为什么是「合同」而不是「面板」

DSH 里已经有 goal（自动续跑）和 todo（下一步做什么），没有的是**交付合同**：当初说好交付什么、拿什么证明、证据什么时候过期、结束时要满足什么才能叫「交付」。任务舱只补这一块。

## 数据流

```
model ──mission_start/evidence/close──► 本会话 journal（JSONL，0600）
                                              │
                    ┌─────────────────────────┴──────────────────────┐
                    ▼                                                ▼
       工具返回 snapshot（JSON）                      右侧栏面板 mission.snapshot(sessionId)
                    │                                                │
                    ▼                                                ▼
             聊天内卡片（toolview）                         面板卡片（2.5s 轮询）
```

- 工具只读写 journal；`mission_status` 每次从日志重放，没有内存状态可漂移。
- 重放是纯函数：HEAD 与时钟由调用方注入，因此 stale 与时间戳可测。
- 同一会话允许多个任务，但**同时只有一个进行中**；历史任务在 `history`。
- 缓存坏一行不会让工具失败：读时跳过并计数。

## 状态与词表

| 条件 | 标签 |
|---|---|
| 未关闭，验收未全覆盖 | 进行中 / In progress |
| 未关闭，验收全覆盖 | 待确认交付 / Ready to close |
| 已关闭，outcome=delivered | 已交付 / Delivered |
| 已关闭，outcome=partial | 部分交付 / Partially delivered |
| 已关闭，outcome=abandoned | 已放弃 / Abandoned |

`mission_close(delivered)` 要求每条验收都被**新鲜实测证据**覆盖；否则工具拒绝并列出缺口。`partial` / `abandoned` 不要求覆盖，但建议写 `summary`。

验收项的三种未覆盖原因分别显示：`~ 自述`（只有 note）、`! 证据已过期`（有实测但全 stale）、`○ 无证据`。

## 证据

| kind | 算实测？ | 可 stale？ |
|---|---|---|
| `test` | 是 | 带 sha 型 `tip` 时可 |
| `file` | 是 | 带 sha 型 `tip` 时可 |
| `commit` | 是 | 带 sha 型 `tip` 时可 |
| `review` | 是 | 带 sha 型 `tip` 时可 |
| `note` | 否（自述） | 否 |

stale 判定：`tip` 形如 7–40 位十六进制，且与当前完整 HEAD sha **既非前缀也非被包含**时标 stale；因此短 sha、完整 sha 都能正确比较。写入时 `tip` 会经 `git rev-parse --verify <tip>^{commit}` 校验并归一化为完整 sha，不是该仓库里的提交就用 `TIP_NOT_COMMIT` 拒绝。head 取自当前会话工作目录（活跃会话）、面板冷会话回退宿主 cwd；非仓库环境不做 stale 判定（`head=null` 时一律按新鲜处理——这是已知边界）。

## 团队快照（v0.3，只读适配器）

侧栏面板在任务卡下面多一段只读聚合，全部按当前会话 id / 当前会话工作目录取数：

| 来源 | 读取 | 展示 | 失败时 |
|---|---|---|---|
| dsh-context | `sessionProjections.getProjections(session, ['contextTimeline'])` | used / window / %，进度条 ≥80% 变琥珀色 | 隐藏 |
| swarm-board | `<DSH_HOME>/storages/swarm-board/<会话 id>.json`（v1） | 标题、状态、成员 chip、最新帖子、帖子数 | 隐藏 |
| dsh-tower | `git rev-parse --git-common-dir` → `<common-dir>/dsh-tower/state.json`（schemaVersion 5） | 最多 8 条 mission：status、title、done/total、最近评审 | 隐藏 |

- 不 import 任何插件；只读文件与服务，且 swarm 只按当前会话 id 读，绝不枚举目录；tower 只读当前工作目录的 git common dir；
- 文件 >4MiB、坏 JSON、版本不符、字段缺失都返回 `null`，不抛错、不改名；
- 面板每次轮询并行读 card + team（2.5s，隐藏时停），最新请求胜出；team 读取失败保留上一份，不清空卡片；
- 全部为空时显示一行「未检测到 swarm / tower / context 数据（可选）」。

## 计划批准（`gate: user`，v0.4）

- `mission_plan(steps[], basis)`：提交 1–12 步计划；`basis` 必须是目标原话的子串（大小写/空白归一后比对），否则 `BASIS_NOT_IN_GOAL`。
- `gate: off`（默认）：计划只记录（`recorded`），不拦任何事。
- `gate: user`：计划提交后为 `pending`；`mission_evidence` 与 `mission_close(delivered)` 在用户批准前一律 `PLAN_NOT_APPROVED`。
- 批准/驳回只能由用户通过命令完成：`/deck approve [planId]`、`/deck reject [planId]`；没有对应工具，模型无法自批。
- 待批准或已驳回的计划可重新提交（planId 递增）；已批准计划锁死（`PLAN_LOCKED`）。

## 人类接受（`acceptance: user`，v0.4）

- `mission_close(delivered)` 在覆盖校验通过后，通过 `ctx.userQuestions.ask` 弹出问题：固定两个选项「接受交付 · Accept delivery」「暂不接受 · Keep open」；只有选中精确的接受标签且未自定义才记录。
- 记录内容：closed 事件带 `acceptedBy: user` 与证据集合的摘要；等待期间卡片若被改动则 `STATE_CHANGED` 拒绝。
- 失败码：`ACCEPTANCE_UNAVAILABLE`（没有 userQuestions 服务）、`ACCEPTANCE_CANCELLED`（用户取消）、`ACCEPTANCE_REJECTED`（用户选「暂不接受」或自定义）。`partial` / `abandoned` 不会弹窗。
- 默认 `auto`：不弹窗，`acceptedBy: auto`。

## 跨会话归档与续接（v0.5）

- 关闭任务（任意 outcome）在 journal 同目录写 `cards/<任务id>.md`（`formatMarkdown` 的产物）并更新 `cards/index.json`（最多 100 条，新→旧，原子写，`0700`/`0600`）；失败只 `console.warn`，不影响关闭。
- `/deck cards` 列出归档；`/deck resume [<id>|last]` 在当前会话生成新任务：目标与验收标准照搬，`resumedFrom` 记录来源，**证据从零开始**（旧回执不迁移）；`last` 优先同工作目录的卡。
- 模型入口：`mission_start({ resumeFrom: '<id>' | 'last' })`；找不到卡用 `CARD_NOT_FOUND` 拒绝。
- 快照/卡片/文本卡/Markdown 都显示 `resumedFrom`（卡片上一行「续接自 m-…」）。

## 复核子 agent（`review: required`，v0.6）

- `mission_review()`：要求全部验收已被新鲜实测证据覆盖；启动一个复核子 agent（`subagents.startActivation`，默认 provider `spawn`），固定只读简报（目标、验收、证据，只能调 `mission_verdict`）；写入 `mission/review-requested`（含证据摘要）与映射 `reviews/<复核会话id>.json`。
- `mission_verdict(verdict, basis, reason?, fix?)`：仅映射中的复核会话可调；`basis` 必须逐字引用目标原话；`object` 必须有 `reason` + `fix`；若当前证据摘要与请求时不符 → `REVIEW_STALE`；判定写入协调者日志后清除映射。
- 门禁 `review: required`：`mission_close(delivered)` 需要当前摘要上的新鲜 `pass`；没有判定 → `REVIEW_REQUIRED`；判定过期 → `REVIEW_STALE`；异议 → `REVIEW_OBJECTED`；无通道 → `REVIEW_UNAVAILABLE`。
- 卡片/文本卡/导出显示复核状态（requested / passed / objected + 是否新鲜）。默认 `review: off`，`mission_review` 仍可手动发起。

## 系统提示

`ctx.systemPrompt.section({ name: 'mission-deck:usage', order: 16000 })`，约 190 字，会话级常驻一次：多步任务先冻结验收、可验证一步就记证据、声称完成前查 `mission_status`、收尾 `mission_close`（delivered 需全覆盖，否则 partial/abandoned）。一句话能答的问题不要开任务。

## 安全

- 目录 `0700`、文件 `0600`；每次追加都会收紧已存在文件的权限；
- 会话 id 只保留 `[A-Za-z0-9._-]` 并加 12 位 sha256 后缀，避免清洗碰撞与路径穿越；
- 面板 Remote 的参数名是 `sessionId`，由网关按会话授权；服务不枚举会话、不接受路径；
- 命令只读；工具只追加本会话 journal；
- 进程内按文件串行化读取-追加，避免两个 open mission 或重复 evidence id。

## 已知限制

- 复核子 agent 继承调用方的工具集（简报要求只读，但平台层未做工具白名单）；它的会话 id 只通过映射文件授权 `mission_verdict`；
- `mission_review` 每次只启动一个复核会话；旧映射不自动过期（对应 `review-requested` 被新请求覆盖后旧会话再调 verdict 会 `REVIEW_STALE`）；

- 续接只搬「目标 + 验收标准」，证据、计划、历史全部重新开始；归档按任务 id 寻址，不按关键词搜索；
- 归档保留最近 100 张卡的索引行，Markdown 文件不自动清理；

- 团队快照只是展示，不参与「已交付」判定；swarm 成员的 running/waiting 来自 board 自身记录的 `state`，不是实时 activity；
- 上下文预算依赖 dsh-context 的 `contextTimeline`；冷会话（非 live）读不到时隐藏；
- Tower 评审只读最近一条（按 round 最大）；不展示发行/合并动作；

- 只识别 sha 型指纹；没有 `tip` 的证据永远不会 stale（模型省略 tip 即可绕过 stale，delivered 仍可通过）；
- 计划门禁与人类接受都是配置项（默认关）；开启后非交互会话里 `delivered` 会因 `ACCEPTANCE_UNAVAILABLE` 或等待批准而失败，此时应改用 `partial` / `abandoned`；
- 无 tip 证据在非 git 目录下同样不会被判 stale；
- `/deck` 文本输出目前是中文；
- 工具不强制模型调用；靠常驻提示与空卡提示，不靠拦截；
- 卡片一次最多展示最近 6 条证据，完整记录在 journal 与 `/deck status`。

---

<!-- family-links:start -->
**DSH 插件系列**（同一作者 @jiyr0119 的其余插件）：[工作区文件检索 Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [Git 审阅 Git Review](https://github.com/Jiyr0119/dsh-git-review) · [本地服务控制台 Service Console](https://github.com/Jiyr0119/dsh-service-console) · [写入前审阅闸门 Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [插件起步模板 Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter)
<!-- family-links:end -->
