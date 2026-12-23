# 任务舱 · Mission Deck

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-mission-deck)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

> 会话语义级任务卡：开任务时冻结验收标准，每交一次活记一条证据，HEAD 变了自动标 stale，关闭时校验覆盖。

DSH 里最贵的一句话是「做完了」。任务舱不替你判断，它只做四件事：

1. **冻结**：开任务时把目标（引用你的原话）和验收标准写下来，之后谁都改不了；
2. **记账**：每交付一次记一条证据，实测（test / file / commit / review）和自述（note）分开显示，指纹对不上当前 HEAD 就标 `stale`；
3. **校验关闭**：`mission_close` 只有在每条验收都被新鲜实测证据覆盖时才肯记「已交付」，否则只能 `partial` / `abandoned` 并写原因；
4. **回读**：`/deck status`、`/deck export` 或右侧栏「任务」面板从日志重放任务卡，会话断了也不丢；已关闭的任务进入 `history`。

## 安装

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

或在 DSH **插件 → 添加插件** 里粘贴本仓库地址。装好后重启 DSH。

## 四个工具

| 工具 | 作用 |
|---|---|
| `mission_start(goal, acceptance[], resumeFrom?)` | 开任务，冻结 1–12 条验收标准；传 `resumeFrom`（任务 id 或 `last`）可续接已归档任务卡 |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | 记一条证据；`note` 只算自述；带 commit `tip` 时随 HEAD 变化标 stale |
| `mission_status()` | 读回任务卡（JSON，聊天里渲染成卡片，面板用同一份数据） |
| `mission_close(outcome, summary?)` | 关闭任务；`delivered` 需全部覆盖，否则报错让你改用 `partial` / `abandoned` |

命令：`/deck status` 打印文本卡片，`/deck list` 列出历史任务，`/deck export` 导出 Markdown，`/deck plan` 看计划，`/deck approve [planId]` / `/deck reject [planId]` 由你拍板待批准的计划，`/deck cards` 列出归档卡，`/deck resume [id|last]` 续接归档卡，`/deck help` 看说明。**开始任务不用命令**：直接说要交付什么，模型（按常驻提示）会调 `mission_start`；如果它没调，直接说「用任务舱开一个任务」即可。

## 面板里的团队快照（v0.3）

侧栏面板在任务卡下面多一段**只读**聚合：

- **上下文**：`contextTimeline` 投影给的 used / window / %（没装 dsh-context 就隐藏）；
- **蜂群**：按当前会话 id 找 swarm-board 的 `<DSH_HOME>/storages/swarm-board/<会话>.json`，显示标题、成员、最新帖子、帖子数；
- **Tower**：`<git-common-dir>/dsh-tower/state.json`（schema v5），显示本仓库的 mission、状态、任务进度与最近评审。

不 import 任何插件，只读文件与服务；任何一个不存在都返回 `null`，面板照常显示任务卡。

## 配置（profile 的 `cordis.patch.yml` → `mission-deck` 行）

| 字段 | 默认 | 含义 |
|---|---|---|
| `dataDir` | `''` | journal 目录，空 = `<DSH_HOME>/mission-deck` |
| `maxAcceptance` | `12` | 单个任务最多冻结的验收条数 |
| `gate` | `off` | `user`：`mission_evidence` 与 `delivered` 关闭前必须由用户 `/deck approve` 计划 |
| `acceptance` | `auto` | `user`：`delivered` 关闭经 `userQuestions` 固定选项由用户确认 |
| `review` | `off` | `required`：`delivered` 需要针对当前证据摘要的新鲜 `pass` 复核结论 |
| `reviewProvider` | `spawn` | 复核子 agent 使用的子代理 provider |

## 它怎么让模型「自觉」

插件注册一段常驻系统提示（`systemPrompt.section`，约 200 字），告诉模型：多步骤任务先 `mission_start`；每完成一项可验证的工作就 `mission_evidence`；声称完成前 `mission_status`；收尾 `mission_close`。一段话，只在会话里出现一次，不是每步重复。

## 界面

