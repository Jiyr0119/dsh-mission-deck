# Mission Deck — design notes (v0.7)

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
- `/deck` is a thin layer on the same journal: `status`, `list`, `export`, `plan`, `cards` and `help` read; `approve`, `reject` and `resume` append to the journal (they are user-only actions, not tools). Every subcommand that touches the journal runs under the same in-process per-session lock the tools use (`withLock(store.fileFor(sessionId))`), and HEAD comes from the calling session's working directory (`cwdOf(sessionId)`, falling back to `process.cwd()` only when the platform cannot name one).
- The panel reads through the plugin's own Typert Remote namespace `jiyr0119MissionDeck`: `snapshot(sessionId)` returns the card JSON, `team(sessionId)` returns the read-only neighbours. `sessionId` is authorized per session by the gateway, the service never enumerates sessions and never accepts a path. Both the panel and `/deck` pass the live close policy into `snapshotOf`, so `canClose` and the status labels agree with `mission_close`.

## States and vocabulary

| Condition | Label |
|---|---|
| open, not fully covered | In progress (进行中) |
| open, fully covered | Ready to close (待确认交付) |
| closed, outcome=delivered | Delivered (已交付) |
| closed, outcome=partial | Partially delivered (部分交付) |
| closed, outcome=abandoned | Abandoned (已放弃) |

`mission_close(delivered)` requires every criterion to be covered by fresh measured evidence plus the configured gates; otherwise the tool refuses and lists the gaps. `partial` / `abandoned` need no coverage, but a `summary` is recommended. "Ready to close" reflects coverage only; the snapshot's `canClose` also folds in the gates and can still be `false` there (unapproved plan, missing/stale/objected review, or `acceptance: user`).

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

## Plan approval (`gate: user`, v0.4)

- `mission_plan(steps[], basis)`: submit 1–12 ordered steps; `basis` must be a substring of the frozen goal (case/whitespace-normalized) or it fails with `BASIS_NOT_IN_GOAL`.
- `gate: off` (default): the plan is recorded (`recorded`) and blocks nothing.
- `gate: user`: the plan starts `pending`; `mission_evidence` and `mission_close(delivered)` fail with `PLAN_NOT_APPROVED` until the user approves.
- Only the user can approve or reject, through commands: `/deck approve [planId]`, `/deck reject [planId]`. There is no approve tool, so the model cannot approve its own plan.
- A pending or rejected plan can be resubmitted (planId increments); an approved plan is locked (`PLAN_LOCKED`).
- `canClose` is `false` while `gate: user` and the current plan is not `approved`.

## Human acceptance (`acceptance: user`, v0.4)

- After coverage and the other gates pass, `mission_close(delivered)` asks through `ctx.userQuestions.ask` with two fixed options: 「接受交付 · Accept delivery」 and 「暂不接受 · Keep open」. Only the exact accept label with no custom text records acceptance.
- The closed event stores `acceptedBy: user` and a digest of the accepted evidence; if the card changes while waiting, the close fails with `STATE_CHANGED`.
- Failure codes: `ACCEPTANCE_UNAVAILABLE` (no userQuestions service), `ACCEPTANCE_CANCELLED` (question cancelled), `ACCEPTANCE_REJECTED` (the other option or custom text). `partial` / `abandoned` never prompt.
- Default `auto`: no prompt, `acceptedBy: auto`.
- `canClose` is always `false` on the card when `acceptance: user`: the card cannot pre-confirm a prompt that still has to happen at close time. `mission_close(delivered)` still asks the user.

## Cross-session archive and resume (v0.5)

- Closing a mission (any outcome) writes `cards/<missionId>.md` (the `formatMarkdown` output) beside the journal and updates `cards/index.json` (at most 100 rows, newest first, atomic write, `0700`/`0600`); a failure only logs a warning and never fails the close.
- `/deck cards` lists the archive; `/deck resume [<id>|last]` creates a new mission in the current conversation: goal and acceptance criteria copied verbatim, `resumedFrom` records the origin, and **evidence starts fresh** (old receipts do not migrate); `last` prefers a card from the same working directory, using the calling session's directory.
- Model entry: `mission_start({ resumeFrom: '<id>' | 'last' })`. The tool schema exposes the choice explicitly (`oneOf`: `goal` + `acceptance` or `resumeFrom`; `additionalProperties: false`); an unknown card is refused with `CARD_NOT_FOUND`.
- Snapshot, chat card, text card and Markdown export all show `resumedFrom` (the card renders a "resumed from" row).

## Reviewer subagent (`review: required`, v0.6; hardened in v0.7)

