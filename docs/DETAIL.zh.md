# 任务舱 · 设计说明（v0.9.3）

## 为什么是「合同」而不是「面板」

DSH 里已经有 goal（自动续跑）和 todo（下一步做什么），没有的是**交付合同**：当初说好交付什么、拿什么证明、证据什么时候过期、结束时要满足什么才能叫「交付」。任务舱只补这一块。

## 数据流

```
model ── mission_start/plan/evidence/status/close/review/verdict ──► 本会话 journal（JSONL，0600）
                                                                              │
                    ┌─────────────────────────────────────────────────────────┤
                    ▼                                                         ▼
        工具返回 snapshot（JSON）                   右侧栏面板 jiyr0119MissionDeck.snapshot(sessionId)
                    │                                                         │
                    ▼                                                         ▼
             聊天内卡片（toolview）                                  面板卡片（2.5s 轮询）
```

- 工具只读写 journal；`mission_status` 每次从日志重放，没有内存状态可漂移。
- 重放是纯函数：HEAD 与时钟由调用方注入，因此 stale 与时间戳可测。
- 同一会话允许多个任务，但**同时只有一个进行中**；历史任务在 `history`。
- 读到坏行会跳过并计数，不会让工具调用失败。
- `/deck` 是同一本 journal 之上的薄层：`status`、`list`、`export`、`plan`、`cards`、`help` 只读；`resume` 追加 journal（用户动作，不是工具）。计划审批不再是 `/deck` 的动作：v0.8 移除了计划门禁与 `/deck approve` / `/deck reject` 命令（breaking），需要审批用 DSH 的 plan mode（`/plan`）。所有子命令都在工具所用的同一个进程内会话锁下运行（`withLock(store.fileFor(sessionId))`）。
- **工作目录（v0.8）**：工具用 `workingDirectory.ensure(agent)` 解析调用方 agent 的目录；`/deck` 与面板先找 live agent 并优先 `ensure`，拿不到 live agent 再回退 `workingDirectory.get(session)`。`cwdOf` 可以返回 Promise，命令、面板与团队快照路径都会 await，因此 `/deck`、面板与工具读到同一个目录。HEAD 也取自该目录（`cwdOf(...)`，只有平台拿不到会话目录时才回退 `process.cwd()`）。
- 面板走插件自己的 Typert Remote 命名空间 `jiyr0119MissionDeck`，v0.9.3 起等待的关联 Cordis 服务键是 `remote:jiyr0119MissionDeck`（DSH 0.4 的关联服务键使用 `:`；属性访问仍是 `ctx.remote.jiyr0119MissionDeck`）：`snapshot(sessionId)` 返回任务卡 JSON，`team(sessionId)` 返回只读邻居。`sessionId` 由网关按会话授权，服务不枚举会话、不接受路径。面板与 `/deck` 都把实时关闭策略传给 `snapshotOf`，所以 `canClose` 与状态标签和 `mission_close` 一致。
- **journal 是唯一实时账本（v0.8）**：账本没有投影进会话日志——DSH 不允许插件向会话日志追加新的事件类型，`appendPluginRecord` 只保留给 DSH 的实验包；跨会话续接靠归档卡（`cards/`）。详见「已知限制」。

## 状态与词表

| 条件 | 标签 |
|---|---|
| 未关闭，验收未全覆盖 | 进行中 / In progress |
| 未关闭，验收全覆盖 | 待确认交付 / Ready to close |
| 已关闭，outcome=delivered | 已交付 / Delivered |
| 已关闭，outcome=partial | 部分交付 / Partially delivered |
| 已关闭，outcome=abandoned | 已放弃 / Abandoned |

`mission_close(delivered)` 要求每条验收都被**新鲜实测证据**覆盖，并通过配置的关闭策略（`review: required`、`acceptance: user`）；计划只是记录，永不拦关闭。否则工具拒绝并列出缺口。`partial` / `abandoned` 不要求覆盖，但建议写 `summary`。「待确认交付」只反映覆盖；快照里的 `canClose` 还会计入关闭策略，因此可能仍为 `false`（复核缺失/过期/有异议，或 `acceptance: user`）。

验收项的未覆盖原因分别显示：`~ 自述`（只有 note）、`! 证据已过期`（有实测但实测全 stale）、`? 不可验证`（`未绑定指纹（不可验证）`：有实测但没有可验证指纹，或 HEAD 未知）、`○ 无证据`。

## 证据（v0.7：绑定、校验、不可验证）

| kind | 算实测？ | 未传 `tip` 时自动绑定 HEAD？ | 可 stale？ |
|---|---|---|---|
| `test` | 是 | 是（Git 仓库） | 带 sha 型 `tip` 时可 |
| `file` | 是 | 是（Git 仓库） | 带 sha 型 `tip` 时可 |
| `commit` | 是 | 是（Git 仓库） | 带 sha 型 `tip` 时可 |
| `review` | 是 | 是（Git 仓库） | 带 sha 型 `tip` 时可 |
| `note` | 否（自述） | 永不 | 否 |

