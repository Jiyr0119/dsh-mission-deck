# Changelog

## 0.10.1 — 2026-12-29

**修复会话工作目录解析：工具、`/deck` 与右侧栏按会话自身记录的目录（`workingDirectory` 投影 / Session header）及冷会话观察解析 cwd，不再把 DSH profile 目录当成会话仓库；其他会话的实测证据不再被误标 `unverifiable`。**

### Fixed

- **用户可见影响：其他会话的实测证据被标 `unverifiable`，`mission_close(delivered)` 不可达。** 在 Desktop 等宿主中，会话工作目录曾被解析为 DSH 配置目录（例如 `/Users/jonathan/.dsh/profiles/desktop`）而不是会话 workspace 的 Git 仓库：相对 `file` 证据按 profile 目录校验，HEAD 也在 profile 目录查不到，于是所有实测证据都不可验证、只能以 `partial` 收尾。修复后，只要会话在 `workingDirectory` 投影或 Session `header.cwd` 里记录了项目目录，工具、`/deck` 与面板就按该目录解析 `file` 证据并绑定项目 HEAD。
- **根因 1：cwd 服务在 `apply()` 时被缓存。** `src/index.ts` 曾在插件挂载时一次性读取 `workingDirectory`、`sessions`、`agents` 并闭包缓存；这些服务晚于插件挂载时缓存为 `undefined`，之后永远不再刷新。现在每次解析都通过 `cwdServices()` 惰性 `ctx.get(...)` 读取 `workingDirectory`、`sessions`、`agents`、`sessionProjections`、`sessionQuery`。
- **根因 2：冷会话与无常驻 Agent 的会话缺少解析路径。** 旧逻辑只查 live Agent 的 `workingDirectory.ensure` 与 live Session 的 `workingDirectory.get`；冷会话（无 live Agent，`sessions.get` 也拿不到）没有可用来源。新增 `src/host/cwd.ts`（`resolveAgentCwd` / `resolveSessionCwd` / `sessionDirectory` / `isUsableDirectory`），解析顺序为：
  - live Agent（工具调用携带的 Agent，或 `agents.get(sessionId)`）：其 Session 的 `workingDirectory` 投影 → Session `header.cwd`（原始项目目录）→ 仅在两者都没有记录目录时调用 `workingDirectory.ensure(agent)`（校验/修复）；
  - live Session（`sessions.get(sessionId)`）：`workingDirectory` 投影 → `header.cwd` → 仅当会话完全没有记录目录时调用 `workingDirectory.get(session)`（部署默认）；
  - 冷会话：通过 `sessionQuery.observeSession(sessionId, { projectionMode: 'all' })` 读取投影 `values.workingDirectory`，回退 `observation.header.cwd`，并始终在 `finally` 中 `disposeObservation` 释放观察租约；因此 Host 进程 cwd 不是仓库时，冷会话面板仍按 workspace 解析 HEAD；
  - 所有来源都失败时返回 `null`、不抛错；调用方保留宿主进程 cwd 作为最后兜底（仅当会话没有任何可用目录来源时才会走到）。
- **根因 3：解析失败时的宿主 cwd 兜底被误当成会话目录。** 旧路径在服务缺失或会话没有 live Agent 时直接回退 `process.cwd()`；在 Desktop 下这是 DSH profile 目录。新的解析在会话有投影或 `header.cwd` 时不会经过宿主 cwd，只有全部来源都为空时才沿用既有兜底。
- **接线与类型。** `src/host/adapters.ts` 的 `SessionQueryLike.observeSession` 补充 `projectionMode?: 'all' | 'none'` 与 `header?: { cwd?: unknown }`；`src/index.ts` 的 `cwdOfSession` / `cwdOfAgent` 改为调用 `src/host/cwd.ts`。未改 DSH、mission journal、schema 或客户端界面。

### Added

- **`src/host/cwd.ts`**：`resolveAgentCwd`、`resolveSessionCwd`、`sessionDirectory`、`isUsableDirectory`，以及 `CwdServices` / `SessionCwdLike` / `AgentCwdLike` / `WorkingDirectoryLike` / `AgentsLike` 类型；服务对象由调用方在每次解析时注入，所有失败降级为 `null`。
- **`test/cwd.test.ts`**（16 项）：`isUsableDirectory`、`sessionDirectory`（投影优先于 header、header 回退、两者皆无）、`resolveAgentCwd`（无服务仅 Agent Session header、投影优先、仅在无记录目录时 `ensure`、回退 Session 查询且不递归 `agents.get`、全失败返回 `null`）、`resolveSessionCwd`（live Agent、live Session header 优先于部署默认、仅无记录目录才用 `workingDirectory.get`、`agents.get` 回退、冷观察投影 / header 与 `disposeObservation`、异常降级并仍释放观察）。
- **`test/host-cwd-apply.test.ts`**（2 项集成）：`apply()` 之后才挂载 `sessions` 服务仍能按会话目录校验 `file` 证据；完全没有 cwd 服务时从 Agent Session 的 `header.cwd` 解析目录。

### Unchanged

- 七个工具的名称、参数与返回行为；`/deck` 子命令；五项配置（`dataDir`、`maxAcceptance`、`acceptance`、`review`、`reviewProvider`）；journal 位置、事件格式与 `0600` 权限；归档与复核映射；`digestOfFields`；关闭 / 证据 / 复核判定；快照字段（`evidence[].acceptance`、`closePolicy`）；Remote `snapshot` / `team` 契约；全部 UI 行为与文案；DSH 兼容基线 0.4.0-rc.1（`engines.dsh` `>=0.4.0-rc.1 <0.5.0-0`、`@deepseek-ai/cordis` `~4.3.0`、`@deepseek-ai/dsh-typert-protocol` `0.4.0-rc.1`）。没有新增配置项、运行时依赖或网络请求，仍不写工作区；改动仅限 cwd 解析内部接线。

### Verified

- **自动化。** `pnpm check`（`typecheck` + `test` + `build` + `smoke`）通过：**19 个测试文件、403 项**全部通过（含新增 `test/cwd.test.ts` 16 项、`test/host-cwd-apply.test.ts` 2 项，以及 `test/assembly.test.ts` 的版本 / 文档头部 / README 断言）；`lib/` 已按当前源码重建。
- **真实隔离 DSH Web 验收（cwd 修复）。** 环境：DSH 0.4.0-rc.1，临时 `DSH_HOME` + web profile + 本地 link 插件；复制当前会话与 10 条证据 fixture；**DSH Web 进程 cwd 设为临时目录（非仓库）**；Playwright Chromium，视口 1280×720。结果：右侧栏显示「进行中 · 验收 5/8」「8 条验收 · 10 条证据」，验收状态为 `covered, covered, selfOnly, expired, unverifiable, covered, covered, covered`，证据状态为 `measured, measured, measured, measured, unverifiable, stale`（与 fixture 一致），「显示全部」可用；修复前同条件全部显示 `unverifiable` / 0 覆盖。该验证证明冷会话面板不再依赖 Host 进程 cwd；live 工具路径由 `test/host-cwd-apply.test.ts` 的集成测试覆盖（Agent Session header / 晚挂载 `sessions`）。
- **既有验收保留。** v0.10.0 的 17 文件 / 385 项测试、`pnpm check` 与真实隔离 DSH Web UI 验收（任务条、右侧栏、悬浮摘要、聊天快照、深色主题等）保留在 0.10.0 条目；v0.10.1 未改 UI 与工具返回契约，浏览器验收结论不变。
- **未验证 / 限制。** Safari / Firefox、真实远程 / SSH host、真实剪贴板权限差异、真实会话面板主动关闭、非 Chromium 布局保持未验证；跨远程执行主机（host）时 HEAD 仍按本地 cwd 语义，留待后续。

### Known limits

- **跨远程执行主机（remote host）的 HEAD 仍按本地目录语义。** 本次只修会话工作目录解析；若会话在远程主机执行，HEAD 与 `file` 校验仍按本地 cwd 处理，尚未验证，留待后续版本。
- **所有来源都拿不到目录时仍有宿主进程 cwd 兜底。** 会话既没有 `workingDirectory` 投影、也没有 `header.cwd`，且 `workingDirectory.get`、`agents.get` 与冷观察都不可用时，解析返回 `null`，工具 / `/deck` / 面板沿用宿主进程 cwd；正常会话有记录目录时不会走到这一步。
- **非 Git 工作区仍无法 `delivered`。** 没有已知 HEAD 时实测证据仍不可验证，只能以 `partial` / `abandoned` 收尾；这与 v0.10.0 相同。
- **UI 既有平台限制不变**：悬浮会话面板不会由插件关闭、文件行号仅文本 / Code 预览生效、工作区外路径不做围栏等，详见 0.10.0 条目与 README / DETAIL。

## 0.10.0 — 2026-12-29

**入口收敛到右侧栏唯一实时「任务卡」：任务条、悬浮面板与聊天快照改成摘要或只读快照；右侧栏新增覆盖环、证据构成图、验收/证据筛选联动与反查、按实际关闭策略判断复核阻塞的下一步引导、复制 ref 与打开文件证据。**

### Changed