- `mission_review()`: requires every criterion to be covered by fresh measured evidence; if a fresh `pass` verdict for the current digest already exists, it returns the snapshot without starting another reviewer. Otherwise it starts **one** reviewer subagent through `subagents.startActivation` (provider `reviewProvider`, default `spawn`) with a fixed read-only brief (goal, acceptance, evidence, "call only `mission_verdict`"); after the new reviewer starts, it clears the previous reviewer's mapping (a new round supersedes the old one; if starting fails, the old mapping stays usable), writes the mapping `reviews/<reviewerSessionId>.json` (`coordinatorSessionId`, `missionId`, `digest`, `requestedAt`; `0600`, atomic), and records `mission/review-requested` with the reviewer session and the evidence digest.
- `mission_verdict(verdict, basis, reason?, fix?)`: only the mapped reviewer session may call it. Under the coordinator journal lock it re-reads the mapping and requires: the mapping still exists with the same coordinator and mission; the mission's active review request names this reviewer; the mapping digest equals the active review digest; and a freshly recomputed snapshot digest still equals it. `basis` must quote the goal verbatim; `object` requires `reason` + `fix`. The verdict is appended with `reviewerSessionId` and `digest`, then the mapping is cleared. A superseded or late reviewer gets `NO_REVIEW_REQUEST` (mapping cleared, or the active review names someone else) or `REVIEW_STALE` (the card moved). The digest is a 16-hex sha256 over acceptance rows (`id`, `covered`, `expired`) and evidence rows (`id`, `ref`, `tip`, `stale`, `self`), so any evidence or coverage change invalidates a pending verdict.
- Replay only accepts a `mission/verdict` event when its `reviewerSessionId` and `digest` match the mission's active review request; an old verdict that arrives late or is replayed is ignored instead of overwriting the newer round.
- Gate `review: required`: `mission_close(delivered)` needs a fresh `pass` for the current digest. `REVIEW_REQUIRED` (none), `REVIEW_STALE` (evidence changed), `REVIEW_OBJECTED` (objection), `REVIEW_UNAVAILABLE` (no channel / could not start the reviewer). `canClose` is `false` unless a fresh `pass` exists for the current digest.
- Card / text card / export show the review state (requested / passed / objected + fresh flag). `review: off` by default; `mission_review` can still be run on demand.

## UI and noise reduction (v0.7)

- **Chat cards.** `mission_status` and `mission_close` render the full card (acceptance rows, evidence, plan, review, acceptance, history). `mission_start`, `mission_evidence`, `mission_plan` and `mission_review` render a compact one-line summary instead: status chip, truncated goal, `covered/total`, evidence count, and an amber unverifiable count only when `counts.unverifiable > 0`. Acceptance text, evidence refs, plan steps, review block and history stay out of the compact row. `mission_verdict` is reviewer-only and has no chat card.
- **Chat full card.** Acceptance rows use `✓ / ! / ~ / ? / ○` (covered / expired / self-report / unverifiable / no evidence); evidence rows show kind, ref, tip and a meta label (`stale` / "Unverifiable" / `self-report`); the counts line includes the unverifiable count; stale and unverifiable rows get the amber highlight. English labels: "Unverifiable". The same full card is used inside the sidebar panel.
- **Text card and Markdown export.** `/deck status` prints `?` + `未绑定指纹（不可验证）`, evidence flag `[不可验证]` and a `不可验证` count; the Markdown export uses `❓ 不可验证` and the evidence state `不可验证`.
- **Mission strip** (`conversation.input.dock`, order 11): shown only while the conversation has an open mission — a delivered-but-not-closed mission still shows as "Ready to close", while no mission, an empty snapshot or a closed mission hides it (including when a read falls back to the latest closed mission). It polls every 3 s while mounted (first read immediately, skipped while the document is hidden; a failed read keeps the previous snapshot). After close it disappears on the next poll (within about 3 s). It **never opens the sidebar tab by itself**: only the "Open card" button calls `openTab` (silently ignored if the sidebar is unavailable). First mission = strip only.
- **Panel:** still 2.5 s, hidden pauses polling, latest request wins, a failed poll keeps the previous card and shows an inline retry; `aria-live` status region.

## Compatibility matrix and `scripts/compat.mjs` (v0.7)

- `@deepseek-ai/dsh-typert-protocol` is the only platform devDependency the matrix moves; `@deepseek-ai/cordis` keeps its declared peer/dev range and is not guessed at.
- `node scripts/compat.mjs --probe next alpha`: asks the npm registry for the package's `dist-tags` and `versions` (abbreviated metadata, with a full-metadata fallback), prints `next=true|false` / `alpha=true|false`, and appends the same lines to `$GITHUB_OUTPUT` when set. A missing tag, a non-semver target, or a tag whose version is not published is `false` plus a `::notice::` naming the reason; an unreachable registry, a 5xx/429 after retry, or malformed JSON exits non-zero (the workflow's "unexpected error is a failure").
- `node scripts/compat.mjs --dsh <version|next|alpha>`: rewrites the platform devDependency in `package.json`. Dist-tags are resolved through the registry to a concrete version and must be published; exact versions need no network and are written as given. With an exact version, the pinned leg in `.github/workflows/compat.yml` (job name, `--dsh` argument, `# pinned-dsh:` comment) is synced to the same version; a tag target leaves the pinned leg untouched.
- `--dry-run` reports planned changes without touching `package.json`, `compat.yml` or `$GITHUB_OUTPUT`; `--registry <url>` / `$npm_config_registry` override the registry; `--timeout <ms>` sets the per-request timeout; `--help` prints usage. The workflow pins `0.3.0-rc.4` (job `dsh pinned (0.3.0-rc.4)` and its `--dsh 0.3.0-rc.4` argument), matching the committed devDependency.

