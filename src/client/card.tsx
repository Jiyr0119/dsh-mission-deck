/**
 * The mission card, rendered inside the chat tool row.
 *
 * The Host returns the snapshot as JSON text (see `src/host/tools.ts`), so the card is a
 * pure function of that text: no remote call, no polling, no state. It renders inline
 * styles on purpose — the browser bundle must not import platform primitives, and the
 * card must look the same on both themes.
 *
 * v0.7 noise reduction: the high-frequency tools (`mission_start`, `mission_evidence`,
 * `mission_plan`, `mission_review`) render a compact one-line summary (`compact`), while
 * the two deliberate checkpoints (`mission_status`, `mission_close`) keep the full card.
 * The full card also surfaces `unverifiable` coverage and evidence.
 *
 * @module @jiyr0119/dsh-mission-deck/client/card
 */
import type { JSX, ReactNode } from 'react'
import { parseSnapshot, type MissionSnapshot } from '../shared'

/** Props the chat tool row hands to a keyed `tool.call.toolview` entry. */
export interface ToolviewProps {
  /** `start` while the call runs, `result` once it settled. */
  readonly phase?: string
  /** Wire tool name. */
  readonly toolName?: string
  /** Settled result block: `content` carries the JSON string the Host returned. */
  readonly block?: {
    readonly content?: readonly { readonly type?: string, readonly text?: string }[]
    readonly isError?: boolean
    readonly error?: unknown
  }
  /** Typed translate seat, supplied because the entry registers `locale`. */
  readonly t?: (key: string) => string
  /**
   * Render the one-line summary instead of the full card. Set by the toolview
   * registration per wire tool name; defaults to the full card.
   */
  readonly compact?: boolean
}

const COLORS = {
  text: 'var(--dsw-alias-text-primary, #e8eaf0)',
  muted: 'var(--dsw-alias-text-secondary, #98a1b2)',
  faint: 'var(--dsw-alias-text-tertiary, #6b7383)',
  line: 'var(--dsw-alias-border-secondary, rgba(255,255,255,.1))',
  panel: 'var(--dsw-alias-bg-secondary, #171a21)',
  accent: 'var(--dsw-alias-brand-primary, #5b9dff)',
  green: 'var(--dsw-alias-state-success-primary, #3ecf8e)',
  amber: 'var(--dsw-alias-state-warning-primary, #e6b450)',
  red: 'var(--dsw-alias-state-error-primary, #f16d6d)',
} as const

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

/** Join every text part of a tool result block. */
function textOfBlock(block: ToolviewProps['block']): string {
  if (block === undefined || !Array.isArray(block.content)) return ''
  return block.content
    .filter((part) => part !== null && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('')
}

/** A small rounded label. */
function Chip({ children, tone = 'neutral' }: { children: ReactNode, tone?: 'neutral' | 'green' | 'amber' | 'red' }): JSX.Element {
  const color = tone === 'green' ? COLORS.green : tone === 'amber' ? COLORS.amber : tone === 'red' ? COLORS.red : COLORS.muted
  return (
    <span style={{
      fontSize: 10.5,
      padding: '1px 7px',
      borderRadius: 999,
      border: `1px solid ${tone === 'neutral' ? COLORS.line : color}`,
      color,
      whiteSpace: 'nowrap',
    }}>{children}</span>
  )
}

/** One acceptance row. */
function AcceptanceRow({ item, t }: { item: MissionSnapshot['acceptance'][number], t: (key: string) => string }): JSX.Element {
  // `=== true` keeps a legacy snapshot (field undefined) rendering as a plain "no evidence".
  const unverifiable = item.unverifiable === true
  // Reason priority matches `formatCard`: covered > expired > selfOnly > unverifiable > no evidence.
  const mark = item.covered ? '✓' : item.expired ? '!' : item.selfOnly ? '~' : unverifiable ? '?' : '○'
  const color = item.covered ? COLORS.green : item.expired || item.selfOnly || unverifiable ? COLORS.amber : COLORS.faint
  const tail = item.covered
    ? item.evidence.join(', ')
    : item.expired
      ? t('card.expired')
      : item.selfOnly
        ? t('card.self')
        : unverifiable
          ? t('card.unverifiable')
          : t('card.noEvidence')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 12.5 }}>
      <span style={{ color, width: 12, flex: 'none', textAlign: 'center' }}>{mark}</span>
      <span style={{ color: item.covered ? COLORS.muted : COLORS.text, flex: 1, minWidth: 60, overflowWrap: 'anywhere' }}>{item.text}</span>
      <span style={{ fontFamily: MONO, fontSize: 10.5, color, maxWidth: '46%', flexShrink: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tail}</span>
    </div>
  )
}

