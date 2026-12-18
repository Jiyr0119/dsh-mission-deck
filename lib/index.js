import z from "@deepseek-ai/schemastery";
import { mkdir, open, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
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
/** A snapshot of an empty conversation: no mission was ever started here. */
function emptySnapshot() {
	return {
		v: 1,
		empty: true,
		id: "",
		goal: "",
		status: "active",
		createdAt: "",
		updatedAt: "",
		acceptance: [],
		evidence: [],
		counts: {
			evidence: 0,
			measured: 0,
			self: 0,
			stale: 0
		}
	};
}
/** The JSON string a tool returns; the card parses the same text. */
function encodeSnapshot(snapshot) {
	return JSON.stringify(snapshot);
}
/** Text card used by `/deck status` and by hosts without the client card. */
function formatCard(snapshot) {
	if (snapshot.empty === true) return "这个会话还没有任务。用 `/deck <目标>` 或 `mission_start` 开一个。";
	const lines = [];
	const status = snapshot.status === "delivered" ? "已交付" : "进行中";
	lines.push(`任务 ${snapshot.id} · ${status}`);
	lines.push(`目标  ${snapshot.goal}`);
	lines.push("");
	lines.push(`验收  ${snapshot.acceptance.filter((item) => item.covered).length}/${snapshot.acceptance.length}`);
	for (const item of snapshot.acceptance) {
		const mark = item.covered ? "✓" : item.selfOnly ? "~" : "○";
		const tail = item.covered ? item.evidence.join(", ") : item.selfOnly ? "自述，无实测" : "无证据";
		lines.push(`  ${mark} ${item.text}  [${tail}]`);
	}
	if (snapshot.evidence.length > 0) {
		lines.push("");
		lines.push(`证据  ${snapshot.counts.evidence}（实测 ${snapshot.counts.measured} / 自述 ${snapshot.counts.self} / stale ${snapshot.counts.stale}）`);
		for (const record of snapshot.evidence) {
			const flag = record.stale ? " [stale]" : record.self ? " [自述]" : "";
			const tip = record.tip === null ? "" : ` @${record.tip}`;
			lines.push(`  ${record.kind}  ${record.ref}${tip}${flag}`);
		}
	}
	return lines.join("\n");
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
	const safe = sessionId.replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, 160);
	return safe === "" ? "anonymous" : safe;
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
		const handle = await open(this.fileFor(sessionId), "a", 384);
		try {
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
/** A short git-style sha. */
const SHA = /^[0-9a-f]{7,40}$/iu;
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
	return tip.toLowerCase() !== head.toLowerCase();
}
/**
* Replay journal events into mission state.
* @param events - parsed journal lines, in write order.
* @returns the mission, or null when no `mission/started` event exists.
*/
function replay(events) {
	let id = null;
	let goal = "";
	let acceptance = [];
	let createdAt = "";
	let updatedAt = "";
	let closed = false;
	const evidence = [];
	for (const event of events) {
		updatedAt = event.at;
		if (event.kind === "mission/started" && id === null) {
			if (typeof event.missionId !== "string" || typeof event.goal !== "string") continue;
			id = event.missionId;
			goal = event.goal;
			createdAt = event.at;
			const raw = event.acceptance;
			acceptance = Array.isArray(raw) ? raw.filter((item) => typeof item === "string" && item.trim() !== "") : [];
			continue;
		}
		if (event.kind === "mission/evidence" && id !== null) {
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
			evidence.push({
				id: typeof record.id === "string" ? record.id : `e-${evidence.length + 1}`,
				kind,
				ref: record.ref,
				tip: typeof record.tip === "string" && record.tip.trim() !== "" ? record.tip.trim() : null,
				note: typeof record.note === "string" && record.note.trim() !== "" ? record.note.trim() : null,
				acceptance: Array.isArray(record.acceptance) ? record.acceptance.filter((item) => typeof item === "number" && Number.isInteger(item)) : [],
				at: event.at
			});
			continue;
		}
		if (event.kind === "mission/closed" && id !== null) closed = true;
	}
	if (id === null) return null;
	return {
		id,
		goal,
		acceptance,
		evidence,
		createdAt,
		updatedAt,
		closed
	};
}
/**
* Project mission state into the card snapshot.
* @param state - replayed state.
* @param head - current HEAD sha, or null.
* @param now - ISO-8601 timestamp used when state has no activity yet.
* @returns the snapshot both the tool result and the card render.
*/
function snapshotOf(state, head, now) {
	const evidence = state.evidence.map((record) => ({
		id: record.id,
		kind: record.kind,
		ref: record.ref,
		tip: record.tip,
		note: record.note,
		self: record.kind === "note",
		stale: isStale(record.tip, head),
		at: record.at
	}));
	const acceptance = state.acceptance.map((text, index) => {
		const id = index + 1;
		const claims = state.evidence.filter((record) => record.acceptance.includes(id));
		const covered = claims.filter((record) => record.kind !== "note" && !isStale(record.tip, head)).length > 0;
		return {
			id,
			text,
			covered,
			evidence: claims.map((record) => record.kind === "note" ? "自述" : record.ref),
			selfOnly: !covered && claims.length > 0
		};
	});
	const measured = evidence.filter((record) => !record.self && !record.stale);
	const status = acceptance.every((item) => item.covered) ? "delivered" : "active";
	return {
		v: 1,
		id: state.id,
		goal: state.goal,
		status,
		createdAt: state.createdAt,
		updatedAt: state.updatedAt === "" ? now : state.updatedAt,
		acceptance,
		evidence,
		counts: {
			evidence: evidence.length,
			measured: measured.length,
			self: evidence.filter((record) => record.self).length,
			stale: evidence.filter((record) => record.stale).length
		}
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
// src/host/tools.ts
/**
* The three tools v0.1 ships.
*
* Deliberate limits:
* - `mission_start` freezes the goal and acceptance criteria; nothing can add a
*   criterion later, so `delivered` cannot be reached by moving the line.
* - `mission_evidence` accepts a `tip` (a commit or file fingerprint). Only a sha-like
*   tip can go stale, and `note` is always a self-report: it never covers a criterion.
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
* Read `git rev-parse --short HEAD` best-effort.
* @param cwd - directory to run git in.
* @returns the short sha, or null when git is absent or this is not a repository.
*/
function headOf(cwd = process.cwd()) {
	return new Promise((resolve) => {
		execFile("git", [
			"rev-parse",
			"--short",
			"HEAD"
		], {
			cwd,
			timeout: 800,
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
/** Read the calling session id from the platform exec object. */
function sessionOf(exec, fallback) {
	const agent = exec?.agent;
	if (typeof agent?.id === "string" && agent.id !== "") return agent.id;
	if (fallback !== void 0) return fallback();
	throw new Error("mission-deck: the calling session is unavailable; mission tools need an agent");
}
/** Clamp one string argument after trimming. */
function textArg(value, field, max) {
	if (typeof value !== "string") throw new Error(`${field} must be a string`);
	const text = value.trim();
	if (text === "") throw new Error(`${field} must not be empty`);
	if (text.length > max) throw new Error(`${field} is longer than ${max} characters`);
	return text;
}
/**
* Build the v0.1 tool set.
* @param store - journal used by every tool.
* @param config - live settings.
* @param options - test seams for HEAD, clock and session id.
* @returns the three tools, in registration order.
*/
function createTools(store, config = {}, options = {}) {
	const head = options.head ?? (() => headOf());
	const now = options.now ?? (() => /* @__PURE__ */ new Date());
	const maxAcceptance = () => {
		const configured = readField(config.maxAcceptance, 12);
		return Math.min(Math.max(1, Math.trunc(configured)), 12);
	};
	const append = async (sessionId, event) => {
		await store.append(sessionId, {
			v: 1,
			at: now().toISOString(),
			...event
		});
	};
	return [
		{
			name: "mission_start",
			description: "Open a mission in this conversation: freeze the user's goal and 1-12 acceptance criteria before doing any work. The criteria cannot be added to later, so \"delivered\" cannot be reached by moving the line. Returns a mission card snapshot (JSON). Call it only when the user asked for a multi-step deliverable; a one-line answer needs no mission.",
			parameters: {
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
						items: { type: "string" },
						minItems: 1,
						maxItems: 12
					}
				}
			},
			output: textOutput,
			async execute(args, exec) {
				const input = args ?? {};
				const sessionId = sessionOf(exec, options.sessionId);
				const goal = textArg(input.goal, "goal", GOAL_MAX);
				if (!Array.isArray(input.acceptance)) throw new Error("acceptance must be an array of strings");
				const acceptance = input.acceptance.map((item) => textArg(item, "acceptance item", 200)).slice(0, maxAcceptance());
				if (acceptance.length === 0) throw new Error("acceptance needs at least one criterion");
				const { events } = await store.read(sessionId);
				const existing = replay(events);
				if (existing !== null && !existing.closed) throw new Error(`this conversation already has mission ${existing.id}; inspect it with mission_status instead of opening a second one`);
				const id = `m-${now().getTime().toString(36)}-${Math.floor(Math.random() * 1296).toString(36).padStart(2, "0")}`;
				await append(sessionId, {
					kind: "mission/started",
					missionId: id,
					goal,
					acceptance
				});
				const state = replay(await store.read(sessionId).then((read) => read.events));
				if (state === null) throw new Error("mission journal did not replay after start");
				return encodeSnapshot(snapshotOf(state, await head(), now().toISOString()));
			}
		},
		{
			name: "mission_evidence",
			description: "Record one piece of evidence against the open mission. A measured kind (test, file, commit, review) can cover acceptance criteria; `note` is a self-report and never counts as proof. Pass `tip` with the commit or file fingerprint the evidence was produced at, so it is marked stale once the tree moves. Returns the updated card snapshot (JSON).",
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
						description: "Optional fingerprint (short git sha or file hash) this evidence was produced at; enables stale detection."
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
				if (typeof kind !== "string" || !EVIDENCE_KINDS.includes(kind)) throw new Error(`kind must be one of ${EVIDENCE_KINDS.join(", ")}`);
				const ref = textArg(input.ref, "ref", 400);
				const tip = input.tip === void 0 ? null : textArg(input.tip, "tip", 120);
				const note = input.note === void 0 ? null : textArg(input.note, "note", 800);
				const { events } = await store.read(sessionId);
				const state = replay(events);
				if (state === null) throw new Error("no mission in this conversation; call mission_start first");
				if (state.closed) throw new Error(`mission ${state.id} is closed; start a new one`);
				const covered = Array.isArray(input.acceptance) ? input.acceptance.map((item) => {
					if (typeof item !== "number" || !Number.isInteger(item)) throw new Error("acceptance ids must be integers");
					if (item < 1 || item > state.acceptance.length) throw new Error(`acceptance id ${item} is outside 1..${state.acceptance.length}`);
					return item;
				}) : [];
				await append(sessionId, {
					kind: "mission/evidence",
					evidence: {
						id: `e-${state.evidence.length + 1}`,
						kind,
						ref,
						tip,
						note,
						acceptance: covered
					}
				});
				const next = replay(await store.read(sessionId).then((read) => read.events));
				if (next === null) throw new Error("mission journal did not replay after evidence");
				return encodeSnapshot(snapshotOf(next, await head(), now().toISOString()));
			}
		},
		{
			name: "mission_status",
			description: "Read the mission card for this conversation: frozen criteria, which are covered by measured evidence, and which evidence has gone stale. Returns an empty snapshot (JSON) when no mission was started here. Call it before claiming a task is done.",
			parameters: {
				type: "object",
				additionalProperties: false,
				properties: {}
			},
			output: textOutput,
			async execute(_args, exec) {
				const sessionId = sessionOf(exec, options.sessionId);
				const { events } = await store.read(sessionId);
				const state = replay(events);
				if (state === null) return encodeSnapshot(emptySnapshot());
				return encodeSnapshot(snapshotOf(state, await head(), now().toISOString()));
			}
		}
	];
}
// src/host/command.ts
/**
* `/deck` — the read-only face of the mission card.
*
* The command deliberately cannot start a mission. A slash command runs on the UI side
* and never reaches the model, so a mission created here would leave the model unaware
* of the goal it is expected to satisfy. Starting is a tool call (`mission_start`), which
* keeps the model and the card on the same record. The command answers one question:
* "what did we promise, and what proves it?"
*
* @module @jiyr0119/dsh-mission-deck/host/command
*/
/** One-line usage text. */
const USAGE = [
	"任务舱命令：",
	"  /deck status   查看当前会话的任务卡（验收、证据、stale）",
	"  /deck help     显示这段说明",
	"",
	"开始任务不用命令：直接在对话里说你要交付什么，模型会调用 mission_start 冻结目标与验收标准。"
].join("\n");
/**
* Build the `/deck` command.
* @param store - journal the command reads.
* @returns the command definition.
*/
function createDeckCommand(store) {
	return {
		name: "deck",
		description: "Show this conversation's mission card: frozen acceptance criteria and the evidence behind them",
		input: { hint: "status | help" },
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
			if (request === "status") {
				const { events } = await store.read(sessionId);
				const state = replay(events);
				if (state === null) return {
					kind: "success",
					text: "这个会话还没有任务。"
				};
				return {
					kind: "success",
					text: formatCard(snapshotOf(state, null, (/* @__PURE__ */ new Date()).toISOString()))
				};
			}
			return {
				kind: "error",
				text: `未知子命令：${request}。\n\n${USAGE}`
			};
		}
	};
}
// src/index.ts
/** Persisted settings, in form order. */
const Config = z.object({
	dataDir: z.string().default("").volatile(),
	maxAcceptance: z.number().default(12).min(1).max(12).step(1).volatile()
});
/** Plugin entry consumed by the Cordis Loader. */
var src_default = {
	Config,
	/**
	* Register the tool set and the command.
	* @param ctx - the plugin's Cordis context.
	* @param config - resolved settings.
	*/
	apply(ctx, config = {}) {
		const configured = typeof config.dataDir === "string" ? config.dataDir.trim() : "";
		const store = new MissionStore(configured === "" ? defaultJournalDir() : configured);
		try {
			ctx.inject(["tools"], (scope) => {
				const tools = scope;
				const disposers = [];
				for (const tool of createTools(store, config)) try {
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
				const dispose = scope.commands.register(createDeckCommand(store));
				ctx.effect(() => () => {
					try {
						dispose();
					} catch {}
				});
			});
		} catch (error) {
			console.error("[mission-deck] commands service unavailable; /deck is off:", error);
		}
	}
};
export { Config, src_default as default };