- **自动绑定**：实测类（test / file / commit / review）未传 `tip` 时，工具从会话工作目录读当前 HEAD（`git rev-parse HEAD`），把完整 sha 写入 `tip`；HEAD 未知（非 Git 目录、git 不可用）则 `tip` 保持 `null`。`note` 永不绑定。
- **显式 tip**：实测类传了 `tip` 仍走 `git rev-parse --verify <tip>^{commit}` 校验，并归一化为完整 sha；Git 仓库里不是提交就用 `TIP_NOT_COMMIT` 拒绝。非 Git 仓库无从校验，按原样保存——但 HEAD 未知，该记录仍然是不可验证（见下）。`note` 的 `tip` 参数被忽略。
- **`file` 校验**：`kind: file` 的 `ref` 必须指向真实存在的普通文件，按会话工作目录解析；先按原串尝试，再去掉尾部 `:line` / `:line:col` 尝试；目录不算。失败用新增的 `FILE_NOT_FOUND` 拒绝；`ref` 仍原样存储。
- **覆盖**：只有实测、`tip` 为 7–40 位十六进制、HEAD 已知、且未 stale 的记录才算覆盖。`tip: null`、非 sha 型 `tip` 或 HEAD 未知的实测记录标 `unverifiable`，永不算覆盖；`note` 永不算覆盖。
- **stale**：HEAD 已知且 sha 型 `tip` 与当前完整 HEAD sha 既非前缀也非被包含时标 `stale`（短 sha、完整 sha 都能正确比较）；`head=null` 时不会 stale——但实测记录因不可验证同样不算覆盖。
- **非 Git 边界**：非 Git 工作目录里 HEAD 未知，所有实测记录都不可验证，`mission_close(delivered)` 无法通过；请改用 `partial` / `abandoned` 并写 summary。`delivered` 需要指纹可验证的实测证据。（这取代了旧文档「非仓库环境不判 stale、一律按新鲜处理」的行为。）
- **快照字段**：`acceptance[].unverifiable`、`evidence[].unverifiable`、`counts.unverifiable` 随快照带出。聊天卡验收行标 `?` 并显示「不可验证 / Unverifiable」，证据行高亮；文本卡显示 `? 未绑定指纹（不可验证）`、`[不可验证]` 与 `不可验证` 计数；Markdown 导出用 `❓ 不可验证` 与证据状态「不可验证」。

## 计划（v0.8：只记录；审批归 DSH plan mode）

- `mission_plan(steps[], basis)`：记录 1–12 步计划；`basis` 必须是目标原话的子串（大小写/空白归一后比对），否则 `BASIS_NOT_IN_GOAL`。新计划替换旧计划并让 `planId` 递增；已关闭任务拒绝新计划（`MISSION_CLOSED`）。
- 新提交计划的状态一律为 `recorded`：在任务卡上、以及任务未关闭时的 `/deck plan` 里展示；永不拦 `mission_evidence`、永不拦 `mission_close(delivered)`、也不影响 `canClose`。v0.8 移除了计划门禁、`PLAN_NOT_APPROVED` / `PLAN_LOCKED` 拒绝与 `/deck approve` / `/deck reject` 命令（breaking）。
- 需要用户批准计划？用 DSH 自带的 plan mode（`/plan`）：计划模式激活时模型通过 `exit_plan_mode` 呈交计划，用户在这次评审里批准或要求修改；批准后退出 plan mode。`mission_plan` 与它相互独立：前者只在任务卡上记录计划，任务舱不读取 plan-mode 状态，所以卡上的计划不代表 plan mode 已批准。
- 旧日志兼容：旧 journal 里可能还留着被移除的计划门禁留下的 `pending` / `approved` / `rejected` 状态。重放时只作历史展示保留，不拦证据、不拦关闭、不影响 `canClose`；旧的 `approved` 计划也不再锁死计划（新的 `mission_plan` 会替换它）。重放仍懂旧的 `mission/plan-approved` / `mission/plan-rejected` 事件，但 v0.8 不再写它们。

## 人类接受（`acceptance: user`，v0.4）

- 覆盖与 `review: required` 检查通过后，`mission_close(delivered)` 通过 `ctx.userQuestions.ask` 弹出问题：固定两个选项「接受交付 · Accept delivery」「暂不接受 · Keep open」；只有选中精确的接受标签且未自定义才记录。
- 记录内容：closed 事件带 `acceptedBy: user` 与证据集合的摘要；等待期间卡片若被改动则 `STATE_CHANGED` 拒绝。
- 失败码：`ACCEPTANCE_UNAVAILABLE`（没有 userQuestions 服务）、`ACCEPTANCE_CANCELLED`（用户取消）、`ACCEPTANCE_REJECTED`（用户选「暂不接受」或自定义）。`partial` / `abandoned` 不会弹窗。
- 默认 `auto`：不弹窗，`acceptedBy: auto`。
- `acceptance: user` 时卡片上的 `canClose` 恒为 `false`：卡片无法替关闭时仍要发生的用户确认预先作数；`mission_close(delivered)` 仍会询问用户。

