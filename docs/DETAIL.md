# Mission Deck — design notes (v0.2)

## Why a contract, not another panel

DSH already has `goal` (keep running) and `todo` (the next step). What is missing is the *delivery contract*: what was promised, what proves it, when that proof expired, and what must hold before calling it delivered. Mission Deck only fills that gap.

## Data flow

```
model ──mission_start/evidence/close──► this conversation's journal (JSONL, 0600)
                                              │
                    ┌─────────────────────────┴──────────────────────┐
                    ▼                                                ▼
        tool result: snapshot (JSON)                 sidebar panel: mission.snapshot(sessionId)
                    │                                                │
                    ▼                                                ▼
             chat card (toolview)                         panel card (2.5 s poll)
```

- Tools only read/write the journal; `mission_status` replays it every time, so there is no in-memory state to drift.
- Replay is pure: HEAD and the clock are injected, so stale detection and timestamps are testable.
- A conversation may hold many missions, but only one open at a time; closed ones travel under `history`.
- A corrupt line is skipped and counted; it never fails a tool call.

## States and vocabulary

| Condition | Label |
|---|---|
| open, not fully covered | In progress |
| open, fully covered | Ready to close |
| closed, outcome=delivered | Delivered |
| closed, outcome=partial | Partially delivered |
| closed, outcome=abandoned | Abandoned |

`mission_close(delivered)` requires every criterion to be covered by fresh measured evidence; otherwise the tool refuses and lists the gaps. `partial` / `abandoned` need no coverage, but a `summary` is recommended.

The three uncovered reasons are shown separately: `~ self-report` (note only), `! evidence expired` (measured but all stale), `○ no evidence`.

## Evidence

| kind | Measured? | Can go stale? |
|---|---|---|
| `test` | yes | yes, with a sha-like `tip` |
| `file` | yes | yes, with a sha-like `tip` |
| `commit` | yes | yes, with a sha-like `tip` |
| `review` | yes | yes, with a sha-like `tip` |
| `note` | no (self-report) | no |

A `tip` is verified with `git rev-parse --verify <tip>^{commit}` on write and normalized to the full sha (a non-commit is refused with `TIP_NOT_COMMIT`). Stale: the `tip` is 7–40 hex characters and is neither a prefix of, nor prefixed by, the current full HEAD sha — so both short and full shas compare correctly. HEAD is read from the session working directory (live session) or the Host cwd (cold fallback). Outside a repository no stale check runs (`head=null` treats everything as fresh — a known boundary).

## Team snapshot (v0.3, read-only adapters)

Below the card the sidebar panel shows a read-only aggregate, keyed by the current
session id / working directory:

| Source | Read | Shown | On failure |
|---|---|---|---|
| dsh-context | `sessionProjections.getProjections(session, ['contextTimeline'])` | used / window / %, bar turns amber at ≥80% | hidden |
| swarm-board | `<DSH_HOME>/storages/swarm-board/<session id>.json` (v1) | title, state, member chips, latest post, post count | hidden |
| dsh-tower | `git rev-parse --git-common-dir` → `<common-dir>/dsh-tower/state.json` (schemaVersion 5) | up to 8 missions: status, title, done/total, latest review | hidden |

- No plugin is imported: only files and services are read; swarm is read by the current
  session id only (never by scanning the directory); tower only from the working
  directory's git common dir;
- A file over 4 MiB, bad JSON, a different schema or missing fields yield `null`; nothing
  throws, nothing is renamed;
- Each poll reads card + team in parallel (2.5 s, skipped while hidden), latest request
  wins; a failed team read keeps the previous block and never clears the card;
- When every adapter is empty the panel shows one muted "no swarm, tower or context data
  found (optional)" line.

## Plan approval (`gate: user`, v0.4)

- `mission_plan(steps[], basis)`: submit 1–12 ordered steps; `basis` must be a substring of the frozen goal (case/whitespace-normalized) or it fails with `BASIS_NOT_IN_GOAL`.
- `gate: off` (default): the plan is recorded (`recorded`) and blocks nothing.
- `gate: user`: the plan starts `pending`; `mission_evidence` and `mission_close(delivered)` fail with `PLAN_NOT_APPROVED` until the user approves.
- Only the user can approve or reject, through commands: `/deck approve [planId]`, `/deck reject [planId]`. There is no approve tool, so the model cannot approve its own plan.
- A pending or rejected plan can be resubmitted (planId increments); an approved plan is locked (`PLAN_LOCKED`).

## Human acceptance (`acceptance: user`, v0.4)

