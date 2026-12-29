/**
 * Mission replay: journal events in, one card out.
 *
 * v0.2 replays every mission in the journal, because a conversation may close one
 * mission and open the next. The chosen card is the open mission, or the latest closed
 * one when nothing is open; earlier closed missions travel as `history`.
 *
 * The replay is pure (no clock, no filesystem): the caller supplies the current HEAD and
 * the current time, which makes stale detection and timestamps testable. A mission's
 * status is derived, never stored: it is `delivered` only when every frozen criterion is
 * covered by measured, non-stale evidence.
 *
 * @module @jiyr0119/dsh-mission-deck/host/mission
 */
import { createHash } from 'node:crypto'
import type { JournalEvent } from './store'
import {
  DEFAULT_CLOSE_POLICY,
  SCHEMA_VERSION,
  type AcceptanceView,
  type ClosePolicy,
  type EvidenceKind,
  type EvidenceView,
  type MissionOutcome,
  type MissionSnapshot,
  type MissionSummary,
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
  /** Last event time for this mission. */
  readonly updatedAt: string
  /** True once a close event was written. */
  readonly closed: boolean
  /** Close time, or null. */
  readonly closedAt: string | null
  /** How it ended, or null while open. */
  readonly outcome: MissionOutcome | null
  /** Closing summary, or null. */
  readonly summary: string | null
  /** Criteria covered at close time, frozen by the close event; null for old logs. */
  readonly closedCovered: number | null
  /** Total criteria at close time, frozen by the close event; null for old logs. */
  readonly closedTotal: number | null
  /** Optional plan for this mission, or null. */
  readonly plan: PlanState | null
  /** Who accepted a delivered close, or null. */
  readonly acceptedBy: 'user' | 'auto' | null
  /** Mission id this mission was resumed from, or null. */
  readonly resumedFrom: string | null
  /** Pending or recorded review request. */
  readonly review: { readonly reviewerSessionId: string; readonly digest: string; readonly requestedAt: string } | null
  /** Latest reviewer verdict. */
  readonly verdict: { readonly status: 'pass' | 'object'; readonly basis: string; readonly reason: string | null; readonly fix: string | null; readonly at: string; readonly digest: string; readonly reviewerSessionId?: string } | null
}

/**
 * Stable digest of the evidence and acceptance state a reviewer is judging.
 * @param acceptance - card acceptance rows.
 * @param evidence - card evidence rows.
 * @returns 16-char hex digest.
 */
export function digestOfFields(
  acceptance: readonly { readonly id: number; readonly covered: boolean; readonly expired: boolean }[],
  evidence: readonly { readonly id: string; readonly ref: string; readonly tip: string | null; readonly stale: boolean; readonly self: boolean }[],
): string {
  return createHash('sha256')
    .update(JSON.stringify({
      acceptance: acceptance.map((item) => [item.id, item.covered, item.expired]),
      evidence: evidence.map((item) => [item.id, item.ref, item.tip, item.stale, item.self]),
    }))
    .digest('hex')
    .slice(0, 16)
}

/** One plan step. */
export interface PlanStepState {
  /** Step id inside the plan. */
  readonly id: string
  /** What the step produces. */
  readonly text: string
}

/** One submitted plan. */
export interface PlanState {
  /** Plan number inside the mission. */
  readonly planId: number
  /** Steps in order. */
  readonly steps: readonly PlanStepState[]
  /** Quoted basis from the user's goal. */
  readonly basis: string
  /** recorded = plan only (v0.8); pending / approved / rejected survive for old journals. */
  readonly status: 'pending' | 'recorded' | 'approved' | 'rejected'
  /** ISO-8601 submission time. */
  readonly submittedAt: string
}

/** A short git-style sha. */
const SHA = /^[0-9a-f]{7,40}$/iu

/** Outcomes accepted from a journal; anything else is ignored. */
const OUTCOMES: readonly string[] = ['delivered', 'partial', 'abandoned']

