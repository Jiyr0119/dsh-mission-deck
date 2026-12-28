# 任务舱 · Mission Deck

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-mission-deck)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

<p align="center">
  ⭐ 顺手留颗 Star，作者能高兴一整天 &nbsp;·&nbsp; <a href="https://github.com/Jiyr0119/dsh-mission-deck">行，给你一颗 Star</a>
</p>

> 会话语义级任务卡：开任务时冻结验收标准，每交一次活记一条证据，实测证据在 Git 仓库自动绑定 HEAD、没有可验证指纹就标不可验证，HEAD 变了自动标 stale，关闭时校验覆盖。

DSH 里最贵的一句话是「做完了」。任务舱不替你判断，它只做四件事：

1. **冻结**：开任务时把目标（引用你的原话）和验收标准写下来，之后谁都改不了；
2. **记账**：每交付一次记一条证据，实测（test / file / commit / review）与自述（note）分开显示；Git 仓库里没传 `tip` 的实测证据自动绑定当前 HEAD，没有可验证指纹（或 HEAD 未知）的记为**不可验证**、永远不算覆盖；指纹对不上当前 HEAD 就标 `stale`；
3. **校验关闭**：`mission_close` 只有在每条验收都被新鲜实测证据覆盖、且配置的关闭策略都通过（`review: required` 需新鲜 `pass`；`acceptance: user` 需用户确认）时才肯记「已交付」，否则只能 `partial` / `abandoned` 并写原因；计划只是记录，永远不拦关闭；卡片上的 `canClose` 与这些检查一致；
4. **回读**：`/deck status`、`/deck export` 或右侧栏「任务」面板从日志重放任务卡，会话断了也不丢；已关闭的任务进入 `history`。

## 安装

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

或在 DSH **插件 → 添加插件** 里粘贴本仓库地址。装好后重启 DSH。

## 七个工具

| 工具 | 作用 |
|---|---|
| `mission_start(goal, acceptance[], resumeFrom?)` | 开任务，冻结 1–12 条验收标准。参数 schema 用 `oneOf` 暴露 `goal` + `acceptance` 或 `resumeFrom`（任务 id 或 `last`）两种入口，只接受二者之一，`resumeFrom` 单独传。续接时目标、验收标准与归档计划一并恢复（计划记为 `recorded`），证据仍从零开始。 |
| `mission_plan(steps, basis)` | 提交计划（1–12 步 + 必须引用目标原话的 `basis`）并记在任务卡上；只记录、不拦 `mission_evidence` 或 `delivered` 关闭，也不影响 `canClose`；新计划替换旧计划。需要用户批准计划时用 DSH 自带的 plan mode（`/plan`）。 |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | 记一条证据；`note` 只算自述。Git 仓库里没传 `tip` 的实测证据自动绑定会话当前 HEAD；没有可验证指纹（或 HEAD 未知）的记为 `unverifiable`，不算覆盖。`file` 的引用必须是真实存在的普通文件（按会话工作目录解析，否则 `FILE_NOT_FOUND`）。显式 `tip` 会校验为仓库里的真实提交（否则 `TIP_NOT_COMMIT`）；HEAD 走过它之后该行标 `stale`。 |
| `mission_status()` | 读回任务卡（JSON，聊天里渲染完整卡片）。 |
| `mission_close(outcome, summary?)` | 关闭任务；`delivered` 需全部验收被新鲜实测证据覆盖且通过关闭策略（`review: required` 需新鲜 `pass`；`acceptance: user` 需用户确认），否则报错让你改用 `partial` / `abandoned` 并写 `summary`。关闭时 `mission/closed` 冻结当时的 covered/total 供 `history` 与 `/deck list` 使用，归档行记录同样的数字与计划。 |
| `mission_review()` | 通过 `subagents.startActivation` 拉起一个只读复核子 agent，附固定简报（目标、验收、证据，只能调 `mission_verdict`）；记录 `review-requested` 与证据摘要。要求全部验收先被覆盖。 |
| `mission_verdict(verdict, basis, reason?, fix?)` | 仅复核会话可调：`pass` 或 `object`；`basis` 必须逐字引用目标原话，`object` 时必须给 `reason` + `fix`。绑定当前复核请求指定的 reviewer 会话；被新一轮复核取代的旧 reviewer 会被拒绝（`NO_REVIEW_REQUEST`）。 |