- **聊天内卡片**：验收逐条 `✓ / ~ / ○`，证据类型与指纹，stale 整行标黄；关闭后显示 outcome 与 summary；
- **右侧栏「任务」面板**（v0.2）：跟着当前会话走，2.5 秒轮询 Host 任务日志，只读；读取失败保留上一张卡并显示重试行。
- **输入框上方的任务条**（v0.6.3，`conversation.input.dock`，与服务控制台同一位置）：对话里一旦有任务就自动出现（状态 + 目标 + 覆盖率 + 「打开任务卡」），并在任务首次出现时自动打开右侧栏任务标签页，不需要手动找入口。

## 边界

- 只读账本：不改会话、不写工作区、不联网；唯一的写是本会话的 journal（`0600`）；
- 不做编排：不拉子 agent、不合并代码、不做 worktree（那是 swarm / tower 的地盘）；
- 不替代 goal / todo：goal 管「要不要继续跑」，todo 管「下一步做什么」，任务舱只管「交付与证据」；
- 日志 `~/.dsh/mission-deck/*.jsonl`（`0600`）是**本插件唯一的账本**；会话日志里保留了每次工具调用的原文，但任务卡不会自动从会话日志重建——删掉 journal 即丢历史；
- 面板走插件自己的 Typert Remote 命名空间 `jiyr0119MissionDeck`，参数名 `sessionId` 由网关按会话授权，不枚举会话；
- stale 的 HEAD 取当前会话的工作目录（活跃会话）或宿主 cwd（冷会话回退），非 git 目录不做 stale 判定。

## 数据

| 内容 | 位置 |
|---|---|
| 任务日志 | `<DSH_HOME>/mission-deck/<会话 id>-<hash>.jsonl`（默认 `~/.dsh/mission-deck/`）；可用配置 `dataDir` 覆盖 |
| 权限 | 目录 `0700`、文件 `0600` |

## 跨会话归档与续接（v0.5）

- 任务关闭时写入 `<journal 目录>/cards/<任务id>.md`（Markdown 任务卡）和 `cards/index.json`（最多 100 条，`0600`，原子写）；写失败只记日志，不影响关闭。
- `/deck cards` 列归档；`/deck resume [id|last]` 在新会话里续接：目标 + 验收标准照搬，`resumedFrom` 记来源，**证据从零开始**（旧回执不跨会话迁移）；`last` 优先同工作目录的卡。
- 模型侧等价入口：`mission_start({ resumeFrom: 'm-…' | 'last' })`。

## 模型不调用怎么办

插件不强制工具调用。它做了两件事把概率压低：约 190 字的常驻系统提示，以及一张摆在会话里的卡——漏记就露出来。模型仍然不调，卡就是空的；空卡本身就是信号，`/deck status` 随时可查。

## 路线图

- v0.1：三个工具 + `/deck status` + 聊天内卡片；
- **v0.2（当前）**：`mission_close` + 多任务历史 + `/deck list/export` + 右侧栏「任务」面板 + 系统提示 nudge；
- **v0.3**：只读「团队快照」——上下文预算、本会话蜂群、本仓库 Tower 任务；
- **v0.4**：`mission_plan` 计划提交 + `gate: user` 用户批准（`/deck approve`/`reject`）+ `acceptance: user` 人类接受（`userQuestions` 固定选项）；
- **v0.5**：跨会话卡片归档（`cards/`）+ `/deck cards` / `/deck resume` + `mission_start({resumeFrom})`；
- **v0.6（当前）**：复核子 agent（`mission_review` / `mission_verdict`）+ `review: required` 门禁；
- 之后：UI 规范统一、记忆插件写回。

## 和 Tower 的区别

和 `dsh-tower` 的关系：只在「证据 + 完成门禁」上重叠，其余不重复——我们不做 worktree、合并门禁、评审轮次，也不接管会话。任务舱更轻、不依赖 Git，适合任意多步交付；Tower 更适合多 agent 的代码分支交付。完整对比与「还要借鉴什么」见 [docs/COMPARISON.zh.md](./docs/COMPARISON.zh.md)。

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
