import { describe, expect, it } from 'vitest'
import {
  acceptanceReason,
  coverageOf,
  evidenceListOf,
  evidenceStatus,
  filterAcceptance,
  filterEvidence,
  nextStepOf,
  reconcileSelection,
} from '../src/client/derived'
import type { EvidenceFilter, SelectionState } from '../src/client/derived'
import { emptySnapshot } from '../src/shared'
import type { AcceptanceView, EvidenceView, MissionSnapshot, ReviewView } from '../src/shared'

function makeAcceptance(id: number, overrides: Partial<AcceptanceView> = {}): AcceptanceView {
  return {
    id,
    text: `验收 ${id}`,
    covered: false,
    evidence: [],
    selfOnly: false,
    expired: false,
    unverifiable: false,
    ...overrides,
  }
}

function makeEvidence(overrides: Partial<EvidenceView> = {}): EvidenceView {
  return {
    id: 'e-1',
    kind: 'test',
    ref: 'pnpm test',
    tip: 'abc1234',
    note: null,
    self: false,
    stale: false,
    unverifiable: false,
    acceptance: [],
    at: '2026-12-29T10:00:00.000Z',
    ...overrides,
  }
}

/** An evidence record from a pre-v0.10 snapshot: the `acceptance` key is absent. */
function legacyEvidence(overrides: Partial<EvidenceView> = {}): EvidenceView {
  return {
    id: 'e-legacy',
    kind: 'test',
    ref: 'pnpm test',
    tip: 'abc1234',
    note: null,
    self: false,
    stale: false,
    unverifiable: false,
    at: '2026-12-29T10:00:00.000Z',
    ...overrides,
  }
}

function makeReview(overrides: Partial<ReviewView> = {}): ReviewView {
  return {
    status: 'requested',
    fresh: true,
    reviewer: 'reviewer-1',
    at: '2026-12-29T10:30:00.000Z',
    reason: null,
    fix: null,
    ...overrides,
  }
}

function makeSnapshot(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return {
    v: 1,
    id: 'm-test',
    goal: '交付任务舱 v0.10.0',
    status: 'active',
    closed: false,
    outcome: null,
    summary: null,
    createdAt: '2026-12-29T09:00:00.000Z',
    updatedAt: '2026-12-29T11:00:00.000Z',
    acceptance: [],
    evidence: [],
    history: [],
    canClose: false,
    uncovered: [],
    plan: null,
    acceptedBy: null,
    resumedFrom: null,
    review: null,
    counts: { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 },
    ...overrides,
  }
}

function selection(overrides: Partial<SelectionState> = {}): SelectionState {
  return {
    selectedAccId: null,
    selectedEvId: null,
    accFilter: 'all',
    evFilter: 'all',
    showAll: false,
    ...overrides,
  }
}

describe('evidenceStatus', () => {
  it('classifies a fresh measured record as measured', () => {
    expect(evidenceStatus(makeEvidence())).toBe('measured')
    expect(evidenceStatus(makeEvidence({ kind: 'file', ref: 'src/client/derived.ts' }))).toBe('measured')
  })

  it('puts self-report ahead of stale, unverifiable and a missing tip', () => {
    expect(evidenceStatus(makeEvidence({ self: true, stale: true, unverifiable: true, tip: null }))).toBe('self')
    expect(evidenceStatus(makeEvidence({ kind: 'note', self: true, tip: null }))).toBe('self')
  })

  it('lets stale win over unverifiable and a missing tip', () => {
    expect(evidenceStatus(makeEvidence({ stale: true, unverifiable: true, tip: null }))).toBe('stale')
    expect(evidenceStatus(makeEvidence({ stale: true, tip: 'abc1234' }))).toBe('stale')
  })

  it('marks a missing tip or an explicit unverifiable flag as unverifiable, even with a tip string', () => {
    expect(evidenceStatus(makeEvidence({ tip: null }))).toBe('unverifiable')
    expect(evidenceStatus(makeEvidence({ unverifiable: true, tip: 'abc1234' }))).toBe('unverifiable')
  })
})