## 跨会话归档与续接（v0.5；v0.8 起携带计划）

- 关闭任务（任意 outcome）在 journal 同目录写 `cards/<任务id>.md`（`formatMarkdown` 的产物）并更新 `cards/index.json`（最多 100 条，新→旧，原子写，`0700`/`0600`）；失败只 `console.warn`，不影响关闭。索引行记录关闭时的 `covered` / `total` 与当时的计划（`steps` + `basis`；没有计划写 `null`；旧行缺少 `plan` 视为无计划，读回统一归一化为 `null`）。
- `/deck cards` 列出归档；`/deck resume [<id>|last]` 在当前会话生成新任务：目标与验收标准照搬，归档计划恢复为新任务的 `recorded` 计划（`planId: 1`，步骤与 `basis` 原样），`resumedFrom` 记录来源，**证据从零开始**（旧回执不迁移）；复核与历史重新开始；`last` 优先同工作目录的卡（用调用会话的工作目录）。
- 模型入口：`mission_start({ resumeFrom: '<id>' | 'last' })`；工具 schema 明确暴露二选一（`oneOf`：`goal` + `acceptance` 或 `resumeFrom`；`additionalProperties: false`）；找不到卡用 `CARD_NOT_FOUND` 拒绝。它同样把归档计划恢复为 `recorded` 计划。
- 快照/卡片/文本卡/Markdown 都显示 `resumedFrom`（卡片上一行「续接自 m-…」）。

## 关闭时冻结覆盖（v0.8）

- `mission_close` 用刚校验过的快照算出关闭时的 `covered` / `total`，写进 `mission/closed` 事件顶层字段，归档行记录同样的数字。
- `summaryOf`（`history` 与 `/deck list` 使用）在关闭事件带冻结值时直接返回 close-time 的 covered/total，所以之后 HEAD 怎么走都不会改写历史行；历史行因此与 `cards/index.json`、`/deck cards` 一致。
- 旧日志的 `mission/closed` 没有这两个字段时，回退到按当前 HEAD 计算。字段畸形（负数、小数、非数字）逐字段忽略，该侧回退当前计算。
- 被选中的那张已关闭任务主卡**不是**完全冻结：`/deck status`、`/deck export`、面板与 `mission_status` 的验收行仍按当前 HEAD 重新判断 `stale` / `不可验证`（保留行为）。因此 HEAD 变化后，`/deck list` 可能显示冻结的 `2/2`，而同一任务的 `/deck status` 显示实时 `0/2`——这是 v0.8 的预期口径差异。已关闭任务的 `canClose` 恒为 `false`。
- 未关闭任务在所有视图里仍按当前 HEAD 实时计算。

## 复核子 agent（`review: required`，v0.6；v0.7 安全加固）

- `mission_review()`：要求全部验收已被新鲜实测证据覆盖；若当前摘要已有新鲜 `pass`，直接返回快照、不再拉起 reviewer。否则通过 `subagents.startActivation` 拉起**一个**复核子 agent（默认 provider `spawn`），附固定只读简报（目标、验收、证据，只能调 `mission_verdict`）；拉起成功后清掉上一轮 reviewer 的映射（新一轮取代旧一轮；拉起失败时旧映射仍可用），再写入映射 `reviews/<复核会话id>.json`（`coordinatorSessionId`、`missionId`、`digest`、`requestedAt`；`0600`，原子写），并记录 `mission/review-requested`（含 reviewer 会话与证据摘要）。
- `mission_verdict(verdict, basis, reason?, fix?)`：仅映射中的 reviewer 会话可调。在协调者 journal 锁内会重新读映射，并要求：映射仍在且 coordinator/missionId 不变、任务当前 review 请求指向本 reviewer、映射摘要等于当前 review 摘要、重算的快照摘要仍等于它；`basis` 必须逐字引用目标原话；`object` 必须有 `reason` + `fix`。裁决带 `reviewerSessionId` 与 `digest` 写入 journal，随后清除映射。被取代/迟到的旧 reviewer 会得到 `NO_REVIEW_REQUEST`（映射已清，或当前 review 指向别的 reviewer）或 `REVIEW_STALE`（卡片变了）。摘要是对验收行（`id`、`covered`、`expired`）与证据行（`id`、`ref`、`tip`、`stale`、`self`）算出的 16 位十六进制 sha256，证据或覆盖一变，待定裁决即失效。
- 重放时只接受 `reviewerSessionId` 与 `digest` 都匹配当前 review 请求的 `mission/verdict`；迟到或重放的旧裁决会被忽略，不会覆盖新一轮。
- 检查 `review: required`：`mission_close(delivered)` 需要当前摘要上的新鲜 `pass`；没有判定 → `REVIEW_REQUIRED`；判定过期 → `REVIEW_STALE`；异议 → `REVIEW_OBJECTED`；无通道 / 拉不起 reviewer → `REVIEW_UNAVAILABLE`。没有当前摘要上的新鲜 `pass` 时 `canClose` 为 `false`。
- 卡片/文本卡/导出显示复核状态（requested / passed / objected + 是否新鲜）。默认 `review: off`，`mission_review` 仍可手动发起。

