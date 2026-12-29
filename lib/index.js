import z from "@deepseek-ai/schemastery";
import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
// src/shared.ts
/** Typert Remote namespace of the Host panel service. */
const MISSION_NAMESPACE = "jiyr0119MissionDeck";
/** Longest accepted mission goal, in UTF-16 code units. */
const GOAL_MAX = 2e3;
/** Evidence kinds the Host accepts. `note` is a self-report and never counts as proof. */
const EVIDENCE_KINDS = [
	"test",
	"file",
	"commit",
	"review",
	"note"
];
/** How a mission was closed. `delivered` is only accepted when every criterion is covered. */
const OUTCOMES$1 = [
	"delivered",
	"partial",
	"abandoned"
];
/** Default policy: automatic acceptance, no reviewer requirement. */
const DEFAULT_CLOSE_POLICY = {
	acceptance: "auto",
	review: "off"
};
/**
* Allocate a mission id.
* @param at - millisecond clock used in the readable prefix.
* @returns `m-<clock36>-<2 random chars>`.
*/
function newMissionId(at = Date.now()) {
	return `m-${at.toString(36)}-${Math.floor(Math.random() * 1296).toString(36).padStart(2, "0")}`;
}
/** A snapshot of an empty conversation: no mission was ever started here. */
function emptySnapshot() {
	return {
		v: 1,
		empty: true,
		id: "",
		goal: "",
		status: "active",
		closed: false,
		outcome: null,
		summary: null,
		createdAt: "",
		updatedAt: "",
		acceptance: [],
		evidence: [],
		history: [],
		canClose: false,
		uncovered: [],
		plan: null,
		acceptedBy: null,
		resumedFrom: null,
		review: null,
		closePolicy: DEFAULT_CLOSE_POLICY,
		counts: {
			evidence: 0,
			measured: 0,
			self: 0,
			stale: 0,
			unverifiable: 0
		}
	};
}
/** The JSON string a tool returns; the card parses the same text. */
function encodeSnapshot(snapshot) {
	return JSON.stringify(snapshot);
}
/** Human label for one outcome or open state. */
/** Human label for the card state, shared by the text card, the list and tests. */
function outcomeLabel(snapshot) {
	if (!snapshot.closed) return snapshot.status === "delivered" ? "待确认交付" : "进行中";
	return snapshot.outcome === "delivered" ? "已交付" : snapshot.outcome === "partial" ? "部分交付" : "已放弃";
}
/** Text card used by `/deck status` and by hosts without the client card. */
function formatCard(snapshot) {
	if (snapshot.empty === true) return "这个会话还没有任务。直接说要交付什么，模型会调用 mission_start 开一个。";
	const lines = [];
	lines.push(`任务 ${snapshot.id}`);
	lines.push(`状态  ${outcomeLabel(snapshot)}${snapshot.closed && snapshot.summary !== null ? ` — ${snapshot.summary}` : ""}`);
	lines.push(`目标  ${snapshot.goal}`);
	if (snapshot.resumedFrom !== null) lines.push(`续接  来自 ${snapshot.resumedFrom}`);
	if (snapshot.plan !== null) {
		const planLabel = snapshot.plan.status === "approved" ? "已批准（旧日志）" : snapshot.plan.status === "rejected" ? "已驳回（旧日志）" : snapshot.plan.status === "pending" ? "待批准（旧日志）" : "已记录";
		lines.push(`计划  #${snapshot.plan.planId} · ${planLabel} · ${snapshot.plan.steps.length} 步`);
	}
	if (snapshot.closed && snapshot.acceptedBy !== null) lines.push(`接受  ${snapshot.acceptedBy === "user" ? "用户确认" : "自动"}`);
	if (snapshot.review !== null) {
		const reviewLabel = snapshot.review.status === "requested" ? "待复核" : snapshot.review.status === "passed" ? "复核通过" : "复核有异议";
		lines.push(`复核  ${reviewLabel}${snapshot.review.fresh ? "" : "（已过期，需重新复核）"}${snapshot.review.reason === null ? "" : ` — ${snapshot.review.reason}`}`);
	}
	lines.push("");
	lines.push(`验收  ${snapshot.acceptance.filter((item) => item.covered).length}/${snapshot.acceptance.length}`);
	for (const item of snapshot.acceptance) {
		const mark = item.covered ? "✓" : item.expired ? "!" : item.selfOnly ? "~" : item.unverifiable ? "?" : "○";
		const tail = item.covered ? item.evidence.join(", ") : item.expired ? "证据已过期（stale）" : item.selfOnly ? "自述，无实测" : item.unverifiable ? "未绑定指纹（不可验证）" : "无证据";
		lines.push(`  ${mark} ${item.text}  [${tail}]`);
	}
	if (snapshot.evidence.length > 0) {
		lines.push("");
		lines.push(`证据  ${snapshot.counts.evidence}（实测 ${snapshot.counts.measured} / 自述 ${snapshot.counts.self} / stale ${snapshot.counts.stale} / 不可验证 ${snapshot.counts.unverifiable}）`);
		for (const record of snapshot.evidence) {
			const unverifiable = record.unverifiable || !record.self && record.tip === null;
			const flag = record.stale ? " [stale]" : unverifiable ? " [不可验证]" : record.self ? " [自述]" : "";
			const tip = record.tip === null ? "" : ` @${record.tip}`;
			lines.push(`  ${record.kind}  ${record.ref}${tip}${flag}`);
		}
	}
	if (snapshot.history.length > 0) {
		lines.push("");
		lines.push(`历史  ${snapshot.history.length} 个已关闭任务`);
		for (const item of snapshot.history) {
			const outcome = item.outcome ?? "unknown";
			lines.push(`  ${item.id}  ${outcome}  ${item.covered}/${item.total}  ${item.goal}`);
		}
	}
	return lines.join("\n");
}
/**
* Markdown export of one mission card, suitable for a PR body or a handoff note.
* @param snapshot - the card snapshot.
* @returns a self-contained Markdown document.
*/
function formatMarkdown(snapshot) {
	if (snapshot.empty === true) return "# 任务卡\n\n这个会话还没有任务。\n";
	const out = [];
	out.push(`# 任务 ${snapshot.id}`);
	out.push("");
	out.push(`**状态**：${outcomeLabel(snapshot)}`);
	out.push("");
	out.push(`**目标**：${snapshot.goal}`);
	if (snapshot.resumedFrom !== null) out.push(`**续接自**：${snapshot.resumedFrom}`);
	if (snapshot.plan !== null) out.push(`**计划**：#${snapshot.plan.planId}（${snapshot.plan.status}，${snapshot.plan.steps.length} 步）`);
	if (snapshot.closed && snapshot.acceptedBy !== null) out.push(`**接受**：${snapshot.acceptedBy === "user" ? "用户确认" : "自动"}`);
	if (snapshot.review !== null) out.push(`**复核**：${snapshot.review.status}${snapshot.review.fresh ? "" : "（stale）"}${snapshot.review.reason === null ? "" : ` — ${snapshot.review.reason}`}`);
	out.push("");
	out.push("## 验收");
	out.push("");
	out.push("| 验收 | 覆盖 | 证据 |");
	out.push("| --- | --- | --- |");
	for (const item of snapshot.acceptance) {
		const mark = item.covered ? "✅" : item.expired ? "🟠 已过期" : item.selfOnly ? "🟡 自述" : item.unverifiable ? "❓ 不可验证" : "⬜";
		out.push(`| ${item.text.replace(/\|/gu, "\\|")} | ${mark} | ${item.evidence.join(", ").replace(/\|/gu, "\\|")} |`);
	}
	if (snapshot.evidence.length > 0) {
		out.push("");
		out.push("## 证据");
		out.push("");
		out.push("| 类型 | 引用 | 指纹 | 状态 |");
		out.push("| --- | --- | --- | --- |");
		for (const record of snapshot.evidence) {
			const unverifiable = record.unverifiable || !record.self && record.tip === null;
			const state = record.stale ? "stale" : unverifiable ? "不可验证" : record.self ? "自述" : "实测";
			out.push(`| ${record.kind} | ${record.ref.replace(/\|/gu, "\\|")} | ${record.tip ?? ""} | ${state} |`);
		}
	}
	if (snapshot.summary !== null) {
		out.push("");
		out.push("## 结论");
		out.push("");
		out.push(snapshot.summary);
	}
	if (snapshot.history.length > 0) {
		out.push("");
		out.push("## 历史");
		out.push("");
		for (const item of snapshot.history) out.push(`- ${item.id} · ${item.outcome ?? "open"} · ${item.covered}/${item.total} · ${item.goal}`);
	}
	out.push("");
	return out.join("\n");
}
// src/host/store.ts
/**
* The mission journal.
*
* One append-only JSONL file per conversation root, under
* `<DSH_HOME>/mission-deck/<sanitized-session-id>.jsonl`. It is a cache in the strict
* sense: the authoritative record of what happened is the session log (every tool call
* is persisted there), so a lost or corrupt line degrades the card, never the session.
*
* Files are created `0600` and the directory `0700`, because goals and evidence
* references are user text: another local process must not be able to read them by
* default.
*
* @module @jiyr0119/dsh-mission-deck/host/store
*/
/** Directory used when the plugin setting is empty. */
function defaultJournalDir() {
	const home = process.env.DSH_HOME;
	const root = typeof home === "string" && home.trim() !== "" ? home : join(homedir(), ".dsh");
	return join(root, "mission-deck");
}
/**
* Sanitize a session id into a file name.
*
* Session ids are opaque strings; only `[A-Za-z0-9._-]` survives, and a value that
* would collapse to nothing becomes `anonymous`, so a crafted id can never escape the
* journal directory.
* @param sessionId - the calling session id.
* @returns a safe file stem.
*/
function journalStem(sessionId) {
	const safe = sessionId.replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, 80);
	const digest = createHash("sha256").update(sessionId).digest("hex").slice(0, 12);
	return `${safe === "" ? "anonymous" : safe}-${digest}`;
}
/** Append-only journal for one profile. */
var MissionStore = class {
	/** Absolute journal directory. */
	dir;
	/**
	* @param dir - absolute journal directory; defaults to {@link defaultJournalDir}.
	*/
	constructor(dir = defaultJournalDir()) {
		this.dir = dir;
	}
	/**
	* Absolute path of one conversation's journal.
	* @param sessionId - calling session id.
	* @returns `<dir>/<stem>.jsonl`.
	*/
	fileFor(sessionId) {
		return join(this.dir, `${journalStem(sessionId)}.jsonl`);
	}
	/**
	* Append one event. The write is a single `append` on a file opened `0600`, so two
	* processes appending short lines cannot interleave inside one line.
	* @param sessionId - calling session id.
	* @param event - complete event with `v`, `at` and `kind` already set.
	*/
	async append(sessionId, event) {
		await mkdir(this.dir, {
			recursive: true,
			mode: 448
		});
		try {
			await chmod(this.dir, 448);
		} catch {}
		const handle = await open(this.fileFor(sessionId), "a", 384);
		try {
			await handle.chmod(384);
			await handle.appendFile(`${JSON.stringify(event)}\n`, "utf8");
		} finally {
			await handle.close();
		}
	}
	/**
	* Read one journal. A missing file is an empty journal, not an error.
	* @param sessionId - calling session id.
	* @returns parsed events in write order plus the corrupt-line count.
	*/
	async read(sessionId) {
		let text;
		try {
			text = await readFile(this.fileFor(sessionId), "utf8");
		} catch (error) {
			if (error.code === "ENOENT") return {
				events: [],
				corrupt: 0
			};
			throw error;
		}
		const events = [];
		let corrupt = 0;
		for (const line of text.split("\n")) {
			const trimmed = line.trim();
			if (trimmed === "") continue;
			try {
				const value = JSON.parse(trimmed);
				if (typeof value !== "object" || value === null || Array.isArray(value)) {
					corrupt += 1;
					continue;
				}
				const record = value;
				if (record.v !== 1 || typeof record.kind !== "string" || typeof record.at !== "string") {
					corrupt += 1;
					continue;
				}
				events.push(record);
			} catch {
				corrupt += 1;
			}
		}
		return {
			events,
			corrupt
		};
	}
};
// src/host/mission.ts
/**
* Mission replay: journal events in, one card out.
*
* v0.2 replays every mission in the journal, because a conversation may close one
* mission and open the next. The chosen card is the open mission, or the latest closed
* one when nothing is open; earlier closed missions travel as `history`.
*
* The replay is pure (no clock, no filesystem): the caller supplies the current HEAD and
* the current time, which makes stale detection and timestamps testable. A mission's
* status is derived, never stored: it is `delivered` only when every frozen criterion is
* covered by measured, non-stale evidence.
*
* @module @jiyr0119/dsh-mission-deck/host/mission
*/
/**
* Stable digest of the evidence and acceptance state a reviewer is judging.
* @param acceptance - card acceptance rows.
* @param evidence - card evidence rows.
* @returns 16-char hex digest.
*/
function digestOfFields(acceptance, evidence) {
	return createHash("sha256").update(JSON.stringify({
		acceptance: acceptance.map((item) => [
			item.id,
			item.covered,
			item.expired
		]),
		evidence: evidence.map((item) => [
			item.id,
			item.ref,
			item.tip,
			item.stale,
			item.self
		])
	})).digest("hex").slice(0, 16);
}
/** A short git-style sha. */
const SHA = /^[0-9a-f]{7,40}$/iu;
/** Outcomes accepted from a journal; anything else is ignored. */
const OUTCOMES = [
	"delivered",
	"partial",
	"abandoned"
];
/** A close-time count from a journal, or null when missing or malformed. */
function frozenCountOf(value) {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}
/**
* Whether one evidence record is stale against the current HEAD.
*
* Only records that carry a sha-like `tip` can go stale: a file-hash or a command has
* its own lifecycle, and a `note` has no fingerprint at all.
* @param tip - the record's fingerprint, if any.
* @param head - current `git rev-parse --short HEAD`, or null outside a repository.
* @returns true when the tip is a sha and no longer equals HEAD.
*/
function isStale(tip, head) {
	if (tip === null || head === null) return false;
	if (!SHA.test(tip)) return false;
	const a = tip.toLowerCase();
	const b = head.toLowerCase();
	return !(b.startsWith(a) || a.startsWith(b));
}
/**
* Replay every mission in write order.
* @param events - parsed journal lines.
* @returns missions oldest first; empty when no `mission/started` event exists.
*/
function replayAll(events) {
	const byId = /* @__PURE__ */ new Map();
	let latestOpen = null;
	let latest = null;
	for (const event of events) {
		if (event.kind === "mission/started") {
			if (typeof event.missionId !== "string" || typeof event.goal !== "string") continue;
			if (byId.has(event.missionId)) continue;
			const raw = event.acceptance;
			const builder = {
				id: event.missionId,
				goal: event.goal,
				acceptance: Array.isArray(raw) ? raw.filter((item) => typeof item === "string" && item.trim() !== "") : [],
				evidence: [],
				createdAt: event.at,
				updatedAt: event.at,
				closed: false,
				closedAt: null,
				outcome: null,
				summary: null,
				closedCovered: null,
				closedTotal: null,
				plan: null,
				acceptedBy: null,
				resumedFrom: typeof event.resumedFrom === "string" && event.resumedFrom.trim() !== "" ? event.resumedFrom : null,
				review: null,
				verdict: null
			};
			byId.set(builder.id, builder);
			latestOpen = builder;
			latest = builder;
			continue;
		}
		let target;
		if (typeof event.missionId === "string") {
			target = byId.get(event.missionId);
			if (target === void 0) continue;
		} else target = latestOpen ?? latest ?? void 0;
		if (target === void 0) continue;
		if (event.kind === "mission/evidence") {
			if (target.closed) continue;
			const raw = event.evidence;
			if (typeof raw !== "object" || raw === null) continue;
			const record = raw;
			const kind = record.kind;
			if (typeof kind !== "string" || ![
				"test",
				"file",
				"commit",
				"review",
				"note"
			].includes(kind)) continue;
			if (typeof record.ref !== "string" || record.ref.trim() === "") continue;
			target.evidence.push({
				id: typeof record.id === "string" ? record.id : `e-${target.evidence.length + 1}`,
				kind,
				ref: record.ref,
				tip: typeof record.tip === "string" && record.tip.trim() !== "" ? record.tip.trim() : null,
				note: typeof record.note === "string" && record.note.trim() !== "" ? record.note.trim() : null,
				acceptance: Array.isArray(record.acceptance) ? record.acceptance.filter((item) => typeof item === "number" && Number.isInteger(item)) : [],
				at: event.at
			});
			target.updatedAt = event.at;
			continue;
		}
		if (event.kind === "mission/plan") {
			if (target.closed) continue;
			const planId = event.planId;
			const stepsRaw = event.steps;
			if (typeof planId !== "number" || !Number.isInteger(planId) || !Array.isArray(stepsRaw)) continue;
			const steps = [];
			for (const item of stepsRaw) {
				if (typeof item !== "object" || item === null) continue;
				const step = item;
				if (typeof step.id !== "string" || typeof step.text !== "string") continue;
				steps.push({
					id: step.id,
					text: step.text
				});
			}
			if (steps.length === 0 || typeof event.basis !== "string") continue;
			target.plan = {
				planId,
				steps,
				basis: event.basis,
				status: event.recorded === true ? "recorded" : "pending",
				submittedAt: event.at
			};
			target.updatedAt = event.at;
			continue;
		}
		if (event.kind === "mission/plan-approved" || event.kind === "mission/plan-rejected") {
			if (target.closed) continue;
			const plan = target.plan;
			if (plan === null || plan.status !== "pending" || plan.planId !== event.planId) continue;
			target.plan = {
				...plan,
				status: event.kind === "mission/plan-approved" ? "approved" : "rejected"
			};
			target.updatedAt = event.at;
			continue;
		}
		if (event.kind === "mission/review-requested") {
			if (target.closed) continue;
			if (typeof event.reviewerSessionId !== "string" || typeof event.digest !== "string") continue;
			target.review = {
				reviewerSessionId: event.reviewerSessionId,
				digest: event.digest,
				requestedAt: event.at
			};
			target.verdict = null;
			target.updatedAt = event.at;
			continue;
		}
		if (event.kind === "mission/verdict") {
			if (target.closed) continue;
			const status = event.verdict === "pass" || event.verdict === "object" ? event.verdict : null;
			if (status === null || typeof event.basis !== "string" || typeof event.digest !== "string") continue;
			if (target.review === null) continue;
			if (typeof event.reviewerSessionId !== "string" || event.reviewerSessionId !== target.review.reviewerSessionId) continue;
			if (event.digest !== target.review.digest) continue;
			target.verdict = {
				status,
				basis: event.basis,
				reason: typeof event.reason === "string" && event.reason.trim() !== "" ? event.reason.trim() : null,
				fix: typeof event.fix === "string" && event.fix.trim() !== "" ? event.fix.trim() : null,
				at: event.at,
				digest: event.digest,
				reviewerSessionId: event.reviewerSessionId
			};
			target.updatedAt = event.at;
			continue;
		}
		if (event.kind === "mission/closed") {
			if (target.closed) continue;
			target.closed = true;
			target.closedAt = event.at;
			target.updatedAt = event.at;
			const outcome = event.outcome;
			target.outcome = typeof outcome === "string" && OUTCOMES.includes(outcome) ? outcome : "partial";
			target.summary = typeof event.summary === "string" && event.summary.trim() !== "" ? event.summary.trim() : null;
			target.closedCovered = frozenCountOf(event.covered);
			target.closedTotal = frozenCountOf(event.total);
			const acceptedBy = event.acceptedBy;
			target.acceptedBy = acceptedBy === "user" || acceptedBy === "auto" ? acceptedBy : null;
			if (latestOpen === target) latestOpen = null;
		}
	}
	return [...byId.values()].map((builder) => ({ ...builder }));
}
/**
* Classify one evidence record against the current HEAD.
*
* A measured record is unverifiable when its tip is missing, is not a sha, or HEAD
* itself is unknown (non-git directory). Such a record never covers a criterion.
* @param record - journal evidence record.
* @param head - current HEAD sha, or null.
* @returns the flags shown on the card.
*/
function flagsOf(record, head) {
	const self = record.kind === "note";
	return {
		self,
		stale: !self && isStale(record.tip, head),
		unverifiable: !self && (head === null || record.tip === null || !SHA.test(record.tip))
	};
}
/**
* Project one mission's state into its card fields.
* @param state - replayed mission state.
* @param head - current HEAD sha, or null.
* @returns card fields shared by the snapshot and the history summary.
*/
function cardFields(state, head) {
	const evidence = state.evidence.map((record) => {
		const flags = flagsOf(record, head);
		return {
			id: record.id,
			kind: record.kind,
			ref: record.ref,
			tip: record.tip,
			note: record.note,
			self: flags.self,
			stale: flags.stale,
			unverifiable: flags.unverifiable,
			acceptance: [...record.acceptance],
			at: record.at
		};
	});
	const acceptance = state.acceptance.map((text, index) => {
		const id = index + 1;
		const claims = state.evidence.filter((record) => record.acceptance.includes(id));
		const flags = claims.map((record) => flagsOf(record, head));
		const measured = flags.filter((item) => !item.self);
		const covered = measured.some((item) => !item.stale && !item.unverifiable);
		return {
			id,
			text,
			covered,
			evidence: claims.map((record) => record.kind === "note" ? "自述" : record.ref),
			selfOnly: !covered && measured.length === 0 && flags.some((item) => item.self),
			expired: !covered && measured.some((item) => item.stale),
			unverifiable: !covered && measured.some((item) => item.unverifiable)
		};
	});
	const measured = evidence.filter((record) => !record.self && !record.stale && !record.unverifiable);
	const status = acceptance.every((item) => item.covered) ? "delivered" : "active";
	return {
		evidence,
		acceptance,
		covered: acceptance.filter((item) => item.covered).length,
		status,
		counts: {
			evidence: evidence.length,
			measured: measured.length,
			self: evidence.filter((record) => record.self).length,
			stale: evidence.filter((record) => record.stale).length,
			unverifiable: evidence.filter((record) => record.unverifiable).length
		}
	};
}
/**
* Project one mission into its history row.
* @param state - replayed mission state.
* @param head - current HEAD sha, or null.
* @returns the summary row. A closed mission reports the coverage frozen by its close
*   event, so moving HEAD later never rewrites history; old journals without frozen
*   counts fall back to the current calculation.
*/
function summaryOf(state, head) {
	const fields = cardFields(state, head);
	const frozenTotal = state.closed && state.closedTotal !== null && state.closedTotal === state.acceptance.length ? state.closedTotal : null;
	const frozenCovered = frozenTotal !== null && state.closedCovered !== null && state.closedCovered >= 0 && state.closedCovered <= frozenTotal ? state.closedCovered : null;
	const total = frozenTotal ?? state.acceptance.length;
	const covered = frozenCovered ?? fields.covered;
	return {
		id: state.id,
		goal: state.goal,
		outcome: state.outcome,
		closed: state.closed,
		createdAt: state.createdAt,
		closedAt: state.closedAt,
		covered,
		total
	};
}
/**
* Project replayed missions into the card snapshot.
*
* The chosen mission is the open one; when every mission is closed, the latest closed
* mission is shown. Earlier closed missions are listed in `history`.
* @param states - replayed missions, oldest first.
* @param head - current HEAD sha, or null.
* @param now - ISO-8601 timestamp used when state has no activity yet.
* @param policy - close checks in effect; defaults to `DEFAULT_CLOSE_POLICY`.
* @returns the snapshot both the tool result and the card render.
*/
function snapshotOf(states, head, now, policy = DEFAULT_CLOSE_POLICY) {
	if (states.length === 0) return {
		v: 1,
		empty: true,
		id: "",
		goal: "",
		status: "active",
		closed: false,
		outcome: null,
		summary: null,
		createdAt: "",
		updatedAt: "",
		acceptance: [],
		evidence: [],
		history: [],
		canClose: false,
		uncovered: [],
		plan: null,
		acceptedBy: null,
		resumedFrom: null,
		review: null,
		closePolicy: policy,
		counts: {
			evidence: 0,
			measured: 0,
			self: 0,
			stale: 0,
			unverifiable: 0
		}
	};
	const chosen = [...states].reverse().find((state) => !state.closed) ?? states[states.length - 1];
	const fields = cardFields(chosen, head);
	const history = states.filter((state) => state.closed && state.id !== chosen.id).map((state) => summaryOf(state, head));
	const digest = digestOfFields(fields.acceptance, fields.evidence);
	const allCovered = fields.acceptance.length > 0 && fields.acceptance.every((item) => item.covered);
	const canClose = !chosen.closed && allCovered && (policy.review !== "required" || chosen.verdict !== null && chosen.verdict.status === "pass" && chosen.verdict.digest === digest) && policy.acceptance !== "user";
	return {
		v: 1,
		id: chosen.id,
		goal: chosen.goal,
		status: fields.status,
		closed: chosen.closed,
		outcome: chosen.outcome,
		summary: chosen.summary,
		createdAt: chosen.createdAt,
		updatedAt: chosen.updatedAt === "" ? now : chosen.updatedAt,
		acceptance: fields.acceptance,
		evidence: fields.evidence,
		history,
		canClose,
		uncovered: fields.acceptance.filter((item) => !item.covered).map((item) => item.id),
		resumedFrom: chosen.resumedFrom,
		closePolicy: policy,
		review: (() => {
			if (chosen.verdict !== null) return {
				status: chosen.verdict.status === "pass" ? "passed" : "objected",
				fresh: chosen.verdict.digest === digest,
				reviewer: chosen.verdict.reviewerSessionId ?? chosen.review?.reviewerSessionId ?? null,
				at: chosen.verdict.at,
				reason: chosen.verdict.reason,
				fix: chosen.verdict.fix
			};
			if (chosen.review !== null) return {
				status: "requested",
				fresh: chosen.review.digest === digest,
				reviewer: chosen.review.reviewerSessionId,
				at: chosen.review.requestedAt,
				reason: null,
				fix: null
			};
			return null;
		})(),
		plan: chosen.plan === null ? null : {
			planId: chosen.plan.planId,
			steps: chosen.plan.steps,
			basis: chosen.plan.basis,
			status: chosen.plan.status
		},
		acceptedBy: chosen.closed ? chosen.acceptedBy : null,
		counts: fields.counts
	};
}
// src/host/config.ts
/**
* Read one settings field.
* @param field - plain value, live getter, or `undefined`.
* @param fallback - value used when the field is absent or its getter throws.
* @returns the current value.
*/
function readField(field, fallback) {
	if (field === void 0) return fallback;
	if (typeof field === "object" && field !== null && typeof field.get === "function") try {
		const value = field.get();
		return value === void 0 ? fallback : value;
	} catch {
		return fallback;
	}
	return field;
}
/** In-process serialization for index updates, keyed by directory. */
const LOCKS$1 = /* @__PURE__ */ new Map();
function withLock$1(key, run) {
	const next = (LOCKS$1.get(key) ?? Promise.resolve()).then(run, run);
	LOCKS$1.set(key, next.catch(() => void 0));
	return next;
}
/** Directory holding archived cards. */
function cardsDir(store) {
	return join(store.dir, "cards");
}
/** Path of the archive index. */
function cardsIndexFile(store) {
	return join(cardsDir(store), "index.json");
}
/** Write one file atomically with mode 0600. */
async function atomicWrite(file, text) {
	const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
	await writeFile(tmp, text, { mode: 384 });
	await chmod(tmp, 384).catch(() => void 0);
	await rename(tmp, file);
}
/** Coerce one untrusted plan row into an ArchivedPlan, or null when malformed. */
function toPlan(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
	const row = value;
	if (!Array.isArray(row.steps) || row.steps.length === 0 || typeof row.basis !== "string" || row.basis.trim() === "") return null;
	const steps = [];
	for (const item of row.steps) {
		if (typeof item !== "object" || item === null) return null;
		const step = item;
		if (typeof step.id !== "string" || typeof step.text !== "string" || step.id.trim() === "" || step.text.trim() === "") return null;
		steps.push({
			id: step.id,
			text: step.text
		});
	}
	return {
		steps,
		basis: row.basis
	};
}
/** Coerce one untrusted row into a CardEntry, or null. */
function toEntry(value) {
	if (typeof value !== "object" || value === null) return null;
	const row = value;
	if (typeof row.id !== "string" || typeof row.goal !== "string" || !Array.isArray(row.acceptance)) return null;
	return {
		id: row.id,
		goal: row.goal,
		acceptance: row.acceptance.filter((item) => typeof item === "string"),
		outcome: typeof row.outcome === "string" ? row.outcome : null,
		summary: typeof row.summary === "string" ? row.summary : null,
		closedAt: typeof row.closedAt === "string" ? row.closedAt : "",
		cwd: typeof row.cwd === "string" ? row.cwd : null,
		sessionId: typeof row.sessionId === "string" ? row.sessionId : "",
		covered: typeof row.covered === "number" ? row.covered : 0,
		total: typeof row.total === "number" ? row.total : row.acceptance.length,
		resumedFrom: typeof row.resumedFrom === "string" ? row.resumedFrom : null,
		plan: toPlan(row.plan)
	};
}
/**
* Read the archive index; a missing or corrupt index is an empty archive.
* @param store - journal store whose directory holds `cards/`.
* @returns archived cards, newest first.
*/
async function readCards(store) {
	try {
		const raw = JSON.parse(await readFile(cardsIndexFile(store), "utf8"));
		if (!Array.isArray(raw)) return [];
		const cards = [];
		for (const item of raw) {
			const entry = toEntry(item);
			if (entry !== null) cards.push(entry);
		}
		return cards;
	} catch {
		return [];
	}
}
/**
* Archive one card: write its Markdown file and prepend its row to the index.
* @param store - journal store.
* @param entry - index row.
* @param markdown - Markdown card text.
*/
async function writeCard(store, entry, markdown) {
	const dir = cardsDir(store);
	await mkdir(dir, {
		recursive: true,
		mode: 448
	});
	await chmod(dir, 448).catch(() => void 0);
	await withLock$1(dir, async () => {
		const safeId = entry.id.replace(/[^A-Za-z0-9._-]/gu, "_");
		if (safeId !== "") await atomicWrite(join(dir, `${safeId}.md`), markdown);
		const next = [entry, ...(await readCards(store)).filter((card) => card.id !== entry.id)].slice(0, 100);
		await atomicWrite(cardsIndexFile(store), `${JSON.stringify(next, null, 2)}\n`);
	});
}
/**
* Find an archived card by id, or the newest one with `last`.
* @param store - journal store.
* @param ref - mission id or `last`.
* @param cwd - current working directory; `last` prefers a card from the same directory.
* @returns the entry, or null.
*/
async function findCard(store, ref, cwd = null) {
	const cards = await readCards(store);
	if (ref === "" || ref === "last") {
		if (cwd !== null) {
			const same = cards.find((card) => card.cwd === cwd);
			if (same !== void 0) return same;
		}
		return cards[0] ?? null;
	}
	return cards.find((card) => card.id === ref) ?? null;
}
// src/host/review.ts
/**
* Reviewer session routing (v0.6).
*
* `mission_review` starts a reviewer subagent and records the mapping
* `reviewerSessionId → { coordinatorSessionId, missionId, digest }` under
* `<journal dir>/reviews/<reviewerSessionId>.json` (mode 0600, atomic). The reviewer
* calls `mission_verdict` from its own session; the tool resolves that mapping, appends
* the verdict to the coordinator's journal, and clears the mapping. A session with no
* mapping cannot record a verdict.
*
* @module @jiyr0119/dsh-mission-deck/host/review
*/
/** Directory holding pending review mappings. */
function reviewsDir(store) {
	return join(store.dir, "reviews");
}
function fileFor(store, reviewerSessionId) {
	return join(reviewsDir(store), `${reviewerSessionId.replace(/[^A-Za-z0-9._-]/gu, "_")}.json`);
}
/**
* Record one pending reviewer session.
* @param store - journal store.
* @param reviewerSessionId - child session that may call `mission_verdict`.
* @param request - mapping to persist.
*/
async function writeReviewRequest(store, reviewerSessionId, request) {
	const dir = reviewsDir(store);
	await mkdir(dir, {
		recursive: true,
		mode: 448
	});
	await chmod(dir, 448).catch(() => void 0);
	const file = fileFor(store, reviewerSessionId);
	const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
	await writeFile(tmp, `${JSON.stringify(request, null, 2)}\n`, { mode: 384 });
	await chmod(tmp, 384).catch(() => void 0);
	await rename(tmp, file);
}
/**
* Read the pending mapping for one reviewer session.
* @param store - journal store.
* @param reviewerSessionId - calling child session.
* @returns the request, or null when this session has none.
*/
async function readReviewRequest(store, reviewerSessionId) {
	try {
		const raw = JSON.parse(await readFile(fileFor(store, reviewerSessionId), "utf8"));
		if (typeof raw !== "object" || raw === null) return null;
		const row = raw;
		if (typeof row.coordinatorSessionId !== "string" || typeof row.missionId !== "string" || typeof row.digest !== "string" || typeof row.requestedAt !== "string") return null;
		return {
			coordinatorSessionId: row.coordinatorSessionId,
			missionId: row.missionId,
			digest: row.digest,
			requestedAt: row.requestedAt
		};
	} catch {
		return null;
	}
}
/**
* Clear a reviewer mapping once its verdict is recorded.
* @param store - journal store.
* @param reviewerSessionId - calling child session.
*/
async function clearReviewRequest(store, reviewerSessionId) {
	try {
		await unlink(fileFor(store, reviewerSessionId));
	} catch {}
}
// src/host/lock.ts
/**
* In-process serialization per file-like key.
*
* Tools and the `/deck` command both do read-modify-append on the same journal, so
* they must share one lock table. Process-local only: two Host processes butting the
* same profile are still unsynchronized (a known boundary, not a regression).
*
* @module @jiyr0119/dsh-mission-deck/host/lock
*/
/** In-process serialization per journal file, so read-modify-append cannot interleave. */
const LOCKS = /* @__PURE__ */ new Map();
/**
* Run one operation after every earlier operation for the same key has settled.
* @param key - absolute path or another stable identifier.
* @param run - the critical section.
* @returns the operation's result.
*/
function withLock(key, run) {
	const next = (LOCKS.get(key) ?? Promise.resolve()).then(run, run);
	LOCKS.set(key, next.catch(() => void 0));
	return next;
}
// src/host/tools.ts
/**
* The mission tools (v0.8).
*
* Deliberate limits:
* - `mission_start` freezes the goal and acceptance criteria; nothing can add a
*   criterion later, so `delivered` cannot be reached by moving the line.
* - `mission_evidence` accepts a `tip` (a commit or file fingerprint). Only a sha-like
*   tip can go stale, and `note` is always a self-report: it never covers a criterion.
* - `mission_close` refuses `delivered` while any criterion lacks fresh measured
*   evidence, so closing is a claim the ledger can check.
* - `mission_status` reads the journal only; there is no in-memory mission state to
*   drift from what was persisted.
*
* Every tool returns the snapshot as JSON, which is what the client card parses. The
* platform renders the same string in its native row when the card is not mounted.
*
* @module @jiyr0119/dsh-mission-deck/host/tools
*/
/** Tool result text is JSON; `render` turns it into one text block. */
const textOutput = {
	schema: { type: "string" },
	render: (_args, value) => [{
		type: "text",
		text: typeof value === "string" ? value : JSON.stringify(value)
	}]
};
/**
* Validate a commit tip and normalize it to a full sha.
*
* Returns null when the working directory is a git repository but the tip is not a
* commit there (the caller refuses it); returns the tip unchanged when git or a
* repository is unavailable, because nothing can be verified in that environment.
* @param tip - short or full commit sha supplied by the model.
* @param cwd - working directory to verify in.
* @returns full sha, null for an invalid tip, or the original tip.
*/
function verifyTip(tip, cwd) {
	return new Promise((resolve) => {
		execFile("git", [
			"rev-parse",
			"--verify",
			"--quiet",
			`${tip}^{commit}`
		], {
			cwd,
			timeout: 2e3,
			encoding: "utf8"
		}, (error, stdout) => {
			if (error === null) {
				const sha = stdout.trim();
				resolve(sha === "" ? null : sha);
				return;
			}
			execFile("git", ["rev-parse", "--is-inside-work-tree"], {
				cwd,
				timeout: 2e3,
				encoding: "utf8"
			}, (probeError, probeOut) => {
				resolve(probeError === null && probeOut.trim() === "true" ? null : tip);
			});
		});
	});
}
/**
* Stable error shape: `[mission:<CODE>] message next: action`.
* @param code - machine-readable error code.
* @param message - what went wrong.
* @param next - the action that fixes it.
* @returns never (throws).
*/
function fail(code, message, next) {
	throw new Error(`[mission:${code}] ${message} next: ${next}`);
}
/**
* Read `git rev-parse HEAD` best-effort.
* @param cwd - directory to run git in.
* @returns the short sha, or null when git is absent or this is not a repository.
*/
function headOf(cwd = process.cwd()) {
	return new Promise((resolve) => {
		execFile("git", ["rev-parse", "HEAD"], {
			cwd,
			timeout: 2e3,
			encoding: "utf8"
		}, (error, stdout) => {
			if (error !== null) {
				resolve(null);
				return;
			}
			const sha = stdout.trim();
			resolve(sha === "" ? null : sha);
		});
	});
}
/**
* Whether a `file` evidence reference names an existing regular file.
*
* The path is resolved against the session working directory. `path:line` and
* `path:line:col` suffixes are accepted: the reference is tried verbatim first (a
* real file may contain a colon), then with the line suffix stripped. A directory is
* not a file.
* @param ref - evidence reference as recorded.
* @param cwd - session working directory.
* @returns true when one candidate is an existing regular file.
*/
async function fileRefExists(ref, cwd) {
	const candidates = [ref];
	const stripped = ref.replace(/:\d+(?::\d+)?$/u, "");
	if (stripped !== ref) candidates.push(stripped);
	for (const candidate of candidates) {
		const path = isAbsolute(candidate) ? candidate : resolve(cwd, candidate);
		try {
			if ((await stat(path)).isFile()) return true;
		} catch {}
	}
	return false;
}
/** Read the calling session id from the platform exec object. */
function sessionOf(exec, fallback) {
	const agent = exec?.agent;
	if (typeof agent?.id === "string" && agent.id !== "") return agent.id;
	if (fallback !== void 0) return fallback();
	fail("NO_SESSION", "the calling session is unavailable; mission tools need an agent", "call the tool from a conversation");
}
/** Clamp one string argument after trimming. */
function textArg(value, field, max) {
	if (typeof value !== "string") throw new Error(`${field} must be a string`);
	const text = value.trim();
	if (text === "") throw new Error(`${field} must not be empty`);
	if (text.length > max) throw new Error(`${field} is longer than ${max} characters`);
	return text;
}
/** The open mission, or undefined when every mission is closed. */
function openMission(states) {
	return [...states].reverse().find((state) => !state.closed);
}
/**
* Build the tool set.
* @param store - journal used by every tool.
* @param config - live settings.
* @param options - test seams for HEAD, clock and session id.
* @returns the tools, in registration order.
*/
function createTools(store, config = {}, options = {}) {
	const head = options.head ?? (async (exec) => {
		let cwd = null;
		try {
			cwd = options.cwd === void 0 ? null : await options.cwd(exec);
		} catch {
			cwd = null;
		}
		return headOf(cwd ?? process.cwd());
	});
	const now = options.now ?? (() => /* @__PURE__ */ new Date());
	const maxAcceptance = () => {
		const configured = readField(config.maxAcceptance, 12);
		return Math.min(Math.max(1, Math.trunc(configured)), 12);
	};
	const acceptance = () => String(readField(config.acceptance, "auto")).trim().toLowerCase() === "user" ? "user" : "auto";
	const reviewRequired = () => String(readField(config.review, "off")).trim().toLowerCase() === "required";
	/** Close checks in effect for the card snapshot (mirrors mission_close's checks). */
	const policy = () => ({
		acceptance: acceptance(),
		review: reviewRequired() ? "required" : "off"
	});
	/** Session working directory without the process fallback; null when unavailable. */
	const cwdFrom = async (exec) => {
		try {
			return await options.cwd?.(exec) ?? null;
		} catch {
			return null;
		}
	};
	/** Session working directory, falling back to the Host process cwd. */
	const cwdOf = async (exec) => {
		return await cwdFrom(exec) ?? process.cwd();
	};
	/** Stable digest of the evidence the user is asked to accept. */
	const digestOf = (snapshot) => digestOfFields(snapshot.acceptance, snapshot.evidence);
	const append = async (sessionId, event) => {
		await store.append(sessionId, {
			v: 1,
			at: now().toISOString(),
			...event
		});
	};
	const readStates = async (sessionId) => replayAll((await store.read(sessionId)).events);
	return [
		{
			name: "mission_start",
			description: "Open a mission in this conversation: freeze the user's goal and 1-12 acceptance criteria before doing any work. The criteria cannot be added to later, so \"delivered\" cannot be reached by moving the line. Pass `resumeFrom` (an archived mission id or `last`) alone to copy the goal and criteria, and restore any archived plan, from a closed card instead; evidence starts fresh. A conversation has at most one open mission; close it with mission_close before starting the next. Call it only when the user asked for a multi-step deliverable; a one-line answer needs no mission.",
			parameters: { oneOf: [{
				type: "object",
				additionalProperties: false,
				required: ["goal", "acceptance"],
				properties: {
					goal: {
						type: "string",
						description: `The user's goal in their own words (quoted from their request), at most ${GOAL_MAX} characters.`
					},
					acceptance: {
						type: "array",
						description: `1-12 checkable criteria; each one must be provable by a command, a file change or a review.`,
						items: { type: "string" }
					}
				}
			}, {
				type: "object",
				additionalProperties: false,
				required: ["resumeFrom"],
				properties: { resumeFrom: {
					type: "string",
					description: "Resume an archived card instead of passing goal + acceptance: a mission id (m-…), or `last` for the newest archived card in this session's working directory. When set, goal and acceptance are copied from the card and evidence starts empty."
				} }
			}] },
			output: textOutput,
			async execute(args, exec) {
				const input = args ?? {};
				const sessionId = sessionOf(exec, options.sessionId);
				const resumeRef = typeof input.resumeFrom === "string" ? input.resumeFrom.trim() : "";
				let goal;
				let acceptance;
				let resumedFrom = null;
				let resumedPlan = null;
				if (resumeRef !== "") {
					const card = await findCard(store, resumeRef, await cwdFrom(exec));
					if (card === null) fail("CARD_NOT_FOUND", `no archived card matches "${resumeRef}"`, "run /deck cards to list archived missions, or omit resumeFrom to start fresh");
					goal = card.goal;
					acceptance = [...card.acceptance];
					resumedFrom = card.id;
					resumedPlan = card.plan ?? null;
				} else {
					goal = textArg(input.goal, "goal", GOAL_MAX);
					if (!Array.isArray(input.acceptance)) fail("BAD_ARGUMENT", "acceptance must be an array of strings", "pass acceptance as an array of 1-12 strings, or resumeFrom");
					acceptance = input.acceptance.map((item) => textArg(item, "acceptance item", 200));
				}
				if (acceptance.length === 0) fail("BAD_ARGUMENT", "acceptance needs at least one criterion", "freeze at least one checkable criterion");
				const limit = maxAcceptance();
				if (acceptance.length > limit) fail("TOO_MANY_ACCEPTANCE", `acceptance has ${acceptance.length} items; this profile allows at most ${limit}`, "split the task into separate missions or raise maxAcceptance");
				return withLock(store.fileFor(sessionId), async () => {
					const open = openMission(await readStates(sessionId));
					if (open !== void 0) fail("MISSION_OPEN", `this conversation already has open mission ${open.id}`, "close it with mission_close or inspect it with mission_status before opening another");
					const at = now();
					let id = "";
					let states = [];
					for (let attempt = 0; attempt < 3; attempt += 1) {
						id = newMissionId(at.getTime());
						states = await readStates(sessionId);
						if (states.some((state) => state.id === id)) continue;
						await append(sessionId, {
							kind: "mission/started",
							missionId: id,
							goal,
							acceptance,
							...resumedFrom === null ? {} : { resumedFrom }
						});
						states = await readStates(sessionId);
						if (states.some((state) => state.id === id)) break;
					}
					if (!states.some((state) => state.id === id)) fail("ID_COLLISION", "could not allocate a unique mission id", "retry mission_start");
					if (resumedPlan !== null && resumedPlan.steps.length > 0) {
						await append(sessionId, {
							kind: "mission/plan",
							missionId: id,
							planId: 1,
							steps: resumedPlan.steps,
							basis: resumedPlan.basis,
							recorded: true
						});
						states = await readStates(sessionId);
					}
					return encodeSnapshot(snapshotOf(states, await head(exec), now().toISOString(), policy()));
				});
			}
		},
		{
			name: "mission_plan",
			description: "Submit a short plan for the open mission: ordered steps plus `basis`, quoted verbatim from the goal. The plan is recorded only: it never blocks mission_evidence or mission_close, and approval (when wanted) belongs to DSH plan-mode (`/plan`). A plan can be resubmitted at any time; the newest plan replaces the previous one, including an old approved plan. Returns the card snapshot (JSON).",
			parameters: {
				type: "object",
				additionalProperties: false,
				required: ["steps", "basis"],
				properties: {
					steps: {
						type: "array",
						description: "1-12 ordered steps; each id is unique within the plan (`s1`, `s2`, ...).",
						items: {
							type: "object",
							additionalProperties: false,
							required: ["id", "text"],
							properties: {
								id: {
									type: "string",
									description: "Step id (`s1`, `s2`, ...)."
								},
								text: {
									type: "string",
									description: "What this step produces (at most 200 characters)."
								}
							}
						}
					},
					basis: {
						type: "string",
						description: "The part of the goal this plan serves, quoted verbatim from `goal`."
					}
				}
			},
			output: textOutput,
			async execute(args, exec) {
				const input = args ?? {};
				const sessionId = sessionOf(exec, options.sessionId);
				if (!Array.isArray(input.steps) || input.steps.length === 0) fail("BAD_ARGUMENT", "steps must be a non-empty array", "pass 1-12 steps as {id, text}");
				if (input.steps.length > 12) fail("TOO_MANY_STEPS", `plan has ${input.steps.length} steps; at most 12`, "merge or drop steps");
				const steps = [];
				const ids = /* @__PURE__ */ new Set();
				for (const item of input.steps) {
					if (typeof item !== "object" || item === null) fail("BAD_ARGUMENT", "each step must be an object", "pass {id, text}");
					const raw = item;
					const id = textArg(raw.id, "step id", 16);
					const text = textArg(raw.text, "step text", 200);
					if (ids.has(id)) fail("BAD_ARGUMENT", `duplicate step id ${id}`, "give every step a unique id");
					ids.add(id);
					steps.push({
						id,
						text
					});
				}
				const basis = textArg(input.basis, "basis", 400);
				const normalize = (value) => value.toLowerCase().replace(/\s+/gu, " ").trim();
				const basisNorm = normalize(basis);
				return withLock(store.fileFor(sessionId), async () => {
					const states = await readStates(sessionId);
					const open = openMission(states);
					if (open === void 0) {
						if (states.length === 0) fail("NO_MISSION", "no mission in this conversation", "call mission_start first");
						fail("MISSION_CLOSED", `mission ${states[states.length - 1].id} is closed`, "call mission_start to open a new one");
					}
					if (!normalize(open.goal).includes(basisNorm)) fail("BASIS_NOT_IN_GOAL", "basis must quote the goal verbatim", "copy the relevant words from the mission goal into basis");
					const planId = (open.plan?.planId ?? 0) + 1;
					await append(sessionId, {
						kind: "mission/plan",
						missionId: open.id,
						planId,
						steps,
						basis,
						recorded: true
					});
					return encodeSnapshot(snapshotOf(await readStates(sessionId), await head(exec), now().toISOString(), policy()));
				});
			}
		},
		{
			name: "mission_evidence",
			description: "Record one piece of evidence against the open mission. A measured kind (test, file, commit, review) can cover acceptance criteria; `note` is a self-report and never counts as proof. In a git repository, measured evidence without `tip` is bound to the current HEAD automatically; outside a git repository (or when HEAD is unknown) it is marked unverifiable and never covers a criterion. Pass `tip` to name the commit the evidence was produced at; it is verified as a real commit and once HEAD moves past it the record is marked stale and stops covering its criteria. `file` evidence must point to an existing regular file (path, or path:line / path:line:col), resolved against the session working directory. Returns the updated card snapshot (JSON).",
			parameters: {
				type: "object",
				additionalProperties: false,
				required: ["kind", "ref"],
				properties: {
					kind: {
						type: "string",
						enum: [...EVIDENCE_KINDS],
						description: "test = a run receipt; file = a path you changed; commit = a sha; review = a review record; note = a claim (never proof)."
					},
					ref: {
						type: "string",
						description: `The command, path, sha or short claim, at most 400 characters.`
					},
					tip: {
						type: "string",
						description: "Optional commit fingerprint: a short (7-40 hex) git sha this evidence was produced at. Omit to bind to the current HEAD automatically in a git repository; a sha that no longer matches HEAD marks the record stale, and a missing or non-sha tip with unknown HEAD is unverifiable."
					},
					note: {
						type: "string",
						description: `Optional explanation, at most 800 characters. For a \`note\` record this is the claim itself.`
					},
					acceptance: {
						type: "array",
						description: "Acceptance ids (1-based) this evidence covers. Omit when it proves nothing in particular.",
						items: { type: "integer" }
					}
				}
			},
			output: textOutput,
			async execute(args, exec) {
				const input = args ?? {};
				const sessionId = sessionOf(exec, options.sessionId);
				const kind = input.kind;
				if (typeof kind !== "string" || !EVIDENCE_KINDS.includes(kind)) fail("BAD_KIND", `kind must be one of ${EVIDENCE_KINDS.join(", ")}`, "use test, file, commit, review or note");
				const ref = textArg(input.ref, "ref", 400);
				const measured = kind !== "note";
				let tip = measured && input.tip !== void 0 ? textArg(input.tip, "tip", 120) : null;
				if (kind === "file") {
					const cwd = await cwdOf(exec);
					if (!await fileRefExists(ref, cwd)) fail("FILE_NOT_FOUND", `file evidence must name an existing regular file: ${ref} (resolved against ${cwd})`, "pass a path that exists in the session working directory (path, path:line or path:line:col), or use kind note for a claim");
				}
				if (tip !== null) {
					const verified = await (options.verifyTip ?? verifyTip)(tip, await cwdOf(exec));
					if (verified === null) fail("TIP_NOT_COMMIT", `tip ${tip} is not a commit in this repository`, "pass the current commit sha (git rev-parse HEAD) or omit tip");
					tip = verified;
				} else if (measured) {
					const current = await head(exec);
					tip = typeof current === "string" && current.trim() !== "" ? current.trim() : null;
				}
				const note = input.note === void 0 ? null : textArg(input.note, "note", 800);
				return withLock(store.fileFor(sessionId), async () => {
					const states = await readStates(sessionId);
					const open = openMission(states);
					if (open === void 0) {
						if (states.length === 0) fail("NO_MISSION", "no mission in this conversation", "call mission_start first");
						fail("MISSION_CLOSED", `mission ${states[states.length - 1].id} is closed`, "call mission_start to open a new one");
					}
					if (input.acceptance !== void 0 && !Array.isArray(input.acceptance)) fail("BAD_ARGUMENT", "acceptance must be an array of 1-based acceptance ids", "pass acceptance as an integer array, or omit it");
					const covered = Array.isArray(input.acceptance) ? input.acceptance.map((item) => {
						if (typeof item !== "number" || !Number.isInteger(item)) fail("BAD_ACCEPTANCE_ID", "acceptance ids must be integers", "pass 1-based integer ids");
						if (item < 1 || item > open.acceptance.length) fail("BAD_ACCEPTANCE_ID", `acceptance id ${item} is outside 1..${open.acceptance.length}`, "use an id from mission_status");
						return item;
					}) : [];
					await append(sessionId, {
						kind: "mission/evidence",
						missionId: open.id,
						evidence: {
							id: `e-${open.evidence.length + 1}`,
							kind,
							ref,
							tip,
							note,
							acceptance: covered
						}
					});
					return encodeSnapshot(snapshotOf(await readStates(sessionId), await head(exec), now().toISOString(), policy()));
				});
			}
		},
		{
			name: "mission_status",
			description: "Read the mission card for this conversation: frozen criteria, which are covered by measured evidence, and which evidence has gone stale. Returns the open mission (or the latest closed one when every mission is closed), with earlier closed missions under `history`. Returns an empty snapshot (JSON) when no mission was started here. Call it before claiming a task is done.",
			parameters: {
				type: "object",
				additionalProperties: false,
				properties: {}
			},
			output: textOutput,
			async execute(_args, exec) {
				const sessionId = sessionOf(exec, options.sessionId);
				const states = await readStates(sessionId);
				if (states.length === 0) return encodeSnapshot(emptySnapshot());
				return encodeSnapshot(snapshotOf(states, await head(exec), now().toISOString(), policy()));
			}
		},
		{
			name: "mission_review",
			description: "Ask an independent reviewer subagent to judge the open mission against its frozen goal and evidence. Requires every criterion to be covered by fresh measured evidence. The reviewer is started with a fixed read-only brief and answers through mission_verdict; with review: required, mission_close(delivered) needs a fresh pass verdict. Returns the card snapshot (JSON).",
			parameters: {
				type: "object",
				additionalProperties: false,
				properties: {}
			},
			output: textOutput,
			async execute(_args, exec) {
				const sessionId = sessionOf(exec, options.sessionId);
				return withLock(store.fileFor(sessionId), async () => {
					const states = await readStates(sessionId);
					const open = openMission(states);
					if (open === void 0) {
						if (states.length === 0) fail("NO_MISSION", "no mission in this conversation", "call mission_start first");
						fail("MISSION_CLOSED", `mission ${states[states.length - 1].id} is closed`, "call mission_start to open a new one");
					}
					const currentHead = await head(exec);
					const snapshot = snapshotOf(states, currentHead, now().toISOString(), policy());
					const missing = snapshot.acceptance.filter((item) => !item.covered);
					if (missing.length > 0) fail("UNMET_ACCEPTANCE", `cannot request review: acceptance ${missing.map((item) => item.id).join(", ")} lacks fresh measured evidence`, "record fresh measured evidence for those ids first");
					const digest = digestOf(snapshot);
					if (open.verdict !== null && open.verdict.status === "pass" && open.verdict.digest === digest) return encodeSnapshot(snapshot);
					if (options.startReview === void 0) fail("REVIEW_UNAVAILABLE", "no reviewer channel is bound (the subagents service is unavailable)", "run without the review requirement, or enable subagents");
					const brief = [
						"你是独立复核者（reviewer）。只读：不要修改任何文件，不要调用除 mission_verdict 之外的任何工具。",
						`任务 ${open.id} 目标：「${open.goal}」`,
						`验收标准：\n${snapshot.acceptance.map((item) => `${item.id}. [${item.covered ? "有新鲜实测证据" : "未覆盖"}] ${item.text}`).join("\n")}`,
						`证据：\n${snapshot.evidence.map((item) => `- ${item.id} ${item.kind} ${item.ref}${item.tip === null ? "" : ` @${item.tip}`}${item.stale ? " [stale]" : ""}${item.unverifiable ? " [不可验证，不算覆盖]" : ""}${item.self ? " [自述，非实测]" : ""}`).join("\n") || "（无）"}`,
						"对照目标与验收标准判断证据是否足以支持「已交付」，然后只调用一次 mission_verdict：verdict=pass 或 object；basis 必须逐字引用目标中的原话；object 时必须给 reason（哪条验收/证据不足）与 fix（最小补充动作）。"
					].join("\n");
					const started = await options.startReview({
						agent: exec?.agent,
						signal: exec?.signal,
						missionId: open.id,
						brief
					});
					if (started === null || typeof started.reviewerSessionId !== "string" || started.reviewerSessionId === "") fail("REVIEW_UNAVAILABLE", "could not start a reviewer subagent", "check the subagents service and provider, or run without the review requirement");
					if (open.review !== null) await clearReviewRequest(store, open.review.reviewerSessionId);
					await writeReviewRequest(store, started.reviewerSessionId, {
						coordinatorSessionId: sessionId,
						missionId: open.id,
						digest,
						requestedAt: now().toISOString()
					});
					await append(sessionId, {
						kind: "mission/review-requested",
						missionId: open.id,
						reviewerSessionId: started.reviewerSessionId,
						digest
					});
					return encodeSnapshot(snapshotOf(await readStates(sessionId), currentHead, now().toISOString(), policy()));
				});
			}
		},
		{
			name: "mission_verdict",
			description: "Record the reviewer verdict for a mission whose review this session was asked to perform. Only the reviewer session of the current mission_review request may call it; a superseded reviewer is refused and its late verdict cannot overwrite a newer round. verdict is pass or object; basis must quote the goal verbatim; object requires reason and fix. Returns a small JSON acknowledgement.",
			parameters: {
				type: "object",
				additionalProperties: false,
				required: ["verdict", "basis"],
				properties: {
					verdict: {
						type: "string",
						enum: ["pass", "object"],
						description: "pass = the evidence supports every criterion; object = something diverges."
					},
					basis: {
						type: "string",
						description: "The goal words this verdict relies on, quoted verbatim from the goal."
					},
					reason: {
						type: "string",
						description: "Required for object: which criterion or piece of evidence diverges."
					},
					fix: {
						type: "string",
						description: "Required for object: the smallest action that would resolve it."
					}
				}
			},
			output: textOutput,
			async execute(args, exec) {
				const input = args ?? {};
				const reviewerSessionId = sessionOf(exec, options.sessionId);
				const request = await readReviewRequest(store, reviewerSessionId);
				if (request === null) fail("NO_REVIEW_REQUEST", "this session has no pending review request", "mission_review must be called by the coordinator first");
				const kind = input.verdict;
				if (kind !== "pass" && kind !== "object") fail("BAD_OUTCOME", "verdict must be pass or object", "pass or object");
				const basis = textArg(input.basis, "basis", 400);
				const reason = input.reason === void 0 ? null : textArg(input.reason, "reason", 400);
				const fix = input.fix === void 0 ? null : textArg(input.fix, "fix", 400);
				if (kind === "object" && (reason === null || fix === null)) fail("BAD_ARGUMENT", "object requires reason and fix", "say which criterion diverges and the smallest fix");
				const coordinator = request.coordinatorSessionId;
				return withLock(store.fileFor(coordinator), async () => {
					const live = await readReviewRequest(store, reviewerSessionId);
					if (live === null || live.coordinatorSessionId !== request.coordinatorSessionId || live.missionId !== request.missionId) fail("NO_REVIEW_REQUEST", "this review request was superseded or cleared", "the coordinator must call mission_review again; only the current reviewer may record a verdict");
					const states = (await store.read(coordinator)).events;
					const all = replayAll(states);
					const target = all.find((state) => state.id === live.missionId);
					if (target === void 0) fail("NO_MISSION", "the reviewed mission no longer exists", "ask the coordinator to start a new mission");
					if (target.closed) fail("MISSION_CLOSED", "the reviewed mission is already closed", "nothing to record");
					if (target.review === null || target.review.reviewerSessionId !== reviewerSessionId) {
						await clearReviewRequest(store, reviewerSessionId);
						fail("NO_REVIEW_REQUEST", target.review === null ? "the mission has no active review request" : "the active review request names a different reviewer", "the coordinator must call mission_review again; only its current reviewer may record a verdict");
					}
					if (target.review.digest !== live.digest) {
						await clearReviewRequest(store, reviewerSessionId);
						fail("REVIEW_STALE", "the review request no longer matches the active card digest", "the coordinator must call mission_review again");
					}
					const snapshot = snapshotOf(all, await head(exec), now().toISOString(), policy());
					const digest = digestOf(snapshot);
					if (digest !== live.digest) {
						await clearReviewRequest(store, reviewerSessionId);
						fail("REVIEW_STALE", "the card changed after this review was requested", "the coordinator must call mission_review again");
					}
					const normalize = (value) => value.toLowerCase().replace(/\s+/gu, " ").trim();
					if (!normalize(target.goal).includes(normalize(basis))) fail("BASIS_NOT_IN_GOAL", "basis must quote the goal verbatim", "copy the relevant words from the mission goal into basis");
					await append(coordinator, {
						kind: "mission/verdict",
						missionId: target.id,
						reviewerSessionId,
						verdict: kind,
						basis,
						digest,
						...reason === null ? {} : { reason },
						...fix === null ? {} : { fix }
					});
					await clearReviewRequest(store, reviewerSessionId);
					return JSON.stringify({
						ok: true,
						missionId: target.id,
						verdict: kind
					});
				});
			}
		},
		{
			name: "mission_close",
			description: "Close the open mission with an outcome. `delivered` is refused unless every acceptance criterion is covered by fresh measured evidence; use `partial` (some criteria unmet) or `abandoned` (stopped) and say why in `summary`. The close freezes the covered/total counts for history. After closing, mission_start opens the next mission. Returns the closed card snapshot (JSON).",
			parameters: {
				type: "object",
				additionalProperties: false,
				required: ["outcome"],
				properties: {
					outcome: {
						type: "string",
						enum: [...OUTCOMES$1],
						description: "delivered = every criterion covered by fresh measured evidence; partial = some unmet; abandoned = stopped without delivery."
					},
					summary: {
						type: "string",
						description: `Optional closing note (what was delivered, what was left), at most 800 characters.`
					}
				}
			},
			output: textOutput,
			async execute(args, exec) {
				const input = args ?? {};
				const sessionId = sessionOf(exec, options.sessionId);
				const outcome = input.outcome;
				if (typeof outcome !== "string" || !OUTCOMES$1.includes(outcome)) fail("BAD_OUTCOME", `outcome must be one of ${OUTCOMES$1.join(", ")}`, "use delivered, partial or abandoned");
				const summary = input.summary === void 0 ? null : textArg(input.summary, "summary", 800);
				return withLock(store.fileFor(sessionId), async () => {
					const states = await readStates(sessionId);
					const open = openMission(states);
					if (open === void 0) fail("NO_OPEN_MISSION", "no open mission in this conversation", "call mission_start first");
					if (open.acceptance.length === 0) fail("NO_ACCEPTANCE", "the open mission has no acceptance criteria", "close it as abandoned or reopen a mission");
					const currentHead = await head(exec);
					const snapshot = snapshotOf(states, currentHead, now().toISOString(), policy());
					let acceptedBy;
					if (outcome === "delivered") {
						const missing = snapshot.acceptance.filter((item) => !item.covered);
						if (missing.length > 0) fail("UNMET_ACCEPTANCE", `cannot close as delivered: acceptance ${missing.map((item) => item.id).join(", ")} lacks fresh measured evidence (a note is not proof)`, "record fresh measured evidence for those ids, or close with outcome partial or abandoned");
						if (reviewRequired()) {
							const digest = digestOf(snapshot);
							if (open.verdict === null) fail("REVIEW_REQUIRED", "delivered needs a reviewer verdict (review: required)", "call mission_review and wait for the reviewer to call mission_verdict");
							if (open.verdict.digest !== digest) fail("REVIEW_STALE", "evidence changed after the reviewer verdict", "call mission_review again for a fresh verdict");
							if (open.verdict.status === "object") fail("REVIEW_OBJECTED", `the reviewer objected: ${open.verdict.reason ?? "no reason"}`, `fix: ${open.verdict.fix ?? "address the objection"}, then call mission_review again`);
						}
						acceptedBy = "auto";
						if (acceptance() === "user") {
							if (options.askAcceptance === void 0) fail("ACCEPTANCE_UNAVAILABLE", "human acceptance is required but no confirmation channel is bound", "set acceptance: auto or use outcome partial/abandoned");
							const digest = digestOf(snapshot);
							const answer = await options.askAcceptance({
								agent: exec?.agent,
								signal: exec?.signal,
								missionId: open.id,
								goal: open.goal,
								summary,
								digest,
								covered: snapshot.acceptance.length - missing.length,
								total: snapshot.acceptance.length
							});
							if (answer.unavailable === true) fail("ACCEPTANCE_UNAVAILABLE", "the userQuestions service is unavailable; delivery cannot be confirmed", "set acceptance: auto or use outcome partial/abandoned");
							if (answer.cancelled === true) fail("ACCEPTANCE_CANCELLED", "the delivery confirmation was cancelled", "retry mission_close delivered while the user is present, or use outcome partial/abandoned");
							if (!answer.approved) fail("ACCEPTANCE_REJECTED", "the user did not accept the delivery", "add what is missing, or close with outcome partial/abandoned and a summary");
							const after = snapshotOf(await readStates(sessionId), await head(exec), now().toISOString(), policy());
							if (digestOf(after) !== digest) fail("STATE_CHANGED", "the card changed while waiting for the user", "call mission_status and retry mission_close");
							acceptedBy = "user";
						}
					}
					const closeCovered = snapshot.acceptance.filter((item) => item.covered).length;
					const closeTotal = snapshot.acceptance.length;
					await append(sessionId, {
						kind: "mission/closed",
						missionId: open.id,
						outcome,
						...summary === null ? {} : { summary },
						...acceptedBy === void 0 ? {} : { acceptedBy },
						covered: closeCovered,
						total: closeTotal
					});
					if (open.review !== null) await clearReviewRequest(store, open.review.reviewerSessionId).catch(() => void 0);
					const finalSnapshot = snapshotOf(await readStates(sessionId), currentHead, now().toISOString(), policy());
					try {
						const cwd = await cwdFrom(exec);
						await writeCard(store, {
							id: open.id,
							goal: open.goal,
							acceptance: open.acceptance,
							outcome: finalSnapshot.outcome,
							summary: finalSnapshot.summary,
							closedAt: finalSnapshot.updatedAt,
							cwd,
							sessionId,
							covered: closeCovered,
							total: closeTotal,
							resumedFrom: open.resumedFrom,
							plan: open.plan === null ? null : {
								steps: open.plan.steps.map((step) => ({
									id: step.id,
									text: step.text
								})),
								basis: open.plan.basis
							}
						}, formatMarkdown(finalSnapshot));
					} catch (error) {
						console.warn("[mission-deck] card archive failed:", error);
					}
					return encodeSnapshot(finalSnapshot);
				});
			}
		}
	];
}
// src/host/command.ts
/**
* `/deck` — the face of the mission card the user drives.
*
* Read-only subcommands: `status`, `list`, `export`, `plan`, `cards`, `help`. One
* subcommand writes, and only because a slash command is a user action: `resume`
* re-attaches an archived card (goal, acceptance and plan) to this conversation with
* evidence starting empty. Plans are records, not gates: there is nothing to approve.
*
* The command deliberately cannot start a mission: starting is a tool call so the model
* and the card stay on the same record.
*
* Working directory: every subcommand resolves the calling session's own directory
* (`await options.cwdOf(sessionId, agent)`, falling back to `process.cwd()` only when
* the platform cannot name one) and reads HEAD there. Stale detection therefore judges
* evidence against the repository the session works in, never the Host process's directory.
*
* Concurrency: the journal is shared with the mission tools, so every subcommand runs
* under the same in-process lock (`withLock(store.fileFor(sessionId))`). In particular
* `resume` holds it across read → find card → append, so two concurrent resumes cannot
* both open a mission in one conversation.
*
* @module @jiyr0119/dsh-mission-deck/host/command
*/
/** One-line usage text. */
const USAGE = [
	"任务舱命令：",
	"  /deck status            查看当前会话的任务卡（验收、证据、stale、计划）",
	"  /deck list              列出本会话的任务（含已关闭）",
	"  /deck export            把任务卡导出为 Markdown",
	"  /deck plan              查看当前任务的计划",
	"  /deck cards             列出已归档的任务卡（跨会话）",
	"  /deck resume [<id>|last] 把一张已归档任务卡续接到本会话（目标、验收与计划照搬，证据从头开始）",
	"  /deck help              显示这段说明",
	"",
	"开始任务不用命令：直接在对话里说你要交付什么，模型会调用 mission_start 冻结目标与验收标准；",
	"计划由模型调用 mission_plan 提交并记录，用 /deck plan 查看。"
].join("\n");
/** Status label for a plan. */
function planStatusLabel(status) {
	if (status === "pending") return "待批准（旧日志）";
	if (status === "approved") return "已批准（旧日志）";
	if (status === "rejected") return "已驳回（旧日志）";
	return "已记录";
}
/** Render one plan as text. */
function formatPlan(state) {
	const plan = state.plan;
	if (plan === null) return "这个任务还没有提交计划。让模型调用 mission_plan 提交。";
	const lines = [
		`计划 #${plan.planId} · ${planStatusLabel(plan.status)}`,
		`依据  ${plan.basis}`,
		""
	];
	for (const step of plan.steps) lines.push(`  ${step.id}. ${step.text}`);
	return lines.join("\n");
}
/** The open mission, or undefined. */
function openOf(states) {
	return [...states].reverse().find((state) => !state.closed);
}
/**
* Build the `/deck` command.
* @param store - journal the command reads (and, for resume, appends to).
* @param options - session-directory, HEAD and close-check seams; every field is optional.
* @returns the command definition.
*/
function createDeckCommand(store, options = {}) {
	return {
		name: "deck",
		description: "Show this conversation's mission card; list, export, plan, cards or resume",
		input: { hint: "status | list | export | plan | cards | resume [id|last] | help" },
		async handler(invocation) {
			const sessionId = invocation.agent?.id;
			if (typeof sessionId !== "string" || sessionId === "") return {
				kind: "error",
				text: "任务舱需要会话上下文：请在对话里使用 /deck status。"
			};
			const request = invocation.rawInput.trim();
			if (request === "" || request === "help") return {
				kind: "success",
				text: USAGE
			};
			return withLock(store.fileFor(sessionId), async () => {
				const cwd = await options.cwdOf?.(sessionId, invocation.agent) ?? process.cwd();
				const headAt = () => (options.head ?? headOf)(cwd);
				const policy = () => options.policy?.();
				if (request === "status" || request === "export" || request === "list") {
					const { events } = await store.read(sessionId);
					const states = replayAll(events);
					if (states.length === 0) return {
						kind: "success",
						text: "这个会话还没有任务。"
					};
					const head = await headAt();
					if (request === "list") return {
						kind: "success",
						text: formatList(states, head)
					};
					const snapshot = snapshotOf(states, head, (/* @__PURE__ */ new Date()).toISOString(), policy());
					if (request === "export") return {
						kind: "success",
						text: formatMarkdown(snapshot)
					};
					return {
						kind: "success",
						text: formatCard(snapshot)
					};
				}
				if (request === "cards") {
					const cards = await readCards(store);
					if (cards.length === 0) return {
						kind: "success",
						text: "还没有归档的任务卡。任务关闭后会自动归档到 cards/index.json。"
					};
					const lines = ["已归档的任务卡（新 → 旧）："];
					for (const card of cards.slice(0, 20)) {
						const state = card.outcome === "delivered" ? "已交付" : card.outcome === "partial" ? "部分交付" : card.outcome === "abandoned" ? "已放弃" : card.outcome ?? "关闭";
						lines.push(`  ${card.id}  ${state}  ${card.covered}/${card.total}  ${card.goal}`);
					}
					return {
						kind: "success",
						text: lines.join("\n")
					};
				}
				if (request === "resume" || request.startsWith("resume ")) {
					const { events } = await store.read(sessionId);
					const open = openOf(replayAll(events));
					if (open !== void 0) return {
						kind: "error",
						text: `当前会话还有进行中的任务 ${open.id}；先关闭它再续接。`
					};
					const ref = request.slice(6).trim() || "last";
					const card = await findCard(store, ref, cwd);
					if (card === null) return {
						kind: "error",
						text: `没有找到任务卡「${ref}」。用 /deck cards 查看已归档的任务。`
					};
					if (card.acceptance.length === 0) return {
						kind: "error",
						text: `归档卡 ${card.id} 没有验收标准，无法续接；请用 mission_start 重新开任务并冻结验收。`
					};
					const limit = options.maxAcceptance?.() ?? 12;
					if (card.acceptance.length > limit) return {
						kind: "error",
						text: `归档卡 ${card.id} 有 ${card.acceptance.length} 条验收，当前 profile 最多允许 ${limit} 条；调高 maxAcceptance 后再续接。`
					};
					const id = newMissionId();
					const plan = card.plan ?? null;
					await store.append(sessionId, {
						v: 1,
						at: (/* @__PURE__ */ new Date()).toISOString(),
						kind: "mission/started",
						missionId: id,
						goal: card.goal,
						acceptance: card.acceptance,
						resumedFrom: card.id
					});
					if (plan !== null && plan.steps.length > 0) await store.append(sessionId, {
						v: 1,
						at: (/* @__PURE__ */ new Date()).toISOString(),
						kind: "mission/plan",
						missionId: id,
						planId: 1,
						steps: plan.steps,
						basis: plan.basis,
						recorded: true
					});
					const planNote = plan !== null && plan.steps.length > 0 ? `\n计划 ${plan.steps.length} 步已带入（/deck plan 查看）。` : "";
					return {
						kind: "success",
						text: `已从 ${card.id} 续接为 ${id}。\n目标：${card.goal}\n验收 ${card.acceptance.length} 条已冻结；证据从零开始（旧证据不随卡迁移）。${planNote}模型调用 mission_status 会看到这张新卡。`
					};
				}
				if (request === "plan" || request.startsWith("plan ")) {
					const { events } = await store.read(sessionId);
					const open = openOf(replayAll(events));
					if (open === void 0) return {
						kind: "error",
						text: "没有进行中的任务。"
					};
					return {
						kind: "success",
						text: formatPlan(open)
					};
				}
				return {
					kind: "error",
					text: `未知子命令：${request}。\n\n${USAGE}`
				};
			});
		}
	};
}
/** Outcome label for one list row, from the summary fields only. */
function summaryLabel(summary) {
	if (!summary.closed) return summary.covered === summary.total ? "待确认交付" : "进行中";
	return summary.outcome === "delivered" ? "已交付" : summary.outcome === "partial" ? "部分交付" : "已放弃";
}
/**
* Compact one-line-per-mission list. Every row comes from `summaryOf`: a closed mission
* reports the coverage frozen at close time (old journals without frozen counts fall
* back to the current calculation inside `summaryOf`), while an open one is judged
* against the same HEAD.
*/
function formatList(states, head) {
	const lines = ["本会话的任务（旧 → 新）："];
	for (const state of states) {
		const summary = summaryOf(state, head);
		lines.push(`  ${summary.id}  ${summaryLabel(summary)}  ${summary.covered}/${summary.total}  ${summary.goal}`);
	}
	return lines.join("\n");
}
// src/host/adapters.ts
/**
* Read-only adapters over the neighbouring plugins.
*
* The mission card answers "did we deliver, and what proves it". These adapters answer
* "who else is working on it, and how full is the context" without writing anything and
* without importing those plugins: swarm and tower both store JSON on disk, and context
* exposes a session projection. Every adapter returns null when its plugin is absent,
* the file is missing or unreadable, or the shape is not the version this file knows.
*
* Security: swarm is read only for the calling session id (never by scanning the
* directory for other conversations); tower is read only from the current working
* directory's git common dir.
*
* @module @jiyr0119/dsh-mission-deck/host/adapters
*/
/** Largest file an adapter will read; a board or state file above this is ignored. */
const MAX_BYTES = 4194304;
/** Default swarm board directory: `<DSH_HOME>/storages/swarm-board`. */
function defaultSwarmStateDir() {
	const home = process.env.DSH_HOME;
	const root = typeof home === "string" && home.trim() !== "" ? home : join(homedir(), ".dsh");
	return join(root, "storages", "swarm-board");
}
/** Run git and return trimmed stdout, or null when it fails. */
function gitOut(args, cwd) {
	return new Promise((done) => {
		execFile("git", args, {
			cwd,
			timeout: 2e3,
			encoding: "utf8"
		}, (error, stdout) => {
			done(error === null ? stdout.trim() : null);
		});
	});
}
/** Read a JSON file defensively: too large, missing and malformed files all yield null. */
async function readJson(file) {
	try {
		const info = await stat(file);
		if (!info.isFile() || info.size > MAX_BYTES) return null;
		return JSON.parse(await readFile(file, "utf8"));
	} catch {
		return null;
	}
}
/** Read `{ v, swarm: { ... } }` for one conversation; null on any mismatch. */
async function readSwarm(sessionId, stateDir = defaultSwarmStateDir()) {
	if (typeof sessionId !== "string" || sessionId === "") return null;
	const stem = sessionId.replace(/[^A-Za-z0-9._-]/gu, "_");
	const raw = await readJson(join(stateDir, `${stem}.json`));
	if (typeof raw !== "object" || raw === null) return null;
	const root = raw;
	if (root.v !== 1 || typeof root.swarm !== "object" || root.swarm === null) return null;
	const swarm = root.swarm;
	const membersRaw = Array.isArray(swarm.members) ? swarm.members : [];
	const members = [];
	for (const item of membersRaw) {
		if (typeof item !== "object" || item === null) continue;
		const m = item;
		if (typeof m.name !== "string") continue;
		members.push({
			name: m.name,
			role: typeof m.role === "string" ? m.role : "worker",
			state: typeof m.state === "string" ? m.state : "waiting"
		});
	}
	const postsRaw = Array.isArray(swarm.posts) ? swarm.posts : [];
	let latest = null;
	for (let i = postsRaw.length - 1; i >= 0; i -= 1) {
		const item = postsRaw[i];
		if (typeof item !== "object" || item === null) continue;
		const post = item;
		if (typeof post.text !== "string") continue;
		latest = {
			from: typeof post.from === "string" ? post.from : "?",
			text: post.text.slice(0, 160),
			at: typeof post.at === "string" ? post.at : ""
		};
		break;
	}
	return {
		title: typeof swarm.title === "string" && swarm.title.trim() !== "" ? swarm.title : "swarm",
		closed: swarm.closed === true,
		mode: typeof swarm.mode === "string" ? swarm.mode : null,
		members,
		postCount: postsRaw.length,
		latest
	};
}
/** Read `<git-common-dir>/dsh-tower/state.json`, schemaVersion 5; null on any mismatch. */
async function readTower(cwd, git = gitOut) {
	if (typeof cwd !== "string" || cwd === "") return null;
	const commonDirRaw = await git(["rev-parse", "--git-common-dir"], cwd);
	if (commonDirRaw === null || commonDirRaw === "") return null;
	const commonDir = resolve(cwd, commonDirRaw);
	const raw = await readJson(join(commonDir, "dsh-tower", "state.json"));
	if (typeof raw !== "object" || raw === null) return null;
	const root = raw;
	if (root.schemaVersion !== 5 || !Array.isArray(root.missions)) return null;
	const latestReview = /* @__PURE__ */ new Map();
	for (const item of Array.isArray(root.reviews) ? root.reviews : []) {
		if (typeof item !== "object" || item === null) continue;
		const r = item;
		if (typeof r.missionId !== "string") continue;
		const round = typeof r.round === "number" ? r.round : 0;
		const status = typeof r.status === "string" ? r.status : "";
		const verdict = typeof r.mergeVerdict === "string" ? r.mergeVerdict : null;
		const previous = latestReview.get(r.missionId);
		if (previous === void 0 || round >= previous.round) latestReview.set(r.missionId, {
			status,
			verdict,
			round
		});
	}
	const missions = [];
	for (const item of root.missions) {
		if (typeof item !== "object" || item === null) continue;
		const m = item;
		if (typeof m.id !== "string") continue;
		const tasks = Array.isArray(m.tasks) ? m.tasks : [];
		let openTasks = 0;
		for (const task of tasks) {
			if (typeof task !== "object" || task === null) continue;
			const status = task.status;
			if (status !== "done" && status !== "completed" && status !== "cancelled") openTasks += 1;
		}
		missions.push({
			id: m.id,
			title: typeof m.title === "string" ? m.title : m.id,
			kind: typeof m.kind === "string" ? m.kind : "build",
			status: typeof m.status === "string" ? m.status : "planned",
			openTasks,
			totalTasks: tasks.length,
			updatedAt: typeof m.updatedAt === "string" ? m.updatedAt : "",
			review: latestReview.get(m.id) ?? null
		});
	}
	missions.sort((a, b) => a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
	return { missions: missions.slice(0, 8).map(({ updatedAt: _updatedAt, ...mission }) => mission) };
}
/**
* Read a budget from already-obtained projection values.
* @param values - session projection values (live or cold observation).
* @returns used/window/pct, or null.
*/
function contextBudgetFromValues(values) {
	const budget = (used, window) => {
		if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || typeof window !== "number" || !Number.isFinite(window) || window <= 0) return null;
		return {
			used,
			window,
			pct: Math.min(100, Math.max(0, Math.round(used / window * 100)))
		};
	};
	const head = values?.contextTimeline;
	if (head !== void 0) {
		const currentTotal = typeof head.current?.total === "number" ? head.current.total : 0;
		const lastPrompt = typeof head.last?.prompt === "number" ? head.last.prompt : null;
		const lastTotal = typeof head.last?.total === "number" ? head.last.total : 0;
		const fromTimeline = budget(lastPrompt === null ? currentTotal : lastPrompt + Math.max(0, currentTotal - lastTotal), head.contextWindow);
		if (fromTimeline !== null) return fromTimeline;
	}
	const pressure = values?.contextPressure;
	return budget(pressure?.projectedTokens ?? pressure?.pressureTokens, pressure?.contextWindow);
}
/** Synchronously dispose a SessionObservation returned by `sessionQuery`. */
function disposeObservation(observation) {
	if (observation === null || typeof observation !== "object") return;
	try {
		const symbol = Symbol.dispose;
		if (symbol === void 0) return;
		const dispose = observation[symbol];
		if (typeof dispose === "function") dispose.call(observation);
	} catch {}
}
/**
* Read the context budget for one conversation.
*
* The dsh-context `contextTimeline` is preferred, then the token-meter
* `contextPressure` projection (which the host's own context meter uses), then the
* `tokenMeter` service. A session that is not live, a missing service, or a missing
* window all yield null — the panel then hides the budget line instead of showing a
* made-up percentage. Cold sessions are handled by the caller through
* `sessionQuery.observeSession`.
* @param sessions - `ctx.sessions`.
* @param projections - `ctx.sessionProjections`.
* @param sessionId - target conversation.
* @param tokenMeter - `ctx.tokenMeter`, when present.
* @returns used/window/pct, or null.
*/
function readContextBudget(sessions, projections, sessionId, tokenMeter) {
	if (sessions?.get === void 0) return null;
	try {
		const session = sessions.get(sessionId);
		if (session === void 0 || session === null) return null;
		if (projections?.getProjections !== void 0) for (const keys of [["contextTimeline"], ["contextPressure"]]) try {
			const fromProjection = contextBudgetFromValues(projections.getProjections(session, keys)?.values);
			if (fromProjection !== null) return fromProjection;
		} catch {}
		if (tokenMeter?.contextPressure !== void 0) try {
			const fromMeter = contextBudgetFromValues({ contextPressure: tokenMeter.contextPressure(session) });
			if (fromMeter !== null) return fromMeter;
		} catch {}
		return null;
	} catch {
		return null;
	}
}
/**
* Read child subagent sessions from the Host's subagent catalog.
*
* Only `kind: 'child'` rows are exposed; diagnostic rows (a corrupt or unsupported
* branch) are skipped. The service resolves children from the authorized root session
* id; this adapter never enumerates other conversations. Any missing service or thrown
* error degrades to null.
* @param service - `ctx.subagents`.
* @param sessionId - root conversation id.
* @param signal - optional cancellation.
* @returns up to 30 child entries, or null when the catalog is unavailable.
*/
async function readSubagents(service, sessionId, signal) {
	if (typeof sessionId !== "string" || sessionId === "" || typeof service?.listDescendants !== "function") return null;
	try {
		const raw = await service.listDescendants(sessionId, signal);
		if (!Array.isArray(raw)) return null;
		const items = [];
		for (const item of raw) {
			if (items.length >= 30) break;
			if (typeof item !== "object" || item === null) continue;
			const entry = item;
			if (entry.kind !== "child" || typeof entry.id !== "string" || entry.id === "") continue;
			const label = typeof entry.label === "string" && entry.label.trim() !== "" ? entry.label.trim() : typeof entry.name === "string" && entry.name.trim() !== "" ? entry.name.trim() : entry.id;
			const depth = typeof entry.depth === "number" && Number.isFinite(entry.depth) ? Math.max(1, Math.floor(entry.depth)) : 1;
			items.push({
				id: entry.id,
				label,
				mode: typeof entry.mode === "string" ? entry.mode : "unknown",
				activity: entry.activity === "running" ? "running" : "inactive",
				depth,
				parentId: typeof entry.parentId === "string" ? entry.parentId : "",
				path: typeof entry.path === "string" && entry.path !== "" ? entry.path : null
			});
		}
		return items;
	} catch {
		return null;
	}
}
/**
* Compose the team view for one conversation.
* @param sessionId - target conversation.
* @param options - resolvers supplied by the Host.
* @returns the view; adapters that found nothing are null.
*/
async function collectTeam(sessionId, options = {}) {
	const cwd = await options.cwdOf?.(sessionId) ?? process.cwd();
	const towerReader = options.towerReader ?? ((dir) => readTower(dir));
	const [swarm, tower, subagents] = await Promise.all([
		readSwarm(sessionId, options.swarmStateDir).catch(() => null),
		towerReader(cwd).catch(() => null),
		Promise.resolve().then(() => options.subagentsOf?.(sessionId, options.signal) ?? null).then((value) => value ?? null).catch(() => null)
	]);
	let context = null;
	try {
		context = await options.contextOf?.(sessionId) ?? null;
	} catch {
		context = null;
	}
	return {
		v: 1,
		readAt: (/* @__PURE__ */ new Date()).toISOString(),
		swarm,
		tower,
		context,
		subagents
	};
}
// src/host/remote.ts
var __runInitializers = function(thisArg, initializers, value) {
	var useValue = arguments.length > 2;
	for (var i = 0; i < initializers.length; i++) value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
	return useValue ? value : void 0;
};
var __esDecorate = function(ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
	function accept(f) {
		if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected");
		return f;
	}
	var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
	var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
	var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
	var _, done = false;
	for (var i = decorators.length - 1; i >= 0; i--) {
		var context = {};
		for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
		for (var p in contextIn.access) context.access[p] = contextIn.access[p];
		context.addInitializer = function(f) {
			if (done) throw new TypeError("Cannot add initializers after decoration has completed");
			extraInitializers.push(accept(f || null));
		};
		var result = (0, decorators[i])(kind === "accessor" ? {
			get: descriptor.get,
			set: descriptor.set
		} : descriptor[key], context);
		if (kind === "accessor") {
			if (result === void 0) continue;
			if (result === null || typeof result !== "object") throw new TypeError("Object expected");
			if (_ = accept(result.get)) descriptor.get = _;
			if (_ = accept(result.set)) descriptor.set = _;
			if (_ = accept(result.init)) initializers.unshift(_);
		} else if (_ = accept(result)) {
			if (kind === "field") initializers.unshift(_);
			else descriptor[key] = _;
		}
	}
	if (target) Object.defineProperty(target, contextIn.name, descriptor);
	done = true;
};
/**
* Serialize the current card for one session.
* @param store - journal to read.
* @param sessionId - target session; empty is refused, not defaulted.
* @param head - current HEAD sha, or null.
* @param policy - close checks in effect; omitted means the default policy.
* @returns the snapshot JSON the panel renders.
*/
async function missionSnapshotText(store, sessionId, head, policy) {
	if (typeof sessionId !== "string" || sessionId.trim() === "") throw new Error("sessionId is required");
	const { events } = await store.read(sessionId);
	const states = replayAll(events);
	if (states.length === 0) return encodeSnapshot(emptySnapshot());
	return encodeSnapshot(snapshotOf(states, head, (/* @__PURE__ */ new Date()).toISOString(), policy));
}
/** Host half of the panel channel. */
let MissionDeckService = (() => {
	let _classSuper = TypertRemoteService;
	let _instanceExtraInitializers = [];
	let _snapshot_decorators;
	let _team_decorators;
	return class MissionDeckService extends _classSuper {
		static {
			const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
			_snapshot_decorators = [Remote];
			_team_decorators = [Remote];
			__esDecorate(this, null, _snapshot_decorators, {
				kind: "method",
				name: "snapshot",
				static: false,
				private: false,
				access: {
					has: (obj) => "snapshot" in obj,
					get: (obj) => obj.snapshot
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _team_decorators, {
				kind: "method",
				name: "team",
				static: false,
				private: false,
				access: {
					has: (obj) => "team" in obj,
					get: (obj) => obj.team
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			if (_metadata) Object.defineProperty(this, Symbol.metadata, {
				enumerable: true,
				configurable: true,
				writable: true,
				value: _metadata
			});
		}
		store = __runInitializers(this, _instanceExtraInitializers);
		cwdOf;
		options;
		/**
		* @param ctx - owning Cordis context.
		* @param store - journal this service reads.
		* @param options - session directory, context budget and swarm directory resolvers.
		*/
		constructor(ctx, store, options = {}) {
			super(ctx, MISSION_NAMESPACE);
			this.store = store;
			this.options = options;
			this.cwdOf = options.cwdOf ?? (() => null);
		}
		/**
		* Read one conversation's mission card.
		* @param sessionId - target session, authorized by the gateway.
		* @param signal - cancellation channel owned by the gateway.
		* @returns the snapshot JSON (empty snapshot when no mission exists).
		*/
		async snapshot(sessionId, signal) {
			signal.throwIfAborted();
			const cwd = typeof sessionId === "string" ? await this.cwdOf(sessionId) : null;
			return missionSnapshotText(this.store, sessionId, await headOf(cwd ?? process.cwd()), this.options.policy?.());
		}
		/**
		* Read the read-only neighbours for one conversation: swarm board, tower missions
		* and the context budget. Every adapter degrades to null on its own.
		* @param sessionId - target session, authorized by the gateway.
		* @param signal - cancellation channel owned by the gateway.
		* @returns JSON of `TeamView`.
		*/
		async team(sessionId, signal) {
			signal.throwIfAborted();
			if (typeof sessionId !== "string" || sessionId.trim() === "") throw new Error("sessionId is required");
			const view = await collectTeam(sessionId, {
				cwdOf: (id) => this.cwdOf(id),
				...this.options.contextOf === void 0 ? {} : { contextOf: (id) => this.options.contextOf?.(id, signal) ?? null },
				...this.options.subagentsOf === void 0 ? {} : { subagentsOf: this.options.subagentsOf },
				...this.options.swarmStateDir === void 0 ? {} : { swarmStateDir: this.options.swarmStateDir },
				signal
			});
			return JSON.stringify(view);
		}
	};
})();
// src/host/cwd.ts
/**
* Resolve the working directory of a Session for mission tools, the command and the
* panel Remote reader.
*
* The mission ledger is tied to the Session's project directory: relative file
* evidence resolves against it and measured evidence binds to its git HEAD. The
* platform's `workingDirectory` service is authoritative, but it must not be the only
* source:
*
* - A live Agent's Session carries the immutable header cwd and the effective
*   `workingDirectory` projection (which follows `workspace-root/change`). Reading
*   those first works even when the service mounted after this plugin or the Agent is
*   not in the service registry.
* - A cold Session has no Agent and is usually absent from `sessions.get`; its
*   projections and header are still available through `sessionQuery.observeSession`.
* - Only when the Session has no recorded project at all does the platform fall back to
*   its deployment default, which is what `workingDirectory.ensure`/`get` would return.
*
* Every service is passed in by the caller at call time (never cached at plugin apply
* time); all failures degrade to `null` so callers can report a named error instead of
* silently binding evidence to the Host process cwd.
*
* @module @jiyr0119/dsh-mission-deck/host/cwd
*/
/** A non-empty directory string. */
function isUsableDirectory(value) {
	return typeof value === "string" && value.trim() !== "";
}
/** Read the effective `workingDirectory` projection of a live Session, when recorded. */
function projectionDirectory(session, projections) {
	if (session === null || session === void 0 || projections?.getProjections === void 0) return null;
	try {
		const directory = projections.getProjections(session, ["workingDirectory"])?.values?.workingDirectory;
		return isUsableDirectory(directory) ? directory : null;
	} catch {
		return null;
	}
}
/** Read the immutable project directory from a Session header. */
function headerDirectory(session) {
	const directory = session?.header?.cwd;
	return isUsableDirectory(directory) ? directory : null;
}
/** The Session's effective directory: the projection first, then the original project. */
function sessionDirectory(session, projections) {
	return projectionDirectory(session, projections) ?? headerDirectory(session);
}
/** Validate/repair a live Agent's directory through the platform service. */
async function ensuredDirectory(agent, workingDirectory) {
	if (agent === null || agent === void 0 || workingDirectory?.ensure === void 0) return null;
	try {
		const directory = await workingDirectory.ensure(agent);
		return isUsableDirectory(directory) ? directory : null;
	} catch {
		return null;
	}
}
/**
* Resolve one live Agent's directory without requiring the workingDirectory service.
* @param agent - the Agent carried by a tool call or returned by `agents.get`.
* @param services - services read at call time.
* @returns the directory, or null when no source knows it.
*/
async function resolveAgentCwd(agent, services) {
	if (agent === null || agent === void 0) return null;
	const live = agent;
	const fromSession = sessionDirectory(live.session ?? agent, services.sessionProjections);
	if (fromSession !== null) return fromSession;
	const ensured = await ensuredDirectory(agent, services.workingDirectory);
	if (ensured !== null) return ensured;
	const id = live.id;
	if (typeof id === "string" && id !== "") return resolveSessionCwd(id, {
		...services,
		agents: void 0
	});
	return null;
}
/**
* Resolve one Session's directory.
*
* Order: live Agent (projection/header → ensure) → live Session projection/header →
* `workingDirectory.get` for a Session with no recorded project → cold observation
* (`projectionMode: 'all'`, projection/header). A cold observation is always disposed.
* @param sessionId - target conversation.
* @param services - services read at call time.
* @returns the directory, or null when no source knows it.
*/
async function resolveSessionCwd(sessionId, services) {
	if (typeof sessionId !== "string" || sessionId === "") return null;
	const agents = services.agents;
	if (agents?.get !== void 0) try {
		const agent = await agents.get(sessionId);
		if (agent !== null && agent !== void 0) {
			const fromSession = sessionDirectory(agent.session ?? agent, services.sessionProjections);
			if (fromSession !== null) return fromSession;
			const ensured = await ensuredDirectory(agent, services.workingDirectory);
			if (ensured !== null) return ensured;
		}
	} catch {}
	const sessions = services.sessions;
	if (sessions?.get !== void 0) try {
		const session = sessions.get(sessionId);
		if (session !== null && session !== void 0) {
			const fromSession = sessionDirectory(session, services.sessionProjections);
			if (fromSession !== null) return fromSession;
			const directory = services.workingDirectory?.get?.(session);
			if (isUsableDirectory(directory)) return directory;
		}
	} catch {}
	const query = services.sessionQuery;
	if (query?.observeSession !== void 0) {
		let observation = null;
		try {
			observation = await query.observeSession(sessionId, { projectionMode: "all" });
			const fromProjection = observation.projections?.values?.workingDirectory;
			if (isUsableDirectory(fromProjection)) return fromProjection;
			const fromHeader = observation.header?.cwd;
			if (isUsableDirectory(fromHeader)) return fromHeader;
		} catch {} finally {
			disposeObservation(observation);
		}
	}
	return null;
}
// src/index.ts
/**
* Standing instruction that makes the ledger self-enforcing.
*
* Without it v0.1 depended on the model remembering to call the tools; with it every
* session is told, once, when a mission is expected. It is short on purpose: a long
* paragraph per request would cost more than the card saves.
*/
const USAGE_NUDGE = [
	"任务舱：多步骤交付任务先调 mission_start 冻结验收；需要计划时调 mission_plan 记录（审批用 DSH /plan，不阻塞证据/关闭）；",
	"每完成可验证的一步调 mission_evidence（test/file/commit/review 为实测，note 不算；Git 仓库自动绑定 HEAD，无指纹不算覆盖，HEAD 变了证据标 stale）；",
	"需要复核时调 mission_review（review: required 时交付必须有新鲜 pass 裁决）；",
	"声称完成前调 mission_status；收尾调 mission_close，delivered 需全部验收有新鲜实测证据（acceptance: user 时还要用户确认），否则用 partial/abandoned 并在 summary 说明。"
].join("");
/** Persisted settings, in form order. */
const Config = z.object({
	dataDir: z.string().default("").volatile(),
	maxAcceptance: z.number().default(12).min(1).max(12).step(1).volatile(),
	acceptance: z.string().default("auto").volatile(),
	review: z.string().default("off").volatile(),
	reviewProvider: z.string().default("spawn").volatile()
});
/**
* Read the close checks from the live config.
* @param config - resolved settings.
* @returns a getter for the current close policy (`acceptance` / `review`).
*/
function closePolicyOf(config) {
	return () => ({
		acceptance: String(readField(config.acceptance, "auto")).trim().toLowerCase() === "user" ? "user" : "auto",
		review: String(readField(config.review, "off")).trim().toLowerCase() === "required" ? "required" : "off"
	});
}
/** Option labels of the human acceptance question; only the exact accept label records. */
const ACCEPT_LABEL = "接受交付 · Accept delivery";
const REJECT_LABEL = "暂不接受 · Keep open";
/**
* Launch a reviewer subagent through the platform's subagents service.
*
* The reviewer runs in its own child session and is told, in the brief, to answer only
* through `mission_verdict`; the mapping written by `mission_review` is the only thing
* that lets that child session record a verdict.
* @param ctx - plugin context.
* @param provider - subagent provider name.
* @returns a starter that returns the child session id, or null when unavailable.
*/
function reviewerStarter(ctx, provider) {
	return async (request) => {
		const subagents = ctx.get("subagents");
		if (subagents?.startActivation === void 0 || request.agent === void 0) return null;
		try {
			const childId = (await subagents.startActivation({
				provider: provider(),
				label: `mission-review-${request.missionId}`,
				parent: request.agent,
				delivery: "parent",
				signal: request.signal ?? new AbortController().signal,
				prompt: [{
					type: "text",
					text: request.brief
				}]
			}))?.childId;
			return typeof childId === "string" && childId !== "" ? { reviewerSessionId: childId } : null;
		} catch (error) {
			console.warn("[mission-deck] could not start the reviewer subagent:", error);
			return null;
		}
	};
}
/**
* Resolve the `userQuestions` service lazily on every question: the service may mount
* after this plugin, and an unavailable service must report `unavailable`, never
* auto-accept.
* @param ctx - plugin context.
* @returns the acceptance channel.
*/
function userAcceptance(ctx) {
	return async (question) => {
		const questions = ctx.get("userQuestions");
		if (questions?.ask === void 0) return {
			approved: false,
			unavailable: true
		};
		try {
			const record = await questions.ask({
				agent: question.agent,
				signal: question.signal,
				questions: [{
					id: "mission-deck-accept",
					header: "交付确认",
					question: `接受任务 ${question.missionId} 的交付？`,
					detail: [
						`目标：${question.goal.slice(0, 200)}`,
						`验收：${question.covered}/${question.total} 条有新鲜实测证据${question.summary === null ? "" : `；结论：${question.summary}`}`,
						`接受会记录为这一次交付的确认（摘要 ${question.digest}）；不接受可继续补证据，或用 partial/abandoned 结案。`
					].join("\n"),
					options: [{
						label: ACCEPT_LABEL,
						description: "记录人类接受，任务以 delivered 关闭。"
					}, {
						label: REJECT_LABEL,
						description: "不记录接受，任务保持打开。"
					}]
				}]
			});
			const choice = (Array.isArray(record) ? record : Array.isArray(record?.answers) ? record.answers : []).find((item) => typeof item === "object" && item !== null && item.id === "mission-deck-accept");
			const selected = Array.isArray(choice?.selected) ? choice.selected : [];
			return { approved: selected.length === 1 && selected[0] === ACCEPT_LABEL && !choice?.custom };
		} catch (error) {
			if ((error?.cause?.code ?? error?.code) === "ASK_CANCELLED") return {
				approved: false,
				cancelled: true
			};
			console.warn("[mission-deck] userQuestions.ask failed:", error);
			return {
				approved: false,
				unavailable: true
			};
		}
	};
}
/** Plugin entry consumed by the Cordis Loader. */
var src_default = {
	Config,
	/**
	* Register the tool set and the command.
	* @param ctx - the plugin's Cordis context.
	* @param config - resolved settings.
	*/
	apply(ctx, config = {}) {
		const configured = readField(config.dataDir, "").trim();
		const store = new MissionStore(configured === "" ? defaultJournalDir() : configured);
		const closePolicy = closePolicyOf(config);
		const cwdServices = () => ({
			workingDirectory: ctx.get("workingDirectory"),
			sessions: ctx.get("sessions"),
			agents: ctx.get("agents"),
			sessionProjections: ctx.get("sessionProjections"),
			sessionQuery: ctx.get("sessionQuery")
		});
		const contextOf = async (sessionId, signal) => {
			const live = readContextBudget(ctx.get("sessions"), ctx.get("sessionProjections"), sessionId, ctx.get("tokenMeter"));
			if (live !== null) return live;
			const query = ctx.get("sessionQuery");
			if (query?.observeSession === void 0) return null;
			let observation = null;
			try {
				observation = await query.observeSession(sessionId, signal === void 0 ? {} : { signal });
				return contextBudgetFromValues(observation.projections?.values);
			} catch {
				return null;
			} finally {
				if (observation !== null) disposeObservation(observation);
			}
		};
		const subagentsOf = async (sessionId, signal) => {
			const controller = new AbortController();
			const abort = () => controller.abort();
			if (signal?.aborted === true) controller.abort();
			else signal?.addEventListener("abort", abort, { once: true });
			const timer = setTimeout(abort, 2e3);
			try {
				return await readSubagents(ctx.get("subagents"), sessionId, controller.signal);
			} finally {
				clearTimeout(timer);
				signal?.removeEventListener("abort", abort);
			}
		};
		/** Async session directory, resolved from the Session itself or a cold observation. */
		const cwdOfSession = async (sessionId) => resolveSessionCwd(sessionId, cwdServices());
		/** Directory of the live Agent carried by one tool call. */
		const cwdOfAgent = async (agent) => resolveAgentCwd(agent, cwdServices());
		try {
			new MissionDeckService(ctx, store, {
				cwdOf: cwdOfSession,
				contextOf,
				subagentsOf,
				swarmStateDir: defaultSwarmStateDir(),
				policy: closePolicy
			});
		} catch (error) {
			console.error("[mission-deck] Remote service unavailable; the sidebar panel will show a retry line:", error);
		}
		try {
			ctx.inject(["tools"], (scope) => {
				const tools = scope;
				const disposers = [];
				const startReview = reviewerStarter(ctx, () => {
					const configured = readField(config.reviewProvider, "spawn").trim();
					return configured === "" ? "spawn" : configured;
				});
				for (const tool of createTools(store, config, {
					cwd: (exec) => cwdOfAgent(exec?.agent),
					askAcceptance: userAcceptance(ctx),
					startReview
				})) try {
					disposers.push(tools.tools.register(tool));
				} catch (error) {
					console.error("[mission-deck] tool registration failed:", tool.name, error);
				}
				ctx.effect(() => () => {
					for (const dispose of disposers) try {
						dispose();
					} catch {}
				});
			});
		} catch (error) {
			console.error("[mission-deck] tools service unavailable; mission tools are off:", error);
		}
		try {
			ctx.inject(["commands"], (scope) => {
				const dispose = scope.commands.register(createDeckCommand(store, {
					cwdOf: (sessionId, agent) => agent === void 0 ? cwdOfSession(sessionId) : cwdOfAgent(agent),
					policy: closePolicy,
					maxAcceptance: () => Math.min(Math.max(1, Math.trunc(readField(config.maxAcceptance, 12))), 12)
				}));
				ctx.effect(() => () => {
					try {
						dispose();
					} catch {}
				});
			});
		} catch (error) {
			console.error("[mission-deck] commands service unavailable; /deck is off:", error);
		}
		try {
			ctx.inject(["systemPrompt"], (scope) => {
				const systemPrompt = scope.systemPrompt;
				if (systemPrompt?.section === void 0) return;
				const dispose = systemPrompt.section({
					name: "mission-deck:usage",
					order: 16e3,
					text: USAGE_NUDGE
				});
				ctx.effect(() => () => {
					try {
						dispose?.();
					} catch {}
				});
			});
		} catch (error) {
			console.error("[mission-deck] systemPrompt service unavailable; the usage nudge is off:", error);
		}
	}
};
export { Config, src_default as default };