命令：`/deck status` 打印文本卡片，`/deck list` 列出本会话任务（含已关闭；已关闭行显示关闭时冻结的覆盖数），`/deck export` 导出 Markdown，`/deck plan` 看进行中任务的计划（旧日志里的 `pending` / `approved` / `rejected` 只作历史展示，不再决定任何事），`/deck cards` 列出归档卡，`/deck resume [id|last]` 续接归档卡（目标、验收与归档计划照搬，计划记为 `recorded`；证据从零开始），`/deck help` 看说明。**计划审批不是 `/deck` 命令**：用 DSH 自带的 plan mode（`/plan`）；v0.4 的计划门禁与 `/deck approve` / `/deck reject` 已在 v0.8 移除，未知子命令只回用法说明。`/deck`、面板与工具走同一套会话目录解析（工具用 `ensure(agent)`；`/deck` 与面板有 live agent 时优先 `ensure`，拿不到再回退 `get(session)`），读同一个目录并共享同一个进程内 journal 锁。**开始任务不用命令**：直接说要交付什么，模型（按常驻提示）会调 `mission_start`；如果它没调，直接说「用任务舱开一个任务」即可。

## 它怎么让模型「自觉」

插件通过 `systemPrompt.section` 注册一段简短的常驻系统提示——每个会话只出现一次，不是每步重复：多步任务先冻结验收；需要计划时调 `mission_plan` 记录（只记录，审批交给 DSH `/plan`，不阻塞证据与关闭）；每完成一项可验证的工作就记证据（实测在 Git 仓库自动绑定 HEAD，无指纹不算覆盖，HEAD 变了标 stale）；需要时发起复核；声称完成前查 `mission_status`；收尾 `mission_close`（`delivered` 需全覆盖并通过 `review: required` / `acceptance: user`，否则 `partial` / `abandoned` 并写 summary）。一句话能答的问题不用开任务。

## 界面

- **聊天内卡片**：验收逐条 `✓ / ! / ~ / ? / ○`（已覆盖 / 证据已过期 / 自述 / 不可验证 / 无证据），显示证据类型、指纹、结果、计划（含编号步骤与依据）、复核、接受与历史状态，stale 与不可验证行用琥珀色标记；`mission_status` 与 `mission_close` 显示**完整卡**；高频工具 `mission_start`、`mission_evidence`、`mission_plan`、`mission_review` 只显示**一行紧凑摘要**（状态、目标、覆盖数、证据数；有不可验证证据时追加琥珀色的不可验证条数）——完整明细随时用 `mission_status` 或面板查看。
- **右侧栏「任务」面板**（v0.2；v0.9 重排）：跟着当前会话走，2.5 秒轮询 Host 任务日志，只读；读取失败保留上一张卡并显示重试行。v0.9 起不再直接嵌入聊天气泡，而是由概览（完整目标 + 状态 + 分段覆盖进度）、验收、计划、证据、团队与上下文逐张卡片组成；侧栏使用 DSH 当前语义 token，明暗主题保持同一套层次。
- **会话悬浮面板里的任务卡**（v0.9.1，v0.9.2 重排，`conversation.session.panel.section`，id `mission-deck`）：在「会话面板」里排在「环境」、dsh-context「上下文」、子智能体/后台任务之后，最后显示。使用与官方面板行一致的 13px 主行、12px 正文和 11px 元信息；概览后是三条默认折叠的原生行「验收 / 计划 / 证据」，点击展开、再点折叠，底部有「刷新」和「在右侧栏打开」。区块只显示任务自身，不重复团队数据、标题栏与 Star；没有任务时不渲染，不占空区块。任务卡是只读账本：写验收/证据仍由模型工具完成，UI 只提供查看交互。
- **输入框上方的任务条**（v0.6.3，`conversation.input.dock`，与服务控制台同一位置）：对话里有**未关闭**任务时才出现（状态点 + 状态 + 目标 + `验收 x/y` + 微型分段条 + 「打开任务卡 ↗」；待确认交付的任务仍显示），任务关闭后在下一次 3 秒轮询时消失。v0.9 把任务条改成更轻的单行状态轨，v0.9.1 使用 DSH composer 宽度变量，与 Service Console 同宽并居中对齐。点击「打开任务卡」优先打开并定位会话悬浮面板里的任务区块（折叠时展开、长区块滚到顶部），只有会话面板不可用时才回退到右侧栏「任务」标签页。