describe('acceptanceReason', () => {
  it('ranks covered above every uncovered flag', () => {
    expect(acceptanceReason(makeAcceptance(1, { covered: true }))).toBe('covered')
    expect(acceptanceReason(makeAcceptance(1, { covered: true, expired: true, selfOnly: true, unverifiable: true }))).toBe('covered')
  })

  it('follows expired > selfOnly > unverifiable > none', () => {
    expect(acceptanceReason(makeAcceptance(1, { expired: true, selfOnly: true, unverifiable: true }))).toBe('expired')
    expect(acceptanceReason(makeAcceptance(1, { selfOnly: true, unverifiable: true }))).toBe('selfOnly')
    expect(acceptanceReason(makeAcceptance(1, { unverifiable: true }))).toBe('unverifiable')
    expect(acceptanceReason(makeAcceptance(1))).toBe('none')
  })
})

describe('coverageOf', () => {
  it('counts covered, warning-attention and empty uncovered criteria separately', () => {
    const snapshot = makeSnapshot({
      acceptance: [
        makeAcceptance(1, { covered: true }),
        makeAcceptance(2, { covered: true }),
        makeAcceptance(3, { expired: true }),
        makeAcceptance(4, { selfOnly: true }),
        makeAcceptance(5, { unverifiable: true }),
        makeAcceptance(6, { expired: true, selfOnly: true, unverifiable: true }),
        makeAcceptance(7),
        makeAcceptance(8),
      ],
    })
    expect(coverageOf(snapshot)).toEqual({ covered: 2, total: 8, percent: 25, attention: 4, empty: 2 })
  })

  it('returns zero percent for a mission with no acceptance criteria', () => {
    expect(coverageOf(makeSnapshot())).toEqual({ covered: 0, total: 0, percent: 0, attention: 0, empty: 0 })
  })

  it('rounds the covered share to the nearest integer', () => {
    const covered = makeAcceptance(1, { covered: true })
    const uncovered = (id: number): AcceptanceView => makeAcceptance(id)
    expect(coverageOf(makeSnapshot({ acceptance: [covered, covered, uncovered(2)] })).percent).toBe(67)
    expect(coverageOf(makeSnapshot({ acceptance: [covered, uncovered(2), uncovered(3), uncovered(4), uncovered(5), uncovered(6)] })).percent).toBe(17)
    expect(coverageOf(makeSnapshot({ acceptance: [covered, covered, covered, covered, covered, uncovered(2)] })).percent).toBe(83)
  })
})

describe('filterAcceptance', () => {
  const rows = [
    makeAcceptance(1, { covered: true, text: 'a' }),
    makeAcceptance(2, { expired: true, text: 'b' }),
    makeAcceptance(3, { covered: true, text: 'c' }),
    makeAcceptance(4, { selfOnly: true, text: 'd' }),
  ]

  it('returns the full list in order for all', () => {
    expect(filterAcceptance(rows, 'all').map((item) => item.id)).toEqual([1, 2, 3, 4])
    expect(rows.map((item) => item.id)).toEqual([1, 2, 3, 4])
  })

  it('filters uncovered and covered while preserving mission order', () => {
    expect(filterAcceptance(rows, 'uncovered').map((item) => item.id)).toEqual([2, 4])
    expect(filterAcceptance(rows, 'covered').map((item) => item.id)).toEqual([1, 3])
    expect(filterAcceptance(rows, 'uncovered').map((item) => item.id)).toEqual([2, 4])
  })
})