- **入口收敛。** 输入框上方任务条的按钮文案从「打开任务卡 ↗」改为「查看任务卡」；任务条、悬浮面板的「打开任务卡」与聊天快照的「打开当前任务卡」现在共用 `index.tsx` 的 `openFullCard()`：优先同步调用 `sidebarRight.openTab(TAB_KIND)` 打开右侧栏，只有侧栏不可用或调用同步抛错时才回退旧的 `openMissionAside(slots)`（通过平台 DOM 标记打开会话面板并滚到任务区块）。右侧栏标签与面板标题统一为「任务卡」（`tab.title` / `panel.title`）；会话悬浮区块标题改为「当前任务」（`aside.title`）。
- **会话悬浮面板只做摘要。** `MissionAsideView` 重写为「当前任务」摘要：原生状态行（状态点、状态词、`covered/total`）、最多 3 行目标、20px `CoverageRing` + `x/y` + 待补/已冻结/全覆（`aside.pending` / `aside.frozen` / `panel.allCovered`）、单行 `next.short.*`、最近一次读取失败提示（`panel.staleRead`）和单个「打开任务卡」按钮。原来的三条折叠行（验收 / 计划 / 证据）、验收/证据明细与「刷新」按钮全部移除；没有任务时不渲染，不占空区块。
- **聊天完整卡改为摘要式只读快照。** `mission_status` 与 `mission_close` 不再渲染旧完整卡或旧五段区块，而是渲染 `MissionCardView` 快照：标题「任务卡」+「快照 · 只读」徽标 + 任务 id + 状态 chip、目标、44px `CoverageRing`、`EvidenceComposition` 与证据/实测/自述/已过期/不可验证四项计数、静态验收小格（`✓ / ! / ~ / ? / ○`，不可点，带 `role="img"` 与状态标签）、一行下一步、脚注，以及仅在注入 `onOpenCurrent` 时出现的「打开当前任务卡」按钮。不再渲染证据行、复制、打开、「显示全部」或验收/计划/证据明细；高频工具 `mission_start`、`mission_evidence`、`mission_plan`、`mission_review` 仍走 `MissionCompactView` 一行摘要。快照记录调用当时的任务状态，不跟随后续轮询或右侧栏筛选。
- **右侧栏成为唯一实时完整卡（`panel.tsx` / `sections.tsx` 重写）。** 标题栏显示「任务卡」、「实时 · 自动刷新」或「已关闭 · 计数冻结」状态与刷新按钮；内容依次为：
  - 概览：64px 分段 `CoverageRing`、状态 chip、目标（最多四行）、覆盖图例（已覆盖 / 需关注 / 无证据）与短计数、`NextStepBlock`、复核 / 接受 / 续接标记；
  - 验收：全部 / 未覆盖 / 已覆盖筛选（带计数，`aria-pressed`）；每行是按钮（`aria-pressed`），选中后证据区只显示该验收关联的记录并把焦点移到证据标题；点选证据行时反查高亮它指向的验收（「eX 指向」）；提供空态、清除筛选与清除选中；
  - 证据：`EvidenceComposition` 构成条、全部 / 实测 / 自述 / 已过期 / 不可验证筛选（带计数与各自图例）、默认最新 6 条、`显示 X / N 条` 计数与「显示全部 / 收起」；每条显示 kind、ref、状态说明、关联验收、记录时间，以及复制/打开操作；
  - 计划（步骤与依据）、历史、团队与上下文、只读提示，Star 行仍保持在最后。
- **交互状态与下一步。** 选中、筛选、展开由 `derived.ts` 的 `reconcileSelection` 调和：2.5 秒轮询同一任务时保持选中/筛选/展开；`sessionId` 或 mission id 变化时重置；筛选、收起或数据变化导致选中验收不可见、选中的证据不在可见列表、或证据关联的验收被筛掉时自动清除对应选中，并通过 `aria-live` 播报（`ev.announce.*`）。焦点移动与滚动只由点击等事件触发，轮询不抢占焦点、不改变滚动位置。下一步（`nextStepOf`）优先级：已关闭 → 阻塞性复核（仅当 `closePolicy.review === 'required'` 且复核为 `requested` / `objected` / 非 fresh）→ 存在未覆盖验收 → `canClose` 为真（ready）→ 等待；等待态带 `reason: 'review' | 'user' | 'unknown'`：`review` 使用既有等待复核文案，`user`（`acceptance: user` 且不是复核原因）显示等待用户确认，其余显示等待交付确认；悬浮摘要与聊天快照的短句相应选 `next.short.waiting` / `next.short.waiting.user` / `next.short.waiting.unknown`。策略不要求复核时，已记录的复核（含旧 `objected` 或过期 `pass`）不再阻塞：全覆盖且 `canClose` 为真时直接进入 ready；`acceptance: user` + `review: off` 显示等待用户确认，不再被误标为「阻塞 · 复核」。未覆盖项逐条显示自述 / 已过期 / 不可验证 / 无证据原因并带「定位」按钮，复核显示状态、异议原因（reason）与修复建议（fix），已关闭显示 outcome、summary、关闭时间（取 `updatedAt`）与冻结措辞。
- **证据操作。** 复制（所有 kind 可复制）：优先 `navigator.clipboard.writeText`，失败时降级为隐藏 `textarea` + `document.execCommand('copy')`（执行后恢复原焦点），再失败提示手动选择；成功/失败都经 `aria-live` 反馈（短暂 toast），且只在发起时的会话与 mission id 仍一致时显示。打开文件：仅 `kind === 'file'` 且宿主注入 `openFile` 时显示「打开」；`index.tsx` 的 `openEvidenceFile(sessionId, ref)` 用 `parseFileRef` 拆出 `:line` / `:line:col`，点击时经 `ctx.get('sessions')` 解析会话工作目录与 hostId（`sessions.binding(sessionId).session.projections.faceOf('workingDirectoryHost')` → `executionWorkingDirectory()` → list 行回退），由 `fileAddressFor` 生成 `dsh-resource://file/session/<sessionId>/<absolute path>`（`hostId` 非空时追加 `?host=`），再调用 `sidebarRight.openResource(address, { params: { line } })`。无 session、无 cwd、无侧栏或调用抛错时返回 `{ ok: false, error }` 并通过 `ev.openFailed` 提示，不阻塞任务卡。`sessions` 只在点击时按需读取，没有加入 `export const inject`，避免缺少该服务的宿主整插件被门控。
- **无障碍与状态播报。** 筛选 chip 与验收 / 证据行使用 `aria-pressed` 与 `aria-controls`；`MissionPanelView` 用 `useId()` 为每个面板生成独立的列表 / 标题 id，多实例下 `aria-controls` / `aria-labelledby` 仍指向本面板；保留紧凑的 `aria-live` 状态区，新增独立的操作播报区（`ev.announce.*`）与复制/打开反馈区（`role="status"`），`aria-atomic`；空态与错误提示可读，焦点在点击后落到证据标题/对应行，清除操作把焦点交回对应的验收 / 证据行或筛选控件；卡片与悬浮摘要的下一步行使用 `role="note"`，`aria-label` 包含正文与 reason/fix；更新文案全部中英成对（`locales.ts` parity 测试保证）。
- **数据与快照字段。** 快照的 `EvidenceView` 新增可选 `acceptance?: readonly number[]`：`src/host/mission.ts` 的 `cardFields` 从既有 `EvidenceRecord.acceptance` 投影（浅拷贝 `[...record.acceptance]`）；`parseSnapshot` 保留该字段，旧快照缺失时按 `[]` 解析。`MissionSnapshot` 另新增可选 `closePolicy?: ClosePolicy`（`{ acceptance: 'auto' | 'user'; review: 'off' | 'required' }`）：`snapshotOf(..., policy)` 把实际生效的关闭策略写入快照（含 empty 分支），`emptySnapshot()` 带默认 `{ acceptance: 'auto', review: 'off' }`；`parseSnapshot` 保留并校验该字段（未知值归一到 `auto` / `off`），旧快照缺失时为 `undefined`，界面按默认 `auto/off` 处理。两个字段都是 additive：`journal` 事件格式未变，`digestOfFields`、覆盖判定与关闭规则均未改。右侧栏的验收筛选、证据反查与链接计数只依赖 `acceptance`，不解析 ref；v0.10 之前写入、未声明 `acceptance` 的证据不会匹配任何验收，但可正常显示和复制；下一步则依据 `closePolicy` 判断复核是否真正阻塞。
- **文档与版本元数据。** `package.json` 版本 `0.9.3` → `0.10.0`，更新中英合并 `description`（唯一实时右侧栏任务卡、覆盖环与证据构成、聊天只读快照、悬浮摘要、三入口直达右栏），keywords 增加 `visualization`、`link`、`accessibility`；`engines`、依赖、devDependencies 与兼容矩阵不变。README（中英）、`docs/DETAIL`（中英）、`docs/COMPARISON`（中英）与 `test/assembly.test.ts` 的版本/头部断言同步到 0.10.0，旧版本历史条目保留。

### Added

