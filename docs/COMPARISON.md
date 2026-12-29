# Mission Deck vs. Tower (and the neighbours) — v0.10.1

If you have `dsh-tower` installed locally, the two overlap at exactly one idea — *a task is not done until it has evidence* — and differ everywhere else. Short version: **Tower is a control tower for git missions; Mission Deck is a receipt book for any session.**

## What overlaps

| Idea | Tower | Mission Deck |
|---|---|---|
| A mission with frozen scope | yes (plan fields, shape registry) | yes (goal + 1–12 acceptance criteria; an optional plan is recorded, not approved) |
| Evidence before completion | `tower_verify` receipts, red proof, review verdict | `mission_evidence` receipts; measured kinds bind HEAD, `stale` / `unverifiable` detection |
| A check on "delivered" | merge gate (40 blocker codes) + review required | `mission_close(delivered)` refused unless every criterion is covered by fresh measured evidence and the `review` / `acceptance` close policies pass |
| Durable state | `.git/dsh-tower/state.json` (schema v5) | `~/.dsh/mission-deck/<session>-<hash>.jsonl` |
| View of progress | `tower_inspect` + MISSIONS.md + optional UI bundle | chat snapshot + live right-sidebar Mission card + floating summary + `/deck status` + mission strip |

If you only look at "mission + evidence + check", they look similar. The scope below is where they diverge.

## What Mission Deck does differently

