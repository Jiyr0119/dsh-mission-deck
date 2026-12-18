# 任务舱 · Mission Deck

> 会话语义级任务卡：开任务时冻结验收标准，每交一次活记一条证据，HEAD 变了自动标 stale。

DSH 里最贵的一句话是「做完了」。任务舱不替你判断，它只做三件事：

1. **冻结**：开任务时把目标（引用你的原话）和验收标准写下来，之后谁都改不了；
2. **记账**：每交付一次记一条证据，实测（test / file / commit / review）和自述（note）分开显示，指纹对不上当前 HEAD 就标 `stale`；
3. **回读**：`/deck status` 或 `mission_status` 从日志重放任务卡，会话断了也不丢。

## 安装

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

或在 DSH **插件 → 添加插件** 里粘贴本仓库地址。装好后重启 DSH。

## 三个工具

| 工具 | 作用 |
|---|---|
| `mission_start(goal, acceptance[])` | 开任务，冻结 1–12 条验收标准 |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | 记一条证据；`note` 只算自述 |
| `mission_status()` | 读回任务卡（JSON，聊天里渲染成卡片） |

`/deck status` 打印同一张卡片的文本版；`/deck help` 看说明。**开始任务不用命令**：直接说要交付什么，模型会调 `mission_start`。

## 卡片长什么样

- 验收逐条显示：`✓` 有实测证据 / `~` 只有自述 / `○` 无证据；
- 证据逐条显示：类型、引用、指纹；指纹与当前 HEAD 不一致时整行标黄并注明 `stale`；
- 只有每条验收都被**新鲜实测证据**覆盖，状态才会变成「已交付」。

## 边界

- 只读账本：不改会话、不写工作区、不联网；
- 不做编排：不拉子 agent、不合并代码、不做 worktree（那是 swarm / tower 的地盘）；
- 不替代 goal / todo：goal 管「要不要继续跑」，todo 管「下一步做什么」，任务舱只管「交付与证据」；
- 日志与 `~/.dsh/mission-deck/*.jsonl`（`0600`）是**缓存**，事实源是会话日志；缓存丢了可以重放。

## 数据

| 内容 | 位置 |
|---|---|
| 任务日志 | `<DSH_HOME>/mission-deck/<会话 id>.jsonl`（默认 `~/.dsh/mission-deck/`） |
| 权限 | 目录 `0700`、文件 `0600` |

## 路线图

- v0.1（当前）：三个工具 + `/deck status` + 聊天内卡片；
- v0.2：右侧栏任务列表、stale 手动复核、任务卡导出 Markdown；
- v0.3：可选计划门禁（`mission_plan` / `mission_verdict`，默认关）；
- v0.4：只读适配器，把 swarm / tower / context 的状态聚合进同一张卡。

## 许可

MIT