## 界面重做（v0.9）

- **主题**：客户端只使用 DSH 当前的语义 token：文本 `label-primary/secondary/tertiary`，边框 `border-l1/l2`，卡片面 `card-fill` / `bg-layer-3`，状态 `state-success/warn/error-primary`，强调 `button-info-fill` / `link`。v0.8 及更早使用的 `text-*`、`bg-secondary`、`border-secondary`、`state-warning-primary` 已被宿主移除，浅色主题会落到硬编码深色 fallback；v0.9 删除了这些名字。彩色文字与 `label-primary` 混合（`toneText` / `LINK_TEXT`）以满足浅色小字号对比度，进度段与状态点保留原始强调色。
- **侧栏信息架构**：`MissionPanel` 不再把 `MissionCardView` 嵌进侧栏，而是依次渲染概览（状态、四行以内的完整目标、分段覆盖条、还差 N 条、复核/接受/续接标记）、验收、计划（编号步骤 + 依据）、证据（计数 + 最近 6 条）、团队与上下文、底部 Star 行。每块是独立的 `SurfaceCard`，头部只留刷新图标，右侧栏的目标与验收不再用聊天气泡的宽度和字号。
- **验收与证据**：验收行为编号 + `✓ / ! / ~ / ? / ○` + 可换行文本；异常项（证据已过期 / 自述 / 不可验证）显示琥珀色徽章，普通未覆盖项不再逐行重复「无证据」但保留屏幕阅读器文本。覆盖条每个验收一条色段：已覆盖绿色、异常琥珀色、未覆盖灰色。证据区把实测/自述/stale/不可验证计数压成一行指标。
- **任务条**：单行状态轨，无卡片底色：状态点、状态词、目标（省略）、`验收 x/y`、微型分段条、链接样式的「打开任务卡 ↗」。仍只在未关闭任务存在时显示，绝不自动打开侧栏，读失败保留上一份快照，关闭后下一次 3 秒轮询消失。
- **聊天卡**：完整卡复用概览与分段条，计划显示步骤，证据计数改为指标；紧凑摘要的字段与 `data-dsh-mission-*` 属性不变。
- **侧栏团队区**：上下文预算按 `contextTimeline` → `contextPressure` 投影（`projectedTokens ?? pressureTokens`）→ `tokenMeter.contextPressure` 读取；会话不是 live 时，经 `sessionQuery.observeSession` 读取同一批投影并在读完后释放。子智能体来自 `subagents.listDescendants(sessionId, signal)`：只映射 `kind: 'child'` 行，最多 30 条，保留 label/name/id、mode、activity、depth 与 path；2 秒超时，服务缺失或抛错时返回 `null`。每张团队卡独立缺省，全部为空时不渲染团队区。
- **可访问性**：侧栏 `aria-live` 只放一条紧凑状态（`进行中 · 验收 2/6`），不再在每次 2.5 秒轮询时重播整张卡；验收标记 `aria-hidden` 并由状态文本（含屏幕阅读器文本）说明；错误块 `role="alert"`；刷新、重试与 Star 按钮至少 28px 高。颜色始终使用主题 token，明暗主题下不靠硬编码颜色。
- **远程契约**：`TeamView` 增加可选字段 `subagents`（旧 Host 响应解析为 `null`），协议版本保持 `v: 1`；Remote 仍只有 `snapshot(sessionId)` 与 `team(sessionId)` 两个方法，不新增端点。

## 悬浮任务卡与输入条宽度（v0.9.1）

