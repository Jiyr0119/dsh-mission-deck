/** One journal line. Later versions may add fields; readers must ignore unknown keys. */
export interface JournalEvent {
    /** Schema version; a line with another version is ignored. */
    readonly v: 1;
    /** ISO-8601 write time. */
    readonly at: string;
    /** Event name: `mission/started`, `mission/evidence`, `mission/closed`. */
    readonly kind: string;
    /** Additional per-event fields. */
    readonly [field: string]: unknown;
}
/** Outcome of reading a journal: events plus how many lines were unreadable. */
export interface JournalRead {
    readonly events: readonly JournalEvent[];
    /** Lines that were not valid JSON or not a schema-v1 event. */
    readonly corrupt: number;
}
/** Directory used when the plugin setting is empty. */
export declare function defaultJournalDir(): string;
/**
 * Sanitize a session id into a file name.
 *
 * Session ids are opaque strings; only `[A-Za-z0-9._-]` survives, and a value that
 * would collapse to nothing becomes `anonymous`, so a crafted id can never escape the
 * journal directory.
 * @param sessionId - the calling session id.
 * @returns a safe file stem.
 */
export declare function journalStem(sessionId: string): string;
/** Append-only journal for one profile. */
export declare class MissionStore {
    /** Absolute journal directory. */
    readonly dir: string;
    /**
     * @param dir - absolute journal directory; defaults to {@link defaultJournalDir}.
     */
    constructor(dir?: string);
    /**
     * Absolute path of one conversation's journal.
     * @param sessionId - calling session id.
     * @returns `<dir>/<stem>.jsonl`.
     */
    fileFor(sessionId: string): string;
    /**
     * Append one event. The write is a single `append` on a file opened `0600`, so two
     * processes appending short lines cannot interleave inside one line.
     * @param sessionId - calling session id.
     * @param event - complete event with `v`, `at` and `kind` already set.
     */
    append(sessionId: string, event: JournalEvent): Promise<void>;
    /**
     * Read one journal. A missing file is an empty journal, not an error.
     * @param sessionId - calling session id.
     * @returns parsed events in write order plus the corrupt-line count.
     */
    read(sessionId: string): Promise<JournalRead>;
}
