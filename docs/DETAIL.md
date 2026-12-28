# Mission Deck — design notes (v0.9.2)

## Why a contract, not another panel

DSH already has `goal` (keep running) and `todo` (the next step). What is missing is the *delivery contract*: what was promised, what proves it, when that proof expired, and what must hold before calling it delivered. Mission Deck only fills that gap.

## Data flow

```
model ── mission_start/plan/evidence/status/close/review/verdict ──► this conversation's journal (JSONL, 0600)
                                                                                 │
                    ┌────────────────────────────────────────────────────────────┤
                    ▼                                                            ▼
        tool result: snapshot (JSON)                     sidebar: jiyr0119MissionDeck.snapshot(sessionId)
                    │                                                            │
                    ▼                                                            ▼
             chat card (toolview)                                      panel card (2.5 s poll)
```

- Tools only read/write the journal; `mission_status` replays it every time, so there is no in-memory state to drift.
- Replay is pure: HEAD and the clock are injected, so stale detection and timestamps are testable.
- A conversation may hold many missions, but only one open at a time; closed ones travel under `history`.
- A corrupt line is skipped and counted; it never fails a tool call.
- `/deck` is a thin layer on the same journal: `status`, `list`, `export`, `plan`, `cards` and `help` read; `resume` appends to the journal (a user-only action, not a tool). Plan approval is no longer a `/deck` action: v0.8 removed the plan gate and the `/deck approve` / `/deck reject` commands (breaking); use DSH plan mode (`/plan`). Every subcommand runs under the same in-process per-session lock the tools use (`withLock(store.fileFor(sessionId))`).
- **Working directory (v0.8):** tools resolve the calling agent's directory with `workingDirectory.ensure(agent)`; `/deck` and the panel look up the live agent and prefer `ensure`, falling back to `workingDirectory.get(session)` when no live agent is available. `cwdOf` may return a promise and the command, panel and team paths await it, so `/deck`, the panel and the tools read the same directory. HEAD comes from that directory (`cwdOf(...)`, falling back to `process.cwd()` only when the platform cannot name one).
- The panel reads through the plugin's own Typert Remote namespace `jiyr0119MissionDeck`: `snapshot(sessionId)` returns the card JSON, `team(sessionId)` returns the read-only neighbours. `sessionId` is authorized per session by the gateway, the service never enumerates sessions and never accepts a path. Both the panel and `/deck` pass the live close policy into `snapshotOf`, so `canClose` and the status labels agree with `mission_close`.
- **The journal is the only live ledger (v0.8).** The ledger is not projected into the session log: DSH does not allow plugins to append new event types to the session log, and `appendPluginRecord` is reserved for DSH's experimental packages. Cross-session continuity comes from the archive cards (`cards/`). See Known limits.

## States and vocabulary

| Condition | Label |
|---|---|
| open, not fully covered | In progress (进行中) |
| open, fully covered | Ready to close (待确认交付) |
| closed, outcome=delivered | Delivered (已交付) |
| closed, outcome=partial | Partially delivered (部分交付) |
| closed, outcome=abandoned | Abandoned (已放弃) |

`mission_close(delivered)` requires every criterion to be covered by fresh measured evidence plus the configured close policies (`review: required`, `acceptance: user`); a recorded plan never blocks it. Otherwise the tool refuses and lists the gaps. `partial` / `abandoned` need no coverage, but a `summary` is recommended. "Ready to close" reflects coverage only; the snapshot's `canClose` also folds in the close policies and can still be `false` there (missing/stale/objected review, or `acceptance: user`).

Uncovered reasons are shown separately: `~ self-report` (note only), `! evidence expired` (measured, but every measured piece is stale), `? unverifiable` (`未绑定指纹（不可验证）`: measured but without a verifiable fingerprint, or HEAD unknown), `○ no evidence`.

## Evidence (v0.7: binding, verification, unverifiable)