- **区块注册**：客户端向 `conversation.session.panel.section` 注册 `mission-deck` 区块（`order: 5`，标题取 `panel.title`，`locale: dsh-mission-deck`），与内置「环境」、dsh-context「上下文」和子智能体活动区并列。`package.json` 的 `dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-session-panel` 作为区块声明方。
- **`aside` 变体**：`MissionPanel` 接受 `variant: 'aside'`。它与右侧栏共享同一份快照/轮询/错误处理，但不渲染内部标题栏、团队区、提示与 Star，不声明 `height: 100%` 或自己的滚动容器；概览/验收/计划/证据使用更紧的内边距。没有任务、加载中或空快照时返回 `null`，让会话面板隐藏整个区块标题。
- **打开任务卡**：会话面板的可见性状态私有于 `dsh-client-ui-session-panel`，没有公开的 toggle 服务。`openMissionAside()` 通过该插件发布的 `data-session-panel-toggle`、`data-session-panel-section` 与 `data-section-collapse` DOM 标记打开面板、展开折叠的区块，并用 `scrollIntoView({ block: 'start' })` 把任务区块顶部对齐到面板顶部；若区块未注册、开关不存在或已禁用，`openDeck` 回退到右侧栏标签页。该路径依赖平台 DOM 标记，平台若改名需要同步更新。
- **输入条宽度**：沿用 Service Console 的公式：`width = calc(100% - 2*--dsh-composer-side-clearance - 4*--dsh-composer-dock-inset)`，`max-width = calc(--dsh-composer-card-max-width - 4*--dsh-composer-dock-inset)`，`margin: 0 auto`、`box-sizing: border-box`。实测 dock 为 680px（composer 卡片 712px，Service Console 规则同为 680px），任务条仍是单行状态轨。
- **验证**：隔离 DSH 0.3.0-rc.5 Web 环境（临时 `DSH_HOME`；本地插件 + Service Console + dsh-context；复制真实 AIS 会话）中，点击输入条按钮后右侧浮出会话面板，依次可见「环境」「任务卡」「上下文」「子智能体」；面板已打开且滚到别处时，再次点击会把任务区块滚回顶部（区块顶与面板顶同一 y 坐标）。控制台 0 errors。

## 悬浮任务卡原生化（v0.9.2）

- **独立紧凑视图**：`MissionAsideView`（`src/client/aside.tsx`）成为悬浮面板的唯一渲染器。它只接收快照、翻译与两个查看动作，不再套 `SurfaceCard` 或大的概览数字；面板的轮询仍由 `MissionPanel` 负责，`variant: 'aside'` 时直接返回该视图。
- **原生尺寸与行标记**：状态行、三条折叠组使用 `data-session-panel-row` / `data-row-part='body'|'icon'|'content'|'trailing'`，复用 Session panel 自己的 28px 行、13px 字号、hover 与 focus-visible；目标、验收正文与证据使用 12px/17–18px，元信息 10.5–11px。折叠组标题是 12px medium 的次要墨色，与官方 fold 控制一致。
- **折叠与操作**：验收、计划、证据默认折叠（`aria-expanded=false`），点击按钮切换并设置 `aria-controls`；展开验收显示每条标准与异常徽章，展开计划显示步骤与依据，展开证据显示计数与最近 6 条记录。底部提供「刷新」（立即重读）与「在右侧栏打开」（`nav.openTab`）两个行内操作。任务卡保持只读：写操作仍由模型工具完成，UI 不提供修改/删除验收或证据的入口。
- **末位排序与定位**：`order: 1000`，位于内置「环境」（0）、dsh-context「上下文」（10）和活动区块（默认 200）之后。`openMissionAside` 在面板打开后持续查找区块最多约 4 秒，并在找到后的 300ms/800ms 重复对齐，以覆盖面板入场布局与区块首次异步加载；作为最后一个区块时 `scrollIntoView` 只能滚到面板允许的最大位置，因此区块顶部未必严格等于面板顶部，但会完整进入可见区域。
- **验证**：隔离 DSH 0.3.0-rc.5 Web 环境（本地插件 + Service Console + dsh-context，复制真实 AIS 会话并注入一条未关闭任务）中，区块顺序为「环境 → 上下文 → 子智能体 → 任务卡」；三条折叠行逐项点击可展开；「在右侧栏打开」成功打开右侧完整卡；明暗主题正常；插件控制台无错误（复制会话 fixture 的 `/api/changes.summary` 404 除外）。

## 界面降噪（v0.7；部分由 v0.9 取代）