- **Git is optional to run and required to deliver.** Tower is about code: worktrees, branch tips, merges. Mission Deck can track a doc, a research brief, an ops task or a code change; git is what makes evidence verifiable. In a git repository measured evidence is bound to HEAD automatically (or `stale` once HEAD moves); a record with no verifiable fingerprint, or any measured record in a non-git workspace, is `unverifiable` and never covers, so a non-git mission closes `partial` / `abandoned` instead of `delivered`.
- **One path, seven tools.** No mode to enter, no preset, no 23-tool surface: four core tools (`mission_start`, `mission_plan`, `mission_evidence`, `mission_status`), `mission_close`, and the reviewer pair `mission_review` / `mission_verdict` (`mission_verdict` is reviewer-only). `/deck status` and the right-sidebar Mission card read the same journal the tools write.
- **It does not orchestrate.** No `tower_spawn`, no worktree, no review loop, no merge, no session takeover. `mission_review` starts one read-only reviewer subagent through the Host's `subagents` service to judge the card; the brief asks it to read only and answer only through `mission_verdict`, but there is no platform-level tool whitelist. You can still use subagents, workflow, swarm or Tower — the card only records what was delivered.
- **Plan approval belongs to DSH plan mode, not to the card.** Approving a plan is DSH's job: `/plan` makes the model present the plan through `exit_plan_mode`, and the user approves it or asks for changes in that review. `mission_plan` only records a plan on the card; it never blocks evidence or a close, and Mission Deck does not read plan-mode state. v0.4 briefly shipped its own plan gate and `/deck approve` / `/deck reject` commands; v0.8 removed them (breaking), so the plugin does not keep a second approval mechanism beside DSH plan mode.
- **It nudges instead of gating the session.** One short standing system-prompt section tells the model when to freeze, record a plan on the card, record evidence (and that git evidence binds to HEAD), request a review, check and close. Tower instead takes over the session (denies `subagent`, `workflow`, `goal`, `todo_write`, clears plan mode) once you run `/tower`.
- **Read-only surface with user-only decisions.** The panel and the read paths of `/deck` never mutate the journal, the session or the workspace (the platform may repair a missing session directory through `ensure` while resolving it — a platform side effect); the only writes are the session's own journal, the archive cards and reviewer mappings under the journal directory (`0600`), plus the user-owned `/deck resume` action and the `acceptance: user` confirmation at close time. Plan approval happens in DSH plan mode, not on this surface.
- **Quieter UI, easier to inspect (v0.7; narrowed in v0.10).** Bookkeeping calls (`mission_start`, `mission_evidence`, `mission_plan`, `mission_review`) render a compact chat summary; since v0.10 `mission_status` and `mission_close` render a summary-style read-only snapshot rather than a full interactive card. The right-sidebar Mission card is the only live full card (2.5 s poll, read-only); the floating panel is only a "Current mission" summary; the strip above the composer appears only while a mission is open and never opens the sidebar tab by itself; all three entry points go straight to the right sidebar. v0.10 adds the coverage ring, evidence composition bar, linked acceptance/evidence filters and back-reference, next-step guidance, show-all, copy ref and open file evidence to the sidebar.
- **One live card with linked evidence (v0.10).** The right-sidebar Mission card is the only live full card; the strip, the floating panel and chat snapshots are summaries or read-only snapshots, and all three entry points lead to the sidebar. Coverage uses a segmented ring and evidence composition a four-segment bar (measured / self / stale / unverifiable), both built from DSH tokens with no chart library. Acceptance filters, evidence filters, evidence↔acceptance back-reference, next-step guidance that only treats a review as blocking when the close policy requires one, show-all, copy ref and open file evidence all happen in that one read-only card.
- **Evidence you can check (v0.7).** Explicit `tip`s are verified as real commits; `file` refs must exist; missing fingerprints are `unverifiable` instead of silently fresh; `note` remains a self-report and never counts. `review: required` needs a fresh `pass` for the current evidence digest, and a late or superseded reviewer cannot overwrite a newer verdict.
- **Plan carried, coverage frozen, one cwd (v0.8).** `/deck resume` and `mission_start({ resumeFrom })` restore the archived plan as a recorded plan while evidence starts fresh. `mission/closed` freezes the close-time covered/total so `history` and `/deck list` no longer drop after HEAD moves (old journals fall back to the current HEAD; the closed mission's own acceptance rows still follow HEAD). `/deck`, the panel and the tools share one cwd-resolution path (session projection / header first since v0.10.1). The ledger is deliberately not projected into the session log yet — DSH does not let plugins append new event types, and `appendPluginRecord` is reserved for DSH's experimental packages — so the journal remains the only ledger.

## Where Tower is deeper

- Worktree isolation, review rounds (up to 5 per reviewer), commit-bound verdicts with `tip-moved`, a read-only preflight with 40 stable blocker codes, two-phase `--no-ff` merge, red-proof A/B tests, human acceptance through `userQuestions`, a shape registry (build / survey / artifact), state lock + CAS + recovery reconciles.
- **Branch/tip review stays with Tower.** `mission_review` is a read-only judgement of the card, not a branch review; if the task is "make this branch land safely", Tower is the right tool and Mission Deck should not be asked to do it.

## Verdict

Not replacements. Overlap stops at "evidence + completion check". For a general, low-ceremony session (docs, research, mixed work, a single feature) Mission Deck is lighter and easier to live with; for multi-agent code delivery with branches and reviews, Tower is stronger. You can run both: Mission Deck only records and never blocks another plugin's tools — its plan is a record, not an approval gate — except that its own `delivered` needs verifiable evidence, so non-git work closes `partial` / `abandoned`.

## What Mission Deck borrowed (and what is still on the list)

Adopted already:

- evidence kinds separated from self-report, commit-fingerprint stale detection, refusal to close `delivered` without coverage, typed outcome (`delivered` / `partial` / `abandoned`), explicit history, a read-only view (`history` / `uncovered` list instead of a dump);
- in 0.2.1: **stable error codes + next action** (`[mission:<CODE>] … next: …`, e.g. `UNMET_ACCEPTANCE` with the uncovered ids) and **tip verification** (`git rev-parse --verify <tip>^{commit}`, normalized to the full sha; a non-commit is refused with `TIP_NOT_COMMIT`);
- in 0.4: **human acceptance** (fixed `userQuestions` option; no tool argument can fake it);
- in 0.6: an **independent reviewer subagent** (`mission_review` / `mission_verdict`) and the `review: required` check — a single read-only reviewer for the card, not a multi-round branch review;
- in 0.7: **automatic HEAD binding + `unverifiable` evidence** (no verifiable fingerprint never covers; `file` refs are checked), **review-session binding** (a late or superseded reviewer cannot overwrite a newer verdict; a new review clears the old mapping), **close checks mirrored in `canClose`**, and **UI noise reduction** (no auto-open tab, strip only in progress, compact chat summaries);
- in 0.8: **plan carried through resume**, **close-time frozen coverage for `history` / `/deck list`**, **one cwd-resolution path**, and **delegating plan approval to DSH plan mode** instead of keeping a second approval mechanism; the ledger projection stays deferred (the journal is the only ledger) until real usage data justifies it.
- in 0.10: **one live card plus summary views** (read-only chat snapshot, floating "Current mission" summary, three entry points straight to the sidebar), the **coverage ring / evidence composition bar**, **linked acceptance and evidence filters with back-reference**, **next-step guidance**, and **copy ref plus opening file evidence from the sidebar**.

Still worth borrowing next:

1. **Shape registry** if mission kinds appear later (`build` / `survey` / `artifact`), so the state machine is per-kind instead of `if (kind === …)`.
2. **Ledger projection or deeper evidence verifiability** only if real usage data shows the journal-only ledger is a real limitation; no new approval gates.

Deliberately not borrowed: worktrees, merge gating, branch review rounds, plan approval (DSH plan mode owns it), 23 tools, session takeover. Those are Tower's job; duplicating them is how a light plugin becomes a heavy one.