/** One evidence row. */
function EvidenceRow({ record, t }: { record: MissionSnapshot['evidence'][number], t: (key: string) => string }): JSX.Element {
  // `=== true` keeps a legacy snapshot (field undefined) behaving like a plain record.
  const unverifiable = record.unverifiable === true
  const tone = unverifiable || record.stale || record.self ? COLORS.amber : COLORS.muted
  // Priority: stale > unverifiable > self-report > measured (tip).
  const meta = record.stale
    ? t('card.stale')
    : unverifiable
      ? t('card.unverifiable')
      : record.self
        ? t('card.self')
        : record.tip !== null && record.tip !== undefined
          ? record.tip
          : ''
  const flagged = unverifiable || record.stale
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '3px 6px',
      borderRadius: 6,
      fontSize: 11.5,
      background: flagged ? 'color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e6b450) 8%, transparent)' : 'transparent',
      boxShadow: flagged ? `inset 2px 0 0 ${COLORS.amber}` : 'none',
    }}>
      <span style={{ fontFamily: MONO, fontSize: 10, color: tone, minWidth: 46 }}>{record.kind}</span>
      <span style={{ fontFamily: MONO, color: COLORS.muted, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.ref}</span>
      <span style={{ fontSize: 10.5, color: tone, whiteSpace: 'nowrap' }}>{meta}</span>
    </div>
  )
}

/** Resolve the status label key and chip tone shared by the full and compact cards. */
function statusOf(snapshot: MissionSnapshot): { key: string, tone: 'green' | 'amber' | 'red' | 'neutral' } {
  if (snapshot.closed) {
    return snapshot.outcome === 'delivered'
      ? { key: 'status.delivered', tone: 'green' }
      : snapshot.outcome === 'partial'
        ? { key: 'status.partial', tone: 'amber' }
        : { key: 'status.abandoned', tone: 'red' }
  }
  return snapshot.status === 'delivered'
    ? { key: 'status.ready', tone: 'green' }
    : { key: 'status.active', tone: 'neutral' }
}

/**
 * Render the compact one-line summary used by the high-frequency mission tools.
 *
 * It keeps the status chip, a truncated goal, the coverage count, the evidence count and
 * an amber unverifiable count when there is one. Acceptance text and evidence refs stay
 * out of the chat row; the full card (or the `mission_status` / sidebar panel) shows them.
 * @param props - snapshot and translate seat.
 * @returns one line of summary markup.
 */
export function MissionCompactView({ snapshot, t }: { snapshot: MissionSnapshot, t: (key: string) => string }): JSX.Element {
  const covered = snapshot.acceptance.filter((item) => item.covered).length
  const { key: statusKey, tone: statusTone } = statusOf(snapshot)
  const evidenceCount = snapshot.counts.evidence
  const unverifiableCount = snapshot.counts.unverifiable ?? 0
  return (
    <div
      data-dsh-mission-compact
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        border: `1px solid ${COLORS.line}`,
        borderRadius: 8,
        background: COLORS.panel,
        padding: '6px 10px',
        fontSize: 12,
        maxWidth: 640,
        minWidth: 0,
      }}
    >
      <Chip tone={statusTone}>{t(statusKey)}</Chip>
      <span title={snapshot.goal} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.text }}>
        {snapshot.goal}
      </span>
      <span style={{ fontFamily: MONO, fontSize: 10.5, color: COLORS.faint, flex: 'none', whiteSpace: 'nowrap' }}>
        {t('card.acceptance')} {covered}/{snapshot.acceptance.length}
      </span>
      <span style={{ fontFamily: MONO, fontSize: 10.5, color: COLORS.faint, flex: 'none', whiteSpace: 'nowrap' }}>
        {t('card.evidence')} {evidenceCount}
      </span>
      {unverifiableCount > 0 && (
        <span style={{ fontFamily: MONO, fontSize: 10.5, color: COLORS.amber, flex: 'none', whiteSpace: 'nowrap' }}>
          {t('card.unverifiable')} {unverifiableCount}
        </span>
      )}
    </div>
  )
}

/**
 * Render one mission card.
 * @param props - tool row phase, result block, translate seat and compact flag.
 * @returns the card, or a plain text fallback for a result this card cannot read.
 */
export function MissionCard(props: ToolviewProps): JSX.Element {
  const t = props.t ?? ((key: string) => key)
  const text = textOfBlock(props.block)

  if ((props.phase ?? 'start') !== 'result') {
    return <div style={{ fontSize: 12, color: COLORS.muted, padding: '4px 2px' }}>{t('card.running')}</div>
  }

  const snapshot = parseSnapshot(text)
  if (snapshot === null) {
    return <div style={{ fontFamily: MONO, fontSize: 11, color: COLORS.faint, whiteSpace: 'pre-wrap', padding: '4px 2px' }}>{text}</div>
  }
  if (snapshot.empty === true) {
    return <div style={{ fontSize: 12, color: COLORS.muted, padding: '4px 2px' }}>{t('card.empty')}</div>
  }
  if (props.compact === true) return <MissionCompactView snapshot={snapshot} t={t} />
  return <MissionCardView snapshot={snapshot} t={t} />
}