- After coverage passes, `mission_close(delivered)` asks through `ctx.userQuestions.ask` with two fixed options: 「接受交付 · Accept delivery」 and 「暂不接受 · Keep open」. Only the exact accept label with no custom text records acceptance.
- The closed event stores `acceptedBy: user` and a digest of the accepted evidence; if the card changes while waiting, the close fails with `STATE_CHANGED`.
- Failure codes: `ACCEPTANCE_UNAVAILABLE` (no userQuestions service), `ACCEPTANCE_CANCELLED` (question cancelled), `ACCEPTANCE_REJECTED` (the other option or custom text). `partial` / `abandoned` never prompt.
- Default `auto`: no prompt, `acceptedBy: auto`.

## Cross-session archive and resume (v0.5)

- Closing a mission (any outcome) writes `cards/<missionId>.md` (the `formatMarkdown` output) beside the journal and updates `cards/index.json` (at most 100 rows, newest first, atomic write, `0700`/`0600`); a failure only logs a warning and never fails the close.
- `/deck cards` lists the archive; `/deck resume [<id>|last]` creates a new mission in the current conversation: goal and acceptance criteria copied verbatim, `resumedFrom` records the origin, and **evidence starts fresh** (old receipts do not migrate); `last` prefers a card from the same working directory.
- Model entry: `mission_start({ resumeFrom: '<id>' | 'last' })`; an unknown card is refused with `CARD_NOT_FOUND`.
- Snapshot, chat card, text card and Markdown export all show `resumedFrom` (the card renders a "resumed from" row).

## Reviewer subagent (`review: required`, v0.6)

- `mission_review()`: requires every criterion to be covered by fresh measured evidence; starts a reviewer subagent (`subagents.startActivation`, provider `spawn` by default) with a fixed read-only brief (goal, acceptance, evidence, "call only mission_verdict"); records `mission/review-requested` with the evidence digest and a mapping `reviews/<reviewerSessionId>.json`.
- `mission_verdict(verdict, basis, reason?, fix?)`: only the mapped reviewer session may call it; `basis` must quote the goal verbatim; `object` requires `reason` + `fix`; a digest mismatch is `REVIEW_STALE`; the verdict lands in the coordinator's journal and the mapping is cleared.
- Gate `review: required`: `mission_close(delivered)` needs a fresh `pass` for the current digest. `REVIEW_REQUIRED` (none), `REVIEW_STALE` (evidence changed), `REVIEW_OBJECTED` (objection), `REVIEW_UNAVAILABLE` (no channel).
- Card / text card / export show the review state (requested / passed / objected + fresh). `review: off` by default; `mission_review` can still be run on demand.

## System prompt

`ctx.systemPrompt.section({ name: 'mission-deck:usage', order: 16000 })`, about 190 characters, once per session: freeze acceptance before a multi-step task, record evidence as work lands, check `mission_status` before claiming completion, close with `mission_close` (delivered needs full coverage, otherwise partial/abandoned). A question answerable in one line needs no mission.

## Security

- Directory `0700`, file `0600`; every append tightens an existing file too;
- Session ids keep only `[A-Za-z0-9._-]` plus a 12-char sha256 suffix, so sanitization cannot collide or traverse;
- The panel Remote's parameter is `sessionId`, authorized per session by the gateway; the service never enumerates sessions and takes no path;
- The command is read-only; tools only append to this conversation's journal;
- In-process per-file serialization covers read-check-append, so two open missions or duplicate evidence ids cannot be created by racing calls.

## Known limits

- The reviewer child inherits the caller's tool set (the brief says read-only, but there is no platform-level tool whitelist); its session id authorizes `mission_verdict` only through the mapping file;
- `mission_review` starts one reviewer per call; old mappings do not expire on their own (once a newer request replaces the digest, an old reviewer gets `REVIEW_STALE`);

- Resume copies only the goal and acceptance criteria; evidence, plan and history start over. Cards are addressed by mission id, not searched by keyword;
- The archive keeps the newest 100 index rows; Markdown card files are not pruned automatically;

- The team snapshot is display-only and never feeds the `delivered` decision; swarm member running/waiting comes from the board's own `state`, not live activity;
- The context budget depends on dsh-context's `contextTimeline`; a cold (not live) session hides the line;
- Tower shows only the latest review per mission (by round) and no merge/release actions;

- Only sha-like fingerprints are recognised; evidence without a `tip` never goes stale (a model can omit it, and `delivered` still passes);
- Evidence without a tip is also never stale outside a git repository;
- The plan gate and human acceptance are settings (off by default). With them on, a non-interactive session cannot close as `delivered` (it fails on `ACCEPTANCE_UNAVAILABLE` or waits for approval); use `partial` / `abandoned` there;
- `/deck` text output is Chinese only;
- Tools do not force the model to call them; the standing nudge and the visibly empty card are the only pressure;
- The card shows at most the last 6 evidence rows; the full record stays in the journal and `/deck status`.

---

<!-- family-links:start -->
**More DSH plugins by @jiyr0119:** [Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [Git Review](https://github.com/Jiyr0119/dsh-git-review) · [Service Console](https://github.com/Jiyr0119/dsh-service-console) · [Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter)
<!-- family-links:end -->