| kind | Measured? | Auto-binds HEAD when `tip` omitted? | Can go stale? |
|---|---|---|---|
| `test` | yes | yes, in a git repo | yes, with a sha-like `tip` |
| `file` | yes | yes, in a git repo | yes, with a sha-like `tip` |
| `commit` | yes | yes, in a git repo | yes, with a sha-like `tip` |
| `review` | yes | yes, in a git repo | yes, with a sha-like `tip` |
| `note` | no (self-report) | never | no |

- **Automatic tip.** For a measured kind with no `tip`, the tool reads HEAD (`git rev-parse HEAD`) from the session's working directory and stores the full sha as `tip`. If HEAD is unknown (non-git directory, git unavailable), `tip` stays `null`. `note` is never bound.
- **Explicit tip.** For a measured kind, a supplied `tip` is verified with `git rev-parse --verify <tip>^{commit}` in the session working directory and normalized to the full sha; in a git repo a non-commit is refused with `TIP_NOT_COMMIT`. Outside a repository there is nothing to verify, so the tip is stored as given — and because HEAD is unknown, the record is unverifiable anyway (see below). A `tip` passed with `note` is ignored.
- **`file` check.** For `kind: file`, `ref` must name an existing regular file, resolved against the session working directory. The reference is tried verbatim first, then with a trailing `:line` or `:line:col` stripped; directories do not count. On failure the tool refuses with the new `FILE_NOT_FOUND` error. The `ref` is stored verbatim.
- **Coverage.** A criterion is covered only by a measured record whose `tip` is sha-like (7–40 hex), whose HEAD is known, and which is not stale. A measured record with `tip: null`, a non-sha tip, or an unknown HEAD is marked `unverifiable` and never covers; `note` never covers.
- **Stale.** With a known HEAD, a sha-like `tip` that is neither a prefix of nor prefixed by the full HEAD sha marks the record `stale` (short and full shas compare correctly). With `head=null` nothing goes stale — but nothing measured is covered either, because it is unverifiable.
- **Non-git boundary.** In a non-git working directory HEAD is unknown, so every measured record is unverifiable and `mission_close(delivered)` cannot pass. Close `partial` / `abandoned` with a summary instead; `delivered` needs fingerprint-verifiable measured evidence. (This replaces the old "outside a repository everything counts as fresh" behaviour.)
- **Snapshot surface.** `acceptance[].unverifiable`, `evidence[].unverifiable` and `counts.unverifiable` are carried on the snapshot. The chat card marks the criterion `?` with the "Unverifiable / 不可验证" label and shows the row highlighted; the text card prints `? 未绑定指纹（不可验证）`, `[不可验证]` and an `不可验证` count; the Markdown export uses `❓ 不可验证` and the evidence state `不可验证`.

## Plan (v0.8: recorded only; approval belongs to DSH plan mode)

- `mission_plan(steps[], basis)`: records 1–12 ordered steps; `basis` must be a substring of the frozen goal (case/whitespace-normalized) or it fails with `BASIS_NOT_IN_GOAL`. A newer plan replaces the previous one and increments `planId`; a closed mission refuses a new plan (`MISSION_CLOSED`).
- A newly recorded plan's status is always `recorded`: it is shown on the card and, while the mission is open, by `/deck plan`; it never blocks `mission_evidence` or `mission_close(delivered)` and never affects `canClose`. v0.8 removed the plan gate, the `PLAN_NOT_APPROVED` / `PLAN_LOCKED` refusals and the `/deck approve` / `/deck reject` commands (breaking).
- Need the user to approve a plan? Use DSH's built-in plan mode (`/plan`): while plan mode is active the model presents the plan through `exit_plan_mode`, and the user approves it or asks for changes in that review; approval leaves plan mode. `mission_plan` is independent: it records a plan on the card, and Mission Deck does not read plan-mode state, so a recorded plan says nothing about plan-mode approval.
- Legacy journals: old journals may still carry a `pending` / `approved` / `rejected` plan status from the removed plan gate. Replay keeps those statuses for display only; none of them gates evidence, a close or `canClose`, and an old `approved` plan no longer locks the plan (a new `mission_plan` replaces it). Replay still understands the old `mission/plan-approved` / `mission/plan-rejected` events, but v0.8 never writes them.