- **聊天卡**：`mission_status` 与 `mission_close` 显示完整卡（验收行、证据、计划、复核、接受、历史）；`mission_start`、`mission_evidence`、`mission_plan`、`mission_review` 只显示一行紧凑摘要：状态 chip、截断的目标、`covered/total`、证据数，以及仅当 `counts.unverifiable > 0` 才出现的琥珀色不可验证条数。验收明细、证据 ref、计划步骤、review 块、历史都不进紧凑行。`mission_verdict` 只给 reviewer 用，没有聊天卡。
- **聊天完整卡**：验收行 `✓ / ! / ~ / ? / ○`（已覆盖 / 证据已过期 / 自述 / 不可验证 / 无证据）；证据行显示 kind、ref、tip 与状态标签（`stale` / 「不可验证」/ 「自述」）；计数行含不可验证条数；英文标签为 "Unverifiable"。stale 与不可验证行都用琥珀色高亮。v0.9 起侧栏改用独立卡片布局，不再内嵌这张完整卡。
- **文本卡与 Markdown 导出**：`/deck status` 打印 `?` + `未绑定指纹（不可验证）`、证据标记 `[不可验证]` 与 `不可验证` 计数；Markdown 导出用 `❓ 不可验证` 与证据状态「不可验证」。
- **任务条**（`conversation.input.dock`，order 11）：只在会话有进行中任务时显示——已全覆盖但未关闭的仍显示为「待确认交付」；无任务、空快照或已关闭（包括读回退到最新已关闭任务）都不显示。挂载时每 3 秒轮询一次（首次立即读；页面隐藏时跳过；读失败保留上一份快照）。关闭后在下一次轮询（约 3 秒内）消失。**绝不自己打开右侧栏标签页**：只有「打开任务卡」按钮调 `openTab`（侧栏不可用时静默忽略）。首次出现任务只显示任务条。
- **面板**：仍是 2.5 秒轮询，隐藏时停，最新请求胜出；读取失败保留上一张卡并显示内嵌重试行；`aria-live` 只播报紧凑状态。v0.8.3 起客户端按 `MISSION_NAMESPACE` 读取已挂载的 Remote face，不再写死 `mission` 属性；v0.9 在此基础上重排版面，并把 `star.ask` + `star.cta` 外链放在面板最后（`target="_blank"`、`rel="noreferrer"`，不联网、不写文件、不触发 Remote）。

## 适配 DSH 0.4.0-rc.1（v0.9.3）

- **平台元数据**：`package.json` 版本为 `0.9.3`；`engines.dsh` 为 `>=0.4.0-rc.1 <0.5.0-0`；`@deepseek-ai/cordis` 的 peer 与 dev 范围为 `~4.3.0`；平台 devDependency `@deepseek-ai/dsh-typert-protocol` 为 `0.4.0-rc.1`；锁文件与兼容矩阵 pinned leg（`0.4.0-rc.1`）同步。`@deepseek-ai/schemastery` 保持 `^3.19.0`，该范围已覆盖 DSH 0.4.0-rc.1 自带的 3.21.0；0.4 升级指南未要求变更，本插件只把它用于 `Config` schema。
- **Remote 关联服务键**：DSH 0.4 用 `:` 而非 `.` 解析关联 Cordis 服务键。客户端与 `remote` 一并等待 `remote:jiyr0119MissionDeck`，属性访问仍是 `ctx.remote.jiyr0119MissionDeck`；0.4 运行时仍会规范化旧的点号键，但本插件不再使用它。Host 侧 `TypertRemoteService`、两个 `@Remote` 方法与 `$mount` 贡献均未变。client apply 测试的 harness 只提供冒号键，改回点号键会使接线测试失败。
- **0.4 其余破坏面核对**：其余 0.4 指南条目均不适用——本插件不使用 `Workspace.path`、`workspace/follow`、`workspaceFiles`、`workspace.rename`、`workspace/session-stop`、`timer`/`ctx.timer`、`ctx.on(..., true)`、`agentLoop.create`、`agentCarrier`、`parentAgentOptionsForDelegation`、`jobs`/`detached`、`forge`、`sessionSearch`、`newFilePreview` 或会话滚动标记。复核子 agent 仍通过 `subagents.startActivation({ provider, label, parent, delivery: 'parent', signal, prompt })` 启动；`userQuestions.ask`、`sessionQuery.observeSession`、`sessionProjections.getProjections`、`tokenMeter.contextPressure`、`subagents.listDescendants`、`tools.register`、`commands.register`、`systemPrompt.section` 与 `workingDirectory.ensure/get` 的读取形状在 0.4.0-rc.1 中未变。任务区块仍注册在 `conversation.session.panel.section` 的 id `mission-deck`，没有使用保留 id `environment`，也没有注册到 `conversation.session.panel.environment.row`；`openMissionAside` 与浮动行依赖的 `data-session-panel-toggle`、`data-session-panel-section`、`data-section-collapsed`、`data-section-collapse`、`data-session-panel-row`、`data-row-part` 标记仍由 0.4.0-rc.1 发出。
- **输入条宽度保留**：`--dsh-composer-card-max-width` 只由注册在 `conversation.input.dock` 的任务条读取；DSH 0.4 只在 Chat 正文的消息列内重置宽度变量，指南明确输入区及其停靠区不受影响。聊天卡（`tool.call.toolview`）不读取这两个内容宽度变量。
- **验证**：`pnpm install`（npm 镜像）、`pnpm typecheck`、`pnpm test`（14 个文件、211 项）、`pnpm build`、`pnpm smoke`、`node scripts/compat.mjs --dsh 0.4.0-rc.1 --dry-run` 与 `git diff --check`；并对照 0.4.0-rc.1 发布包检查本插件用到的 Remote/Gateway、Session panel、sidebar-right、tool view、tools、commands、systemPrompt、subagent、userQuestions、sessionQuery、sessionProjections、tokenMeter 与 workingDirectory 契约。未在真实浏览器中重跑会话，UI 表现沿用 v0.9.2 的浏览器验证。

