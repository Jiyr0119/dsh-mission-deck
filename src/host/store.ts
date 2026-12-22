/**
 * The mission journal.
 *
 * One append-only JSONL file per conversation root, under
 * `<DSH_HOME>/mission-deck/<sanitized-session-id>.jsonl`. It is a cache in the strict
 * sense: the authoritative record of what happened is the session log (every tool call
 * is persisted there), so a lost or corrupt line degrades the card, never the session.
 *
 * Files are created `0600` and the directory `0700`, because goals and evidence
 * references are user text: another local process must not be able to read them by
 * default.
 *
 * @module @jiyr0119/dsh-mission-deck/host/store
 */
import { createHash } from 'node:crypto'
import { chmod, mkdir, open, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** One journal line. Later versions may add fields; readers must ignore unknown keys. */
export interface JournalEvent {
  /** Schema version; a line with another version is ignored. */
  readonly v: 1
  /** ISO-8601 write time. */
  readonly at: string
  /** Event name: `mission/started`, `mission/evidence`, `mission/closed`. */
  readonly kind: string
  /** Additional per-event fields. */
  readonly [field: string]: unknown
}

/** Outcome of reading a journal: events plus how many lines were unreadable. */
export interface JournalRead {
  readonly events: readonly JournalEvent[]
  /** Lines that were not valid JSON or not a schema-v1 event. */
  readonly corrupt: number
}

/** Directory used when the plugin setting is empty. */
export function defaultJournalDir(): string {
  const home = process.env.DSH_HOME
  const root = typeof home === 'string' && home.trim() !== '' ? home : join(homedir(), '.dsh')
  return join(root, 'mission-deck')
}

/**
 * Sanitize a session id into a file name.
 *
 * Session ids are opaque strings; only `[A-Za-z0-9._-]` survives, and a value that
 * would collapse to nothing becomes `anonymous`, so a crafted id can never escape the
 * journal directory.
 * @param sessionId - the calling session id.
 * @returns a safe file stem.
 */
export function journalStem(sessionId: string): string {
  const safe = sessionId.replace(/[^A-Za-z0-9._-]/gu, '_').slice(0, 80)
  const digest = createHash('sha256').update(sessionId).digest('hex').slice(0, 12)
  return `${safe === '' ? 'anonymous' : safe}-${digest}`
}

/** Append-only journal for one profile. */
export class MissionStore {
  /** Absolute journal directory. */
  readonly dir: string

  /**
   * @param dir - absolute journal directory; defaults to {@link defaultJournalDir}.
   */
  constructor(dir: string = defaultJournalDir()) {
    this.dir = dir
  }

  /**
   * Absolute path of one conversation's journal.
   * @param sessionId - calling session id.
   * @returns `<dir>/<stem>.jsonl`.
   */
  fileFor(sessionId: string): string {
    return join(this.dir, `${journalStem(sessionId)}.jsonl`)
  }

  /**
   * Append one event. The write is a single `append` on a file opened `0600`, so two
   * processes appending short lines cannot interleave inside one line.
   * @param sessionId - calling session id.
   * @param event - complete event with `v`, `at` and `kind` already set.
   */
  async append(sessionId: string, event: JournalEvent): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    // mode on open only applies to a new file: tighten an existing one too, so a
    // journal created by an older build or with a loose umask does not stay readable.
    try {
      await chmod(this.dir, 0o700)
    } catch {
      /* not owned by this user: the write below still fails loudly if unusable */
    }
    const handle = await open(this.fileFor(sessionId), 'a', 0o600)
    try {
      await handle.chmod(0o600)
      await handle.appendFile(`${JSON.stringify(event)}\n`, 'utf8')
    } finally {
      await handle.close()
    }
  }

  /**
   * Read one journal. A missing file is an empty journal, not an error.
   * @param sessionId - calling session id.
   * @returns parsed events in write order plus the corrupt-line count.
   */
  async read(sessionId: string): Promise<JournalRead> {
    let text: string
    try {
      text = await readFile(this.fileFor(sessionId), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { events: [], corrupt: 0 }
      throw error
    }
    const events: JournalEvent[] = []
    let corrupt = 0
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (trimmed === '') continue
      try {
        const value: unknown = JSON.parse(trimmed)
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          corrupt += 1
          continue
        }
        const record = value as Record<string, unknown>
        if (record.v !== 1 || typeof record.kind !== 'string' || typeof record.at !== 'string') {
          corrupt += 1
          continue
        }
        events.push(record as unknown as JournalEvent)
      } catch {
        corrupt += 1
      }
    }
    return { events, corrupt }
  }
}
