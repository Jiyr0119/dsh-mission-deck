/**
 * Mission replay: journal events in, one card out.
 *
 * The replay is pure (no clock, no filesystem): the caller supplies the current HEAD and
 * the current time, which makes stale detection and timestamps testable. A mission's
 * status is derived, never stored: it is `delivered` only when every frozen criterion is
 * covered by measured, non-stale evidence.
 *
 * @module @jiyr0119/dsh-mission-deck/host/mission
 */
import type { JournalEvent } from './store';
import { type EvidenceKind, type MissionSnapshot } from '../shared';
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
    /** Last event time. */
    readonly updatedAt: string;
    /** True once a close event was written. */
    readonly closed: boolean;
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
 * Replay journal events into mission state.
 * @param events - parsed journal lines, in write order.
 * @returns the mission, or null when no `mission/started` event exists.
 */
export declare function replay(events: readonly JournalEvent[]): MissionState | null;
/**
 * Project mission state into the card snapshot.
 * @param state - replayed state.
 * @param head - current HEAD sha, or null.
 * @param now - ISO-8601 timestamp used when state has no activity yet.
 * @returns the snapshot both the tool result and the card render.
 */
export declare function snapshotOf(state: MissionState, head: string | null, now: string): MissionSnapshot;