## System prompt

`ctx.systemPrompt.section({ name: 'mission-deck:usage', order: 16000 })`, once per session (not per step): freeze acceptance before a multi-step task; submit a plan when needed (with `gate: user`, wait for `/deck approve`); record evidence per verifiable step (test/file/commit/review are measured, note is not; a git repo binds HEAD automatically, no fingerprint does not cover, HEAD moving marks evidence stale); request a review when needed (`review: required` needs a fresh pass); check `mission_status` before claiming completion; close with an honest outcome (`delivered` needs full coverage and the gates; `acceptance: user` also needs the user; otherwise `partial` / `abandoned` with a summary). A question answerable in one line needs no mission. The nudge is kept short on purpose; no character count is promised in the docs.

## Security

- Directory `0700`, file `0600`; every append tightens an existing file too.
- Session ids keep only `[A-Za-z0-9._-]` plus a 12-char sha256 suffix, so sanitization cannot collide or traverse.
- The panel Remote's parameters are `sessionId`, authorized per session by the gateway; the service never enumerates sessions and takes no path.
- `/deck` is read-only except `approve` / `reject` / `resume`. Tools append only to journals: their own conversation's, except that a reviewer's verdict lands in the coordinator's journal through the reviewer mapping. Archive cards and reviewer mappings live under the same journal directory with `0600`.
- In-process per-file serialization (`withLock`) covers read-check-append across the tools and `/deck`, so two open missions or duplicate evidence ids cannot be created by racing calls; reviewer verdict verification re-reads the mapping inside the lock; replay refuses verdicts that do not match the active review request.
- The plugin makes no network calls of its own; `mission_review` starts the reviewer through the Host's `subagents` service. The reviewer inherits the caller's tools — the read-only ask is in the brief, not a platform whitelist.

## Known limits

- The reviewer child inherits the caller's tool set (the brief says read-only, but there is no platform-level tool whitelist); its session id authorizes `mission_verdict` only through the mapping file, bound to the active review request.
- `mission_review` starts one reviewer per call; a new call supersedes the previous reviewer (its mapping is cleared, and a late verdict is refused or ignored). There is no separate cancel; an approved fresh `pass` for the current digest short-circuits a new review.
- Resume copies only the goal and acceptance criteria; evidence, plan, review and history start over. Cards are addressed by mission id, not searched by keyword.
- The archive keeps the newest 100 index rows; Markdown card files are not pruned automatically.
- The team snapshot is display-only and never feeds the `delivered` decision; swarm member running/waiting comes from the board's own `state`, not live activity; the context budget depends on dsh-context's `contextTimeline` and a cold (not live) session hides the line; Tower shows only the latest review per mission (by round) and no merge/release actions.
- Evidence coverage needs a known HEAD: in a non-git working directory (or when the session directory is unavailable and the Host cwd is not a git repo) measured evidence is unverifiable and `delivered` is unreachable; close `partial` / `abandoned`. A model can omit `tip`, but the record is then auto-bound in a git repo (or unverifiable outside one) — omitting no longer bypasses coverage.
- Explicit `tip` is verified only where git can answer: in a git repo a non-commit is `TIP_NOT_COMMIT`; outside a repo the tip is stored as given but is unverifiable. Verification runs `git rev-parse --verify <tip>^{commit}`, so a branch, tag or other commit-ish is accepted and normalized to the full sha.
- The plan gate and human acceptance are settings (off by default). With them on, a non-interactive session cannot close as `delivered` (it fails on `ACCEPTANCE_UNAVAILABLE` or waits for approval); use `partial` / `abandoned` there. With `review: required` and no reviewer channel, `mission_review` fails with `REVIEW_UNAVAILABLE`.
- `/deck` text output is Chinese only; the chat card and panel are localized (zh/en).
- Tools do not force the model to call them; the standing nudge is the only pressure, and no strip/panel/card appears until a mission exists.
- The card shows at most the last 6 evidence rows; the full record stays in the journal and `/deck status`.
- `/deck` text output and `mission_status` text derive HEAD from the session working directory, falling back to the Host cwd only when the platform cannot name one.
- Closed missions re-compute coverage in `history` / `/deck list` against the **current HEAD**, which can be lower than the close-time coverage stored in the archived card (the archive is a close-time snapshot). That known difference is left for v0.8.
- Tools resolve the session directory with `workingDirectory.ensure`, while `/deck` and the panel use `workingDirectory.get`; if a session directory disappears at runtime and the platform repairs only one side, the two can disagree (a rare edge).

---

<!-- family-links:start -->
**More DSH plugins by @jiyr0119:** [Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [Git Review](https://github.com/Jiyr0119/dsh-git-review) · [Service Console](https://github.com/Jiyr0119/dsh-service-console) · [Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [Plugin Starter](https://github.com/Jiyr0119/dsh-plugin-starter)
<!-- family-links:end -->
