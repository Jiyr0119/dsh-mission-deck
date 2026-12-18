/**
 * Values and wire types shared by both halves. This module must stay dependency-free:
 * the client half is bundled for the browser, and the bundle-purity plugin rejects
 * platform imports other than the loader externals.
 */
/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
export declare const PACKAGE_NAME = "@jiyr0119/dsh-mission-deck";
/** Slash-command name (`/deck`), without the leading slash. */
export declare const COMMAND_NAME = "deck";
/** Journal schema version written into every line and snapshot. */
export declare const SCHEMA_VERSION: 1;
/** Longest accepted mission goal, in UTF-16 code units. */
export declare const GOAL_MAX = 2000;
/** Most acceptance criteria one mission may freeze. */
export declare const ACCEPTANCE_MAX = 12;
/** Longest accepted evidence reference (a command, path, sha or short phrase). */
export declare const EVIDENCE_REF_MAX = 400;
/** Longest accepted free-text note attached to an evidence record. */
export declare const NOTE_MAX = 800;
/** Evidence kinds the Host accepts. `note` is a self-report and never counts as proof. */
export declare const EVIDENCE_KINDS: readonly ["test", "file", "commit", "review", "note"];
/** Tools whose result the chat card replaces. */
export declare const CARD_TOOL_NAMES: readonly ["mission_start", "mission_evidence", "mission_status"];
/** One accepted evidence kind. */
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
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
    /** ISO-8601 time the record was written. */
    readonly at: string;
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
    /** `active` until every criterion is covered by measured evidence. */
    readonly status: 'active' | 'delivered';
    /** ISO-8601 creation time. */
    readonly createdAt: string;
    /** ISO-8601 time of the last journal entry. */
    readonly updatedAt: string;
    /** Frozen acceptance criteria with their coverage. */
    readonly acceptance: readonly AcceptanceView[];
    /** Evidence records, oldest first. */
    readonly evidence: readonly EvidenceView[];
    /** Counts shown in the card footer and used by tests. */
    readonly counts: {
        readonly evidence: number;
        readonly measured: number;
        readonly self: number;
        readonly stale: number;
    };
}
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
/** Text card used by `/deck status` and by hosts without the client card. */
export declare function formatCard(snapshot: MissionSnapshot): string;