## Human acceptance (`acceptance: user`, v0.4)

- After coverage and the `review: required` check pass, `mission_close(delivered)` asks through `ctx.userQuestions.ask` with two fixed options: 「接受交付 · Accept delivery」 and 「暂不接受 · Keep open」. Only the exact accept label with no custom text records acceptance.
- The closed event stores `acceptedBy: user` and a digest of the accepted evidence; if the card changes while waiting, the close fails with `STATE_CHANGED`.
- Failure codes: `ACCEPTANCE_UNAVAILABLE` (no userQuestions service), `ACCEPTANCE_CANCELLED` (question cancelled), `ACCEPTANCE_REJECTED` (the other option or custom text). `partial` / `abandoned` never prompt.
- Default `auto`: no prompt, `acceptedBy: auto`.
- `canClose` is always `false` on the card when `acceptance: user`: the card cannot pre-confirm a prompt that still has to happen at close time. `mission_close(delivered)` still asks the user.

## Cross-session archive and resume (v0.5; plan carried since v0.8)

- Closing a mission (any outcome) writes `cards/<missionId>.md` (the `formatMarkdown` output) beside the journal and updates `cards/index.json` (at most 100 rows, newest first, atomic write, `0700`/`0600`); a failure only logs a warning and never fails the close. The index row records the close-time `covered` / `total` and the recorded plan (`steps` + `basis`; `null` when the mission had none, and old rows without `plan` mean no plan).
- `/deck cards` lists the archive; `/deck resume [<id>|last]` creates a new mission in the current conversation: goal and acceptance criteria copied verbatim, the archived plan restored as a `recorded` plan (`planId: 1`, same steps and `basis`), `resumedFrom` records the origin, and **evidence starts fresh** (old receipts do not migrate); review and history start over; `last` prefers a card from the same working directory, using the calling session's directory.
- Model entry: `mission_start({ resumeFrom: '<id>' | 'last' })`. The tool schema exposes the choice explicitly (`oneOf`: `goal` + `acceptance` or `resumeFrom`; `additionalProperties: false`); an unknown card is refused with `CARD_NOT_FOUND`. It restores the archived plan the same way.
- Snapshot, chat card, text card and Markdown export all show `resumedFrom` (the card renders a "resumed from" row).

## Close-time coverage freeze (v0.8)

- `mission_close` computes the close-time counts (`covered` / `total`) from the snapshot it just validated and writes them on the `mission/closed` event; the archive row records the same numbers. Both are numeric fields on the event; `history` reads `closedCovered` / `closedTotal` from replay.
- `summaryOf` (used by `history` and `/deck list`) reports the frozen close-time covered/total for a closed mission when the close event carries them, so moving HEAD later cannot rewrite history; the row then agrees with `cards/index.json` and `/deck cards`.
- Old journals whose `mission/closed` event predates the fields fall back to recomputing against the current HEAD. Malformed counts (negative, fractional, non-numeric) are ignored per field, so the affected side falls back to the current calculation.
- The chosen closed mission's main card is **not** fully frozen: `/deck status`, `/deck export`, the panel and `mission_status` still recompute `stale` / `unverifiable` acceptance rows against the current HEAD, as before. `/deck list` therefore can show the frozen close-time coverage while `/deck status` shows a lower current-HEAD coverage for the same closed mission; that difference is expected. `canClose` is always `false` for a closed mission.
- Open missions keep recomputing against the current HEAD in every view.

## Reviewer subagent (`review: required`, v0.6; hardened in v0.7)

