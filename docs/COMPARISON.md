# Mission Deck vs. Tower (and the neighbours)

You already run `dsh-tower` (v2.12.0) locally. The two overlap at exactly one idea — *a task is not done until it has evidence* — and differ everywhere else. Short version: **Tower is a control tower for git missions; Mission Deck is a receipt book for any session.**

## What overlaps

| Idea | Tower | Mission Deck |
|---|---|---|
| A mission with frozen scope | yes (plan fields, shape registry) | yes (goal + 1–12 acceptance criteria) |
| Evidence before completion | `tower_verify` receipts, red proof, review verdict | `mission_evidence` receipts, stale detection |
| A gate on "delivered" | merge gate (40 blocker codes) + review required | `mission_close(delivered)` refused unless every criterion is covered by fresh measured evidence |
| Durable state | `.git/dsh-tower/state.json` (schema v5) | `~/.dsh/mission-deck/<session>-<hash>.jsonl` |
| View of progress | `tower_inspect` + MISSIONS.md + optional UI bundle | chat card + right-sidebar panel + `/deck status` |

If you only look at "mission + evidence + gate", they look similar. The scope below is where they diverge.

## What Mission Deck does differently

- **Works without git.** Tower is about code: worktrees, branch tips, merges. Mission Deck works for a doc, a research brief, an ops task or a code change; git is only used for stale detection when it is present.
- **One path, four tools.** No mode to enter, no preset, no 23-tool surface. `/deck status` and the sidebar panel read the same journal the tools write.
- **It does not orchestrate.** No `tower_spawn`, no worktree, no review loop, no merge. You can still use subagents, workflow, swarm or Tower — the card only records what was delivered.
- **It nudges instead of gating the session.** One ~190-character system-prompt section tells the model when to freeze, record, check and close. Tower instead takes over the session (denies `subagent`, `workflow`, `goal`, `todo_write`, clears plan mode) once you run `/tower`.
- **Read-only surface.** Panel and `/deck` never mutate anything; only the session's own journal is appended (`0600`).

## Where Tower is deeper

- Worktree isolation, review rounds (up to 5 per reviewer), commit-bound verdicts with `tip-moved`, a read-only preflight with 40 stable blocker codes, two-phase `--no-ff` merge, red-proof A/B tests, human acceptance through `userQuestions`, a shape registry (build / survey / artifact), state lock + CAS + recovery reconciles.
- If your task is "make this branch land safely", Tower is the right tool and Mission Deck should not be asked to do it.

## Verdict

Not replacements. Overlap stops at "evidence + completion gate". For a general, low-ceremony session (docs, research, mixed work, a single feature) Mission Deck is lighter and easier to live with; for multi-agent code delivery with branches and reviews, Tower is stronger. You can run both: Mission Deck only records, it never blocks another plugin's tools.

## What Mission Deck borrowed (and what is still on the list)

Adopted already: evidence kinds separated from self-report, commit-fingerprint stale detection, refusal to close `delivered` without coverage, typed outcome (`delivered` / `partial` / `abandoned`), explicit history, a read-only view (`history` / `uncovered` list instead of a dump).

Worth borrowing next (small, no dependencies):

1. **Stable error codes + next action** on refusal (Tower uses `[tower:<code>] … next: …`). e.g. `mission/unmet-acceptance` with the uncovered ids; an agent can branch on the code.
2. **Verify the tip, not just prefix-match it**: `git rev-parse --verify <tip>^{commit}` so a random hex string cannot pass as a commit, and evidence without a tip can be flagged "unverifiable" rather than silently fresh.
3. **Human acceptance** for `delivered` when the user asked to approve it (Tower does this through `userQuestions.ask` with a fixed option).
4. **Shape registry** if mission kinds appear later (`build` / `survey` / `artifact`), so the state machine is per-kind instead of `if (kind === …)`.

Deliberately not borrowed: worktrees, merge gating, review rounds, 23 tools, session takeover. Those are Tower's job; duplicating them is how a light plugin becomes a heavy one.