/** A close-time count from a journal, or null when missing or malformed. */
function frozenCountOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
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
export function isStale(tip: string | null, head: string | null): boolean {
  if (tip === null || head === null) return false
  if (!SHA.test(tip)) return false
  const a = tip.toLowerCase()
  const b = head.toLowerCase()
  // A short sha is a prefix of the full HEAD; comparing exactly would call every
  // abbreviated tip stale. Two tips are equal when either is a prefix of the other.
  return !(b.startsWith(a) || a.startsWith(b))
}

/** Mutable builder used while replaying; frozen into a MissionState at the end. */
interface MissionBuilder {
  id: string
  goal: string
  acceptance: string[]
  evidence: EvidenceRecord[]
  createdAt: string
  updatedAt: string
  closed: boolean
  closedAt: string | null
  outcome: MissionOutcome | null
  summary: string | null
  closedCovered: number | null
  closedTotal: number | null
  plan: PlanState | null
  acceptedBy: 'user' | 'auto' | null
  resumedFrom: string | null
  review: { reviewerSessionId: string; digest: string; requestedAt: string } | null
  verdict: { status: 'pass' | 'object'; basis: string; reason: string | null; fix: string | null; at: string; digest: string; reviewerSessionId?: string } | null
}

/**
 * Replay every mission in write order.
 * @param events - parsed journal lines.
 * @returns missions oldest first; empty when no `mission/started` event exists.
 */
