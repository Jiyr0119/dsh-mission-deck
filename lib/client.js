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
		/** Default policy: automatic acceptance, no reviewer requirement. */
		const DEFAULT_CLOSE_POLICY = {
			acceptance: "auto",
			review: "off"
		};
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
					closePolicy: record.closePolicy === void 0 || record.closePolicy === null ? void 0 : {
						acceptance: record.closePolicy.acceptance === "user" ? "user" : "auto",
						review: record.closePolicy.review === "required" ? "required" : "off"
					},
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
						acceptance: Array.isArray(item?.acceptance) ? item.acceptance.filter((value) => typeof value === "number" && Number.isInteger(value)) : [],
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
		// src/client/derived.ts
		/**
		* Pure derivation helpers for the Mission Deck card, sidebar and composer strip.
		*
		* Every function here is a deterministic view over a `MissionSnapshot`: evidence
		* status, acceptance reasons, list filters, the next-step callout and selection
		* reconciliation. The module imports only shared types, so it stays out of React,
		* DOM and Remote concerns and can be unit-tested without a browser.
		*
		* @module @jiyr0119/dsh-mission-deck/client/derived
		*/
		/**
		* Derive the display status of one evidence record.
		*
		* Precedence is `self` → `stale` → `unverifiable` → `measured`. A record missing its
		* fingerprint (legacy snapshots may still carry `tip: null`) is unverifiable too; an
		* explicitly unverifiable record stays unverifiable even when a tip string is present.
		* @param record - Evidence record from a snapshot.
		* @returns its derived status.
		*/
		function evidenceStatus(record) {
			if (record.self) return "self";
			if (record.stale) return "stale";
			if (record.unverifiable || record.tip === null) return "unverifiable";
			return "measured";
		}
		/**
		* Derive why an acceptance criterion is covered or not.
		*
		* Precedence is `covered` → `expired` → `selfOnly` → `unverifiable` → `none`, matching
		* the card's existing row labels and marks.
		* @param item - Acceptance row from a snapshot.
		* @returns the reason key for that row.
		*/
		function acceptanceReason(item) {
			if (item.covered) return "covered";
			if (item.expired) return "expired";
			if (item.selfOnly) return "selfOnly";
			if (item.unverifiable) return "unverifiable";
			return "none";
		}
		/**
		* Summarize coverage for the progress ring and footers.
		*
		* `attention` counts uncovered criteria with at least one warning flag (`expired`,
		* `selfOnly` or `unverifiable`); `empty` counts the remaining uncovered criteria that
		* have no evidence at all. `percent` rounds to the nearest integer and is 0 for an
		* empty mission.
		* @param snapshot - Mission snapshot to summarize.
		* @returns covered/total counts, rounded percentage and the two uncovered buckets.
		*/
		function coverageOf(snapshot) {
			const acceptance = snapshot.acceptance ?? [];
			let covered = 0;
			let attention = 0;
			let empty = 0;
			for (const item of acceptance) {
				if (item.covered) {
					covered += 1;
					continue;
				}
				if (item.expired || item.selfOnly || item.unverifiable) attention += 1;
				else empty += 1;
			}
			const total = acceptance.length;
			const percent = total === 0 ? 0 : Math.round(covered / total * 100);
			return {
				covered,
				total,
				percent,
				attention,
				empty
			};
		}
		/**
		* Filter acceptance rows while preserving their original order.
		* @param items - Acceptance rows in mission order.
		* @param filter - `all`, `uncovered` or `covered`.
		* @returns the original array for `all`, otherwise a filtered copy.
		*/
		function filterAcceptance(items, filter) {
			if (filter === "uncovered") return items.filter((item) => !item.covered);
			if (filter === "covered") return items.filter((item) => item.covered);
			return items;
		}
		/**
		* Filter evidence records and return them newest first.
		*
		* The snapshot stores evidence oldest first, so the result is always a reversed copy
		* of the input. An acceptance selection matches only the record's `acceptance` ids;
		* the display-only `ref` is never consulted. Records written before v0.10 have no
		* `acceptance` field and are therefore matched by no acceptance id. No input
		* validation is performed: an unknown id simply matches nothing.
		* @param records - Evidence records, oldest first.
		* @param options - Acceptance id filter and status filter.
		* @returns matching records, newest first; the input array is not modified.
		*/
		function filterEvidence(records, options) {
			return records.slice().reverse().filter((record) => {
				if (options.accId !== null && !(record.acceptance ?? []).includes(options.accId)) return false;
				if (options.filter !== "all" && evidenceStatus(record) !== options.filter) return false;
				return true;
			});
		}
		/**
		* Build the evidence list view for the current selection and filters.
		*
		* `matching` is the filtered list, newest first. The list auto-expands when the user
		* asks for all rows, picks a non-`all` evidence filter, or selects an acceptance;
		* otherwise only the latest six matching rows are visible. Selecting an evidence row
		* alone never expands the list. `total` is always the full evidence count on the
		* snapshot, not the number of matching rows.
		* @param snapshot - Mission snapshot.
		* @param options - Selected acceptance id, evidence status filter and show-all flag.
		* @returns matching rows, visible rows, total evidence count and auto-expand state.
		*/
		function evidenceListOf(snapshot, options) {
			const records = snapshot.evidence ?? [];
			const matching = filterEvidence(records, {
				accId: options.selectedAccId,
				filter: options.evidenceFilter
			});
			const autoExpand = options.showAll || options.evidenceFilter !== "all" || options.selectedAccId !== null;
			return {
				matching,
				visible: autoExpand ? matching : matching.slice(0, 6),
				total: records.length,
				autoExpand
			};
		}
		/**
		* Decide what the next-step callout should say.
		*
		* Priority: no mission (`empty`), closed and frozen, a review that actually blocks
		* closing (only when `closePolicy.review === 'required'` and the review is requested,
		* objected or stale), uncovered criteria, ready to close, and finally
		* covered-but-waiting with the reason (review, user confirmation or unknown). A review
		* recorded while the policy does not require one is informational, never a blocker.
		* Uncovered items are derived from `snapshot.acceptance` order; `snapshot.uncovered` is
		* ignored so a stale or differently ordered id list cannot change the callout.
		* @param snapshot - Mission snapshot.
		* @returns the next-step descriptor for the callout.
		*/
		function nextStepOf(snapshot) {
			if (snapshot.empty === true) return { kind: "empty" };
			const { covered, total } = coverageOf(snapshot);
			if (snapshot.closed) return {
				kind: "closed",
				outcome: snapshot.outcome,
				covered,
				total,
				summary: snapshot.summary,
				at: snapshot.updatedAt
			};
			const review = snapshot.review ?? null;
			const items = uncoveredItemsOf(snapshot);
			const policy = snapshot.closePolicy ?? DEFAULT_CLOSE_POLICY;
			if (policy.review === "required" && review !== null && reviewNeedsAttention(review)) return {
				kind: "review",
				reviewState: reviewStateOf(review),
				review,
				items,
				covered,
				total
			};
			if (items.length > 0) return {
				kind: "uncovered",
				items
			};
			if (snapshot.canClose === true) return {
				kind: "ready",
				covered,
				total,
				measured: snapshot.counts?.measured ?? 0
			};
			const reviewReady = review !== null && review.status === "passed" && reviewIsFresh(review);
			return {
				kind: "waiting",
				covered,
				total,
				reason: policy.review === "required" && !reviewReady ? "review" : policy.acceptance === "user" ? "user" : "unknown"
			};
		}
		/**
		* Keep acceptance and evidence selections consistent with what is actually rendered.
		*
		* A selected acceptance hidden by the acceptance filter is cleared together with the
		* evidence focus. A selected evidence row is cleared when it no longer exists, is not
		* in the visible list (for example after collapsing back to the latest six), or links
		* to an acceptance hidden by the acceptance filter. Inputs are never mutated; a new
		* state object is always returned with every filter field carried over.
		* @param state - Current selection and filter state.
		* @param snapshot - Current mission snapshot.
		* @returns the reconciled state plus which selections were cleared.
		*/
		function reconcileSelection(state, snapshot) {
			const acceptance = snapshot.acceptance ?? [];
			const visibleAcc = new Set(filterAcceptance(acceptance, state.accFilter).map((item) => item.id));
			let selectedAccId = state.selectedAccId;
			let selectedEvId = state.selectedEvId;
			let accCleared = false;
			let evCleared = false;
			if (selectedAccId !== null && !visibleAcc.has(selectedAccId)) {
				selectedAccId = null;
				selectedEvId = null;
				accCleared = true;
				evCleared = true;
			}
			const list = evidenceListOf(snapshot, {
				selectedAccId,
				evidenceFilter: state.evFilter,
				showAll: state.showAll
			});
			if (selectedEvId !== null) {
				const focused = (snapshot.evidence ?? []).find((record) => record.id === selectedEvId);
				const stillVisible = list.visible.some((record) => record.id === selectedEvId);
				const linkedHidden = focused !== void 0 && (focused.acceptance ?? []).some((id) => !visibleAcc.has(id));
				if (focused === void 0 || !stillVisible || linkedHidden) {
					selectedEvId = null;
					evCleared = true;
				}
			}
			return {
				state: {
					selectedAccId,
					selectedEvId,
					accFilter: state.accFilter,
					evFilter: state.evFilter,
					showAll: state.showAll
				},
				accCleared,
				evCleared
			};
		}
		/** A review is fresh unless an old snapshot explicitly says otherwise. */
		function reviewIsFresh(review) {
			return review.fresh !== false;
		}
		/** True when the review blocks closing: requested, objected or stale. */
		function reviewNeedsAttention(review) {
			return review.status === "requested" || review.status === "objected" || !reviewIsFresh(review);
		}
		/** Blocking review state; only called for reviews that need attention. */
		function reviewStateOf(review) {
			if (review.status === "requested") return "requested";
			if (!reviewIsFresh(review)) return "stale";
			return "objected";
		}
		/** Uncovered criteria in acceptance order, with their display reason. */
		function uncoveredItemsOf(snapshot) {
			const items = [];
			for (const item of snapshot.acceptance ?? []) {
				if (item.covered) continue;
				const reason = acceptanceReason(item);
				if (reason === "covered") continue;
				items.push({
					id: item.id,
					reason,
					text: item.text
				});
			}
			return items;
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
		// src/client/viz.tsx
		/** Geometry shared by every coverage ring. */
		const VIEW = 80;
		const CENTER = VIEW / 2;
		const RADIUS = 33;
		const STROKE = 8.5;
		const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
		/** A circle starts at 3 o'clock; rotate it so segment 1 starts at 12 o'clock. */
		const ROTATION = `rotate(-90 ${CENTER} ${CENTER})`;
		/**
		* Tone → stroke color.
		*
		* Green and amber are the coverage states. Neutral deliberately uses the host's solid
		* idle gray (`COLORS.idle`) instead of a 45% tint of `muted`, so an uncovered segment
		* stays clearly visible on both the light and dark card fills. Accent/red are mapped for
		* completeness even though the planned callers only pass green/amber/neutral.
		*/
		const RING_TONES = {
			green: toneColor("green"),
			amber: toneColor("amber"),
			neutral: COLORS.idle,
			accent: toneColor("accent"),
			red: toneColor("red")
		};
		/**
		* Split the circumference into `count` equal slots and leave a small gap between arcs.
		*
		* More than 8 segments narrow the gap so each arc stays legible; on a ring smaller than
		* 24px the gap shrinks once more (a 20px dock ring still separates 12 criteria). The gap
		* is capped at 40% of a slot so even an unexpectedly large `tones` array can never make
		* arcs overlap or overflow.
		*/
		function ringLayout(count, size) {
			const step = CIRCUMFERENCE / count;
			const gap = Math.min(count > 8 ? size < 24 ? 3 : 4 : 5.5, step * .4);
			return {
				arc: step - gap,
				step,
				gap
			};
		}
		/**
		* Segmented coverage ring: one clockwise arc per acceptance criterion.
		*
		* The SVG is always 80×80 with a 33-unit radius and 8.5-unit stroke; the outer span
		* scales it to `size`. With no criteria a single gray base ring is drawn instead. The
		* center fraction and caption are HTML overlays (and hidden from assistive tech, since
		* the outer `role="img"` label already carries the counts).
		*/
		function CoverageRing({ tones, covered, total, size = 64, caption, label }) {
			const count = tones.length;
			const showCenter = size >= 40;
			const layout = count > 0 ? ringLayout(count, size) : null;
			const dash = layout === null ? "" : `${layout.arc.toFixed(2)} ${(CIRCUMFERENCE - layout.arc).toFixed(2)}`;
			const fractionSize = Math.max(9, Math.round(size * .265));
			const captionSize = size >= 56 ? 11 : 9;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				role: "img",
				"aria-label": label,
				"data-dsh-mission-coverage-ring": true,
				style: {
					position: "relative",
					display: "inline-flex",
					alignItems: "center",
					justifyContent: "center",
					flex: "none",
					width: size,
					height: size,
					lineHeight: 1
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
					viewBox: `0 0 ${VIEW} ${VIEW}`,
					width: size,
					height: size,
					"aria-hidden": "true",
					focusable: "false",
					style: {
						display: "block",
						width: "100%",
						height: "100%"
					},
					children: layout === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: CENTER,
						cy: CENTER,
						r: RADIUS,
						fill: "none",
						strokeWidth: STROKE,
						strokeLinecap: "butt",
						style: { stroke: COLORS.idle },
						"data-role": "track"
					}) : tones.map((tone, index) => {
						const offset = -(index * layout.step + layout.gap / 2);
						return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
							cx: CENTER,
							cy: CENTER,
							r: RADIUS,
							fill: "none",
							strokeWidth: STROKE,
							strokeLinecap: "butt",
							strokeDasharray: dash,
							strokeDashoffset: offset.toFixed(2),
							transform: ROTATION,
							style: { stroke: RING_TONES[tone] },
							"data-tone": tone,
							"data-segment": index + 1
						}, index);
					})
				}), showCenter && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					"aria-hidden": "true",
					style: {
						position: "absolute",
						inset: 0,
						display: "flex",
						flexDirection: "column",
						alignItems: "center",
						justifyContent: "center",
						pointerEvents: "none",
						lineHeight: 1,
						textAlign: "center"
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
							fontSize: fractionSize,
							fontWeight: 700,
							letterSpacing: "-0.03em",
							color: COLORS.text,
							fontVariantNumeric: "tabular-nums",
							whiteSpace: "nowrap"
						},
						children: [covered, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								fontStyle: "normal",
								fontWeight: 500,
								fontSize: "0.74em",
								color: COLORS.muted,
								marginLeft: 1
							},
							children: ["/", total]
						})]
					}), caption ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							marginTop: 3,
							fontSize: captionSize,
							fontWeight: 500,
							color: COLORS.muted,
							lineHeight: 1.15,
							whiteSpace: "nowrap"
						},
						children: caption
					}) : null]
				})]
			});
		}
		/** Fixed display order of the four evidence buckets. */
		const COMPOSITION_ORDER = [
			"measured",
			"self",
			"stale",
			"unverifiable"
		];
		/**
		* Per-bucket paint. Self-reported evidence is a washed amber with an inset ring so it
		* reads differently from stale evidence (solid amber); unverifiable evidence adds a
		* diagonal hatch on top of a faint amber fill. All paints come from host tokens.
		*/
		const COMPOSITION_PAINT = {
			measured: { backgroundColor: COLORS.green },
			self: {
				backgroundColor: `color-mix(in srgb, ${COLORS.amber} 55%, ${COLORS.raised})`,
				boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${COLORS.amber} 80%, ${COLORS.text})`
			},
			stale: { backgroundColor: COLORS.amber },
			unverifiable: {
				backgroundColor: tint(COLORS.amber, 14),
				backgroundImage: `repeating-linear-gradient(135deg, ${COLORS.amber} 0 2px, transparent 2px 5px)`
			}
		};
		/** Ignore negative, NaN or infinite counts so flex sizing can never break. */
		function countOf(value) {
			return Number.isFinite(value) && value > 0 ? value : 0;
		}
		/**
		* Evidence composition bar: measured → self → stale → unverifiable.
		*
		* Each non-zero bucket gets one flex segment (`flexGrow = count`, `flexBasis = 0`,
		* `minWidth = 4px`) in that fixed order; zero-count buckets are omitted so they leave no
		* gap. When every bucket is zero a single muted track preserves the bar's height and
		* width, so callers always render a stable block.
		*/
		function EvidenceComposition({ counts, height = 6, label }) {
			const segments = COMPOSITION_ORDER.map((kind) => ({
				kind,
				count: countOf(counts[kind])
			})).filter((segment) => segment.count > 0);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "img",
				"aria-label": label,
				"data-dsh-mission-evidence-composition": true,
				style: {
					display: "flex",
					gap: 3,
					alignItems: "stretch",
					width: "100%",
					minWidth: 0,
					height,
					borderRadius: 999,
					overflow: "hidden"
				},
				children: segments.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"data-role": "track",
					style: {
						flexGrow: 1,
						flexBasis: 0,
						minWidth: 4,
						height: "100%",
						borderRadius: 999,
						backgroundColor: tint(COLORS.muted, 16)
					}
				}) : segments.map(({ kind, count }) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"data-kind": kind,
					"data-count": count,
					style: {
						flexGrow: count,
						flexBasis: 0,
						minWidth: count > 0 ? 4 : 0,
						height: "100%",
						borderRadius: 999,
						...COMPOSITION_PAINT[kind]
					}
				}, kind))
			});
		}
		// src/client/card.tsx
		/** Join every text part of a tool result block. */
		function textOfBlock(block) {
			if (block === void 0 || !Array.isArray(block.content)) return "";
			return block.content.filter((part) => part !== null && typeof part === "object" && part.type === "text" && typeof part.text === "string").map((part) => part.text).join("");
		}
		/** Full-width primary action used by the snapshot's single CTA. */
		const PRIMARY_BUTTON$1 = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 6,
			flex: "none",
			height: 32,
			minHeight: 30,
			padding: "0 12px",
			border: "none",
			borderRadius: 8,
			background: COLORS.accent,
			color: COLORS.onAccent,
			fontFamily: "inherit",
			fontSize: 12,
			fontWeight: 600,
			lineHeight: 1.2,
			cursor: "pointer",
			whiteSpace: "nowrap"
		};
		/** Status label and tone for one snapshot; same rules as the sidebar status chip. */
		function statusOf$3(snapshot) {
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
		/** Tone for one acceptance criterion: covered → green, warning → amber, else neutral. */
		function acceptanceTone$3(item) {
			switch (acceptanceReason(item)) {
				case "covered": return "green";
				case "expired":
				case "selfOnly":
				case "unverifiable": return "amber";
				default: return "neutral";
			}
		}
		/** Static symbol and readable state for one acceptance cell; never interactive. */
		function acceptanceMark(item, t) {
			switch (acceptanceReason(item)) {
				case "covered": return {
					mark: "✓",
					state: t("ring.covered")
				};
				case "expired": return {
					mark: "!",
					state: t("card.expired")
				};
				case "selfOnly": return {
					mark: "~",
					state: t("card.self")
				};
				case "unverifiable": return {
					mark: "?",
					state: t("card.unverifiable")
				};
				default: return {
					mark: "○",
					state: t("card.noEvidence")
				};
			}
		}
		/** Map the derived next-step descriptor onto the snapshot's single-line summary. */
		function nextLineOf$1(next, t) {
			if (next.kind === "empty") return {
				tone: "neutral",
				text: ""
			};
			if (next.kind === "closed") {
				const outcome = next.outcome === null ? t("card.closed") : t(`status.${next.outcome}`);
				return {
					tone: "neutral",
					text: t("next.short.closed").replace("{outcome}", outcome)
				};
			}
			if (next.kind === "review") {
				const detail = [next.review.reason, next.review.fix].filter((part) => typeof part === "string" && part !== "").join(" · ");
				return {
					tone: next.reviewState === "objected" ? "red" : "amber",
					text: t(`next.short.review.${next.reviewState}`),
					...detail === "" ? {} : { detail }
				};
			}
			if (next.kind === "uncovered") return {
				tone: "amber",
				text: t("next.short.uncovered").replace("{n}", String(next.items.length))
			};
			if (next.kind === "ready") return {
				tone: "green",
				text: t("next.short.ready")
			};
			return {
				tone: "amber",
				text: t(next.reason === "review" ? "next.short.waiting" : next.reason === "user" ? "next.short.waiting.user" : "next.short.waiting.unknown")
			};
		}
		/** One inline evidence count in the snapshot stats row. */
		function Count({ kind, label, value, tone = "neutral" }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				"data-dsh-mission-count": kind,
				style: {
					whiteSpace: "nowrap",
					color: COLORS.muted
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }),
					" ",
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", {
						style: {
							fontFamily: MONO,
							fontSize: 11,
							fontWeight: 600,
							color: tone === "neutral" ? COLORS.text : toneText(tone)
						},
						children: value
					})
				]
			});
		}
		/**
		* Render the compact one-line summary used by the high-frequency mission tools.
		*
		* It keeps the status chip, a truncated goal, the coverage count, the evidence count and
		* an amber unverifiable count when there is one. Acceptance text and evidence refs stay
		* out of the chat row; the checkpoint snapshot and the sidebar show them.
		* @param props - snapshot and translate seat.
		* @returns one line of summary markup.
		*/
		function MissionCompactView({ snapshot, t }) {
			const { covered, total } = coverageOf(snapshot);
			const { key: statusKey, tone: statusTone } = statusOf$3(snapshot);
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
		* @param props - tool row phase, result block, translate seat, compact flag and open action.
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
				t,
				onOpenCurrent: props.onOpenCurrent
			});
		}
		/**
		* Render the read-only snapshot card from one tool result.
		*
		* This is a historical record, not a second live view: it holds no selection, filter or
		* polling state and never renders evidence rows or mutating controls. The only action is
		* the optional "Open current mission card" button, which jumps to the live sidebar.
		* @param props - snapshot, translate seat and optional open action.
		* @returns the snapshot card.
		*/
		function MissionCardView({ snapshot, t, onOpenCurrent }) {
			const status = statusOf$3(snapshot);
			const { covered, total, attention, empty } = coverageOf(snapshot);
			const tones = snapshot.acceptance.map(acceptanceTone$3);
			const rawCounts = snapshot.counts;
			const evidenceCount = rawCounts?.evidence ?? 0;
			const measured = rawCounts?.measured ?? 0;
			const selfCount = rawCounts?.self ?? 0;
			const staleCount = rawCounts?.stale ?? 0;
			const unverifiableCount = rawCounts?.unverifiable ?? 0;
			const next = nextLineOf$1(nextStepOf(snapshot), t);
			const ringLabel = `${t("card.acceptance")} ${covered}/${total} · ${t("ring.attention")} ${attention} · ${t("ring.empty")} ${empty}`;
			const compositionLabel = [
				`${t("card.evidence")} ${evidenceCount}`,
				`${t("card.measured")} ${measured}`,
				`${t("card.self")} ${selfCount}`,
				`${t("card.stale")} ${staleCount}`,
				`${t("card.unverifiable")} ${unverifiableCount}`
			].join(" · ");
			const summaryCounts = t("card.summaryCounts").replace("{acceptance}", String(total)).replace("{evidence}", String(evidenceCount));
			const nextBorder = next.tone === "green" ? COLORS.green : next.tone === "red" ? COLORS.red : next.tone === "amber" ? COLORS.amber : COLORS.lineStrong;
			const nextBackground = next.tone === "neutral" ? COLORS.raised : tint(nextBorder, 9);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-card": "",
				"data-dsh-mission-snapshot": "",
				role: "group",
				"aria-label": `${t("tab.title")} · ${t("card.snapshot")}`,
				style: {
					border: `1px solid ${COLORS.line}`,
					borderRadius: 12,
					background: COLORS.surface,
					padding: "12px 14px",
					display: "flex",
					flexDirection: "column",
					gap: 10,
					maxWidth: 640,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: "6px 8px",
							minWidth: 0
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 14,
									fontWeight: 600,
									color: COLORS.text,
									letterSpacing: ".005em"
								},
								children: t("tab.title")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								"data-dsh-mission-snapshot-badge": "",
								style: {
									display: "inline-flex",
									alignItems: "center",
									gap: 4,
									flex: "none",
									height: 22,
									padding: "0 8px",
									borderRadius: 999,
									border: `1px dashed ${COLORS.lineStrong}`,
									background: COLORS.raised,
									color: COLORS.muted,
									fontSize: 11,
									fontWeight: 600,
									whiteSpace: "nowrap"
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
									width: "11",
									height: "11",
									viewBox: "0 0 16 16",
									fill: "none",
									stroke: "currentColor",
									strokeWidth: "1.5",
									strokeLinecap: "round",
									strokeLinejoin: "round",
									"aria-hidden": "true",
									focusable: "false",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										x: "3.2",
										y: "7",
										width: "9.6",
										height: "6.5",
										rx: "1.6"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" })]
								}), t("card.snapshot")]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"data-dsh-mission-snapshot-id": "",
								title: snapshot.id,
								style: {
									minWidth: 0,
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap",
									fontFamily: MONO,
									fontSize: 11,
									color: COLORS.muted
								},
								children: snapshot.id
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									marginLeft: "auto",
									flex: "none"
								},
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
									tone: status.tone,
									filled: true,
									children: t(status.key)
								})
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "flex-start",
							gap: 12,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CoverageRing, {
							tones,
							covered,
							total,
							size: 44,
							label: ringLabel
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								flex: 1,
								minWidth: 0,
								display: "flex",
								flexDirection: "column",
								gap: 3
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 11,
									fontWeight: 600,
									letterSpacing: ".04em",
									color: COLORS.muted
								},
								children: t("card.goal")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								"data-dsh-mission-snapshot-goal": "",
								title: snapshot.goal,
								style: {
									margin: 0,
									color: COLORS.text,
									fontSize: 13,
									fontWeight: 600,
									lineHeight: 1.55,
									overflowWrap: "anywhere",
									display: "-webkit-box",
									WebkitBoxOrient: "vertical",
									WebkitLineClamp: 3,
									overflow: "hidden"
								},
								children: snapshot.goal
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-snapshot-stats": "",
						role: "group",
						"aria-label": summaryCounts,
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 6,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceComposition, {
							counts: {
								measured,
								self: selfCount,
								stale: staleCount,
								unverifiable: unverifiableCount
							},
							height: 8,
							label: compositionLabel
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								display: "flex",
								alignItems: "center",
								flexWrap: "wrap",
								gap: "3px 12px",
								fontSize: 11.5,
								color: COLORS.muted,
								minWidth: 0
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
									kind: "evidence",
									label: t("card.evidence"),
									value: evidenceCount
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
									kind: "measured",
									label: t("card.measured"),
									value: measured,
									tone: measured > 0 ? "green" : "neutral"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
									kind: "self",
									label: t("card.self"),
									value: selfCount,
									tone: selfCount > 0 ? "amber" : "neutral"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
									kind: "stale",
									label: t("card.stale"),
									value: staleCount,
									tone: staleCount > 0 ? "amber" : "neutral"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Count, {
									kind: "unverifiable",
									label: t("card.unverifiable"),
									value: unverifiableCount,
									tone: unverifiableCount > 0 ? "amber" : "neutral"
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-snapshot-acceptance": "",
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 5,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								fontSize: 11,
								fontWeight: 600,
								letterSpacing: ".04em",
								color: COLORS.muted
							},
							children: [
								t("card.acceptance"),
								" · ",
								covered,
								"/",
								total,
								" ",
								t("ring.covered")
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							"data-dsh-mission-snapshot-cells": "",
							style: {
								display: "flex",
								flexWrap: "wrap",
								gap: 4
							},
							children: snapshot.acceptance.map((item) => {
								const tone = acceptanceTone$3(item);
								const { mark, state } = acceptanceMark(item, t);
								const border = tone === "green" ? tint(COLORS.green, 36) : tone === "amber" ? tint(COLORS.amber, 34) : COLORS.line;
								const markColor = tone === "green" ? toneText("green") : tone === "amber" ? toneText("amber") : COLORS.muted;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									"data-dsh-mission-snapshot-cell": "",
									"data-acc": item.id,
									"data-tone": tone,
									role: "img",
									"aria-label": `${t("card.acceptance")} #${item.id}: ${state}`,
									title: `${t("card.acceptance")} #${item.id}: ${state}`,
									style: {
										display: "inline-flex",
										alignItems: "center",
										gap: 3,
										height: 24,
										padding: "0 6px",
										borderRadius: 6,
										border: `1px solid ${border}`,
										background: tone === "amber" ? tint(COLORS.amber, 9) : COLORS.raised,
										fontFamily: MONO,
										fontSize: 11,
										color: COLORS.muted
									},
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("b", {
										style: {
											fontWeight: 700,
											color: COLORS.text
										},
										children: ["#", item.id]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										"aria-hidden": "true",
										style: {
											fontWeight: 700,
											color: markColor
										},
										children: mark
									})]
								}, item.id);
							})
						})]
					}),
					next.text !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-snapshot-next": "",
						"data-tone": next.tone,
						title: next.detail,
						role: "note",
						"aria-label": next.detail === void 0 || next.detail === "" ? next.text : `${next.text} · ${next.detail}`,
						style: {
							display: "flex",
							alignItems: "flex-start",
							gap: 7,
							minWidth: 0,
							padding: "8px 10px",
							border: `1px solid ${next.tone === "neutral" ? COLORS.lineStrong : tint(nextBorder, 34)}`,
							borderRadius: 8,
							background: nextBackground
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							"aria-hidden": "true",
							style: {
								flex: "none",
								width: 6,
								height: 6,
								marginTop: 6,
								borderRadius: 999,
								background: next.tone === "neutral" ? COLORS.idle : nextBorder
							}
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								margin: 0,
								minWidth: 0,
								fontSize: 12,
								lineHeight: 1.55,
								fontWeight: 500,
								color: next.tone === "neutral" ? COLORS.muted : toneText(next.tone),
								overflowWrap: "anywhere"
							},
							children: next.text
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-snapshot-foot": "",
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: 8,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							"data-dsh-mission-snapshot-note": "",
							style: {
								flex: "1 1 190px",
								minWidth: 0,
								margin: 0,
								fontSize: 11.5,
								lineHeight: 1.55,
								color: COLORS.muted
							},
							children: t("card.snapshotNote")
						}), onOpenCurrent !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							"data-dsh-mission-open-current": "",
							onClick: () => {
								try {
									onOpenCurrent();
								} catch {}
							},
							style: PRIMARY_BUTTON$1,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
								width: "13",
								height: "13",
								viewBox: "0 0 16 16",
								fill: "none",
								stroke: "currentColor",
								strokeWidth: "1.5",
								strokeLinecap: "round",
								strokeLinejoin: "round",
								"aria-hidden": "true",
								focusable: "false",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
									x: "2.2",
									y: "2.6",
									width: "11.6",
									height: "10.8",
									rx: "2.4"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9.6 2.6v10.8" })]
							}), t("card.openCurrent")]
						})]
					})
				]
			});
		}
		// src/client/file-address.ts
		/**
		* Evidence file reference parsing and right-sidebar resource address construction.
		*
		* Verified against the DSH 0.4.0-rc.1 source (not yet exercised in a live shell):
		* `sidebarRight.openResource(address, { params: { line } })` takes a
		* `dsh-resource://file/session/<encoded-session>/<absolute-path>` address, where the
		* path is absolute and separated by `/`. A reference like `src/client/sections.tsx:232`
		* is split into a path and a 1-based line number; the line travels in `params`, never
		* in the address. The module is pure and imports nothing, so it stays unit-testable
		* without a browser or the host.
		*
		* @module @jiyr0119/dsh-mission-deck/client/file-address
		*/
		/** Scheme prefix every resource address starts with. */
		const PREFIX$1 = "dsh-resource://file/";
		/** Encode one path segment, keeping drive-letter colons readable (`C:` not `C%3A`). */
		const enc = (s) => encodeURIComponent(s).replace(/%3A/gi, ":");
		/** Encode an absolute path segment by segment so separators stay `/`. */
		const encPath = (p) => p.split("/").map(enc).join("/");
		/**
		* Whether a path is absolute (Unix `/...`, Windows `C:\...` / `C:/...`, UNC `\\...`).
		* @param p - path to classify.
		* @returns true when the path does not need a working directory.
		*/
		const isAbsPath = (p) => p.startsWith("/") || /^[A-Za-z]:[/\\]/.test(p) || p.startsWith("\\\\");
		/**
		* Resolve `p` against `cwd` when it is relative; absolute paths and a missing cwd pass
		* through unchanged. Used only to build the address shown to the resource service.
		*/
		function join(cwd, p) {
			if (isAbsPath(p) || cwd === void 0 || cwd === "") return p;
			return `${cwd.replace(/[\\/]+$/u, "")}${/^[A-Za-z]:[\\/]/.test(cwd) && cwd.includes("\\") ? "\\" : "/"}${p.replace(/^(?:\.?[\\/])+/u, "")}`;
		}
		/**
		* Build the right-sidebar resource address for one evidence file reference.
		*
		* The resolved path is normalized to `/` separators (Windows paths included) before
		* segment encoding. An optional host id is appended as `?host=...` for remote sessions.
		* @param sessionId - conversation that owns the evidence record.
		* @param cwd - session working directory used to resolve relative paths.
		* @param p - file path, absolute or relative to `cwd`.
		* @param hostId - optional remote host id from the working-directory projection.
		* @returns the `dsh-resource://file/session/...` address.
		*/
		function fileAddressFor(sessionId, cwd, p, hostId) {
			const x = join(cwd, p).replace(/\\/g, "/").replace(/^(?:\.\/)+/u, "");
			return `${PREFIX$1}session/${enc(sessionId)}/${encPath(x)}${hostId === void 0 || hostId === "" ? "" : `?host=${encodeURIComponent(hostId)}`}`;
		}
		/**
		* Split an optional trailing `:line` (or `:line:column`) off an evidence reference.
		*
		* Only a trailing `:digits` or `:digits:digits` is treated as a location, and only when
		* the line is a positive integer; the column is dropped because `openResource` accepts
		* only `{ line }`. Anything else (plain paths, Windows drive prefixes, `:0`, non-numeric
		* suffixes) is returned as the path unchanged.
		* @param ref - evidence reference, e.g. `src/client/sections.tsx:232`.
		* @returns the path plus an optional 1-based line number.
		*/
		function parseFileRef(ref) {
			const m = /^(.*?):(\d+)(?::(\d+))?$/u.exec(ref);
			if (m === null) return { path: ref };
			const line = Number(m[2]);
			return Number.isInteger(line) && line >= 1 ? {
				path: m[1],
				line
			} : { path: ref };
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
				"dock.open": "View mission card",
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
				"tab.title": "Mission card",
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
				"status.abandoned": "Abandoned",
				"panel.live": "Live · auto-refresh",
				"panel.frozen": "Closed · counts frozen",
				"aside.title": "Current mission",
				"aside.open": "Open mission card",
				"aside.blocked": "Blocked",
				"aside.frozen": "Frozen",
				"aside.pending": "{n} to cover",
				"card.snapshot": "Snapshot · read-only",
				"card.openCurrent": "Open current mission card",
				"card.snapshotNote": "The snapshot does not follow the sidebar filters or selections; the sidebar is live.",
				"card.goal": "Goal",
				"card.summaryCounts": "{acceptance} criteria · {evidence} evidence items",
				"ring.caption": "Covered",
				"ring.covered": "Covered",
				"ring.attention": "Needs attention",
				"ring.empty": "No evidence",
				"ring.aria": "Coverage {covered}/{total}: {covered} covered, {attention} need attention, {empty} without evidence",
				"next.kicker": "Next step",
				"next.uncovered.title": "{n} criteria still need evidence",
				"next.uncovered.sub": "Select a criterion to focus it and filter its linked evidence.",
				"next.ready.title": "Every criterion is covered; ready to close and deliver",
				"next.ready.sub": "{covered}/{total} criteria · {measured} measured evidence",
				"next.waiting.title": "Every criterion is covered; waiting for review",
				"next.waiting.sub": "Close the mission after the review passes and delivery is confirmed.",
				"next.waiting.user.title": "Every criterion is covered; waiting for user confirmation",
				"next.waiting.user.sub": "The user must confirm delivery when closing.",
				"next.waiting.unknown.title": "Every criterion is covered; waiting for delivery confirmation",
				"next.waiting.unknown.sub": "The mission can close after the delivery confirmation.",
				"next.closed.kicker": "Delivery summary · frozen",
				"next.closed.title": "Closed as {outcome}",
				"next.closed.sub": "Closed {time} · coverage {covered}/{total}",
				"next.closed.foot": "The mission is frozen; no more evidence is requested.",
				"next.review.objected": "Review objected; closing is on hold",
				"next.review.requested": "Waiting for review; closing is on hold",
				"next.review.stale": "The review is stale; request a new review",
				"next.review.status": "Review status",
				"next.review.reason": "Objection",
				"next.review.fix": "Suggested fix",
				"next.review.foot.objected": "Fix it and request a new review; close after it passes and delivery is confirmed.",
				"next.review.foot.pending": "Wait for the verdict; delivery cannot close before it passes.",
				"next.review.foot.stale": "Request a new review; close after it passes and delivery is confirmed.",
				"next.review.sub": "{covered}/{total} criteria covered",
				"next.item.locate": "Locate",
				"next.reason.selfOnly": "Self-report · not measured",
				"next.reason.expired": "Stale evidence · re-test and record new evidence",
				"next.reason.unverifiable": "Unverifiable · add a commit fingerprint or reviewable record",
				"next.reason.none": "No evidence · nothing recorded yet",
				"next.short.uncovered": "Next step · add evidence for {n} criteria",
				"next.short.ready": "Next step · close and deliver",
				"next.short.waiting": "Next step · wait for the review",
				"next.short.waiting.user": "Next step · waiting for user confirmation",
				"next.short.waiting.unknown": "Next step · waiting for delivery confirmation",
				"next.short.review.objected": "Blocked · review objected",
				"next.short.review.requested": "Blocked · waiting for review",
				"next.short.review.stale": "Blocked · review stale",
				"next.short.closed": "Frozen · {outcome}; no more evidence",
				"acc.filter.aria": "Filter acceptance",
				"acc.filter.all": "All",
				"acc.filter.uncovered": "Uncovered",
				"acc.filter.covered": "Covered",
				"acc.meta.evidence": "Evidence",
				"acc.empty.uncovered": "No uncovered criteria",
				"acc.empty.uncoveredSub": "All {total} criteria are covered by measured evidence.",
				"acc.empty.covered": "No covered criteria",
				"acc.empty.coveredSub": "No criterion has measured evidence yet.",
				"acc.empty.clear": "Show all criteria",
				"acc.row.linked": "{id} points here",
				"acc.row.linkedTitle": "Evidence {id} claims this criterion",
				"ev.filter.aria": "Filter evidence",
				"ev.filter.all": "All",
				"ev.count": "Showing {visible} / {total}",
				"ev.count.title": "The first number is the visible rows; filters or a selected criterion show every match",
				"ev.showAll": "Show all {n}",
				"ev.collapse": "Show less",
				"ev.copy": "Copy",
				"ev.open": "Open",
				"ev.copy.aria": "Copy the ref for {id}",
				"ev.open.aria": "Open the file location for {id}",
				"ev.copied": "Copied {id}: {ref}",
				"ev.copyFailed": "Copy failed; select the ref for {id} manually",
				"ev.openFailed": "Could not open {ref}",
				"ev.claims": "Linked acceptance {ids}",
				"ev.claims.none": "No linked acceptance",
				"ev.linked": "Criterion #{id}: {n} linked",
				"ev.clear": "Clear",
				"ev.clearAcc": "Clear criterion selection",
				"ev.clearFilter": "Clear filter",
				"ev.clearAccFilter": "Show all criteria",
				"ev.empty.noLinked": "No evidence is linked to criterion #{id}",
				"ev.empty.noLinkedSub": "Record measured evidence and it will appear here.",
				"ev.empty.noMatch": "Criterion #{id} has no “{label}” evidence",
				"ev.empty.noMatchSub": "Clear the filter or try another kind to see every linked record.",
				"ev.empty.none": "No “{label}” evidence",
				"ev.empty.noneSub": "Try another filter or show all evidence.",
				"ev.empty.noAny": "No evidence yet",
				"ev.empty.noAnySub": "Evidence appears here once it is recorded.",
				"ev.focus.linked": "Evidence {id} is linked to criteria {ids}",
				"ev.focus.locate": "Locate criterion",
				"ev.focus.clear": "Clear highlight",
				"ev.time": "Logged {time}",
				"ev.time.title": "Ledger time: when the record was written, not when it was verified",
				"ev.explain.measured": "Measured: fingerprinted and not stale; counts toward coverage",
				"ev.explain.self": "Self-report: progress note only; never covers a criterion",
				"ev.explain.stale": "Stale: recorded at an older commit than HEAD; re-test required",
				"ev.explain.unverifiable": "Unverifiable: no commit fingerprint; cannot support delivery",
				"ev.announce.selected": "Criterion #{id} selected; showing {n} linked evidence records",
				"ev.announce.selectedNone": "Criterion #{id} selected; 0 linked records match the filter ({n} linked in total)",
				"ev.announce.cleared": "Criterion #{id} deselected; evidence returns to the current filter",
				"ev.announce.evidence": "Evidence {id} is linked to criteria {ids}; linked criteria highlighted",
				"ev.announce.evidenceCleared": "Evidence {id} highlight cleared",
				"ev.announce.evFilter": "Evidence filter: {label}; showing {n}",
				"ev.announce.accFilter": "Acceptance filter: {label}; {n} criteria",
				"ev.announce.showAll": "Showing all {n} evidence records",
				"ev.announce.collapse": "Collapsed to the latest {n} records",
				"ev.announce.selectionCleared": "Cleared the selection hidden by the filter",
				"ev.announce.evidenceClearedHidden": "Cleared the evidence highlight hidden by the filter",
				"ev.announce.located": "Located criterion #{id}",
				"ev.announce.clearFilter": "Evidence filter cleared; showing {n}",
				"ev.announce.clearAccFilter": "Acceptance filter cleared"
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
				"dock.open": "查看任务卡",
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
				"tab.title": "任务卡",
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
				"status.abandoned": "已放弃",
				"panel.live": "实时 · 自动刷新",
				"panel.frozen": "已关闭 · 计数冻结",
				"aside.title": "当前任务",
				"aside.open": "打开任务卡",
				"aside.blocked": "阻塞",
				"aside.frozen": "已冻结",
				"aside.pending": "{n} 条待补",
				"card.snapshot": "快照 · 只读",
				"card.openCurrent": "打开当前任务卡",
				"card.snapshotNote": "快照不参与右侧栏的筛选与选中；实时状态以右侧栏为准。",
				"card.goal": "目标",
				"card.summaryCounts": "{acceptance} 条验收 · {evidence} 条证据",
				"ring.caption": "覆盖",
				"ring.covered": "已覆盖",
				"ring.attention": "需关注",
				"ring.empty": "无证据",
				"ring.aria": "验收覆盖 {covered}/{total}：已覆盖 {covered}，需关注 {attention}，无证据 {empty}",
				"next.kicker": "下一步",
				"next.uncovered.title": "还差 {n} 条验收未覆盖",
				"next.uncovered.sub": "点一下定位验收，证据区会同步筛出关联记录。",
				"next.ready.title": "验收已全部覆盖，可以关闭并交付",
				"next.ready.sub": "{covered}/{total} 验收 · {measured} 条实测证据",
				"next.waiting.title": "验收已全部覆盖，等待复核确认",
				"next.waiting.sub": "复核通过并确认交付后，才能关闭任务。",
				"next.waiting.user.title": "验收已全部覆盖，等待用户确认交付",
				"next.waiting.user.sub": "交付需要用户在关闭时确认。",
				"next.waiting.unknown.title": "验收已全部覆盖，等待交付确认",
				"next.waiting.unknown.sub": "完成交付确认后才能关闭任务。",
				"next.closed.kicker": "交付摘要 · 已冻结",
				"next.closed.title": "已关闭为「{outcome}」",
				"next.closed.sub": "关闭于 {time} · 覆盖 {covered}/{total}",
				"next.closed.foot": "任务已冻结，不再提示补证据。",
				"next.review.objected": "复核有异议，暂不能关闭",
				"next.review.requested": "等待复核，暂不能关闭",
				"next.review.stale": "复核已过期，需要重新复核",
				"next.review.status": "复核状态",
				"next.review.reason": "异议原因",
				"next.review.fix": "修复建议",
				"next.review.foot.objected": "补齐后重新请求复核；通过并确认交付后才能关闭。",
				"next.review.foot.pending": "等待复核结果；通过前不能关闭交付。",
				"next.review.foot.stale": "重新请求复核；通过并确认交付后才能关闭。",
				"next.review.sub": "{covered}/{total} 验收已覆盖",
				"next.item.locate": "定位",
				"next.reason.selfOnly": "自述 · 仅有自述证据，不算实测",
				"next.reason.expired": "证据已过期 · 重新实测并登记新证据",
				"next.reason.unverifiable": "不可验证 · 补上提交指纹或可复核记录",
				"next.reason.none": "无证据 · 还没有登记任何证据",
				"next.short.uncovered": "下一步 · 补齐 {n} 条未覆盖验收",
				"next.short.ready": "下一步 · 确认关闭并交付",
				"next.short.waiting": "下一步 · 等待复核确认",
				"next.short.waiting.user": "下一步 · 等待用户确认交付",
				"next.short.waiting.unknown": "下一步 · 等待交付确认",
				"next.short.review.objected": "阻塞 · 复核有异议",
				"next.short.review.requested": "阻塞 · 等待复核",
				"next.short.review.stale": "阻塞 · 复核已过期",
				"next.short.closed": "已冻结 · {outcome}，不再追加验收",
				"acc.filter.aria": "筛选验收",
				"acc.filter.all": "全部",
				"acc.filter.uncovered": "未覆盖",
				"acc.filter.covered": "已覆盖",
				"acc.meta.evidence": "证据",
				"acc.empty.uncovered": "没有未覆盖的验收",
				"acc.empty.uncoveredSub": "当前 {total} 条验收都有实测证据覆盖。",
				"acc.empty.covered": "没有已覆盖的验收",
				"acc.empty.coveredSub": "当前还没有验收取得实测证据。",
				"acc.empty.clear": "查看全部验收",
				"acc.row.linked": "{id} 指向",
				"acc.row.linkedTitle": "证据 {id} 关联这条验收",
				"ev.filter.aria": "筛选证据",
				"ev.filter.all": "全部",
				"ev.count": "显示 {visible} / {total} 条",
				"ev.count.title": "第一个数字是当前可见行数；筛选或选中验收时自动展示全部匹配项",
				"ev.showAll": "显示全部 {n} 条",
				"ev.collapse": "收起",
				"ev.copy": "复制",
				"ev.open": "打开",
				"ev.copy.aria": "复制 {id} 的 ref",
				"ev.open.aria": "打开 {id} 的文件位置",
				"ev.copied": "已复制 {id} 的 ref：{ref}",
				"ev.copyFailed": "复制失败，请手动选择 {id} 的 ref",
				"ev.openFailed": "无法打开 {ref}",
				"ev.claims": "关联验收 {ids}",
				"ev.claims.none": "未关联验收",
				"ev.linked": "验收 #{id} 关联 {n} 条",
				"ev.clear": "清除",
				"ev.clearAcc": "清除验收选中",
				"ev.clearFilter": "清除筛选",
				"ev.clearAccFilter": "查看全部验收",
				"ev.empty.noLinked": "验收 #{id} 暂无关联证据",
				"ev.empty.noLinkedSub": "补一条实测证据后，这里会出现可复核的记录。",
				"ev.empty.noMatch": "验收 #{id} 没有「{label}」证据",
				"ev.empty.noMatchSub": "清除筛选，或换一档查看这条验收的全部关联证据。",
				"ev.empty.none": "没有「{label}」证据",
				"ev.empty.noneSub": "换一档筛选，或查看全部证据。",
				"ev.empty.noAny": "还没有证据",
				"ev.empty.noAnySub": "任务日志里出现证据后，会显示在这里。",
				"ev.focus.linked": "证据 {id} 关联验收 {ids}",
				"ev.focus.locate": "定位验收",
				"ev.focus.clear": "取消高亮",
				"ev.time": "记账 {time}",
				"ev.time.title": "记账时间：仅表示证据登记时刻，不代表验证时间",
				"ev.explain.measured": "实测：有提交指纹且未过期，可计入验收覆盖",
				"ev.explain.self": "自述：仅作进展记录，不计入覆盖",
				"ev.explain.stale": "已过期：记录对应旧提交，与当前 HEAD 不一致，需重新实测",
				"ev.explain.unverifiable": "不可验证：缺少提交指纹，不能作为交付依据",
				"ev.announce.selected": "已选中验收 #{id}，证据区显示 {n} 条关联证据",
				"ev.announce.selectedNone": "已选中验收 #{id}，当前筛选下显示 0 条关联证据（共关联 {n} 条）",
				"ev.announce.cleared": "已取消验收 #{id} 的选中，证据区恢复当前筛选",
				"ev.announce.evidence": "证据 {id} 关联验收 {ids}，已高亮对应验收",
				"ev.announce.evidenceCleared": "已取消证据 {id} 的高亮",
				"ev.announce.evFilter": "证据筛选：{label}，显示 {n} 条",
				"ev.announce.accFilter": "验收筛选：{label}，共 {n} 条",
				"ev.announce.showAll": "已展开全部 {n} 条证据",
				"ev.announce.collapse": "已收起，只显示最近 {n} 条",
				"ev.announce.selectionCleared": "已取消不可见验收的选中",
				"ev.announce.evidenceClearedHidden": "已取消不可见的证据高亮",
				"ev.announce.located": "已定位验收 #{id}",
				"ev.announce.clearFilter": "已清除证据筛选，显示 {n} 条",
				"ev.announce.clearAccFilter": "已清除验收筛选"
			}
		};
		// src/client/aside.tsx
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
		/** Full-width primary action used for the one entry into the live card. */
		const PRIMARY_BUTTON = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 6,
			width: "100%",
			height: 32,
			minHeight: 30,
			padding: "0 12px",
			border: "none",
			borderRadius: 8,
			background: COLORS.accent,
			color: COLORS.onAccent,
			fontFamily: "inherit",
			fontSize: 12,
			fontWeight: 600,
			lineHeight: 1.2,
			cursor: "pointer",
			whiteSpace: "nowrap"
		};
		/** Status label and tone for one snapshot; same rules as the sidebar status chip. */
		function statusOf$2(snapshot) {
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
		/** Tone for one ring segment: covered, needs attention, or nothing recorded yet. */
		function acceptanceTone$2(item) {
			switch (acceptanceReason(item)) {
				case "covered": return "green";
				case "expired":
				case "selfOnly":
				case "unverifiable": return "amber";
				default: return "neutral";
			}
		}
		/**
		* Map the derived next-step descriptor onto the short, single-line summary.
		*
		* Only the kind/state matters here; the sidebar renders the full callout with items and
		* review details. A review keeps its reason/fix as the hover title instead of adding
		* lines to the compact summary.
		*/
		function nextLineOf(next, t) {
			if (next.kind === "empty") return {
				tone: "neutral",
				text: ""
			};
			if (next.kind === "closed") {
				const outcome = next.outcome === null ? t("card.closed") : t(`status.${next.outcome}`);
				return {
					tone: "neutral",
					text: t("next.short.closed").replace("{outcome}", outcome)
				};
			}
			if (next.kind === "review") {
				const detail = [next.review.reason, next.review.fix].filter((part) => typeof part === "string" && part !== "").join(" · ");
				return {
					tone: next.reviewState === "objected" ? "red" : "amber",
					text: t(`next.short.review.${next.reviewState}`),
					...detail === "" ? {} : { detail }
				};
			}
			if (next.kind === "uncovered") return {
				tone: "amber",
				text: t("next.short.uncovered").replace("{n}", String(next.items.length))
			};
			if (next.kind === "ready") return {
				tone: "green",
				text: t("next.short.ready")
			};
			return {
				tone: "amber",
				text: t(next.reason === "review" ? "next.short.waiting" : next.reason === "user" ? "next.short.waiting.user" : "next.short.waiting.unknown")
			};
		}
		/**
		* Render the compact Mission section for the floating Session panel.
		* @param props - snapshot, translations and the single open-card action.
		* @returns the summary body.
		*/
		function MissionAsideView({ snapshot, t, onOpenSidebar, staleError }) {
			const status = statusOf$2(snapshot);
			const { covered, total } = coverageOf(snapshot);
			const uncovered = total - covered;
			const tones = snapshot.acceptance.map(acceptanceTone$2);
			const next = nextLineOf(nextStepOf(snapshot), t);
			const ringLabel = `${t("aside.title")} · ${t("card.acceptance")} ${covered}/${total} · ${t(status.key)}`;
			const pending = snapshot.closed ? t("aside.frozen") : uncovered > 0 ? t("aside.pending").replace("{n}", String(uncovered)) : t("panel.allCovered");
			const pendingTone = snapshot.closed ? "neutral" : uncovered > 0 ? "amber" : "green";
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
						"data-dsh-mission-aside-status": "",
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
						"data-dsh-mission-aside-goal": "",
						title: snapshot.goal,
						style: {
							margin: "0 6px 5px 30px",
							display: "-webkit-box",
							WebkitBoxOrient: "vertical",
							WebkitLineClamp: 3,
							overflow: "hidden",
							color: COLORS.text,
							fontSize: 12.5,
							fontWeight: 500,
							lineHeight: "18px",
							overflowWrap: "anywhere"
						},
						children: snapshot.goal
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-aside-coverage": "",
						style: {
							margin: "0 6px 5px 30px",
							display: "flex",
							alignItems: "center",
							gap: 6,
							minWidth: 0
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CoverageRing, {
								tones,
								covered,
								total,
								size: 20,
								label: ringLabel
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								title: ringLabel,
								style: {
									fontSize: 11.5,
									color: COLORS.muted,
									whiteSpace: "nowrap",
									fontVariantNumeric: "tabular-nums"
								},
								children: [
									covered,
									"/",
									total,
									" ",
									t("ring.caption")
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"data-dsh-mission-aside-pending": "",
								title: pending,
								style: {
									marginLeft: "auto",
									fontSize: 11,
									fontWeight: 600,
									color: pendingTone === "neutral" ? COLORS.muted : toneText(pendingTone),
									whiteSpace: "nowrap"
								},
								children: pending
							})
						]
					}),
					next.text !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-aside-next": "",
						"data-tone": next.tone,
						title: next.detail,
						role: "note",
						"aria-label": next.detail === void 0 || next.detail === "" ? next.text : `${next.text} · ${next.detail}`,
						style: {
							margin: "0 6px 5px 30px",
							display: "flex",
							alignItems: "center",
							gap: 5,
							minWidth: 0,
							fontSize: 11.5,
							lineHeight: "17px",
							color: next.tone === "neutral" ? COLORS.muted : toneText(next.tone)
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							"aria-hidden": "true",
							style: {
								flex: "none",
								width: 6,
								height: 6,
								borderRadius: 999,
								background: toneColor(next.tone)
							}
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								flex: 1,
								minWidth: 0,
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap"
							},
							children: next.text
						})]
					}),
					staleError !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						"data-dsh-mission-aside-stale": "",
						title: staleError,
						style: {
							margin: "0 6px 5px 30px",
							fontSize: 11,
							lineHeight: "16px",
							color: toneText("amber"),
							overflowWrap: "anywhere"
						},
						children: t("panel.staleRead")
					}),
					onOpenSidebar !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							margin: "2px 6px 0",
							display: "flex",
							minWidth: 0
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							"data-dsh-mission-aside-open": "",
							onClick: () => {
								onOpenSidebar();
							},
							style: PRIMARY_BUTTON,
							children: t("aside.open")
						})
					})
				]
			});
		}
		// src/client/sections.tsx
		/** Stable ids used by `aria-controls` / `aria-labelledby` inside one live sidebar card. */
		const ACCEPTANCE_LIST_ID = "dsh-acceptance-list";
		const ACCEPTANCE_HEADING_ID = "dsh-acceptance-heading";
		const EVIDENCE_LIST_ID = "dsh-evidence-list";
		const EVIDENCE_HEADING_ID = "dsh-evidence-heading";
		/** Fill `{name}` placeholders in one localized template. Unknown placeholders stay intact. */
		function fill(template, params) {
			return template.replace(/\{(\w+)\}/gu, (match, key) => {
				const value = params[key];
				return value === void 0 ? match : String(value);
			});
		}
		/** Short local ledger time, `MM-DD HH:mm` (never a relative "x minutes ago" phrase). */
		function shortAt(value) {
			if (typeof value !== "string" || value === "") return "";
			const date = new Date(value);
			if (Number.isNaN(date.getTime())) return "";
			const pad = (part) => String(part).padStart(2, "0");
			return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
		}
		/** Status label and tone for one snapshot; same rules as the floating aside summary. */
		function statusOf$1(snapshot) {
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
		/** Tone for one coverage-ring segment: covered, needs attention, or nothing yet. */
		function acceptanceTone$1(item) {
			switch (acceptanceReason(item)) {
				case "covered": return "green";
				case "expired":
				case "selfOnly":
				case "unverifiable": return "amber";
				default: return "neutral";
			}
		}
		const HEAD_ROW = {
			display: "flex",
			alignItems: "center",
			flexWrap: "wrap",
			gap: "6px 8px",
			minWidth: 0,
			marginBottom: 9
		};
		const H2 = {
			margin: 0,
			fontSize: 12,
			fontWeight: 600,
			letterSpacing: ".02em",
			lineHeight: 1.4,
			color: COLORS.text
		};
		const CHIP_ROW = {
			display: "flex",
			flexWrap: "wrap",
			gap: 6,
			marginBottom: 10,
			minWidth: 0
		};
		const LINK_BUTTON = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			minHeight: 28,
			padding: "0 6px",
			margin: "-3px -2px",
			border: 0,
			borderRadius: 6,
			background: "transparent",
			color: LINK_TEXT,
			fontFamily: "inherit",
			fontSize: 11.5,
			fontWeight: 600,
			lineHeight: 1.2,
			whiteSpace: "nowrap",
			cursor: "pointer"
		};
		const SOFT_BUTTON = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 4,
			minHeight: 28,
			height: 28,
			padding: "0 9px",
			border: `1px solid ${tint(COLORS.accent, 32)}`,
			borderRadius: 8,
			background: tint(COLORS.accent, 10),
			color: LINK_TEXT,
			fontFamily: "inherit",
			fontSize: 11.5,
			fontWeight: 600,
			lineHeight: 1.2,
			whiteSpace: "nowrap",
			cursor: "pointer"
		};
		const MINI_BUTTON = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 3,
			height: 28,
			minHeight: 28,
			padding: "0 6px",
			border: `1px solid ${COLORS.line}`,
			borderRadius: 7,
			background: COLORS.surface,
			color: COLORS.muted,
			fontFamily: "inherit",
			fontSize: 11,
			fontWeight: 500,
			lineHeight: 1.2,
			whiteSpace: "nowrap",
			cursor: "pointer"
		};
		const EMPTY_BOX = {
			display: "flex",
			flexDirection: "column",
			alignItems: "center",
			gap: 4,
			padding: "16px 10px 14px",
			border: `1px dashed ${COLORS.lineStrong}`,
			borderRadius: 10,
			background: COLORS.raised,
			textAlign: "center",
			minWidth: 0
		};
		const EMPTY_ACTIONS = {
			display: "flex",
			flexWrap: "wrap",
			justifyContent: "center",
			gap: 6,
			marginTop: 4
		};
		/** Decorative 16px glyph; every icon sits next to text or inside an aria-hidden mark. */
		function Icon({ name, size = 14 }) {
			const base = {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.5,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": true,
				focusable: false
			};
			switch (name) {
				case "alert": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 2.3 14.2 13.2H1.8L8 2.3Z" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 6.4v3.3" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 11.6v.1" })
					]
				});
				case "check": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 1.8 13 3.8v4.1c0 3-2.1 4.9-5 6.3-2.9-1.4-5-3.3-5-6.3V3.8L8 1.8Z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m5.6 7.9 1.7 1.7 3.2-3.4" })]
				});
				case "lock": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
						x: "3.2",
						y: "7",
						width: "9.6",
						height: "6.8",
						rx: "1.8"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" })]
				});
				case "refresh": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.7-3.98" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 2.8v2.9h-2.9" })]
				});
				case "info": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
							cx: "8",
							cy: "8",
							r: "6"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 7.2v3.6" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 5.2v.1" })
					]
				});
				case "copy": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
						x: "5.4",
						y: "5.4",
						width: "8",
						height: "8",
						rx: "1.6"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10.6 5.4V4.2a1.6 1.6 0 0 0-1.6-1.6H4.2a1.6 1.6 0 0 0-1.6 1.6V9a1.6 1.6 0 0 0 1.6 1.6h1.2" })]
				});
				case "file": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 1.8h5l3 3v9.4H4V1.8Z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9 1.8v3h3" })]
				});
				case "clock": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					...base,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "8",
						cy: "8",
						r: "6"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 4.6V8l2.2 1.3" })]
				});
				case "chevronRight": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
					...base,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m6 4 4 4-4 4" })
				});
				case "chevronDown": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
					...base,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m4 6 4 4 4-4" })
				});
				case "chevronUp": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
					...base,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m4 10 4-4 4 4" })
				});
			}
		}
		/** Decorative tone swatch used in legends, chips and counts. */
		function Swatch({ kind }) {
			const base = {
				width: 8,
				height: 8,
				borderRadius: 2,
				flex: "none",
				display: "inline-block"
			};
			if (kind === "covered" || kind === "measured") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					...base,
					background: COLORS.green
				}
			});
			if (kind === "empty") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					...base,
					background: COLORS.idle
				}
			});
			if (kind === "self") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					...base,
					background: `color-mix(in srgb, ${COLORS.amber} 55%, ${COLORS.raised})`,
					boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${COLORS.amber} 80%, ${COLORS.text})`
				}
			});
			if (kind === "unverifiable") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					...base,
					backgroundColor: tint(COLORS.amber, 14),
					backgroundImage: `repeating-linear-gradient(135deg, ${COLORS.amber} 0 1.5px, transparent 1.5px 4px)`
				}
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					...base,
					background: COLORS.amber
				}
			});
		}
		/** One pill tag used by acceptance rows and evidence rows. */
		function StateTag({ mark, label, tone, title }) {
			const color = toneColor(tone);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				title,
				style: {
					display: "inline-flex",
					alignItems: "center",
					gap: 3,
					height: 20,
					padding: "0 6px",
					borderRadius: 999,
					border: `1px solid ${tone === "neutral" ? COLORS.line : tint(color, 32)}`,
					background: tone === "neutral" ? COLORS.surface : tint(color, 10),
					color: tone === "neutral" ? COLORS.muted : toneText(tone),
					fontSize: 11,
					fontWeight: 600,
					lineHeight: 1,
					whiteSpace: "nowrap",
					flex: "none"
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"aria-hidden": "true",
					style: {
						fontFamily: MONO,
						fontSize: 11,
						fontWeight: 700,
						lineHeight: 1
					},
					children: mark
				}), label]
			});
		}
		const REASON_MARK = {
			selfOnly: "~",
			expired: "!",
			unverifiable: "?",
			none: "○"
		};
		/** Tone → container colors for the next-step callout. Neutral is quiet, never an alert. */
		function nextToneStyle(tone) {
			if (tone === "neutral") return {
				border: `1px solid ${COLORS.line}`,
				borderLeft: `3px solid ${COLORS.idle}`,
				background: COLORS.raised
			};
			const color = toneColor(tone);
			return {
				border: `1px solid ${tint(color, 32)}`,
				borderLeft: `3px solid ${color}`,
				background: `color-mix(in srgb, ${color} 7%, ${COLORS.surface})`
			};
		}
		/** Header of the next-step callout: decorative icon, kicker, title and subtitle. */
		function NextHead({ tone, icon, kicker, title, sub }) {
			const color = tone === "neutral" ? COLORS.idle : toneColor(tone);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "flex-start",
					gap: 9,
					minWidth: 0
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"aria-hidden": "true",
					style: {
						width: 27,
						height: 27,
						borderRadius: 8,
						border: `1px solid ${tone === "neutral" ? COLORS.line : tint(color, 32)}`,
						background: tone === "neutral" ? COLORS.surface : tint(color, 10),
						color: tone === "neutral" ? COLORS.muted : toneText(tone),
						display: "inline-flex",
						alignItems: "center",
						justifyContent: "center",
						flex: "none"
					},
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
						name: icon,
						size: 15
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: {
						minWidth: 0,
						flex: 1
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								margin: 0,
								fontSize: 11,
								fontWeight: 600,
								letterSpacing: ".04em",
								lineHeight: 1.4,
								color: tone === "neutral" ? COLORS.muted : toneText(tone)
							},
							children: kicker
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								margin: "2px 0 0",
								fontSize: 13,
								fontWeight: 600,
								lineHeight: 1.45,
								color: COLORS.text,
								overflowWrap: "anywhere"
							},
							children: title
						}),
						sub !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								margin: "2px 0 0",
								fontSize: 11.5,
								lineHeight: 1.55,
								color: COLORS.muted,
								overflowWrap: "anywhere"
							},
							children: sub
						})
					]
				})]
			});
		}
		/** Locatable uncovered items shared by the uncovered and review callouts. */
		function NextItems({ items, t, onGotoAcceptance }) {
			if (items.length === 0) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				"data-dsh-next-items": true,
				style: {
					display: "flex",
					flexDirection: "column",
					gap: 5,
					minWidth: 0
				},
				children: items.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					"data-dsh-next-item": item.id,
					onClick: () => {
						onGotoAcceptance?.(item.id);
					},
					style: {
						display: "flex",
						alignItems: "flex-start",
						gap: 8,
						width: "100%",
						minWidth: 0,
						minHeight: 44,
						padding: "6px 8px",
						textAlign: "left",
						border: `1px solid ${COLORS.line}`,
						borderRadius: 8,
						background: COLORS.raised,
						color: COLORS.text,
						fontFamily: "inherit",
						fontSize: 12,
						cursor: "pointer"
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							"aria-hidden": "true",
							style: {
								flex: "none",
								width: 22,
								height: 22,
								marginTop: 1,
								borderRadius: 6,
								background: tint(COLORS.amber, 14),
								color: toneText("amber"),
								display: "inline-flex",
								alignItems: "center",
								justifyContent: "center",
								fontFamily: MONO,
								fontSize: 12,
								fontWeight: 700,
								lineHeight: 1
							},
							children: REASON_MARK[item.reason]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								flex: 1,
								minWidth: 0,
								display: "flex",
								flexDirection: "column",
								gap: 1
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									fontSize: 12,
									fontWeight: 600,
									lineHeight: 1.5,
									overflowWrap: "anywhere",
									color: COLORS.text
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										fontFamily: MONO,
										color: toneText("amber"),
										marginRight: 5
									},
									children: ["#", item.id]
								}), item.text]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 11.5,
									lineHeight: 1.5,
									color: COLORS.muted,
									overflowWrap: "anywhere"
								},
								children: t(`next.reason.${item.reason}`)
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							"aria-hidden": "true",
							style: {
								flex: "none",
								alignSelf: "center",
								display: "inline-flex",
								alignItems: "center",
								gap: 1,
								fontSize: 11,
								fontWeight: 600,
								color: toneText("amber"),
								whiteSpace: "nowrap"
							},
							children: [t("next.item.locate"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
								name: "chevronRight",
								size: 12
							})]
						})
					]
				}, item.id))
			});
		}
		/**
		* The "next step" callout: always derived from the snapshot, never stored.
		*
		* Priority comes from `nextStepOf`: closed → blocking review (only when the close policy
		* requires a review) → uncovered items → ready to close → waiting (review / user /
		* unknown). Colors follow the DSH tokens, and every tone also carries a full sentence
		* so the meaning never rests on color alone.
		* @param props - snapshot, translator and locate callback.
		* @returns the callout, or null for an empty snapshot.
		*/
		function NextStepBlock({ snapshot, t, onGotoAcceptance }) {
			const step = nextStepOf(snapshot);
			if (step.kind === "empty") return null;
			const rootStyle = (tone) => ({
				padding: "10px 12px 11px",
				borderRadius: 10,
				display: "flex",
				flexDirection: "column",
				gap: 9,
				minWidth: 0,
				...nextToneStyle(tone)
			});
			if (step.kind === "uncovered") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-next-step": true,
				"data-dsh-next-kind": "uncovered",
				"data-dsh-next-tone": "amber",
				style: rootStyle("amber"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextHead, {
					tone: "amber",
					icon: "alert",
					kicker: t("next.kicker"),
					title: fill(t("next.uncovered.title"), { n: step.items.length }),
					sub: t("next.uncovered.sub")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextItems, {
					items: step.items,
					t,
					onGotoAcceptance
				})]
			});
			if (step.kind === "review") {
				const tone = step.reviewState === "objected" ? "red" : "amber";
				const titleKey = step.reviewState === "objected" ? "next.review.objected" : step.reviewState === "requested" ? "next.review.requested" : "next.review.stale";
				const footKey = step.reviewState === "objected" ? "next.review.foot.objected" : step.reviewState === "requested" ? "next.review.foot.pending" : "next.review.foot.stale";
				const review = step.review;
				const reviewChip = `${t("card.review")} · ${t(`review.${review.status}`)}${review.fresh !== false ? "" : ` · ${t("review.stale")}`}`;
				const reason = review.reason !== null && review.reason.trim() !== "" ? review.reason : null;
				const fix = review.fix !== null && review.fix.trim() !== "" ? review.fix : null;
				const labelColor = tone === "red" ? toneText("red") : toneText("amber");
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					"data-dsh-next-step": true,
					"data-dsh-next-kind": "review",
					"data-dsh-next-tone": tone,
					"data-dsh-review-state": step.reviewState,
					style: rootStyle(tone),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextHead, {
							tone,
							icon: step.reviewState === "objected" ? "alert" : "refresh",
							kicker: t("next.kicker"),
							title: t(titleKey),
							sub: fill(t("next.review.sub"), {
								covered: step.covered,
								total: step.total
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								display: "flex",
								flexWrap: "wrap",
								alignItems: "center",
								gap: 6,
								minWidth: 0,
								fontSize: 11.5,
								color: COLORS.muted
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: { fontWeight: 600 },
								children: t("next.review.status")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
								tone: tone === "red" ? "red" : "amber",
								children: reviewChip
							})]
						}),
						reason !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								display: "flex",
								flexDirection: "column",
								gap: 2,
								padding: "7px 9px",
								border: `1px solid ${COLORS.line}`,
								borderRadius: 8,
								background: COLORS.raised,
								minWidth: 0
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 11,
									fontWeight: 600,
									letterSpacing: ".03em",
									color: labelColor
								},
								children: t("next.review.reason")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									margin: 0,
									fontSize: 12,
									lineHeight: 1.55,
									color: COLORS.text,
									overflowWrap: "anywhere"
								},
								children: reason
							})]
						}),
						fix !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								display: "flex",
								flexDirection: "column",
								gap: 2,
								padding: "7px 9px",
								border: `1px solid ${COLORS.line}`,
								borderRadius: 8,
								background: COLORS.raised,
								minWidth: 0
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 11,
									fontWeight: 600,
									letterSpacing: ".03em",
									color: labelColor
								},
								children: t("next.review.fix")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									margin: 0,
									fontSize: 12,
									lineHeight: 1.55,
									color: COLORS.text,
									overflowWrap: "anywhere"
								},
								children: fix
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextItems, {
							items: step.items,
							t,
							onGotoAcceptance
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: {
								margin: 0,
								fontSize: 11,
								lineHeight: 1.5,
								color: COLORS.muted,
								overflowWrap: "anywhere"
							},
							children: t(footKey)
						})
					]
				});
			}
			if (step.kind === "ready") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				"data-dsh-next-step": true,
				"data-dsh-next-kind": "ready",
				"data-dsh-next-tone": "green",
				style: rootStyle("green"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextHead, {
					tone: "green",
					icon: "check",
					kicker: t("next.kicker"),
					title: t("next.ready.title"),
					sub: fill(t("next.ready.sub"), {
						covered: step.covered,
						total: step.total,
						measured: step.measured
					})
				})
			});
			if (step.kind === "waiting") {
				const waiting = step.reason === "review" ? {
					title: t("next.waiting.title"),
					sub: t("next.waiting.sub")
				} : step.reason === "user" ? {
					title: t("next.waiting.user.title"),
					sub: t("next.waiting.user.sub")
				} : {
					title: t("next.waiting.unknown.title"),
					sub: t("next.waiting.unknown.sub")
				};
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					"data-dsh-next-step": true,
					"data-dsh-next-kind": "waiting",
					"data-dsh-wait-reason": step.reason,
					"data-dsh-next-tone": "amber",
					style: rootStyle("amber"),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextHead, {
						tone: "amber",
						icon: "refresh",
						kicker: t("next.kicker"),
						title: waiting.title,
						sub: waiting.sub
					})
				});
			}
			const outcomeLabel = step.outcome === null ? t("card.closed") : t(`status.${step.outcome}`);
			const summary = step.summary !== null && step.summary.trim() !== "" ? step.summary : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-next-step": true,
				"data-dsh-next-kind": "closed",
				"data-dsh-next-tone": "neutral",
				style: rootStyle("neutral"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextHead, {
						tone: "neutral",
						icon: "lock",
						kicker: t("next.closed.kicker"),
						title: fill(t("next.closed.title"), { outcome: outcomeLabel }),
						sub: fill(t("next.closed.sub"), {
							time: shortAt(step.at),
							covered: step.covered,
							total: step.total
						})
					}),
					summary !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: {
							margin: 0,
							fontSize: 12.5,
							lineHeight: 1.6,
							color: COLORS.text,
							overflowWrap: "anywhere"
						},
						children: summary
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: {
							margin: 0,
							fontSize: 11,
							lineHeight: 1.5,
							color: COLORS.muted,
							overflowWrap: "anywhere"
						},
						children: t("next.closed.foot")
					})
				]
			});
		}
		/** Tone for the small review chip in the overview status line. */
		function reviewToneOf(review) {
			if (review.status === "passed" && review.fresh !== false) return "green";
			if (review.status === "objected" && review.fresh !== false) return "red";
			return "amber";
		}
		/**
		* Overview card content: segmented coverage ring, status, goal, review/acceptance
		* markers, visible color legend with counts, and the derived next step.
		* @param props - snapshot, translator and next-step locate callback.
		* @returns the overview content wrapped in `data-dsh-mission-overview`.
		*/
		function MissionOverview({ snapshot, t, onGotoAcceptance }) {
			const { covered, total, attention, empty } = coverageOf(snapshot);
			const status = statusOf$1(snapshot);
			const tones = snapshot.acceptance.map(acceptanceTone$1);
			const review = snapshot.review;
			const accepted = snapshot.closed && snapshot.outcome === "delivered" && snapshot.acceptedBy !== null;
			const ringLabel = fill(t("ring.aria"), {
				covered,
				total,
				attention,
				empty
			});
			const legend = [
				{
					tone: "covered",
					label: t("ring.covered"),
					count: covered
				},
				{
					tone: "stale",
					label: t("ring.attention"),
					count: attention
				},
				{
					tone: "empty",
					label: t("ring.empty"),
					count: empty
				}
			];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-overview": true,
				style: {
					display: "flex",
					flexDirection: "column",
					gap: 10,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "flex-start",
							gap: 14,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CoverageRing, {
							tones,
							covered,
							total,
							size: 64,
							caption: t("ring.caption"),
							label: ringLabel
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								flex: "1 1 auto",
								minWidth: 0,
								display: "flex",
								flexDirection: "column",
								gap: 5
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: {
										display: "flex",
										alignItems: "center",
										flexWrap: "wrap",
										gap: 6,
										minWidth: 0
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
											tone: status.tone,
											filled: true,
											children: t(status.key)
										}),
										review !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Chip, {
											tone: reviewToneOf(review),
											title: review.reason ?? void 0,
											children: [
												t("card.review"),
												" · ",
												t(`review.${review.status}`),
												review.fresh !== false ? "" : ` · ${t("review.stale")}`
											]
										}),
										accepted && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Chip, { children: [
											t("card.accepted"),
											": ",
											t(`accepted.${snapshot.acceptedBy}`)
										] }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											title: snapshot.id,
											style: {
												marginLeft: "auto",
												minWidth: 0,
												maxWidth: "100%",
												overflow: "hidden",
												textOverflow: "ellipsis",
												whiteSpace: "nowrap",
												fontFamily: MONO,
												fontSize: 10.5,
												color: COLORS.faint
											},
											children: snapshot.id
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									style: {
										fontSize: 11,
										fontWeight: 600,
										letterSpacing: ".04em",
										color: COLORS.muted
									},
									children: t("card.goal")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									title: snapshot.goal,
									style: {
										margin: 0,
										display: "-webkit-box",
										WebkitBoxOrient: "vertical",
										WebkitLineClamp: 4,
										overflow: "hidden",
										color: COLORS.text,
										fontSize: 13.5,
										fontWeight: 600,
										lineHeight: 1.55,
										overflowWrap: "anywhere"
									},
									children: snapshot.goal
								}),
								snapshot.resumedFrom !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										fontSize: 10.5,
										color: COLORS.faint,
										overflowWrap: "anywhere"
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
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							flexWrap: "wrap",
							alignItems: "center",
							gap: "4px 12px",
							minWidth: 0,
							fontSize: 11,
							lineHeight: 1.45,
							color: COLORS.muted
						},
						children: [legend.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								display: "inline-flex",
								alignItems: "center",
								gap: 5,
								whiteSpace: "nowrap"
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Swatch, { kind: entry.tone }),
								entry.label,
								" ",
								entry.count
							]
						}, entry.tone)), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								marginLeft: "auto",
								whiteSpace: "nowrap",
								color: COLORS.muted
							},
							children: fill(t("card.summaryCounts"), {
								acceptance: total,
								evidence: snapshot.counts.evidence
							})
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(NextStepBlock, {
						snapshot,
						t,
						onGotoAcceptance
					})
				]
			});
		}
		/** Filter definitions for acceptance rows, in display order. */
		const ACCEPTANCE_FILTERS = [
			{
				value: "all",
				key: "acc.filter.all"
			},
			{
				value: "uncovered",
				key: "acc.filter.uncovered"
			},
			{
				value: "covered",
				key: "acc.filter.covered"
			}
		];
		/** Label + mark pair for one acceptance row's state tag. */
		function acceptanceTagOf(item, t) {
			switch (acceptanceReason(item)) {
				case "covered": return {
					mark: "✓",
					label: t("ring.covered"),
					tone: "green",
					attention: false
				};
				case "expired": return {
					mark: "!",
					label: t("card.expired"),
					tone: "amber",
					attention: true
				};
				case "selfOnly": return {
					mark: "~",
					label: t("card.self"),
					tone: "amber",
					attention: true
				};
				case "unverifiable": return {
					mark: "?",
					label: t("card.unverifiable"),
					tone: "amber",
					attention: true
				};
				default: return {
					mark: "○",
					label: t("card.noEvidence"),
					tone: "neutral",
					attention: false
				};
			}
		}
		/**
		* Acceptance card: filter chips with counts and one interactive button per criterion.
		*
		* Rows toggle selection through `aria-pressed`; covered criteria are visually quieter,
		* uncovered criteria keep the stronger text, and each row carries a text state tag (the
		* mark and label are never color-only). When evidence is focused, its linked criteria
		* stay visible and get a tinted highlight plus an "eX points here" marker.
		* @param props - snapshot, interaction state and callbacks.
		* @returns the acceptance card content.
		*/
		function AcceptanceSection({ snapshot, t, selectedAccId = null, accFilter = "all", highlightedAccIds = null, linkedEvidenceId = null, onSelect, onFilter, onClearFilter, evidenceListId = EVIDENCE_LIST_ID, acceptanceListId = ACCEPTANCE_LIST_ID, headingId = ACCEPTANCE_HEADING_ID }) {
			const { covered, total } = coverageOf(snapshot);
			const uncovered = total - covered;
			const filtered = filterAcceptance(snapshot.acceptance, accFilter);
			const highlighted = highlightedAccIds === null ? null : new Set(highlightedAccIds);
			const counts = {
				all: total,
				uncovered,
				covered
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"data-dsh-mission-acceptance": true,
				"aria-labelledby": headingId,
				style: { minWidth: 0 },
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: HEAD_ROW,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
							id: headingId,
							tabIndex: -1,
							"data-dsh-acceptance-heading": true,
							style: H2,
							children: t("card.acceptance")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								marginLeft: "auto",
								fontSize: 11.5,
								color: COLORS.muted,
								whiteSpace: "nowrap",
								fontVariantNumeric: "tabular-nums"
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", {
									style: {
										fontFamily: MONO,
										fontWeight: 600,
										color: COLORS.text
									},
									children: covered
								}),
								" / ",
								total,
								" ",
								t("ring.covered")
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						role: "group",
						"aria-label": t("acc.filter.aria"),
						style: CHIP_ROW,
						children: ACCEPTANCE_FILTERS.map((filter) => {
							const active = accFilter === filter.value;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								"data-dsh-acc-filter": filter.value,
								"aria-pressed": active,
								"aria-controls": acceptanceListId,
								onClick: () => {
									onFilter?.(filter.value);
								},
								style: {
									display: "inline-flex",
									alignItems: "center",
									gap: 5,
									height: 28,
									minHeight: 28,
									padding: "0 9px",
									borderRadius: 999,
									border: `1px solid ${active ? COLORS.accent : COLORS.line}`,
									background: active ? tint(COLORS.accent, 12) : "transparent",
									color: active ? COLORS.text : COLORS.muted,
									fontFamily: "inherit",
									fontSize: 11.5,
									fontWeight: active ? 600 : 500,
									lineHeight: 1.2,
									whiteSpace: "nowrap",
									cursor: "pointer"
								},
								children: [t(filter.key), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									style: {
										fontFamily: MONO,
										fontSize: 11,
										fontWeight: active ? 600 : 500,
										color: active ? toneText("accent") : COLORS.muted
									},
									children: counts[filter.value]
								})]
							}, filter.value);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						id: acceptanceListId,
						"data-dsh-acceptance-list": true,
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 2,
							minWidth: 0
						},
						children: [filtered.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							"data-dsh-acc-empty": true,
							style: EMPTY_BOX,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									"aria-hidden": "true",
									style: {
										width: 32,
										height: 32,
										marginBottom: 2,
										border: `1px dashed ${COLORS.lineStrong}`,
										borderRadius: "50%",
										display: "inline-flex",
										alignItems: "center",
										justifyContent: "center",
										color: COLORS.muted
									},
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
										name: "info",
										size: 15
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									style: {
										margin: 0,
										fontSize: 12.5,
										fontWeight: 600,
										color: COLORS.text,
										overflowWrap: "anywhere"
									},
									children: t(accFilter === "covered" ? "acc.empty.covered" : "acc.empty.uncovered")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									style: {
										margin: 0,
										maxWidth: 320,
										fontSize: 11.5,
										lineHeight: 1.55,
										color: COLORS.muted,
										overflowWrap: "anywhere"
									},
									children: fill(t(accFilter === "covered" ? "acc.empty.coveredSub" : "acc.empty.uncoveredSub"), { total })
								}),
								accFilter !== "all" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									style: EMPTY_ACTIONS,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										"data-dsh-acc-empty-clear": true,
										onClick: () => {
											onClearFilter?.();
										},
										style: SOFT_BUTTON,
										children: t("acc.empty.clear")
									})
								})
							]
						}), filtered.map((item) => {
							const selected = selectedAccId === item.id;
							const linked = highlighted !== null && highlighted.has(item.id);
							const tag = acceptanceTagOf(item, t);
							const reason = acceptanceReason(item);
							const toneColorValue = toneColor(tag.tone);
							const refs = item.evidence.join(" · ");
							const rowStyle = {
								display: "flex",
								alignItems: "flex-start",
								gap: 8,
								width: "100%",
								minWidth: 0,
								minHeight: 44,
								padding: "8px 8px 8px 14px",
								textAlign: "left",
								border: `1px solid ${selected ? COLORS.accent : linked ? tint(toneColorValue, 32) : "transparent"}`,
								borderRadius: 9,
								background: selected ? `color-mix(in srgb, ${COLORS.accent} 12%, ${COLORS.surface})` : linked ? tint(toneColorValue, 10) : "transparent",
								boxShadow: selected ? `inset 3px 0 0 ${COLORS.accent}` : "none",
								color: COLORS.text,
								fontFamily: "inherit",
								cursor: "pointer"
							};
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								"data-dsh-acc-row": true,
								"data-dsh-acceptance-row": true,
								"data-dsh-acc-id": item.id,
								"data-dsh-tone": tag.tone,
								"data-dsh-reason": reason,
								"aria-pressed": selected,
								"aria-controls": evidenceListId,
								onClick: () => {
									onSelect?.(item.id);
								},
								style: rowStyle,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: {
											flex: "none",
											width: 24,
											paddingTop: 1,
											fontFamily: MONO,
											fontSize: 11.5,
											fontWeight: 600,
											lineHeight: 1.5,
											color: selected ? toneText("accent") : COLORS.muted
										},
										children: ["#", item.id]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: {
											flex: "1 1 auto",
											minWidth: 0,
											display: "flex",
											flexDirection: "column",
											gap: 2
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: {
												fontSize: 12.5,
												fontWeight: item.covered ? 500 : 600,
												lineHeight: 1.5,
												color: item.covered ? COLORS.muted : COLORS.text,
												overflowWrap: "anywhere"
											},
											children: item.text
										}), item.evidence.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											"data-dsh-acc-meta": true,
											style: {
												fontSize: 11,
												lineHeight: 1.5,
												color: COLORS.muted,
												minWidth: 0,
												overflow: "hidden",
												textOverflow: "ellipsis",
												whiteSpace: "nowrap"
											},
											title: refs,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: { fontWeight: 600 },
													children: t("acc.meta.evidence")
												}),
												" ",
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: {
														fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
														fontSize: 10.5
													},
													children: refs
												})
											]
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: {
											flex: "none",
											display: "flex",
											flexDirection: "column",
											alignItems: "flex-end",
											gap: 3,
											paddingTop: 1
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateTag, {
											mark: tag.mark,
											label: tag.label,
											tone: tag.tone
										}), linked && linkedEvidenceId !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											title: fill(t("acc.row.linkedTitle"), { id: linkedEvidenceId }),
											style: {
												fontSize: 11,
												fontWeight: 600,
												color: tag.tone === "neutral" ? toneText("accent") : toneText(tag.tone),
												whiteSpace: "nowrap"
											},
											children: fill(t("acc.row.linked"), { id: linkedEvidenceId })
										})]
									})
								]
							}, item.id);
						})]
					})
				]
			});
		}
		const EVIDENCE_FILTERS = [
			{
				value: "all",
				key: "ev.filter.all"
			},
			{
				value: "measured",
				key: "card.measured"
			},
			{
				value: "self",
				key: "card.self"
			},
			{
				value: "stale",
				key: "card.stale"
			},
			{
				value: "unverifiable",
				key: "card.unverifiable"
			}
		];
		/** Per-status presentation: mark, label key, tone, explanation key and left-bar paint. */
		const EVIDENCE_STATUS_META = {
			measured: {
				mark: "✓",
				labelKey: "card.measured",
				explainKey: "ev.explain.measured",
				tone: "green",
				bar: { background: COLORS.green }
			},
			self: {
				mark: "~",
				labelKey: "card.self",
				explainKey: "ev.explain.self",
				tone: "amber",
				bar: { background: `color-mix(in srgb, ${COLORS.amber} 55%, ${COLORS.raised})` }
			},
			stale: {
				mark: "!",
				labelKey: "card.stale",
				explainKey: "ev.explain.stale",
				tone: "amber",
				bar: { background: COLORS.amber }
			},
			unverifiable: {
				mark: "?",
				labelKey: "card.unverifiable",
				explainKey: "ev.explain.unverifiable",
				tone: "amber",
				bar: {
					backgroundColor: tint(COLORS.amber, 14),
					backgroundImage: `repeating-linear-gradient(180deg, ${COLORS.amber} 0 2px, transparent 2px 5px)`
				}
			}
		};
		/** The four disjoint evidence counts, derived from the records (same rules as the Host). */
		function evidenceCountsOf(snapshot) {
			const counts = {
				measured: 0,
				self: 0,
				stale: 0,
				unverifiable: 0
			};
			for (const record of snapshot.evidence) counts[evidenceStatus(record)] += 1;
			return counts;
		}
		/** Localized label for an evidence filter value (also used in empty states). */
		function evidenceFilterLabelOf(filter, t) {
			if (filter === "all") return t("ev.filter.all");
			return t(EVIDENCE_STATUS_META[filter].labelKey);
		}
		function evidenceFilterKey(filter) {
			if (filter === "all") return "ev.filter.all";
			return EVIDENCE_STATUS_META[filter].labelKey;
		}
		/**
		* Evidence card: count line, composition bar, status filter chips, latest-six list with
		* "show all", per-row copy/open actions and the four empty states.
		*
		* Selection rows are real buttons (`aria-pressed`); copy/open are sibling buttons so
		* activating them never toggles the row. Copy and open callbacks are supplied by the
		* panel; this view itself never touches the clipboard, DOM or Remote.
		* @param props - snapshot, view state, callbacks and element ids.
		* @returns the evidence card content.
		*/
		function EvidenceSection({ snapshot, t, selectedAccId = null, selectedEvId = null, evidenceFilter = "all", showAll = false, canOpenFile = false, onToggleEvidence, onFilter, onCopy, onOpen, onShowAll, onClearAcc, onClearFilter, evidenceListId = EVIDENCE_LIST_ID, acceptanceListId = ACCEPTANCE_LIST_ID, headingId = EVIDENCE_HEADING_ID }) {
			const list = evidenceListOf(snapshot, {
				selectedAccId,
				evidenceFilter,
				showAll
			});
			const counts = evidenceCountsOf(snapshot);
			const total = list.total;
			const visible = list.visible;
			const filterActive = evidenceFilter !== "all";
			const filterLabel = evidenceFilterLabelOf(evidenceFilter, t);
			const linkedTotal = selectedAccId === null ? 0 : snapshot.evidence.filter((record) => (record.acceptance ?? []).includes(selectedAccId)).length;
			const compositionLabel = `${t("card.evidence")}: ${t("card.measured")} ${counts.measured} · ${t("card.self")} ${counts.self} · ${t("card.stale")} ${counts.stale} · ${t("card.unverifiable")} ${counts.unverifiable}`;
			const showAllEligible = selectedAccId === null && !filterActive && total > 6;
			const clearFilterEligible = filterActive && visible.length > 0;
			const filterCounts = {
				all: total,
				measured: counts.measured,
				self: counts.self,
				stale: counts.stale,
				unverifiable: counts.unverifiable
			};
			const emptyKind = selectedAccId !== null ? filterActive ? "noMatchSelected" : "noLinked" : filterActive ? "none" : "noAny";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"data-dsh-mission-evidence": true,
				"aria-labelledby": headingId,
				style: { minWidth: 0 },
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: HEAD_ROW,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
							id: headingId,
							tabIndex: -1,
							"data-dsh-evidence-heading": true,
							style: H2,
							children: t("card.evidence")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							"data-dsh-evidence-count": true,
							"data-visible": visible.length,
							"data-total": total,
							title: t("ev.count.title"),
							style: {
								marginLeft: "auto",
								fontSize: 11.5,
								color: COLORS.muted,
								whiteSpace: "nowrap",
								fontVariantNumeric: "tabular-nums"
							},
							children: fill(t("ev.count"), {
								visible: visible.length,
								total
							})
						})]
					}),
					selectedAccId !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-selection-banner": true,
						style: {
							display: "flex",
							alignItems: "center",
							flexWrap: "wrap",
							gap: 6,
							minWidth: 0,
							marginBottom: 9,
							padding: "5px 8px 5px 10px",
							border: `1px solid ${tint(COLORS.accent, 32)}`,
							borderLeft: `3px solid ${COLORS.accent}`,
							borderRadius: 8,
							background: `color-mix(in srgb, ${COLORS.accent} 7%, ${COLORS.raised})`,
							fontSize: 11.5,
							color: COLORS.text
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								minWidth: 0,
								overflowWrap: "anywhere"
							},
							children: fill(t("ev.linked"), {
								id: selectedAccId,
								n: linkedTotal
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							"data-dsh-clear-acc": true,
							onClick: () => {
								onClearAcc?.();
							},
							style: {
								...LINK_BUTTON,
								marginLeft: "auto"
							},
							children: t("ev.clear")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							marginBottom: 9,
							minWidth: 0
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceComposition, {
							counts,
							height: 8,
							label: compositionLabel
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						role: "group",
						"aria-label": t("ev.filter.aria"),
						style: CHIP_ROW,
						children: EVIDENCE_FILTERS.map((filter) => {
							const active = evidenceFilter === filter.value;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								"data-dsh-ev-filter": filter.value,
								"aria-pressed": active,
								"aria-controls": evidenceListId,
								onClick: () => {
									onFilter?.(filter.value);
								},
								style: {
									display: "inline-flex",
									alignItems: "center",
									gap: 5,
									height: 28,
									minHeight: 28,
									padding: "0 9px",
									borderRadius: 999,
									border: `1px solid ${active ? COLORS.accent : COLORS.line}`,
									background: active ? tint(COLORS.accent, 12) : "transparent",
									color: active ? COLORS.text : COLORS.muted,
									fontFamily: "inherit",
									fontSize: 11.5,
									fontWeight: active ? 600 : 500,
									lineHeight: 1.2,
									whiteSpace: "nowrap",
									cursor: "pointer"
								},
								children: [
									filter.value !== "all" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Swatch, { kind: filter.value }),
									t(evidenceFilterKey(filter.value)),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: {
											fontFamily: MONO,
											fontSize: 11,
											fontWeight: active ? 600 : 500,
											color: active ? toneText("accent") : COLORS.muted
										},
										children: filterCounts[filter.value]
									})
								]
							}, filter.value);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						id: evidenceListId,
						"data-dsh-evidence-list": true,
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 7,
							minWidth: 0
						},
						children: [visible.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							"data-dsh-ev-empty": true,
							"data-dsh-ev-empty-kind": emptyKind,
							style: EMPTY_BOX,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									"aria-hidden": "true",
									style: {
										width: 32,
										height: 32,
										marginBottom: 2,
										border: `1px dashed ${COLORS.lineStrong}`,
										borderRadius: "50%",
										display: "inline-flex",
										alignItems: "center",
										justifyContent: "center",
										color: COLORS.muted
									},
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
										name: "info",
										size: 15
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
									style: {
										margin: 0,
										fontSize: 12.5,
										fontWeight: 600,
										color: COLORS.text,
										overflowWrap: "anywhere"
									},
									children: [
										emptyKind === "noLinked" && selectedAccId !== null && fill(t("ev.empty.noLinked"), { id: selectedAccId }),
										emptyKind === "noMatchSelected" && selectedAccId !== null && fill(t("ev.empty.noMatch"), {
											id: selectedAccId,
											label: filterLabel
										}),
										emptyKind === "none" && fill(t("ev.empty.none"), { label: filterLabel }),
										emptyKind === "noAny" && t("ev.empty.noAny")
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
									style: {
										margin: 0,
										maxWidth: 320,
										fontSize: 11.5,
										lineHeight: 1.55,
										color: COLORS.muted,
										overflowWrap: "anywhere"
									},
									children: [
										emptyKind === "noLinked" && t("ev.empty.noLinkedSub"),
										emptyKind === "noMatchSelected" && t("ev.empty.noMatchSub"),
										emptyKind === "none" && t("ev.empty.noneSub"),
										emptyKind === "noAny" && t("ev.empty.noAnySub")
									]
								}),
								emptyKind !== "noAny" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: EMPTY_ACTIONS,
									children: [emptyKind !== "noLinked" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										"data-dsh-clear-filter-empty": true,
										onClick: () => {
											onClearFilter?.();
										},
										style: SOFT_BUTTON,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
											name: "chevronUp",
											size: 12
										}), t("ev.clearFilter")]
									}), selectedAccId !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										"data-dsh-clear-acc-empty": true,
										onClick: () => {
											onClearAcc?.();
										},
										style: SOFT_BUTTON,
										children: t("ev.clearAcc")
									})]
								})
							]
						}), visible.map((record) => {
							const status = evidenceStatus(record);
							const meta = EVIDENCE_STATUS_META[status];
							const focused = selectedEvId === record.id;
							const related = selectedAccId !== null;
							const linked = record.acceptance ?? [];
							const linkedIds = linked.map((id) => `#${id}`).join(" · ");
							const note = record.note !== null && record.note.trim() !== "" && record.note !== record.ref ? record.note : null;
							const loggedAt = shortAt(record.at);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								"data-dsh-ev-row": true,
								"data-dsh-ev-id": record.id,
								"data-dsh-ev-status": status,
								"data-dsh-ev-kind": record.kind,
								style: {
									position: "relative",
									display: "flex",
									alignItems: "flex-start",
									gap: 2,
									minWidth: 0,
									border: `1px solid ${focused ? COLORS.accent : related ? tint(COLORS.accent, 32) : COLORS.line}`,
									borderRadius: 10,
									background: focused ? `color-mix(in srgb, ${COLORS.accent} 12%, ${COLORS.raised})` : related ? `color-mix(in srgb, ${COLORS.accent} 6%, ${COLORS.raised})` : COLORS.raised
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										"aria-hidden": "true",
										style: {
											position: "absolute",
											left: 5,
											top: 10,
											bottom: 10,
											width: 3,
											borderRadius: 2,
											...meta.bar
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										"data-dsh-ev-main": true,
										"aria-pressed": focused,
										"aria-controls": acceptanceListId,
										onClick: () => {
											onToggleEvidence?.(record.id);
										},
										style: {
											flex: "1 1 auto",
											minWidth: 0,
											display: "flex",
											flexDirection: "column",
											gap: 4,
											padding: "9px 4px 9px 14px",
											textAlign: "left",
											border: 0,
											borderRadius: 9,
											background: "transparent",
											color: "inherit",
											fontFamily: "inherit",
											fontSize: "inherit",
											cursor: "pointer"
										},
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												style: {
													display: "flex",
													alignItems: "center",
													flexWrap: "wrap",
													gap: "4px 6px",
													minWidth: 0
												},
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														style: {
															fontFamily: MONO,
															fontSize: 11.5,
															fontWeight: 700,
															lineHeight: 1.5,
															color: COLORS.text
														},
														children: record.id
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														style: {
															display: "inline-flex",
															alignItems: "center",
															height: 20,
															padding: "0 5px",
															borderRadius: 5,
															border: `1px solid ${COLORS.line}`,
															background: COLORS.surface,
															color: COLORS.muted,
															fontFamily: MONO,
															fontSize: 10.5,
															fontWeight: 500,
															lineHeight: 1
														},
														children: record.kind
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateTag, {
														mark: meta.mark,
														label: t(meta.labelKey),
														tone: meta.tone
													}),
													loggedAt !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														title: t("ev.time.title"),
														style: {
															display: "inline-flex",
															alignItems: "center",
															gap: 3,
															marginLeft: "auto",
															fontSize: 11,
															color: COLORS.muted,
															whiteSpace: "nowrap"
														},
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
															name: "clock",
															size: 11
														}), fill(t("ev.time"), { time: loggedAt })]
													})
												]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												"data-dsh-ev-ref": true,
												style: {
													fontFamily: MONO,
													fontSize: 11.5,
													lineHeight: 1.5,
													color: COLORS.text,
													overflowWrap: "anywhere",
													wordBreak: "break-word",
													userSelect: "text"
												},
												children: record.ref
											}),
											note !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: {
													fontSize: 12.5,
													lineHeight: 1.55,
													color: COLORS.text,
													overflowWrap: "anywhere"
												},
												children: note
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												style: {
													display: "flex",
													alignItems: "center",
													flexWrap: "wrap",
													gap: "3px 10px",
													minWidth: 0,
													fontSize: 11,
													lineHeight: 1.5,
													color: COLORS.muted
												},
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: {
														minWidth: 0,
														overflowWrap: "anywhere"
													},
													children: t(meta.explainKey)
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: {
														marginLeft: "auto",
														maxWidth: "100%",
														fontFamily: MONO,
														fontSize: 10.5,
														color: focused || related ? toneText("accent") : COLORS.muted,
														fontWeight: focused || related ? 600 : 400,
														whiteSpace: "normal",
														overflowWrap: "anywhere",
														textAlign: "right"
													},
													children: linked.length > 0 ? fill(t("ev.claims"), { ids: linkedIds }) : t("ev.claims.none")
												})]
											})
										]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										"data-dsh-ev-actions": true,
										style: {
											flex: "none",
											display: "flex",
											flexDirection: "column",
											gap: 5,
											padding: "8px 7px 8px 0"
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											"data-dsh-copy": record.id,
											"aria-label": fill(t("ev.copy.aria"), { id: record.id }),
											onClick: (event) => {
												event.stopPropagation();
												onCopy?.(record);
											},
											style: MINI_BUTTON,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
												name: "copy",
												size: 13
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("ev.copy") })]
										}), canOpenFile && record.kind === "file" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											"data-dsh-open": record.id,
											"aria-label": fill(t("ev.open.aria"), { id: record.id }),
											onClick: (event) => {
												event.stopPropagation();
												onOpen?.(record);
											},
											style: MINI_BUTTON,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
												name: "file",
												size: 13
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("ev.open") })]
										})]
									})
								]
							}, record.id);
						})]
					}),
					(clearFilterEligible || showAllEligible) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							flexDirection: "column",
							gap: 7,
							marginTop: 8,
							minWidth: 0
						},
						children: [clearFilterEligible && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							"data-dsh-clear-filter": true,
							onClick: () => {
								onClearFilter?.();
							},
							style: {
								...SOFT_BUTTON,
								alignSelf: "flex-start"
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
								name: "chevronUp",
								size: 12
							}), t("ev.clearFilter")]
						}), showAllEligible && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							"data-dsh-show-all": true,
							"aria-expanded": showAll,
							"aria-controls": evidenceListId,
							onClick: () => {
								onShowAll?.();
							},
							style: {
								display: "inline-flex",
								alignItems: "center",
								justifyContent: "center",
								gap: 4,
								width: "100%",
								height: 34,
								minHeight: 34,
								padding: "0 10px",
								border: `1px dashed ${COLORS.lineStrong}`,
								borderRadius: 8,
								background: COLORS.raised,
								color: LINK_TEXT,
								fontFamily: "inherit",
								fontSize: 11.5,
								fontWeight: 600,
								lineHeight: 1.2,
								whiteSpace: "nowrap",
								cursor: "pointer"
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
								name: showAll ? "chevronUp" : "chevronDown",
								size: 13
							}), showAll ? t("ev.collapse") : fill(t("ev.showAll"), { n: total })]
						})]
					})
				]
			});
		}
		/**
		* Sticky prompt shown while an evidence row is focused: linked acceptance ids, a
		* "locate criterion" action for the first linked criterion and "clear highlight".
		* An unlinked record says so (`ev.claims.none`) and still offers "clear highlight".
		* @param props - focused record, translator and the two actions.
		* @returns the focus bar.
		*/
		function EvidenceFocusBar({ record, t, onLocate, onClear }) {
			const linked = record.acceptance ?? [];
			const ids = linked.map((id) => `#${id}`).join(" · ");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-evidence-focus": true,
				style: {
					position: "sticky",
					top: 0,
					zIndex: 3,
					display: "flex",
					alignItems: "center",
					flexWrap: "wrap",
					gap: "4px 8px",
					minWidth: 0,
					padding: "7px 9px 7px 10px",
					border: `1px solid ${tint(COLORS.accent, 32)}`,
					borderLeft: `3px solid ${COLORS.accent}`,
					borderRadius: 10,
					background: `color-mix(in srgb, ${COLORS.accent} 7%, ${COLORS.raised})`,
					fontSize: 11.5,
					lineHeight: 1.5,
					color: COLORS.text
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"aria-hidden": "true",
						style: {
							flex: "none",
							color: toneText("accent"),
							display: "inline-flex"
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
							name: "info",
							size: 13
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							minWidth: 0,
							overflowWrap: "anywhere"
						},
						children: linked.length > 0 ? fill(t("ev.focus.linked"), {
							id: record.id,
							ids
						}) : t("ev.claims.none")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: {
							marginLeft: "auto",
							display: "inline-flex",
							alignItems: "center",
							gap: 4
						},
						children: [linked.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							"data-dsh-locate": true,
							onClick: () => {
								onLocate?.();
							},
							style: LINK_BUTTON,
							children: t("ev.focus.locate")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							"data-dsh-clear-focus": true,
							onClick: () => {
								onClear?.();
							},
							style: LINK_BUTTON,
							children: t("ev.focus.clear")
						})]
					})
				]
			});
		}
		/**
		* Recorded plan, rendered as a numbered list with its basis.
		* @param props - plan and translator.
		* @returns the plan card content.
		*/
		function PlanBlock({ plan, t }) {
			const tone = plan.status === "approved" ? "green" : plan.status === "rejected" ? "red" : plan.status === "pending" ? "amber" : "neutral";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-plan": true,
				style: { minWidth: 0 },
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: HEAD_ROW,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h2", {
							style: H2,
							children: [
								t("card.plan"),
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										fontFamily: MONO,
										fontSize: 10.5,
										fontWeight: 500,
										color: COLORS.faint
									},
									children: ["#", plan.planId]
								})
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								marginLeft: "auto",
								display: "inline-flex",
								alignItems: "center",
								gap: 6
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
								tone,
								children: t(`plan.${plan.status}`)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									fontSize: 10.5,
									color: COLORS.faint,
									whiteSpace: "nowrap"
								},
								children: fill(t("card.steps"), { n: plan.steps.length })
							})]
						})]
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
									background: tint(COLORS.muted, 15),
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
							color: COLORS.muted,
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
		/** Tone for one historical outcome. */
		function historyToneOf(outcome) {
			if (outcome === "delivered") return "green";
			if (outcome === "partial") return "amber";
			if (outcome === "abandoned") return "red";
			return "neutral";
		}
		/**
		* Previous missions, as a compact footer list with outcome, goal and frozen coverage.
		* @param props - snapshot and translator.
		* @returns the history card content.
		*/
		function HistoryBlock({ snapshot, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-history": true,
				style: { minWidth: 0 },
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: HEAD_ROW,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						style: H2,
						children: t("card.history")
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: {
						display: "flex",
						flexDirection: "column",
						gap: 5
					},
					children: snapshot.history.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							fontSize: 10.5,
							color: COLORS.muted,
							minWidth: 0
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Chip, {
								tone: historyToneOf(item.outcome),
								children: item.outcome === null ? t("card.closed") : t(`status.${item.outcome}`)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: "none",
									fontFamily: MONO,
									color: COLORS.faint
								},
								children: item.id
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								title: item.goal,
								style: {
									flex: 1,
									minWidth: 0,
									overflow: "hidden",
									textOverflow: "ellipsis",
									whiteSpace: "nowrap"
								},
								children: item.goal
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: {
									flex: "none",
									marginLeft: "auto",
									fontFamily: MONO,
									color: COLORS.faint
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
		// src/client/panel.tsx
		/**
		* The right-sidebar mission panel: the one live, complete task card (v0.10).
		*
		* Session scope hands the component `sessionId`, `t` (because the entry registers
		* `locale`) and the injected `snapshot`/`team`/`openFile` callbacks. The panel polls
		* every 2.5 seconds while mounted and re-reads immediately when the session changes; a
		* failed read keeps the last good view visible and shows a retry line underneath, so a
		* transient Remote mount gap never blanks the tab.
		*
		* The live card is the only surface that owns filters and selection: acceptance rows
		* filter the evidence list, evidence rows highlight their linked acceptance, and
		* "show all" expands the latest-six default. `derived.ts` holds the pure rules
		* (evidence status, acceptance reasons, filtering, next-step priority and
		* reconciliation); `sections.tsx` holds the pure views; this module owns the data
		* loading, the interaction state, focus/scroll placement and clipboard/file actions.
		* Every color comes from the host's semantic theme tokens, so light and dark themes
		* both use native surfaces and text colors.
		*
		* @module @jiyr0119/dsh-mission-deck/client/panel
		*/
		/** How often the panel re-reads the card while it is open. */
		const POLL_MS$1 = 2500;
		/** How long a copy/open feedback line stays on screen. */
		const FEEDBACK_MS = 3e3;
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
		/** Initial interaction state: nothing selected, no filters, latest six evidence rows. */
		const INITIAL_SELECTION = {
			selectedAccId: null,
			selectedEvId: null,
			accFilter: "all",
			evFilter: "all",
			showAll: false
		};
		/** Compact status line read by the summary live region (never the whole card). */
		function liveSummaryOf(options) {
			const { session, phase, snapshot, error, t } = options;
			if (!session) return t("panel.noSession");
			if (snapshot === void 0) {
				if (phase === "error") return `${t("panel.error")}${error === void 0 ? "" : `: ${error}`}`;
				if (phase === "loading") return t("panel.loading");
				return "";
			}
			if (snapshot.empty === true) return t("card.empty");
			const status = statusOf$1(snapshot);
			const { covered, total } = coverageOf(snapshot);
			return `${t(status.key)} · ${t("card.acceptance")} ${covered}/${total}`;
		}
		/** Shorten a copied ref for the toast; the clipboard always receives the full string. */
		function truncateText(value, max) {
			return value.length > max ? `${value.slice(0, max - 1)}…` : value;
		}
		/** Message of an unknown thrown value. */
		function errorTextOf(error) {
			if (error instanceof Error) return error.message;
			return String(error);
		}
		/**
		* Copy text to the clipboard: `navigator.clipboard.writeText` first, then a hidden
		* textarea + `document.execCommand('copy')`. Only ever called from a click handler, so
		* static rendering never touches `navigator` or `document`; failures return false.
		*/
		async function copyText(text) {
			try {
				if (typeof navigator !== "undefined") {
					const clipboard = navigator.clipboard;
					if (clipboard !== void 0 && typeof clipboard.writeText === "function") try {
						await clipboard.writeText(text);
						return true;
					} catch {}
				}
			} catch {}
			return fallbackCopy(text);
		}
		/** Hidden-textarea copy fallback for shells without the async clipboard API. */
		function fallbackCopy(text) {
			try {
				if (typeof document === "undefined" || document.body === null) return false;
				const area = document.createElement("textarea");
				area.value = text;
				area.setAttribute("readonly", "");
				area.style.position = "fixed";
				area.style.top = "0";
				area.style.left = "0";
				area.style.opacity = "0";
				const previous = document.activeElement;
				document.body.appendChild(area);
				let ok = false;
				try {
					area.select();
					ok = typeof document.execCommand === "function" && document.execCommand("copy");
				} catch {
					ok = false;
				}
				document.body.removeChild(area);
				if (previous !== null && previous !== void 0 && typeof previous.focus === "function") try {
					previous.focus({ preventScroll: true });
				} catch {}
				return ok;
			} catch {
				return false;
			}
		}
		function focusElement(element) {
			if (element === null) return;
			const target = element;
			if (typeof target.focus !== "function") return;
			try {
				target.focus({ preventScroll: true });
			} catch {
				try {
					target.focus();
				} catch {}
			}
		}
		/** Scroll the panel's own scroll container so `target` is at the top, centered or visible. */
		function scrollContainerTo(root, target, mode, margin = 8) {
			try {
				const rootRect = root.getBoundingClientRect();
				const targetRect = target.getBoundingClientRect();
				if (mode === "top") root.scrollTop += targetRect.top - rootRect.top - margin;
				else if (mode === "center") root.scrollTop += targetRect.top - rootRect.top - Math.max(margin, (root.clientHeight - targetRect.height) / 2);
				else if (targetRect.top < rootRect.top + margin) root.scrollTop -= rootRect.top + margin - targetRect.top;
				else if (targetRect.bottom > rootRect.bottom - margin) root.scrollTop += targetRect.bottom - rootRect.bottom + margin;
			} catch {}
		}
		/** Apply one focus/scroll request inside the scroll container. */
		function applyFocusRequest(root, request) {
			switch (request.kind) {
				case "evidence-heading": {
					const card = root.querySelector("[data-dsh-mission-evidence]");
					if (card !== null) scrollContainerTo(root, card, "top", 8);
					focusElement(root.querySelector("[data-dsh-evidence-heading]"));
					return;
				}
				case "evidence-row": {
					const row = root.querySelector(`[data-dsh-ev-row][data-dsh-ev-id="${String(request.id)}"] [data-dsh-ev-main]`);
					if (row !== null) {
						scrollContainerTo(root, row, "nearest", 12);
						focusElement(row);
					} else focusElement(root.querySelector("[data-dsh-evidence-heading]"));
					return;
				}
				case "acc-row": {
					const row = root.querySelector(`[data-dsh-acc-row][data-dsh-acc-id="${String(request.id)}"]`);
					if (row !== null) {
						scrollContainerTo(root, row, "center", 24);
						focusElement(row);
					} else {
						const card = root.querySelector("[data-dsh-mission-acceptance]");
						if (card !== null) scrollContainerTo(root, card, "top", 8);
						focusElement(root.querySelector("[data-dsh-acceptance-heading]"));
					}
					return;
				}
				case "acc-heading": {
					const card = root.querySelector("[data-dsh-mission-acceptance]");
					if (card !== null) scrollContainerTo(root, card, "top", 8);
					focusElement(root.querySelector("[data-dsh-acceptance-heading]"));
					return;
				}
				case "acc-filter":
					{
						const chip = root.querySelector(`[data-dsh-acc-filter="${String(request.id)}"]`);
						if (chip !== null) scrollContainerTo(root, chip, "nearest", 12);
						focusElement(chip);
					}
					return;
				case "ev-filter":
					{
						const chip = root.querySelector(`[data-dsh-ev-filter="${String(request.id)}"]`);
						if (chip !== null) scrollContainerTo(root, chip, "nearest", 12);
						focusElement(chip);
					}
					return;
			}
		}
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
		const PANEL_ROOT = {
			position: "relative",
			display: "flex",
			flexDirection: "column",
			height: "100%",
			minHeight: 0,
			overflow: "hidden",
			boxSizing: "border-box"
		};
		const PANEL_HEADER = {
			flex: "none",
			display: "flex",
			alignItems: "center",
			gap: 8,
			minWidth: 0,
			padding: "12px 14px 8px"
		};
		const PANEL_SCROLL = {
			flex: "1 1 auto",
			minHeight: 0,
			overflow: "auto",
			padding: "4px 14px 14px",
			display: "flex",
			flexDirection: "column",
			gap: 12,
			boxSizing: "border-box"
		};
		const REFRESH_BUTTON = {
			flex: "none",
			width: 28,
			height: 28,
			minHeight: 28,
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			color: COLORS.muted,
			background: "transparent",
			border: `1px solid ${COLORS.line}`,
			borderRadius: 8,
			padding: 0,
			cursor: "pointer"
		};
		const RETRY_BUTTON = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			minHeight: 28,
			padding: "0 9px",
			border: `1px solid ${tint(COLORS.amber, 42)}`,
			borderRadius: 8,
			background: "transparent",
			color: toneText("amber"),
			fontFamily: "inherit",
			fontSize: 11,
			fontWeight: 600,
			lineHeight: 1.2,
			whiteSpace: "nowrap",
			cursor: "pointer"
		};
		const PARAGRAPH = {
			fontSize: 12.5,
			color: COLORS.muted,
			margin: 0,
			lineHeight: 1.6
		};
		/**
		* Render the sidebar panel from explicit state, without hooks.
		*
		* Exported so tests can statically render loading, error, empty, ready, closed and
		* stale-read states (the stateful wrapper cannot reach those states without effects).
		* @param props - display state, selection, feedback and callbacks.
		* @returns the sidebar panel markup.
		*/
		function MissionPanelView(props) {
			const { t, phase, snapshot, team, error } = props;
			const baseId = (0, react.useId)().replace(/:/gu, "");
			const acceptanceListId = `${baseId}-acceptance-list`;
			const acceptanceHeadingId = `${baseId}-acceptance-heading`;
			const evidenceListId = `${baseId}-evidence-list`;
			const evidenceHeadingId = `${baseId}-evidence-heading`;
			const selection = props.selection ?? INITIAL_SELECTION;
			const actions = props.actions ?? {};
			const session = typeof props.sessionId === "string" && props.sessionId !== "";
			const mission = snapshot !== void 0 && snapshot.empty !== true ? snapshot : void 0;
			const focusedEvidence = mission !== void 0 && selection.selectedEvId !== null ? mission.evidence.find((record) => record.id === selection.selectedEvId) : void 0;
			const closed = mission !== void 0 && mission.closed;
			const statusColor = mission !== void 0 ? toneColor(statusOf$1(mission).tone) : COLORS.idle;
			const liveSummary = liveSummaryOf({
				session,
				phase,
				...snapshot === void 0 ? {} : { snapshot },
				...error === void 0 ? {} : { error },
				t
			});
			const announcement = props.announcement ?? "";
			const feedback = props.feedback ?? null;
			const feedbackShown = feedback !== null && feedback !== "";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-panel": "sidebar",
				"data-dsh-mission-variant": "sidebar",
				"aria-busy": phase === "loading",
				style: PANEL_ROOT,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						"data-dsh-mission-header": true,
						style: PANEL_HEADER,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: {
									flex: "none",
									fontSize: 14,
									fontWeight: 600,
									color: COLORS.text,
									whiteSpace: "nowrap"
								},
								children: t("panel.title")
							}),
							mission !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								"data-dsh-live-state": closed ? "frozen" : "live",
								style: {
									display: "inline-flex",
									alignItems: "center",
									gap: 5,
									minWidth: 0,
									fontSize: 11,
									color: COLORS.faint,
									whiteSpace: "nowrap",
									overflow: "hidden",
									textOverflow: "ellipsis"
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									"aria-hidden": "true",
									style: {
										flex: "none",
										width: 6,
										height: 6,
										borderRadius: 999,
										background: closed ? COLORS.idle : COLORS.green
									}
								}), t(closed ? "panel.frozen" : "panel.live")]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: { flex: 1 } }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								"data-dsh-refresh": true,
								onClick: () => {
									actions.refresh?.();
								},
								"aria-label": t("panel.refresh"),
								title: t("panel.refresh"),
								style: REFRESH_BUTTON,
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
						"data-dsh-live": true,
						style: SR_ONLY$1,
						children: liveSummary
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "status",
						"aria-live": "polite",
						"aria-atomic": "true",
						"data-dsh-announce": true,
						style: SR_ONLY$1,
						children: announcement
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						"data-dsh-feedback": true,
						role: "status",
						"aria-live": "polite",
						"aria-atomic": "true",
						style: feedbackShown ? {
							position: "absolute",
							left: 14,
							right: 14,
							bottom: 10,
							zIndex: 5,
							padding: "8px 10px",
							border: `1px solid ${tint(COLORS.accent, 32)}`,
							borderLeft: `3px solid ${COLORS.accent}`,
							borderRadius: 8,
							background: COLORS.raised,
							color: COLORS.text,
							fontSize: 11.5,
							lineHeight: 1.5,
							overflowWrap: "anywhere",
							boxShadow: `0 2px 10px color-mix(in srgb, ${COLORS.text} 14%, transparent)`,
							pointerEvents: "none"
						} : SR_ONLY$1,
						children: feedback ?? ""
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						ref: props.scrollRef,
						"data-dsh-mission-scroll": true,
						style: PANEL_SCROLL,
						children: [
							focusedEvidence !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceFocusBar, {
								record: focusedEvidence,
								t,
								onLocate: () => {
									actions.locateLinked?.();
								},
								onClear: () => {
									actions.clearEvidenceFocus?.();
								}
							}),
							!session && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
								data: "no-session",
								style: { padding: "18px 14px" },
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									style: PARAGRAPH,
									children: t("panel.noSession")
								})
							}),
							session && phase === "loading" && snapshot === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
								data: "loading",
								style: { padding: "16px 14px" },
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									"aria-hidden": "true",
									style: {
										display: "flex",
										flexDirection: "column",
										gap: 8
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
											display: "block",
											height: 10,
											width: "38%",
											borderRadius: 999,
											background: tint(COLORS.muted, 14)
										} }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
											display: "block",
											height: 8,
											width: "78%",
											borderRadius: 999,
											background: tint(COLORS.muted, 10)
										} }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
											display: "block",
											height: 8,
											width: "56%",
											borderRadius: 999,
											background: tint(COLORS.muted, 10)
										} })
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									style: {
										...PARAGRAPH,
										marginTop: 10
									},
									children: t("panel.loading")
								})]
							}),
							session && phase === "error" && snapshot === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SurfaceCard, {
								data: "error",
								style: {
									padding: "12px 14px",
									borderColor: tint(COLORS.red, 34),
									background: tint(COLORS.red, 7)
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
									role: "alert",
									style: {
										...PARAGRAPH,
										color: toneText("red")
									},
									children: [t("panel.error"), error === void 0 ? "" : `: ${error}`]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									"data-dsh-retry": true,
									onClick: () => {
										actions.refresh?.();
									},
									style: {
										...RETRY_BUTTON,
										marginTop: 8
									},
									children: t("panel.retry")
								})]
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
										...PARAGRAPH,
										textAlign: "center"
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
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionOverview, {
										snapshot: mission,
										t,
										onGotoAcceptance: (id) => {
											actions.gotoAcc?.(id);
										}
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
									data: "acceptance",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AcceptanceSection, {
										snapshot: mission,
										t,
										selectedAccId: selection.selectedAccId,
										accFilter: selection.accFilter,
										highlightedAccIds: focusedEvidence === void 0 ? null : focusedEvidence.acceptance ?? [],
										linkedEvidenceId: focusedEvidence?.id ?? null,
										onSelect: (id) => {
											actions.selectAcc?.(id);
										},
										onFilter: (filter) => {
											actions.filterAcc?.(filter);
										},
										onClearFilter: () => {
											actions.clearAccFilter?.();
										},
										evidenceListId,
										acceptanceListId,
										headingId: acceptanceHeadingId
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
									data: "evidence",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EvidenceSection, {
										snapshot: mission,
										t,
										selectedAccId: selection.selectedAccId,
										selectedEvId: selection.selectedEvId,
										evidenceFilter: selection.evFilter,
										showAll: selection.showAll,
										canOpenFile: props.canOpenFile === true,
										onToggleEvidence: (id) => {
											actions.toggleEvidence?.(id);
										},
										onFilter: (filter) => {
											actions.filterEvidence?.(filter);
										},
										onCopy: (record) => {
											actions.copy?.(record);
										},
										onOpen: (record) => {
											actions.open?.(record);
										},
										onShowAll: () => {
											actions.toggleShowAll?.();
										},
										onClearAcc: () => {
											actions.clearAcc?.();
										},
										onClearFilter: () => {
											actions.clearEvidenceFilter?.();
										},
										evidenceListId,
										acceptanceListId,
										headingId: evidenceHeadingId
									})
								}),
								mission.plan !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceCard, {
									data: "plan",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PlanBlock, {
										plan: mission.plan,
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
							session && team !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TeamSection, {
								team,
								t
							}),
							error !== void 0 && snapshot !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								"data-dsh-stale-read": true,
								style: {
									display: "flex",
									alignItems: "center",
									flexWrap: "wrap",
									gap: 8,
									padding: "8px 10px",
									border: `1px solid ${tint(COLORS.amber, 34)}`,
									borderRadius: 8,
									background: tint(COLORS.amber, 7),
									fontSize: 11,
									lineHeight: 1.5,
									color: toneText("amber")
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: {
										flex: "1 1 180px",
										minWidth: 0,
										overflowWrap: "anywhere"
									},
									children: [t("panel.staleRead"), `: ${error}`]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									"data-dsh-retry": true,
									onClick: () => {
										actions.refresh?.();
									},
									style: RETRY_BUTTON,
									children: t("panel.retry")
								})]
							}),
							mission !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								"data-dsh-hint": true,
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
			const aside = props.variant === "aside";
			const snapshotRef = (0, react.useRef)(props.snapshot);
			snapshotRef.current = props.snapshot;
			const teamRef = (0, react.useRef)(props.team);
			teamRef.current = props.team;
			const openFileRef = (0, react.useRef)(props.openFile);
			openFileRef.current = props.openFile;
			const alive = (0, react.useRef)(true);
			const mountedRef = (0, react.useRef)(true);
			const sessionRef = (0, react.useRef)(sessionId);
			sessionRef.current = sessionId;
			const loadedSessionRef = (0, react.useRef)(void 0);
			const seqRef = (0, react.useRef)(0);
			/** The one read currently in flight; polls coalesce instead of starving it. */
			const inFlightRef = (0, react.useRef)(null);
			const [state, setState] = (0, react.useState)({ phase: "idle" });
			const viewRef = (0, react.useRef)(state);
			viewRef.current = state;
			const [selection, setSelection] = (0, react.useState)(INITIAL_SELECTION);
			const selectionRef = (0, react.useRef)(selection);
			selectionRef.current = selection;
			const [announcementState, setAnnouncementState] = (0, react.useState)({
				text: "",
				seq: 0
			});
			const [feedback, setFeedback] = (0, react.useState)(null);
			const feedbackTimer = (0, react.useRef)(null);
			const scrollRef = (0, react.useRef)(null);
			const pendingFocusRef = (0, react.useRef)(null);
			const identityRef = (0, react.useRef)(null);
			const commitSelection = (0, react.useCallback)((next) => {
				selectionRef.current = next;
				setSelection(next);
			}, []);
			const announce = (0, react.useCallback)((text) => {
				setAnnouncementState((previous) => ({
					text,
					seq: previous.seq + 1
				}));
			}, []);
			const showFeedback = (0, react.useCallback)((text) => {
				if (!mountedRef.current) return;
				if (feedbackTimer.current !== null) {
					clearTimeout(feedbackTimer.current);
					feedbackTimer.current = null;
				}
				setFeedback(text);
				feedbackTimer.current = setTimeout(() => {
					feedbackTimer.current = null;
					if (mountedRef.current) setFeedback(null);
				}, FEEDBACK_MS);
			}, []);
			const load = (0, react.useCallback)(async () => {
				if (typeof sessionId !== "string" || sessionId === "") {
					setState({ phase: "idle" });
					return;
				}
				const target = sessionId;
				if (inFlightRef.current !== null && inFlightRef.current.session === target) return;
				const seq = ++seqRef.current;
				inFlightRef.current = {
					session: target,
					seq
				};
				const switchingSession = loadedSessionRef.current !== target;
				loadedSessionRef.current = target;
				setState((previous) => switchingSession || previous.snapshot === void 0 ? { phase: "loading" } : previous);
				let outcome;
				let teamOutcome;
				try {
					[outcome, teamOutcome] = await Promise.all([snapshotRef.current(target), teamRef.current(target)]);
				} catch (error) {
					if (alive.current && sessionRef.current === target && seq === seqRef.current) setState((previous) => previous.snapshot === void 0 ? {
						phase: "error",
						error: errorTextOf(error)
					} : {
						phase: "ready",
						snapshot: previous.snapshot,
						error: errorTextOf(error),
						...previous.team === void 0 ? {} : { team: previous.team }
					});
					return;
				} finally {
					if (inFlightRef.current !== null && inFlightRef.current.seq === seq) inFlightRef.current = null;
				}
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
					const surface = scrollRef.current;
					if (!aside && surface !== null && surface.getClientRects().length === 0) return;
					load();
				}, POLL_MS$1);
				return () => {
					alive.current = false;
					clearInterval(timer);
				};
			}, [load, aside]);
			(0, react.useEffect)(() => {
				mountedRef.current = true;
				return () => {
					mountedRef.current = false;
					if (feedbackTimer.current !== null) {
						clearTimeout(feedbackTimer.current);
						feedbackTimer.current = null;
					}
				};
			}, []);
			(0, react.useEffect)(() => {
				const current = {
					session: sessionId,
					missionId: state.snapshot?.id
				};
				const previous = identityRef.current;
				identityRef.current = current;
				if (previous === null) return;
				const sessionChanged = previous.session !== current.session;
				const missionChanged = previous.missionId !== current.missionId;
				if (!sessionChanged && !missionChanged) return;
				commitSelection(INITIAL_SELECTION);
				pendingFocusRef.current = null;
				setAnnouncementState({
					text: "",
					seq: 0
				});
				if (feedbackTimer.current !== null) {
					clearTimeout(feedbackTimer.current);
					feedbackTimer.current = null;
				}
				setFeedback(null);
				if (sessionChanged || previous.missionId !== void 0) {
					const root = scrollRef.current;
					if (root !== null) root.scrollTop = 0;
				}
			}, [
				sessionId,
				state.snapshot?.id,
				commitSelection
			]);
			(0, react.useEffect)(() => {
				if (aside) return;
				const snapshot = state.snapshot;
				if (snapshot === void 0 || snapshot.empty === true) return;
				const current = selectionRef.current;
				const reconciled = reconcileSelection(current, snapshot);
				if (!reconciled.accCleared && !reconciled.evCleared) return;
				commitSelection(reconciled.state);
				if (reconciled.accCleared) announce(t("ev.announce.selectionCleared"));
				else announce(t("ev.announce.evidenceClearedHidden"));
			}, [
				state.snapshot,
				t,
				aside,
				commitSelection,
				announce
			]);
			(0, react.useEffect)(() => {
				if (aside) return;
				const pending = pendingFocusRef.current;
				if (pending === null) return;
				pendingFocusRef.current = null;
				const root = scrollRef.current;
				if (root !== null) applyFocusRequest(root, pending);
			});
			const refresh = (0, react.useCallback)(() => {
				load();
			}, [load]);
			/** Latest non-empty mission snapshot, read synchronously so rapid clicks chain. */
			const missionNow = () => {
				const snapshot = viewRef.current.snapshot;
				return snapshot !== void 0 && snapshot.empty !== true ? snapshot : void 0;
			};
			const announceSelection = (mission, next, id) => {
				const list = evidenceListOf(mission, {
					selectedAccId: id,
					evidenceFilter: next.evFilter,
					showAll: next.showAll
				});
				const linkedTotal = mission.evidence.filter((record) => (record.acceptance ?? []).includes(id)).length;
				const visible = list.visible.length;
				if (visible === 0) announce(fill(t("ev.announce.selectedNone"), {
					id,
					n: linkedTotal
				}));
				else announce(fill(t("ev.announce.selected"), {
					id,
					n: visible
				}));
			};
			const handleSelectAcc = (id) => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				if (current.selectedAccId === id) {
					commitSelection({
						...current,
						selectedAccId: null,
						selectedEvId: null
					});
					pendingFocusRef.current = {
						kind: "acc-row",
						id
					};
					announce(fill(t("ev.announce.cleared"), { id }));
					return;
				}
				const reconciled = reconcileSelection({
					...current,
					selectedAccId: id,
					selectedEvId: null
				}, mission);
				commitSelection(reconciled.state);
				pendingFocusRef.current = { kind: "evidence-heading" };
				announceSelection(mission, reconciled.state, id);
			};
			const handleGotoAcc = (id) => {
				const mission = missionNow();
				if (mission === void 0) return;
				const reconciled = reconcileSelection({
					...selectionRef.current,
					selectedAccId: id,
					selectedEvId: null,
					accFilter: "all",
					evFilter: "all"
				}, mission);
				commitSelection(reconciled.state);
				pendingFocusRef.current = {
					kind: "acc-row",
					id
				};
				announceSelection(mission, reconciled.state, id);
			};
			const handleClearAcc = () => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				const id = current.selectedAccId;
				if (id === null) return;
				const reconciled = reconcileSelection({
					...current,
					selectedAccId: null,
					selectedEvId: null
				}, mission);
				commitSelection(reconciled.state);
				pendingFocusRef.current = {
					kind: "acc-row",
					id
				};
				announce(fill(t("ev.announce.cleared"), { id }));
			};
			const handleFilterAcc = (filter) => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				if (current.accFilter === filter) return;
				const reconciled = reconcileSelection({
					...current,
					accFilter: filter
				}, mission);
				commitSelection(reconciled.state);
				const visibleCount = filterAcceptance(mission.acceptance, filter).length;
				let message = fill(t("ev.announce.accFilter"), {
					label: t(`acc.filter.${filter}`),
					n: visibleCount
				});
				if (reconciled.accCleared) message = `${message}; ${t("ev.announce.selectionCleared")}`;
				else if (reconciled.evCleared) message = `${message}; ${t("ev.announce.evidenceClearedHidden")}`;
				announce(message);
			};
			const handleClearAccFilter = () => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				if (current.accFilter === "all") return;
				const reconciled = reconcileSelection({
					...current,
					accFilter: "all"
				}, mission);
				commitSelection(reconciled.state);
				pendingFocusRef.current = {
					kind: "acc-filter",
					id: "all"
				};
				let message = t("ev.announce.clearAccFilter");
				if (reconciled.accCleared) message = `${message}; ${t("ev.announce.selectionCleared")}`;
				else if (reconciled.evCleared) message = `${message}; ${t("ev.announce.evidenceClearedHidden")}`;
				announce(message);
			};
			const handleToggleEvidence = (id) => {
				const mission = missionNow();
				if (mission === void 0) return;
				const record = mission.evidence.find((item) => item.id === id);
				if (record === void 0) return;
				const current = selectionRef.current;
				if (current.selectedEvId === id) {
					const reconciled = reconcileSelection({
						...current,
						selectedEvId: null
					}, mission);
					commitSelection(reconciled.state);
					announce(fill(t("ev.announce.evidenceCleared"), { id }));
					return;
				}
				const reconciled = reconcileSelection({
					...current,
					selectedEvId: id,
					accFilter: "all"
				}, mission);
				commitSelection(reconciled.state);
				const linked = record.acceptance ?? [];
				if (linked.length > 0) announce(fill(t("ev.announce.evidence"), {
					id,
					ids: linked.map((acceptanceId) => `#${acceptanceId}`).join(" · ")
				}));
				else announce(`${id} · ${t("ev.claims.none")}`);
			};
			const handleFilterEvidence = (filter) => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				if (current.evFilter === filter) return;
				const reconciled = reconcileSelection({
					...current,
					evFilter: filter
				}, mission);
				commitSelection(reconciled.state);
				const list = evidenceListOf(mission, {
					selectedAccId: reconciled.state.selectedAccId,
					evidenceFilter: filter,
					showAll: reconciled.state.showAll
				});
				let message = fill(t("ev.announce.evFilter"), {
					label: evidenceFilterLabelOf(filter, t),
					n: list.visible.length
				});
				if (reconciled.accCleared) message = `${message}; ${t("ev.announce.selectionCleared")}`;
				else if (reconciled.evCleared) message = `${message}; ${t("ev.announce.evidenceClearedHidden")}`;
				announce(message);
			};
			const handleClearEvidenceFilter = () => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				if (current.evFilter === "all") return;
				const reconciled = reconcileSelection({
					...current,
					evFilter: "all"
				}, mission);
				commitSelection(reconciled.state);
				const list = evidenceListOf(mission, {
					selectedAccId: reconciled.state.selectedAccId,
					evidenceFilter: "all",
					showAll: reconciled.state.showAll
				});
				pendingFocusRef.current = {
					kind: "ev-filter",
					id: "all"
				};
				let message = fill(t("ev.announce.clearFilter"), { n: list.visible.length });
				if (reconciled.accCleared) message = `${message}; ${t("ev.announce.selectionCleared")}`;
				else if (reconciled.evCleared) message = `${message}; ${t("ev.announce.evidenceClearedHidden")}`;
				announce(message);
			};
			const handleToggleShowAll = () => {
				const mission = missionNow();
				if (mission === void 0) return;
				const current = selectionRef.current;
				const next = {
					...current,
					showAll: !current.showAll
				};
				const reconciled = reconcileSelection(next, mission);
				commitSelection(reconciled.state);
				const list = evidenceListOf(mission, {
					selectedAccId: reconciled.state.selectedAccId,
					evidenceFilter: reconciled.state.evFilter,
					showAll: reconciled.state.showAll
				});
				let message = next.showAll ? fill(t("ev.announce.showAll"), { n: list.visible.length }) : fill(t("ev.announce.collapse"), { n: list.visible.length });
				if (reconciled.accCleared) message = `${message}; ${t("ev.announce.selectionCleared")}`;
				else if (reconciled.evCleared) message = `${message}; ${t("ev.announce.evidenceClearedHidden")}`;
				announce(message);
			};
			const handleLocateLinked = () => {
				const mission = missionNow();
				const selectedEvId = selectionRef.current.selectedEvId;
				if (mission === void 0 || selectedEvId === null) return;
				const first = mission.evidence.find((item) => item.id === selectedEvId)?.acceptance?.[0];
				if (first === void 0) return;
				const root = scrollRef.current;
				if (root !== null) applyFocusRequest(root, {
					kind: "acc-row",
					id: first
				});
				announce(fill(t("ev.announce.located"), { id: first }));
			};
			const handleClearEvidenceFocus = () => {
				const mission = missionNow();
				const id = selectionRef.current.selectedEvId;
				if (mission === void 0 || id === null) return;
				const reconciled = reconcileSelection({
					...selectionRef.current,
					selectedEvId: null
				}, mission);
				commitSelection(reconciled.state);
				pendingFocusRef.current = {
					kind: "evidence-row",
					id
				};
				announce(fill(t("ev.announce.evidenceCleared"), { id }));
			};
			const handleCopy = (record) => {
				const originSession = sessionRef.current;
				const originMission = viewRef.current.snapshot?.id;
				const stillHere = () => sessionRef.current === originSession && viewRef.current.snapshot?.id === originMission;
				copyText(record.ref).then((ok) => {
					if (!stillHere()) return;
					if (ok) showFeedback(fill(t("ev.copied"), {
						id: record.id,
						ref: truncateText(record.ref, 60)
					}));
					else showFeedback(fill(t("ev.copyFailed"), { id: record.id }));
				}).catch(() => {
					if (!stillHere()) return;
					showFeedback(fill(t("ev.copyFailed"), { id: record.id }));
				});
			};
			const handleOpen = (record) => {
				if (record.kind !== "file") return;
				const open = openFileRef.current;
				if (open === void 0) return;
				const target = sessionRef.current;
				if (typeof target !== "string" || target === "") return;
				const originMission = viewRef.current.snapshot?.id;
				const stillHere = () => sessionRef.current === target && viewRef.current.snapshot?.id === originMission;
				(async () => {
					try {
						const result = await open(target, record.ref);
						if (result.ok === false && stillHere()) {
							const base = fill(t("ev.openFailed"), { ref: record.ref });
							showFeedback(result.error !== void 0 && result.error !== "" ? `${base}: ${result.error}` : base);
						}
					} catch (error) {
						if (!stillHere()) return;
						const base = fill(t("ev.openFailed"), { ref: record.ref });
						showFeedback(`${base}: ${errorTextOf(error)}`);
					}
				})();
			};
			const snapshot = state.snapshot;
			const mission = snapshot !== void 0 && snapshot.empty !== true ? snapshot : void 0;
			const announcement = announcementState.text === "" ? "" : `${announcementState.text}${announcementState.seq % 2 === 1 ? "\xA0" : ""}`;
			if (aside) {
				if (mission !== void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionAsideView, {
					snapshot: mission,
					t,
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
			const actions = {
				refresh,
				selectAcc: handleSelectAcc,
				gotoAcc: handleGotoAcc,
				filterAcc: handleFilterAcc,
				clearAccFilter: handleClearAccFilter,
				toggleEvidence: handleToggleEvidence,
				filterEvidence: handleFilterEvidence,
				clearEvidenceFilter: handleClearEvidenceFilter,
				toggleShowAll: handleToggleShowAll,
				clearAcc: handleClearAcc,
				locateLinked: handleLocateLinked,
				clearEvidenceFocus: handleClearEvidenceFocus,
				copy: handleCopy,
				open: handleOpen
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionPanelView, {
				t,
				sessionId,
				phase: state.phase,
				snapshot,
				team: state.team,
				error: state.error,
				selection,
				announcement,
				feedback,
				canOpenFile: props.openFile !== void 0,
				actions,
				scrollRef
			});
		}
		// src/client/dock.tsx
		/**
		* The input-dock mission strip.
		*
		* Registered in `conversation.input.dock` — full-width entries above the composer card,
		* the same place dsh-service-console puts its background-services bar. Shown only while
		* the current conversation has an open mission. v0.10 keeps it to one compact row:
		* status dot + status word + truncated goal + a 20px coverage ring with `x/y` + the
		* "View mission card" button. The strip never opens the sidebar tab by itself; the button
		* (or the caller's other entry points) opens the right-sidebar card directly.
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
		/** Status label and tone for one snapshot; same rules as the sidebar status chip. */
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
		/**
		* Tone for one ring segment: covered → green, uncovered with a warning flag → amber,
		* everything else → neutral. Mirrors the three buckets `coverageOf` returns: covered,
		* attention and empty.
		*/
		function acceptanceTone(item) {
			switch (acceptanceReason(item)) {
				case "covered": return "green";
				case "expired":
				case "selfOnly":
				case "unverifiable": return "amber";
				default: return "neutral";
			}
		}
		/**
		* Render the compact mission strip, or nothing when there is no open mission.
		* @param props - snapshot, translate seat and open action.
		* @returns the strip or null.
		*/
		function MissionDockView({ snapshot, t, onOpen }) {
			if (snapshot === null || !dockVisible(snapshot)) return null;
			const { covered, total, percent, attention, empty } = coverageOf(snapshot);
			const status = statusOf(snapshot);
			const statusColor = toneColor(status.tone);
			const statusText = toneText(status.tone);
			const tones = snapshot.acceptance.map(acceptanceTone);
			const ringLabel = `${t("dock.label")} · ${t(status.key)} · ${t("card.acceptance")} ${covered}/${total} · ${t("ring.attention")} ${attention} · ${t("ring.empty")} ${empty}`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-mission-dock": "",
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
						"data-dsh-mission-dock-coverage": "",
						style: {
							flex: "none",
							display: "inline-flex",
							alignItems: "center",
							gap: 4,
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CoverageRing, {
							tones,
							covered,
							total,
							size: 20,
							label: ringLabel
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							title: `${t("card.acceptance")} ${covered}/${total} · ${percent}%`,
							style: {
								fontFamily: MONO,
								fontSize: 10.5,
								color: COLORS.muted,
								whiteSpace: "nowrap",
								fontVariantNumeric: "tabular-nums"
							},
							children: [
								covered,
								"/",
								total
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						"data-dsh-mission-dock-open": "",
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
		*
		* Reads are sequenced: only the newest read may write state, and a session switch bumps
		* the sequence and drops the previous snapshot, so a slow read from the old session (or
		* an earlier poll) can never resurrect a stale card. A failed refresh keeps the last good
		* snapshot; a closed or empty mission is handled by the view returning null. Polling is
		* skipped while the document is hidden, and the timer is cleared on unmount.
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
			/** Monotonic read sequence: only the latest in-flight read may commit its snapshot. */
			const seqRef = (0, react.useRef)(0);
			const [snapshot, setSnapshot] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				alive.current = true;
				sessionRef.current = sessionId;
				seqRef.current += 1;
				setSnapshot(null);
				if (typeof sessionId !== "string" || sessionId === "") return () => {
					alive.current = false;
				};
				const target = sessionId;
				let inFlight = false;
				const load = async () => {
					if (inFlight) return;
					inFlight = true;
					const seq = ++seqRef.current;
					try {
						const outcome = await snapshotRef.current(target);
						if (!alive.current || sessionRef.current !== target || seq !== seqRef.current) return;
						if (outcome.ok) setSnapshot(outcome.snapshot);
					} catch {} finally {
						inFlight = false;
					}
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
		*    the same panel that hosts Environment / Context), now a compact summary of the
		*    current mission rather than a second full card.
		* 4. a one-row mission strip in the composer dock (`conversation.input.dock`).
		*
		* v0.10 entry convergence: the right-sidebar tab is the single live card. The dock
		* strip, the floating summary and the chat snapshot's "Open current mission card" button
		* all call the same `openFullCard()` helper, which opens the tab first and only falls
		* back to the floating Session panel when `sidebarRight` is genuinely unavailable.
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
		* is the final verdict, so both render the read-only snapshot card with its "Open current
		* mission card" action. The other card tools (`mission_start`, `mission_evidence`,
		* `mission_plan`, `mission_review`) are high-frequency bookkeeping and render the compact
		* one-line summary instead (v0.7).
		*/
		const FULL_CARD_TOOLS = /* @__PURE__ */ new Set(["mission_status", "mission_close"]);
		/**
		* Priority for this plugin's own sidebar cells: the key is its package name, so there
		* is nothing to shadow; 0 is a self-owned cell.
		*/
		const SIDEBAR_PRIORITY = 0;
		/** Stable id of the Mission section in the floating Session panel. */
		const ASIDE_SECTION_ID = "mission-deck";
		/**
		* Resolve the session working directory and optional remote host id from the client
		* `sessions` service. Reads are best-effort and guarded: a missing service, session or
		* projection simply yields undefined and lets the caller report a named failure.
		* @param sessions - the `sessions` service from `ctx.get('sessions')`, if available.
		* @param sessionId - conversation whose evidence is being opened.
		* @returns the working directory and host id when the shell exposes them.
		*/
		function locateCwd(sessions, sessionId) {
			let bound;
			try {
				bound = sessions?.binding?.(sessionId);
			} catch {
				bound = void 0;
			}
			let raw;
			try {
				raw = bound?.session?.projections?.faceOf?.("workingDirectoryHost")?.getSnapshot?.();
			} catch {
				raw = void 0;
			}
			const host = typeof raw === "object" && raw !== null && typeof raw.id === "string" && typeof raw.cwd === "string" ? raw : void 0;
			let listed;
			try {
				const row = sessions?.list?.getSnapshot?.().byId?.[sessionId];
				listed = typeof row?.projectionValues?.workingDirectory === "string" ? row.projectionValues.workingDirectory : row?.cwd;
			} catch {
				listed = void 0;
			}
			let executed;
			try {
				executed = bound?.session?.executionWorkingDirectory?.();
			} catch {
				executed = void 0;
			}
			return {
				cwd: host?.cwd ?? executed ?? listed,
				hostId: host?.id
			};
		}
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
		* false when the section or a usable toggle is absent. v0.10 calls this only as the
		* fallback when `sidebarRight.openTab` is unavailable or refuses.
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
			let face = null;
			let nav = null;
			/**
			* Open the live mission card in the right sidebar.
			*
			* This is the single action behind every entry point: the composer dock, the floating
			* summary's "Open mission card" button and the chat snapshot's "Open current mission
			* card" button. `sidebarRight.openTab(TAB_KIND)` is tried first (synchronously, guarded
			* because a shell without a mounted sidebar can throw); only when that surface is
			* absent or refuses does the old DOM-based floating Session-panel fallback run.
			*/
			const openFullCard = () => {
				const target = nav;
				const openTab = target?.openTab;
				if (target !== null && typeof openTab === "function") try {
					openTab.call(target, TAB_KIND);
					return;
				} catch {}
				try {
					openMissionAside(slots);
				} catch {}
			};
			/**
			* Open one evidence file reference in the right sidebar's file preview.
			*
			* The reference may carry `:line` / `:line:column`; only the line travels in
			* `openResource` params. A relative path needs the session working directory, so the
			* click-time `sessions` read resolves it and the call fails cleanly (`no-cwd`) when the
			* shell exposes none. `sessions` is read on demand and never added to the module's
			* required `inject` deps, so a shell without it still loads the card. Every failure is
			* returned as `{ ok: false, error }` — this function never throws at the click site.
			* @param sessionId - conversation that owns the evidence record.
			* @param ref - evidence reference (file path, optionally with a trailing line).
			* @returns whether the right sidebar accepted the resource open, or a named failure.
			*/
			const openEvidenceFile = async (sessionId, ref) => {
				try {
					if (typeof sessionId !== "string" || sessionId === "") return {
						ok: false,
						error: "no-session"
					};
					const { path, line } = parseFileRef(ref);
					const { cwd, hostId } = locateCwd(ctx.get("sessions"), sessionId);
					if (!isAbsPath(path) && (cwd === void 0 || cwd === "")) return {
						ok: false,
						error: "no-cwd"
					};
					const target = nav;
					const openResource = target?.openResource;
					if (target === null || typeof openResource !== "function") return {
						ok: false,
						error: "no-sidebar"
					};
					openResource.call(target, fileAddressFor(sessionId, cwd, path, hostId), line === void 0 ? void 0 : { params: { line } });
					return { ok: true };
				} catch (error) {
					return {
						ok: false,
						error: String(error?.message ?? error)
					};
				}
			};
			for (const tool of CARD_TOOL_NAMES) try {
				const compact = !FULL_CARD_TOOLS.has(tool);
				const component = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SafeBoundary, {
					fallback: null,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MissionCard, {
						...props,
						t: props.t ?? translate,
						compact,
						...compact ? {} : { onOpenCurrent: openFullCard }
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
							team: (sessionId) => callTeam(face, sessionId),
							openFile: (sessionId, ref) => openEvidenceFile(sessionId, ref)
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
					label: () => translate("aside.title"),
					locale: NS,
					priority: SIDEBAR_PRIORITY,
					inject: () => ({
						snapshot: (sessionId) => callSnapshot(face, sessionId),
						team: async () => ({
							ok: true,
							team: emptyTeamView()
						}),
						openSidebar: openFullCard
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
						openDeck: openFullCard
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
