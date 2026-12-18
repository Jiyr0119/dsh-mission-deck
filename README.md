# Mission Deck

> A session-level mission card for DeepSeek Harness: freeze acceptance criteria up front, record one receipt per delivery, mark evidence stale when HEAD moves.

The most expensive sentence in an agent session is "it's done". Mission Deck does not judge the work; it keeps the contract:

1. **Freeze** — the goal (quoted from the user) and 1–12 acceptance criteria are written down and cannot be amended afterwards;
2. **Receipts** — every delivery records one evidence row; measured kinds (`test`, `file`, `commit`, `review`) are shown separately from self-reports (`note`), and a fingerprint that no longer matches HEAD marks the row `stale`;
3. **Read back** — `/deck status` or `mission_status` replays the card from the journal, so a broken conversation does not lose the contract.

## Install

```sh
dsh plugin --profile desktop add @jiyr0119/dsh-mission-deck
```

or paste this repository in **Plugins → Add plugin**, then restart DSH.

## Tools

| Tool | What it does |
|---|---|
| `mission_start(goal, acceptance[])` | Opens a mission and freezes 1–12 criteria |
| `mission_evidence(kind, ref, tip?, note?, acceptance?)` | Records one receipt; `note` is never proof |
| `mission_status()` | Returns the card as JSON, rendered as a card in chat |

`/deck status` prints the same card as text. Starting a mission is a tool call, not a command: say what you want delivered and the model calls `mission_start`.

## Boundaries

- Read-only ledger: no session mutation, no workspace writes, no network;
- No orchestration: it does not spawn agents, merge code or create worktrees (that is swarm / tower territory);
- Not a replacement for `goal` / `todo`: goal decides whether to keep running, todo decides the next step, Mission Deck only records delivery and proof;
- The JSONL journal (`~/.dsh/mission-deck/*.jsonl`, mode `0600`) is a cache; the session log remains the source of truth.

## Roadmap

- v0.1 (current): three tools, `/deck status`, in-chat card;
- v0.2: right-sidebar task list, manual stale review, Markdown export;
- v0.3: optional plan gate (`mission_plan` / `mission_verdict`, off by default);
- v0.4: read-only adapters that fold swarm / tower / context state into the same card.

## License

MIT