- **`src/client/derived.ts`**：纯函数派生层（不依赖 React、DOM 或 Remote）——`evidenceStatus`（self → stale → unverifiable → measured）、`acceptanceReason`（covered → expired → selfOnly → unverifiable → none）、`coverageOf`、`filterAcceptance`、`filterEvidence`、`evidenceListOf`（默认最新 6 条、筛选/选中验收时自动展开、`total` 恒为全量证据数）、`nextStepOf`、`reconcileSelection` 及对应类型。
- **`src/client/viz.tsx`**：纯 SVG / 内联样式数据图形——`CoverageRing`（每个验收一条弧段，支持 20 / 44 / 64px，中心分数与说明在 ≥40px 显示）与 `EvidenceComposition`（实测 → 自述 → 已过期 → 不可验证四段构成条，零计数省略、全零保留轨道）；颜色全部来自 DSH 语义 token，带 `role="img"` 与完整 `aria-label`，不引入外部图表库，不做 I/O。
- **`src/client/file-address.ts`**：`isAbsPath`、`parseFileRef`、`fileAddressFor`，处理相对/绝对路径、Windows 分隔符、URL 编码与 `?host=` 远程主机参数。
- **测试。** 新增 `test/derived.test.ts`（43 项）、`test/viz.test.tsx`（11 项）、`test/file-address.test.ts`（15 项）；更新 `card`、`aside`、`dock`、`client-apply`、`panel`、`mission`、`tools` 等测试以覆盖入口收敛、摘要视图、筛选/选中/反查、复制与打开、快照字段投影（`acceptance` 与 `closePolicy`）、按关闭策略判定阻塞性复核与等待原因、轮询合并/不可见跳过、多实例 id、异步反馈隔离与旧快照兼容。

### Fixed

- **选中状态悬空。** 2.5 秒轮询、筛选或收起导致选中的验收不可见、选中的证据不在可见列表、或其关联验收被筛掉时，`reconcileSelection` 自动清除对应选中并通过 `aria-live` 播报；轮询本身不移动焦点、不改变滚动位置（只在点击后设置焦点/滚动请求）。
- **旧快照兼容。** 旧快照或 v0.10 之前写入的证据缺少 `evidence[].acceptance` 时按 `[]` 解析，验收筛选与证据反查为空而不是误匹配或抛错；旧快照缺少 `closePolicy` 时按默认 `auto/off` 处理。
- **下一步误标复核阻塞。** `nextStepOf` 仅在 `closePolicy.review === 'required'` 且复核为 `requested` / `objected` / 非 fresh 时进入 `review` 阻塞分支；`review: off` 时旧复核记录不再阻塞（全覆盖且 `canClose` 为真时直接 ready），`acceptance: user` 且非阻塞性复核原因时进入等待用户确认（`reason: 'user'`），其余等待为 `unknown`，不再把「等待用户确认 / 等待交付确认」显示成复核阻塞。等待态提供 `next.waiting.user.title/sub` 与 `next.waiting.unknown.title/sub`，摘要短句对应 `next.short.waiting.user/unknown`。
- **轮询防饿死与后台轮询。** 右侧栏与任务条对同一会话合并进行中的读取：上一次读取未返回时，下一次轮询跳过而不是递增序号把结果作废（慢读取不再永远无法提交，也不会堆积请求）；右侧栏在文档隐藏或滚动容器不可见（如未选中的 keep-mounted 右栏标签）时跳过轮询；任务条捕获读取异常，避免未处理的 Promise 拒绝。切换会话仍会开启新读取并丢弃旧结果。
- **多实例 DOM id 与异步反馈串台。** `MissionPanelView` 用 `useId()` 为每个面板生成 `*-acceptance-list` / `*-acceptance-heading` / `*-evidence-list` / `*-evidence-heading`，背景会话或分栏多实例并存时 `aria-controls` / `aria-labelledby` 仍指向本面板。复制降级用的隐藏 `textarea` 在 `execCommand('copy')` 后恢复原焦点；复制 / 打开的异步反馈绑定发起时的会话与 mission id，切换会话或任务后不再显示旧反馈；`fileAddressFor` 对空字符串 `hostId` 不再生成 `?host=`。
- **操作反馈。** 复制在异步剪贴板不可用或被拒绝时降级为隐藏 `textarea` + `execCommand('copy')`，仍失败提示手动选择；打开文件失败返回具名 `{ ok: false, error }` 并显示 `ev.openFailed` 非阻塞提示，不再静默失败。卡片与悬浮摘要的下一步行使用 `role="note"`，`aria-label` 包含正文与 reason/fix（复核阻塞时不再只靠 `title` 提示）。
- **`sessions` 不门控插件。** 打开证据文件按需读取 `sessions` 服务，不进入模块 `inject` 列表；缺少该服务的宿主照常加载任务卡，只是打开文件返回 `no-session` / `no-cwd` / `no-sidebar` 等具名失败。

### Unchanged

- 七个工具的名称、参数与返回语义（快照仅新增可选 `evidence[].acceptance` 与 `closePolicy`）；`/deck` 子命令；五项配置（`dataDir`、`maxAcceptance`、`acceptance`、`review`、`reviewProvider`）；journal 位置、事件格式与 `0600` 权限；归档与复核映射；`missions/closed` 冻结口径；`digestOfFields`；Remote 的 `snapshot` / `team` 方法（`TeamView` 结构不变）；DSH 兼容基线 0.4.0-rc.1（`engines.dsh` `>=0.4.0-rc.1 <0.5.0-0`、`@deepseek-ai/cordis` `~4.3.0`、`@deepseek-ai/dsh-typert-protocol` `0.4.0-rc.1`）；无新增依赖、无新增网络请求；插件仍不改会话日志、不写工作区。

### Verified

- **自动化。** `pnpm vitest run`：17 个测试文件、385 项全部通过（含新增 `derived` 43、`viz` 11、`file-address` 15，以及 `assembly` 的版本/文档头部/README 断言）；`pnpm typecheck` 通过；`pnpm check`（`typecheck` + `test` + `build` + `smoke`）在最终代码上通过，`lib/` 已重建。
- **真实隔离 DSH Web 验收。** 环境：DSH 0.4.0-rc.1，隔离 `DSH_HOME`（临时目录）+ web profile（`base` + `web-app` + 本地 link 插件）；复制真实会话并注入临时 journal fixture（10 条证据：实测 6 / 自述 1 / 已过期 2 / 不可验证 1，覆盖 5/8）；隔离 Web 以仓库为进程 cwd，使 HEAD 可解析；Playwright HeadlessChrome 159，视口 1280×720。结果：
  - 任务条「查看任务卡」打开右侧栏「任务卡」标签并出现完整卡；重开后仍工作。
  - 右侧栏：显示 5/8、10 条证据、`显示 6 / 10 条`；下一步列出 #3 自述、#4 已过期、#5 不可验证且可定位；点 #3 后证据只剩 1 条（`e-fx3`，自述）且焦点落在证据标题；点 #4 后为 2 条已过期；#4 + 证据筛选「实测」→ 0 行、计数 0/10、选中保留、空态可清除；「已过期」筛选 2 条；「不可验证」筛选 1 条；清除筛选回到 6/10；「显示全部」→ 10 行、`10 / 10` 与「收起」；点 `e-fx2` 后验收 #1、#2 出现「e-fx2 指向」高亮；复制 `e-fx4` 出现 toast「已复制 e-fx4 的 ref：pnpm test -- legacy-overflow」；点 file 证据 `e-fx2` 的「打开」→ 右侧栏新增并选中 `panel.tsx` 标签，文件预览定位到第 418 行（截图确认）。
  - 悬浮「会话面板」：显示「当前任务」摘要（进行中、5/8、目标、3 条待补、下一步、打开任务卡），无折叠行与刷新；点「打开任务卡」选中右侧栏「任务卡」标签（宿主会话面板本身无法被插件主动关闭，保持打开——已知平台限制）。
  - 轮询与筛选联动：选中 #3 后等待 3.5 秒仍保持；切验收筛选「已覆盖」→ 选中被清除、证据回到 6/10、筛选生效。
  - 深色主题：用 Playwright `emulateMedia({ colorScheme: 'dark' })` 触发 DSH system theme，右侧栏深浅 token 正常、内容可读（未存截图，人工查看）。
  - 聊天快照卡：真实会话里可挂载快照卡标记（旧轮次因被宿主判为中断而 hidden）；通过其隐藏卡按钮点击验证「打开当前任务卡」可选中右侧栏「任务卡」标签；可见态渲染由组件测试保证。
  - 控制台：仅有复制会话 fixture 的 `/api/changes.summary` 404（已知 fixture 问题），无插件脚本错误；启动期 slot 未声明 warning 随后消失。
- **未验证。** Safari / Firefox、真实远程 / SSH host、真实剪贴板权限差异、真实会话面板的主动关闭、细粒度对比度自动审计，以及非 Chromium 的布局。
- 独立复核后的修正（`closePolicy` 与下一步规则、轮询合并、多实例 id、反馈隔离、空 `hostId`、`role="note"` 等）不改变上述浏览器验收结论。

### Known limits