- `mission_review()`: requires every criterion to be covered by fresh measured evidence; if a fresh `pass` verdict for the current digest already exists, it returns the snapshot without starting another reviewer. Otherwise it starts **one** reviewer subagent through `subagents.startActivation` (provider `reviewProvider`, default `spawn`) with a fixed read-only brief (goal, acceptance, evidence, "call only `mission_verdict`"); after the new reviewer starts, it clears the previous reviewer's mapping (a new round supersedes the old one; if starting fails, the old mapping stays usable), writes the mapping `reviews/<reviewerSessionId>.json` (`coordinatorSessionId`, `missionId`, `digest`, `requestedAt`; `0600`, atomic), and records `mission/review-requested` with the reviewer session and the evidence digest.
- `mission_verdict(verdict, basis, reason?, fix?)`: only the mapped reviewer session may call it. Under the coordinator journal lock it re-reads the mapping and requires: the mapping still exists with the same coordinator and mission; the mission's active review request names this reviewer; the mapping digest equals the active review digest; and a freshly recomputed snapshot digest still equals it. `basis` must quote the goal verbatim; `object` requires `reason` + `fix`. The verdict is appended with `reviewerSessionId` and `digest`, then the mapping is cleared. A superseded or late reviewer gets `NO_REVIEW_REQUEST` (mapping cleared, or the active review names someone else) or `REVIEW_STALE` (the card moved). The digest is a 16-hex sha256 over acceptance rows (`id`, `covered`, `expired`) and evidence rows (`id`, `ref`, `tip`, `stale`, `self`), so any evidence or coverage change invalidates a pending verdict.
- Replay only accepts a `mission/verdict` event when its `reviewerSessionId` and `digest` match the mission's active review request; an old verdict that arrives late or is replayed is ignored instead of overwriting the newer round.
- `review: required` check: `mission_close(delivered)` needs a fresh `pass` for the current digest. `REVIEW_REQUIRED` (none), `REVIEW_STALE` (evidence changed), `REVIEW_OBJECTED` (objection), `REVIEW_UNAVAILABLE` (no channel / could not start the reviewer). `canClose` is `false` unless a fresh `pass` exists for the current digest.
- Card / text card / export show the review state (requested / passed / objected + fresh flag). `review: off` by default; `mission_review` can still be run on demand.

## UI redesign (v0.9)

- **Theme.** The client now uses only current DSH semantic tokens: text `label-primary/secondary/tertiary`, borders `border-l1/l2`, surfaces `card-fill` / `bg-layer-3`, states `state-success/warn/error-primary`, emphasis `button-info-fill` / `link`. v0.8 and earlier used `text-*`, `bg-secondary`, `border-secondary` and `state-warning-primary`, which the host removed; light theme fell back to hardcoded dark values. Those names are gone. Colored text is mixed toward `label-primary` (`toneText` / `LINK_TEXT`) so light-theme badge sizes keep contrast, while progress segments and status dots keep the raw accents.
- **Sidebar information architecture.** `MissionPanel` no longer embeds `MissionCardView` in the sidebar. It renders independent surfaces in order: overview (status, goal clamped to four lines, segmented coverage, criteria still lacking evidence, review/acceptance/resume flags), acceptance, plan (numbered steps + basis), evidence (counts + latest six records), team & context, and the final Star row. The header keeps only a refresh icon.
- **Acceptance and evidence.** Rows carry an index, `✓ / ! / ~ / ? / ○` and wrapping text. Only exceptional states (expired / self-report / unverifiable) get an amber badge; plain uncovered rows no longer repeat “no evidence” visually, while the status stays available to screen readers. The coverage bar has one segment per criterion: green covered, amber needs attention, grey uncovered. Evidence counts collapse into one metric row (measured / self / stale / unverifiable).
- **Composer strip.** A single-line status rail without a card background: status dot, status word, truncated goal, `Acceptance x/y`, tiny segmented bar and a link-styled “Open card ↗”. It still appears only for an open mission, never opens the sidebar by itself, keeps the previous snapshot on a failed poll, and disappears on the next 3 s poll after close.
- **Chat card.** The full card reuses the overview and segmented bar; plans show their steps; evidence counts use metrics. The compact summary fields and `data-dsh-mission-*` attributes are unchanged.
- **Sidebar team area.** Context budget follows `contextTimeline` → `contextPressure` projection (`projectedTokens ?? pressureTokens`) → `tokenMeter.contextPressure`. A cold session is read through `sessionQuery.observeSession` and its lease is disposed after reading. Subagents come from `subagents.listDescendants(sessionId, signal)`: only `kind: 'child'` rows, at most 30, keeping label/name/id, mode, activity, depth and path; two-second timeout, `null` when the service is missing or throws. Every team card is independently optional; when all are empty the section is not rendered.
- **Accessibility.** The sidebar's `aria-live` region contains only a compact status (`In progress · Acceptance 2/6`), so the 2.5 s poll no longer re-announces the whole card. Acceptance marks are `aria-hidden` and the status text (including visually hidden text) explains them; errors use `role="alert"`; refresh, retry and Star controls are at least 28 px high.
- **Wire shape.** `TeamView` gains an optional `subagents` field (old Host responses parse as `null`) while `v` stays `1`; the Remote still exposes only `snapshot(sessionId)` and `team(sessionId)`.