## 兼容矩阵与 `scripts/compat.mjs`（v0.7；v0.8.1 与 v0.9.3 对齐 pinned 版本）

兼容矩阵接口未变。v0.8.1 把 pinned DSH 版本从 `0.3.0-rc.4` 对齐到 `0.3.0-rc.5`；v0.9.3 再对齐到 `0.4.0-rc.1`（`package.json` 的 `@deepseek-ai/dsh-typert-protocol` 与 workflow 的 pinned leg 同步），`scripts/compat.mjs` 接口不变。

- `@deepseek-ai/dsh-typert-protocol` 是矩阵移动的唯一平台 devDependency；`@deepseek-ai/cordis` 保持声明的 peer/dev 范围，不做猜测。
- `node scripts/compat.mjs --probe next alpha`：向 npm registry 查询包的 `dist-tags` 与 `versions`（优先缩写元数据，不支持时回退完整元数据），输出 `next=true|false` / `alpha=true|false`，并在 `$GITHUB_OUTPUT` 存在时追加同样内容。tag 缺失、目标不是合法语义版本、或 tag 指向的版本尚未发布 → `false` 并用 `::notice::` 说明原因；registry 不可达、5xx/429 重试后仍失败、或返回坏 JSON → 非零退出（对应 workflow 的「unexpected error is a failure」）。
- `node scripts/compat.mjs --dsh <version|next|alpha>`：改写 `package.json` 的平台 devDependency。dist-tag 先经 registry 解析为具体版本并确认已发布；精确版本不需要联网，按原样写入。目标是精确版本时，同步 `.github/workflows/compat.yml` 的 pinned leg（job name、`--dsh` 参数、`# pinned-dsh:` 注释）；目标是 tag 时不动 pinned leg。
- `--dry-run` 只报告计划改动，不写 `package.json`、`compat.yml` 或 `$GITHUB_OUTPUT`；`--registry <url>` / `$npm_config_registry` 可换 registry；`--timeout <ms>` 设单次请求超时；`--help` 打印用法。workflow 的 pinned 版本为 `0.4.0-rc.1`（job `dsh pinned (0.4.0-rc.1)` 与 `--dsh 0.4.0-rc.1`），与提交里的 devDependency 一致。

## 系统提示

`ctx.systemPrompt.section({ name: 'mission-deck:usage', order: 16000 })`，会话级常驻一次（不是每步重复）：多步任务先冻结验收；需要计划时调 `mission_plan` 记录（只记录，审批交给 DSH `/plan`，不阻塞证据与关闭）；每完成可验证的一步就记证据（test/file/commit/review 为实测，note 不算；Git 仓库自动绑定 HEAD，无指纹不算覆盖，HEAD 变了标 stale）；需要时发起复核（`review: required` 需要新鲜 pass）；声称完成前查 `mission_status`；收尾 `mission_close`（`delivered` 需全覆盖并通过配置的检查，`acceptance: user` 还要用户确认，否则 `partial` / `abandoned` 并写 summary）。一句话能答的问题不要开任务。提示保持简短；文档不承诺具体字数。

## 安全

- 目录 `0700`、文件 `0600`；每次追加都会收紧已存在文件的权限。
- 会话 id 只保留 `[A-Za-z0-9._-]` 并加 12 位 sha256 后缀，避免清洗碰撞与路径穿越。
- 面板 Remote 的参数名是 `sessionId`，由网关按会话授权；服务不枚举会话、不接受路径。
- `/deck` 除 `resume` 外只读。工具只追加 journal：除 reviewer 的裁决经映射写入协调者 journal 外，只写本会话 journal。归档卡与 reviewer 映射在同一 journal 目录下、`0600`。
- 进程内按文件串行化（`withLock`）覆盖工具与 `/deck` 的读取-校验-追加，避免两个 open mission、重复 evidence id 或并发续接；verdict 在锁内重新读映射并二次校验；重放拒绝与当前 review 请求不匹配的裁决。
- 插件自身不发起网络请求；`mission_review` 通过 Host 的 `subagents` 服务拉起 reviewer。reviewer 继承调用方的工具集——只读是简报要求，不是平台白名单。

## 已知限制

