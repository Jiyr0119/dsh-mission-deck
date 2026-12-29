/**
 * Values and wire types shared by both halves. This module must stay dependency-free:
 * the client half is bundled for the browser, and the bundle-purity plugin rejects
 * platform imports other than the loader externals.
 */
/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
export declare const PACKAGE_NAME = "@jiyr0119/dsh-mission-deck";
/** Slash-command name (`/deck`), without the leading slash. */
export declare const COMMAND_NAME = "deck";
/** Right-sidebar tab kind handed to `sidebarRight.openTab`. */
export declare const TAB_KIND = "mission-deck";
/** Typert Remote namespace of the Host panel service. */
export declare const MISSION_NAMESPACE = "jiyr0119MissionDeck";
/**
 * Journal schema version. v0.2 added close events and multi-mission payloads under the
 * same version because every new field is optional for a v0.1 reader; a v0.1 journal is
 * still a valid v0.2 journal.
 */
export declare const SCHEMA_VERSION: 1;
/** Longest accepted mission goal, in UTF-16 code units. */
export declare const GOAL_MAX = 2000;
/** Most acceptance criteria one mission may freeze. */
export declare const ACCEPTANCE_MAX = 12;
/** Longest accepted evidence reference (a command, path, sha or short phrase). */
export declare const EVIDENCE_REF_MAX = 400;
/** Longest accepted free-text note attached to an evidence record. */
export declare const NOTE_MAX = 800;
/** Longest accepted closing summary. */
export declare const SUMMARY_MAX = 800;
/** Evidence kinds the Host accepts. `note` is a self-report and never counts as proof. */
export declare const EVIDENCE_KINDS: readonly ["test", "file", "commit", "review", "note"];
/** How a mission was closed. `delivered` is only accepted when every criterion is covered. */
export declare const OUTCOMES: readonly ["delivered", "partial", "abandoned"];
/** Tools whose result the chat card replaces. */
export declare const CARD_TOOL_NAMES: readonly ["mission_start", "mission_evidence", "mission_status", "mission_close", "mission_plan", "mission_review"];
/** One accepted evidence kind. */
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
/** How a mission ended. */
export type MissionOutcome = (typeof OUTCOMES)[number];
/** One acceptance criterion as it appears on the card. */
export interface AcceptanceView {
    /** Stable 1-based index inside the mission. */
    readonly id: number;
    /** Frozen text; the model cannot edit it after `mission_start`. */
    readonly text: string;
    /** Whether at least one measured, non-stale evidence record covers it. */
    readonly covered: boolean;
    /** References of every evidence record that claims this criterion. */
    readonly evidence: readonly string[];
    /** True when the only coverage is a self-report (`note`). */
    readonly selfOnly: boolean;
    /** True when measured evidence exists but every piece of it is stale. */
    readonly expired: boolean;
    /** True when measured evidence exists but lacks a verifiable fingerprint (or HEAD is unknown). */
    readonly unverifiable: boolean;
}
/** One evidence record as it appears on the card. */
export interface EvidenceView {
    /** Stable id, `e-` prefixed. */
    readonly id: string;
    /** What kind of proof this is. */
    readonly kind: EvidenceKind;
    /** The command, path, sha or claim. */
    readonly ref: string;
    /** Optional commit/file fingerprint this evidence was produced at. */
    readonly tip: string | null;
    /** Optional note carried by a `note` record (or an explanation for any kind). */
    readonly note: string | null;
    /** True for `note`: a claim by the model, not a measured result. */
    readonly self: boolean;
    /** True when `tip` no longer matches the current HEAD. */
    readonly stale: boolean;
    /** True for measured kinds with no verifiable commit tip (or unknown HEAD); never covers. */
    readonly unverifiable: boolean;
    /** Acceptance ids this record claims to cover; omitted on snapshots written before v0.10. */
    readonly acceptance?: readonly number[];
    /** ISO-8601 time the record was written. */
    readonly at: string;
}
/** One step of an optional plan. */
export interface PlanStepView {
    /** Stable id inside the plan (`s1`, `s2`, ...). */
    readonly id: string;
    /** What this step produces. */
    readonly text: string;
}
/** Optional plan for an open mission. */
export interface PlanView {
    /** Incrementing plan number inside the mission. */
    readonly planId: number;
    /** Steps in order. */
    readonly steps: readonly PlanStepView[];
    /** The part of the goal this plan serves, quoted from the user's words. */
    readonly basis: string;
    /**
     * `recorded` is the only status v0.8 writes: a plan is a record, not a gate.
     * `pending` / `approved` / `rejected` are kept for reading old journals.
     */
    readonly status: 'pending' | 'approved' | 'rejected' | 'recorded';
}
/** Reviewer state shown on the card. */
export interface ReviewView {
    /** requested = waiting; passed = fresh pass; objected = fresh objection. */
    readonly status: 'requested' | 'passed' | 'objected';
    /** True when the verdict (or request) matches the current evidence digest. */
    readonly fresh: boolean;
    /** Reviewer session id, when known. */
    readonly reviewer: string | null;
    /** ISO-8601 time of the verdict or the request. */
    readonly at: string;
    /** Objection reason, if any. */
    readonly reason: string | null;
    /** Suggested fix, if any. */
    readonly fix: string | null;
}
/** One past mission, as listed in the card's history footer. */
export interface MissionSummary {
    /** Mission id. */
    readonly id: string;
    /** Frozen goal. */
    readonly goal: string;
    /** Closed outcome, or null while open. */
    readonly outcome: MissionOutcome | null;
    /** Whether the mission was closed. */
    readonly closed: boolean;
    /** ISO-8601 creation time. */
    readonly createdAt: string;
    /** ISO-8601 close time, or null. */
    readonly closedAt: string | null;
    /** Criteria covered by fresh measured evidence. */
    readonly covered: number;
    /** Total criteria. */
    readonly total: number;
}
/** One mission as the Host returns it to a tool result and the card renders it. */
export interface MissionSnapshot {
    /** Journal schema version. */
    readonly v: typeof SCHEMA_VERSION;
    /** True when this conversation has no mission at all. */
    readonly empty?: true;
    /** Mission id, `m-` prefixed. */
    readonly id: string;
    /** The user's own words, frozen at start. */
    readonly goal: string;
    /** `delivered` once every criterion is covered by fresh measured evidence. */
    readonly status: 'active' | 'delivered';
    /** Whether the mission was closed (and therefore cannot take more evidence). */
    readonly closed: boolean;
    /** How it ended; null while open. */
    readonly outcome: MissionOutcome | null;
    /** Close summary, or null. */
    readonly summary: string | null;
    /** ISO-8601 creation time. */
    readonly createdAt: string;
    /** ISO-8601 time of the last journal entry. */
    readonly updatedAt: string;
    /** Frozen acceptance criteria with their coverage. */
    readonly acceptance: readonly AcceptanceView[];
    /** Evidence records, oldest first. */
    readonly evidence: readonly EvidenceView[];
    /** Closed missions before this one, oldest first. */
    readonly history: readonly MissionSummary[];
    /**
     * True when `mission_close(delivered)` would succeed without further human action:
     * coverage is complete and the configured checks are satisfied. With `acceptance:
     * user` this is always false because the user still has to confirm at close time.
     */
    readonly canClose: boolean;
    /** Acceptance ids still lacking fresh measured evidence. */
    readonly uncovered: readonly number[];
    /** Current plan, or null when none was submitted. */
    readonly plan: PlanView | null;
    /** Who accepted a delivered close: user or auto; null while open. */
    readonly acceptedBy: 'user' | 'auto' | null;
    /** Mission id this mission was resumed from, or null. */
    readonly resumedFrom: string | null;
    /** Reviewer state, or null when no review was requested. */
    readonly review: ReviewView | null;
    /**
     * Close checks in effect when this snapshot was produced. Additive in v0.10; absent
     * on older snapshots, where the UI falls back to the default policy. The sidebar's
     * next step uses it to know whether a review actually blocks closing.
     */
    readonly closePolicy?: ClosePolicy;
    /** Counts shown in the card footer and used by tests. */
    readonly counts: {
        readonly evidence: number;
        readonly measured: number;
        readonly self: number;
        readonly stale: number;
        readonly unverifiable: number;
    };
}
/** Close checks in effect when a snapshot is rendered. */
export interface ClosePolicy {
    /** `user` asks the user to accept a delivered close (acceptance: user). */
    readonly acceptance: 'auto' | 'user';
    /** `required` requires a fresh pass verdict for delivered (review: required). */
    readonly review: 'off' | 'required';
}
/** Default policy: automatic acceptance, no reviewer requirement. */
export declare const DEFAULT_CLOSE_POLICY: ClosePolicy;
/**
 * Allocate a mission id.
 * @param at - millisecond clock used in the readable prefix.
 * @returns `m-<clock36>-<2 random chars>`.
 */
