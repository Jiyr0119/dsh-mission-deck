# 任务舱 · Mission Deck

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
| `mission_start(goal, acceptance[])` | 开任务，冻结 1–12 条验收标准；同一会话同时只有一个进行中的任务 |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | 记一条证据；`note` 只算自述；带 `tip` 时随 HEAD 变化标 stale |
| `mission_status()` | 读回任务卡（JSON，聊天里渲染成卡片，面板用同一份数据） |
| `mission_close(outcome, summary?)` | 关闭任务；`delivered` 需全部覆盖，否则报错让你改用 `partial` / `abandoned` |

命令：`/deck status` 打印文本卡片，`/deck list` 列出历史任务，`/deck export` 导出 Markdown，`/deck help` 看说明。**开始任务不用命令**：直接说要交付什么，模型会调 `mission_start`。

## 它怎么让模型「自觉」

插件注册一段常驻系统提示（`systemPrompt.section`，约 200 字），告诉模型：多步骤任务先 `mission_start`；每完成一项可验证的工作就 `mission_evidence`；声称完成前 `mission_status`；收尾 `mission_close`。一段话，只在会话里出现一次，不是每步重复。

## 界面

- **聊天内卡片**：验收逐条 `✓ / ~ / ○`，证据类型与指纹，stale 整行标黄；关闭后显示 outcome 与 summary；
- **右侧栏「任务」面板**（v0.2）：跟着当前会话走，2.5 秒轮询 Host 任务日志，只读；读取失败保留上一张卡并显示重试行。

## 边界

- 只读账本：不改会话、不写工作区、不联网；
- 不做编排：不拉子 agent、不合并代码、不做 worktree（那是 swarm / tower 的地盘）；
- 不替代 goal / todo：goal 管「要不要继续跑」，todo 管「下一步做什么」，任务舱只管「交付与证据」；
- 日志 `~/.dsh/mission-deck/*.jsonl`（`0600`）是**缓存**，事实源是会话日志；缓存丢了可以重放；
- 面板走插件自己的 Typert Remote 命名空间 `mission`，参数名 `sessionId` 由网关按会话授权，不枚举会话。

## 数据

| 内容 | 位置 |
|---|---|
| 任务日志 | `<DSH_HOME>/mission-deck/<会话 id>.jsonl`（默认 `~/.dsh/mission-deck/`） |
| 权限 | 目录 `0700`、文件 `0600` |

## 路线图

- v0.1：三个工具 + `/deck status` + 聊天内卡片；
- **v0.2（当前）**：`mission_close` + 多任务历史 + `/deck list/export` + 右侧栏「任务」面板 + 系统提示 nudge；
- v0.3：可选计划门禁（`mission_plan` / `mission_verdict`，默认关）；
- v0.4：只读适配器，把 swarm / tower / context 的状态聚合进同一张卡。

## 许可

MIT
