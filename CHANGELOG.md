# Changelog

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
