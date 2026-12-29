/**
 * Pure derivation helpers for the Mission Deck card, sidebar and composer strip.
 *
 * Every function here is a deterministic view over a `MissionSnapshot`: evidence
 * status, acceptance reasons, list filters, the next-step callout and selection
 * reconciliation. The module imports only shared types, so it stays out of React,
 * DOM and Remote concerns and can be unit-tested without a browser.
 *
 * @module @jiyr0119/dsh-mission-deck/client/derived
 */
import { DEFAULT_CLOSE_POLICY, type AcceptanceView, type EvidenceView, type MissionSnapshot, type ReviewView } from '../shared'

/** Derived status of one evidence record; matches the Host's four disjoint counts. */
export type EvidenceStatus = 'measured' | 'self' | 'stale' | 'unverifiable'

/** Acceptance list filter. */
export type AcceptanceFilter = 'all' | 'uncovered' | 'covered'

/** Evidence list filter: every record or one derived status. */
export type EvidenceFilter = 'all' | EvidenceStatus

/** Why an acceptance criterion is covered or still waiting; `covered` is the success case. */
export type AcceptanceReason = 'covered' | 'selfOnly' | 'expired' | 'unverifiable' | 'none'

/** One uncovered criterion as the next-step callout lists it. */
export interface UncoveredItem {
  /** Stable 1-based acceptance id. */
  readonly id: number
  /** Why the criterion is still uncovered. */
  readonly reason: Exclude<AcceptanceReason, 'covered'>
  /** Frozen acceptance text. */
  readonly text: string
}

/**
 * Blocking review state in display priority order: an outstanding request, then a
 * stale verdict, then a fresh objection. A fresh pass is never represented here.
 */
export type ReviewState = 'objected' | 'requested' | 'stale'

/** What the next-step callout should show for a snapshot. */
export type NextStep =
  /** No mission has been started in this conversation. */
  | { readonly kind: 'empty' }
  /** The mission is closed and frozen; `at` is its last journal event time. */
  | { readonly kind: 'closed'; readonly outcome: MissionSnapshot['outcome']; readonly covered: number; readonly total: number; readonly summary: string | null; readonly at: string }
  /** A review still needs attention before delivery can proceed. */
  | { readonly kind: 'review'; readonly reviewState: ReviewState; readonly review: ReviewView; readonly items: readonly UncoveredItem[]; readonly covered: number; readonly total: number }
  /** At least one acceptance criterion still lacks fresh measured evidence. */
  | { readonly kind: 'uncovered'; readonly items: readonly UncoveredItem[] }
  /** Every criterion is covered and the Host allows closing; `measured` is the Host count. */
  | { readonly kind: 'ready'; readonly covered: number; readonly total: number; readonly measured: number }
  /** Every criterion is covered, but closing still needs a review or human confirmation. */
  | { readonly kind: 'waiting'; readonly covered: number; readonly total: number; readonly reason: 'review' | 'user' | 'unknown' }

/** UI state that selects or filters the acceptance and evidence lists. */
export interface SelectionState {
  /** Selected acceptance id, or null when no acceptance row is focused. */
  readonly selectedAccId: number | null
  /** Highlighted evidence id, or null when no evidence row is focused. */
  readonly selectedEvId: string | null
  /** Active acceptance filter. */
  readonly accFilter: AcceptanceFilter
  /** Active evidence status filter. */
  readonly evFilter: EvidenceFilter
  /** Whether the evidence list is expanded beyond the latest six rows. */
  readonly showAll: boolean
}

/** Evidence rows to render and the counts that drive the expand/collapse control. */
export interface EvidenceList {
  /** Filtered evidence, newest first, before the six-row cap. */
  readonly matching: readonly EvidenceView[]
  /** Rows actually rendered (all matching rows when auto-expanded, else the newest six). */
  readonly visible: readonly EvidenceView[]
  /** Total evidence records in the snapshot, not the filtered count. */
  readonly total: number
  /** True when a filter or a selected acceptance already forces full expansion. */
  readonly autoExpand: boolean
}

/**
 * Derive the display status of one evidence record.
 *
 * Precedence is `self` → `stale` → `unverifiable` → `measured`. A record missing its
 * fingerprint (legacy snapshots may still carry `tip: null`) is unverifiable too; an
 * explicitly unverifiable record stays unverifiable even when a tip string is present.
 * @param record - Evidence record from a snapshot.
 * @returns its derived status.
 */
export function evidenceStatus(record: EvidenceView): EvidenceStatus {
  if (record.self) return 'self'
  if (record.stale) return 'stale'
  if (record.unverifiable || record.tip === null) return 'unverifiable'
  return 'measured'
}

