# Mission Deck vs. Tower (and the neighbours)

If you have `dsh-tower` installed locally, the two overlap at exactly one idea — *a task is not done until it has evidence* — and differ everywhere else. Short version: **Tower is a control tower for git missions; Mission Deck is a receipt book for any session.**

## What overlaps

| Idea | Tower | Mission Deck |
|---|---|---|
| A mission with frozen scope | yes (plan fields, shape registry) | yes (goal + 1–12 acceptance criteria) |
| Evidence before completion | `tower_verify` receipts, red proof, review verdict | `mission_evidence` receipts; measured kinds bind HEAD, `stale` / `unverifiable` detection |
| A gate on "delivered" | merge gate (40 blocker codes) + review required | `mission_close(delivered)` refused unless every criterion is covered by fresh measured evidence and the `gate` / `review` / `acceptance` policies pass |
| Durable state | `.git/dsh-tower/state.json` (schema v5) | `~/.dsh/mission-deck/<session>-<hash>.jsonl` |
| View of progress | `tower_inspect` + MISSIONS.md + optional UI bundle | chat card + right-sidebar panel + `/deck status` + mission strip |

If you only look at "mission + evidence + gate", they look similar. The scope below is where they diverge.

## What Mission Deck does differently

- **Git is optional to run and required to deliver.** Tower is about code: worktrees, branch tips, merges. Mission Deck can track a doc, a research brief, an ops task or a code change; git is what makes evidence verifiable. In a git repository measured evidence is bound to HEAD automatically (or `stale` once HEAD moves); a record with no verifiable fingerprint, or any measured record in a non-git workspace, is `unverifiable` and never covers, so a non-git mission closes `partial` / `abandoned` instead of `delivered`.
- **One path, seven tools.** No mode to enter, no preset, no 23-tool surface: four core tools (`mission_start`, `mission_plan`, `mission_evidence`, `mission_status`), `mission_close`, and the reviewer pair `mission_review` / `mission_verdict` (`mission_verdict` is reviewer-only). `/deck status` and the sidebar panel read the same journal the tools write.
- **It does not orchestrate.** No `tower_spawn`, no worktree, no review loop, no merge, no session takeover. `mission_review` starts one read-only reviewer subagent through the Host's `subagents` service to judge the card; the brief asks it to read only and answer only through `mission_verdict`, but there is no platform-level tool whitelist. You can still use subagents, workflow, swarm or Tower — the card only records what was delivered.
- **It nudges instead of gating the session.** One short standing system-prompt section tells the model when to freeze, submit a plan, record evidence (and that git evidence binds to HEAD), request a review, check and close. Tower instead takes over the session (denies `subagent`, `workflow`, `goal`, `todo_write`, clears plan mode) once you run `/tower`.
- **Read-only surface with user-only decisions.** The panel and the read paths of `/deck` never mutate anything; the only writes are the session's own journal, the archive cards and reviewer mappings under the journal directory (`0600`), plus the user-owned `/deck approve|reject|resume` decisions.
- **Quieter UI (v0.7).** Bookkeeping calls (`mission_start`, `mission_evidence`, `mission_plan`, `mission_review`) render a compact chat summary; only `mission_status` and `mission_close` show the full card. The strip above the composer appears only while a mission is open and never opens the sidebar tab by itself; the panel stays read-only and polls every 2.5 s while visible.
- **Evidence you can check (v0.7).** Explicit `tip`s are verified as real commits; `file` refs must exist; missing fingerprints are `unverifiable` instead of silently fresh; `note` remains a self-report and never counts. `review: required` needs a fresh `pass` for the current evidence digest, and a late or superseded reviewer cannot overwrite a newer verdict.

## Where Tower is deeper

- Worktree isolation, review rounds (up to 5 per reviewer), commit-bound verdicts with `tip-moved`, a read-only preflight with 40 stable blocker codes, two-phase `--no-ff` merge, red-proof A/B tests, human acceptance through `userQuestions`, a shape registry (build / survey / artifact), state lock + CAS + recovery reconciles.
- If your task is "make this branch land safely", Tower is the right tool and Mission Deck should not be asked to do it.

## Verdict

Not replacements. Overlap stops at "evidence + completion gate". For a general, low-ceremony session (docs, research, mixed work, a single feature) Mission Deck is lighter and easier to live with; for multi-agent code delivery with branches and reviews, Tower is stronger. You can run both: Mission Deck only records, it never blocks another plugin's tools — except that its own `delivered` needs verifiable evidence, so non-git work closes `partial` / `abandoned`.

## What Mission Deck borrowed (and what is still on the list)

Adopted already:

- evidence kinds separated from self-report, commit-fingerprint stale detection, refusal to close `delivered` without coverage, typed outcome (`delivered` / `partial` / `abandoned`), explicit history, a read-only view (`history` / `uncovered` list instead of a dump);
- in 0.2.1: **stable error codes + next action** (`[mission:<CODE>] … next: …`, e.g. `UNMET_ACCEPTANCE` with the uncovered ids) and **tip verification** (`git rev-parse --verify <tip>^{commit}`, normalized to the full sha; a non-commit is refused with `TIP_NOT_COMMIT`);
- in 0.4: **human acceptance** (fixed `userQuestions` option; no tool argument can fake it);
- in 0.6: an **independent reviewer subagent** (`mission_review` / `mission_verdict`) and the `review: required` gate — a single read-only reviewer for the card, not a multi-round branch review;
- in 0.7: **automatic HEAD binding + `unverifiable` evidence** (no verifiable fingerprint never covers; `file` refs are checked), **review-session binding** (a late or superseded reviewer cannot overwrite a newer verdict; a new review clears the old mapping), **close gates mirrored in `canClose`**, and **UI noise reduction** (no auto-open tab, strip only in progress, compact chat summaries).

Still worth borrowing next:

1. **Shape registry** if mission kinds appear later (`build` / `survey` / `artifact`), so the state machine is per-kind instead of `if (kind === …)`.

Deliberately not borrowed: worktrees, merge gating, branch review rounds, 23 tools, session takeover. Those are Tower's job; duplicating them is how a light plugin becomes a heavy one.
