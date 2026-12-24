import type { MissionStore } from './store';
/** A plan carried with an archived card so a resumed mission keeps its plan. */
export interface ArchivedPlan {
    /** Ordered steps; every id and text is a string. */
    readonly steps: readonly {
        readonly id: string;
        readonly text: string;
    }[];
    /** The part of the goal the plan serves, quoted verbatim. */
    readonly basis: string;
}
/** One archived card row. */
export interface CardEntry {
    /** Mission id. */
    readonly id: string;
    /** Frozen goal. */
    readonly goal: string;
    /** Frozen acceptance criteria, for resume. */
    readonly acceptance: readonly string[];
    /** Closed outcome. */
    readonly outcome: string | null;
    /** Closing summary. */
    readonly summary: string | null;
    /** ISO-8601 close time. */
    readonly closedAt: string;
    /** Working directory of the session that closed it, or null. */
    readonly cwd: string | null;
    /** Session that closed it. */
    readonly sessionId: string;
    /** Criteria covered at close. */
    readonly covered: number;
    /** Total criteria. */
    readonly total: number;
    /** Mission id this one was resumed from, or null. */
    readonly resumedFrom: string | null;
    /** Plan recorded at close time; null when the mission had none (or for old rows). */
    readonly plan?: ArchivedPlan | null;
}
/** Most cards the index keeps. */
export declare const CARD_INDEX_LIMIT = 100;
/** Directory holding archived cards. */
export declare function cardsDir(store: MissionStore): string;
/** Path of the archive index. */
export declare function cardsIndexFile(store: MissionStore): string;
/**
 * Read the archive index; a missing or corrupt index is an empty archive.
 * @param store - journal store whose directory holds `cards/`.
 * @returns archived cards, newest first.
 */
export declare function readCards(store: MissionStore): Promise<CardEntry[]>;
/**
 * Archive one card: write its Markdown file and prepend its row to the index.
 * @param store - journal store.
 * @param entry - index row.
 * @param markdown - Markdown card text.
 */
export declare function writeCard(store: MissionStore, entry: CardEntry, markdown: string): Promise<void>;
/**
 * Find an archived card by id, or the newest one with `last`.
 * @param store - journal store.
 * @param ref - mission id or `last`.
 * @param cwd - current working directory; `last` prefers a card from the same directory.
 * @returns the entry, or null.
 */
export declare function findCard(store: MissionStore, ref: string, cwd?: string | null): Promise<CardEntry | null>;