- **悬浮会话面板会保持打开。** 点击「打开任务卡」只负责选中右侧栏「任务卡」标签；会话面板的可见性状态私有于 `dsh-client-ui-session-panel`，插件没有关闭它的公开接口，因此面板会留在打开状态（宿主行为）。旧的 DOM 回退路径（`openMissionAside`）仍依赖 `data-session-panel-toggle` / `data-session-panel-section` / `data-section-collapse` 标记；标记改名时右侧栏路径不受影响。
- **文件行号只对纯文本 / Code 预览生效。** 打开文件证据时 `line` 通过 `openResource` 的 `params` 传入；Markdown、PDF、Office 等预览会忽略行号，只打开文件。
- **工作区外路径不做围栏。** 证据 ref 里的 `../` 与工作区外绝对路径按平台自身行为解析，任务舱不额外拦截；证据 ref 本身来自模型工具，右栏只负责把地址交给平台。
- **打开文件需要可解析的会话工作目录与右侧栏 `openResource`。** 缺 session、缺 cwd、缺侧栏或调用抛错时返回具名失败并显示 `ev.openFailed`；`sessions` 服务只在点击时按需读取，不加入 `inject`。
- **复制依赖浏览器剪贴板。** 异步剪贴板被拒绝时降级到 `execCommand('copy')`；仍失败时提示手动选择 ref。未在真实受限权限环境与多浏览器中验证。
- **聊天快照是历史快照。** 它不跟随 2.5 秒轮询，也不参与右侧栏的筛选/选中；实时状态以右侧栏为准。
- **旧快照缺 `closePolicy`。** 下一步按默认 `auto/off` 解释：若原配置为 `review: required`，旧快照中的复核不会被判定为阻塞（可能落入等待交付确认）；当前宿主的新快照始终携带该字段。

## 0.9.3 — 2026-12-28

**适配 DSH 0.4.0-rc.1：客户端 Remote 关联服务键迁到 `remote:jiyr0119MissionDeck`，平台依赖、engines 与兼容矩阵对齐 0.4.0-rc.1。**

### Changed

- **平台与依赖。** `package.json` 版本 `0.9.2` → `0.9.3`；`engines.dsh` 升到 `>=0.4.0-rc.1 <0.5.0-0`（接受 0.4.0-rc.1，仍只声明一个发布线）；`@deepseek-ai/cordis` 的 peer/dev 范围从 `~4.2.0` 升到 `~4.3.0`；平台 devDependency `@deepseek-ai/dsh-typert-protocol` 从 `0.3.0-rc.5` 升到 `0.4.0-rc.1`；`pnpm-lock.yaml` 重新解析到 `cordis@4.3.0`、`dsh-typert-protocol@0.4.0-rc.1` 及其依赖。`@deepseek-ai/schemastery` 保持 `^3.19.0`（该范围已覆盖 0.4.0-rc.1 自带的 3.21.0；升级指南没有要求变更，本插件只把它用于 `Config` schema）。
- **客户端 Remote 关联服务键（0.4 破坏面）。** DSH 0.4 用 `:` 而非 `.` 解析关联 Cordis 服务键。`src/client/index.tsx` 的注入从 `ctx.inject(['remote', 'remote.jiyr0119MissionDeck'], …)` 改为 `ctx.inject(['remote', 'remote:jiyr0119MissionDeck'], …)`；读取已挂载 face 的属性访问仍为 `scope.remote[MISSION_NAMESPACE]`（即 `ctx.remote.jiyr0119MissionDeck`），Host 侧 `@Remote` 服务、`remote.$mount` 贡献与 `snapshot`/`team` 方法均未变。0.4 运行时仍兼容旧 `.` 键，但本插件不再依赖该临时兼容层；`test/client-apply.test.ts` 的 harness 只提供 `remote:` 键，并新增断言确认注入使用冒号键且不再出现 `remote.`。
- **0.4 其余变更面核对（均不适用/无需改动）。** 逐项核对 0.4.0-rc.1 升级指南：本插件不使用 `Workspace.path` / `workspace/follow` / `workspaceFiles` / `workspace.rename` / `workspace/session-stop`；不注入 `timer` / `std:timer`（只使用 Node/浏览器全局 `setTimeout`/`setInterval`）；不调用 `ctx.on()`/`ctx.once()`（无布尔 `prepend`）；不使用 `agentLoop.create`、`agentCarrier`、`parentAgentOptionsForDelegation`、`jobs`/`detached`、`forge`、`sessionSearch`、`newFilePreview`、会话滚动标记或 transcript 宽度变量。复核子 agent 仍通过 `subagents.startActivation({ provider, label, parent, delivery: 'parent', signal, prompt })` 启动；`sessionQuery.observeSession`、`sessionProjections.getProjections`、`tokenMeter.contextPressure`、`subagents.listDescendants`、`userQuestions.ask`、`tools.register`、`commands.register`、`systemPrompt.section` 与 `workingDirectory.ensure/get` 均按 0.4.0-rc.1 发布包核对，读取形状未变。
- **会话面板与保留 id。** `conversation.session.panel.section` 仍使用 id `mission-deck`（`order: 1000`），没有注册到 `conversation.session.panel.environment.row`，也没有使用保留 id `environment`；0.4.0-rc.1 仍发出 `openMissionAside` 与浮动卡片依赖的 `data-session-panel-toggle`、`data-session-panel-section`、`data-section-collapsed`、`data-section-collapse`、`data-session-panel-row`、`data-row-part` 标记，`test/client-apply.test.ts` 增加断言防回退。
- **输入区宽度变量保留。** `--dsh-composer-card-max-width` 仅由 `conversation.input.dock` 里的任务条读取；0.4 只在 Chat 正文的消息列重置内容宽度变量，指南明确输入区及其停靠区不受影响，因此保留该变量与现有宽度公式；聊天卡（`tool.call.toolview`）不读取 `--dsh-chat-content-width` 或 `--dsh-composer-card-max-width`。
- **兼容矩阵与文档。** `.github/workflows/compat.yml` 的 pinned leg（注释、job 名、`--dsh` 参数）与 `scripts/compat.mjs` 的示例/提示从 `0.3.0-rc.5` 同步到 `0.4.0-rc.1`；README（中英）、`docs/DETAIL`（中英）、`docs/COMPARISON`（中英）版本与兼容矩阵说明更新到 v0.9.3 / 0.4.0-rc.1。`test/assembly.test.ts` 新增发布元数据断言（版本、engines、cordis/平台 devDependency、compat pinned、README/CHANGELOG/docs 版本一致）。

### Unchanged

- 七个工具、`/deck` 子命令、五项配置、journal 位置与格式、归档与复核映射、关闭/证据/复核判定、Remote `snapshot`/`team` 契约以及只读界面行为均未变；没有新增依赖或网络调用。

### Verified

- `pnpm install --registry=https://registry.npmmirror.com` 后实际安装 `@deepseek-ai/cordis@4.3.0`、`@deepseek-ai/dsh-typert-protocol@0.4.0-rc.1`。
- `pnpm typecheck`、`pnpm test`（14 个文件、211 项）、`pnpm build`、`pnpm smoke`（新增校验 `typertRemote` 命名空间与 `snapshot`/`team` 两个 `@Remote` 标记）、`node scripts/compat.mjs --dsh 0.4.0-rc.1 --dry-run`、`git diff --check` 全部通过。
- 对照 0.4.0-rc.1 发布包核对了本插件实际用到的 Remote/Gateway、Session panel、sidebar-right、tool view、tools、commands、systemPrompt、subagent、userQuestions、sessionQuery、sessionProjections、tokenMeter 与 workingDirectory 契约，并确认 workspace 相关变更不适用于本插件；未在真实浏览器或桌面 profile 中重新运行 Web 会话，UI 表现沿用 v0.9.2 的浏览器验证。

## 0.9.2 — 2026-12-28

**悬浮面板任务卡改为原生 DSH 尺寸与可折叠分组，排在所有面板区块之后。**

### Changed

- **原生尺寸。** 浮层（280px）与停靠（300–360px）改用与 Session panel 行一致的 13px 主行、12px 正文/细节、11px 元信息；去掉 22px 大数字与嵌套的 `SurfaceCard`，改用 `data-session-panel-row` / `data-row-part` 标记复用官方面板的 28px 行、hover、focus-visible 与对齐。目标最多三行，验收项不再强制编号与右侧徽章挤压正文。
- **可折叠内容。** 验收、计划、证据各是一条原生行，默认折叠，只显示概览、分段进度与各项数量；点击箭头行展开（`aria-expanded` / `aria-controls` 同步，键盘可操作），再次点击折叠。计划展开显示步骤与依据，证据展开显示实测/自述/已过期/不可验证计数及最近 6 条记录。
- **排序在最后。** `conversation.session.panel.section` 的 `order` 从 5 改为 1000；在官方「环境」、dsh-context「上下文」、子智能体/后台任务活动之后显示。
- **查看交互。** 浮层底部补充「刷新」与「在右侧栏打开」两个行内操作；刷新触发一次立即重读，右侧栏打开完整任务卡。任务卡仍是只读账本：验收、证据、关闭由模型工具写入，不在 UI 中修改（这是原有设计，之前的缺口是缺少查看交互而非缺少写操作）。
- **定位更稳。** `openMissionAside` 在面板挂载/首次布局后重复对齐一次任务区块顶部，解决作为最后一个区块时首击未滚动的问题；点击「打开任务卡」会滚到该区块可见位置。

### Verified

- `pnpm typecheck`、`pnpm test`（14 个文件、205 项）、`pnpm build`、`pnpm smoke`。
- 隔离 DSH 0.3.0-rc.5 Web 环境（临时 `DSH_HOME`；本地插件 + Service Console + dsh-context；复制真实 AIS 会话 + 未关闭任务 fixture）：面板区块顺序为「环境」「上下文」「子智能体」「任务卡」；验收/计划/证据三条折叠行可逐项展开；「在右侧栏打开」打开完整任务卡；明暗主题正常；插件控制台无错误（仅复制历史会话的 `/api/changes.summary` fixture 404）。

## 0.9.1 — 2026-12-28

**任务卡进入会话悬浮面板，任务条与 Service Console 同宽。**

### Added