## Floating mission card and composer width (v0.9.1)

- **Section registration.** The client registers a `mission-deck` section in `conversation.session.panel.section` (`order: 5`, label from `panel.title`, `locale: dsh-mission-deck`) beside the built-in Environment, dsh-context Context and the Subagents activity. `package.json` adds `@deepseek-ai/dsh-client-ui-session-panel` to `dsh.client.inject` so the slot declaration loads first.
- **`aside` variant.** `MissionPanel` accepts `variant: 'aside'`. It shares the snapshot poller and error handling with the right-sidebar tab but drops the internal title row, team section, hint and Star, declares neither `height: 100%` nor its own scroll container, and uses tighter card padding. It returns `null` while loading, for an empty snapshot or without a session, so the Session panel hides the section title instead of showing an empty block.
- **Opening the card.** Session-panel visibility is private to `dsh-client-ui-session-panel`; there is no public toggle service. `openMissionAside()` uses the platform's published `data-session-panel-toggle`, `data-session-panel-section` and `data-section-collapse` DOM marks to open the panel, expand a collapsed Mission section and align the section top to the panel top with `scrollIntoView({ block: 'start' })`. If the section or a usable toggle is absent, `openDeck` falls back to the right-sidebar tab. The path depends on those platform DOM marks.
- **Composer width.** The strip uses Service Console's formula: `width = calc(100% - 2*--dsh-composer-side-clearance - 4*--dsh-composer-dock-inset)`, `max-width = calc(--dsh-composer-card-max-width - 4*--dsh-composer-dock-inset)`, centered with `box-sizing: border-box`. Measured in the isolated shell: dock 680px, composer card 712px, Service Console's rule also 680px.
- **Verification.** In an isolated DSH 0.3.0-rc.5 Web shell (temporary `DSH_HOME`; local plugin plus Service Console and dsh-context; a copied real AIS session), clicking the composer strip opened the floating Session panel with Environment, Mission card, Context and Subagents in order. With the panel already open and scrolled away, clicking the strip again brought the Mission section's top to the panel's top (same y coordinate). Console: 0 errors.

## Native floating Mission card (v0.9.2)