/** Props of the snapshot-only card view shared by the chat card and the panel. */
export interface MissionCardViewProps {
  /** Snapshot to render; `empty` is filtered by the caller. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
}

/**
 * Render the card body from one snapshot.
 * @param props - snapshot and translate seat.
 * @returns the card.
 */
export function MissionCardView({ snapshot, t }: MissionCardViewProps): JSX.Element {
  const covered = snapshot.acceptance.filter((item) => item.covered).length
  const { key: statusKey, tone: statusTone } = statusOf(snapshot)
  // `?? 0` keeps a legacy snapshot without the new count rendering as zero.
  const unverifiableCount = snapshot.counts.unverifiable ?? 0

  return (
    <div style={{
      border: `1px solid ${COLORS.line}`,
      borderRadius: 10,
      background: COLORS.panel,
      padding: '10px 12px',
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      maxWidth: 640,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {snapshot.goal}
          </div>
          <div style={{ fontFamily: MONO, fontSize: 10.5, color: COLORS.faint, marginTop: 2 }}>
            {snapshot.id} · {t('card.frozen')}
          </div>
        </div>
        <Chip tone={statusTone}>{t(statusKey)}</Chip>
      </div>

      {snapshot.closed && snapshot.summary !== null && (
        <div style={{ fontSize: 12, color: COLORS.muted, borderLeft: `2px solid ${COLORS.line}`, paddingLeft: 8 }}>
          {snapshot.summary}
        </div>
      )}

      {snapshot.review !== null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: COLORS.muted }}>
          <span style={{ fontSize: 10.5, letterSpacing: '.06em', color: COLORS.faint }}>{t('card.review')}</span>
          <span style={{ fontSize: 10.5, color: snapshot.review.status === 'passed' && snapshot.review.fresh ? COLORS.green : snapshot.review.status === 'objected' && snapshot.review.fresh ? COLORS.red : COLORS.amber }}>
            {t(`review.${snapshot.review.status}`)}{snapshot.review.fresh ? '' : ` · ${t('review.stale')}`}
          </span>
          {snapshot.review.reason !== null && (
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.faint }}>{snapshot.review.reason}</span>
          )}
        </div>
      )}

      {snapshot.resumedFrom !== null && (
        <div style={{ fontSize: 10.5, color: COLORS.faint }}>{t('card.resumed')} <span style={{ fontFamily: MONO }}>{snapshot.resumedFrom}</span></div>
      )}

      {snapshot.plan !== null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: COLORS.muted }}>
          <span style={{ fontSize: 10.5, letterSpacing: '.06em', color: COLORS.faint }}>{t('card.plan')}</span>
          <span style={{ fontFamily: MONO, fontSize: 10.5 }}>#{snapshot.plan.planId}</span>
          <span style={{
            fontSize: 10.5,
            color: snapshot.plan.status === 'approved' ? COLORS.green : snapshot.plan.status === 'rejected' ? COLORS.red : COLORS.amber,
          }}>{t(`plan.${snapshot.plan.status}`)}</span>
          <span style={{ color: COLORS.faint, fontSize: 10.5 }}>{t('card.steps').replace('{n}', String(snapshot.plan.steps.length))}</span>
        </div>
      )}

      {snapshot.closed && snapshot.outcome === 'delivered' && snapshot.acceptedBy !== null && (
        <div style={{ fontSize: 10.5, color: COLORS.faint }}>{t('card.accepted')}: {t(`accepted.${snapshot.acceptedBy}`)}</div>
      )}

      <div>
        <div style={{ fontSize: 10.5, letterSpacing: '.06em', color: COLORS.faint, marginBottom: 3 }}>
          {t('card.acceptance')} {covered}/{snapshot.acceptance.length}
        </div>
        {snapshot.acceptance.map((item) => <AcceptanceRow key={item.id} item={item} t={t} />)}
      </div>

      {snapshot.evidence.length > 0 && (
        <div>
          <div style={{ fontSize: 10.5, letterSpacing: '.06em', color: COLORS.faint, marginBottom: 3 }}>
            {t('card.evidence')} {snapshot.counts.evidence}
            <span style={{ marginLeft: 8 }}>
              {t('card.measured')} {snapshot.counts.measured} · {t('card.self')} {snapshot.counts.self} · {t('card.stale')} {snapshot.counts.stale} · {t('card.unverifiable')} {unverifiableCount}
            </span>
          </div>
          {snapshot.evidence.slice(-6).map((record) => <EvidenceRow key={record.id} record={record} t={t} />)}
        </div>
      )}

      {snapshot.history.length > 0 && (
        <div style={{ fontSize: 10.5, color: COLORS.faint, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {snapshot.history.map((item) => (
            <span key={item.id} style={{ fontFamily: MONO }}>
              {item.id} · {item.outcome === null ? t('card.closed') : t(`status.${item.outcome}`)} · {item.covered}/{item.total}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
