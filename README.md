# Mission Deck

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-mission-deck)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

> A session-level mission card for DeepSeek Harness: freeze acceptance criteria up front, record one receipt per delivery, keep measured evidence verifiable against HEAD, and verify coverage before closing.

The most expensive sentence in an agent session is "it's done". Mission Deck does not judge the work; it keeps the contract:

1. **Freeze** — the goal (quoted from the user) and 1–12 acceptance criteria are written down and cannot be amended afterwards;
2. **Receipts** — every delivery records one evidence row; measured kinds (`test`, `file`, `commit`, `review`) are shown separately from self-reports (`note`). In a git repository a measured record without a `tip` is bound to the current HEAD automatically; a record with no verifiable fingerprint (or with HEAD unknown) is marked **unverifiable** and never covers a criterion; a fingerprint that no longer matches HEAD marks the row `stale`;
3. **Verified close** — `mission_close` only records `delivered` when every criterion is covered by fresh measured evidence and the configured gates pass; otherwise it refuses and asks for `partial` or `abandoned` with a reason. `canClose` on the card mirrors the same gates;
4. **Read back** — `/deck status`, `/deck export`, or the right-sidebar **Missions** panel replays the card from the journal; closed missions move into `history`.

## Install

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

or paste this repository in **Plugins → Add plugin**, then restart DSH.

## Tools (7)

| Tool | What it does |
|---|---|
| `mission_start(goal, acceptance[], resumeFrom?)` | Opens a mission and freezes 1–12 criteria. The schema exposes either `goal` + `acceptance` or `resumeFrom` (a mission id or `last`) through `oneOf`; pass one form only, and pass `resumeFrom` alone. |
| `mission_plan(steps, basis)` | Submits a plan (1–12 steps + a `basis` quoted from the goal); with `gate: user` it waits for `/deck approve`. |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | Records one receipt. `note` is never proof. Measured kinds bind the session's current HEAD automatically when `tip` is omitted in a git repo; without a verifiable fingerprint (or with HEAD unknown) the record is `unverifiable` and does not cover. A `file` ref must name an existing regular file, resolved against the session working directory (`FILE_NOT_FOUND` otherwise). An explicit `tip` is verified as a real commit in the repo (`TIP_NOT_COMMIT`); when HEAD moves past it the row turns `stale`. |
| `mission_status()` | Returns the card as JSON; chat renders the full card. |
| `mission_close(outcome, summary?)` | Closes the mission. `delivered` requires full fresh coverage plus the configured gates (`gate: user`: approved plan; `review: required`: fresh `pass`; `acceptance: user`: user confirmation); `partial` / `abandoned` carry a summary instead. |
| `mission_review()` | Starts one read-only reviewer subagent through `subagents.startActivation` with a fixed brief (goal, acceptance, evidence, "answer only through `mission_verdict`"); records `review-requested` with the evidence digest. Requires every criterion to be covered first. |
| `mission_verdict(verdict, basis, reason?, fix?)` | Reviewer-only: `pass` or `object`, with `basis` quoting the goal verbatim and `reason` + `fix` for `object`. Bound to the reviewer session named by the current review request; a superseded reviewer is refused (`NO_REVIEW_REQUEST`). |

Commands: `/deck status`, `/deck list`, `/deck export`, `/deck plan`; `/deck approve [planId]` and `/deck reject [planId]` decide a pending plan; `/deck cards` lists the archive and `/deck resume [id|last]` resumes one; `/deck help` explains. `/deck` resolves HEAD and archive matching against the calling session's working directory (not the Host cwd), and shares the tools' in-process journal lock. Starting a mission is a tool call, not a command: say what you want delivered and the model (following the standing instruction) calls `mission_start`; if it does not, ask it to open a Mission Deck task.

## Why the model actually uses it