describe('filterEvidence', () => {
  it('returns matching records newest first without mutating the snapshot order', () => {
    const records: readonly EvidenceView[] = Object.freeze([
      makeEvidence({ id: 'e-1', at: '2026-12-29T10:00:00.000Z', acceptance: [1] }),
      makeEvidence({ id: 'e-2', at: '2026-12-29T10:01:00.000Z', acceptance: [1] }),
      makeEvidence({ id: 'e-3', at: '2026-12-29T10:02:00.000Z', acceptance: [1] }),
    ])
    const result = filterEvidence(records, { accId: null, filter: 'all' })
    expect(result.map((record) => record.id)).toEqual(['e-3', 'e-2', 'e-1'])
    expect(records.map((record) => record.id)).toEqual(['e-1', 'e-2', 'e-3'])
    expect(result).not.toBe(records)
  })

  it('matches acceptance ids exactly and never falls back to ref', () => {
    const records = [
      makeEvidence({ id: 'e-1', ref: 'pnpm test', acceptance: [1] }),
      makeEvidence({ id: 'e-2', ref: 'pnpm test', acceptance: [2] }),
      makeEvidence({ id: 'e-3', ref: 'src/a.ts', acceptance: [1, 3] }),
      legacyEvidence({ id: 'e-4', ref: 'pnpm test' }),
      makeEvidence({ id: 'e-5', ref: 'src/b.ts', acceptance: [3, 1] }),
    ]
    const ids = (accId: number | null): string[] =>
      filterEvidence(records, { accId, filter: 'all' }).map((record) => record.id)

    // e-1, e-2 and the legacy e-4 share a ref; only e-1 claims #1 and only e-2 claims #2.
    expect(ids(1)).toEqual(['e-5', 'e-3', 'e-1'])
    expect(ids(2)).toEqual(['e-2'])
    expect(ids(3)).toEqual(['e-5', 'e-3'])
    expect(ids(4)).toEqual([])
    // With no acceptance selected, the legacy record is visible again.
    expect(ids(null)).toEqual(['e-5', 'e-4', 'e-3', 'e-2', 'e-1'])
  })

  it('filters by derived status and combines it with the acceptance id', () => {
    const records = [
      makeEvidence({ id: 'e-measured', acceptance: [1] }),
      makeEvidence({ id: 'e-self', self: true, tip: null, acceptance: [1] }),
      makeEvidence({ id: 'e-stale', stale: true, acceptance: [1] }),
      makeEvidence({ id: 'e-unverifiable', tip: null, acceptance: [1] }),
      makeEvidence({ id: 'e-unverifiable-tip', unverifiable: true, tip: 'abc1234', acceptance: [1] }),
      makeEvidence({ id: 'e-other', acceptance: [2] }),
    ]
    const ids = (filter: EvidenceFilter, accId: number | null = null): string[] =>
      filterEvidence(records, { accId, filter }).map((record) => record.id)

    expect(ids('measured')).toEqual(['e-other', 'e-measured'])
    expect(ids('self')).toEqual(['e-self'])
    expect(ids('stale')).toEqual(['e-stale'])
    expect(ids('unverifiable')).toEqual(['e-unverifiable-tip', 'e-unverifiable'])
    expect(ids('all')).toEqual(['e-other', 'e-unverifiable-tip', 'e-unverifiable', 'e-stale', 'e-self', 'e-measured'])
    expect(ids('measured', 1)).toEqual(['e-measured'])
    expect(ids('unverifiable', 1)).toEqual(['e-unverifiable-tip', 'e-unverifiable'])
    expect(ids('self', 2)).toEqual([])
  })
})

