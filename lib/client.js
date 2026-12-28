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
		/** An empty team view: no adapter found anything. */
		function emptyTeamView() {
			return {
				v: 1,
				readAt: "",
				swarm: null,
				tower: null,
				context: null,
				subagents: null
			};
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
				const subagents = Array.isArray(record.subagents) ? record.subagents.flatMap((item) => {
					if (typeof item !== "object" || item === null) return [];
					const entry = item;
					if (typeof entry.id !== "string" || entry.id === "") return [];
					if (entry.activity !== "running" && entry.activity !== "inactive") return [];
					return [{
						id: entry.id,
						label: typeof entry.label === "string" && entry.label.trim() !== "" ? entry.label : entry.id,
						mode: typeof entry.mode === "string" ? entry.mode : "unknown",
						activity: entry.activity,
						depth: typeof entry.depth === "number" && Number.isFinite(entry.depth) ? Math.max(1, Math.floor(entry.depth)) : 1,
						parentId: typeof entry.parentId === "string" ? entry.parentId : "",
						path: typeof entry.path === "string" && entry.path !== "" ? entry.path : null
					}];
				}) : null;
				return {
					v: 1,
					readAt: typeof record.readAt === "string" ? record.readAt : "",
					swarm: record.swarm ?? null,
					tower: record.tower ?? null,
					context: record.context ?? null,
					subagents
				};
			} catch {
				return null;
			}
		}
		// src/client/theme.ts
		/**
		* DSH semantic theme tokens used by every Mission Deck surface.
		*
		* The plugin intentionally does not ship its own palette: the card, the composer strip
		* and the sidebar panel must follow the host's light/dark theme. The fallback values
		* only cover a shell that mounts the plugin without the host theme (for example a
		* static render in tests); inside DSH the variables always resolve.
		*
		* @module @jiyr0119/dsh-mission-deck/client/theme
		*/
		/** Semantic colors shared by the chat card, the dock strip and the sidebar panel. */
		const COLORS = {
			text: "var(--dsw-alias-label-primary, #1f2328)",
			muted: "var(--dsw-alias-label-secondary, #57606a)",
			faint: "var(--dsw-alias-label-tertiary, #8c959f)",
			line: "var(--dsw-alias-border-l1, rgba(127,127,127,.18))",
			lineStrong: "var(--dsw-alias-border-l2, rgba(127,127,127,.28))",
			surface: "var(--dsw-alias-card-fill, #f6f8fa)",
			surfaceHover: "var(--dsw-alias-card-fill-hover, #eef1f5)",
			raised: "var(--dsw-alias-bg-layer-3, #ffffff)",
			accent: "var(--dsw-alias-button-info-fill, #4176e6)",
			link: "var(--dsw-alias-link, #4176e6)",
			green: "var(--dsw-alias-state-success-primary, #2da44e)",
			amber: "var(--dsw-alias-state-warn-primary, #bf8700)",
			red: "var(--dsw-alias-state-error-primary, #cf222e)",
			idle: "var(--dsw-alias-state-idle-primary, #8c959f)",
			onAccent: "var(--dsw-alias-label-on-color, #ffffff)"
		};
		/** Monospace stack for ids, commands and commit tips. */
		const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
		/** Resolve one semantic tone to a theme color. */
		function toneColor(tone) {
			switch (tone) {
				case "accent": return COLORS.accent;
				case "green": return COLORS.green;
				case "amber": return COLORS.amber;
				case "red": return COLORS.red;
				default: return COLORS.muted;
			}
		}
		/**
		* Text color for a semantic tone.
		*
		* The host's `state-*-primary` colors are graphical accents tuned for the same
		* lightness in both themes; at light-theme badge sizes they can fall below a
		* comfortable text contrast. Mixing them toward `label-primary` darkens them in
		* light mode and lightens them in dark mode while keeping the hue.
		*/
		function toneText(tone) {
			if (tone === "neutral") return COLORS.muted;
			return `color-mix(in srgb, ${toneColor(tone)} 60%, ${COLORS.text})`;
		}
		/** Blue link text with the same light/dark contrast correction as {@link toneText}. */
		const LINK_TEXT = `color-mix(in srgb, ${COLORS.link} 70%, ${COLORS.text})`;
		/** A translucent tint of a theme color, used for chips and selected rows. */
		function tint(color, percent) {
			return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
		}
		// src/client/ui.tsx
		/** A compact rounded label. */
		function Chip({ children, tone = "neutral", filled = false, mono = false, title, style }) {
			const color = toneColor(tone);
			const text = toneText(tone);
			const neutral = tone === "neutral";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				title,
				style: {
					display: "inline-flex",
					alignItems: "center",
					gap: 4,
					flex: "none",
					padding: "1px 7px",
					borderRadius: 999,
					border: `1px solid ${neutral ? COLORS.line : tint(color, 32)}`,
					background: filled && !neutral ? tint(color, 12) : "transparent",
					color: neutral ? COLORS.muted : text,
					fontFamily: mono ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : void 0,
					fontSize: 10.5,
					lineHeight: 1.55,
					whiteSpace: "nowrap",
					...style
				},
				children
			});
		}
		/** A rounded surface card following the host's card fill and border tokens. */
		function SurfaceCard({ children, style, data }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				"data-dsh-mission-surface": data,
				style: {
					border: `1px solid ${COLORS.line}`,
					borderRadius: 12,
					background: COLORS.surface,
					padding: "12px 14px",
					minWidth: 0,
					...style
				},
				children
			});
		}
		/** A section heading with optional trailing content. */
		function SectionHeading({ title, trailing }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					minWidth: 0,
					marginBottom: 6
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						fontSize: 11,
						fontWeight: 600,
						letterSpacing: ".04em",
						color: COLORS.faint,
						minWidth: 0
					},
					children: title
				}), trailing !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						marginLeft: "auto",
						display: "inline-flex",
						alignItems: "center",
						gap: 6
					},
					children: trailing
				})]
			});
		}
		/** A thin continuous progress bar. */
		function ProgressBar({ percent, tone = "accent", height = 5, label }) {
			const value = Math.min(100, Math.max(0, percent));
			const color = toneColor(tone);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "progressbar",
				"aria-valuemin": 0,
				"aria-valuemax": 100,
				"aria-valuenow": Math.round(value),
				"aria-label": label,
				style: {
					height,
					borderRadius: 999,
					background: tint(COLORS.muted, 16),
					overflow: "hidden"
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: {
					width: `${value}%`,
					height: "100%",
					borderRadius: 999,
					background: color,
					transition: "width .2s ease"
				} })
			});
		}
		/**
		* One segment per acceptance criterion.
		*
		* A segmented track stays legible even at 0/N, where a continuous 0%-wide fill would
		* disappear; amber segments flag criteria that cannot count as covered yet.
		*/
		function ProgressSegments({ tones, height = 6, label }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "img",
				"aria-label": label,
				style: {
					display: "flex",
					alignItems: "stretch",
					gap: 3,
					height
				},
				children: tones.map((tone, index) => {
					const color = tone === "neutral" ? tint(COLORS.muted, 20) : toneColor(tone);
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
						flex: 1,
						minWidth: 3,
						borderRadius: 999,
						background: color,
						opacity: tone === "neutral" ? 1 : .92
					} }, index);
				})
			});
		}
		/** A compact metric (label + count) used under section headings. */
		function Metric({ label, value, tone = "neutral" }) {
			const color = toneText(tone);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				"data-dsh-mission-metric": true,
				style: {
					display: "inline-flex",
					alignItems: "baseline",
					gap: 4,
					fontSize: 10.5,
					color: tone === "neutral" ? COLORS.faint : color,
					whiteSpace: "nowrap"
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
					children: value
				})]
			});
		}
		// src/client/sections.tsx
		/** Visually hidden but available to assistive technology. */
		const SR_ONLY$3 = {
			position: "absolute",
			width: 1,
			height: 1,
			padding: 0,
			margin: -1,
			overflow: "hidden",
			clip: "rect(0, 0, 0, 0)",
			whiteSpace: "nowrap",
			border: 0
		};
		/** Status label and tone for one snapshot. */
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
				tone: "accent"
			};
		}
		/** Tone for one acceptance segment: covered, needs attention, or nothing yet. */
		function acceptanceTone(item) {
			if (item.covered) return "green";
			if (item.expired || item.selfOnly || item.unverifiable === true) return "amber";
			return "neutral";
		}
		/** Mark and trailing label for one acceptance row, in priority order. */
		function acceptanceState(item, t) {
			if (item.covered) return {
				mark: "✓",
				tone: "green",
				tail: item.evidence.join(", "),
				attention: false
			};
			if (item.expired) return {
				mark: "!",
				tone: "amber",
				tail: t("card.expired"),
				attention: true
			};
			if (item.selfOnly) return {
				mark: "~",
				tone: "amber",
				tail: t("card.self"),
				attention: true
			};
			if (item.unverifiable === true) return {
				mark: "?",
				tone: "amber",
				tail: t("card.unverifiable"),
				attention: true
			};
			return {
				mark: "○",
				tone: "neutral",
				tail: t("card.noEvidence"),
				attention: false
			};
		}
		/** Derive the percentage covered from the snapshot itself. */
		function coverageOf(snapshot) {
			const covered = snapshot.acceptance.filter((item) => item.covered).length;
			const total = snapshot.acceptance.length;
			return {
				covered,
				total,
				percent: total === 0 ? 0 : Math.round(covered / total * 100)
			};
		}
		/** Goal, status, coverage and review flags. */
		function OverviewBlock({ snapshot, t, variant = "chat" }) {
			const { covered, total, percent } = coverageOf(snapshot);
			const status = statusOf(snapshot);
			const tones = snapshot.acceptance.map(acceptanceTone);
			const allCovered = total > 0 && covered === total;
			const review = snapshot.review;
			const reviewTone = review === null ? "neutral" : review.status === "passed" && review.fresh ? "green" : review.status === "objected" && review.fresh ? "red" : "amber";
			const goalStyles = {
				display: "-webkit-box",
				WebkitBoxOrient: "vertical",
				WebkitLineClamp: variant === "panel" ? 4 : 2,
				overflow: "hidden",
				color: COLORS.text,
				fontSize: variant === "panel" ? 14.5 : 13.5,
				fontWeight: 600,
				lineHeight: 1.5,
				overflowWrap: "anywhere"
			};
			const summary = snapshot.closed ? null : snapshot.uncovered.length > 0 ? t("panel.remaining").replace("{n}", String(snapshot.uncovered.length)) : t("panel.allCovered");
			const hasFlags = review !== null || snapshot.closed && snapshot.outcome === "delivered" && snapshot.acceptedBy !== null || snapshot.resumedFrom !== null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-overview": true,
				style: {
					display: "flex",
					flexDirection: "column",
					gap: 9,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
							tone: status.tone,
							filled: true,
							children: t(status.key)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							title: snapshot.id,
							style: {
								marginLeft: "auto",
								minWidth: 0,
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap",
								fontFamily: MONO,
								fontSize: 10.5,
								color: COLORS.faint
							},
							children: [
								snapshot.id,
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: { fontFamily: "inherit" },
									children: ["· ", t("card.frozen")]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						title: snapshot.goal,
						style: goalStyles,
						children: snapshot.goal
					}),
					hasFlags && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: 6
						},
						children: [
							review !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Chip, {
								tone: reviewTone,
								title: review.reason ?? void 0,
								children: [
									t("card.review"),
									" · ",
									t(`review.${review.status}`),
									review.fresh ? "" : ` · ${t("review.stale")}`
								]
							}),
							snapshot.closed && snapshot.outcome === "delivered" && snapshot.acceptedBy !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Chip, { children: [
								t("card.accepted"),
								": ",
								t(`accepted.${snapshot.acceptedBy}`)
							] }),
							snapshot.resumedFrom !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									fontSize: 10.5,
									color: COLORS.faint,
									whiteSpace: "nowrap"
								},
								children: [
									t("card.resumed"),
									" ",
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
										children: snapshot.resumedFrom
									})
								]
							})
						]
					}),
					review !== null && review.reason !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						title: review.reason,
						style: {
							fontSize: 11,
							lineHeight: 1.5,
							color: COLORS.muted,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap"
						},
						children: review.reason
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 12,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								flex: "none",
								minWidth: 64
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									fontSize: 10.5,
									color: COLORS.faint,
									lineHeight: 1.3
								},
								children: t("card.acceptance")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									marginTop: 2,
									fontSize: 22,
									fontWeight: 650,
									lineHeight: 1.1,
									letterSpacing: "-.02em",
									color: allCovered ? toneText("green") : COLORS.text,
									fontVariantNumeric: "tabular-nums"
								},
								children: [covered, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										fontSize: 12,
										fontWeight: 500,
										color: COLORS.faint
									},
									children: ["/", total]
								})]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								flex: 1,
								minWidth: 80,
								display: "flex",
								flexDirection: "column",
								gap: 6
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgressSegments, {
								tones: tones.length > 0 ? tones : ["neutral"],
								label: `${t("card.acceptance")} ${covered}/${total}`
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									display: "flex",
									alignItems: "baseline",
									gap: 8,
									fontSize: 11,
									lineHeight: 1.35,
									color: COLORS.muted,
									minWidth: 0
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									style: {
										flex: 1,
										minWidth: 0,
										overflow: "hidden",
										textOverflow: "ellipsis",
										whiteSpace: "nowrap"
									},
									children: summary ?? ""
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										flex: "none",
										fontFamily: MONO,
										fontSize: 10.5,
										color: COLORS.faint
									},
									children: [percent, "%"]
								})]
							})]
						})]
					}),
					snapshot.closed && snapshot.summary !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							fontSize: 12,
							lineHeight: 1.55,
							color: COLORS.muted,
							borderLeft: `2px solid ${COLORS.lineStrong}`,
							paddingLeft: 10,
							overflowWrap: "anywhere"
						},
						children: snapshot.summary
					})
				]
			});
		}
		/** Acceptance criteria with their evidence state. */
		function AcceptanceBlock({ snapshot, t }) {
			const { covered, total } = coverageOf(snapshot);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-acceptance": true,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SectionHeading, { title: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					t("card.acceptance"),
					" ",
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							fontFamily: MONO,
							fontSize: 10.5
						},
						children: [
							covered,
							"/",
							total
						]
					})
				] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: snapshot.acceptance.map((item, index) => {
					const state = acceptanceState(item, t);
					const tailStyle = {
						flex: "0 1 auto",
						alignSelf: "flex-start",
						marginTop: 1,
						maxWidth: "46%",
						minWidth: 0,
						overflow: "hidden",
						textOverflow: "ellipsis",
						whiteSpace: "nowrap",
						fontFamily: MONO,
						fontSize: 10.5,
						lineHeight: 1.55,
						color: state.tone === "neutral" ? COLORS.faint : toneText(state.tone)
					};
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-acceptance-row": true,
						style: {
							display: "flex",
							alignItems: "flex-start",
							gap: 8,
							padding: "7px 0",
							borderTop: index === 0 ? "none" : `1px solid ${COLORS.line}`,
							minWidth: 0
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: "none",
									width: 16,
									paddingTop: 1,
									fontFamily: MONO,
									fontSize: 10,
									lineHeight: 1.75,
									textAlign: "right",
									color: COLORS.faint
								},
								children: item.id
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"aria-hidden": "true",
								style: {
									flex: "none",
									width: 12,
									textAlign: "center",
									color: state.tone === "neutral" ? COLORS.faint : toneText(state.tone),
									fontSize: 12.5,
									lineHeight: 1.55
								},
								children: state.mark
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: 1,
									minWidth: 0,
									color: item.covered ? COLORS.muted : COLORS.text,
									fontSize: 12.5,
									lineHeight: 1.55,
									overflowWrap: "anywhere"
								},
								children: item.text
							}),
							state.attention && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
								tone: state.tone,
								title: state.tail,
								style: { marginTop: 1 },
								children: state.tail
							}),
							!state.attention && item.covered && state.tail !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								title: state.tail,
								style: tailStyle,
								children: state.tail
							}),
							!state.attention && !item.covered && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: SR_ONLY$3,
								children: state.tail
							})
						]
					}, item.id);
				}) })]
			});
		}
		/** Counts and the most recent evidence records. */
		function EvidenceBlock({ snapshot, t }) {
			const unverifiableCount = snapshot.counts.unverifiable ?? 0;
			const records = snapshot.evidence.slice(-6);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-evidence": true,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SectionHeading, { title: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						t("card.evidence"),
						" ",
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								fontFamily: MONO,
								fontSize: 10.5
							},
							children: snapshot.counts.evidence
						})
					] }) }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: "4px 10px",
							marginBottom: 6
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Metric, {
								label: t("card.measured"),
								value: snapshot.counts.measured,
								tone: snapshot.counts.measured > 0 ? "green" : "neutral"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Metric, {
								label: t("card.self"),
								value: snapshot.counts.self,
								tone: snapshot.counts.self > 0 ? "amber" : "neutral"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Metric, {
								label: t("card.stale"),
								value: snapshot.counts.stale,
								tone: snapshot.counts.stale > 0 ? "amber" : "neutral"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Metric, {
								label: t("card.unverifiable"),
								value: unverifiableCount,
								tone: unverifiableCount > 0 ? "amber" : "neutral"
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 3
						},
						children: records.map((record) => {
							const unverifiable = record.unverifiable === true;
							const tone = unverifiable || record.stale || record.self ? "amber" : "neutral";
							const meta = record.stale ? t("card.stale") : unverifiable ? t("card.unverifiable") : record.self ? t("card.self") : record.tip !== null && record.tip !== void 0 ? record.tip : "";
							const flagged = unverifiable || record.stale;
							const note = record.note !== null && record.note.trim() !== "" && record.note !== record.ref ? record.note : null;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: { minWidth: 0 },
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									"data-dsh-evidence-row": true,
									style: {
										display: "flex",
										alignItems: "center",
										gap: 8,
										padding: "5px 8px",
										borderRadius: 8,
										fontSize: 11.5,
										minWidth: 0,
										background: flagged ? `color-mix(in srgb, ${COLORS.amber} 8%, transparent)` : "transparent",
										boxShadow: flagged ? `inset 2px 0 0 ${COLORS.amber}` : "none"
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: {
												flex: "none",
												minWidth: 44,
												fontFamily: MONO,
												fontSize: 10,
												color: tone === "neutral" ? COLORS.muted : toneText(tone)
											},
											children: record.kind
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											title: record.ref,
											style: {
												flex: 1,
												minWidth: 0,
												overflow: "hidden",
												textOverflow: "ellipsis",
												whiteSpace: "nowrap",
												fontFamily: MONO,
												color: COLORS.muted
											},
											children: record.ref
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: {
												flex: "none",
												fontFamily: meta.length > 0 && meta !== t("card.self") && meta !== t("card.stale") && meta !== t("card.unverifiable") ? MONO : void 0,
												fontSize: 10.5,
												color: tone === "neutral" ? COLORS.faint : toneText(tone),
												whiteSpace: "nowrap"
											},
											children: meta
										})
									]
								}), note !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									style: {
										padding: "2px 8px 3px 60px",
										fontSize: 10.5,
										lineHeight: 1.5,
										color: COLORS.faint,
										overflowWrap: "anywhere"
									},
									children: note
								})]
							}, record.id);
						})
					})
				]
			});
		}
		/** Recorded plan, rendered as a compact numbered list. */
		function PlanBlock({ plan, t }) {
			const tone = plan.status === "approved" ? "green" : plan.status === "rejected" ? "red" : plan.status === "pending" ? "amber" : "neutral";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-plan": true,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SectionHeading, {
						title: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							t("card.plan"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									fontFamily: MONO,
									fontSize: 10.5
								},
								children: ["#", plan.planId]
							})
						] }),
						trailing: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
							tone,
							children: t(`plan.${plan.status}`)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								fontSize: 10.5,
								color: COLORS.faint
							},
							children: t("card.steps").replace("{n}", String(plan.steps.length))
						})] })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", {
						style: {
							listStyle: "none",
							margin: 0,
							padding: 0,
							display: "flex",
							flexDirection: "column",
							gap: 6
						},
						children: plan.steps.map((step, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							style: {
								display: "flex",
								alignItems: "flex-start",
								gap: 8,
								minWidth: 0
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: "none",
									width: 18,
									height: 18,
									marginTop: 1,
									borderRadius: 999,
									background: `color-mix(in srgb, ${COLORS.muted} 15%, transparent)`,
									color: COLORS.muted,
									display: "inline-flex",
									alignItems: "center",
									justifyContent: "center",
									fontFamily: MONO,
									fontSize: 10,
									lineHeight: 1
								},
								children: index + 1
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: 1,
									minWidth: 0,
									fontSize: 12,
									lineHeight: 1.55,
									color: COLORS.text,
									overflowWrap: "anywhere"
								},
								children: step.text
							})]
						}, step.id))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							marginTop: 8,
							fontSize: 10.5,
							lineHeight: 1.55,
							color: COLORS.faint,
							overflowWrap: "anywhere"
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: { fontWeight: 600 },
								children: t("card.basis")
							}),
							" · ",
							plan.basis
						]
					})
				]
			});
		}
		/** Previous missions, as a compact footer list. */
		function HistoryBlock({ snapshot, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-history": true,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SectionHeading, { title: t("card.history") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: {
						display: "flex",
						flexDirection: "column",
						gap: 4
					},
					children: snapshot.history.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "baseline",
							gap: 8,
							fontSize: 10.5,
							color: COLORS.faint,
							minWidth: 0
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: "none",
									fontFamily: MONO
								},
								children: item.id
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: { flex: "none" },
								children: item.outcome === null ? t("card.closed") : t(`status.${item.outcome}`)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									flex: "none",
									marginLeft: "auto",
									fontFamily: MONO
								},
								children: [
									item.covered,
									"/",
									item.total
								]
							})
						]
					}, item.id))
				})]
			});
		}
		// src/client/card.tsx
		/** Join every text part of a tool result block. */
		function textOfBlock(block) {
			if (block === void 0 || !Array.isArray(block.content)) return "";
			return block.content.filter((part) => part !== null && typeof part === "object" && part.type === "text" && typeof part.text === "string").map((part) => part.text).join("");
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
			const { covered, total } = coverageOf(snapshot);
			const { key: statusKey, tone: statusTone } = statusOf(snapshot);
			const evidenceCount = snapshot.counts.evidence;
			const unverifiableCount = snapshot.counts.unverifiable ?? 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-compact": true,
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					border: `1px solid ${COLORS.line}`,
					borderRadius: 10,
					background: COLORS.surface,
					padding: "7px 10px",
					fontSize: 12,
					maxWidth: 640,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
						tone: statusTone,
						filled: true,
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
							color: COLORS.text
						},
						children: snapshot.goal
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							flex: "none",
							fontFamily: MONO,
							fontSize: 10.5,
							color: COLORS.faint,
							whiteSpace: "nowrap"
						},
						children: [
							t("card.acceptance"),
							" ",
							covered,
							"/",
							total
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							flex: "none",
							fontFamily: MONO,
							fontSize: 10.5,
							color: COLORS.faint,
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
							flex: "none",
							fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
							fontSize: 10.5,
							color: toneText("amber"),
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
		* Render the full card from one snapshot (the chat checkpoint view).
		*
		* The sidebar panel composes the same sections as separate surfaces; this single-surface
		* composition stays compact in the conversation.
		* @param props - snapshot and translate seat.
		* @returns the card.
		*/
		function MissionCardView({ snapshot, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-card": true,
				style: {
					border: `1px solid ${COLORS.line}`,
					borderRadius: 12,
					background: COLORS.surface,
					padding: "12px 14px",
					display: "flex",
					flexDirection: "column",
					gap: 12,
					maxWidth: 640,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(OverviewBlock, {
						snapshot,
						t,
						variant: "chat"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: {
						height: 1,
						background: COLORS.line
					} }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(AcceptanceBlock, {
						snapshot,
						t
					}),
					snapshot.plan !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: {
						height: 1,
						background: COLORS.line
					} }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PlanBlock, {
						plan: snapshot.plan,
						t
					})] }),
					snapshot.evidence.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: {
						height: 1,
						background: COLORS.line
					} }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceBlock, {
						snapshot,
						t
					})] }),
					snapshot.history.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: {
						height: 1,
						background: COLORS.line
					} }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(HistoryBlock, {
						snapshot,
						t
					})] })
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
				"card.basis": "Basis",
				"card.history": "History",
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
				"aside.openFull": "Open in sidebar",
				"panel.loading": "reading the card…",
				"panel.empty": "No mission in this conversation yet. Say what you want delivered and the model will open a card.",
				"panel.error": "Could not read the card",
				"panel.noSession": "No conversation selected.",
				"panel.hint": "Read-only; follows this conversation's mission journal.",
				"panel.remaining": "{n} criteria still need fresh evidence",
				"panel.allCovered": "All criteria are covered",
				"panel.staleRead": "last refresh failed; showing the previous card",
				"team.title": "Team & context",
				"team.context": "Context",
				"team.subagents": "Subagents",
				"team.subagentRunning": "running",
				"team.subagentInactive": "not running",
				"team.swarm": "Swarm",
				"team.tower": "Tower missions",
				"team.towerEmpty": "No missions in this repository.",
				"team.active": "active",
				"team.closed": "stopped",
				"team.posts": "posts on the board:",
				"team.none": "No team data yet.",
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
				"card.stale": "已过期",
				"card.unverifiable": "不可验证",
				"card.noEvidence": "无证据",
				"card.expired": "证据已过期",
				"card.plan": "计划",
				"card.basis": "依据",
				"card.history": "历史",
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
				"aside.openFull": "在右侧栏打开",
				"panel.loading": "正在读取任务卡…",
				"panel.empty": "这个会话还没有任务。在对话里说你要交付什么，模型会开一张卡。",
				"panel.error": "读取任务卡失败",
				"panel.noSession": "未选中会话。",
				"panel.hint": "只读，随本会话的任务日志刷新。",
				"panel.remaining": "还差 {n} 条验收",
				"panel.allCovered": "验收已全部覆盖",
				"panel.staleRead": "最近一次刷新失败，显示的是上一张卡",
				"team.title": "团队与上下文",
				"team.context": "上下文",
				"team.subagents": "子智能体",
				"team.subagentRunning": "运行中",
				"team.subagentInactive": "未运行",
				"team.swarm": "蜂群",
				"team.tower": "Tower 任务",
				"team.towerEmpty": "这个仓库还没有 Tower 任务。",
				"team.active": "进行中",
				"team.closed": "已停止",
				"team.posts": "公告板帖子数",
				"team.none": "暂无团队数据。",
				"status.abandoned": "已放弃"
			}
		};
		// src/client/aside.tsx
		/**
		* The Mission section inside DSH's floating Session panel.
		*
		* The Session panel is a compact 280–360px aside shared with Environment, Context and
		* the background activities. This view follows that panel's own visual language: native
		* `data-session-panel-row` groups, 12–13px type, quiet metadata and chevron rows that
		* open the detail on demand. It never edits the ledger (the Host tools do that); its
		* interactions are expand/collapse, refresh and opening the full right-sidebar card.
		*
		* @module @jiyr0119/dsh-mission-deck/client/aside
		*/
		/** Visually hidden but available to assistive technology. */
		const SR_ONLY$2 = {
			position: "absolute",
			width: 1,
			height: 1,
			padding: 0,
			margin: -1,
			overflow: "hidden",
			clip: "rect(0, 0, 0, 0)",
			whiteSpace: "nowrap",
			border: 0
		};
		/** Empty-state expanded content uses the row content column, as the Session panel does. */
		const EXPANDED = {
			display: "flex",
			flexDirection: "column",
			gap: 2,
			padding: "2px 6px 8px 30px",
			minWidth: 0
		};
		/** Quiet link-like row for panel-local controls. */
		const LINK_BUTTON = {
			display: "inline-flex",
			alignItems: "center",
			gap: 4,
			minHeight: 24,
			padding: "0 4px",
			border: 0,
			borderRadius: 6,
			background: "transparent",
			color: LINK_TEXT,
			font: "inherit",
			fontSize: 11.5,
			lineHeight: "16px",
			cursor: "pointer",
			whiteSpace: "nowrap"
		};
		/**
		* One native Session-panel row that opens or closes its detail.
		* The row uses the platform's `data-session-panel-row` / `data-row-part` marks, so the
		* Session panel's own CSS supplies 28px rows, hover, focus-visible and the 13px type.
		*/
		function FoldRow({ label, trailing, open, onToggle, controlsId }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-session-panel-row": "",
				"data-dsh-mission-fold": "",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					"data-row-part": "body",
					"aria-expanded": open,
					"aria-controls": controlsId,
					"aria-label": `${label} · ${trailing}`,
					onClick: onToggle,
					style: {
						color: COLORS.muted,
						fontSize: 12,
						fontWeight: 500
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"data-row-part": "icon",
						"aria-hidden": "true",
						style: {
							color: COLORS.faint,
							transform: open ? "rotate(90deg)" : "none",
							transition: "transform .12s ease"
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
							width: "14",
							height: "14",
							viewBox: "0 0 16 16",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "1.5",
							strokeLinecap: "round",
							strokeLinejoin: "round",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6 4l4 4-4 4" })
						})
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"data-row-part": "content",
						children: label
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"data-row-part": "trailing",
					style: {
						fontSize: 12,
						fontVariantNumeric: "tabular-nums"
					},
					children: trailing
				})]
			});
		}
		/** Compact metric in the evidence detail. */
		function Count({ label, value, tone = "neutral" }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				style: {
					color: tone === "neutral" ? COLORS.faint : toneText(tone),
					whiteSpace: "nowrap"
				},
				children: [
					label,
					" ",
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: { fontVariantNumeric: "tabular-nums" },
						children: value
					})
				]
			});
		}
		/**
		* Render the compact Mission section for the floating Session panel.
		* @param props - snapshot, translations and the two panel-local actions.
		* @returns the section body.
		*/
		function MissionAsideView({ snapshot, t, onRefresh, onOpenSidebar, staleError }) {
			const status = statusOf(snapshot);
			const { covered, total, percent } = coverageOf(snapshot);
			const baseId = (0, react.useId)().replace(/:/gu, "");
			const [open, setOpen] = (0, react.useState)({
				acceptance: false,
				plan: false,
				evidence: false
			});
			const toggle = (key) => setOpen((previous) => ({
				...previous,
				[key]: !previous[key]
			}));
			const tones = snapshot.acceptance.map(acceptanceTone);
			const plan = snapshot.plan;
			const records = snapshot.evidence.slice(-6);
			const evidenceFlags = (snapshot.counts.unverifiable ?? 0) > 0;
			const summary = snapshot.closed ? snapshot.summary ?? "" : snapshot.uncovered.length > 0 ? t("panel.remaining").replace("{n}", String(snapshot.uncovered.length)) : t("panel.allCovered");
			const flags = [];
			if (snapshot.review !== null) flags.push(`${t("card.review")} · ${t(`review.${snapshot.review.status}`)}${snapshot.review.fresh ? "" : ` · ${t("review.stale")}`}`);
			if (snapshot.closed && snapshot.outcome === "delivered" && snapshot.acceptedBy !== null) flags.push(`${t("card.accepted")}: ${t(`accepted.${snapshot.acceptedBy}`)}`);
			if (snapshot.resumedFrom !== null) flags.push(`${t("card.resumed")} ${snapshot.resumedFrom}`);
			const acceptanceId = `${baseId}-acceptance`;
			const planId = `${baseId}-plan`;
			const evidenceId = `${baseId}-evidence`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-panel": "aside",
				"data-dsh-mission-aside": "",
				style: {
					display: "flex",
					flexDirection: "column",
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						role: "status",
						"aria-live": "polite",
						style: SR_ONLY$2,
						children: [
							t(status.key),
							" · ",
							t("card.acceptance"),
							" ",
							covered,
							"/",
							total
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-session-panel-row": "",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							"data-row-part": "body",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"data-row-part": "icon",
								"aria-hidden": "true",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
									width: 7,
									height: 7,
									borderRadius: 999,
									background: toneColor(status.tone)
								} })
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"data-row-part": "content",
								style: {
									color: toneText(status.tone),
									fontWeight: 500
								},
								children: t(status.key)
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							"data-row-part": "trailing",
							style: { fontVariantNumeric: "tabular-nums" },
							children: [
								covered,
								"/",
								total
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						title: snapshot.goal,
						style: {
							margin: "0 6px 5px 30px",
							display: "-webkit-box",
							WebkitBoxOrient: "vertical",
							WebkitLineClamp: 3,
							overflow: "hidden",
							color: COLORS.text,
							fontSize: 12,
							lineHeight: "17px",
							overflowWrap: "anywhere"
						},
						children: snapshot.goal
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							margin: "0 6px 5px 30px",
							display: "flex",
							flexDirection: "column",
							gap: 4
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgressSegments, {
							tones: tones.length > 0 ? tones : ["neutral"],
							height: 4,
							label: `${t("card.acceptance")} ${covered}/${total}`
						})
					}),
					summary !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "baseline",
							gap: 8,
							minWidth: 0,
							margin: "0 6px 4px 30px",
							fontSize: 12,
							lineHeight: "17px",
							color: COLORS.muted
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								flex: 1,
								minWidth: 0,
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap"
							},
							children: summary
						}), !snapshot.closed && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								flex: "none",
								fontSize: 11,
								color: COLORS.faint,
								fontVariantNumeric: "tabular-nums"
							},
							children: [percent, "%"]
						})]
					}),
					flags.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							margin: "0 6px 5px 30px",
							fontSize: 11,
							lineHeight: "16px",
							color: COLORS.faint,
							overflowWrap: "anywhere"
						},
						children: flags.join(" · ")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							flexDirection: "column",
							marginTop: 2,
							paddingTop: 2,
							borderTop: `0.5px solid ${COLORS.lineStrong}`
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FoldRow, {
								label: t("card.acceptance"),
								trailing: `${covered}/${total}`,
								open: open.acceptance,
								onToggle: () => {
									toggle("acceptance");
								},
								controlsId: acceptanceId
							}),
							open.acceptance && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								id: acceptanceId,
								style: EXPANDED,
								children: snapshot.acceptance.map((item) => {
									const state = acceptanceState(item, t);
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										style: {
											display: "flex",
											alignItems: "flex-start",
											gap: 6,
											minWidth: 0,
											padding: "2px 0"
										},
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												"aria-hidden": "true",
												style: {
													flex: "none",
													width: 12,
													textAlign: "center",
													fontSize: 12,
													lineHeight: "18px",
													color: state.tone === "neutral" ? COLORS.faint : toneText(state.tone)
												},
												children: state.mark
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: {
													flex: 1,
													minWidth: 0,
													fontSize: 12,
													lineHeight: "18px",
													color: item.covered ? COLORS.muted : COLORS.text,
													overflowWrap: "anywhere"
												},
												children: item.text
											}),
											state.attention && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: {
													flex: "none",
													fontSize: 11,
													lineHeight: "18px",
													color: toneText("amber"),
													whiteSpace: "nowrap"
												},
												children: state.tail
											}),
											!state.attention && !item.covered && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: SR_ONLY$2,
												children: state.tail
											})
										]
									}, item.id);
								})
							}),
							plan !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FoldRow, {
								label: t("card.plan"),
								trailing: `${t(`plan.${plan.status}`)} · ${t("card.steps").replace("{n}", String(plan.steps.length))}`,
								open: open.plan,
								onToggle: () => {
									toggle("plan");
								},
								controlsId: planId
							}), open.plan && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								id: planId,
								style: EXPANDED,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", {
									style: {
										listStyle: "none",
										margin: 0,
										padding: 0,
										display: "flex",
										flexDirection: "column",
										gap: 3
									},
									children: plan.steps.map((step, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
										style: {
											display: "flex",
											alignItems: "flex-start",
											gap: 5,
											minWidth: 0,
											fontSize: 12,
											lineHeight: "18px",
											color: COLORS.text
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											style: {
												flex: "none",
												width: 14,
												fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
												fontSize: 10,
												lineHeight: "18px",
												color: COLORS.faint
											},
											children: [index + 1, "."]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: {
												flex: 1,
												minWidth: 0,
												overflowWrap: "anywhere"
											},
											children: step.text
										})]
									}, step.id))
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: {
										marginTop: 3,
										fontSize: 11,
										lineHeight: "16px",
										color: COLORS.faint,
										overflowWrap: "anywhere"
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: { fontWeight: 600 },
											children: t("card.basis")
										}),
										" · ",
										plan.basis
									]
								})]
							})] }),
							snapshot.evidence.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FoldRow, {
								label: t("card.evidence"),
								trailing: String(snapshot.counts.evidence),
								open: open.evidence,
								onToggle: () => {
									toggle("evidence");
								},
								controlsId: evidenceId
							}), open.evidence && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								id: evidenceId,
								style: EXPANDED,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: {
										display: "flex",
										flexWrap: "wrap",
										gap: "2px 8px",
										fontSize: 11,
										lineHeight: "16px"
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
											label: t("card.measured"),
											value: snapshot.counts.measured,
											tone: snapshot.counts.measured > 0 ? "green" : "neutral"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
											label: t("card.self"),
											value: snapshot.counts.self,
											tone: snapshot.counts.self > 0 ? "amber" : "neutral"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
											label: t("card.stale"),
											value: snapshot.counts.stale,
											tone: snapshot.counts.stale > 0 ? "amber" : "neutral"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
											label: t("card.unverifiable"),
											value: snapshot.counts.unverifiable ?? 0,
											tone: evidenceFlags ? "amber" : "neutral"
										})
									]
								}), records.map((record) => {
									const unverifiable = record.unverifiable === true;
									const tone = unverifiable || record.stale || record.self ? "amber" : "neutral";
									const meta = record.stale ? t("card.stale") : unverifiable ? t("card.unverifiable") : record.self ? t("card.self") : record.tip ?? "";
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										title: record.note !== null && record.note !== record.ref ? record.note : record.ref,
										style: {
											display: "flex",
											alignItems: "baseline",
											gap: 6,
											minWidth: 0,
											padding: "2px 0"
										},
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: {
													flex: "none",
													width: 34,
													fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
													fontSize: 10,
													color: tone === "neutral" ? COLORS.muted : toneText(tone)
												},
												children: record.kind
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: {
													flex: 1,
													minWidth: 0,
													overflow: "hidden",
													textOverflow: "ellipsis",
													whiteSpace: "nowrap",
													fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
													fontSize: 11,
													color: COLORS.muted
												},
												children: record.ref
											}),
											meta !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: {
													flex: "none",
													fontSize: 10.5,
													color: tone === "neutral" ? COLORS.faint : toneText(tone),
													whiteSpace: "nowrap"
												},
												children: meta
											})
										]
									}, record.id);
								})]
							})] })
						]
					}),
					staleError !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						title: staleError,
						style: {
							margin: "4px 6px 0 30px",
							fontSize: 11,
							lineHeight: "16px",
							color: toneText("amber")
						},
						children: t("panel.staleRead")
					}),
					(onRefresh !== void 0 || onOpenSidebar !== void 0) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginTop: 4,
							paddingTop: 4,
							paddingLeft: 6,
							paddingRight: 6,
							borderTop: `0.5px solid ${COLORS.line}`
						},
						children: [onRefresh !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: onRefresh,
							style: LINK_BUTTON,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
								width: "12",
								height: "12",
								viewBox: "0 0 16 16",
								fill: "none",
								stroke: "currentColor",
								strokeWidth: "1.5",
								strokeLinecap: "round",
								strokeLinejoin: "round",
								"aria-hidden": "true",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.7-3.98" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 2.8v2.9h-2.9" })]
							}), t("panel.refresh")]
						}), onOpenSidebar !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: onOpenSidebar,
							style: {
								...LINK_BUTTON,
								marginLeft: "auto"
							},
							children: t("aside.openFull")
						})]
					})
				]
			});
		}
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
		* v0.9 gives the sidebar its own information architecture instead of embedding the chat
		* bubble: a goal/progress overview, separate acceptance / plan / evidence cards, then the
		* read-only team snapshot (context budget, subagents, swarm board and Tower missions).
		* Every color comes from the host's semantic theme tokens, so light and dark themes both
		* use native surfaces and text colors.
		*
		* @module @jiyr0119/dsh-mission-deck/client/panel
		*/
		/** How often the panel re-reads the card while it is open. */
		const POLL_MS$1 = 2500;
		/** Repository the Star CTA points at. A plain external link: no request, no Remote call. */
		const REPO_URL = "https://github.com/Jiyr0119/dsh-mission-deck";
		/** Visually hidden but available to assistive technology. */
		const SR_ONLY$1 = {
			position: "absolute",
			width: 1,
			height: 1,
			padding: 0,
			margin: -1,
			overflow: "hidden",
			clip: "rect(0, 0, 0, 0)",
			whiteSpace: "nowrap",
			border: 0
		};
		/** Compact token count. */
		function fmtTokens(value) {
			if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
			return value >= 1e3 ? `${(value / 1e3).toFixed(1)}k` : String(value);
		}
		/** Colour for one tower mission status. */
		function towerStatusColor(status) {
			if (status === "merged" || status === "completed") return toneText("green");
			if (status === "blocked" || status === "abandoned") return toneText("red");
			if (status === "active" || status === "paused") return toneText("accent");
			return COLORS.faint;
		}
		/** A small label + value line used inside team cards. */
		function TeamCardTitle({ children, trailing }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					minWidth: 0
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						fontSize: 12,
						fontWeight: 600,
						color: COLORS.text,
						minWidth: 0
					},
					children
				}), trailing !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						marginLeft: "auto",
						display: "inline-flex",
						alignItems: "center",
						gap: 6,
						flex: "none"
					},
					children: trailing
				})]
			});
		}
		/**
		* Read-only neighbours: context budget, subagents, swarm board, tower missions.
		* Each card is independent; a missing plugin simply removes its card. The whole section
		* disappears when the Host found no neighbour data at all.
		* @param props - team view and translate seat.
		* @returns the section, or null when nothing is available.
		*/
		function TeamSection({ team, t }) {
			const { swarm, tower, context } = team;
			const subagents = team.subagents ?? null;
			const hasSubagents = subagents !== null && subagents.length > 0;
			if (swarm === null && tower === null && context === null && !hasSubagents) return null;
			const contextTone = context !== null && context.pct >= 80 ? "amber" : "accent";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"data-dsh-mission-team": true,
				style: {
					display: "flex",
					flexDirection: "column",
					gap: 8
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							fontSize: 11,
							fontWeight: 600,
							letterSpacing: ".04em",
							color: COLORS.faint
						},
						children: t("team.title")
					}),
					context !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
						data: "context",
						style: {
							padding: "10px 12px",
							display: "flex",
							flexDirection: "column",
							gap: 7
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamCardTitle, {
							trailing: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
									fontSize: 10.5,
									color: COLORS.faint
								},
								children: [
									fmtTokens(context.used),
									" / ",
									fmtTokens(context.window)
								]
							}),
							children: t("team.context")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								display: "flex",
								alignItems: "center",
								gap: 10
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									flex: "none",
									fontSize: 17,
									fontWeight: 650,
									lineHeight: 1.1,
									color: contextTone === "amber" ? toneText("amber") : COLORS.text,
									fontVariantNumeric: "tabular-nums"
								},
								children: [context.pct, "%"]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									flex: 1,
									minWidth: 40
								},
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgressBar, {
									percent: context.pct,
									tone: contextTone,
									height: 5,
									label: `${t("team.context")} ${context.pct}%`
								})
							})]
						})]
					}),
					hasSubagents && subagents !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
						data: "subagents",
						style: {
							padding: "10px 12px",
							display: "flex",
							flexDirection: "column",
							gap: 5
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamCardTitle, {
							trailing: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, { children: subagents.length }),
							children: t("team.subagents")
						}), subagents.map((subagent) => {
							const running = subagent.activity === "running";
							const activity = running ? t("team.subagentRunning") : t("team.subagentInactive");
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								title: `${subagent.label}${subagent.path !== null ? ` · ${subagent.path}` : ""} · ${activity}`,
								style: {
									display: "flex",
									alignItems: "center",
									gap: 8,
									minWidth: 0,
									padding: "3px 0",
									paddingLeft: Math.min(24, Math.max(0, subagent.depth - 1) * 12)
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										"aria-hidden": "true",
										style: {
											flex: "none",
											width: 7,
											height: 7,
											borderRadius: 999,
											background: running ? COLORS.green : COLORS.idle
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											flex: 1,
											minWidth: 0,
											overflow: "hidden",
											textOverflow: "ellipsis",
											whiteSpace: "nowrap",
											fontSize: 12,
											color: running ? COLORS.text : COLORS.muted
										},
										children: subagent.label
									}),
									running ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											flex: "none",
											fontSize: 10,
											color: toneText("green"),
											whiteSpace: "nowrap"
										},
										children: activity
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: SR_ONLY$1,
										children: activity
									})
								]
							}, subagent.id);
						})]
					}),
					swarm !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
						data: "swarm",
						style: {
							padding: "10px 12px",
							display: "flex",
							flexDirection: "column",
							gap: 7
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamCardTitle, {
								trailing: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
									tone: swarm.closed ? "neutral" : "green",
									children: swarm.closed ? t("team.closed") : t("team.active")
								}),
								children: t("team.swarm")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									fontSize: 12,
									color: COLORS.text,
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap"
								},
								children: swarm.title
							}),
							swarm.members.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									display: "flex",
									flexWrap: "wrap",
									gap: 4
								},
								children: swarm.members.map((member) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										display: "inline-flex",
										alignItems: "center",
										gap: 5,
										fontSize: 10.5,
										fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
										border: `1px solid ${COLORS.line}`,
										borderRadius: 999,
										padding: "1px 7px",
										color: member.state === "running" ? toneText("green") : COLORS.muted
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											"aria-hidden": "true",
											style: {
												width: 5,
												height: 5,
												borderRadius: 999,
												background: member.state === "running" ? COLORS.green : COLORS.idle
											}
										}),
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
									lineHeight: 1.55,
									color: COLORS.muted,
									overflowWrap: "anywhere"
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: {
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
											color: COLORS.faint
										},
										children: ["@", swarm.latest.from]
									}),
									"：",
									swarm.latest.text
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									fontSize: 10.5,
									color: COLORS.faint
								},
								children: [
									t("team.posts"),
									" ",
									swarm.postCount
								]
							})
						]
					}),
					tower !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
						data: "tower",
						style: {
							padding: "10px 12px",
							display: "flex",
							flexDirection: "column",
							gap: 6
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamCardTitle, { children: t("team.tower") }),
							tower.missions.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: {
									fontSize: 11,
									color: COLORS.faint
								},
								children: t("team.towerEmpty")
							}),
							tower.missions.map((mission) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									display: "flex",
									alignItems: "baseline",
									gap: 8,
									fontSize: 11.5,
									minWidth: 0
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											flex: "none",
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
											fontSize: 10,
											color: towerStatusColor(mission.status)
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
											color: COLORS.muted
										},
										children: mission.title
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: {
											flex: "none",
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
											fontSize: 10.5,
											color: COLORS.faint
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
		/** The bottom Star row; a plain external link, last in the panel DOM. */
		function StarRow({ t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-star": true,
				style: {
					display: "flex",
					alignItems: "center",
					flexWrap: "wrap",
					gap: 8,
					paddingTop: 10,
					borderTop: `1px solid ${COLORS.line}`
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						flex: "1 1 160px",
						minWidth: 0,
						fontSize: 12,
						lineHeight: 1.5,
						color: COLORS.muted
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
						border: `1px solid ${COLORS.lineStrong}`,
						borderRadius: 8,
						background: "transparent",
						color: LINK_TEXT,
						fontSize: 12,
						textDecoration: "none",
						whiteSpace: "nowrap",
						cursor: "pointer"
					},
					children: t("star.cta")
				})]
			});
		}
		/**
		* Render the mission panel.
		* @param props - session id, translate seat and Host reads.
		* @returns the panel.
		*/
		function MissionPanel(props) {
			const { sessionId, t } = props;
			const aside = props.variant === "aside";
			const snapshotRef = (0, react.useRef)(props.snapshot);
			snapshotRef.current = props.snapshot;
			const teamRef = (0, react.useRef)(props.team);
			teamRef.current = props.team;
			const alive = (0, react.useRef)(true);
			const sessionRef = (0, react.useRef)(sessionId);
			sessionRef.current = sessionId;
			const loadedSessionRef = (0, react.useRef)(void 0);
			const seqRef = (0, react.useRef)(0);
			const [state, setState] = (0, react.useState)({ phase: "idle" });
			const load = (0, react.useCallback)(async () => {
				if (typeof sessionId !== "string" || sessionId === "") {
					setState({ phase: "idle" });
					return;
				}
				const target = sessionId;
				const seq = ++seqRef.current;
				const switchingSession = loadedSessionRef.current !== target;
				loadedSessionRef.current = target;
				setState((previous) => switchingSession || previous.snapshot === void 0 ? { phase: "loading" } : previous);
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
			const snapshot = state.snapshot;
			const mission = snapshot !== void 0 && snapshot.empty !== true ? snapshot : void 0;
			const status = mission !== void 0 ? statusOf(mission) : null;
			const coverage = mission !== void 0 ? coverageOf(mission) : null;
			const announcement = !session ? t("panel.noSession") : state.phase === "loading" && snapshot === void 0 ? t("panel.loading") : state.phase === "error" && snapshot === void 0 ? `${t("panel.error")}${state.error === void 0 ? "" : `: ${state.error}`}` : snapshot?.empty === true ? t("card.empty") : status !== null && coverage !== null ? `${t(status.key)} · ${t("card.acceptance")} ${coverage.covered}/${coverage.total}` : "";
			const statusColor = status === null ? COLORS.idle : toneColor(status.tone);
			if (aside) {
				if (mission !== void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionAsideView, {
					snapshot: mission,
					t,
					onRefresh: refresh,
					...props.openSidebar === void 0 ? {} : { onOpenSidebar: props.openSidebar },
					...state.error === void 0 ? {} : { staleError: state.error }
				});
				if (state.phase === "error" && snapshot === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					"data-dsh-mission-panel": "aside",
					"data-dsh-mission-aside": "",
					style: {
						display: "flex",
						flexDirection: "column",
						minWidth: 0
					},
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						role: "alert",
						style: {
							margin: "2px 6px",
							fontSize: 12,
							lineHeight: "17px",
							color: toneText("red")
						},
						children: [
							t("panel.error"),
							": ",
							state.error ?? ""
						]
					})
				});
				return null;
			}
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-panel": true,
				"data-dsh-mission-variant": "sidebar",
				"aria-busy": state.phase === "loading",
				style: {
					padding: "0 14px 14px",
					display: "flex",
					flexDirection: "column",
					gap: 12,
					height: "100%",
					overflow: "auto",
					boxSizing: "border-box"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							paddingTop: 12
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 14,
									fontWeight: 600,
									color: COLORS.text
								},
								children: t("panel.title")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: { flex: 1 } }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: refresh,
								"aria-label": t("panel.refresh"),
								title: t("panel.refresh"),
								style: {
									flex: "none",
									width: 28,
									height: 28,
									display: "inline-flex",
									alignItems: "center",
									justifyContent: "center",
									color: COLORS.muted,
									background: "transparent",
									border: `1px solid ${COLORS.line}`,
									borderRadius: 8,
									padding: 0,
									cursor: "pointer"
								},
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
									width: "14",
									height: "14",
									viewBox: "0 0 16 16",
									fill: "none",
									stroke: "currentColor",
									strokeWidth: "1.4",
									strokeLinecap: "round",
									strokeLinejoin: "round",
									"aria-hidden": "true",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.7-3.98" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 2.8v2.9h-2.9" })]
								})
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "status",
						"aria-live": "polite",
						style: SR_ONLY$1,
						children: announcement
					}),
					!session && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
						data: "no-session",
						style: { padding: "18px 14px" },
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								fontSize: 12.5,
								color: COLORS.muted,
								margin: 0,
								lineHeight: 1.6
							},
							children: t("panel.noSession")
						})
					}),
					session && state.phase === "loading" && snapshot === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
						data: "loading",
						style: { padding: "18px 14px" },
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								fontSize: 12.5,
								color: COLORS.muted,
								margin: 0,
								lineHeight: 1.6
							},
							children: t("panel.loading")
						})
					}),
					session && state.phase === "error" && snapshot === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
						data: "error",
						style: {
							padding: "12px 14px",
							borderColor: tint(COLORS.red, 34),
							background: tint(COLORS.red, 7)
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
							role: "alert",
							style: {
								fontSize: 12.5,
								color: toneText("red"),
								margin: 0,
								lineHeight: 1.6
							},
							children: [
								t("panel.error"),
								": ",
								state.error ?? ""
							]
						})
					}),
					session && snapshot !== void 0 && snapshot.empty === true && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
						data: "empty",
						style: {
							padding: "22px 16px",
							textAlign: "center"
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							"aria-hidden": "true",
							style: {
								width: 28,
								height: 28,
								margin: "0 auto 8px",
								borderRadius: 9,
								border: `1px solid ${COLORS.lineStrong}`,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								color: COLORS.faint,
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
								fontSize: 13
							},
							children: "○"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								fontSize: 12.5,
								color: COLORS.muted,
								margin: 0,
								lineHeight: 1.6
							},
							children: t("panel.empty")
						})]
					}),
					mission !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
							data: "overview",
							style: {
								padding: "13px 14px 13px 16px",
								boxShadow: `inset 3px 0 0 ${statusColor}`
							},
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OverviewBlock, {
								snapshot: mission,
								t,
								variant: "panel"
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
							data: "acceptance",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AcceptanceBlock, {
								snapshot: mission,
								t
							})
						}),
						mission.plan !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
							data: "plan",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PlanBlock, {
								plan: mission.plan,
								t
							})
						}),
						mission.evidence.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
							data: "evidence",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceBlock, {
								snapshot: mission,
								t
							})
						}),
						mission.history.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
							data: "history",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(HistoryBlock, {
								snapshot: mission,
								t
							})
						})
					] }),
					session && state.team !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamSection, {
						team: state.team,
						t
					}),
					state.error !== void 0 && snapshot !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: 8,
							fontSize: 11,
							color: toneText("amber")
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
								color: toneText("amber"),
								background: "transparent",
								border: `1px solid ${tint(COLORS.amber, 42)}`,
								borderRadius: 8,
								padding: "4px 9px",
								minHeight: 28,
								cursor: "pointer"
							},
							children: t("panel.retry")
						})]
					}),
					mission !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: {
							fontSize: 11,
							color: COLORS.faint,
							margin: 0,
							lineHeight: 1.6
						},
						children: t("panel.hint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StarRow, { t })
				]
			});
		}
		// src/client/dock.tsx
		/**
		* The input-dock mission strip.
		*
		* Registered in `conversation.input.dock` — full-width entries above the composer card,
		* the same place dsh-service-console puts its background-services bar. Shown only while
		* the current conversation has an open mission. v0.9 keeps it to two compact rows: a
		* status/goal line and a segmented coverage track, so progress is visible without
		* opening the sidebar. The strip never opens the sidebar tab by itself.
		*
		* @module @jiyr0119/dsh-mission-deck/client/dock
		*/
		/** How often the strip re-reads the card while the conversation is open. */
		const POLL_MS = 3e3;
		/** Visually hidden but available to assistive technology. */
		const SR_ONLY = {
			position: "absolute",
			width: 1,
			height: 1,
			padding: 0,
			margin: -1,
			overflow: "hidden",
			clip: "rect(0, 0, 0, 0)",
			whiteSpace: "nowrap",
			border: 0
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
		* Render the compact mission strip, or nothing when there is no open mission.
		* @param props - snapshot, translate seat and open action.
		* @returns the strip or null.
		*/
		function MissionDockView({ snapshot, t, onOpen }) {
			if (snapshot === null || !dockVisible(snapshot)) return null;
			const { covered, total, percent } = coverageOf(snapshot);
			const status = statusOf(snapshot);
			const statusColor = toneColor(status.tone);
			const statusText = toneText(status.tone);
			const tones = snapshot.acceptance.map(acceptanceTone);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-dock": true,
				style: {
					boxSizing: "border-box",
					width: "calc(100% - var(--dsh-composer-side-clearance) - var(--dsh-composer-side-clearance) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset))",
					maxWidth: "calc(var(--dsh-composer-card-max-width) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset))",
					display: "flex",
					alignItems: "center",
					gap: 8,
					padding: "2px 2px 6px",
					margin: "0 auto",
					fontSize: 12,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: SR_ONLY,
						children: t("dock.label")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"aria-hidden": "true",
						style: {
							flex: "none",
							width: 7,
							height: 7,
							borderRadius: 999,
							background: statusColor
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							flex: "none",
							fontSize: 11.5,
							fontWeight: 600,
							color: statusText,
							whiteSpace: "nowrap"
						},
						children: t(status.key)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						title: snapshot.goal,
						style: {
							flex: 1,
							minWidth: 0,
							overflow: "hidden",
							textOverflow: "ellipsis",
							whiteSpace: "nowrap",
							color: COLORS.muted,
							fontSize: 12.5
						},
						children: snapshot.goal
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						title: `${t("card.acceptance")} ${covered}/${total} · ${percent}%`,
						style: {
							flex: "none",
							fontFamily: MONO,
							fontSize: 10.5,
							color: COLORS.muted,
							whiteSpace: "nowrap"
						},
						children: [
							t("card.acceptance"),
							" ",
							covered,
							"/",
							total
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							flex: "none",
							width: 44,
							display: "flex"
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: { flex: 1 },
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgressSegments, {
								tones: tones.length > 0 ? tones : ["neutral"],
								height: 4,
								label: `${t("card.acceptance")} ${covered}/${total}`
							})
						})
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
							minHeight: 28,
							fontSize: 11.5,
							fontWeight: 500,
							color: LINK_TEXT,
							background: "transparent",
							border: "none",
							borderRadius: 6,
							padding: "3px 6px",
							cursor: "pointer",
							whiteSpace: "nowrap"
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
		* Three contributions:
		* 1. a keyed `tool.call.toolview` entry per mission tool, so the chat renders the card
		*    instead of a raw JSON row;
		* 2. a right-sidebar tab (v0.2): `sidebarRightTabs.register` declares the tab type and
		*    the keyed `sidebar.right.pane.tab` slot renders the live card for the current
		*    session, read through the plugin's own Typert Remote namespace
		*    (`ctx.remote[MISSION_NAMESPACE]`);
		* 3. a section in the floating Session panel (`conversation.session.panel.section`,
		*    the same panel that hosts Environment / Context), so the mission card can sit
		*    beside the conversation instead of only in the right sidebar.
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
		/** Stable id of the Mission section in the floating Session panel. */
		const ASIDE_SECTION_ID = "mission-deck";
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
		* Open the floating Session panel and bring the Mission section into view.
		*
		* The Session panel has no public toggle service (its visibility is private to
		* `dsh-client-ui-session-panel`), so this uses the stable DOM marks the panel publishes:
		* the header toggle and the per-section `data-session-panel-section` attribute. Returns
		* false when the section or a usable toggle is absent, letting the caller fall back to
		* the right-sidebar tab.
		* @param slots - slot ledger used to confirm this plugin's section is registered.
		* @returns true when a Session panel was found and opened or revealed.
		*/
		function openMissionAside(slots, doc = typeof document === "undefined" ? void 0 : document) {
			if (doc === void 0) return false;
			if (!(typeof slots.entries === "function" ? slots.entries("conversation.session.panel.section") : []).some((entry) => entry.options.id === "mission-deck")) return false;
			const toggles = [...doc.querySelectorAll("[data-session-panel-toggle]")];
			const toggle = toggles.find((element) => element.getClientRects().length > 0) ?? toggles[0];
			if (toggle === void 0 || toggle.getAttribute("aria-disabled") === "true") return false;
			const alreadyOpen = toggle.getAttribute("aria-expanded") === "true";
			if (!alreadyOpen) toggle.click();
			let tries = 0;
			const reveal = () => {
				const section = doc.querySelector(`[data-session-panel-section="${ASIDE_SECTION_ID}"]`);
				if (section === null) {
					tries += 1;
					if (tries <= 40) setTimeout(reveal, 100);
					return;
				}
				const align = () => {
					if (section.hasAttribute("data-section-collapsed")) section.querySelector("[data-section-collapse]")?.click();
					section.scrollIntoView({
						block: "start",
						behavior: "smooth"
					});
				};
				align();
				setTimeout(align, 300);
				setTimeout(align, 800);
			};
			if (alreadyOpen) reveal();
			else setTimeout(reveal, 60);
			return true;
		}
		/**
		* Mount the card registrations, the sidebar tab, the Session-panel section and the
		* Remote contribution.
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
				ctx.inject(["remote", `remote:${MISSION_NAMESPACE}`], (scope) => {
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
					name: "conversation.session.panel.section",
					id: ASIDE_SECTION_ID,
					order: 1e3,
					label: () => translate("panel.title"),
					locale: NS,
					priority: SIDEBAR_PRIORITY,
					inject: () => ({
						snapshot: (sessionId) => callSnapshot(face, sessionId),
						team: async () => ({
							ok: true,
							team: emptyTeamView()
						}),
						openSidebar: () => {
							try {
								nav?.openTab?.(TAB_KIND);
							} catch {}
						}
					})
				}, ((props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SafeBoundary, {
					fallback: null,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionPanel, {
						...props,
						variant: "aside"
					})
				})));
			} catch (error) {
				console.warn(`[${NS}] session panel section unavailable; the floating task card is not mounted:`, error);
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
								if (openMissionAside(slots)) return;
							} catch {}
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
		exports.ASIDE_SECTION_ID = ASIDE_SECTION_ID;
		exports.apply = apply;
		exports.inject = inject;
		exports.openMissionAside = openMissionAside;
		return module.exports;
	}
});
