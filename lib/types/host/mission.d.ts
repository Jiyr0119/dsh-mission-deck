import type { JournalEvent } from './store';
import { type ClosePolicy, type EvidenceKind, type MissionOutcome, type MissionSnapshot, type MissionSummary } from '../shared';
/** One evidence record recovered from the journal. */
export interface EvidenceRecord {
    /** Stable id. */
    readonly id: string;
    /** What kind of proof this is. */
    readonly kind: EvidenceKind;
    /** Command, path, sha or claim. */
    readonly ref: string;
    /** Optional fingerprint the evidence was produced at. */
    readonly tip: string | null;
    /** Optional note. */
    readonly note: string | null;
    /** Acceptance ids this record claims to cover. */
    readonly acceptance: readonly number[];
    /** ISO-8601 write time. */
    readonly at: string;
}
/** Everything a journal says about one mission. */
export interface MissionState {
    /** Mission id. */
    readonly id: string;
    /** Frozen goal. */
    readonly goal: string;
    /** Frozen acceptance texts, index 0 is id 1. */
    readonly acceptance: readonly string[];
    /** Evidence in write order. */
    readonly evidence: readonly EvidenceRecord[];
    /** Creation time. */
    readonly createdAt: string;
    /** Last event time for this mission. */
    readonly updatedAt: string;
    /** True once a close event was written. */
    readonly closed: boolean;
    /** Close time, or null. */
    readonly closedAt: string | null;
    /** How it ended, or null while open. */
    readonly outcome: MissionOutcome | null;
    /** Closing summary, or null. */
    readonly summary: string | null;
    /** Criteria covered at close time, frozen by the close event; null for old logs. */
    readonly closedCovered: number | null;
    /** Total criteria at close time, frozen by the close event; null for old logs. */
    readonly closedTotal: number | null;
    /** Optional plan for this mission, or null. */
    readonly plan: PlanState | null;
    /** Who accepted a delivered close, or null. */
    readonly acceptedBy: 'user' | 'auto' | null;
    /** Mission id this mission was resumed from, or null. */
    readonly resumedFrom: string | null;
    /** Pending or recorded review request. */
    readonly review: {
        readonly reviewerSessionId: string;
        readonly digest: string;
        readonly requestedAt: string;
    } | null;
    /** Latest reviewer verdict. */
    readonly verdict: {
        readonly status: 'pass' | 'object';
        readonly basis: string;
        readonly reason: string | null;
        readonly fix: string | null;
        readonly at: string;
        readonly digest: string;
        readonly reviewerSessionId?: string;
    } | null;
}
/**
 * Stable digest of the evidence and acceptance state a reviewer is judging.
 * @param acceptance - card acceptance rows.
 * @param evidence - card evidence rows.
 * @returns 16-char hex digest.
 */
export declare function digestOfFields(acceptance: readonly {
    readonly id: number;
    readonly covered: boolean;
    readonly expired: boolean;
}[], evidence: readonly {
    readonly id: string;
    readonly ref: string;
    readonly tip: string | null;
    readonly stale: boolean;
    readonly self: boolean;
}[]): string;
/** One plan step. */
export interface PlanStepState {
    /** Step id inside the plan. */
    readonly id: string;
    /** What the step produces. */
    readonly text: string;
}
/** One submitted plan. */
export interface PlanState {
    /** Plan number inside the mission. */
    readonly planId: number;
    /** Steps in order. */
    readonly steps: readonly PlanStepState[];
    /** Quoted basis from the user's goal. */
    readonly basis: string;
    /** recorded = plan only (v0.8); pending / approved / rejected survive for old journals. */
    readonly status: 'pending' | 'recorded' | 'approved' | 'rejected';
    /** ISO-8601 submission time. */
    readonly submittedAt: string;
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
export declare function isStale(tip: string | null, head: string | null): boolean;
/**
 * Replay every mission in write order.
 * @param events - parsed journal lines.
 * @returns missions oldest first; empty when no `mission/started` event exists.
 */
export declare function replayAll(events: readonly JournalEvent[]): MissionState[];
/**
 * Replay the latest mission only.
 * @param events - parsed journal lines.
 * @returns the latest mission (open or closed), or null.
 */
export declare function replay(events: readonly JournalEvent[]): MissionState | null;
/**
 * Project one mission into its history row.
 * @param state - replayed mission state.
 * @param head - current HEAD sha, or null.
 * @returns the summary row. A closed mission reports the coverage frozen by its close
 *   event, so moving HEAD later never rewrites history; old journals without frozen
 *   counts fall back to the current calculation.
 */
export declare function summaryOf(state: MissionState, head: string | null): MissionSummary;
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
export declare function snapshotOf(states: readonly MissionState[], head: string | null, now: string, policy?: ClosePolicy): MissionSnapshot;