- **Dedicated compact view.** `MissionAsideView` (`src/client/aside.tsx`) is now the only renderer for the floating panel. It takes the snapshot, translations and two view actions only; no `SurfaceCard`, no large overview number. `MissionPanel` keeps polling and returns this view directly for `variant: 'aside'`.
- **Native size and row marks.** The status row and the three fold rows use `data-session-panel-row` / `data-row-part='body'|'icon'|'content'|'trailing'`, so the Session panel's own CSS supplies the 28px rows, 13px type, hover and focus-visible states. Goal, acceptance and evidence text use 12px/17–18px; metadata uses 10.5–11px. Fold-row titles use 12px medium secondary ink, matching the official fold control.
- **Folding and actions.** Acceptance, Plan and Evidence are collapsed by default (`aria-expanded=false`); each button toggles its detail and sets `aria-controls`. Expanded Acceptance lists criteria and exceptional badges, Plan lists steps and basis, Evidence lists counts and the latest six records. The footer offers Refresh (immediate re-read) and Open in sidebar (`nav.openTab`). The card stays read-only: criteria/evidence writes remain with the model tools; the UI has no mutate/delete entry.
- **Last position and reveal.** `order: 1000` puts the section after Environment (0), dsh-context Context (10) and activity sections (default 200). `openMissionAside` keeps looking for the section for about four seconds and re-aligns at 300ms/800ms after finding it, covering the panel entrance layout and the section's first async load. Because the Mission section is last, `scrollIntoView` can only reach the panel's maximum scroll offset, so the section top may sit below the panel top while still being fully brought into view.
- **Verification.** In an isolated DSH 0.3.0-rc.5 Web shell (local plugin + Service Console + dsh-context; a copied real AIS session with an injected open mission) the panel order was Environment → Context → Subagents → Mission card; all three fold rows expanded on click; Open in sidebar opened the full card; light and dark themes held; the plugin logged no console errors (the copied-session fixture's `/api/changes.summary` 404 aside).

## UI noise reduction (v0.7; partly superseded by v0.9)

- **Chat cards.** `mission_status` and `mission_close` render the full card (acceptance rows, evidence, plan, review, acceptance, history). `mission_start`, `mission_evidence`, `mission_plan` and `mission_review` render a compact one-line summary instead: status chip, truncated goal, `covered/total`, evidence count, and an amber unverifiable count only when `counts.unverifiable > 0`. Acceptance text, evidence refs, plan steps, review block and history stay out of the compact row. `mission_verdict` is reviewer-only and has no chat card.
- **Chat full card.** Acceptance rows use `✓ / ! / ~ / ? / ○` (covered / expired / self-report / unverifiable / no evidence); evidence rows show kind, ref, tip and a meta label (`stale` / "Unverifiable" / `self-report`); the counts line includes the unverifiable count; stale and unverifiable rows get the amber highlight. English labels: "Unverifiable". Since v0.9 the sidebar uses its own card layout instead of embedding this full card.
- **Text card and Markdown export.** `/deck status` prints `?` + `未绑定指纹（不可验证）`, evidence flag `[不可验证]` and a `不可验证` count; the Markdown export uses `❓ 不可验证` and the evidence state `不可验证`.
- **Mission strip** (`conversation.input.dock`, order 11): shown only while the conversation has an open mission — a delivered-but-not-closed mission still shows as "Ready to close", while no mission, an empty snapshot or a closed mission hides it (including when a read falls back to the latest closed mission). It polls every 3 s while mounted (first read immediately, skipped while the document is hidden; a failed read keeps the previous snapshot). After close it disappears on the next poll (within about 3 s). It **never opens the sidebar tab by itself**: only the "Open card" button calls `openTab` (silently ignored if the sidebar is unavailable). First mission = strip only.
- **Panel:** still 2.5 s, hidden pauses polling, latest request wins, a failed poll keeps the previous card and shows an inline retry; the `aria-live` region only announces a compact status. Since v0.8.3 the client reads the mounted Remote face through `MISSION_NAMESPACE` instead of a hardcoded `mission` property; v0.9 rearranges the surfaces and keeps the localized `star.ask` + `star.cta` external link last (`target="_blank"`, `rel="noreferrer"`; no request, file write or Remote side effect).

## Compatibility matrix and `scripts/compat.mjs` (v0.7; pinned version aligned in v0.8.1)

The matrix interface is unchanged; v0.8.1 aligns the pinned DSH version from `0.3.0-rc.4` to `0.3.0-rc.5` (the `@deepseek-ai/dsh-typert-protocol` devDependency in `package.json` and the workflow's pinned leg move together), while `scripts/compat.mjs` keeps its interface.

- `@deepseek-ai/dsh-typert-protocol` is the only platform devDependency the matrix moves; `@deepseek-ai/cordis` keeps its declared peer/dev range and is not guessed at.
- `node scripts/compat.mjs --probe next alpha`: asks the npm registry for the package's `dist-tags` and `versions` (abbreviated metadata, with a full-metadata fallback), prints `next=true|false` / `alpha=true|false`, and appends the same lines to `$GITHUB_OUTPUT` when set. A missing tag, a non-semver target, or a tag whose version is not published is `false` plus a `::notice::` naming the reason; an unreachable registry, a 5xx/429 after retry, or malformed JSON exits non-zero (the workflow's "unexpected error is a failure").
- `node scripts/compat.mjs --dsh <version|next|alpha>`: rewrites the platform devDependency in `package.json`. Dist-tags are resolved through the registry to a concrete version and must be published; exact versions need no network and are written as given. With an exact version, the pinned leg in `.github/workflows/compat.yml` (job name, `--dsh` argument, `# pinned-dsh:` comment) is synced to the same version; a tag target leaves the pinned leg untouched.
- `--dry-run` reports planned changes without touching `package.json`, `compat.yml` or `$GITHUB_OUTPUT`; `--registry <url>` / `$npm_config_registry` override the registry; `--timeout <ms>` sets the per-request timeout; `--help` prints usage. The workflow pins `0.3.0-rc.5` (job `dsh pinned (0.3.0-rc.5)` and its `--dsh 0.3.0-rc.5` argument), matching the committed devDependency.

## System prompt

`ctx.systemPrompt.section({ name: 'mission-deck:usage', order: 16000 })`, once per session (not per step): freeze acceptance before a multi-step task; record a plan when needed (it is recorded only; approval belongs to DSH `/plan` and does not block evidence or close); record evidence per verifiable step (test/file/commit/review are measured, note is not; a git repo binds HEAD automatically, no fingerprint does not cover, HEAD moving marks evidence stale); request a review when needed (`review: required` needs a fresh pass); check `mission_status` before claiming completion; close with an honest outcome (`delivered` needs full coverage and the configured checks; `acceptance: user` also needs the user; otherwise `partial` / `abandoned` with a summary). A question answerable in one line needs no mission. The nudge is kept short on purpose; no character count is promised in the docs.

## Security

- Directory `0700`, file `0600`; every append tightens an existing file too.
- Session ids keep only `[A-Za-z0-9._-]` plus a 12-char sha256 suffix, so sanitization cannot collide or traverse.
- The panel Remote's parameters are `sessionId`, authorized per session by the gateway; the service never enumerates sessions and takes no path.
- `/deck` is read-only except `resume`. Tools append only to journals: their own conversation's, except that a reviewer's verdict lands in the coordinator's journal through the reviewer mapping. Archive cards and reviewer mappings live under the same journal directory with `0600`.
- In-process per-file serialization (`withLock`) covers read-check-append across the tools and `/deck`, so two open missions, duplicate evidence ids or racing resumes cannot slip through; reviewer verdict verification re-reads the mapping inside the lock; replay refuses verdicts that do not match the active review request.
- The plugin makes no network calls of its own; `mission_review` starts the reviewer through the Host's `subagents` service. The reviewer inherits the caller's tools — the read-only ask is in the brief, not a platform whitelist.

## Known limits

- The reviewer child inherits the caller's tool set (the brief says read-only, but there is no platform-level tool whitelist); its session id authorizes `mission_verdict` only through the mapping file, bound to the active review request.
- `mission_review` starts one reviewer per call; a new call supersedes the previous reviewer (its mapping is cleared, and a late verdict is refused or ignored). There is no separate cancel; a fresh `pass` for the current digest short-circuits a new review.
- Resume copies the goal, acceptance criteria and the archived plan (restored as `recorded`); evidence, review and history start over. Cards are addressed by mission id, not searched by keyword.
- The archive keeps the newest 100 index rows; Markdown card files are not pruned automatically.
- The team snapshot is display-only and never feeds the `delivered` decision; swarm member running/waiting comes from the board's own `state`, not live activity; a subagent's `running/inactive` only says whether its session is resident, not whether its work is finished. Context budget prefers `contextTimeline`, then the `contextPressure` projection or `tokenMeter.contextPressure`; cold sessions use `sessionQuery.observeSession`, and the card is hidden when no service yields a number. Tower shows only the latest review per mission (by round) and no merge/release actions.
- Evidence coverage needs a known HEAD: in a non-git working directory (or when the session directory is unavailable and the Host cwd is not a git repo) measured evidence is unverifiable and `delivered` is unreachable; close `partial` / `abandoned`. A model can omit `tip`, but the record is then auto-bound in a git repo (or unverifiable outside one) — omitting no longer bypasses coverage.
- Explicit `tip` is verified only where git can answer: in a git repo a non-commit is `TIP_NOT_COMMIT`; outside a repo the tip is stored as given but is unverifiable. Verification runs `git rev-parse --verify <tip>^{commit}`, so a branch, tag or other commit-ish is accepted and normalized to the full sha.
- Human acceptance is a setting (`acceptance: user`, default `auto`). With it on, a non-interactive session cannot close as `delivered` (it fails with `ACCEPTANCE_UNAVAILABLE`); use `partial` / `abandoned` there. With `review: required` and no reviewer channel, `mission_review` fails with `REVIEW_UNAVAILABLE`. Plan approval is not a Mission Deck setting: use DSH plan mode (`/plan`); Mission Deck does not read plan-mode state, so a recorded plan is not an approval. Old plan statuses (`pending` / `approved` / `rejected`) are history-only and decide nothing.
- `/deck` text output is Chinese only; the chat card and panel are localized (zh/en).
- Tools do not force the model to call them; the standing nudge is the only pressure, and no strip/panel/card appears until a mission exists.
- The card shows at most the last 6 evidence rows; the full record stays in the journal and `/deck status`.
- `/deck` text output and `mission_status` text derive HEAD from the session working directory, falling back to the Host cwd only when the platform cannot name one.
- **Close-time coverage is frozen for history/`/deck list`, not for the selected closed card.** `history` rows, `/deck list` and archived cards keep the close-time covered/total (v0.8), while the chosen closed mission's own card (`/deck status`, `/deck export`, the panel, `mission_status`) still recomputes `stale` / `unverifiable` acceptance rows against the current HEAD. The two can therefore differ after HEAD moves; old journals without the frozen counts fall back to the current HEAD for history/list too.
- **Ledger projection is deferred (v0.8).** The ledger is not projected into the session log: DSH does not allow plugins to append new event types to the session log, and `appendPluginRecord` is reserved for DSH's experimental packages. The journal remains the only live ledger and cross-session continuity comes from the archive cards; if the journal is lost, live card history is lost (closed cards already archived under `cards/` survive). Whether to revisit this is left to a later release, driven by real usage data.
- **The floating Mission card depends on the platform Session panel's DOM marks.** Opening and revealing the section uses `data-session-panel-toggle`, `data-session-panel-section` and `data-section-collapse` because no public toggle service exists; if those marks change, the button falls back to the right-sidebar tab while the floating section itself still renders through the slot. The panel's visibility preference (`dsh.sessionPanel.pinned` in localStorage) belongs to DSH; Mission Deck neither reads nor writes it.
- cwd resolution is unified in v0.8: tools use `workingDirectory.ensure(agent)`; `/deck` and the panel prefer `ensure` for the live agent and fall back to `get(session)` when no live agent is available; async resolution is awaited in the command, panel and team paths. When none of those paths names a directory (or `ensure` fails and the session lookup misses), the read paths fall back to the Host cwd, so a session directory that disappears at runtime remains the rare edge where the two can differ.
- The platform's `ensure` may repair a missing session directory while resolving it (a platform side effect); the plugin itself does not write the workspace and only writes its journal, archive and reviewer mappings.

---

<!-- family-links:start -->
**More DSH plugins by @jiyr0119:** [Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [Git Review](https://github.com/Jiyr0119/dsh-git-review) · [Service Console](https://github.com/Jiyr0119/dsh-service-console) · [Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter)
<!-- family-links:end -->
