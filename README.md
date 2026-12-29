# Mission Deck

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-mission-deck)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

<p align="center">
  ⭐ If you find this useful, give it a Star — it makes the author's day &nbsp;·&nbsp; <a href="https://github.com/Jiyr0119/dsh-mission-deck">★ Give a Star</a>
</p>

> Current version **v0.10.0** (2026-12-29): the right-sidebar Mission card is the single live full card; the strip, the floating summary and chat snapshots are summaries or read-only snapshots. See [CHANGELOG.md](./CHANGELOG.md#0100--2026-12-29).

> A session-level mission card for DeepSeek Harness: freeze acceptance criteria up front, record one receipt per delivery, keep measured evidence verifiable against HEAD, and verify coverage before closing.

The most expensive sentence in an agent session is "it's done". Mission Deck does not judge the work; it keeps the contract:

1. **Freeze** — the goal (quoted from the user) and 1–12 acceptance criteria are written down and cannot be amended afterwards;
2. **Receipts** — every delivery records one evidence row; measured kinds (`test`, `file`, `commit`, `review`) are shown separately from self-reports (`note`). In a git repository a measured record without a `tip` is bound to the current HEAD automatically; a record with no verifiable fingerprint (or with HEAD unknown) is marked **unverifiable** and never covers a criterion; a fingerprint that no longer matches HEAD marks the row `stale`;
3. **Verified close** — `mission_close` only records `delivered` when every criterion is covered by fresh measured evidence and the configured close policies pass (`review: required`: a fresh `pass`; `acceptance: user`: user confirmation); a recorded plan never blocks a close. Otherwise it refuses and asks for `partial` or `abandoned` with a reason. `canClose` on the card mirrors the same checks;
4. **Read back** — `/deck status`, `/deck export`, or the right-sidebar **Mission card** replays the card from the journal; closed missions move into `history`.

## Install

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

or paste this repository in **Plugins → Add plugin**, then restart DSH.

## Tools (7)

| Tool | What it does |
|---|---|
| `mission_start(goal, acceptance[], resumeFrom?)` | Opens a mission and freezes 1–12 criteria. The schema exposes either `goal` + `acceptance` or `resumeFrom` (a mission id or `last`) through `oneOf`; pass one form only, and pass `resumeFrom` alone. Resuming copies the goal, acceptance criteria and the archived plan (restored as a `recorded` plan); evidence starts fresh. |
| `mission_plan(steps, basis)` | Records a plan (1–12 steps + a `basis` quoted from the goal) on the card. It is recorded only — it never blocks `mission_evidence` or a `delivered` close and never affects `canClose`; a newer plan replaces the previous one. For a plan that needs the user's approval, use DSH's built-in plan mode (`/plan`). |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | Records one receipt. `note` is never proof. Measured kinds bind the session's current HEAD automatically when `tip` is omitted in a git repo; without a verifiable fingerprint (or with HEAD unknown) the record is `unverifiable` and does not cover. A `file` ref must name an existing regular file, resolved against the session working directory (`FILE_NOT_FOUND` otherwise). An explicit `tip` is verified as a real commit in the repo (`TIP_NOT_COMMIT`); when HEAD moves past it the row turns `stale`. Optional `acceptance` takes 1-based criterion ids to declare what the record covers; the snapshot carries them as `evidence[].acceptance`, which drives the sidebar's linked filters, back-reference and counts (old snapshots without the field parse as `[]`). |
| `mission_status()` | Returns the card as JSON; chat renders the summary-style read-only snapshot, and the full interactive card lives in the right sidebar. |
| `mission_close(outcome, summary?)` | Closes the mission. `delivered` requires full fresh coverage plus the configured close policies (`review: required`: fresh `pass`; `acceptance: user`: user confirmation); `partial` / `abandoned` carry a summary instead. On close, `mission/closed` freezes the close-time covered/total for `history` and `/deck list`, and the archive row records the same counts and the plan. |
| `mission_review()` | Starts one read-only reviewer subagent through `subagents.startActivation` with a fixed brief (goal, acceptance, evidence, "answer only through `mission_verdict`"); records `review-requested` with the evidence digest. Requires every criterion to be covered first. |
| `mission_verdict(verdict, basis, reason?, fix?)` | Reviewer-only: `pass` or `object`, with `basis` quoting the goal verbatim and `reason` + `fix` for `object`. Bound to the reviewer session named by the current review request; a superseded reviewer is refused (`NO_REVIEW_REQUEST`). |

Commands: `/deck status`, `/deck list`, `/deck export`, `/deck plan`, `/deck cards`, `/deck resume [id|last]`, `/deck help`. `/deck plan` shows the open mission's plan; an old journal may still display a historical `pending` / `approved` / `rejected` status, which is display-only and decides nothing. Plan approval is not a `/deck` action: use DSH's built-in plan mode (`/plan`). (The v0.4 plan gate and the `/deck approve` / `/deck reject` commands were removed in v0.8; an unknown subcommand returns the usage text.) `/deck cards` lists the archive and `/deck resume` resumes one, restoring the archived plan as a `recorded` plan. `/deck`, the panel and the tools resolve the session's working directory through the same `workingDirectory` path (tools use `ensure(agent)`; `/deck` and the panel prefer `ensure` for the live agent and fall back to `get(session)` when no live agent is available), so they read the same directory and share the tools' in-process journal lock. Starting a mission is a tool call, not a command: say what you want delivered and the model (following the standing instruction) calls `mission_start`; if it does not, ask it to open a Mission Deck task.

## Why the model actually uses it

The plugin registers one short standing instruction through `systemPrompt.section` — once per session, not once per step: freeze acceptance before a multi-step task, record a plan when the task needs one (it is a record only; plan approval belongs to DSH `/plan`), record evidence as work lands (measured kinds bind to HEAD in a git repo; no fingerprint does not cover; HEAD moving marks evidence stale), request a review when needed, check `mission_status` before claiming completion, and close with an honest outcome (`delivered` needs coverage plus `review: required` / `acceptance: user`; otherwise `partial` / `abandoned`). A question answerable in one line needs no mission.

## Surfaces

Four surfaces, each with one job: the right-sidebar **Mission card** is the only live full card, while the strip, the floating summary and the chat snapshots are summaries or read-only snapshots. All three entry points — the strip's "View mission card", the floating "Open mission card" and the chat's "Open current mission card" — go straight to the right sidebar.

- **Right-sidebar Mission card** (`sidebar.right.pane.tab`; tab and panel title "Mission card"; the only live full card): follows the current conversation, polls the Host journal every 2.5 s, read-only; a failed poll keeps the previous card and shows a retry line; polls for the same conversation coalesce an in-flight read (the next tick is skipped while one is still pending, so a slow read is never invalidated by every tick), and polling is skipped while the document is hidden or the scroll container is invisible (for example an unselected keep-mounted right-sidebar tab). The header shows "Live · auto-refresh" / "Closed · counts frozen" and a refresh button. Content, in order:
  - **Overview**: 64px segmented coverage ring (`CoverageRing`: green covered, amber needs attention, grey no evidence), status chip, goal clamped to four lines, coverage legend with counts, review / acceptance / resume markers, and the `NextStepBlock` callout;
  - **Acceptance**: All / Uncovered / Covered filters with counts (`aria-pressed`); each row is a button (`aria-pressed`). Selecting one filters the evidence list to its linked records and moves focus to the evidence heading; clicking an evidence row highlights the criteria it points at ("eX points here") and can locate or clear them; empty states clear the filter or selection;
  - **Evidence**: `EvidenceComposition` (measured / self / stale / unverifiable), the same four status filters, the latest six rows by default, a `Showing X / N` counter and "Show all / Collapse"; each row shows kind, ref, status explanation, linked criteria, logged time, plus Copy and (for file evidence) Open;
  - **Plan / History / Team & context / read-only hint / Star**: plan steps and basis; history rows; the read-only team snapshot (context budget, subagents, swarm, Tower — each optional); Star stays last;
  - **Interaction state**: filters, selection and expansion are reconciled by `reconcileSelection` in `derived.ts` — a 2.5 s poll of the same mission keeps them; changing the conversation or mission resets them; when a filter or collapse hides the selected criterion, hides the selected evidence row, or filters out a linked criterion, the affected selection is cleared and announced through `aria-live`; focus and scroll move only after a click, never on a poll. Next-step priority: closed → blocking review (only when the snapshot's `closePolicy.review === 'required'` and the review is requested, objected or stale) → uncovered criteria (each with its self-report / stale / unverifiable / no-evidence reason and a Locate action) → ready to close (`canClose`) → waiting, with `reason` `review` (waiting for review), `user` (waiting for user confirmation) or `unknown` (waiting for delivery confirmation). When the policy does not require a review, a recorded review never blocks — full coverage with `canClose` true becomes ready even with an old objection; `acceptance: user` with `review: off` shows waiting for user confirmation instead of a blocking review. A review shows its state, reason and fix; a closed mission shows outcome, summary and close time (using `updatedAt`).
- **Floating Session-panel summary "Current mission"** (`conversation.session.panel.section`, id `mission-deck`, last after Environment, Context and the activity sections): summary only — the native status row (dot, status word, `covered/total`), goal clamped to three lines, a 20px ring + `x/y` + to-cover / frozen / all-covered caption, one next-step line, a failed-read notice and a single "Open mission card" button; no fold rows, no acceptance / plan / evidence detail and no refresh button; renders nothing while the conversation has no mission.
- **Chat snapshot card** (`mission_status` / `mission_close`, `tool.call.toolview`): a summary-style read-only snapshot — title "Mission card" + "Snapshot · read-only" badge + mission id + status, goal, 44px coverage ring, evidence composition bar and evidence / measured / self / stale / unverifiable counts, static acceptance cells (`✓ / ! / ~ / ? / ○`, not interactive), one next-step line, a footnote and — only when `onOpenCurrent` is provided — the "Open current mission card" button. It records the snapshot at call time and does not follow later polls or the sidebar's filters/selections; it no longer renders evidence rows, copy / open / show-all or the old five detail sections. The high-frequency tools `mission_start`, `mission_evidence`, `mission_plan` and `mission_review` keep the compact one-line summary (status, goal, covered/total, evidence count, plus an amber unverifiable count when there is one).
- **Composer mission strip** (`conversation.input.dock`, same place as Service Console's bar): appears only while the conversation has an **open** mission (status dot + status word + goal + 20px ring + `x/y` + "View mission card"; a mission that is ready to close still shows) and disappears on the next 3 s poll after close; it never opens the sidebar by itself and keeps the previous snapshot on a failed read. It uses the DSH composer width variables so it matches Service Console's width and alignment.
- **One entry, three buttons**: the strip's "View mission card", the floating "Open mission card" and the chat's "Open current mission card" share `openFullCard()`: it tries `sidebarRight.openTab(TAB_KIND)` first and only falls back to `openMissionAside` (open the Session panel and reveal the section) when the sidebar is unavailable or `openTab` throws synchronously. The old floating panel is now only the fallback, not the default entry.

## Data and snapshots (v0.10)

- Every surface reads the same snapshot replayed from the journal: chat cards come from the tool-result JSON; the right-sidebar card and the floating summary read `jiyr0119MissionDeck.snapshot(sessionId)` every 2.5 s; the strip every 3 s. Polls for the same conversation coalesce an in-flight read; the right-sidebar panel skips polling while the document is hidden or its scroll container is invisible, and the strip skips hidden documents and catches read errors (no unhandled promise rejection). The UI never writes the journal; writes still come only from the model tools and `/deck resume`.
- **Snapshot field**: every `evidence[]` record gains optional `acceptance?: readonly number[]`, the acceptance ids it claims to cover (projected with a shallow copy from the existing `EvidenceRecord.acceptance`). `parseSnapshot` keeps it and parses old snapshots without it as `[]`; the journal event format, `digestOfFields`, coverage and close rules are unchanged.
- **Close-policy snapshot**: `MissionSnapshot` gains optional `closePolicy?: ClosePolicy` (`{ acceptance: 'auto' | 'user', review: 'off' | 'required' }`), written by `snapshotOf(..., policy)` as the effective policy (including the empty branch); `emptySnapshot()` carries the default `{ acceptance: 'auto', review: 'off' }`; `parseSnapshot` keeps it and normalizes it through a whitelist (unknown values become `auto` / `off`), and old snapshots without it leave it `undefined`, which the UI reads as the default `auto/off`. The sidebar's next step uses it to know whether a review actually blocks closing. It is additive too; the journal is unchanged.
- **Charts**: `src/client/viz.tsx` provides the pure SVG / inline-style `CoverageRing` (one arc per criterion, 20 / 44 / 64px) and `EvidenceComposition` (measured → self → stale → unverifiable). They use only DSH semantic tokens, carry `role="img"` and a complete `aria-label`, and add no chart library or network calls.
- **Derivation and addresses**: `src/client/derived.ts` holds `evidenceStatus`, `acceptanceReason`, `coverageOf`, `filterAcceptance`, `filterEvidence`, `evidenceListOf`, `nextStepOf` and `reconcileSelection`; `src/client/file-address.ts` holds `parseFileRef` and `fileAddressFor`. Both are pure functions with dedicated unit tests.

## Boundaries

- **Read-only ledger.** The plugin's only writes are this conversation's journal (`0600`), the card archive under the same journal directory (`cards/`, `0600`, on close) and the reviewer mappings (`reviews/`, `0600`, while a review is pending); a reviewer's verdict is appended to the coordinator's journal through that mapping. The plugin does not edit the session log, does not write to the workspace, and makes no network calls of its own; copying and opening a file in the UI are browser / right-sidebar reads and write neither the journal nor the workspace. The one thing it starts elsewhere is a single reviewer subagent on `mission_review`, through the Host's `subagents` service. The platform may repair a missing session directory through `workingDirectory.ensure` while resolving it; that is a platform side effect, not a plugin write.
- **Not orchestration or plan approval.** It does not orchestrate workflows, create worktrees, merge code or take over the session (that is swarm / Tower territory), and it does not own plan approval: DSH's built-in plan mode (`/plan`) does, while `mission_plan` only records a plan on the card. Review is a read-only judgement of the card, not a branch review: the brief asks the reviewer to read only and answer only through `mission_verdict`, but there is no platform-level tool whitelist — the child inherits the caller's tools. Branch and tip review stays with Tower.
- **Not a replacement for `goal` / `todo`.** `goal` decides whether to keep running, `todo` decides the next step; Mission Deck only records delivery and proof.
- **The journal is the live ledger; the archive is a copy; session-log projection is deferred (v0.8).** `~/.dsh/mission-deck/<sessionId>-<hash>.jsonl` (mode `0600`; `dataDir` overrides the directory) is where the live card comes from. v0.8 does not project the ledger into the session log: DSH does not let plugins append new event types to the session log, and `appendPluginRecord` is reserved for DSH's experimental packages. The journal therefore remains the plugin's only live ledger, and cross-session continuity comes from the archive cards (`cards/`). The session log keeps every tool call, but the card is not rebuilt from it — deleting the journal loses live card history (closed cards already written to `cards/` survive as archived copies). A corrupt journal line is skipped and counted; it never fails a tool call.
- **The panel reads through the plugin's own Typert Remote namespace** `jiyr0119MissionDeck`, waited on as the associated Cordis service `remote:jiyr0119MissionDeck` since v0.9.3 (DSH 0.4 uses `:` in associated service keys; property access stays `ctx.remote.jiyr0119MissionDeck`): `snapshot(sessionId)` for the card and `team(sessionId)` for the read-only neighbours. `sessionId` is authorized per session by the gateway, and the service never enumerates sessions.
- **HEAD and coverage come from the session's working directory** (falling back to the Host cwd only when the platform cannot name one). Tools resolve it with `workingDirectory.ensure(agent)`; `/deck` and the panel prefer `ensure` for the live agent and fall back to `workingDirectory.get(session)` when no live agent is available. Async resolution is wired, so `/deck`, the panel and the tools read the same directory and share one in-process lock, and they agree on stale evidence and coverage. Outside a git repository there is no HEAD: measured evidence is **unverifiable**, never covers a criterion, and `delivered` is not reachable — close `partial` / `abandoned` with a summary instead. `delivered` requires fingerprint-verifiable measured evidence.
- **Close-time coverage is frozen for history, not for the whole card.** `mission/closed` stores the covered/total counts at close; `history` summaries and `/deck list` keep showing that close-time coverage after HEAD moves, matching the archived card (`cards/index.json`). Old journals without the field fall back to computing against the current HEAD. The chosen closed mission's own card (`/deck status`, `/deck export`, the panel, `mission_status`) still recomputes `stale` / `unverifiable` acceptance rows against the current HEAD — that part is kept as before and is not fully frozen, so `/deck list` and `/deck status` can differ after HEAD moves.

## Configuration (the `mission-deck` row in `cordis.patch.yml`)

| Field | Default | Meaning |
|---|---|---|
| `dataDir` | `''` | journal directory; empty = `<DSH_HOME>/mission-deck` |
| `maxAcceptance` | `12` | most criteria one mission may freeze |
| `acceptance` | `auto` | `user`: a `delivered` close is confirmed by the user through `userQuestions` |
| `review` | `off` | `required`: a `delivered` close needs a fresh `pass` verdict for the current evidence digest |
| `reviewProvider` | `spawn` | subagent provider used for the reviewer |

v0.8 removed the `gate` setting, leaving five settings: plans are recorded only, and approval belongs to DSH plan mode (`/plan`). A leftover `gate` key in a profile patch has no effect.

`canClose` in the snapshot follows the same policy as the close checks: coverage must be complete and fresh; with `review: required` a missing, stale or objected verdict keeps it false; with `acceptance: user` it stays false on the card because the user still has to confirm at close time; a recorded plan never affects it.

v0.10.0 adds no setting, dependency or network call: platform compatibility is still DSH 0.4.0-rc.1 (`engines.dsh`, `cordis` and `typert-protocol` as in v0.9.3), and the UI uses only existing DSH semantic tokens plus the right sidebar's `openTab` / `openResource`. `sessions` is read on demand when a file evidence row is opened and is not added to `export const inject`; a shell without it still loads the plugin and only fails the file open with a named error.

## Team snapshot in the sidebar (v0.3; extended in v0.9)

Below the mission card content, the right-sidebar Mission card shows a **read-only** aggregate:

- **Context**: `contextTimeline` first, then `contextPressure` (preferring `projectedTokens`) and `tokenMeter.contextPressure`; a cold session is read through `sessionQuery.observeSession`. The card is hidden when no number is available;
- **Subagents**: child rows from `subagents.listDescendants(sessionId)` (only `child` rows, at most 30, label + depth indent; a running row shows its state word, while the not-running state stays in the title and screen-reader text); the card is hidden on timeout or when the service is unavailable;
- **Swarm**: the swarm-board file for this session (`<DSH_HOME>/storages/swarm-board/<session>.json`) — title, members, latest post, post count;
- **Tower**: `<git-common-dir>/dsh-tower/state.json` (schema v5) — missions, status, done/total tasks, latest review.

Nothing is imported from those plugins: only files and services are read, and any missing one returns `null` and hides its own card, leaving the mission card untouched.

## Cross-session archive and resume (v0.5; plan carried since v0.8)

- Closing a mission writes `<journal dir>/cards/<missionId>.md` (Markdown card) and prepends to `cards/index.json` (at most 100 rows, mode `0600`, atomic write); the index row records the close-time `covered` / `total` and the recorded plan (`steps` + `basis`, or `null` when there was none; old rows without `plan` count as no plan). An archive failure is logged and never fails the close.
- `/deck cards` lists the archive; `/deck resume [id|last]` resumes a card into the current conversation: goal and acceptance criteria are copied verbatim, the archived plan is restored as a `recorded` plan on the new mission (fresh `planId` 1, same steps and basis), `resumedFrom` records the origin, and **evidence starts fresh** (old receipts never move across); review and history start over; `last` prefers a card from the same working directory, using the calling session's directory.
- Model-side equivalent: `mission_start({ resumeFrom: 'm-…' | 'last' })`; the tool schema exposes both forms (`oneOf`: `goal` + `acceptance`, or `resumeFrom`; `additionalProperties: false`), and `resumeFrom` is passed alone. It restores the archived plan the same way.

## What if the model does not call the tools?

The plugin does not force tool calls. A short standing instruction is the pressure, and the strip / right-sidebar Mission card / floating summary / chat cards only exist once a mission has been started. If the model never calls `mission_start`, `/deck status` and the right sidebar stay empty — nothing appears on its own. Ask the model to open a Mission Deck task: "open a Mission Deck task for this".

## Known limits (v0.10)

- **The floating Session panel stays open.** "Open mission card" only selects the right-sidebar Mission card tab; Session-panel visibility belongs to `dsh-client-ui-session-panel` and there is no public service for the plugin to close it, so the panel remains open. The old DOM fallback depends on `data-session-panel-toggle` / `data-session-panel-section` / `data-section-collapse`; if those marks change, only the fallback path is affected.
- **File line numbers apply only to plain-text / Code previews.** Markdown, PDF and Office previews ignore `line` and just open the file.
- **Paths outside the workspace are not fenced.** A `../` or an absolute path outside the workspace in an evidence ref resolves according to the platform's own behaviour; Mission Deck adds no extra restriction.
- **Opening files and copying have environment requirements.** Opening needs a resolvable session working directory, the `sessions` service and the right sidebar's `openResource`; any missing piece returns a named failure and shows `ev.openFailed`. Copying prefers `navigator.clipboard.writeText`, falls back to `execCommand('copy')`, and then tells the user to select the ref manually.
- **Chat snapshots are historical.** They do not follow polling and do not participate in the sidebar's filters or selections.
- **Old snapshots lack `closePolicy`.** The UI interprets their next step with the default `auto/off`; if the original configuration was `review: required`, a review on an old snapshot is not treated as blocking (it may fall into waiting for delivery confirmation). New snapshots produced by the current Host always carry the field.
- **Verification scope.** Real-browser acceptance ran on Chromium at 1280×720 (DSH 0.4.0-rc.1); Safari / Firefox, real remote / SSH hosts, real clipboard permission differences, actively closing the Session panel, fine-grained automated contrast audits and non-Chromium layouts are unverified. Dark theme was inspected manually through Playwright `emulateMedia`, with no automated contrast audit.

## Roadmap

Version history (in-repository versions; v0.7 ships with v0.8.0):

- v0.1: three tools, `/deck status`, chat card;
- v0.2: `mission_close`, mission history, `/deck list` + `/deck export`, right-sidebar Missions panel, standing instruction;
- v0.3: read-only team snapshot — context budget, swarm board, Tower missions;
- v0.4: `mission_plan` + `acceptance: user` confirmation through `userQuestions`;
- v0.5: cross-session archive (`cards/`) + `/deck cards` / `/deck resume` + `mission_start({ resumeFrom })`;
- v0.6: reviewer subagent (`mission_review` / `mission_verdict`) + the `review: required` check;
- v0.7: verifiable evidence (auto-bound HEAD, `unverifiable`, `file` checks, no-tip no longer covers), close checks mirrored in `canClose`, review-session safety, `/deck` on the session working directory with the shared lock, UI noise reduction (no auto-open, strip only while open, compact chat summaries), `scripts/compat.mjs` + fixed compatibility matrix.
- v0.9: UI redesign — current DSH semantic theme tokens everywhere, sidebar split into overview / acceptance / plan / evidence / team & context, a one-line composer status rail, and the same segmented coverage in the full chat card; real context budget and subagent lists from Host services.
- v0.9.1: Mission section in the floating Session panel (`conversation.session.panel.section`, beside Environment / Context); the composer strip uses Service Console's width variables, and "Open card" prefers the floating panel.
- v0.9.2: native sizing and row marks for the floating Mission card, collapsible Acceptance/Plan/Evidence groups, last position in the panel, plus Refresh and Open-in-sidebar actions.
- v0.9.3: DSH 0.4.0-rc.1 compatibility — engines, cordis and the platform devDependency move to 0.4.0-rc.1, the client waits on `remote:jiyr0119MissionDeck`, and the compatibility matrix pins 0.4.0-rc.1.
- v0.10: UI converges on one live right-sidebar Mission card — the strip, floating summary and chat snapshots become summaries or read-only snapshots, and all three buttons open the right sidebar; adds the coverage ring, evidence composition, linked acceptance/evidence filters and back-reference, next-step guidance that only treats a review as blocking when the close policy requires one, show-all, copy ref and open file evidence; the snapshot gains `evidence[].acceptance` and `closePolicy`; polls coalesce, DOM ids are per instance and async feedback is isolated.

Current:

- **v0.10.0 (current)**: entry convergence and sidebar interactions (coverage ring / evidence composition, linked acceptance/evidence filters and back-reference, next-step guidance, show-all, copy ref, open file evidence); read-only chat snapshots and the floating "Current mission" summary; the snapshot gains `evidence[].acceptance` (old snapshots parse as `[]`) and `closePolicy` (old snapshots default to `auto/off`; a review blocks only with `review: required`), coalesced polling, per-instance ids and isolated async feedback; new `derived.ts` / `viz.tsx` / `file-address.ts` modules. 17 test files and 385 tests pass, `pnpm typecheck` passes, and real isolated DSH 0.4.0-rc.1 Web acceptance (Chromium 1280×720) holds; see [CHANGELOG.md](./CHANGELOG.md#0100--2026-12-29).
- **v0.9.3**: DSH 0.4.0-rc.1 compatibility — `engines.dsh` `>=0.4.0-rc.1 <0.5.0-0`, `@deepseek-ai/cordis` `~4.3.0`, `@deepseek-ai/dsh-typert-protocol` `0.4.0-rc.1`, the client waits on the associated `remote:jiyr0119MissionDeck` key, and the compatibility matrix pins `0.4.0-rc.1`; the 0.4 breaking-surface audit found no other applicable change, and the composer dock keeps `--dsh-composer-card-max-width` as the guide allows. Seven tools, `/deck`, five settings and the Remote `snapshot`/`team` contract are unchanged; see [CHANGELOG.md](./CHANGELOG.md#093--2026-12-28).
- **v0.9.2**: native-sized, foldable, last-positioned Mission card in the floating Session panel; see [CHANGELOG.md](./CHANGELOG.md#092--2026-12-28).
- **v0.9.1**: floating Session-panel Mission section and composer width alignment; see [CHANGELOG.md](./CHANGELOG.md#091--2026-12-28).
- **v0.9.0**: UI redesign; see [CHANGELOG.md](./CHANGELOG.md#090--2026-12-28). Seven tools, `/deck` commands and close checks are unchanged.
- **v0.8.3**: fixed the right-sidebar mission panel always showing “读取任务卡失败: the mission channel is still mounting” — the client waited on `remote.[MISSION_NAMESPACE]` but read the hardcoded `.mission` property, so its face stayed `null`; it now reads `remote[MISSION_NAMESPACE]` (`jiyr0119MissionDeck`). Adds a client-apply wiring regression test. The v0.8.2 Star prompt and all other behavior are unchanged.
- **v0.8.2**: Star prompt — the right-sidebar Missions panel ends with a localized `star.ask` + `star.cta` row (zh/en) linking to the GitHub repository in a new tab, and the README starts with a centered Star call-to-action; the link is a plain anchor with no request, file write or Remote call. Behavior, seven tools, config fields and dependencies are unchanged from v0.8.1.
- **v0.8.1**: DSH 0.3.0-rc.5 compatibility — the platform devDependency `@deepseek-ai/dsh-typert-protocol` moves from `0.3.0-rc.4` to `0.3.0-rc.5`; `engines.dsh` stays `>=0.3.0-rc.1 <0.4.0-0`, and the declared `@deepseek-ai/cordis` / `@deepseek-ai/schemastery` ranges are unchanged; the pinned version in `scripts/compat.mjs` and `.github/workflows/compat.yml` moves to `0.3.0-rc.5`; the Remote contract, sidebar/input slots, client injections and host service interfaces were checked against the rc.4 and rc.5 release packages and did not change, so behavior is identical to v0.8.
- **v0.8**: plans yield to DSH plan mode — `mission_plan` records only (`recorded`), approval is DSH `/plan`, and the v0.4 plan gate, `gate` setting and `/deck approve` / `/deck reject` commands are removed (breaking); `/deck resume` and `mission_start({ resumeFrom })` carry the archived plan as a recorded plan while evidence starts fresh; close-time coverage is frozen in `mission/closed` for `history` and `/deck list` (old journals fall back to the current HEAD; the closed mission's own card still follows HEAD); cwd resolution is unified (`workingDirectory.ensure` for tools, `ensure` then `get(session)` for `/deck` and the panel, async resolution wired); ledger projection is deferred (the journal stays the only live ledger — see Boundaries). Seven tools, `review: required`, `acceptance: user` and compat pinned `0.3.0-rc.4` are unchanged (v0.8.0).

Next:

- Keep watching real usage before deciding whether to do ledger projection or deepen evidence verifiability; add no new approval gates. v0.10 first converges the UI on one live card; Safari / Firefox, real remote hosts and non-Chromium layouts are left to later real-world verification.

## How it relates to plan mode and Tower

Plan approval is not part of Mission Deck: use DSH's built-in plan mode (`/plan`). While plan mode is active the model presents a plan through `exit_plan_mode`, and the user approves it or asks for changes there; `mission_plan` only records a plan on the card and never blocks evidence or a close. Mission Deck does not read plan-mode state, so a recorded plan says nothing about whether a plan was approved in plan mode.

It overlaps with `dsh-tower` only on evidence + a completion check. Mission Deck does not do worktrees, merge gates, review rounds or session takeover, and branch/tip review stays with Tower; `mission_review` starts at most one read-only reviewer for the card itself, not a branch review. It is lighter and fits any multi-step delivery, but git is what makes evidence verifiable: in a non-git workspace measured evidence is unverifiable and `delivered` is not reachable (close `partial` / `abandoned`). Tower is the stronger tool for multi-agent code delivery on branches. Full comparison and what is worth borrowing next: [docs/COMPARISON.md](./docs/COMPARISON.md).

<!-- family:start -->
## More DSH plugins by @jiyr0119

GitHub · npm:

- [Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-workspace-explorer) — right-sidebar file tree, search, @ references and conflict-checked editing
- [Git Review](https://github.com/Jiyr0119/dsh-git-review) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-git-review) — right-sidebar per-file diff and hunk staging
- [Service Console](https://github.com/Jiyr0119/dsh-service-console) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-service-console) — discover local services and ports, inspect/stop/restart safely
- [Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-write-gate) — human approval before write/edit/apply_patch runs
- [Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-plugin-starter) — native plugin Host/Client scaffold with build and test tooling
<!-- family:end -->

## License

MIT