describe('evidenceListOf', () => {
  /** Eight records, oldest first: e-1 self, e-6 stale, e-3 claims #2, the rest claim #1. */
  function listSnapshot(): MissionSnapshot {
    const records = Array.from({ length: 8 }, (_, index) =>
      makeEvidence({
        id: `e-${index + 1}`,
        at: `2026-12-29T10:0${index}:00.000Z`,
        acceptance: index === 2 ? [2] : [1],
        self: index === 0,
        tip: index === 0 ? null : 'abc1234',
        stale: index === 5,
      }),
    )
    return makeSnapshot({ evidence: records })
  }

  it('shows the newest six rows by default and leaves the snapshot order untouched', () => {
    const snapshot = listSnapshot()
    const list = evidenceListOf(snapshot, { selectedAccId: null, evidenceFilter: 'all', showAll: false })
    expect(list.autoExpand).toBe(false)
    expect(list.total).toBe(8)
    expect(list.matching.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-6', 'e-5', 'e-4', 'e-3', 'e-2', 'e-1'])
    expect(list.visible.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-6', 'e-5', 'e-4', 'e-3'])
    expect(snapshot.evidence.map((record) => record.id)).toEqual(['e-1', 'e-2', 'e-3', 'e-4', 'e-5', 'e-6', 'e-7', 'e-8'])
  })

  it('shows every matching row when showAll is on, then returns to six when it is off', () => {
    const snapshot = listSnapshot()
    const expanded = evidenceListOf(snapshot, { selectedAccId: null, evidenceFilter: 'all', showAll: true })
    expect(expanded.autoExpand).toBe(true)
    expect(expanded.total).toBe(8)
    expect(expanded.visible.map((record) => record.id)).toEqual(expanded.matching.map((record) => record.id))
    expect(expanded.visible).toHaveLength(8)

    const collapsed = evidenceListOf(snapshot, { selectedAccId: null, evidenceFilter: 'all', showAll: false })
    expect(collapsed.autoExpand).toBe(false)
    expect(collapsed.visible.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-6', 'e-5', 'e-4', 'e-3'])
  })

  it('auto-expands for a selected acceptance and keeps total at the full evidence count', () => {
    const snapshot = listSnapshot()
    const list = evidenceListOf(snapshot, { selectedAccId: 1, evidenceFilter: 'all', showAll: false })
    expect(list.autoExpand).toBe(true)
    expect(list.matching.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-6', 'e-5', 'e-4', 'e-2', 'e-1'])
    expect(list.visible.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-6', 'e-5', 'e-4', 'e-2', 'e-1'])
    expect(list.visible).toHaveLength(7)
    // Total counts every evidence record, not the seven matching #1.
    expect(list.total).toBe(8)

    const other = evidenceListOf(snapshot, { selectedAccId: 2, evidenceFilter: 'all', showAll: false })
    expect(other.matching.map((record) => record.id)).toEqual(['e-3'])
    expect(other.visible.map((record) => record.id)).toEqual(['e-3'])
    expect(other.total).toBe(8)
  })

  it('auto-expands for a non-all evidence filter', () => {
    const snapshot = listSnapshot()
    const selfOnly = evidenceListOf(snapshot, { selectedAccId: null, evidenceFilter: 'self', showAll: false })
    expect(selfOnly.autoExpand).toBe(true)
    expect(selfOnly.matching.map((record) => record.id)).toEqual(['e-1'])
    expect(selfOnly.visible.map((record) => record.id)).toEqual(['e-1'])
    expect(selfOnly.total).toBe(8)

    const stale = evidenceListOf(snapshot, { selectedAccId: null, evidenceFilter: 'stale', showAll: false })
    expect(stale.autoExpand).toBe(true)
    expect(stale.matching.map((record) => record.id)).toEqual(['e-6'])
    expect(stale.visible.map((record) => record.id)).toEqual(['e-6'])
  })

  it('combines an acceptance selection with a status filter and still auto-expands', () => {
    const snapshot = listSnapshot()
    const list = evidenceListOf(snapshot, { selectedAccId: 1, evidenceFilter: 'measured', showAll: false })
    expect(list.autoExpand).toBe(true)
    expect(list.matching.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-5', 'e-4', 'e-2'])
    expect(list.visible.map((record) => record.id)).toEqual(['e-8', 'e-7', 'e-5', 'e-4', 'e-2'])
    expect(list.total).toBe(8)
  })

  it('returns an empty list for an empty snapshot or a snapshot missing evidence/acceptance arrays', () => {
    const options = { selectedAccId: null, evidenceFilter: 'all' as const, showAll: false }
    expect(evidenceListOf(emptySnapshot(), options)).toEqual({ matching: [], visible: [], total: 0, autoExpand: false })
    const legacy = makeSnapshot({ acceptance: undefined, evidence: undefined })
    expect(evidenceListOf(legacy, options)).toEqual({ matching: [], visible: [], total: 0, autoExpand: false })
  })
})

describe('nextStepOf', () => {
  const acceptance = [
    makeAcceptance(1, { expired: true, text: '构建通过' }),
    makeAcceptance(2, { text: '端到端验证' }),
    makeAcceptance(3, { covered: true, text: '文档已更新' }),
  ]
  const items = [
    { id: 1, reason: 'expired', text: '构建通过' },
    { id: 2, reason: 'none', text: '端到端验证' },
  ] as const

  it('returns empty before anything else when the conversation has no mission', () => {
    expect(nextStepOf(emptySnapshot())).toEqual({ kind: 'empty' })
    expect(
      nextStepOf(
        makeSnapshot({
          empty: true,
          closed: true,
          outcome: 'delivered',
          acceptance: [makeAcceptance(1, { covered: true })],
          review: makeReview({ status: 'objected', fresh: true }),
        }),
      ),
    ).toEqual({ kind: 'empty' })
  })

  it('freezes a closed mission with outcome, coverage, summary and last event time', () => {
    const snapshot = makeSnapshot({
      closed: true,
      status: 'delivered',
      outcome: 'delivered',
      summary: '全部验收通过并已交付',
      updatedAt: '2026-12-29T12:34:56.000Z',
      acceptance: [makeAcceptance(1, { covered: true }), makeAcceptance(2, { covered: true })],
      canClose: true,
      // A closed mission is frozen; even a blocking review must not turn it into a next step.
      review: makeReview({ status: 'objected', fresh: true }),
    })
    expect(nextStepOf(snapshot)).toEqual({
      kind: 'closed',
      outcome: 'delivered',
      covered: 2,
      total: 2,
      summary: '全部验收通过并已交付',
      at: '2026-12-29T12:34:56.000Z',
    })
  })

  it('keeps a null summary and only counts covered criteria for a partial close', () => {
    const snapshot = makeSnapshot({
      closed: true,
      outcome: 'partial',
      summary: null,
      updatedAt: '2026-12-29T12:00:00.000Z',
      acceptance: [makeAcceptance(1, { covered: true }), makeAcceptance(2, { expired: true })],
    })
    expect(nextStepOf(snapshot)).toEqual({
      kind: 'closed',
      outcome: 'partial',
      covered: 1,
      total: 2,
      summary: null,
      at: '2026-12-29T12:00:00.000Z',
    })
  })

  it('asks for an outstanding review before listing uncovered criteria', () => {
    const review = makeReview({ status: 'requested', fresh: true })
    const snapshot = makeSnapshot({ acceptance, review, canClose: false, closePolicy: { acceptance: 'auto', review: 'required' } })
    const step = nextStepOf(snapshot)
    expect(step).toEqual({
      kind: 'review',
      reviewState: 'requested',
      review,
      items,
      covered: 1,
      total: 3,
    })
    expect(step.kind).toBe('review')
    if (step.kind === 'review') expect(step.review).toBe(review)
  })

  it('keeps requested ahead of stale when the request itself is no longer fresh', () => {
    const snapshot = makeSnapshot({
      acceptance,
      review: makeReview({ status: 'requested', fresh: false }),
      canClose: false,
      closePolicy: { acceptance: 'auto', review: 'required' },
    })
    expect(nextStepOf(snapshot)).toMatchObject({ kind: 'review', reviewState: 'requested', items, covered: 1, total: 3 })
  })

  it('surfaces a fresh objection as an objected review', () => {
    const review = makeReview({ status: 'objected', fresh: true, reason: '覆盖不完整', fix: '补一条实测证据' })
    const snapshot = makeSnapshot({ acceptance, review, canClose: false, closePolicy: { acceptance: 'auto', review: 'required' } })
    expect(nextStepOf(snapshot)).toEqual({ kind: 'review', reviewState: 'objected', review, items, covered: 1, total: 3 })
  })

  it('treats a stale pass and a stale objection as blocking stale reviews', () => {
    const stalePass = makeReview({ status: 'passed', fresh: false })
    expect(nextStepOf(makeSnapshot({ acceptance, review: stalePass, canClose: false, closePolicy: { acceptance: 'auto', review: 'required' } }))).toEqual({
      kind: 'review',
      reviewState: 'stale',
      review: stalePass,
      items,
      covered: 1,
      total: 3,
    })
    const staleObjection = makeReview({ status: 'objected', fresh: false })
    expect(nextStepOf(makeSnapshot({ acceptance, review: staleObjection, canClose: false, closePolicy: { acceptance: 'auto', review: 'required' } }))).toMatchObject({
      kind: 'review',
      reviewState: 'stale',
    })
  })

  it('falls through to uncovered when a fresh pass still leaves criteria uncovered', () => {
    const pass = makeReview({ status: 'passed', fresh: true })
    expect(nextStepOf(makeSnapshot({ acceptance, review: pass, canClose: false }))).toEqual({ kind: 'uncovered', items })
    // Uncovered criteria outrank the close flag even if a malformed snapshot says it can close.
    expect(nextStepOf(makeSnapshot({ acceptance, review: pass, canClose: true }))).toEqual({ kind: 'uncovered', items })
  })

  it('lists uncovered criteria in acceptance order with expired > selfOnly > unverifiable > none, ignoring snapshot.uncovered order', () => {
    const snapshot = makeSnapshot({
      acceptance: [
        makeAcceptance(1, { expired: true, selfOnly: true, unverifiable: true, text: '构建通过' }),
        makeAcceptance(2, { selfOnly: true, unverifiable: true, text: '自述覆盖' }),
        makeAcceptance(3, { unverifiable: true, text: '未绑定指纹' }),
        makeAcceptance(4, { text: '还没有证据' }),
        makeAcceptance(5, { covered: true, text: '已覆盖' }),
      ],
      // Deliberately misleading: the callout must not read this field.
      uncovered: [5, 4, 2],
      canClose: false,
    })
    expect(nextStepOf(snapshot)).toEqual({
      kind: 'uncovered',
      items: [
        { id: 1, reason: 'expired', text: '构建通过' },
        { id: 2, reason: 'selfOnly', text: '自述覆盖' },
        { id: 3, reason: 'unverifiable', text: '未绑定指纹' },
        { id: 4, reason: 'none', text: '还没有证据' },
      ],
    })
  })

  it('reports ready with the Host measured count when coverage is complete and canClose is true', () => {
    const snapshot = makeSnapshot({
      acceptance: [makeAcceptance(1, { covered: true }), makeAcceptance(2, { covered: true })],
      canClose: true,
      counts: { evidence: 4, measured: 3, self: 1, stale: 0, unverifiable: 0 },
    })
    expect(nextStepOf(snapshot)).toEqual({ kind: 'ready', covered: 2, total: 2, measured: 3 })
  })

  it('reports ready for a fresh pass with full coverage and canClose', () => {
    const snapshot = makeSnapshot({
      acceptance: [makeAcceptance(1, { covered: true }), makeAcceptance(2, { covered: true })],
      review: makeReview({ status: 'passed', fresh: true }),
      canClose: true,
      closePolicy: { acceptance: 'auto', review: 'required' },
      counts: { evidence: 2, measured: 2, self: 0, stale: 0, unverifiable: 0 },
    })
    expect(nextStepOf(snapshot)).toEqual({ kind: 'ready', covered: 2, total: 2, measured: 2 })
  })

  it('treats a review as informational when the close policy does not require one', () => {
    const full = [makeAcceptance(1, { covered: true }), makeAcceptance(2, { covered: true })]
    const objected = makeReview({ status: 'objected', fresh: true, reason: '旧异议', fix: '旧建议' })
    // Default policy (review off) + canClose true: the stale/objected review must not block.
    expect(nextStepOf(makeSnapshot({ acceptance: full, canClose: true, review: objected }))).toEqual({
      kind: 'ready',
      covered: 2,
      total: 2,
      measured: 0,
    })
    // User acceptance keeps canClose false; the review is still not the displayed blocker.
    expect(nextStepOf(makeSnapshot({
      acceptance: full,
      canClose: false,
      review: objected,
      closePolicy: { acceptance: 'user', review: 'off' },
    }))).toEqual({ kind: 'waiting', covered: 2, total: 2, reason: 'user' })
  })

  it('distinguishes a missing required review from a required user confirmation', () => {
    const full = [makeAcceptance(1, { covered: true }), makeAcceptance(2, { covered: true })]
    const pass = makeReview({ status: 'passed', fresh: true })
    expect(nextStepOf(makeSnapshot({
      acceptance: full,
      canClose: false,
      review: null,
      closePolicy: { acceptance: 'auto', review: 'required' },
    }))).toEqual({ kind: 'waiting', covered: 2, total: 2, reason: 'review' })
    expect(nextStepOf(makeSnapshot({
      acceptance: full,
      canClose: false,
      review: pass,
      closePolicy: { acceptance: 'user', review: 'required' },
    }))).toEqual({ kind: 'waiting', covered: 2, total: 2, reason: 'user' })
  })

  it('waits when coverage is complete, canClose is false and no review needs attention', () => {
    const full = [makeAcceptance(1, { covered: true }), makeAcceptance(2, { covered: true })]
    expect(nextStepOf(makeSnapshot({ acceptance: full, canClose: false, review: null }))).toEqual({ kind: 'waiting', covered: 2, total: 2, reason: 'unknown' })
    const pass = makeReview({ status: 'passed', fresh: true })
    expect(nextStepOf(makeSnapshot({ acceptance: full, canClose: false, review: pass }))).toEqual({ kind: 'waiting', covered: 2, total: 2, reason: 'unknown' })
  })

  it('tolerates legacy snapshots missing acceptance, evidence and review', () => {
    const legacy = makeSnapshot({ acceptance: undefined, evidence: undefined, review: undefined })
    expect(nextStepOf(legacy)).toEqual({ kind: 'waiting', covered: 0, total: 0, reason: 'unknown' })
  })
})

describe('reconcileSelection', () => {
  /**
   * Acceptance #1 covered, #2 expired, #3 empty. Evidence e-1..e-8 oldest first:
   * [2], [1], [2], [1, 2], [1], [2], [1], [2].
   */
  function reconcileSnapshot(): MissionSnapshot {
    return makeSnapshot({
      acceptance: [makeAcceptance(1, { covered: true }), makeAcceptance(2, { expired: true }), makeAcceptance(3)],
      evidence: [
        makeEvidence({ id: 'e-1', acceptance: [2] }),
        makeEvidence({ id: 'e-2', acceptance: [1] }),
        makeEvidence({ id: 'e-3', acceptance: [2] }),
        makeEvidence({ id: 'e-4', acceptance: [1, 2] }),
        makeEvidence({ id: 'e-5', acceptance: [1] }),
        makeEvidence({ id: 'e-6', acceptance: [2] }),
        makeEvidence({ id: 'e-7', acceptance: [1] }),
        makeEvidence({ id: 'e-8', acceptance: [2] }),
      ],
    })
  }

  it('clears an acceptance hidden by the acceptance filter together with its evidence focus', () => {
    const result = reconcileSelection(selection({ selectedAccId: 2, selectedEvId: 'e-3', accFilter: 'covered' }), reconcileSnapshot())
    expect(result).toEqual({
      state: { selectedAccId: null, selectedEvId: null, accFilter: 'covered', evFilter: 'all', showAll: false },
      accCleared: true,
      evCleared: true,
    })
  })

  it('reports both selections cleared even when only the acceptance was selected', () => {
    const result = reconcileSelection(selection({ selectedAccId: 2, accFilter: 'covered' }), reconcileSnapshot())
    expect(result).toEqual({
      state: { selectedAccId: null, selectedEvId: null, accFilter: 'covered', evFilter: 'all', showAll: false },
      accCleared: true,
      evCleared: true,
    })
  })

  it('clears a selected old evidence row when collapsing back to the latest six', () => {
    const snapshot = reconcileSnapshot()
    const expanded = reconcileSelection(selection({ selectedEvId: 'e-1', showAll: true }), snapshot)
    expect(expanded).toEqual({
      state: { selectedAccId: null, selectedEvId: 'e-1', accFilter: 'all', evFilter: 'all', showAll: true },
      accCleared: false,
      evCleared: false,
    })

    const collapsed = reconcileSelection({ ...expanded.state, showAll: false }, snapshot)
    expect(collapsed).toEqual({
      state: { selectedAccId: null, selectedEvId: null, accFilter: 'all', evFilter: 'all', showAll: false },
      accCleared: false,
      evCleared: true,
    })
  })

  it('clears evidence whose linked acceptance is hidden by the acceptance filter', () => {
    const snapshot = reconcileSnapshot()
    // e-4 links to both #1 (visible under "covered") and #2 (hidden).
    const cleared = reconcileSelection(selection({ selectedEvId: 'e-4', accFilter: 'covered', showAll: true }), snapshot)
    expect(cleared).toEqual({
      state: { selectedAccId: null, selectedEvId: null, accFilter: 'covered', evFilter: 'all', showAll: true },
      accCleared: false,
      evCleared: true,
    })

    // e-2 links only to #1, so it stays highlighted.
    const kept = reconcileSelection(selection({ selectedEvId: 'e-2', accFilter: 'covered', showAll: true }), snapshot)
    expect(kept).toEqual({
      state: { selectedAccId: null, selectedEvId: 'e-2', accFilter: 'covered', evFilter: 'all', showAll: true },
      accCleared: false,
      evCleared: false,
    })
  })

  it('keeps both selections when the acceptance and its linked evidence remain visible', () => {
    const result = reconcileSelection(selection({ selectedAccId: 2, selectedEvId: 'e-3', accFilter: 'uncovered' }), reconcileSnapshot())
    expect(result).toEqual({
      state: { selectedAccId: 2, selectedEvId: 'e-3', accFilter: 'uncovered', evFilter: 'all', showAll: false },
      accCleared: false,
      evCleared: false,
    })
  })

  it('clears evidence that does not match the selected acceptance', () => {
    const result = reconcileSelection(selection({ selectedAccId: 1, selectedEvId: 'e-3' }), reconcileSnapshot())
    expect(result).toEqual({
      state: { selectedAccId: 1, selectedEvId: null, accFilter: 'all', evFilter: 'all', showAll: false },
      accCleared: false,
      evCleared: true,
    })
  })

  it('clears evidence hidden by the evidence status filter', () => {
    const snapshot = makeSnapshot({
      acceptance: [makeAcceptance(1, { covered: true })],
      evidence: [
        makeEvidence({ id: 'e-self', self: true, tip: null, acceptance: [1] }),
        makeEvidence({ id: 'e-measured', acceptance: [1] }),
      ],
    })
    const result = reconcileSelection(selection({ selectedEvId: 'e-self', evFilter: 'measured', showAll: true }), snapshot)
    expect(result).toEqual({
      state: { selectedAccId: null, selectedEvId: null, accFilter: 'all', evFilter: 'measured', showAll: true },
      accCleared: false,
      evCleared: true,
    })
  })

  it('returns a fresh state object and never mutates the state or snapshot', () => {
    const base = reconcileSnapshot()
    const snapshot: MissionSnapshot = Object.freeze({
      ...base,
      acceptance: Object.freeze(base.acceptance),
      evidence: Object.freeze(base.evidence),
    })
    const state: SelectionState = Object.freeze(selection({ selectedAccId: 2, selectedEvId: 'e-3', accFilter: 'covered' }))
    const stateBefore = { ...state }
    const snapshotBefore = JSON.stringify(snapshot)

    const result = reconcileSelection(state, snapshot)

    expect(result.state).not.toBe(state)
    expect(state).toEqual(stateBefore)
    expect(JSON.stringify(snapshot)).toBe(snapshotBefore)
    expect(result.state).toEqual({ selectedAccId: null, selectedEvId: null, accFilter: 'covered', evFilter: 'all', showAll: false })
  })
})