export function replayAll(events: readonly JournalEvent[]): MissionState[] {
  const byId = new Map<string, MissionBuilder>()
  let latestOpen: MissionBuilder | null = null
  let latest: MissionBuilder | null = null

  for (const event of events) {
    if (event.kind === 'mission/started') {
      if (typeof event.missionId !== 'string' || typeof event.goal !== 'string') continue
      if (byId.has(event.missionId)) continue
      const raw = event.acceptance
      const builder: MissionBuilder = {
        id: event.missionId,
        goal: event.goal,
        acceptance: Array.isArray(raw)
          ? raw.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
          : [],
        evidence: [],
        createdAt: event.at,
        updatedAt: event.at,
        closed: false,
        closedAt: null,
        outcome: null,
        summary: null,
        closedCovered: null,
        closedTotal: null,
        plan: null,
        acceptedBy: null,
        resumedFrom: typeof event.resumedFrom === 'string' && event.resumedFrom.trim() !== '' ? event.resumedFrom : null,
        review: null,
        verdict: null,
      }
      byId.set(builder.id, builder)
      latestOpen = builder
      latest = builder
      continue
    }

    // Evidence and close events name their mission; a v0.1 line without the id attaches
    // to the mission that was open when it was written, or to the latest one.
    // A v0.1 event has no missionId and attaches to the mission open at that point.
    // A named event whose mission is unknown (a corrupt or lost start line) is
    // skipped: it must never be counted against, or close, a different mission.
    let target: MissionBuilder | undefined
    if (typeof event.missionId === 'string') {
      target = byId.get(event.missionId)
      if (target === undefined) continue
    } else {
      target = latestOpen ?? latest ?? undefined
    }
    if (target === undefined) continue

    if (event.kind === 'mission/evidence') {
      if (target.closed) continue
      const raw = event.evidence
      if (typeof raw !== 'object' || raw === null) continue
      const record = raw as Record<string, unknown>
      const kind = record.kind
      if (typeof kind !== 'string' || !['test', 'file', 'commit', 'review', 'note'].includes(kind)) continue
      if (typeof record.ref !== 'string' || record.ref.trim() === '') continue
      target.evidence.push({
        id: typeof record.id === 'string' ? record.id : `e-${target.evidence.length + 1}`,
        kind: kind as EvidenceKind,
        ref: record.ref,
        tip: typeof record.tip === 'string' && record.tip.trim() !== '' ? record.tip.trim() : null,
        note: typeof record.note === 'string' && record.note.trim() !== '' ? record.note.trim() : null,
        acceptance: Array.isArray(record.acceptance)
          ? record.acceptance.filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
          : [],
        at: event.at,
      })
      target.updatedAt = event.at
      continue
    }

    if (event.kind === 'mission/plan') {
      if (target.closed) continue
      const planId = event.planId
      const stepsRaw = event.steps
      if (typeof planId !== 'number' || !Number.isInteger(planId) || !Array.isArray(stepsRaw)) continue
      const steps: PlanStepState[] = []
      for (const item of stepsRaw) {
        if (typeof item !== 'object' || item === null) continue
        const step = item as Record<string, unknown>
        if (typeof step.id !== 'string' || typeof step.text !== 'string') continue
        steps.push({ id: step.id, text: step.text })
      }
      if (steps.length === 0 || typeof event.basis !== 'string') continue
      target.plan = {
        planId,
        steps,
        basis: event.basis,
        status: event.recorded === true ? 'recorded' : 'pending',
        submittedAt: event.at,
      }
      target.updatedAt = event.at
      continue
    }

    if (event.kind === 'mission/plan-approved' || event.kind === 'mission/plan-rejected') {
      if (target.closed) continue
      // Compatibility only: v0.8 never writes these, but an old journal may still carry
      // a pending plan decided by /deck approve or /deck reject.
      const plan = target.plan
      if (plan === null || plan.status !== 'pending' || plan.planId !== event.planId) continue
      target.plan = { ...plan, status: event.kind === 'mission/plan-approved' ? 'approved' : 'rejected' }
      target.updatedAt = event.at
      continue
    }

    if (event.kind === 'mission/review-requested') {
      if (target.closed) continue
      if (typeof event.reviewerSessionId !== 'string' || typeof event.digest !== 'string') continue
      target.review = { reviewerSessionId: event.reviewerSessionId, digest: event.digest, requestedAt: event.at }
      // A new round supersedes the previous verdict: until the new reviewer answers,
      // the card must show "requested", not the stale pass/objection from before.
      target.verdict = null
      target.updatedAt = event.at
      continue
    }

    if (event.kind === 'mission/verdict') {
      if (target.closed) continue
      const status = event.verdict === 'pass' || event.verdict === 'object' ? event.verdict : null
      if (status === null || typeof event.basis !== 'string' || typeof event.digest !== 'string') continue
      // A verdict binds to the review request it answers. A superseded reviewer's
      // late verdict (a newer request is recorded, or the journal was rewritten)
      // carries the wrong reviewer id or digest and is ignored instead of
      // overwriting the current round's result.
      if (target.review === null) continue
      if (typeof event.reviewerSessionId !== 'string' || event.reviewerSessionId !== target.review.reviewerSessionId) continue
      if (event.digest !== target.review.digest) continue
      target.verdict = {
        status,
        basis: event.basis,
        reason: typeof event.reason === 'string' && event.reason.trim() !== '' ? event.reason.trim() : null,
        fix: typeof event.fix === 'string' && event.fix.trim() !== '' ? event.fix.trim() : null,
        at: event.at,
        digest: event.digest,
        reviewerSessionId: event.reviewerSessionId,
      }
      target.updatedAt = event.at
      continue
    }

    if (event.kind === 'mission/closed') {
      if (target.closed) continue
      target.closed = true
      target.closedAt = event.at
      target.updatedAt = event.at
      const outcome = event.outcome
      target.outcome = typeof outcome === 'string' && OUTCOMES.includes(outcome) ? (outcome as MissionOutcome) : 'partial'
      target.summary = typeof event.summary === 'string' && event.summary.trim() !== '' ? event.summary.trim() : null
      target.closedCovered = frozenCountOf(event.covered)
      target.closedTotal = frozenCountOf(event.total)
      const acceptedBy = event.acceptedBy
      target.acceptedBy = acceptedBy === 'user' || acceptedBy === 'auto' ? acceptedBy : null
      if (latestOpen === target) latestOpen = null
    }
  }

  return [...byId.values()].map((builder) => ({ ...builder }))
}

/**
 * Replay the latest mission only.
 * @param events - parsed journal lines.
 * @returns the latest mission (open or closed), or null.
 */
export function replay(events: readonly JournalEvent[]): MissionState | null {
  const all = replayAll(events)
  return all.length === 0 ? null : all[all.length - 1]!
}