- **悬浮面板区块。** 客户端向 `conversation.session.panel.section` 注册 `mission-deck` 区块（`order: 5`，标题为 `panel.title`），与内置「环境」、dsh-context「上下文」、子智能体并列。`MissionPanel` 增加 `aside` 变体：不重复标题栏、团队区、提示与 Star，不建立第二层滚动；没有任务、加载中或空任务时返回 `null`，区块标题随之隐藏。`dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-session-panel`。
- **打开任务卡优先进入悬浮面板。** 输入条按钮调用 `openMissionAside`：打开会话面板（已打开时不再切换），展开被折叠的任务区并把区块顶部对齐到面板顶部（`scrollIntoView({ block: 'start' })`）；面板、区块或开关不可用时回退到原右侧栏标签页。
- **测试。** 新增区块注册断言、`openMissionAside` 的缺失/禁用/已打开定位用例、输入条 composer 宽度变量断言，以及 `aside` 无任务不渲染用例。

### Changed

- **任务条宽度对齐 Service Console。** 输入条使用与 Service Console 相同的 DSH composer 宽度变量：`--dsh-composer-side-clearance`、`--dsh-composer-dock-inset`、`--dsh-composer-card-max-width`，居中并设置 `max-width` 与 `box-sizing: border-box`。实测 dock 宽 680px（composer 卡片 712px，Service Console 规则同为 680px），仍是单行无卡片底色的状态轨。
- **悬浮任务卡密度。** 280px 覆盖模式与 300–360px 停靠模式下，概览/验收/计划/证据使用更紧的内边距；长验收文本正常换行，明暗主题与对比度沿用 v0.9.0 的 token 与 `toneText`。

### Verified

- `pnpm typecheck`、`pnpm test`（13 个文件、203 项）、`pnpm build`、`pnpm smoke`。
- 隔离 DSH 0.3.0-rc.5 Web 环境（临时 `DSH_HOME`，本地插件 + Service Console + dsh-context，复制真实 AIS 会话）：点击输入条「打开任务卡 ↗」后会话悬浮面板打开，侧栏依次可见「环境」「任务卡」「上下文」「子智能体」；再次点击时任务区块顶部与面板顶部对齐（同一 y 坐标）；明暗主题正常，控制台 0 errors。

## 0.9.0 — 2026-12-28

**界面重做：任务舱现在使用 DSH 原生主题，并把任务条、侧栏任务卡和聊天卡重排成清晰的层级；侧栏团队区能显示真实上下文预算与子智能体列表。**

### Changed

- **Theme tokens.** 客户端全部从已移除的 `--dsw-alias-text-*` / `--dsw-alias-bg-secondary` / `--dsw-alias-border-secondary` / `--dsw-alias-state-warning-primary` 切换到当前 DSH 语义 token（`label-primary/secondary/tertiary`、`border-l1/l2`、`card-fill`、`bg-layer-3`、`state-success/warn/error-primary`、`button-info-fill`）。浅色主题不再出现黑块卡片，明暗主题使用同一套层级；彩色文字（状态词、徽章、指标、错误、链接）再与 `label-primary` 混合（`toneText` / `LINK_TEXT`），避免 `state-*-primary` 在浅色小字号下对比不足，进度条与状态点保留原始强调色。
- **Sidebar panel IA.** 右侧栏不再直接嵌入聊天气泡：概览卡（状态、完整目标、分段覆盖条、还差 N 条、复核/接受/续接标记）→ 验收 → 计划（编号步骤 + 依据）→ 证据（计数 + 最近 6 条）→ 团队与上下文 → Star。目标最多四行，验收项带编号，未覆盖项不再每行重复「无证据」（保留屏幕阅读器文本），只剩异常项显示琥珀色「自述 / 证据已过期 / 不可验证」徽章。标题栏只保留刷新按钮。
- **Composer strip.** 输入框上方的任务条改成单行、无卡片底色的状态轨：状态点与状态词、目标、`验收 x/y`、微型分段条和幽灵「打开任务卡 ↗」。只在进行中显示、绝不自动打开侧栏的规则不变。
- **Chat card.** 完整卡复用新概览与分段覆盖条；计划显示步骤；证据计数改为紧凑指标；证据备注在有内容时显示。紧凑一行摘要的字段与 `data-dsh-mission-*` 标记保持不变。
- **Team snapshot.** 侧栏在任务卡下新增 `subagents` 列表（仅 `kind: 'child'`，最多 30 条，过滤 diagnostic；显示标签、层级缩进，运行中时显示状态词，未运行状态保留在标题与屏幕阅读器文本中）。上下文预算按 `contextTimeline` → `contextPressure` 投影（优先 `projectedTokens`）→ `tokenMeter.contextPressure` 的顺序读取，并在会话不是 live 时通过 `sessionQuery.observeSession` 读取冷投影。`/api` 不增加端点；仍只接受网关授权的 `sessionId`。
- **Accessibility.** 面板的 `aria-live` 只播报紧凑状态（如「进行中 · 验收 2/6」），不再在每次 2.5 秒轮询时重播整张卡；验收标记 `aria-hidden` 并保留状态文本；错误用 `role="alert"`，刷新与重试按钮至少 28px。

### Added

- **`SubagentView` / `TeamView.subagents`**：共享类型、`parseTeamView` 白名单解析（旧 Host 响应为 `null`）与 `readSubagents` 适配器。Host 通过 `subagents.listDescendants(sessionId, signal)` 读取，2 秒超时并透传取消；服务缺失或抛错时降级为 `null`。
- **主题与侧栏回归测试**：验证旧 token 不再出现、新 token 存在，侧栏区块顺序、紧凑 live region、上下文/子智能体渲染与空态。

### Unchanged

- 七个工具、`/deck` 子命令、五项配置、journal 位置与格式、证据/关闭判定、Remote 命名空间与操作契约均未变；平台依赖、`engines.dsh` 与兼容矩阵保持 DSH 0.3.0-rc.5。

### Fixed

- 中文界面的证据过期标签由残留英文 `stale` 改为「已过期」，与验收徽章「证据已过期」一致。
- 切换会话时侧栏先清空上一张卡并进入读取态，不再在新会话读取完成前短暂显示旧会话的任务。
- 子智能体列表不再每行重复「未运行」；非运行状态只在标题/屏幕阅读器中提供。

### Verified

- `pnpm typecheck`、`pnpm test`（13 个文件、197 项）、`pnpm build`、`pnpm smoke`。
- 隔离的 DSH 0.3.0-rc.5 Web 环境（临时 `DSH_HOME`、本地插件）中，用真实浏览器在明暗主题下检查任务条、右侧栏任务面板、上下文卡与 4 个子智能体列表，并对照复制到隔离环境的真实会话；控制台无插件错误。

## 0.8.3 — 2026-12-26

**修复右侧栏任务面板无法读取任务卡。** 客户端按命名空间常量等待 Remote 服务，但读取挂载后的 face 时写死了旧属性 `.mission`，而实际命名空间在 v0.2 已改为 `jiyr0119MissionDeck`，面板与输入框任务条永远得到 `face === null`，面板一直显示「读取任务卡失败：the mission channel is still mounting」。现改为按 `MISSION_NAMESPACE` 读取；新增 `client apply` 接线回归测试（面板 + 输入框任务条），旧代码下两项测试均失败，修复后通过。

### Fixed

- **任务面板永远停在“still mounting”。** `src/client/index.tsx` 读取 `scoped.remote?.mission` 改为 `scoped.remote?.[MISSION_NAMESPACE]`（`jiyr0119MissionDeck`）；`RemoteLike` 的命名空间属性同步改为计算属性，避免再写死。自 b5e5854 改名以来，面板与任务条对 Host 的读取全部回落到 `no-remote` 的提示。
- **回归测试。** 新增 `test/client-apply.test.ts`：用最小 Cordis/slots harness 跑 `apply()`，断言 `sidebar.right.pane.tab` 与 `conversation.input.dock` 的注入快照能读到 fake face；fixture 只提供 `[MISSION_NAMESPACE]`、不提供 `.mission`，旧实现会红。

### Changed

- Package version `0.8.2` → `0.8.3`；README 当前版本说明、`docs/DETAIL`（中英）与 `docs/COMPARISON`（中英）标题更新到 v0.8.3，历史 v0.8.2 条目保留。无工具、配置项、依赖或 DSH 契约变化。

### Verified

- `pnpm typecheck`、`pnpm test`（12 个文件、183 项）、`pnpm build`、`pnpm smoke` 全部通过，`lib/` 重新构建；在隔离的 DSH 0.3.0-rc.5 web 环境用真实浏览器对比修复前后：修复前复现同一报错，修复后面板显示真实任务卡、控制台无错误。

## 0.8.2 — 2026-12-25

**给一颗 Star 引导（Star prompt）。** 右侧栏任务面板底部新增一行本地化的 `star.ask` + `star.cta` 外链，指向本仓库 GitHub 主页；README 中英文顶部新增居中 Star CTA。纯前端外链：点击不联网、不写文件、不触发 Remote；任务卡行为、七个工具、配置项与依赖均不变。

### Added

