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
 * v0.9 gives the full card the same segmented coverage, readable goal and section rhythm
 * as the sidebar, while the compact row stays one line.
 *
 * @module @jiyr0119/dsh-mission-deck/client/card
 */
import type { JSX } from 'react'
import { parseSnapshot, type MissionSnapshot } from '../shared'
import { AcceptanceBlock, EvidenceBlock, HistoryBlock, OverviewBlock, PlanBlock, coverageOf, statusOf } from './sections'
import { COLORS, MONO, toneText } from './theme'
import { Chip } from './ui'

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

/** Join every text part of a tool result block. */
function textOfBlock(block: ToolviewProps['block']): string {
  if (block === undefined || !Array.isArray(block.content)) return ''
  return block.content
    .filter((part) => part !== null && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('')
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
  const { covered, total } = coverageOf(snapshot)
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
        borderRadius: 10,
        background: COLORS.surface,
        padding: '7px 10px',
        fontSize: 12,
        maxWidth: 640,
        minWidth: 0,
      }}
    >
      <Chip tone={statusTone} filled>{t(statusKey)}</Chip>
      <span title={snapshot.goal} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.text }}>
        {snapshot.goal}
      </span>
      <span style={{ flex: 'none', fontFamily: MONO, fontSize: 10.5, color: COLORS.faint, whiteSpace: 'nowrap' }}>
        {t('card.acceptance')} {covered}/{total}
      </span>
      <span style={{ flex: 'none', fontFamily: MONO, fontSize: 10.5, color: COLORS.faint, whiteSpace: 'nowrap' }}>
        {t('card.evidence')} {evidenceCount}
      </span>
      {unverifiableCount > 0 && (
        <span style={{ flex: 'none', fontFamily: MONO, fontSize: 10.5, color: toneText('amber'), whiteSpace: 'nowrap' }}>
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
 * Render the full card from one snapshot (the chat checkpoint view).
 *
 * The sidebar panel composes the same sections as separate surfaces; this single-surface
 * composition stays compact in the conversation.
 * @param props - snapshot and translate seat.
 * @returns the card.
 */
export function MissionCardView({ snapshot, t }: MissionCardViewProps): JSX.Element {
  return (
    <div
      data-dsh-mission-card
      style={{
        border: `1px solid ${COLORS.line}`,
        borderRadius: 12,
        background: COLORS.surface,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        maxWidth: 640,
        minWidth: 0,
      }}
    >
      <OverviewBlock snapshot={snapshot} t={t} variant="chat" />
      <div style={{ height: 1, background: COLORS.line }} />
      <AcceptanceBlock snapshot={snapshot} t={t} />
      {snapshot.plan !== null && (
        <>
          <div style={{ height: 1, background: COLORS.line }} />
          <PlanBlock plan={snapshot.plan} t={t} />
        </>
      )}
      {snapshot.evidence.length > 0 && (
        <>
          <div style={{ height: 1, background: COLORS.line }} />
          <EvidenceBlock snapshot={snapshot} t={t} />
        </>
      )}
      {snapshot.history.length > 0 && (
        <>
          <div style={{ height: 1, background: COLORS.line }} />
          <HistoryBlock snapshot={snapshot} t={t} />
        </>
      )}
    </div>
  )
}