/** How one evidence record stands against the current HEAD. */
interface EvidenceFlags {
  /** True for `note`: a self-report, not a measured result. */
  readonly self: boolean
  /** True when a sha-like tip no longer matches the known HEAD. */
  readonly stale: boolean
  /** True for measured records that cannot be bound to a known HEAD. */
  readonly unverifiable: boolean
}

/**
 * Classify one evidence record against the current HEAD.
 *
 * A measured record is unverifiable when its tip is missing, is not a sha, or HEAD
 * itself is unknown (non-git directory). Such a record never covers a criterion.
 * @param record - journal evidence record.
 * @param head - current HEAD sha, or null.
 * @returns the flags shown on the card.
 */
function flagsOf(record: EvidenceRecord, head: string | null): EvidenceFlags {
  const self = record.kind === 'note'
  return {
    self,
    stale: !self && isStale(record.tip, head),
    unverifiable: !self && (head === null || record.tip === null || !SHA.test(record.tip)),
  }
}

/**
 * Project one mission's state into its card fields.
 * @param state - replayed mission state.
 * @param head - current HEAD sha, or null.
 * @returns card fields shared by the snapshot and the history summary.
 */
function cardFields(state: MissionState, head: string | null): {
  evidence: EvidenceView[]
  acceptance: AcceptanceView[]
  covered: number
  status: MissionSnapshot['status']
  counts: MissionSnapshot['counts']
} {
  const evidence: EvidenceView[] = state.evidence.map((record) => {
    const flags = flagsOf(record, head)
    return {
      id: record.id,
      kind: record.kind,
      ref: record.ref,
      tip: record.tip,
      note: record.note,
      self: flags.self,
      stale: flags.stale,
      unverifiable: flags.unverifiable,
      acceptance: [...record.acceptance],
      at: record.at,
    }
  })

  const acceptance: AcceptanceView[] = state.acceptance.map((text, index) => {
    const id = index + 1
    const claims = state.evidence.filter((record) => record.acceptance.includes(id))
    const flags = claims.map((record) => flagsOf(record, head))
    const measured = flags.filter((item) => !item.self)
    // Covered means: a measured record whose sha-like tip is bound to the known
    // current HEAD. A stale or unverifiable record never counts.
    const covered = measured.some((item) => !item.stale && !item.unverifiable)
    return {
      id,
      text,
      covered,
      evidence: claims.map((record) => record.kind === 'note' ? '自述' : record.ref),
      selfOnly: !covered && measured.length === 0 && flags.some((item) => item.self),
      expired: !covered && measured.some((item) => item.stale),
      unverifiable: !covered && measured.some((item) => item.unverifiable),
    }
  })

  // "Measured" on the card means fresh, verifiable measured evidence: stale and
  // unverifiable rows are counted separately so the four counts add up to the total.
  const measured = evidence.filter((record) => !record.self && !record.stale && !record.unverifiable)
  const status: MissionSnapshot['status'] = acceptance.every((item) => item.covered) ? 'delivered' : 'active'

  return {
    evidence,
    acceptance,
    covered: acceptance.filter((item) => item.covered).length,
    status,
    counts: {
      evidence: evidence.length,
      measured: measured.length,
      self: evidence.filter((record) => record.self).length,
      stale: evidence.filter((record) => record.stale).length,
      unverifiable: evidence.filter((record) => record.unverifiable).length,
    },
  }
}

/**
 * Project one mission into its history row.
 * @param state - replayed mission state.
 * @param head - current HEAD sha, or null.
 * @returns the summary row. A closed mission reports the coverage frozen by its close
 *   event, so moving HEAD later never rewrites history; old journals without frozen
 *   counts fall back to the current calculation.
 */