- **Panel Star row.** `MissionPanel` now renders one localized prompt (`star.ask`) and a plain anchor CTA (`star.cta`) as its last block — after the team section and the stale-read/error block, outside the `aria-live` region. It follows the existing inline-style + `COLORS` conventions, wraps on narrow widths, and opens `https://github.com/Jiyr0119/dsh-mission-deck` in a new tab with `target="_blank"` and `rel="noreferrer"` (the native `:focus-visible` outline is left untouched). The link is a plain `<a>`: no request, no file write, no Remote call.
- **zh/en dictionaries.** `src/client/locales.ts` gains `star.ask` / `star.cta` in both shipped locales, with the exact explorer copy (`⭐ 顺手留颗 Star，作者能高兴一整天` / `★ 给一颗 Star`; `⭐ Drop a Star if it helped — it makes the author's day` / `★ Give a Star`); every other key set is unchanged and `en`/`zh` stay in parity.
- **README Star CTA.** `README.md` and `README.zh.md` now start with a centered Star call-to-action after the badges block, linking to this repository (`★ Give a Star` / `行，给你一颗 Star`).
- **Tests.** New `test/panel.test.tsx` (6 tests) asserts the Star link target (`https://github.com/Jiyr0119/dsh-mission-deck`, `target="_blank"`, `rel="noreferrer"`), the `star.ask`/`star.cta` keys, zh/en parity and exact copy, the link is a plain anchor with no handler or Remote call, and the row sits last — after the team section and stale-read block (and renders even with no session selected).

### Changed

- Package version `0.8.1` → `0.8.2`. README current-version notes, `docs/DETAIL` (EN/ZH, plus a one-line note in the panel bullet) and `docs/COMPARISON` (EN/ZH) titles now name v0.8.2; historical v0.8.1 entries are left as written. No behavior, tool, config, dependency or platform-compatibility change.

### Verified

- `pnpm install --frozen-lockfile`（Already up to date，锁文件未变）、`pnpm run build`、`pnpm run typecheck`、`pnpm test`（11 个文件、181 项测试）与 `pnpm run smoke` 全部通过；`lib/client.js` 重新构建并包含新的词典与 Star 行，连续两次构建哈希一致，其余 tracked 产物与源码一致。

## 0.8.1 — 2026-12-25

**适配 DSH 0.3.0-rc.5（适配最新 RC）。** 平台 devDependency `@deepseek-ai/dsh-typert-protocol` 从 `0.3.0-rc.4` 对齐到 `0.3.0-rc.5`，`engines.dsh` 保持 `>=0.3.0-rc.1 <0.4.0-0`（semver 已接受 `0.3.0-rc.5`），`@deepseek-ai/cordis` 与 `@deepseek-ai/schemastery` 的声明范围不变；`scripts/compat.mjs` 与 `.github/workflows/compat.yml` 的 pinned 版本同步到 `0.3.0-rc.5`。

### Changed

- **rc.4 → rc.5 变更面已核对。** 对比 rc.4 与 rc.5 发布包：本插件用到的 Typert Remote 契约（`@deepseek-ai/dsh-typert-protocol` 的 `Remote` / `TypertRemoteService`、`@deepseek-ai/dsh-api-remotes`、`@deepseek-ai/dsh-client-remote-connection`）、右侧栏与输入框槽位（`sidebar.right.pane.tab`、`conversation.input.dock`）、聊天工具卡槽位（`tool.call.toolview`）、Client 注入包（`dsh-client-locale`、`dsh-client-ui-tool`、`dsh-client-ui-sidebar-right`、`dsh-client-ui-renderer`）及 Host 服务契约（`tools`、`commands`、`systemPrompt`、`subagents.startActivation`、`userQuestions.ask`、`workingDirectory.ensure/get`、`sessions`、`agent`）均无变化。`dsh-client-ui-tool` 仅调整了终端卡片对 pwsh 与「超时后转后台」结果的展示判断，`dsh-client-modules` 仅更新了构建 commit 标记，均与本插件无关。
- **Docs and metadata.** README (EN/ZH), `docs/DETAIL` (EN/ZH) and `docs/COMPARISON` (EN/ZH) now name v0.8.1 and the rc.5 pinned compatibility leg; the v0.8 feature notes stay as written. Package version `0.8.1`; the v0.8 behavior, seven tools, config fields and boundaries are unchanged.

### Verified

- `pnpm install` 后实际安装 `@deepseek-ai/dsh-typert-protocol@0.3.0-rc.5`；`pnpm build`、`pnpm typecheck`、`pnpm test`（10 个文件、175 项测试）、`pnpm smoke`、`node scripts/compat.mjs --dsh 0.3.0-rc.5 --dry-run` 与 `--probe next alpha` 全部通过；构建后的 `lib/` 与源码一致。

## 0.8.0 — 2026-12-24

### Added

- **Plan carried through resume.** `cards/index.json` rows may now carry an optional `plan` (`steps` + `basis`, written as `null` when the mission had none; old rows without the field mean no plan). `/deck resume [id|last]` and `mission_start({ resumeFrom })` restore an archived plan as the new mission's `recorded` plan (fresh `planId` 1, same steps and basis); the goal and acceptance criteria are copied verbatim and **evidence still starts from zero** (old receipts, review and history do not migrate). `mission_close` writes the current plan and the close-time counts into the archive row.
- **Close-time coverage frozen for history.** `mission/closed` now stores the close-time `covered` / `total`; `history` summaries and `/deck list` report those frozen counts after HEAD moves, so they agree with the archived card instead of dropping when old evidence turns stale. Old journals whose close event lacks the fields fall back to recomputing against the current HEAD. This is a history/list freeze only: the closed mission's own main card still recomputes `stale` / `unverifiable` acceptance rows against the current HEAD, as before.
- **One cwd resolution path.** Tools resolve the calling session's directory with `workingDirectory.ensure(agent)`; `/deck` and the sidebar panel now look up the live agent and prefer `ensure`, falling back to `workingDirectory.get(session)` when no live agent is available (async resolution is awaited through the command, panel and team snapshots). `/deck`, the panel and the tools therefore read the same directory and share the same in-process journal lock.

### Changed

- **Plan handling moved to DSH plan mode.** `mission_plan` is a record only: every new plan is stored as `recorded`, never blocks `mission_evidence` or `mission_close(delivered)`, and never affects `canClose`. `canClose` now folds in coverage plus the `review: required` and `acceptance: user` policies only. Need the user to approve a plan? Use DSH's built-in plan mode (`/plan`): the model presents the plan through `exit_plan_mode`, and the user approves it or asks for changes there. Mission Deck does not read plan-mode state, so a recorded plan says nothing about plan-mode approval.
- **Legacy plan journals stay readable, display-only.** Old journals may still carry `pending` / `approved` / `rejected` plan statuses from the removed plan gate; replay keeps them for display, and none of them gates evidence, a close or `canClose`. A new `mission_plan` replaces an old approved plan instead of refusing with `PLAN_LOCKED`.
- **Ledger projection deferred.** v0.8 does not project the ledger into the session log: DSH does not allow plugins to append new event types to the session log, and `appendPluginRecord` is reserved for DSH's experimental packages. The journal remains the plugin's only live ledger, and cross-session continuity comes from the archive cards. README and `docs/DETAIL` now state this plainly instead of promising ledger projections; whether to revisit it is left to v0.9, driven by real usage data.
- **Docs and metadata.** README (EN/ZH), `docs/DETAIL` (EN/ZH) and `docs/COMPARISON` (EN/ZH) updated for v0.8: seven-tool table, command list without approve/reject, recorded-only plans plus DSH plan mode, archive plan carry-over, close-time coverage freeze, unified cwd resolution, ledger-projection limits, a single current roadmap (v0.7 and v0.8 released together; v0.8 current; next v0.9 — ledger projection or deeper evidence verification only if usage data justifies it, no new approval gates), and the plan-mode/Tower split (plan approval via `/plan`; Tower keeps branch/tip review). COMPARISON no longer lists plan approval or `/deck approve|reject` as Mission Deck's surface. Package metadata: version `0.8.0`; description updated (seven tools, recorded plans carried through resume, frozen close-time coverage); keywords unchanged.
- **Unchanged from v0.7.** Seven tools (`mission_start`, `mission_plan`, `mission_evidence`, `mission_status`, `mission_close`, `mission_review`, `mission_verdict`), `mission_review` still runnable on demand and `review: required` still available, `acceptance: user` still confirmed through `userQuestions`, `scripts/compat.mjs` still pinned to `0.3.0-rc.4`, and dependency versions are unchanged. The v0.7 evidence rules (auto-bound HEAD, `unverifiable`, `file` checks, review-session safety) and UI noise reduction are unchanged.

### Removed

- **Plan gate (breaking).** The `gate` config field, the `PLAN_NOT_APPROVED` and `PLAN_LOCKED` refusals, and the `gate: user` behavior that blocked `mission_evidence` and `mission_close(delivered)` until a plan was approved are removed. Profiles that still carry a `gate` key no longer have a plan gate.
- **Plan approval commands (breaking).** `/deck approve [planId]` and `/deck reject [planId]` are gone: `/deck` now only reads (`status`, `list`, `export`, `plan`, `cards`, `help`), and `resume` is the only subcommand that appends to the journal. Plan approval lives in DSH plan mode (`/plan`); old `mission/plan-approved` / `mission/plan-rejected` journal events are read for history only, and an unknown `/deck` subcommand returns the updated usage text.

### Fixed

