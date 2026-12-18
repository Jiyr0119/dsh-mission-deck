window.__ModuleLoader__.load({
	id: "@jiyr0119/dsh-mission-deck",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/shared.ts
		/**
		* Values and wire types shared by both halves. This module must stay dependency-free:
		* the client half is bundled for the browser, and the bundle-purity plugin rejects
		* platform imports other than the loader externals.
		*/
		/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
		const PACKAGE_NAME = "@jiyr0119/dsh-mission-deck";
		/** Tools whose result the chat card replaces. */
		const CARD_TOOL_NAMES = [
			"mission_start",
			"mission_evidence",
			"mission_status"
		];
		/**
		* Parse a snapshot a tool returned.
		* @param text - tool result text.
		* @returns the snapshot, or null when the text is not one.
		*/
		function parseSnapshot(text) {
			try {
				const value = JSON.parse(text);
				if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
				const record = value;
				if (record.v !== 1) return null;
				if (!Array.isArray(record.acceptance) || !Array.isArray(record.evidence)) return null;
				return record;
			} catch {
				return null;
			}
		}
		// src/client/card.tsx
		const COLORS = {
			text: "var(--dsw-alias-text-primary, #e8eaf0)",
			muted: "var(--dsw-alias-text-secondary, #98a1b2)",
			faint: "var(--dsw-alias-text-tertiary, #6b7383)",
			line: "var(--dsw-alias-border-secondary, rgba(255,255,255,.1))",
			panel: "var(--dsw-alias-bg-secondary, #171a21)",
			accent: "var(--dsw-alias-brand-primary, #5b9dff)",
			green: "var(--dsw-alias-state-success-primary, #3ecf8e)",
			amber: "var(--dsw-alias-state-warning-primary, #e6b450)",
			red: "var(--dsw-alias-state-error-primary, #f16d6d)"
		};
		const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
		/** Join every text part of a tool result block. */
		function textOfBlock(block) {
			if (block === void 0 || !Array.isArray(block.content)) return "";
			return block.content.filter((part) => part !== null && typeof part === "object" && part.type === "text" && typeof part.text === "string").map((part) => part.text).join("");
		}
		/** A small rounded label. */
		function Chip({ children, tone = "neutral" }) {
			const color = tone === "green" ? COLORS.green : tone === "amber" ? COLORS.amber : tone === "red" ? COLORS.red : COLORS.muted;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				style: {
					fontSize: 10.5,
					padding: "1px 7px",
					borderRadius: 999,
					border: `1px solid ${tone === "neutral" ? COLORS.line : color}`,
					color,
					whiteSpace: "nowrap"
				},
				children
			});
		}
		/** One acceptance row. */
		function AcceptanceRow({ item, t }) {
			const mark = item.covered ? "✓" : item.selfOnly ? "~" : "○";
			const color = item.covered ? COLORS.green : item.selfOnly ? COLORS.amber : COLORS.faint;
			const tail = item.covered ? item.evidence.join(", ") : item.selfOnly ? t("card.self") : t("card.noEvidence");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					padding: "3px 0",
					fontSize: 12.5
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							color,
							width: 12,
							flex: "none",
							textAlign: "center"
						},
						children: mark
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							color: item.covered ? COLORS.muted : COLORS.text,
							flex: 1,
							minWidth: 0
						},
						children: item.text
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10.5,
							color
						},
						children: tail
					})
				]
			});
		}
		/** One evidence row. */
		function EvidenceRow({ record, t }) {
			const tone = record.stale ? COLORS.amber : record.self ? COLORS.amber : COLORS.muted;
			const meta = record.stale ? t("card.stale") : record.self ? t("card.self") : record.tip !== null ? record.tip : "";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					padding: "3px 6px",
					borderRadius: 6,
					fontSize: 11.5,
					background: record.stale ? "rgba(230,180,80,.08)" : "transparent",
					boxShadow: record.stale ? `inset 2px 0 0 ${COLORS.amber}` : "none"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10,
							color: tone,
							minWidth: 46
						},
						children: record.kind
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontFamily: MONO,
							color: COLORS.muted,
							flex: 1,
							minWidth: 0,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap"
						},
						children: record.ref
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontSize: 10.5,
							color: tone,
							whiteSpace: "nowrap"
						},
						children: meta
					})
				]
			});
		}
		/**
		* Render one mission card.
		* @param props - tool row phase, result block and translate seat.
		* @returns the card, or a plain text fallback for a result this card cannot read.
		*/
		function MissionCard(props) {
			const t = props.t ?? ((key) => key);
			const text = textOfBlock(props.block);
			if ((props.phase ?? "start") !== "result") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					fontSize: 12,
					color: COLORS.muted,
					padding: "4px 2px"
				},
				children: t("card.running")
			});
			const snapshot = parseSnapshot(text);
			if (snapshot === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					fontFamily: MONO,
					fontSize: 11,
					color: COLORS.faint,
					whiteSpace: "pre-wrap",
					padding: "4px 2px"
				},
				children: text
			});
			if (snapshot.empty === true) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					fontSize: 12,
					color: COLORS.muted,
					padding: "4px 2px"
				},
				children: t("card.empty")
			});
			const delivered = snapshot.status === "delivered";
			const covered = snapshot.acceptance.filter((item) => item.covered).length;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					border: `1px solid ${COLORS.line}`,
					borderRadius: 10,
					background: COLORS.panel,
					padding: "10px 12px",
					display: "flex",
					flexDirection: "column",
					gap: 8,
					maxWidth: 640
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "flex-start",
							gap: 8
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								flex: 1,
								minWidth: 0
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									fontSize: 13,
									fontWeight: 600,
									color: COLORS.text,
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap"
								},
								children: snapshot.goal
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									fontFamily: MONO,
									fontSize: 10.5,
									color: COLORS.faint,
									marginTop: 2
								},
								children: [
									snapshot.id,
									" · ",
									t("card.frozen")
								]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
							tone: delivered ? "green" : "neutral",
							children: delivered ? t("status.delivered") : t("status.active")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							fontSize: 10.5,
							letterSpacing: ".06em",
							color: COLORS.faint,
							marginBottom: 3
						},
						children: [
							t("card.acceptance"),
							" ",
							covered,
							"/",
							snapshot.acceptance.length
						]
					}), snapshot.acceptance.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AcceptanceRow, {
						item,
						t
					}, item.id))] }),
					snapshot.evidence.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							fontSize: 10.5,
							letterSpacing: ".06em",
							color: COLORS.faint,
							marginBottom: 3
						},
						children: [
							t("card.evidence"),
							" ",
							snapshot.counts.evidence,
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: { marginLeft: 8 },
								children: [
									t("card.measured"),
									" ",
									snapshot.counts.measured,
									" · ",
									t("card.self"),
									" ",
									snapshot.counts.self,
									" · ",
									t("card.stale"),
									" ",
									snapshot.counts.stale
								]
							})
						]
					}), snapshot.evidence.slice(-6).map((record) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceRow, {
						record,
						t
					}, record.id))] })
				]
			});
		}
		// src/client/locales.ts
		/**
		* Card dictionaries. Kept in the bundle so the card renders before the locale service
		* answers (and on a host without one).
		*/
		/** Locale ids this plugin ships. */
		const LOCALE_IDS = ["en", "zh"];
		/** All dictionaries, keyed by locale id. */
		const DICTS = {
			en: {
				"card.running": "reading the mission card…",
				"card.empty": "No mission in this conversation yet.",
				"card.frozen": "goal frozen",
				"card.acceptance": "Acceptance",
				"card.evidence": "Evidence",
				"card.measured": "measured",
				"card.self": "self-report",
				"card.stale": "stale",
				"card.noEvidence": "no evidence",
				"status.active": "In progress",
				"status.delivered": "Delivered"
			},
			zh: {
				"card.running": "正在读取任务卡…",
				"card.empty": "这个会话还没有任务。",
				"card.frozen": "目标已冻结",
				"card.acceptance": "验收",
				"card.evidence": "证据",
				"card.measured": "实测",
				"card.self": "自述",
				"card.stale": "stale",
				"card.noEvidence": "无证据",
				"status.active": "进行中",
				"status.delivered": "已交付"
			}
		};
		// src/client/register-slot.ts
		/** A no-op used for every skipped or failed registration. */
		const NOOP = () => {};
		const PREFIX = `[${PACKAGE_NAME}]`;
		/** Human-readable cell for log lines: the slot itself, or its id/key. */
		function describeCell(kind, options) {
			if (kind === "keyed") return `slot "${options.name}" (key "${String(options.key)}")`;
			if (kind === "list" || kind === "hoc") return `slot "${options.name}" (id "${String(options.id)}")`;
			return `slot "${options.name}"`;
		}
		/** Whether this entry was registered by this very package (a duplicate apply). */
		function isOwnEntry(entry) {
			return entry.module === "@jiyr0119/dsh-mission-deck" || entry.registrant === "@jiyr0119/dsh-mission-deck";
		}
		/** The same-priority occupant of the target cell, if the ledger can be read. */
		function findOccupant(slots, options, priority, kind) {
			if (typeof slots.entries !== "function") return void 0;
			return slots.entries(options.name).find((entry) => {
				if ((entry.options.priority ?? 0) !== priority) return false;
				if (kind === "keyed") return entry.options.key === options.key;
				if (kind === "list" || kind === "hoc") return entry.options.id === options.id;
				return true;
			});
		}
		/**
		* Register one component into a platform slot, safely.
		*
		* @param ctx - the context whose fiber owns the registration (a service-scoped
		*   context when the surface only makes sense while that service is mounted).
		* @param slots - the platform `slots` service.
		* @param options - registration options; pass `priority` explicitly and explain why.
		* @param component - the slot component.
		* @returns idempotent disposer; the registration is also owned by `ctx.effect()`.
		*/
		function registerSlot(ctx, slots, options, component) {
			const priority = options.priority ?? 0;
			const spec = typeof slots.spec === "function" ? slots.spec(options.name) : void 0;
			if (typeof slots.spec === "function" && spec === void 0) console.warn(`${PREFIX} ${describeCell(void 0, options)} is not declared yet; waiting for its owner package (check dsh.client.inject)`);
			const occupant = findOccupant(slots, options, priority, spec?.kind);
			if (occupant !== void 0) {
				if (isOwnEntry(occupant)) console.warn(`${PREFIX} ${describeCell(spec?.kind, options)} is already registered by this package; skipping duplicate apply`);
				else console.error(`${PREFIX} ${describeCell(spec?.kind, options)} is already occupied at priority ${priority} by ${occupant.module ?? occupant.registrant ?? "another package"}; choose a fresh id/key or an explicit replacement priority`);
				return NOOP;
			}
			let disposeRegistration;
			let disposeInjection;
			let disposed = false;
			const dispose = () => {
				if (disposed) return;
				disposed = true;
				const current = disposeRegistration;
				disposeRegistration = void 0;
				const stop = disposeInjection;
				disposeInjection = void 0;
				for (const cleanup of [current, stop]) {
					if (cleanup === void 0) continue;
					try {
						cleanup();
					} catch (error) {
						console.warn(`${PREFIX} cleanup for ${describeCell(spec?.kind, options)} failed:`, error);
					}
				}
			};
			try {
				ctx.effect(() => {
					const injected = slots.inject(options.name, () => {
						try {
							const registered = slots.register({
								...options,
								priority
							}, component);
							disposeRegistration = typeof registered === "function" ? registered : void 0;
							return disposeRegistration ?? NOOP;
						} catch (error) {
							console.error(`${PREFIX} ${describeCell(spec?.kind, options)} registration failed; this surface is unavailable:`, error);
							return NOOP;
						}
					});
					disposeInjection = typeof injected === "function" ? injected : void 0;
					return disposeInjection ?? dispose;
				});
			} catch (error) {
				console.error(`${PREFIX} ${describeCell(spec?.kind, options)} could not be mounted on the caller fiber:`, error);
			}
			return dispose;
		}
		// src/client/index.tsx
		/**
		* 任务舱 / Mission Deck — browser half.
		*
		* One contribution: a keyed `tool.call.toolview` entry per mission tool, so the chat
		* renders the card instead of a raw JSON row. There is no sidebar tab in v0.1 on
		* purpose — the card follows the conversation, and a panel is a later milestone.
		*
		* Registration goes through `registerSlot()`, which owns the explicit priority, the
		* duplicate-apply guard and the catch that keeps a delayed-declaration failure from
		* becoming a boot-fatal microtask.
		*
		* @module @jiyr0119/dsh-mission-deck/client
		*/
		/** Locale namespace: unique per plugin, never a built-in id. */
		const NS = "dsh-mission-deck";
		/**
		* Shadowing rank for the keyed slot.
		*
		* The cell is the key (the wire tool name), which only this plugin registers for, so a
		* dynamic bundle's negative rank is enough to win over any shipped default. Stated
		* explicitly because omitting it leaves a second live copy colliding at the default.
		*/
		const SLOT_PRIORITY = -1;
		/** Services this plugin needs before `apply()` runs. */
		const inject = ["slots", "locale"];
		/**
		* Mount the card registrations.
		* @param ctx - the browser plugin context.
		*/
		function apply(ctx) {
			let translate = (key) => DICTS.zh[key] ?? DICTS.en[key] ?? key;
			try {
				const locale = ctx.get("locale");
				if (locale !== void 0) {
					for (const id of LOCALE_IDS) locale.register(NS, id, DICTS[id]);
					const bound = locale.bind(NS);
					translate = (key) => {
						try {
							const value = bound(key);
							return typeof value === "string" && value !== "" ? value : DICTS.zh[key] ?? key;
						} catch {
							return DICTS.zh[key] ?? key;
						}
					};
				}
			} catch (error) {
				console.warn(`[${NS}] locale service unavailable; card falls back to bundled dictionaries`, error);
			}
			const slots = ctx.get("slots");
			if (slots === void 0) {
				console.warn(`[${NS}] slots service unavailable; the mission card will not mount`);
				return;
			}
			for (const tool of CARD_TOOL_NAMES) try {
				const component = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionCard, {
					...props,
					t: props.t ?? translate
				});
				registerSlot(ctx, slots, {
					name: "tool.call.toolview",
					key: tool,
					priority: SLOT_PRIORITY,
					locale: NS
				}, component);
			} catch (error) {
				console.error(`[${NS}] card registration failed for ${tool}:`, error);
			}
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
