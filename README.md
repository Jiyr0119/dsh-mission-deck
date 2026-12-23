# Mission Deck

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-mission-deck)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-mission-deck)](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

> A session-level mission card for DeepSeek Harness: freeze acceptance criteria up front, record one receipt per delivery, mark evidence stale when HEAD moves, and verify coverage before closing.

The most expensive sentence in an agent session is "it's done". Mission Deck does not judge the work; it keeps the contract:

1. **Freeze** — the goal (quoted from the user) and 1–12 acceptance criteria are written down and cannot be amended afterwards;
2. **Receipts** — every delivery records one evidence row; measured kinds (`test`, `file`, `commit`, `review`) are shown separately from self-reports (`note`), and a fingerprint that no longer matches HEAD marks the row `stale`;
3. **Verified close** — `mission_close` only records `delivered` when every criterion is covered by fresh measured evidence; otherwise it refuses and asks for `partial` or `abandoned` with a reason;
4. **Read back** — `/deck status`, `/deck export`, or the right-sidebar **Missions** panel replays the card from the journal; closed missions move into `history`.

## Install

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

or paste this repository in **Plugins → Add plugin**, then restart DSH.

## Tools

| Tool | What it does |
|---|---|
| `mission_start(goal, acceptance[], resumeFrom?)` | Opens a mission and freezes 1–12 criteria; pass `resumeFrom` (id or `last`) to resume an archived card |
| `mission_plan(steps, basis)` | Submits a plan (steps + a basis quoted from the goal); with `gate: user` it waits for `/deck approve` |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | Records one receipt; `note` is never proof; a `tip` must be a real commit in the repository (verified) and goes stale when HEAD moves |
| `mission_status()` | Returns the card as JSON, rendered as a card in chat |
| `mission_close(outcome, summary?)` | Closes the mission; `delivered` requires full fresh coverage (user acceptance with `acceptance: user`, a fresh pass verdict with `review: required`) |
| `mission_review()` | Starts an independent reviewer subagent with a fixed read-only brief; records `review-requested` with the evidence digest |
| `mission_verdict(verdict, basis, reason?, fix?)` | Reviewer-only: `pass` or `object`, with `basis` quoting the goal |

Commands: `/deck status`, `/deck list`, `/deck export`, `/deck plan`; `/deck approve [planId]` and `/deck reject [planId]` decide a pending plan; `/deck cards` lists the archive and `/deck resume [id|last]` resumes one; `/deck help` explains. Starting a mission is a tool call, not a command: say what you want delivered and the model (following the standing nudge) calls `mission_start`; if it does not, ask it to open a Mission Deck task.

## Why the model actually uses it

The plugin registers one short standing instruction through `systemPrompt.section` (about 200 characters): freeze before a multi-step task, record evidence as work lands, check `mission_status` before claiming completion, and close with an honest outcome. It appears once per session, not once per step.

## Surfaces

- **Chat card**: per-criterion `✓ / ~ / ○`, evidence kind and fingerprint, stale rows highlighted; after close, the outcome and summary are shown;
- **Right-sidebar Missions panel** (v0.2): follows the current conversation, polls the Host journal every 2.5 s, read-only; a failed poll keeps the previous card and shows a retry line.
- **Mission strip above the composer** (v0.6.3, `conversation.input.dock`, same place as Service Console's bar): appears by itself whenever the conversation has a mission (status + goal + coverage + "Open card"), and the Missions tab auto-opens the first time a mission appears — no manual entry needed.

## Boundaries

- Read-only ledger: no session mutation, no workspace writes, no network; the only write is this conversation's journal (`0600`);
- No orchestration: it does not spawn agents, merge code or create worktrees (that is swarm / tower territory);
- Not a replacement for `goal` / `todo`: goal decides whether to keep running, todo decides the next step, Mission Deck only records delivery and proof;
- The JSONL journal (`~/.dsh/mission-deck/<sessionId>-<hash>.jsonl`, mode `0600`; `dataDir` overrides the directory) is the plugin's only ledger; the session log keeps every tool call, but the card is not rebuilt from it — deleting the journal loses the card history;
- The panel reads through the plugin's own Typert Remote namespace `jiyr0119MissionDeck`; its `sessionId` parameter is authorized per session by the gateway, and the service never enumerates sessions;
- Stale checks read HEAD from the session's working directory for a live session, falling back to the Host cwd; outside a git repository no stale check runs.

## Configuration (the `mission-deck` row in `cordis.patch.yml`)

| Field | Default | Meaning |
|---|---|---|
| `dataDir` | `''` | journal directory; empty = `<DSH_HOME>/mission-deck` |
| `maxAcceptance` | `12` | most criteria one mission may freeze |
| `gate` | `off` | `user`: `mission_evidence` and a `delivered` close wait for the user's `/deck approve` |
| `acceptance` | `auto` | `user`: a `delivered` close is confirmed by the user through `userQuestions` |
| `review` | `off` | `required`: a `delivered` close needs a fresh `pass` verdict for the current evidence digest |
| `reviewProvider` | `spawn` | subagent provider used for the reviewer |

## Team snapshot in the panel (v0.3)

Below the mission card the sidebar panel shows a **read-only** aggregate:

- **Context**: used / window / % from the `contextTimeline` projection (hidden without dsh-context);
- **Swarm**: the swarm-board file for this session (`<DSH_HOME>/storages/swarm-board/<session>.json`) — title, members, latest post, post count;
- **Tower**: `<git-common-dir>/dsh-tower/state.json` (schema v5) — missions, status, done/total tasks, latest review.

Nothing is imported from those plugins: only files and services are read, and any missing one returns `null`, leaving the card untouched.

## Cross-session archive and resume (v0.5)

- Closing a mission writes `<journal dir>/cards/<missionId>.md` (Markdown card) and prepends to `cards/index.json` (at most 100 rows, mode `0600`, atomic write); an archive failure is logged and never fails the close.
- `/deck cards` lists the archive; `/deck resume [id|last]` resumes a card into a new conversation: goal and acceptance criteria are copied verbatim, `resumedFrom` records the origin, and **evidence starts fresh** (old receipts never cross sessions); `last` prefers a card from the same working directory.
- Model-side equivalent: `mission_start({ resumeFrom: 'm-…' | 'last' })`.

## What if the model does not call the tools?

The plugin does not force tool calls. Two things make it likely: a ~190-character standing instruction, and a card that stays visibly empty when evidence is missing. An empty card is itself a signal; `/deck status` always answers.

## Roadmap

- v0.1: three tools, `/deck status`, in-chat card;
- **v0.2 (current)**: `mission_close`, mission history, `/deck list` + `/deck export`, right-sidebar Missions panel, system-prompt nudge;
- **v0.3**: read-only team snapshot — context budget, swarm board, tower missions;
- **v0.4**: `mission_plan` + `gate: user` user approval (`/deck approve`/`reject`) + `acceptance: user` human acceptance through `userQuestions`;
- **v0.5**: cross-session archive (`cards/`) + `/deck cards` / `/deck resume` + `mission_start({resumeFrom})`;
- **v0.6 (current)**: reviewer subagent (`mission_review` / `mission_verdict`) + the `review: required` gate;
- next: shared UI spec across the plugin family, memory write-back.

## How it relates to Tower

It overlaps with `dsh-tower` only on evidence + a completion gate. Mission Deck does not do worktrees, merge gates, review rounds or session takeover; it is lighter, needs no git and fits any multi-step delivery, while Tower is the stronger tool for multi-agent code delivery on branches. Full comparison and what is worth borrowing next: [docs/COMPARISON.md](./docs/COMPARISON.md).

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
