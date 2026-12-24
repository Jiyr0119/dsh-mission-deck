/**
 * Cross-session card archive (v0.5).
 *
 * A closed mission writes two things under `<journal dir>/cards/`:
 * - `<missionId>.md` — the Markdown card (`formatMarkdown`), for humans and handoff;
 * - `index.json` — a bounded newest-first list of `CardEntry` rows, for `/deck cards`
 *   and `/deck resume`.
 *
 * Both live next to the journal with the same permissions (`0700` dir, `0600` file) and
 * are written atomically (`tmp + rename`). Archive failures never fail a tool call: the
 * caller logs them, and the journal stays the record of truth.
 *
 * @module @jiyr0119/dsh-mission-deck/host/archive
 */
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { MissionStore } from './store'

/** A plan carried with an archived card so a resumed mission keeps its plan. */
export interface ArchivedPlan {
  /** Ordered steps; every id and text is a string. */
  readonly steps: readonly { readonly id: string; readonly text: string }[]
  /** The part of the goal the plan serves, quoted verbatim. */
  readonly basis: string
}

/** One archived card row. */
export interface CardEntry {
  /** Mission id. */
  readonly id: string
  /** Frozen goal. */
  readonly goal: string
  /** Frozen acceptance criteria, for resume. */
  readonly acceptance: readonly string[]
  /** Closed outcome. */
  readonly outcome: string | null
  /** Closing summary. */
  readonly summary: string | null
  /** ISO-8601 close time. */
  readonly closedAt: string
  /** Working directory of the session that closed it, or null. */
  readonly cwd: string | null
  /** Session that closed it. */
  readonly sessionId: string
  /** Criteria covered at close. */
  readonly covered: number
  /** Total criteria. */
  readonly total: number
  /** Mission id this one was resumed from, or null. */
  readonly resumedFrom: string | null
  /** Plan recorded at close time; null when the mission had none (or for old rows). */
  readonly plan?: ArchivedPlan | null
}

/** Most cards the index keeps. */
export const CARD_INDEX_LIMIT = 100

/** In-process serialization for index updates, keyed by directory. */
const LOCKS = new Map<string, Promise<unknown>>()

function withLock<T>(key: string, run: () => Promise<T>): Promise<T> {
  const previous = LOCKS.get(key) ?? Promise.resolve()
  const next = previous.then(run, run)
  LOCKS.set(key, next.catch(() => undefined))
  return next
}

/** Directory holding archived cards. */
export function cardsDir(store: MissionStore): string {
  return join(store.dir, 'cards')
}

/** Path of the archive index. */
export function cardsIndexFile(store: MissionStore): string {
  return join(cardsDir(store), 'index.json')
}

/** Write one file atomically with mode 0600. */
async function atomicWrite(file: string, text: string): Promise<void> {
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(tmp, text, { mode: 0o600 })
  await chmod(tmp, 0o600).catch(() => undefined)
  await rename(tmp, file)
}

/** Coerce one untrusted plan row into an ArchivedPlan, or null when malformed. */
function toPlan(value: unknown): ArchivedPlan | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const row = value as Record<string, unknown>
  if (!Array.isArray(row.steps) || row.steps.length === 0 || typeof row.basis !== 'string' || row.basis.trim() === '') return null
  const steps: { id: string; text: string }[] = []
  for (const item of row.steps) {
    if (typeof item !== 'object' || item === null) return null
    const step = item as Record<string, unknown>
    if (typeof step.id !== 'string' || typeof step.text !== 'string' || step.id.trim() === '' || step.text.trim() === '') return null
    steps.push({ id: step.id, text: step.text })
  }
  return { steps, basis: row.basis }
}

/** Coerce one untrusted row into a CardEntry, or null. */
function toEntry(value: unknown): CardEntry | null {
  if (typeof value !== 'object' || value === null) return null
  const row = value as Record<string, unknown>
  if (typeof row.id !== 'string' || typeof row.goal !== 'string' || !Array.isArray(row.acceptance)) return null
  return {
    id: row.id,
    goal: row.goal,
    acceptance: row.acceptance.filter((item): item is string => typeof item === 'string'),
    outcome: typeof row.outcome === 'string' ? row.outcome : null,
    summary: typeof row.summary === 'string' ? row.summary : null,
    closedAt: typeof row.closedAt === 'string' ? row.closedAt : '',
    cwd: typeof row.cwd === 'string' ? row.cwd : null,
    sessionId: typeof row.sessionId === 'string' ? row.sessionId : '',
    covered: typeof row.covered === 'number' ? row.covered : 0,
    total: typeof row.total === 'number' ? row.total : row.acceptance.length,
    resumedFrom: typeof row.resumedFrom === 'string' ? row.resumedFrom : null,
    plan: toPlan(row.plan),
  }
}

/**
 * Read the archive index; a missing or corrupt index is an empty archive.
 * @param store - journal store whose directory holds `cards/`.
 * @returns archived cards, newest first.
 */
export async function readCards(store: MissionStore): Promise<CardEntry[]> {
  try {
    const raw: unknown = JSON.parse(await readFile(cardsIndexFile(store), 'utf8'))
    if (!Array.isArray(raw)) return []
    const cards: CardEntry[] = []
    for (const item of raw) {
      const entry = toEntry(item)
      if (entry !== null) cards.push(entry)
    }
    return cards
  } catch {
    return []
  }
}

/**
 * Archive one card: write its Markdown file and prepend its row to the index.
 * @param store - journal store.
 * @param entry - index row.
 * @param markdown - Markdown card text.
 */
export async function writeCard(store: MissionStore, entry: CardEntry, markdown: string): Promise<void> {
  const dir = cardsDir(store)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700).catch(() => undefined)
  await withLock(dir, async () => {
    const safeId = entry.id.replace(/[^A-Za-z0-9._-]/gu, '_')
    if (safeId !== '') await atomicWrite(join(dir, `${safeId}.md`), markdown)
    const cards = await readCards(store)
    const next = [entry, ...cards.filter((card) => card.id !== entry.id)].slice(0, CARD_INDEX_LIMIT)
    await atomicWrite(cardsIndexFile(store), `${JSON.stringify(next, null, 2)}\n`)
  })
}

/**
 * Find an archived card by id, or the newest one with `last`.
 * @param store - journal store.
 * @param ref - mission id or `last`.
 * @param cwd - current working directory; `last` prefers a card from the same directory.
 * @returns the entry, or null.
 */
export async function findCard(store: MissionStore, ref: string, cwd: string | null = null): Promise<CardEntry | null> {
  const cards = await readCards(store)
  if (ref === '' || ref === 'last') {
    if (cwd !== null) {
      const same = cards.find((card) => card.cwd === cwd)
      if (same !== undefined) return same
    }
    return cards[0] ?? null
  }
  return cards.find((card) => card.id === ref) ?? null
}
