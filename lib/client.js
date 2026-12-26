window.__ModuleLoader__.load({
	id: "@jiyr0119/dsh-mission-deck",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/shared.ts
		/**
		* Values and wire types shared by both halves. This module must stay dependency-free:
		* the client half is bundled for the browser, and the bundle-purity plugin rejects
		* platform imports other than the loader externals.
		*/
		/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
		const PACKAGE_NAME = "@jiyr0119/dsh-mission-deck";
		/** Right-sidebar tab kind handed to `sidebarRight.openTab`. */
		const TAB_KIND = "mission-deck";
		/** Typert Remote namespace of the Host panel service. */
		const MISSION_NAMESPACE = "jiyr0119MissionDeck";
		/** Tools whose result the chat card replaces. */
		const CARD_TOOL_NAMES = [
			"mission_start",
			"mission_evidence",
			"mission_status",
			"mission_close",
			"mission_plan",
			"mission_review"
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
				const counts = record.counts ?? {
					evidence: 0,
					measured: 0,
					self: 0,
					stale: 0,
					unverifiable: 0
				};
				const acceptance = record.acceptance.map((item) => ({
					id: typeof item?.id === "number" ? item.id : 0,
					text: typeof item?.text === "string" ? item.text : "",
					covered: item?.covered === true,
					evidence: Array.isArray(item?.evidence) ? item.evidence : [],
					selfOnly: item?.selfOnly === true,
					expired: item?.expired === true,
					unverifiable: item?.unverifiable === true
				}));
				return {
					closed: false,
					outcome: null,
					summary: null,
					history: Array.isArray(record.history) ? record.history : [],
					...record,
					canClose: record.canClose === true,
					uncovered: Array.isArray(record.uncovered) ? record.uncovered : acceptance.filter((item) => !item.covered).map((item) => item.id),
					plan: record.plan ?? null,
					acceptedBy: record.acceptedBy === "user" || record.acceptedBy === "auto" ? record.acceptedBy : null,
					resumedFrom: typeof record.resumedFrom === "string" ? record.resumedFrom : null,
					review: record.review ?? null,
					counts: {
						evidence: typeof counts.evidence === "number" ? counts.evidence : 0,
						measured: typeof counts.measured === "number" ? counts.measured : 0,
						self: typeof counts.self === "number" ? counts.self : 0,
						stale: typeof counts.stale === "number" ? counts.stale : 0,
						unverifiable: typeof counts.unverifiable === "number" ? counts.unverifiable : 0
					},
					acceptance,
					evidence: record.evidence.map((item) => ({
						id: typeof item?.id === "string" ? item.id : "",
						kind: item?.kind ?? "note",
						ref: typeof item?.ref === "string" ? item.ref : "",
						tip: typeof item?.tip === "string" ? item.tip : null,
						note: typeof item?.note === "string" ? item.note : null,
						self: item?.self === true,
						stale: item?.stale === true,
						unverifiable: item?.unverifiable === true,
						at: typeof item?.at === "string" ? item.at : ""
					}))
				};
			} catch {
				return null;
			}
		}
		/**
		* Parse a team snapshot the Host returned.
		* @param text - JSON text.
		* @returns the view, or null when it is not one.
		*/
		function parseTeamView(text) {
			try {
				const value = JSON.parse(text);
				if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
				const record = value;
				if (record.v !== 1) return null;
				return {
					v: 1,
					readAt: typeof record.readAt === "string" ? record.readAt : "",
					swarm: record.swarm ?? null,
					tower: record.tower ?? null,
					context: record.context ?? null
				};
			} catch {
				return null;
			}
		}
		// src/client/card.tsx
		const COLORS$2 = {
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
			const color = tone === "green" ? COLORS$2.green : tone === "amber" ? COLORS$2.amber : tone === "red" ? COLORS$2.red : COLORS$2.muted;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				style: {
					fontSize: 10.5,
					padding: "1px 7px",
					borderRadius: 999,
					border: `1px solid ${tone === "neutral" ? COLORS$2.line : color}`,
					color,
					whiteSpace: "nowrap"
				},
				children
			});
		}
		/** One acceptance row. */
		function AcceptanceRow({ item, t }) {
			const unverifiable = item.unverifiable === true;
			const mark = item.covered ? "✓" : item.expired ? "!" : item.selfOnly ? "~" : unverifiable ? "?" : "○";
			const color = item.covered ? COLORS$2.green : item.expired || item.selfOnly || unverifiable ? COLORS$2.amber : COLORS$2.faint;
			const tail = item.covered ? item.evidence.join(", ") : item.expired ? t("card.expired") : item.selfOnly ? t("card.self") : unverifiable ? t("card.unverifiable") : t("card.noEvidence");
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
							color: item.covered ? COLORS$2.muted : COLORS$2.text,
							flex: 1,
							minWidth: 60,
							overflowWrap: "anywhere"
						},
						children: item.text
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10.5,
							color,
							maxWidth: "46%",
							flexShrink: 1,
							minWidth: 0,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap"
						},
						children: tail
					})
				]
			});
		}
		/** One evidence row. */
		function EvidenceRow({ record, t }) {
			const unverifiable = record.unverifiable === true;
			const tone = unverifiable || record.stale || record.self ? COLORS$2.amber : COLORS$2.muted;
			const meta = record.stale ? t("card.stale") : unverifiable ? t("card.unverifiable") : record.self ? t("card.self") : record.tip !== null && record.tip !== void 0 ? record.tip : "";
			const flagged = unverifiable || record.stale;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					padding: "3px 6px",
					borderRadius: 6,
					fontSize: 11.5,
					background: flagged ? "color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e6b450) 8%, transparent)" : "transparent",
					boxShadow: flagged ? `inset 2px 0 0 ${COLORS$2.amber}` : "none"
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
							color: COLORS$2.muted,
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
		/** Resolve the status label key and chip tone shared by the full and compact cards. */
		function statusOf(snapshot) {
			if (snapshot.closed) return snapshot.outcome === "delivered" ? {
				key: "status.delivered",
				tone: "green"
			} : snapshot.outcome === "partial" ? {
				key: "status.partial",
				tone: "amber"
			} : {
				key: "status.abandoned",
				tone: "red"
			};
			return snapshot.status === "delivered" ? {
				key: "status.ready",
				tone: "green"
			} : {
				key: "status.active",
				tone: "neutral"
			};
		}
		/**
		* Render the compact one-line summary used by the high-frequency mission tools.
		*
		* It keeps the status chip, a truncated goal, the coverage count, the evidence count and
		* an amber unverifiable count when there is one. Acceptance text and evidence refs stay
		* out of the chat row; the full card (or the `mission_status` / sidebar panel) shows them.
		* @param props - snapshot and translate seat.
		* @returns one line of summary markup.
		*/
		function MissionCompactView({ snapshot, t }) {
			const covered = snapshot.acceptance.filter((item) => item.covered).length;
			const { key: statusKey, tone: statusTone } = statusOf(snapshot);
			const evidenceCount = snapshot.counts.evidence;
			const unverifiableCount = snapshot.counts.unverifiable ?? 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-compact": true,
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					border: `1px solid ${COLORS$2.line}`,
					borderRadius: 8,
					background: COLORS$2.panel,
					padding: "6px 10px",
					fontSize: 12,
					maxWidth: 640,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
						tone: statusTone,
						children: t(statusKey)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						title: snapshot.goal,
						style: {
							flex: 1,
							minWidth: 0,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap",
							color: COLORS$2.text
						},
						children: snapshot.goal
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10.5,
							color: COLORS$2.faint,
							flex: "none",
							whiteSpace: "nowrap"
						},
						children: [
							t("card.acceptance"),
							" ",
							covered,
							"/",
							snapshot.acceptance.length
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10.5,
							color: COLORS$2.faint,
							flex: "none",
							whiteSpace: "nowrap"
						},
						children: [
							t("card.evidence"),
							" ",
							evidenceCount
						]
					}),
					unverifiableCount > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10.5,
							color: COLORS$2.amber,
							flex: "none",
							whiteSpace: "nowrap"
						},
						children: [
							t("card.unverifiable"),
							" ",
							unverifiableCount
						]
					})
				]
			});
		}
		/**
		* Render one mission card.
		* @param props - tool row phase, result block, translate seat and compact flag.
		* @returns the card, or a plain text fallback for a result this card cannot read.
		*/
		function MissionCard(props) {
			const t = props.t ?? ((key) => key);
			const text = textOfBlock(props.block);
			if ((props.phase ?? "start") !== "result") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					fontSize: 12,
					color: COLORS$2.muted,
					padding: "4px 2px"
				},
				children: t("card.running")
			});
			const snapshot = parseSnapshot(text);
			if (snapshot === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					fontFamily: MONO,
					fontSize: 11,
					color: COLORS$2.faint,
					whiteSpace: "pre-wrap",
					padding: "4px 2px"
				},
				children: text
			});
			if (snapshot.empty === true) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					fontSize: 12,
					color: COLORS$2.muted,
					padding: "4px 2px"
				},
				children: t("card.empty")
			});
			if (props.compact === true) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionCompactView, {
				snapshot,
				t
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionCardView, {
				snapshot,
				t
			});
		}
		/**
		* Render the card body from one snapshot.
		* @param props - snapshot and translate seat.
		* @returns the card.
		*/
		function MissionCardView({ snapshot, t }) {
			const covered = snapshot.acceptance.filter((item) => item.covered).length;
			const { key: statusKey, tone: statusTone } = statusOf(snapshot);
			const unverifiableCount = snapshot.counts.unverifiable ?? 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					border: `1px solid ${COLORS$2.line}`,
					borderRadius: 10,
					background: COLORS$2.panel,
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
									color: COLORS$2.text,
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap"
								},
								children: snapshot.goal
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									fontFamily: MONO,
									fontSize: 10.5,
									color: COLORS$2.faint,
									marginTop: 2
								},
								children: [
									snapshot.id,
									" · ",
									t("card.frozen")
								]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
							tone: statusTone,
							children: t(statusKey)
						})]
					}),
					snapshot.closed && snapshot.summary !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							fontSize: 12,
							color: COLORS$2.muted,
							borderLeft: `2px solid ${COLORS$2.line}`,
							paddingLeft: 8
						},
						children: snapshot.summary
					}),
					snapshot.review !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							fontSize: 11.5,
							color: COLORS$2.muted
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 10.5,
									letterSpacing: ".06em",
									color: COLORS$2.faint
								},
								children: t("card.review")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									fontSize: 10.5,
									color: snapshot.review.status === "passed" && snapshot.review.fresh ? COLORS$2.green : snapshot.review.status === "objected" && snapshot.review.fresh ? COLORS$2.red : COLORS$2.amber
								},
								children: [t(`review.${snapshot.review.status}`), snapshot.review.fresh ? "" : ` · ${t("review.stale")}`]
							}),
							snapshot.review.reason !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									minWidth: 0,
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap",
									color: COLORS$2.faint
								},
								children: snapshot.review.reason
							})
						]
					}),
					snapshot.resumedFrom !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							fontSize: 10.5,
							color: COLORS$2.faint
						},
						children: [
							t("card.resumed"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: { fontFamily: MONO },
								children: snapshot.resumedFrom
							})
						]
					}),
					snapshot.plan !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							fontSize: 11.5,
							color: COLORS$2.muted
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 10.5,
									letterSpacing: ".06em",
									color: COLORS$2.faint
								},
								children: t("card.plan")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									fontFamily: MONO,
									fontSize: 10.5
								},
								children: ["#", snapshot.plan.planId]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 10.5,
									color: snapshot.plan.status === "approved" ? COLORS$2.green : snapshot.plan.status === "rejected" ? COLORS$2.red : COLORS$2.amber
								},
								children: t(`plan.${snapshot.plan.status}`)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									color: COLORS$2.faint,
									fontSize: 10.5
								},
								children: t("card.steps").replace("{n}", String(snapshot.plan.steps.length))
							})
						]
					}),
					snapshot.closed && snapshot.outcome === "delivered" && snapshot.acceptedBy !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							fontSize: 10.5,
							color: COLORS$2.faint
						},
						children: [
							t("card.accepted"),
							": ",
							t(`accepted.${snapshot.acceptedBy}`)
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							fontSize: 10.5,
							letterSpacing: ".06em",
							color: COLORS$2.faint,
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
							color: COLORS$2.faint,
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
									snapshot.counts.stale,
									" · ",
									t("card.unverifiable"),
									" ",
									unverifiableCount
								]
							})
						]
					}), snapshot.evidence.slice(-6).map((record) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceRow, {
						record,
						t
					}, record.id))] }),
					snapshot.history.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							fontSize: 10.5,
							color: COLORS$2.faint,
							display: "flex",
							gap: 6,
							flexWrap: "wrap"
						},
						children: snapshot.history.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: { fontFamily: MONO },
							children: [
								item.id,
								" · ",
								item.outcome === null ? t("card.closed") : t(`status.${item.outcome}`),
								" · ",
								item.covered,
								"/",
								item.total
							]
						}, item.id))
					})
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
				"star.ask": "⭐ Drop a Star if it helped — it makes the author's day",
				"star.cta": "★ Give a Star",
				"card.running": "reading the mission card…",
				"card.empty": "No mission in this conversation yet.",
				"card.frozen": "goal frozen",
				"card.acceptance": "Acceptance",
				"card.evidence": "Evidence",
				"card.measured": "measured",
				"card.self": "self-report",
				"card.stale": "stale",
				"card.unverifiable": "Unverifiable",
				"card.noEvidence": "no evidence",
				"card.expired": "evidence expired (stale)",
				"card.plan": "Plan",
				"dock.label": "Mission",
				"dock.open": "Open card ↗",
				"card.resumed": "resumed from",
				"card.steps": "{n} steps",
				"card.closed": "closed",
				"panel.retry": "Retry",
				"card.review": "Review",
				"review.requested": "waiting for reviewer",
				"review.passed": "passed",
				"review.objected": "objected",
				"review.stale": "stale, needs a new review",
				"plan.pending": "pending (pre-v0.8 journal)",
				"plan.recorded": "recorded",
				"plan.approved": "approved (pre-v0.8 journal)",
				"plan.rejected": "rejected (pre-v0.8 journal)",
				"card.accepted": "accepted by",
				"accepted.user": "the user",
				"accepted.auto": "auto",
				"status.ready": "Ready to close",
				"status.active": "In progress",
				"status.delivered": "Delivered",
				"status.partial": "Partially delivered",
				"tab.title": "Missions",
				"panel.title": "Mission card",
				"panel.readonly": "read-only",
				"panel.refresh": "Refresh",
				"panel.loading": "reading the card…",
				"panel.empty": "No mission in this conversation yet. Say what you want delivered and the model will open a card.",
				"panel.error": "Could not read the card",
				"panel.noSession": "No conversation selected.",
				"panel.hint": "The card is read from the Host journal for this conversation; /deck status prints the same card in chat, /deck export writes Markdown.",
				"panel.staleRead": "last refresh failed; showing the previous card",
				"team.title": "Team · read-only",
				"team.context": "Context",
				"team.swarm": "Swarm",
				"team.tower": "Tower missions",
				"team.towerEmpty": "No missions in this repository.",
				"team.active": "active",
				"team.closed": "stopped",
				"team.posts": "posts on the board:",
				"team.none": "No swarm, tower or context data found (optional).",
				"status.abandoned": "Abandoned"
			},
			zh: {
				"star.ask": "⭐ 顺手留颗 Star，作者能高兴一整天",
				"star.cta": "★ 给一颗 Star",
				"card.running": "正在读取任务卡…",
				"card.empty": "这个会话还没有任务。",
				"card.frozen": "目标已冻结",
				"card.acceptance": "验收",
				"card.evidence": "证据",
				"card.measured": "实测",
				"card.self": "自述",
				"card.stale": "stale",
				"card.unverifiable": "不可验证",
				"card.noEvidence": "无证据",
				"card.expired": "证据已过期",
				"card.plan": "计划",
				"dock.label": "任务",
				"dock.open": "打开任务卡 ↗",
				"card.resumed": "续接自",
				"card.steps": "{n} 步",
				"card.closed": "已关闭",
				"panel.retry": "重试",
				"card.review": "复核",
				"review.requested": "等待复核",
				"review.passed": "通过",
				"review.objected": "有异议",
				"review.stale": "已过期，需重新复核",
				"plan.pending": "待批准（旧日志）",
				"plan.recorded": "已记录",
				"plan.approved": "已批准（旧日志）",
				"plan.rejected": "已驳回（旧日志）",
				"card.accepted": "交付接受",
				"accepted.user": "用户确认",
				"accepted.auto": "自动",
				"status.ready": "待确认交付",
				"status.active": "进行中",
				"status.delivered": "已交付",
				"status.partial": "部分交付",
				"tab.title": "任务",
				"panel.title": "任务卡",
				"panel.readonly": "只读账本",
				"panel.refresh": "刷新",
				"panel.loading": "正在读取任务卡…",
				"panel.empty": "这个会话还没有任务。在对话里说你要交付什么，模型会开一张卡。",
				"panel.error": "读取任务卡失败",
				"panel.noSession": "未选中会话。",
				"panel.hint": "卡片由 Host 从本会话的任务日志读出；/deck status 在聊天里打印同一张卡，/deck export 导出 Markdown。",
				"panel.staleRead": "最近一次刷新失败，显示的是上一张卡",
				"team.title": "团队 · 只读",
				"team.context": "上下文",
				"team.swarm": "蜂群",
				"team.tower": "Tower 任务",
				"team.towerEmpty": "这个仓库还没有 Tower 任务。",
				"team.active": "进行中",
				"team.closed": "已停止",
				"team.posts": "公告板帖子数",
				"team.none": "未检测到 swarm / tower / context 数据（可选）。",
				"status.abandoned": "已放弃"
			}
		};
		// src/client/panel.tsx
		/**
		* The right-sidebar mission panel.
		*
		* Session scope hands the component `sessionId`, `t` (because the entry registers
		* `locale`) and the injected `snapshot`/`team` callbacks. The panel polls every 2.5
		* seconds while mounted and re-reads immediately when the session changes; a failed read
		* keeps the last good view visible and shows a retry line underneath, so a transient
		* Remote mount gap never blanks the tab.
		*
		* The mission card is v0.1/v0.2 behaviour. The "team" block below it is the v0.3
		* read-only adapter layer: swarm board, tower missions and the context budget, each
		* optional and each degrading to nothing when its plugin is absent.
		*
		* @module @jiyr0119/dsh-mission-deck/client/panel
		*/
		/** How often the panel re-reads the card while it is open. */
		const POLL_MS$1 = 2500;
		/** Repository the Star CTA points at. A plain external link: no request, no Remote call. */
		const REPO_URL = "https://github.com/Jiyr0119/dsh-mission-deck";
		const COLORS$1 = {
			muted: "var(--dsw-alias-text-secondary, #98a1b2)",
			faint: "var(--dsw-alias-text-tertiary, #6b7383)",
			line: "var(--dsw-alias-border-secondary, rgba(255,255,255,.1))",
			accent: "var(--dsw-alias-brand-primary, #5b9dff)",
			green: "var(--dsw-alias-state-success-primary, #3ecf8e)",
			amber: "var(--dsw-alias-state-warning-primary, #e6b450)",
			red: "var(--dsw-alias-state-error-primary, #f16d6d)"
		};
		/** Compact token count. */
		function fmtTokens(value) {
			return value >= 1e3 ? `${(value / 1e3).toFixed(1)}k` : String(value);
		}
		/** Colour for one tower mission status. */
		function towerStatusColor(status) {
			if (status === "merged" || status === "completed") return COLORS$1.green;
			if (status === "blocked" || status === "abandoned") return COLORS$1.red;
			if (status === "active" || status === "paused") return COLORS$1.accent;
			return COLORS$1.faint;
		}
		/**
		* Read-only neighbours: context budget, swarm board, tower missions.
		* @param props - team view and translate seat.
		* @returns the block, or a muted "none found" line.
		*/
		function TeamSection({ team, t }) {
			const { swarm, tower, context } = team;
			if (swarm === null && tower === null && context === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				style: {
					fontSize: 11,
					color: COLORS$1.faint,
					margin: 0
				},
				children: t("team.none")
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					flexDirection: "column",
					gap: 8
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							fontSize: 10.5,
							letterSpacing: ".06em",
							color: COLORS$1.faint
						},
						children: t("team.title")
					}),
					context !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							justifyContent: "space-between",
							fontSize: 11,
							color: COLORS$1.muted
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("team.context") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							context.pct,
							"% · ",
							fmtTokens(context.used),
							"/",
							fmtTokens(context.window)
						] })]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							height: 5,
							borderRadius: 999,
							background: "var(--dsw-alias-border-secondary, rgba(255,255,255,.08))",
							overflow: "hidden",
							marginTop: 4
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: {
							width: `${context.pct}%`,
							height: "100%",
							background: context.pct >= 80 ? COLORS$1.amber : COLORS$1.accent
						} })
					})] }),
					swarm !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							border: `1px solid ${COLORS$1.line}`,
							borderRadius: 8,
							padding: "8px 10px",
							display: "flex",
							flexDirection: "column",
							gap: 6
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									display: "flex",
									alignItems: "center",
									gap: 6,
									fontSize: 12
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: { fontWeight: 600 },
										children: t("team.swarm")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											color: COLORS$1.muted,
											flex: 1,
											minWidth: 0,
											overflow: "hidden",
											textOverflow: "ellipsis",
											whiteSpace: "nowrap"
										},
										children: swarm.title
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											fontSize: 10,
											color: swarm.closed ? COLORS$1.faint : COLORS$1.green
										},
										children: swarm.closed ? t("team.closed") : t("team.active")
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									display: "flex",
									flexWrap: "wrap",
									gap: 4
								},
								children: swarm.members.map((member) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										fontSize: 10.5,
										fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
										border: `1px solid ${COLORS$1.line}`,
										borderRadius: 999,
										padding: "1px 6px",
										color: member.state === "running" ? COLORS$1.green : COLORS$1.muted
									},
									children: [
										"@",
										member.name,
										" · ",
										member.role
									]
								}, member.name))
							}),
							swarm.latest !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									fontSize: 11,
									color: COLORS$1.muted,
									lineHeight: 1.5
								},
								children: [
									"@",
									swarm.latest.from,
									": ",
									swarm.latest.text
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									fontSize: 10.5,
									color: COLORS$1.faint
								},
								children: [
									t("team.posts"),
									" ",
									swarm.postCount
								]
							})
						]
					}),
					tower !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							border: `1px solid ${COLORS$1.line}`,
							borderRadius: 8,
							padding: "8px 10px",
							display: "flex",
							flexDirection: "column",
							gap: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									fontWeight: 600,
									fontSize: 12
								},
								children: t("team.tower")
							}),
							tower.missions.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									fontSize: 11,
									color: COLORS$1.faint
								},
								children: t("team.towerEmpty")
							}),
							tower.missions.map((mission) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									display: "flex",
									alignItems: "baseline",
									gap: 6,
									fontSize: 11.5
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
											fontSize: 10,
											color: towerStatusColor(mission.status),
											flex: "none"
										},
										children: mission.status
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											flex: 1,
											minWidth: 0,
											overflow: "hidden",
											textOverflow: "ellipsis",
											whiteSpace: "nowrap",
											color: COLORS$1.muted
										},
										children: mission.title
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: {
											fontSize: 10.5,
											color: COLORS$1.faint,
											flex: "none"
										},
										children: [
											mission.totalTasks - mission.openTasks,
											"/",
											mission.totalTasks
										]
									})
								]
							}, mission.id))
						]
					})
				]
			});
		}
		/**
		* Render the mission panel.
		* @param props - session id, translate seat and Host reads.
		* @returns the panel.
		*/
		function MissionPanel(props) {
			const { sessionId, t } = props;
			const snapshotRef = (0, react.useRef)(props.snapshot);
			snapshotRef.current = props.snapshot;
			const teamRef = (0, react.useRef)(props.team);
			teamRef.current = props.team;
			const alive = (0, react.useRef)(true);
			const sessionRef = (0, react.useRef)(sessionId);
			sessionRef.current = sessionId;
			const seqRef = (0, react.useRef)(0);
			const [state, setState] = (0, react.useState)({ phase: "idle" });
			const load = (0, react.useCallback)(async () => {
				if (typeof sessionId !== "string" || sessionId === "") {
					setState({ phase: "idle" });
					return;
				}
				const target = sessionId;
				const seq = ++seqRef.current;
				setState((previous) => previous.snapshot === void 0 ? { phase: "loading" } : previous);
				const [outcome, teamOutcome] = await Promise.all([snapshotRef.current(target), teamRef.current(target)]);
				if (!alive.current || sessionRef.current !== target || seq !== seqRef.current) return;
				if (outcome.ok) setState((previous) => ({
					phase: "ready",
					snapshot: outcome.snapshot,
					...teamOutcome.ok ? { team: teamOutcome.team } : previous.team === void 0 ? {} : { team: previous.team }
				}));
				else setState((previous) => previous.snapshot === void 0 ? {
					phase: "error",
					error: outcome.error
				} : {
					phase: "ready",
					snapshot: previous.snapshot,
					error: outcome.error,
					...previous.team === void 0 ? {} : { team: previous.team }
				});
			}, [sessionId]);
			(0, react.useEffect)(() => {
				alive.current = true;
				load();
				const timer = setInterval(() => {
					if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					load();
				}, POLL_MS$1);
				return () => {
					alive.current = false;
					clearInterval(timer);
				};
			}, [load]);
			const refresh = () => {
				load();
			};
			const session = typeof sessionId === "string" && sessionId !== "";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					padding: "12px 14px",
					display: "flex",
					flexDirection: "column",
					gap: 10,
					height: "100%",
					overflow: "auto",
					boxSizing: "border-box"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 13,
									fontWeight: 600
								},
								children: t("panel.title")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 10.5,
									color: COLORS$1.faint,
									border: `1px solid ${COLORS$1.line}`,
									borderRadius: 999,
									padding: "1px 7px"
								},
								children: t("panel.readonly")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: { flex: 1 } }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: refresh,
								"aria-label": t("panel.refresh"),
								style: {
									fontSize: 11.5,
									color: COLORS$1.muted,
									background: "transparent",
									border: `1px solid ${COLORS$1.line}`,
									borderRadius: 7,
									padding: "5px 10px",
									minHeight: 26,
									cursor: "pointer"
								},
								children: t("panel.refresh")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"aria-live": "polite",
						"aria-busy": state.phase === "loading",
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 10
						},
						children: [
							!session && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									fontSize: 12.5,
									color: COLORS$1.muted,
									margin: 0
								},
								children: t("panel.noSession")
							}),
							session && state.phase === "loading" && state.snapshot === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									fontSize: 12.5,
									color: COLORS$1.muted,
									margin: 0
								},
								children: t("panel.loading")
							}),
							session && state.phase === "error" && state.snapshot === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
								role: "alert",
								style: {
									fontSize: 12.5,
									color: COLORS$1.red,
									margin: 0
								},
								children: [
									t("panel.error"),
									": ",
									state.error ?? ""
								]
							}),
							session && state.snapshot !== void 0 && state.snapshot.empty === true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									fontSize: 12.5,
									color: COLORS$1.muted,
									margin: 0,
									lineHeight: 1.6
								},
								children: t("panel.empty")
							}),
							session && state.snapshot !== void 0 && state.snapshot.empty !== true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionCardView, {
								snapshot: state.snapshot,
								t
							}),
							session && state.snapshot !== void 0 && state.snapshot.empty !== true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									fontSize: 11,
									color: COLORS$1.faint,
									margin: 0,
									lineHeight: 1.6
								},
								children: t("panel.hint")
							}),
							session && state.team !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamSection, {
								team: state.team,
								t
							}),
							state.error !== void 0 && state.snapshot !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									display: "flex",
									alignItems: "center",
									gap: 8,
									fontSize: 11,
									color: COLORS$1.amber
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
									t("panel.staleRead"),
									": ",
									state.error
								] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: refresh,
									style: {
										fontSize: 11,
										color: COLORS$1.amber,
										background: "transparent",
										border: `1px solid ${COLORS$1.amber}`,
										borderRadius: 7,
										padding: "4px 9px",
										minHeight: 24,
										cursor: "pointer"
									},
									children: t("panel.retry")
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-star": true,
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: 8,
							marginTop: "auto",
							paddingTop: 10,
							borderTop: `1px solid ${COLORS$1.line}`
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								flex: "1 1 160px",
								minWidth: 0,
								fontSize: 12,
								lineHeight: 1.5,
								color: COLORS$1.muted
							},
							children: t("star.ask")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
							href: REPO_URL,
							target: "_blank",
							rel: "noreferrer",
							style: {
								flex: "none",
								display: "inline-flex",
								alignItems: "center",
								justifyContent: "center",
								height: 28,
								padding: "0 12px",
								border: `1px solid ${COLORS$1.line}`,
								borderRadius: 8,
								background: "transparent",
								color: COLORS$1.accent,
								fontSize: 12,
								textDecoration: "none",
								whiteSpace: "nowrap",
								cursor: "pointer"
							},
							children: t("star.cta")
						})]
					})
				]
			});
		}
		// src/client/dock.tsx
		/**
		* The input-dock mission strip (v0.7).
		*
		* Registered in `conversation.input.dock` — full-width entries above the composer card,
		* the same place dsh-service-console puts its background-services bar. Shown only while
		* the current conversation has an open mission: status, goal, coverage, and a button
		* that opens the full card in the right sidebar. The strip never opens the sidebar tab
		* by itself; the user clicks the button when they want the detail (v0.7 removed the
		* auto-open that used to steal focus on the first mission).
		*
		* @module @jiyr0119/dsh-mission-deck/client/dock
		*/
		/** How often the strip re-reads the card while the conversation is open. */
		const POLL_MS = 3e3;
		const COLORS = {
			muted: "var(--dsw-alias-text-secondary, #98a1b2)",
			faint: "var(--dsw-alias-text-tertiary, #6b7383)",
			line: "var(--dsw-alias-border-secondary, rgba(255,255,255,.1))",
			panel: "var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))",
			green: "var(--dsw-alias-state-success-primary, #3ecf8e)",
			amber: "var(--dsw-alias-state-warning-primary, #e6b450)",
			red: "var(--dsw-alias-state-error-primary, #f16d6d)",
			accent: "var(--dsw-alias-brand-primary, #5b9dff)"
		};
		/**
		* Whether the strip should be shown for a snapshot.
		*
		* Only an in-progress mission gets the strip. No mission, an empty snapshot, or a
		* closed mission hides it — including when a read falls back to the most recently
		* closed mission. A delivered-but-not-yet-closed mission still shows as "ready to close".
		* @param snapshot - current snapshot, or null before the first read.
		* @returns true when the strip belongs on screen.
		*/
		function dockVisible(snapshot) {
			return snapshot !== null && snapshot.empty !== true && snapshot.closed !== true;
		}
		/**
		* Render the one-line mission strip, or nothing when there is no open mission.
		* @param props - snapshot, translate seat and open action.
		* @returns the strip or null.
		*/
		function MissionDockView({ snapshot, t, onOpen }) {
			if (snapshot === null || !dockVisible(snapshot)) return null;
			const covered = snapshot.acceptance.filter((item) => item.covered).length;
			const statusKey = snapshot.closed ? snapshot.outcome === "delivered" ? "status.delivered" : snapshot.outcome === "partial" ? "status.partial" : "status.abandoned" : snapshot.status === "delivered" ? "status.ready" : "status.active";
			const statusColor = snapshot.closed ? snapshot.outcome === "delivered" ? COLORS.green : snapshot.outcome === "partial" ? COLORS.amber : COLORS.red : snapshot.status === "delivered" ? COLORS.green : COLORS.accent;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-dock": true,
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					padding: "6px 10px",
					margin: "0 0 6px",
					borderRadius: 10,
					border: `1px solid ${COLORS.line}`,
					background: COLORS.panel,
					fontSize: 12,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontSize: 10.5,
							letterSpacing: ".06em",
							color: COLORS.faint,
							flex: "none"
						},
						children: t("dock.label")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontSize: 10.5,
							color: statusColor,
							border: `1px solid ${statusColor}`,
							borderRadius: 999,
							padding: "1px 7px",
							flex: "none"
						},
						children: t(statusKey)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						title: snapshot.goal,
						style: {
							flex: 1,
							minWidth: 0,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap",
							color: COLORS.muted
						},
						children: snapshot.goal
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							fontSize: 10.5,
							color: COLORS.faint,
							flex: "none"
						},
						children: [
							covered,
							"/",
							snapshot.acceptance.length
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							try {
								onOpen?.();
							} catch {}
						},
						style: {
							flex: "none",
							fontSize: 11,
							color: COLORS.muted,
							background: "transparent",
							border: `1px solid ${COLORS.line}`,
							borderRadius: 7,
							padding: "4px 9px",
							minHeight: 24,
							cursor: "pointer"
						},
						children: t("dock.open")
					})
				]
			});
		}
		/**
		* Render the live mission strip: poll the Host and hand the snapshot to the view.
		* The strip never opens the sidebar on its own; only the button does.
		* @param props - session id, translate seat, Host read and open action.
		* @returns the strip or null while there is no open mission.
		*/
		function MissionDock(props) {
			const { sessionId, t } = props;
			const snapshotRef = (0, react.useRef)(props.snapshot);
			snapshotRef.current = props.snapshot;
			const openRef = (0, react.useRef)(props.openDeck);
			openRef.current = props.openDeck;
			const alive = (0, react.useRef)(true);
			const sessionRef = (0, react.useRef)(sessionId);
			sessionRef.current = sessionId;
			const [snapshot, setSnapshot] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				alive.current = true;
				setSnapshot(null);
				if (typeof sessionId !== "string" || sessionId === "") return () => {
					alive.current = false;
				};
				const load = async () => {
					const outcome = await snapshotRef.current(sessionId);
					if (!alive.current || sessionRef.current !== sessionId) return;
					if (outcome.ok) setSnapshot(outcome.snapshot);
				};
				load();
				const timer = setInterval(() => {
					if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					load();
				}, POLL_MS);
				return () => {
					alive.current = false;
					clearInterval(timer);
				};
			}, [sessionId]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionDockView, {
				snapshot,
				t,
				onOpen: () => openRef.current?.()
			});
		}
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
		// src/client/remote.ts
		/**
		* Client-side access to the `mission` Remote namespace.
		*
		* Third-party namespaces are not statically known to the client bundle, so the plugin
		* mounts its own Host-for-Client contribution: `ctx.remote.$mount(contribution)`. Once
		* mounted, the namespace appears as `ctx.remote[MISSION_NAMESPACE]`, which is how the
		* panel waits for it instead of racing the mount.
		*
		* The descriptor is handwritten because the official Typert generator only supports the
		* DSH monorepo layout. The invocation shape is the generated one: a strict codec
		* (`mode: 'strict'` plus a `create()` factory) per parameter and for the result.
		*
		* @module @jiyr0119/dsh-mission-deck/client/remote
		*/
		/** Build a strict codec around an explicit parser. */
		function strictCodec(typeSymbol, parse, description) {
			return {
				mode: "strict",
				typeSymbol,
				create: () => ({ parse }),
				...description === void 0 ? {} : { description }
			};
		}
		const STRING_CODEC = strictCodec(`${PACKAGE_NAME}#${MISSION_NAMESPACE}/snapshot:sessionId`, (value) => {
			if (typeof value !== "string") throw new TypeError("sessionId must be a string");
			return value;
		}, "target session id; the gateway authorizes the call against this session.");
		const RESULT_CODEC = strictCodec(`${PACKAGE_NAME}#${MISSION_NAMESPACE}/snapshot:result`, (value) => {
			if (typeof value !== "string") throw new TypeError("snapshot result must be a string");
			return value;
		}, "mission card snapshot as JSON.");
		/** The contribution the browser half mounts. */
		const MISSION_CONTRIBUTION = {
			package: PACKAGE_NAME,
			descriptors: [{
				id: `${PACKAGE_NAME}#${MISSION_NAMESPACE}/snapshot`,
				service: MISSION_NAMESPACE,
				namespace: MISSION_NAMESPACE,
				method: "snapshot",
				invocation: { kind: "direct" },
				parameters: [{
					name: "sessionId",
					wire: "sessionId",
					source: "json",
					codec: STRING_CODEC
				}],
				cancellation: { parameter: "signal" },
				result: RESULT_CODEC,
				description: "Read one conversation's mission card."
			}, {
				id: `${PACKAGE_NAME}#${MISSION_NAMESPACE}/team`,
				service: MISSION_NAMESPACE,
				namespace: MISSION_NAMESPACE,
				method: "team",
				invocation: { kind: "direct" },
				parameters: [{
					name: "sessionId",
					wire: "sessionId",
					source: "json",
					codec: STRING_CODEC
				}],
				cancellation: { parameter: "signal" },
				result: RESULT_CODEC,
				description: "Read the read-only neighbours (swarm board, tower missions, context budget) for one conversation."
			}]
		};
		/**
		* Call `team(sessionId)` and parse the view.
		* @param face - mounted namespace face, or null while the contribution is mounting.
		* @param sessionId - target session.
		* @returns the view or a named failure; never throws.
		*/
		async function callTeam(face, sessionId) {
			if (face === null) return {
				ok: false,
				code: "no-remote",
				error: "the mission channel is still mounting"
			};
			if (typeof sessionId !== "string" || sessionId === "") return {
				ok: false,
				code: "no-session",
				error: "no conversation selected"
			};
			try {
				const result = await face.team(sessionId);
				if (result.ok !== true) return {
					ok: false,
					code: result.error?.code ?? "remote",
					error: result.error?.message ?? "the Host refused the read"
				};
				if (typeof result.value !== "string") return {
					ok: false,
					code: "bad-response",
					error: "the Host returned a non-string team view"
				};
				const team = parseTeamView(result.value);
				if (team === null) return {
					ok: false,
					code: "bad-response",
					error: "the team view could not be parsed"
				};
				return {
					ok: true,
					team
				};
			} catch (error) {
				return {
					ok: false,
					code: "local-error",
					error: String(error?.message ?? error)
				};
			}
		}
		/**
		* Call `mission.snapshot` and parse the card.
		*
		* Never throws: the panel renders a retry line on failure instead of a crashed tab.
		* @param face - mounted namespace face, or null while the contribution is still mounting.
		* @param sessionId - target session; empty is reported, not defaulted.
		* @returns the parsed snapshot or a named failure.
		*/
		async function callSnapshot(face, sessionId) {
			if (face === null) return {
				ok: false,
				code: "no-remote",
				error: "the mission channel is still mounting"
			};
			if (typeof sessionId !== "string" || sessionId === "") return {
				ok: false,
				code: "no-session",
				error: "no conversation selected"
			};
			try {
				const result = await face.snapshot(sessionId);
				if (result.ok !== true) return {
					ok: false,
					code: result.error?.code ?? "remote",
					error: result.error?.message ?? "the Host refused the read"
				};
				if (typeof result.value !== "string") return {
					ok: false,
					code: "bad-response",
					error: "the Host returned a non-string snapshot"
				};
				const snapshot = parseSnapshot(result.value);
				if (snapshot === null) return {
					ok: false,
					code: "bad-response",
					error: "the snapshot could not be parsed"
				};
				return {
					ok: true,
					snapshot
				};
			} catch (error) {
				return {
					ok: false,
					code: "local-error",
					error: String(error?.message ?? error)
				};
			}
		}
		// src/client/index.tsx
		/**
		* 任务舱 / Mission Deck — browser half.
		*
		* Two contributions:
		* 1. a keyed `tool.call.toolview` entry per mission tool, so the chat renders the card
		*    instead of a raw JSON row;
		* 2. a right-sidebar tab (v0.2): `sidebarRightTabs.register` declares the tab type and
		*    the keyed `sidebar.right.pane.tab` slot renders the live card for the current
		*    session, read through the plugin's own Typert Remote namespace
		*    (`ctx.remote[MISSION_NAMESPACE]`).
		*
		* Slot writes go through `registerSlot()`, which owns the explicit priority, the
		* duplicate-apply guard and the catch that keeps a delayed-declaration failure from
		* becoming a boot-fatal microtask. Everything is isolated per surface: one refused
		* registration must not take the remaining ones with it.
		*
		* @module @jiyr0119/dsh-mission-deck/client
		*/
		/** Render-error boundary: one broken card or panel must not unmount the DSH shell. */
		var SafeBoundary = class extends react.Component {
			state = { failed: false };
			static getDerivedStateFromError() {
				return { failed: true };
			}
			componentDidCatch(error) {
				console.error(`[${NS}] render error caught:`, error);
			}
			render() {
				return this.state.failed ? this.props.fallback : this.props.children;
			}
		};
		/** Locale namespace: unique per plugin, never a built-in id. */
		const NS = "dsh-mission-deck";
		/**
		* Shadowing rank for the tool card entries.
		*
		* The cell is the key (the wire tool name), which only this plugin registers for, so a
		* dynamic bundle's negative rank is enough to win over any shipped default.
		*/
		const CARD_PRIORITY = -1;
		/**
		* Tools that keep the full card in chat.
		*
		* `mission_status` is the user's explicit "show me the card" request and `mission_close`
		* is the final verdict, so both render the complete acceptance/evidence view. The other
		* card tools (`mission_start`, `mission_evidence`, `mission_plan`, `mission_review`) are
		* high-frequency bookkeeping and render the compact one-line summary instead (v0.7).
		*/
		const FULL_CARD_TOOLS = /* @__PURE__ */ new Set(["mission_status", "mission_close"]);
		/**
		* Priority for this plugin's own sidebar cells: the key is its package name, so there
		* is nothing to shadow; 0 is a self-owned cell.
		*/
		const SIDEBAR_PRIORITY = 0;
		/** Services this plugin needs before `apply()` runs. */
		const inject = ["slots", "locale"];
		function DeckGlyph({ size = 15 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.4,
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					x: "2.3",
					y: "2.6",
					width: "11.4",
					height: "10.8",
					rx: "2.4"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5 6.2h4.4M5 8.9h5.6M5 11.2h3" })]
			});
		}
		/**
		* Mount the card registrations, the sidebar tab and the Remote contribution.
		* @param ctx - the browser plugin context.
		*/
		function apply(ctx) {
			let translate = (key) => DICTS.zh[key] ?? DICTS.en[key] ?? key;
			try {
				const locale = ctx.get("locale");
				if (locale !== void 0) {
					try {
						ctx.effect(() => {
							const disposers = LOCALE_IDS.map((id) => locale.register(NS, id, DICTS[id]));
							return () => {
								for (const dispose of disposers) try {
									dispose();
								} catch {}
							};
						});
					} catch (error) {
						console.warn(`[${NS}] locale register failed; card falls back to bundled dictionaries`, error);
					}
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
				const compact = !FULL_CARD_TOOLS.has(tool);
				const component = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SafeBoundary, {
					fallback: null,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionCard, {
						...props,
						t: props.t ?? translate,
						compact
					})
				});
				registerSlot(ctx, slots, {
					name: "tool.call.toolview",
					key: tool,
					priority: CARD_PRIORITY,
					locale: NS
				}, component);
			} catch (error) {
				console.error(`[${NS}] card registration failed for ${tool}:`, error);
			}
			let face = null;
			let nav = null;
			try {
				ctx.inject(["remote"], (scope) => {
					const scoped = scope;
					const remote = scoped.remote;
					if (remote === void 0 || typeof remote.$mount !== "function") return;
					let disposed = false;
					let release = null;
					remote.$mount(MISSION_CONTRIBUTION).then((dispose) => {
						if (disposed) {
							dispose();
							return;
						}
						release = dispose;
					}).catch((error) => {
						console.warn(`[${NS}] remote mount failed; the panel will show a retry line:`, String(error?.message ?? error));
					});
					scoped.effect(() => () => {
						disposed = true;
						const dispose = release;
						release = null;
						if (dispose !== null) dispose();
					});
				});
				ctx.inject(["remote", `remote.${MISSION_NAMESPACE}`], (scope) => {
					const scoped = scope;
					const mounted = scoped.remote?.[MISSION_NAMESPACE];
					if (mounted === void 0) return;
					face = mounted;
					scoped.effect(() => () => {
						face = null;
					});
				});
			} catch (error) {
				console.warn(`[${NS}] Remote surface unavailable; the panel shows retry lines:`, error);
			}
			try {
				ctx.inject(["sidebarRight", "sidebarRightTabs"], (scope) => {
					const services = scope;
					const tabs = services.sidebarRightTabs;
					nav = services.sidebarRight ?? null;
					if (tabs === void 0) return;
					let disposeType = () => {};
					if ((typeof tabs.entries === "function" ? tabs.entries().find((definition) => definition.id === "@jiyr0119/dsh-mission-deck") : void 0) !== void 0) console.warn(`[${NS}] tab type "${PACKAGE_NAME}" is already registered; skipping duplicate apply`);
					else try {
						disposeType = tabs.register({
							id: PACKAGE_NAME,
							kind: TAB_KIND,
							priority: "extension",
							keepMounted: true,
							title: () => translate("tab.title"),
							guide: [{
								id: PACKAGE_NAME,
								order: 20,
								title: () => translate("tab.title"),
								description: () => translate("panel.hint"),
								icon: DeckGlyph
							}]
						});
					} catch (error) {
						console.error(`[${NS}] tab type registration failed; the tab is unavailable:`, error);
					}
					const disposeBody = registerSlot(scope, slots, {
						name: "sidebar.right.pane.tab",
						key: PACKAGE_NAME,
						locale: NS,
						priority: SIDEBAR_PRIORITY,
						inject: () => ({
							snapshot: (sessionId) => callSnapshot(face, sessionId),
							team: (sessionId) => callTeam(face, sessionId)
						})
					}, ((props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SafeBoundary, {
						fallback: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								margin: 0,
								padding: "12px 14px",
								fontSize: 12.5,
								color: "var(--dsw-alias-state-error-primary, #f16d6d)"
							},
							children: translate("panel.error")
						}),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionPanel, { ...props })
					})));
					const disposeTitle = registerSlot(scope, slots, {
						name: "sidebar.right.pane.tab.title",
						key: PACKAGE_NAME,
						locale: NS,
						priority: SIDEBAR_PRIORITY
					}, ((props) => {
						const title = props.useTabInfo?.().tab.title ?? props.t?.("tab.title") ?? DICTS.zh["tab.title"] ?? "";
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								display: "inline-flex",
								alignItems: "center",
								gap: 6
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(DeckGlyph, { size: 13 }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: title })]
						});
					}));
					return () => {
						disposeBody();
						disposeTitle();
						disposeType();
					};
				});
			} catch (error) {
				console.warn(`[${NS}] right sidebar unavailable; the panel tab is not mounted:`, error);
			}
			try {
				registerSlot(ctx, slots, {
					name: "conversation.input.dock",
					id: "mission-deck-dock",
					order: 11,
					locale: NS,
					priority: SIDEBAR_PRIORITY,
					inject: () => ({
						snapshot: (sessionId) => callSnapshot(face, sessionId),
						openDeck: () => {
							try {
								nav?.openTab?.(TAB_KIND);
							} catch {}
						}
					})
				}, ((props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionDock, { ...props })));
			} catch (error) {
				console.warn(`[${NS}] composer dock unavailable; the mission strip is not mounted:`, error);
			}
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