export function summaryOf(state: MissionState, head: string | null): MissionSummary {
  const fields = cardFields(state, head)
  // Trust frozen counts only as a consistent pair tied to this mission's acceptance
  // list; a malformed old/tampered close event must not produce "9/2".
  const frozenTotal = state.closed && state.closedTotal !== null && state.closedTotal === state.acceptance.length
    ? state.closedTotal
    : null
  const frozenCovered = frozenTotal !== null
    && state.closedCovered !== null
    && state.closedCovered >= 0
    && state.closedCovered <= frozenTotal
    ? state.closedCovered
    : null
  const total = frozenTotal ?? state.acceptance.length
  const covered = frozenCovered ?? fields.covered
  return {
    id: state.id,
    goal: state.goal,
    outcome: state.outcome,
    closed: state.closed,
    createdAt: state.createdAt,
    closedAt: state.closedAt,
    covered,
    total,
  }
}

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
export function snapshotOf(
  states: readonly MissionState[],
  head: string | null,
  now: string,
  policy: ClosePolicy = DEFAULT_CLOSE_POLICY,
): MissionSnapshot {
  if (states.length === 0) {
    // Callers check emptiness first; this branch exists so the function is total.
    return {
      v: SCHEMA_VERSION,
      empty: true,
      id: '',
      goal: '',
      status: 'active',
      closed: false,
      outcome: null,
      summary: null,
      createdAt: '',
      updatedAt: '',
      acceptance: [],
      evidence: [],
      history: [],
      canClose: false,
      uncovered: [],
      plan: null,
      acceptedBy: null,
      resumedFrom: null,
      review: null,
      closePolicy: policy,
      counts: { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 },
    }
  }
  const active = [...states].reverse().find((state) => !state.closed)
  const chosen = active ?? states[states.length - 1]!
  const fields = cardFields(chosen, head)
  const history = states
    .filter((state) => state.closed && state.id !== chosen.id)
    .map((state) => summaryOf(state, head))
  const digest = digestOfFields(fields.acceptance, fields.evidence)
  const allCovered = fields.acceptance.length > 0 && fields.acceptance.every((item) => item.covered)
  // Mirrors the checks mission_close(delivered) performs, so the card never claims a
  // delivery is ready when a configured check would refuse it. Acceptance by the user
  // always needs the interactive prompt, so it is never "closeable" on the card. A
  // plan is a record only and never blocks close.
  const canClose = !chosen.closed
    && allCovered
    && (policy.review !== 'required' || (chosen.verdict !== null && chosen.verdict.status === 'pass' && chosen.verdict.digest === digest))
    && policy.acceptance !== 'user'

  return {
    v: SCHEMA_VERSION,
    id: chosen.id,
    goal: chosen.goal,
    status: fields.status,
    closed: chosen.closed,
    outcome: chosen.outcome,
    summary: chosen.summary,
    createdAt: chosen.createdAt,
    updatedAt: chosen.updatedAt === '' ? now : chosen.updatedAt,
    acceptance: fields.acceptance,
    evidence: fields.evidence,
    history,
    canClose,
    uncovered: fields.acceptance.filter((item) => !item.covered).map((item) => item.id),
    resumedFrom: chosen.resumedFrom,
    closePolicy: policy,
    review: ((): MissionSnapshot['review'] => {
      if (chosen.verdict !== null) {
        return {
          status: chosen.verdict.status === 'pass' ? 'passed' : 'objected',
          fresh: chosen.verdict.digest === digest,
          reviewer: chosen.verdict.reviewerSessionId ?? chosen.review?.reviewerSessionId ?? null,
          at: chosen.verdict.at,
          reason: chosen.verdict.reason,
          fix: chosen.verdict.fix,
        }
      }
      if (chosen.review !== null) {
        return {
          status: 'requested',
          fresh: chosen.review.digest === digest,
          reviewer: chosen.review.reviewerSessionId,
          at: chosen.review.requestedAt,
          reason: null,
          fix: null,
        }
      }
      return null
    })(),
    plan: chosen.plan === null ? null : {
      planId: chosen.plan.planId,
      steps: chosen.plan.steps,
      basis: chosen.plan.basis,
      status: chosen.plan.status,
    },
    acceptedBy: chosen.closed ? chosen.acceptedBy : null,
    counts: fields.counts,
  }
}
