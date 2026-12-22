# Changelog

## 0.2.0 — 2026-12-22

### Added

- `mission_close(outcome, summary?)`: closes the open mission. `delivered` is refused unless every acceptance criterion is covered by fresh measured evidence; `partial` / `abandoned` carry a summary instead.
- Mission history: a conversation may close a mission and open the next; closed missions travel under `history` on the card and in `/deck list`.
- `/deck list` and `/deck export` (Markdown card for PR bodies / handoff notes).
- Right-sidebar **任务 / Missions** panel: a keyed `sidebar.right.pane.tab` entry bound to the current session, reading the card through the plugin's own Typert Remote namespace `mission` (`snapshot(sessionId)`); polls every 2.5 s, keeps the last good card on a failed read.
- Standing usage instruction registered through `systemPrompt.section` so the model actually calls the tools: start before multi-step work, record evidence as it lands, check `mission_status` before claiming completion, close with an honest outcome.
- Closed-mission rendering on the chat card: outcome pill, closing summary, history footer.

### Changed

- Journal events carry `missionId`; closing is a `mission/closed` event. v0.1 journals stay readable (events without `missionId` attach to the mission open at that point).
- Snapshot grows `closed`, `outcome`, `summary`, `history` (all optional for old readers).
- `mission_start` now refuses only while a mission is open, instead of once ever per conversation.

### Fixed

- Volatile settings (`dataDir`) are read through the field getter; the earlier `typeof === 'string'` check silently fell back to the default directory.

### Files touching the platform

- Adds `@deepseek-ai/dsh-typert-protocol` (dev) for the `@Remote` service; adds `@deepseek-ai/dsh-client-ui-sidebar-right` and `@deepseek-ai/dsh-client-ui-renderer` to `dsh.client.inject`.

## 0.1.0 — 2026-12-18

- Initial release: `mission_start`, `mission_evidence`, `mission_status`; `/deck status`; chat card; JSONL journal at `<DSH_HOME>/mission-deck/` (mode `0600`), stale detection against `git rev-parse --short HEAD`; 31 tests, built-artifact smoke test.