export declare function newMissionId(at?: number): string;
/** A snapshot of an empty conversation: no mission was ever started here. */
export declare function emptySnapshot(): MissionSnapshot;
/** The JSON string a tool returns; the card parses the same text. */
export declare function encodeSnapshot(snapshot: MissionSnapshot): string;
/**
 * Parse a snapshot a tool returned.
 * @param text - tool result text.
 * @returns the snapshot, or null when the text is not one.
 */
export declare function parseSnapshot(text: string): MissionSnapshot | null;
/** Human label for one outcome or open state. */
/** Human label for the card state, shared by the text card, the list and tests. */
export declare function outcomeLabel(snapshot: MissionSnapshot): string;
/** Text card used by `/deck status` and by hosts without the client card. */
export declare function formatCard(snapshot: MissionSnapshot): string;
/**
 * Markdown export of one mission card, suitable for a PR body or a handoff note.
 * @param snapshot - the card snapshot.
 * @returns a self-contained Markdown document.
 */
export declare function formatMarkdown(snapshot: MissionSnapshot): string;
/** One member of a swarm board, as the panel shows it. */
export interface SwarmMemberView {
    /** Board name. */
    readonly name: string;
    /** worker | verifier | monitor | auditor. */
    readonly role: string;
    /** running | waiting | killed. */
    readonly state: string;
}
/** Read-only view of a running or closed swarm for this conversation. */
export interface SwarmView {
    /** Swarm title. */
    readonly title: string;
    /** Whether the swarm was stopped. */
    readonly closed: boolean;
    /** work | survey, when recorded. */
    readonly mode: string | null;
    /** Members in board order. */
    readonly members: readonly SwarmMemberView[];
    /** Number of posts kept on the board. */
    readonly postCount: number;
    /** Latest post excerpt, or null. */
    readonly latest: {
        readonly from: string;
        readonly text: string;
        readonly at: string;
    } | null;
}
/** One Tower mission as the panel shows it. */
export interface TowerMissionView {
    /** Mission id. */
    readonly id: string;
    /** Mission title. */
    readonly title: string;
    /** build | survey | artifact. */
    readonly kind: string;
    /** planned | active | completed | blocked | paused | merged | abandoned. */
    readonly status: string;
    /** Tasks not finished. */
    readonly openTasks: number;
    /** Total tasks. */
    readonly totalTasks: number;
    /** Latest review summary for this mission, or null. */
    readonly review: {
        readonly status: string;
        readonly verdict: string | null;
        readonly round: number;
    } | null;
}
/** Read-only view of the dsh-tower state in this repository. */
export interface TowerView {
    /** Missions, most recently updated first. */
    readonly missions: readonly TowerMissionView[];
}
/** One subagent session under the current conversation, as listed from the parent catalog. */
export interface SubagentView {
    /** Durable child session id (stable across activations). */
    readonly id: string;
    /** Creation label / task title; falls back to the catalog name or id. */
    readonly label: string;
    /** `one-shot`, `continuable`, or another provider mode. */
    readonly mode: string;
    /** Whether the catalog listing observed a resident child session right now. */
    readonly activity: 'running' | 'inactive';
    /** Edge distance from the calling conversation; direct children are 1. */
    readonly depth: number;
    /** Direct parent session id. */
    readonly parentId: string;
    /** Slash-separated name path from the root, when recorded. */
    readonly path: string | null;
}
/** Context budget for the conversation. */
export interface ContextBudgetView {
    /** Tokens currently counted as used. */
    readonly used: number;
    /** Model context window. */
    readonly window: number;
    /** Rounded percentage, 0-100. */
    readonly pct: number;
}
/** Everything the panel shows beside the mission card. */
export interface TeamView {
    /** Wire version. */
    readonly v: 1;
    /** ISO-8601 read time. */
    readonly readAt: string;
    /** Swarm board for this conversation, or null when absent. */
    readonly swarm: SwarmView | null;
    /** Tower state for this repository, or null when absent. */
    readonly tower: TowerView | null;
    /** Context budget, or null when unavailable. */
    readonly context: ContextBudgetView | null;
    /** Child subagent sessions for this conversation, or null when unavailable. */
    readonly subagents: readonly SubagentView[] | null;
}
/** An empty team view: no adapter found anything. */
export declare function emptyTeamView(): TeamView;
/**
 * Parse a team snapshot the Host returned.
 * @param text - JSON text.
 * @returns the view, or null when it is not one.
 */
export declare function parseTeamView(text: string): TeamView | null;