The plugin registers one short standing instruction through `systemPrompt.section` — once per session, not once per step: freeze acceptance before a multi-step task, submit a plan when the task needs one (and wait for `/deck approve` when `gate: user`), record evidence as work lands (measured kinds bind to HEAD in a git repo; no fingerprint does not cover; HEAD moving marks evidence stale), request a review when needed, check `mission_status` before claiming completion, and close with an honest outcome. A question answerable in one line needs no mission.

## Surfaces

- **Chat card**: per-criterion `✓ / ! / ~ / ? / ○` (covered / evidence expired / self-report / unverifiable / no evidence), evidence kind and fingerprint, stale and unverifiable rows highlighted; outcome, plan, review, acceptance and history state are shown. `mission_status` and `mission_close` render the **full card**; the high-frequency tools `mission_start`, `mission_evidence`, `mission_plan` and `mission_review` render a **compact one-line summary** (status, goal, covered/total, evidence count, plus an amber unverifiable count when there is one) — the full detail stays one `mission_status` or panel click away.
- **Right-sidebar Missions panel** (v0.2): follows the current conversation, polls the Host journal every 2.5 s, read-only; a failed poll keeps the previous card and shows a retry line.
- **Mission strip above the composer** (v0.6.3, `conversation.input.dock`, same place as Service Console's bar): appears by itself while the conversation has an **open** mission (status + goal + coverage + "Open card"; a mission that is ready to close still shows), and hides itself on the next 3 s poll after the mission is closed. v0.7 no longer auto-opens the Missions tab: the first mission just shows the strip, and "Open card" opens the panel when you want it.

## Boundaries

- **Read-only ledger.** The only writes are this conversation's journal (`0600`), the card archive under the same journal directory (`cards/`, `0600`, on close) and the reviewer mappings (`reviews/`, `0600`, while a review is pending); a reviewer's verdict is appended to the coordinator's journal through that mapping. The plugin does not edit the session log, does not write to the workspace, and makes no network calls of its own. The one thing it starts elsewhere is a single reviewer subagent on `mission_review`, through the Host's `subagents` service.
- **Not orchestration.** It does not orchestrate workflows, create worktrees, merge code or take over the session (that is swarm / Tower territory). Review is a read-only judgement of the card, not a branch review: the brief asks the reviewer to read only and answer only through `mission_verdict`, but there is no platform-level tool whitelist — the child inherits the caller's tools.
- **Not a replacement for `goal` / `todo`.** `goal` decides whether to keep running, `todo` decides the next step; Mission Deck only records delivery and proof.
- **The journal is the live ledger; the archive is a copy.** `~/.dsh/mission-deck/<sessionId>-<hash>.jsonl` (mode `0600`; `dataDir` overrides the directory) is where the live card comes from. The session log keeps every tool call, but the card is not rebuilt from it — deleting the journal loses live card history (closed cards already written to `cards/` survive as archived copies). A corrupt journal line is skipped and counted; it never fails a tool call.
- **The panel reads through the plugin's own Typert Remote namespace** `jiyr0119MissionDeck`: `snapshot(sessionId)` for the card and `team(sessionId)` for the read-only neighbours. `sessionId` is authorized per session by the gateway, and the service never enumerates sessions.
- **HEAD comes from the session's working directory** (falling back to the Host cwd only when the platform cannot name one). `/deck`, the panel and the tools read the same directory and share one in-process lock, so they agree on stale evidence and coverage. Outside a git repository there is no HEAD: measured evidence is **unverifiable**, never covers a criterion, and `delivered` is not reachable — close `partial` / `abandoned` with a summary instead. `delivered` requires fingerprint-verifiable measured evidence.

## Configuration (the `mission-deck` row in `cordis.patch.yml`)

| Field | Default | Meaning |
|---|---|---|
| `dataDir` | `''` | journal directory; empty = `<DSH_HOME>/mission-deck` |
| `maxAcceptance` | `12` | most criteria one mission may freeze |
| `gate` | `off` | `user`: `mission_evidence` and a `delivered` close are refused until the user approves the plan with `/deck approve` |
| `acceptance` | `auto` | `user`: a `delivered` close is confirmed by the user through `userQuestions` |
| `review` | `off` | `required`: a `delivered` close needs a fresh `pass` verdict for the current evidence digest |
| `reviewProvider` | `spawn` | subagent provider used for the reviewer |

`canClose` in the snapshot follows the same policy as the close gate: with `gate: user` an unapproved plan keeps it false; with `review: required` a missing, stale or objected verdict keeps it false; with `acceptance: user` it stays false on the card because the user still has to confirm at close time.

## Team snapshot in the panel (v0.3)

Below the mission card the sidebar panel shows a **read-only** aggregate:

- **Context**: used / window / % from the `contextTimeline` projection (hidden without dsh-context);
- **Swarm**: the swarm-board file for this session (`<DSH_HOME>/storages/swarm-board/<session>.json`) — title, members, latest post, post count;
- **Tower**: `<git-common-dir>/dsh-tower/state.json` (schema v5) — missions, status, done/total tasks, latest review.

Nothing is imported from those plugins: only files and services are read, and any missing one returns `null`, leaving the card untouched.

## Cross-session archive and resume (v0.5)

- Closing a mission writes `<journal dir>/cards/<missionId>.md` (Markdown card) and prepends to `cards/index.json` (at most 100 rows, mode `0600`, atomic write); an archive failure is logged and never fails the close.
- `/deck cards` lists the archive; `/deck resume [id|last]` resumes a card into the current conversation: goal and acceptance criteria are copied verbatim, `resumedFrom` records the origin, and **evidence starts fresh** (old receipts never move across); `last` prefers a card from the same working directory, using the calling session's directory.
- Model-side equivalent: `mission_start({ resumeFrom: 'm-…' | 'last' })`; the tool schema exposes both forms (`oneOf`: `goal` + `acceptance`, or `resumeFrom`; `additionalProperties: false`), and `resumeFrom` is passed alone.

## What if the model does not call the tools?

The plugin does not force tool calls. A short standing instruction is the pressure, and the strip / panel / chat cards only exist once a mission has been started. If the model never calls `mission_start`, `/deck status` and the panel stay empty — nothing appears on its own. Ask the model to open a Mission Deck task: "open a Mission Deck task for this".

## Roadmap

Shipped:

- v0.1: three tools, `/deck status`, chat card;
- v0.2: `mission_close`, mission history, `/deck list` + `/deck export`, right-sidebar Missions panel, standing instruction;
- v0.3: read-only team snapshot — context budget, swarm board, Tower missions;
- v0.4: `mission_plan` + `gate: user` approval (`/deck approve` / `reject`) + `acceptance: user` confirmation through `userQuestions`;
- v0.5: cross-session archive (`cards/`) + `/deck cards` / `/deck resume` + `mission_start({ resumeFrom })`;
- v0.6: reviewer subagent (`mission_review` / `mission_verdict`) + the `review: required` gate.

Current:

- **v0.7 (current)**: verifiable evidence (auto-bound HEAD, `unverifiable`, `file` checks, no-tip no longer covers), close gates mirrored in `canClose`, review-session safety, `/deck` on the session working directory with the shared lock, UI noise reduction (no auto-open, strip only while open, compact chat summaries), `scripts/compat.mjs` + fixed compatibility matrix.

Next:

- v0.8: ledger projections; carry the plan and acceptance through resume; freeze close-time coverage for history; move plan handling into plan-mode; narrow the review boundary so branch/tip review is left to Tower.

## How it relates to Tower

It overlaps with `dsh-tower` only on evidence + a completion gate. Mission Deck does not do worktrees, merge gates, review rounds or session takeover; `mission_review` starts at most one read-only reviewer for the card itself, not a branch review. It is lighter and fits any multi-step delivery, but git is what makes evidence verifiable: in a non-git workspace measured evidence is unverifiable and `delivered` is not reachable (close `partial` / `abandoned`). Tower is the stronger tool for multi-agent code delivery on branches. Full comparison and what is worth borrowing next: [docs/COMPARISON.md](./docs/COMPARISON.md).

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
