/**
 * In-process serialization per file-like key.
 *
 * Tools and the `/deck` command both do read-modify-append on the same journal, so
 * they must share one lock table. Process-local only: two Host processes butting the
 * same profile are still unsynchronized (a known boundary, not a regression).
 *
 * @module @jiyr0119/dsh-mission-deck/host/lock
 */
/**
 * Run one operation after every earlier operation for the same key has settled.
 * @param key - absolute path or another stable identifier.
 * @param run - the critical section.
 * @returns the operation's result.
 */
export declare function withLock<T>(key: string, run: () => Promise<T>): Promise<T>;