/**
 * Derive why an acceptance criterion is covered or not.
 *
 * Precedence is `covered` → `expired` → `selfOnly` → `unverifiable` → `none`, matching
 * the card's existing row labels and marks.
 * @param item - Acceptance row from a snapshot.
 * @returns the reason key for that row.
 */
export function acceptanceReason(item: AcceptanceView): AcceptanceReason {
  if (item.covered) return 'covered'
  if (item.expired) return 'expired'
  if (item.selfOnly) return 'selfOnly'
  if (item.unverifiable) return 'unverifiable'
  return 'none'
}

/**
 * Summarize coverage for the progress ring and footers.
 *
 * `attention` counts uncovered criteria with at least one warning flag (`expired`,
 * `selfOnly` or `unverifiable`); `empty` counts the remaining uncovered criteria that
 * have no evidence at all. `percent` rounds to the nearest integer and is 0 for an
 * empty mission.
 * @param snapshot - Mission snapshot to summarize.
 * @returns covered/total counts, rounded percentage and the two uncovered buckets.
 */
export function coverageOf(snapshot: MissionSnapshot): { covered: number; total: number; percent: number; attention: number; empty: number } {
  const acceptance = snapshot.acceptance ?? []
  let covered = 0
  let attention = 0
  let empty = 0
  for (const item of acceptance) {
    if (item.covered) {
      covered += 1
      continue
    }
    if (item.expired || item.selfOnly || item.unverifiable) attention += 1
    else empty += 1
  }
  const total = acceptance.length
  const percent = total === 0 ? 0 : Math.round((covered / total) * 100)
  return { covered, total, percent, attention, empty }
}

/**
 * Filter acceptance rows while preserving their original order.
 * @param items - Acceptance rows in mission order.
 * @param filter - `all`, `uncovered` or `covered`.
 * @returns the original array for `all`, otherwise a filtered copy.
 */
export function filterAcceptance(items: readonly AcceptanceView[], filter: AcceptanceFilter): readonly AcceptanceView[] {
  if (filter === 'uncovered') return items.filter((item) => !item.covered)
  if (filter === 'covered') return items.filter((item) => item.covered)
  return items
}

/**
 * Filter evidence records and return them newest first.
 *
 * The snapshot stores evidence oldest first, so the result is always a reversed copy
 * of the input. An acceptance selection matches only the record's `acceptance` ids;
 * the display-only `ref` is never consulted. Records written before v0.10 have no
 * `acceptance` field and are therefore matched by no acceptance id. No input
 * validation is performed: an unknown id simply matches nothing.
 * @param records - Evidence records, oldest first.
 * @param options - Acceptance id filter and status filter.
 * @returns matching records, newest first; the input array is not modified.
 */
export function filterEvidence(records: readonly EvidenceView[], options: { readonly accId: number | null; readonly filter: EvidenceFilter }): readonly EvidenceView[] {
  const newestFirst = records.slice().reverse()
  return newestFirst.filter((record) => {
    if (options.accId !== null && !(record.acceptance ?? []).includes(options.accId)) return false
    if (options.filter !== 'all' && evidenceStatus(record) !== options.filter) return false
    return true
  })
}

/**
 * Build the evidence list view for the current selection and filters.
 *
 * `matching` is the filtered list, newest first. The list auto-expands when the user
 * asks for all rows, picks a non-`all` evidence filter, or selects an acceptance;
 * otherwise only the latest six matching rows are visible. Selecting an evidence row
 * alone never expands the list. `total` is always the full evidence count on the
 * snapshot, not the number of matching rows.
 * @param snapshot - Mission snapshot.
 * @param options - Selected acceptance id, evidence status filter and show-all flag.
 * @returns matching rows, visible rows, total evidence count and auto-expand state.
 */
export function evidenceListOf(snapshot: MissionSnapshot, options: { readonly selectedAccId: number | null; readonly evidenceFilter: EvidenceFilter; readonly showAll: boolean }): EvidenceList {
  const records = snapshot.evidence ?? []
  const matching = filterEvidence(records, { accId: options.selectedAccId, filter: options.evidenceFilter })
  const autoExpand = options.showAll || options.evidenceFilter !== 'all' || options.selectedAccId !== null
  const visible = autoExpand ? matching : matching.slice(0, 6)
  return { matching, visible, total: records.length, autoExpand }
}

/**
 * Decide what the next-step callout should say.
 *
 * Priority: no mission (`empty`), closed and frozen, a review that actually blocks
 * closing (only when `closePolicy.review === 'required'` and the review is requested,
 * objected or stale), uncovered criteria, ready to close, and finally
 * covered-but-waiting with the reason (review, user confirmation or unknown). A review
 * recorded while the policy does not require one is informational, never a blocker.
 * Uncovered items are derived from `snapshot.acceptance` order; `snapshot.uncovered` is
 * ignored so a stale or differently ordered id list cannot change the callout.
 * @param snapshot - Mission snapshot.
 * @returns the next-step descriptor for the callout.
 */