## 边界

- **只读账本**：插件唯一的写是本会话的 journal（`0600`）、关闭时归档到同一 journal 目录的 `cards/`（`0600`），以及复核待定期间的 reviewer 映射 `reviews/`（`0600`）；reviewer 的裁决经该映射写入协调者 journal。插件不改会话日志、不写工作区、自身不发起网络请求。唯一在别处启动的东西是 `mission_review` 通过 Host 的 `subagents` 服务拉起的一个复核子 agent。平台在解析会话目录时可能用 `workingDirectory.ensure` 修复缺失目录，那是平台副作用，不是插件写入。
- **不做编排，也不做计划审批**：不编排工作流、不合并代码、不创建 worktree、不接管会话（那是 swarm / Tower 的地盘）；计划审批归 DSH 自带的 plan mode（`/plan`），`mission_plan` 只在任务卡上记录计划。复核只是对任务卡的只读判断，不是分支评审：简报要求 reviewer 只读、只调 `mission_verdict`，但平台层没有工具白名单——子会话继承调用方的工具集。分支/tip 评审仍归 Tower。
- **不替代 goal / todo**：goal 管「要不要继续跑」，todo 管「下一步做什么」，任务舱只管「交付与证据」。
- **journal 是实时账本，归档是副本；账本投影暂缓（v0.8）**：`~/.dsh/mission-deck/<会话 id>-<hash>.jsonl`（`0600`；可用 `dataDir` 覆盖）是当前任务卡的来源。v0.8 没有把账本投影进会话日志：DSH 不允许插件向会话日志追加新的事件类型，`appendPluginRecord` 也只保留给 DSH 的实验包。因此 journal 仍是本插件唯一的实时账本，跨会话靠归档卡（`cards/`）续接；会话日志里保留了每次工具调用的原文，但任务卡不会从会话日志重建——删掉 journal 即丢当前任务卡历史（已关闭并写入 `cards/` 的归档副本仍在）。读到坏行会跳过并计数，不会让工具调用失败。
- **面板走插件自己的 Typert Remote 命名空间** `jiyr0119MissionDeck`，v0.9.3 起等待的关联 Cordis 服务键是 `remote:jiyr0119MissionDeck`（DSH 0.4 的关联服务键使用 `:`；属性访问仍是 `ctx.remote.jiyr0119MissionDeck`）：`snapshot(sessionId)` 取任务卡、`team(sessionId)` 取只读邻居；`sessionId` 由网关按会话授权，服务不枚举会话。
- **HEAD 与覆盖口径取自当前会话的工作目录**（只有平台拿不到会话目录时才回退宿主 cwd）：工具用 `workingDirectory.ensure(agent)` 解析；`/deck` 与面板在有 live agent 时优先 `ensure`，拿不到 live agent 再回退 `workingDirectory.get(session)`；异步解析已接入，所以三者读同一个目录、共享同一个进程内锁，对 stale 与覆盖的判断一致。非 Git 仓库没有 HEAD：实测证据一律**不可验证**、不算覆盖，`delivered` 不可达——这种工作区请用 `partial` / `abandoned` 并在 summary 说明。`delivered` 需要指纹可验证的实测证据。
- **历史覆盖在关闭时冻结，但主卡不是完全冻结**：`mission/closed` 事件保存关闭时的 covered/total，`history` 摘要与 `/deck list` 在 HEAD 变化后仍显示 close-time 覆盖，与归档卡（`cards/index.json`）一致；旧日志没有该字段时回退到按当前 HEAD 计算。已关闭任务自己的卡（`/deck status`、`/deck export`、面板、`mission_status`）仍按当前 HEAD 重新判断验收行的 stale / 不可验证（保留行为），所以 HEAD 变化后 `/deck list` 与 `/deck status` 可能显示不同的覆盖数。

