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
import type { JournalEvent } from './store'
import {
  SCHEMA_VERSION,
  type AcceptanceView,
  type EvidenceKind,
  type EvidenceView,
  type MissionSnapshot,
} from '../shared'

/** One evidence record recovered from the journal. */
export interface EvidenceRecord {
  /** Stable id. */
  readonly id: string
  /** What kind of proof this is. */
  readonly kind: EvidenceKind
  /** Command, path, sha or claim. */
  readonly ref: string
  /** Optional fingerprint the evidence was produced at. */
  readonly tip: string | null
  /** Optional note. */
  readonly note: string | null
  /** Acceptance ids this record claims to cover. */
  readonly acceptance: readonly number[]
  /** ISO-8601 write time. */
  readonly at: string
}

/** Everything a journal says about one mission. */
export interface MissionState {
  /** Mission id. */
  readonly id: string
  /** Frozen goal. */
  readonly goal: string
  /** Frozen acceptance texts, index 0 is id 1. */
  readonly acceptance: readonly string[]
  /** Evidence in write order. */
  readonly evidence: readonly EvidenceRecord[]
  /** Creation time. */
  readonly createdAt: string
  /** Last event time. */
  readonly updatedAt: string
  /** True once a close event was written. */
  readonly closed: boolean
}

/** A short git-style sha. */
const SHA = /^[0-9a-f]{7,40}$/iu

/**
 * Whether one evidence record is stale against the current HEAD.
 *
 * Only records that carry a sha-like `tip` can go stale: a file-hash or a command has
 * its own lifecycle, and a `note` has no fingerprint at all.
 * @param tip - the record's fingerprint, if any.
 * @param head - current `git rev-parse --short HEAD`, or null outside a repository.
 * @returns true when the tip is a sha and no longer equals HEAD.
 */
export function isStale(tip: string | null, head: string | null): boolean {
  if (tip === null || head === null) return false
  if (!SHA.test(tip)) return false
  return tip.toLowerCase() !== head.toLowerCase()
}

/**
 * Replay journal events into mission state.
 * @param events - parsed journal lines, in write order.
 * @returns the mission, or null when no `mission/started` event exists.
 */
export function replay(events: readonly JournalEvent[]): MissionState | null {
  let id: string | null = null
  let goal = ''
  let acceptance: string[] = []
  let createdAt = ''
  let updatedAt = ''
  let closed = false
  const evidence: EvidenceRecord[] = []

  for (const event of events) {
    updatedAt = event.at
    if (event.kind === 'mission/started' && id === null) {
      if (typeof event.missionId !== 'string' || typeof event.goal !== 'string') continue
      id = event.missionId
      goal = event.goal
      createdAt = event.at
      const raw = event.acceptance
      acceptance = Array.isArray(raw)
        ? raw.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
        : []
      continue
    }
    if (event.kind === 'mission/evidence' && id !== null) {
      const raw = event.evidence
      if (typeof raw !== 'object' || raw === null) continue
      const record = raw as Record<string, unknown>
      const kind = record.kind
      if (typeof kind !== 'string' || !['test', 'file', 'commit', 'review', 'note'].includes(kind)) continue
      if (typeof record.ref !== 'string' || record.ref.trim() === '') continue
      evidence.push({
        id: typeof record.id === 'string' ? record.id : `e-${evidence.length + 1}`,
        kind: kind as EvidenceKind,
        ref: record.ref,
        tip: typeof record.tip === 'string' && record.tip.trim() !== '' ? record.tip.trim() : null,
        note: typeof record.note === 'string' && record.note.trim() !== '' ? record.note.trim() : null,
        acceptance: Array.isArray(record.acceptance)
          ? record.acceptance.filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
          : [],
        at: event.at,
      })
      continue
    }
    if (event.kind === 'mission/closed' && id !== null) closed = true
  }

  if (id === null) return null
  return { id, goal, acceptance, evidence, createdAt, updatedAt, closed }
}

/**
 * Project mission state into the card snapshot.
 * @param state - replayed state.
 * @param head - current HEAD sha, or null.
 * @param now - ISO-8601 timestamp used when state has no activity yet.
 * @returns the snapshot both the tool result and the card render.
 */
export function snapshotOf(state: MissionState, head: string | null, now: string): MissionSnapshot {
  const evidence: EvidenceView[] = state.evidence.map((record) => ({
    id: record.id,
    kind: record.kind,
    ref: record.ref,
    tip: record.tip,
    note: record.note,
    self: record.kind === 'note',
    stale: isStale(record.tip, head),
    at: record.at,
  }))

  const acceptance: AcceptanceView[] = state.acceptance.map((text, index) => {
    const id = index + 1
    const claims = state.evidence.filter((record) => record.acceptance.includes(id))
    const measured = claims.filter((record) => record.kind !== 'note' && !isStale(record.tip, head))
    const covered = measured.length > 0
    return {
      id,
      text,
      covered,
      evidence: claims.map((record) => record.kind === 'note' ? '自述' : record.ref),
      selfOnly: !covered && claims.length > 0,
    }
  })

  const measured = evidence.filter((record) => !record.self && !record.stale)
  const status: MissionSnapshot['status'] = acceptance.every((item) => item.covered) ? 'delivered' : 'active'

  return {
    v: SCHEMA_VERSION,
    id: state.id,
    goal: state.goal,
    status,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt === '' ? now : state.updatedAt,
    acceptance,
    evidence,
    counts: {
      evidence: evidence.length,
      measured: measured.length,
      self: evidence.filter((record) => record.self).length,
      stale: evidence.filter((record) => record.stale).length,
    },
  }
}