- 复核子 agent 继承调用方的工具集（简报要求只读，但平台层未做工具白名单）；它的会话 id 只通过映射文件授权 `mission_verdict`，并绑定当前复核请求。
- `mission_review` 每次只拉起一个 reviewer；新一次调用会取代旧 reviewer（清旧映射，迟到裁决被拒绝或忽略）。没有单独的取消命令；当前摘要已有新鲜 `pass` 时会直接返回、不再重复复核。
- 续接搬「目标 + 验收标准 + 归档计划（记为 `recorded`）」，证据、复核、历史重新开始；归档按任务 id 寻址，不按关键词搜索。
- 归档保留最近 100 张卡的索引行，Markdown 文件不自动清理。
- 团队快照只是展示，不参与「已交付」判定；swarm 成员的 running/waiting 来自 board 自身记录的 `state`，不是实时 activity；子智能体的 `running/inactive` 只表示当前是否驻留子会话，不代表任务是否完成。上下文预算优先 `contextTimeline`，缺省时用 `contextPressure` 投影或 `tokenMeter.contextPressure`；冷会话通过 `sessionQuery.observeSession` 读取，服务缺失时隐藏上下文卡。Tower 评审只读最近一条（按 round 最大），不展示发行/合并动作。
- 覆盖需要已知 HEAD：非 Git 工作目录（或平台拿不到会话目录、回退到的宿主 cwd 也不是 Git 仓库）里实测证据不可验证，`delivered` 不可达；请用 `partial` / `abandoned`。模型可以省略 `tip`，但 Git 仓库里会自动绑定 HEAD，仓库外则不可验证——省略不再能绕过覆盖。
- 显式 `tip` 只在 git 能回答的地方校验：Git 仓库里非提交 → `TIP_NOT_COMMIT`；仓库外按原样保存，但不可验证。校验走 `git rev-parse --verify <tip>^{commit}`，所以分支、tag 等 commit-ish 也会被接受并归一化为完整 sha。
- 人类接受是配置项（`acceptance: user`，默认 `auto`）；开启后非交互会话里 `delivered` 会因 `ACCEPTANCE_UNAVAILABLE` 失败，此时应改用 `partial` / `abandoned`。`review: required` 而没有 reviewer 通道时，`mission_review` 报 `REVIEW_UNAVAILABLE`。计划审批不是任务舱的配置项：要用 DSH plan mode（`/plan`）；任务舱不读取 plan-mode 状态，所以卡上的计划不等于用户批准。旧计划状态（`pending` / `approved` / `rejected`）只作历史展示，不决定任何事。
- `/deck` 文本输出目前是中文；聊天卡与面板支持中英文。
- 工具不强制模型调用；常驻提示是唯一压力，任务不存在时不会有任务条 / 面板 / 卡片凭空出现。
- 卡片一次最多展示最近 6 条证据，完整记录在 journal 与 `/deck status`。
- `/deck` 文本输出与 `mission_status` 的 HEAD 取自会话工作目录，只有平台拿不到会话目录时才回退宿主 cwd。
- **覆盖冻结只作用于历史与 `/deck list`，不作用于被选中的已关闭主卡**：v0.8 起 `history` 行、`/deck list` 与归档卡保留关闭时的 covered/total；但已关闭任务自己的卡（`/deck status`、`/deck export`、面板、`mission_status`）仍按当前 HEAD 重新判断 `stale` / `不可验证` 验收行，因此 HEAD 变化后两者可能不同。旧日志没有冻结字段时，历史/list 也回退到当前 HEAD。
- **账本投影暂缓（v0.8）**：账本没有投影进会话日志——DSH 不允许插件向会话日志追加新的事件类型，`appendPluginRecord` 只保留给 DSH 的实验包。journal 仍是唯一实时账本，跨会话续接靠归档卡；journal 丢失即丢实时任务卡历史（已归档到 `cards/` 的副本仍在）。是否重做留给后续版本，视真实使用数据决定。
- **悬浮任务卡依赖平台会话面板的 DOM 标记**：打开并定位「任务卡」区块使用 `data-session-panel-toggle` / `data-session-panel-section` / `data-section-collapse`，没有公开服务可调；标记不存在或改名时，按钮回退到右侧栏标签页（悬浮区块本身仍由 slot 机制渲染）。面板可见性的 `localStorage` 偏好（`dsh.sessionPanel.pinned`）归 DSH 所有，任务舱不读写它。
- cwd 解析在 v0.8 已统一：工具用 `workingDirectory.ensure(agent)`；`/deck` 与面板有 live agent 时优先 `ensure`，拿不到 live agent 再回退 `get(session)`；异步解析在命令、面板与团队快照路径都会 await。当这些路径都拿不到目录（或 `ensure` 失败且会话查询落空）时，读取路径回退宿主 cwd——会话目录在运行中消失仍属于两者可能不一致的罕见边界。
- 平台解析会话目录时的 `ensure` 可能修复缺失目录（平台副作用）；插件自身不写工作区，只写 journal / 归档 / reviewer 映射。

---

<!-- family-links:start -->
**DSH 插件系列**（同一作者 @jiyr0119 的其余插件）：[工作区文件检索 Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [Git 审阅 Git Review](https://github.com/Jiyr0119/dsh-git-review) · [本地服务控制台 Service Console](https://github.com/Jiyr0119/dsh-service-console) · [写入前审阅闸门 Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [插件起步模板 Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter)
<!-- family-links:end -->