## 配置（profile 的 `cordis.patch.yml` → `mission-deck` 行）

| 字段 | 默认 | 含义 |
|---|---|---|
| `dataDir` | `''` | journal 目录，空 = `<DSH_HOME>/mission-deck` |
| `maxAcceptance` | `12` | 单个任务最多冻结的验收条数 |
| `acceptance` | `auto` | `user`：`delivered` 关闭经 `userQuestions` 固定选项由用户确认 |
| `review` | `off` | `required`：`delivered` 需要针对当前证据摘要的新鲜 `pass` 复核结论 |
| `reviewProvider` | `spawn` | 复核子 agent 使用的子代理 provider |

v0.8 移除了 `gate` 配置，只剩五个配置项：计划只记录，计划审批归 DSH 的 plan mode（`/plan`）；旧 profile 里残留的 `gate` 键不再有任何效果。

快照里的 `canClose` 与关闭检查同一口径：覆盖必须完整且新鲜；`review: required` 下没有新鲜 `pass`（缺失、过期或异议）为 false；`acceptance: user` 下卡片上恒为 false，因为关闭时仍需用户确认；计划记录从不影响它。

## 面板里的团队快照（v0.3；v0.9 扩展）

侧栏面板在任务卡下面多一段**只读**聚合：

- **上下文**：优先读 `contextTimeline`，再读 `contextPressure`（优先 `projectedTokens`）与 `tokenMeter.contextPressure`；会话不是 live 时通过 `sessionQuery.observeSession` 读冷投影。没有可用数值就隐藏这张卡；
- **子智能体**：`subagents.listDescendants(sessionId)` 给出的当前会话子任务（仅 `child` 行，最多 30 条，显示标签与层级缩进；运行中显示状态词，未运行状态保留在标题与屏幕阅读器文本中）；超时或服务不可用时隐藏；
- **蜂群**：按当前会话 id 找 swarm-board 的 `<DSH_HOME>/storages/swarm-board/<会话>.json`，显示标题、成员、最新帖子、帖子数；
- **Tower**：`<git-common-dir>/dsh-tower/state.json`（schema v5），显示本仓库的 mission、状态、任务进度与最近评审。

不 import 任何插件，只读文件与服务；任何一项不存在都返回 `null` 并隐藏对应卡片，面板照常显示任务卡。

## 跨会话归档与续接（v0.5；v0.8 起携带计划）

- 任务关闭（任意 outcome）时写入 `<journal 目录>/cards/<任务id>.md`（Markdown 任务卡）并更新 `cards/index.json`（最多 100 条，新→旧，`0600`，原子写）；索引行记录关闭时的 `covered` / `total` 与当时的计划（`steps` + `basis`，没有计划则为 `null`；旧行缺少 `plan` 视为无计划）。写失败只记日志，不影响关闭。
- `/deck cards` 列归档；`/deck resume [id|last]` 在当前会话里续接：目标 + 验收标准照搬，归档计划恢复为新任务的 `recorded` 计划（`planId` 为 1，步骤与 `basis` 原样），`resumedFrom` 记来源，**证据从零开始**（旧回执不随之迁移）；复核与历史重新开始；`last` 优先同工作目录的卡（用当前会话的工作目录）。
- 模型侧等价入口：`mission_start({ resumeFrom: 'm-…' | 'last' })`；工具 schema 暴露两种入口（`oneOf`：`goal` + `acceptance` 或 `resumeFrom`；`additionalProperties: false`），`resumeFrom` 单独传。它同样把归档计划恢复为 `recorded` 计划。

## 模型不调用怎么办

插件不强制工具调用。它靠的是一段简短的常驻系统提示；任务条、面板和聊天卡都只在任务已经开出来之后才存在。模型始终不调 `mission_start`，`/deck status` 与面板就一直是空态——不会有任何东西凭空出现。直接说「用任务舱开一个任务」，或让它先调 `mission_start`。