- `history` and `/deck list` no longer under-report a closed mission after HEAD moves: they show the close-time coverage frozen in `mission/closed` (matching `cards/index.json`), while old journals without the fields fall back to the current HEAD. Previously both recomputed against the current HEAD.
- A closed mission's archived row and its `history` row can no longer disagree on coverage: both use the close-time counts computed in `mission_close`.
- `mission_plan` no longer leaves an old `approved` plan locked or refuses a resubmission with `PLAN_LOCKED`; a new plan always replaces the previous one.
- `/deck`, the panel and the tools no longer disagree on the session directory: `/deck` and the panel prefer `workingDirectory.ensure` for the live agent and fall back to `get(session)` when no live agent exists, while tools already use `ensure(agent)`; async cwd resolution is awaited in the command, panel and team paths.
- Documentation inaccuracies removed: `gate: user`, `/deck approve` / `/deck reject`, `PLAN_NOT_APPROVED` and `PLAN_LOCKED` are described only as removed v0.4 behavior in historical entries; the current tool table, config table, roadmap and boundaries describe recorded-only plans and DSH plan mode, and state that the ledger is not projected into the session log.

## 0.7.0 — 2026-12-23

### Added

- **Verifiable evidence.** Measured evidence (`test`, `file`, `commit`, `review`) recorded without `tip` is bound to the calling session's current HEAD automatically in a git repository; outside a repository, or when HEAD is unknown, the record keeps `tip: null` and is marked `unverifiable`. `unverifiable` evidence never covers a criterion. `note` remains a self-report, is never bound to HEAD and is never marked unverifiable.
- `file` evidence now checks its reference against the session working directory: the path (or `path:line` / `path:line:col` with the line suffix stripped) must be an existing regular file, otherwise the call fails with the new `FILE_NOT_FOUND` error. The reference is stored verbatim.
- `unverifiable` is carried through the snapshot (`acceptance[].unverifiable`, `evidence[].unverifiable`, `counts.unverifiable`) and shown everywhere: the chat card marks the criterion `?` and the evidence row "Unverifiable" / "不可验证"; the text card shows `? 未绑定指纹（不可验证）`, `[不可验证]` and a `不可验证` count; the Markdown export uses `❓ 不可验证` and the evidence state `不可验证`. `mission_close` and the gates never count an unverifiable record as coverage.
- `canClose` now mirrors every close gate: false while `gate: user` has no approved plan, while `review: required` has no fresh `pass` verdict for the current evidence digest, and whenever `acceptance: user` is configured (the user still has to confirm at close time); a closed mission is never closeable. Tools, `/deck status|list|export`, the panel and the close gate all compute the snapshot with the same close policy.
- `mission_start`'s tool schema now exposes `resumeFrom` explicitly: either `goal` + `acceptance` or `resumeFrom` (mission id or `last`), expressed as two `oneOf` branches with `additionalProperties: false` (the union keyword the DSH schema subset supports).
- `scripts/compat.mjs` for the compatibility matrix: `--probe next alpha` checks whether each dist-tag of `@deepseek-ai/dsh-typert-protocol` exists and resolves to a published version, prints `next=true|false` / `alpha=true|false` and appends the lines to `$GITHUB_OUTPUT`; `--dsh <version|next|alpha>` points the platform devDependency at that DSH version (dist-tags are resolved through the registry first; exact versions work offline). `--dry-run`, `--registry`, `--timeout` and `--help` are supported. Missing or unresolvable tags yield `false` plus a notice; an unreachable registry or a real registry error exits non-zero.

### Changed

- **UI noise reduction.** The mission strip above the composer no longer auto-opens the right-sidebar Missions tab: the first mission only shows the strip, and the "Open card" button is the only thing that opens the tab. The strip is shown only while a mission is open (a ready-to-close mission still shows) and disappears on the next 3 s poll after close (including when a snapshot read falls back to the most recently closed mission). High-frequency tools (`mission_start`, `mission_evidence`, `mission_plan`, `mission_review`) render a compact one-line summary in chat (status, goal, covered/total, evidence count, amber unverifiable count when present); `mission_status` and `mission_close` keep the full card.
- **Boundaries corrected.** `mission_review` starts one read-only reviewer subagent through `subagents.startActivation` (the brief asks it to be read-only and answer only through `mission_verdict`; there is no platform tool whitelist). The plugin still does not orchestrate workflows, create worktrees, merge code or take over the session. README, DETAIL and COMPARISON now say this instead of claiming it never starts a subagent.
- `/deck` now uses the calling session's working directory (not the Host cwd) for HEAD and archive matching, and shares the tools' in-process journal lock; its snapshots use the live close policy, so `status`/`list`/`export`, the panel and the gates agree on stale, unverifiable, plan and review state.
- README (EN/ZH), `docs/DETAIL` (EN/ZH) and `docs/COMPARISON` (EN/ZH) updated for v0.7: seven-tool table, complete command list, evidence verification and unverifiable semantics, the non-git limit (measured evidence is unverifiable there, so `delivered` is not reachable; close `partial`/`abandoned` instead), review safety, UI changes, a single current roadmap (v0.7; next v0.8), and no hand-written nudge character counts. COMPARISON no longer hard-codes a Tower version and drops the old "works without git" / "git is only used for stale detection" claim.
- Package metadata: version `0.7.0`; description says seven tools and the read-only reviewer; keywords add review/acceptance/delivery/复核; `npm run compat` runs `scripts/compat.mjs`. Dependency versions unchanged (`@deepseek-ai/dsh-typert-protocol` stays `0.3.0-rc.4`; `@deepseek-ai/cordis` keeps its peer/dev range).

### Fixed

- **Review verdict safety.** `mission_verdict` is bound to the reviewer session named by the current review request. After taking the coordinator journal lock it re-reads the mapping, then requires the mapping's coordinator/missionId, the journal's active `reviewerSessionId`, the mapping digest and a freshly recomputed evidence digest to match before appending; after starting a new reviewer, `mission_review` clears the previous reviewer's mapping (if starting fails, the previous mapping stays usable), and replay ignores `mission/verdict` events whose reviewer or digest does not match the active request. A late or superseded reviewer therefore cannot overwrite a newer verdict (`NO_REVIEW_REQUEST` / `REVIEW_STALE`); a fresh `pass` for the current digest returns the card without starting another reviewer.
- **Reviewer naming.** `mission_review` no longer passes a fixed subagent `name` (`mission-reviewer`); DSH requires child names to be unique among a parent's children, so a fixed name made every second review round fail with `REVIEW_UNAVAILABLE`. The runtime now assigns the name.
- `mission_close` clears a still-pending reviewer mapping (the reviewer cannot act after close), and a `note` ignores any `tip` argument (a self-report is never bound to HEAD and never goes stale); a non-array `acceptance` argument is refused with `BAD_ARGUMENT`.
- Compatibility matrix: the workflow no longer calls a missing `scripts/compat.mjs`; the pinned leg, job name and `--dsh` argument now say `0.3.0-rc.4` (matching the pinned devDependency) instead of `0.3.0-rc.2`; stale comments about "three platform devDependencies" / three packages agreeing were corrected to the single `@deepseek-ai/dsh-typert-protocol`; the probe's skipped-leg notices name the actual reason (missing tag, non-semver target, unpublished version).
- Documentation inaccuracies removed: the "four tools" wording, the approximate nudge character counts, the claim that an empty card is itself a signal (nothing appears until a mission exists — `/deck status` and the panel stay empty), and the old "outside a repository everything counts as fresh" boundary. In a non-git working directory measured evidence is unverifiable and cannot cover criteria; `delivered` needs fingerprint-verifiable measured evidence, and a non-git workspace closes `partial` / `abandoned` with a summary.

## 0.6.4 — 2026-12-23

### Changed

- The mission strip moved from `conversation.composer.dock` (below the composer) to **`conversation.input.dock`** (full-width, above the composer) — the same slot `dsh-service-console` uses for its background-services bar; order 11 sits next to it (service-console 10, goal 10, queue 20).
- README wording updated: strip is above the composer.

## 0.6.3 — 2026-12-23

### Added

- **Composer-dock mission strip**: one line above the composer shows the mission (status, goal, covered/total) whenever the current conversation has a mission, with an "Open card ↗" button. It appears by itself — no need to open the sidebar first.
- **Auto-open the deck tab**: the right-sidebar 任务 tab opens once by itself the first time a mission appears in a conversation.
- New locale keys `dock.label` / `dock.open` (zh/en).

## 0.6.2 — 2026-12-22

**适配 DSH 0.3.0-rc.4（适配最新 RC）。** 平台依赖升到 DSH 0.3.0-rc.4（devDependency dsh-typert-protocol），测试/构建/冒烟全部通过。

## 0.6.1 — 2026-12-22

### Changed

- UI consistency pass across the plugin family: the plan `steps` count and closed-history label go through the dictionary; the stale-evidence highlight and progress track use platform tokens instead of hard-coded rgba; a failed poll now shows an inline Retry button; README gains the Awesome DSH Plugin badge.

## 0.6.0 — 2026-12-22

### Added