export function nextStepOf(snapshot: MissionSnapshot): NextStep {
  if (snapshot.empty === true) return { kind: 'empty' }

  const { covered, total } = coverageOf(snapshot)

  if (snapshot.closed) {
    return {
      kind: 'closed',
      outcome: snapshot.outcome,
      covered,
      total,
      summary: snapshot.summary,
      // Real snapshots have no closedAt; the last journal event is the close time.
      at: snapshot.updatedAt,
    }
  }

  const review = snapshot.review ?? null
  const items = uncoveredItemsOf(snapshot)
  const policy = snapshot.closePolicy ?? DEFAULT_CLOSE_POLICY
  if (policy.review === 'required' && review !== null && reviewNeedsAttention(review)) {
    return {
      kind: 'review',
      reviewState: reviewStateOf(review),
      review,
      items,
      covered,
      total,
    }
  }

  if (items.length > 0) return { kind: 'uncovered', items }

  if (snapshot.canClose === true) {
    return { kind: 'ready', covered, total, measured: snapshot.counts?.measured ?? 0 }
  }

  const reviewReady = review !== null && review.status === 'passed' && reviewIsFresh(review)
  const reason: 'review' | 'user' | 'unknown' = policy.review === 'required' && !reviewReady
    ? 'review'
    : policy.acceptance === 'user'
      ? 'user'
      : 'unknown'
  return { kind: 'waiting', covered, total, reason }
}

/**
 * Keep acceptance and evidence selections consistent with what is actually rendered.
 *
 * A selected acceptance hidden by the acceptance filter is cleared together with the
 * evidence focus. A selected evidence row is cleared when it no longer exists, is not
 * in the visible list (for example after collapsing back to the latest six), or links
 * to an acceptance hidden by the acceptance filter. Inputs are never mutated; a new
 * state object is always returned with every filter field carried over.
 * @param state - Current selection and filter state.
 * @param snapshot - Current mission snapshot.
 * @returns the reconciled state plus which selections were cleared.
 */
export function reconcileSelection(state: SelectionState, snapshot: MissionSnapshot): { state: SelectionState; accCleared: boolean; evCleared: boolean } {
  const acceptance = snapshot.acceptance ?? []
  const visibleAcc = new Set(filterAcceptance(acceptance, state.accFilter).map((item) => item.id))

  let selectedAccId = state.selectedAccId
  let selectedEvId = state.selectedEvId
  let accCleared = false
  let evCleared = false

  if (selectedAccId !== null && !visibleAcc.has(selectedAccId)) {
    selectedAccId = null
    selectedEvId = null
    accCleared = true
    evCleared = true
  }

  const list = evidenceListOf(snapshot, {
    selectedAccId,
    evidenceFilter: state.evFilter,
    showAll: state.showAll,
  })

  if (selectedEvId !== null) {
    const focused = (snapshot.evidence ?? []).find((record) => record.id === selectedEvId)
    const stillVisible = list.visible.some((record) => record.id === selectedEvId)
    const linkedHidden = focused !== undefined && (focused.acceptance ?? []).some((id) => !visibleAcc.has(id))
    if (focused === undefined || !stillVisible || linkedHidden) {
      selectedEvId = null
      evCleared = true
    }
  }

  return {
    state: {
      selectedAccId,
      selectedEvId,
      accFilter: state.accFilter,
      evFilter: state.evFilter,
      showAll: state.showAll,
    },
    accCleared,
    evCleared,
  }
}

/** A review is fresh unless an old snapshot explicitly says otherwise. */
function reviewIsFresh(review: ReviewView): boolean {
  return review.fresh !== false
}

/** True when the review blocks closing: requested, objected or stale. */
function reviewNeedsAttention(review: ReviewView): boolean {
  return review.status === 'requested' || review.status === 'objected' || !reviewIsFresh(review)
}

/** Blocking review state; only called for reviews that need attention. */
function reviewStateOf(review: ReviewView): ReviewState {
  if (review.status === 'requested') return 'requested'
  if (!reviewIsFresh(review)) return 'stale'
  return 'objected'
}

/** Uncovered criteria in acceptance order, with their display reason. */
function uncoveredItemsOf(snapshot: MissionSnapshot): readonly UncoveredItem[] {
  const items: UncoveredItem[] = []
  for (const item of snapshot.acceptance ?? []) {
    if (item.covered) continue
    const reason = acceptanceReason(item)
    // `covered` cannot happen here, but checking narrows the type without a cast.
    if (reason === 'covered') continue
    items.push({ id: item.id, reason, text: item.text })
  }
  return items
}