## 路线图

版本历史（仓库内版本；v0.7 起随 v0.8.0 发布）：

- v0.1：三个工具 + `/deck status` + 聊天内卡片；
- v0.2：`mission_close` + 多任务历史 + `/deck list` + `/deck export` + 右侧栏「任务」面板 + 常驻提示；
- v0.3：只读「团队快照」——上下文预算、本会话蜂群、本仓库 Tower 任务；
- v0.4：`mission_plan` + `acceptance: user` 人类接受（`userQuestions` 固定选项）；
- v0.5：跨会话卡片归档（`cards/`）+ `/deck cards` / `/deck resume` + `mission_start({ resumeFrom })`；
- v0.6：复核子 agent（`mission_review` / `mission_verdict`）+ `review: required` 检查；
- v0.7：可核验证据（自动绑定 HEAD、`unverifiable`、`file` 校验、无 tip 不再算覆盖）、`canClose` 对齐关闭检查、复核会话安全、`/deck` 走会话工作目录并共享锁、界面降噪（不自动开标签页、任务条仅未关闭时显示、聊天卡紧凑摘要）、`scripts/compat.mjs` 与修复后的兼容矩阵。
- v0.9：界面重做——全部改用 DSH 当前语义 token，侧栏拆为概览 / 验收 / 计划 / 证据 / 团队与上下文，任务条改为单行状态轨，聊天完整卡复用分段进度；上下文预算与子智能体列表接入真实 Host 数据。
- v0.9.1：任务卡注册进会话悬浮面板（与 `conversation.session.panel.section` 的环境/上下文并列）；任务条宽度对齐 Service Console，打开任务卡优先定位悬浮面板。
- v0.9.2：悬浮任务卡改用 DSH 原生尺寸与原生行标记，验收/计划/证据可折叠，排序在面板最后，并补上刷新和打开完整卡两个查看操作。
- v0.9.3：适配 DSH 0.4.0-rc.1——engines、cordis 与平台 devDependency 对齐 0.4.0-rc.1，客户端等待 `remote:jiyr0119MissionDeck`，兼容矩阵 pinned 到 0.4.0-rc.1。

当前：