- `mission_review`: starts an independent reviewer subagent (fixed read-only brief: goal, acceptance, evidence, "answer only through mission_verdict"), only when every criterion is covered by fresh measured evidence. Writes a reviewer mapping (`<journal>/reviews/<reviewerSessionId>.json`) and records `mission/review-requested` with the evidence digest.
- `mission_verdict(verdict, basis, reason?, fix?)`: callable only by the session `mission_review` started; `basis` must quote the goal verbatim; `object` requires `reason` + `fix`; the digest must still match the request (otherwise `REVIEW_STALE`); the verdict lands in the coordinator's journal and the mapping is cleared.
- Review gate (`review: required`, default `off`): `mission_close(delivered)` needs a fresh `pass` verdict for the current evidence digest. Codes: `REVIEW_REQUIRED`, `REVIEW_STALE`, `REVIEW_OBJECTED`, `REVIEW_UNAVAILABLE`, `NO_REVIEW_REQUEST`, `BASIS_NOT_IN_GOAL`.
- Snapshot / chat card / text card / Markdown export show the review state (`requested` / `passed` / `objected` + fresh flag).
- `reviewProvider` config (default `spawn`) picks the subagent provider for the reviewer.

## 0.5.0 — 2026-12-22

### Added

- **Cross-session card archive**: closing a mission writes `<journal dir>/cards/<missionId>.md` (Markdown card) and prepends a bounded newest-first row to `cards/index.json` (100 cards, modes `0700`/`0600`, atomic `tmp + rename`). Archive failures are logged and never fail the close; the journal remains the source of truth.
- `/deck cards`: list archived cards (id, outcome, covered/total, goal).
- `/deck resume [<id>|last]`: resume an archived card into the current conversation. The goal and acceptance criteria are copied verbatim, `resumedFrom` records the origin, and evidence starts fresh — old receipts never migrate into a new session.
- `mission_start` accepts `resumeFrom` (mission id or `last`) instead of `goal` + `acceptance`; `last` prefers a card from the same working directory.
- Snapshot / chat card / text card / Markdown export show `resumedFrom`; the card renders a "续接自" row.

### Changed

- `mission_start` schema now requires either `goal`+`acceptance` or `resumeFrom` (validated at call time; `CARD_NOT_FOUND` when the archive has no such card).
- Roadmap: v0.5 lands the memory/resume step; the plan gate and human acceptance shipped in v0.4.

## 0.4.0 — 2026-12-22

### Added

- `mission_plan(steps, basis)`: submit an ordered plan for the open mission. `basis` must quote the goal verbatim. A plan can be revised while pending or rejected; an approved plan is locked.
- **Plan gate** (`gate: user`, default `off`): `mission_evidence` and `mission_close(delivered)` refuse with `PLAN_NOT_APPROVED` until the user approves the plan. `/deck approve [planId]` / `/deck reject [planId]` are user-only command actions; no tool can approve its own plan. `/deck plan` shows the current plan.
- **Human acceptance** (`acceptance: user`, default `auto`): `mission_close(delivered)` asks the user through the DSH `userQuestions` service with a fixed option; only that exact option records `delivered`. Refusals are explicit: `ACCEPTANCE_REJECTED`, `ACCEPTANCE_CANCELLED`, `ACCEPTANCE_UNAVAILABLE`, `STATE_CHANGED` (the card moved while waiting). The card records `acceptedBy: user` and the accepted evidence digest.
- Snapshot carries `plan` (status `pending` / `recorded` / `approved` / `rejected`) and `acceptedBy`; the chat card shows the plan row and who accepted delivery. `formatCard` / `formatMarkdown` / `/deck export` include both.
- `/deck` usage covers `plan`, `approve`, `reject`.

### Changed

- The standing nudge mentions `mission_plan` and the acceptance step.
- Roadmap: v0.5 is memory / cross-session resume.

## 0.3.0 — 2026-12-22

### Added

- Read-only **team snapshot** in the sidebar panel, above the mission card's footer: context budget (via the `contextTimeline` projection, used/window/pct), the swarm board for this conversation (title, state, members, latest post, post count) and the tower missions in this repository (status, title, done/total tasks, latest review). Each adapter degrades to `null` when its plugin, file or service is absent; nothing is imported from those plugins.
- New Remote method `team(sessionId)` on the same `jiyr0119MissionDeck` namespace; `sessionId` is authorized by the gateway, swarm is read only for the calling session id, tower only from the working directory's git common dir.
- `src/host/adapters.ts` with pure-ish readers and fixtures-based tests (`readSwarm`, `readTower`, `readContextBudget`, `collectTeam`).

### Changed

- Panel header/footer wording updated; the panel now reads card + team in parallel each poll (still 2.5 s, skipped while hidden, latest request wins).
- Roadmap: v0.3 is the adapter round; the optional plan gate moves to v0.4.

## 0.2.1 — 2026-12-22

### Added

- Stable error shape on semantic refusals: `[mission:<CODE>] message next: <action>` — codes `NO_SESSION`, `BAD_ARGUMENT`, `TOO_MANY_ACCEPTANCE`, `MISSION_OPEN`, `NO_MISSION`, `MISSION_CLOSED`, `BAD_KIND`, `BAD_ACCEPTANCE_ID`, `BAD_OUTCOME`, `NO_OPEN_MISSION`, `NO_ACCEPTANCE`, `UNMET_ACCEPTANCE`, `TIP_NOT_COMMIT`, `ID_COLLISION` — so an agent can branch on the code and read one concrete next step.
- Snapshot carries `canClose` and `uncovered` (ids still lacking fresh measured evidence); malformed older snapshots normalize to safe defaults.
- `tip` is verified with `git rev-parse --verify <tip>^{commit}` in the session's working directory and normalized to the full sha; a hex string that is not a commit in that repository is refused with `TIP_NOT_COMMIT`. Outside a git repository the tip is stored as given, since there is nothing to verify.
- README badges (license / CI / npm version / npm downloads / DSH line) on all six family READMEs, and the family cross-link block in README + detail docs.

## 0.2.0 — 2026-12-22

### Added

- DSH plugin family cross-links: README (GitHub + npm) lists the five sibling plugins with GitHub and npm links; the market detail docs carry the same footer; guarded by tests. CI and tag-driven Trusted Publishing workflows added; `bugs` metadata added.
- `docs/COMPARISON.md` / `docs/COMPARISON.zh.md`: how this differs from `dsh-tower`, and what is worth borrowing next.

- `mission_close(outcome, summary?)`: closes the open mission. `delivered` is refused unless every acceptance criterion is covered by fresh measured evidence; `partial` / `abandoned` carry a summary instead.
- Mission history: a conversation may close a mission and open the next; closed missions travel under `history` on the card and in `/deck list`.
- `/deck list` and `/deck export` (Markdown card for PR bodies / handoff notes).
- Right-sidebar **任务 / Missions** panel: a keyed `sidebar.right.pane.tab` entry bound to the current session, reading the card through the plugin's own Typert Remote namespace `jiyr0119MissionDeck` (`snapshot(sessionId)`); polls every 2.5 s, keeps the last good card on a failed read.
- Standing usage instruction registered through `systemPrompt.section` so the model actually calls the tools: start before multi-step work, record evidence as it lands, check `mission_status` before claiming completion, close with an honest outcome.
- Closed-mission rendering on the chat card: outcome pill, closing summary, history footer.

### Changed

- Journal events carry `missionId`; closing is a `mission/closed` event. v0.1 journals stay readable (events without `missionId` attach to the mission open at that point).
- Snapshot grows `closed`, `outcome`, `summary`, `history` (all optional for old readers).
- `mission_start` now refuses only while a mission is open, instead of once ever per conversation.

### Fixed

- Volatile settings (`dataDir`) are read through the field getter; the earlier `typeof === 'string'` check silently fell back to the default directory.
- Review fixes (four-agent audit): `/deck status|list|export` now compute HEAD so stale evidence is not shown as covered; stale measured evidence is shown as "证据已过期" instead of "自述"; one state vocabulary shared by card, text card and list (`进行中` / `待确认交付` / `已交付` / `部分交付` / `已放弃`).
- `tip` is compared as a prefix of the **full** HEAD sha (`git rev-parse HEAD`), so short and full shas both compare correctly; HEAD is read from the session's working directory (`ctx.workingDirectory.ensure`) rather than the Host cwd; the panel uses the live session's directory when available.
- Replay hardening: a named event whose mission is unknown is dropped (never counted against another mission); a closed mission ignores later evidence; the first close outcome wins.
- `mission_close(delivered)` refuses a mission with zero criteria; `mission_start` refuses more criteria than the profile allows instead of silently dropping them; mission ids are retried on collision; read-check-append runs under a per-file in-process lock.
- Journal file names carry a 12-char sha256 suffix, so ids that sanitize identically no longer share a file; directory and file permissions are re-tightened on every append.
- Panel: a slow read for the previous session can no longer overwrite the current card; status region is `aria-live`; refresh button meets the 24px target; acceptance/evidence tails ellipsize in narrow sidebars.
- Usage nudge shortened to ~190 characters.
- README/docs corrected: the journal is the only ledger (not rebuildable from the session log), the "read-only" scope is stated precisely, and the model is not claimed to call the tools automatically.

### Files touching the platform

- Adds `@deepseek-ai/dsh-typert-protocol` (dev) for the `@Remote` service; adds `@deepseek-ai/dsh-client-ui-sidebar-right` and `@deepseek-ai/dsh-client-ui-renderer` to `dsh.client.inject`.

## 0.1.0 — 2026-12-18

- Initial release: `mission_start`, `mission_evidence`, `mission_status`; `/deck status`; chat card; JSONL journal at `<DSH_HOME>/mission-deck/` (mode `0600`), stale detection against `git rev-parse --short HEAD`; 31 tests, built-artifact smoke test.