- **v0.9.3（当前）**：适配 DSH 0.4.0-rc.1——`engines.dsh` 为 `>=0.4.0-rc.1 <0.5.0-0`，`@deepseek-ai/cordis` 为 `~4.3.0`，`@deepseek-ai/dsh-typert-protocol` 为 `0.4.0-rc.1`；客户端等待关联服务键 `remote:jiyr0119MissionDeck`，兼容矩阵 pinned 到 `0.4.0-rc.1`。0.4 破坏面核对未发现其他适用项；输入区停靠区按指南保留 `--dsh-composer-card-max-width`。七个工具、`/deck`、五项配置与 Remote `snapshot`/`team` 契约均未变，详见 [CHANGELOG.md](./CHANGELOG.md#093--2026-12-28)。
- **v0.9.2**：悬浮任务卡的原生尺寸、折叠分组、末位排序与查看操作，详见 [CHANGELOG.md](./CHANGELOG.md#092--2026-12-28)。
- **v0.9.1**：会话悬浮面板任务区块与任务条宽度对齐，详见 [CHANGELOG.md](./CHANGELOG.md#091--2026-12-28)。
- **v0.9.0**：界面重做，详见 [CHANGELOG.md](./CHANGELOG.md#090--2026-12-28)。七个工具、`/deck` 命令与关闭规则不变。
- **v0.8.3**：修复右侧栏任务面板一直显示「读取任务卡失败：the mission channel is still mounting」——客户端按 `remote.[MISSION_NAMESPACE]` 等待，却写死读取 `.mission` 属性，导致 face 永远是 `null`；现改为读取 `remote[MISSION_NAMESPACE]`（`jiyr0119MissionDeck`）。新增 client apply 接线回归测试。v0.8.2 的 Star 引导与其余行为不变。
- **v0.8.2**：给一颗 Star 引导——右侧栏「任务」面板底部新增一行本地化的 `star.ask` + `star.cta`（中文 / 英文），在新标签页打开本仓库 GitHub 主页；README 顶部新增居中 Star CTA。链接是普通外链，点击不联网、不写文件、不触发 Remote。任务卡行为、七个工具、配置项与依赖相对 v0.8.1 均不变。
- **v0.8.1**：适配 DSH 0.3.0-rc.5——平台 devDependency `@deepseek-ai/dsh-typert-protocol` 从 `0.3.0-rc.4` 对齐到 `0.3.0-rc.5`，`engines.dsh` 保持 `>=0.3.0-rc.1 <0.4.0-0`，`@deepseek-ai/cordis` / `@deepseek-ai/schemastery` 的声明范围不变；`scripts/compat.mjs` 与 `.github/workflows/compat.yml` 的 pinned 版本同步到 `0.3.0-rc.5`；Remote 契约、侧栏/输入框槽位、Client 注入与 Host 服务接口经 rc.4→rc.5 发布包核对无变化，功能与 v0.8 相同。
- **v0.8**：计划让位 DSH plan mode——`mission_plan` 只记录（`recorded`），审批用 DSH `/plan`，v0.4 的计划门禁、`gate` 配置与 `/deck approve` / `/deck reject` 命令移除（breaking）；`/deck resume` 与 `mission_start({ resumeFrom })` 续接时带上归档计划（记为 `recorded`），证据仍从零开始；关闭时在 `mission/closed` 冻结 covered/total，`history` 与 `/deck list` 在 HEAD 变化后仍显示 close-time 覆盖（旧日志回退当前 HEAD；已关闭任务自己的卡仍按当前 HEAD 显示 stale/unverifiable）；cwd 统一（工具 `ensure(agent)`，`/deck` 与面板有 live agent 时优先 `ensure`、否则 `get(session)`，异步解析已接入）；账本投影暂缓（journal 仍是唯一实时账本，见「边界」）。七个工具、`review: required`、`acceptance: user` 与 pinned 的 `0.3.0-rc.4` 保持不变（v0.8.0）。

下一步：

- 继续观察真实使用数据，再决定是否做账本投影或证据可核验深化；不加新的审批门禁。

## 和 plan mode、Tower 的分工

计划审批不归任务舱：需要用户批准计划时用 DSH 自带的 plan mode（`/plan`）——计划模式下模型通过 `exit_plan_mode` 呈交计划，用户在那里批准或要求修改；`mission_plan` 只在任务卡上记录计划，不拦证据也不拦关闭。任务舱不读取 plan-mode 状态，因此卡上的计划不等于「用户已批准」。

和 `dsh-tower` 的关系：只在「证据 + 完成检查」上重叠，其余不重复——我们不做 worktree、合并门禁、评审轮次，也不接管会话；分支/tip 评审仍归 Tower，`mission_review` 至多为任务卡本身拉起一个只读复核，不是分支评审。任务舱更轻、适合任意多步交付；但让证据可核验的是 Git：非 Git 工作区里实测证据不可验证、`delivered` 不可达（请用 `partial` / `abandoned`）。Tower 更适合多 agent 的代码分支交付。完整对比与「还要借鉴什么」见 [docs/COMPARISON.zh.md](./docs/COMPARISON.zh.md)。

<!-- family:start -->
## DSH 插件系列

同一作者（@jiyr0119）的其余插件（GitHub · npm）：

- [工作区文件检索 · Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-workspace-explorer) — 右侧栏文件树、搜索、@ 引用与冲突检测编辑
- [Git 审阅 · Git Review](https://github.com/Jiyr0119/dsh-git-review) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-git-review) — 右侧栏逐文件 diff、按 hunk 暂存提交
- [本地服务控制台 · Service Console](https://github.com/Jiyr0119/dsh-service-console) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-service-console) — 发现本地端口与服务，安全查看/停止/重启
- [写入前审阅闸门 · Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-write-gate) — write / edit / apply_patch 执行前人工放行或拒绝
- [插件起步模板 · Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-plugin-starter) — 原生插件 Host/Client 脚手架与构建测试模板
<!-- family:end -->

## 许可

MIT
