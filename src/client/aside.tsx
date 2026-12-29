/**
 * The simplified Mission summary inside DSH's floating Session panel.
 *
 * The Session panel is a compact 280–360px aside shared with Environment, Context and
 * the background activities. This view follows that panel's own visual language: native
 * `data-session-panel-row` groups, 12–13px type and quiet metadata. v0.10 narrows it to
 * an at-a-glance summary — status, goal, coverage, pending count and one next-step line —
 * plus a single "Open mission card" button that leads to the right-sidebar live card.
 * Detail rows, fold controls and the refresh button live in the sidebar only.
 *
 * @module @jiyr0119/dsh-mission-deck/client/aside
 */
import type { CSSProperties, JSX } from 'react'
import type { MissionSnapshot } from '../shared'
import { acceptanceReason, coverageOf, nextStepOf, type NextStep } from './derived'
import { COLORS, MONO, toneColor, toneText, type Tone } from './theme'
import { CoverageRing } from './viz'

/** Visually hidden but available to assistive technology. */
const SR_ONLY: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

/** Full-width primary action used for the one entry into the live card. */
const PRIMARY_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  width: '100%',
  height: 32,
  minHeight: 30,
  padding: '0 12px',
  border: 'none',
  borderRadius: 8,
  background: COLORS.accent,
  color: COLORS.onAccent,
  fontFamily: 'inherit',
  fontSize: 12,
  fontWeight: 600,
  lineHeight: 1.2,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** Props of the pure aside view (the panel wrapper supplies the snapshot and actions). */
export interface MissionAsideViewProps {
  /** Snapshot to render; the panel filters empty snapshots before mounting this view. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Open the live card in the right-sidebar tab. */
  readonly onOpenSidebar?: () => void
  /** Last refresh error while an older snapshot is still on screen. */
  readonly staleError?: string
}

/** Status label and tone for one snapshot; same rules as the sidebar status chip. */
function statusOf(snapshot: MissionSnapshot): { key: string, tone: Tone } {
  if (snapshot.closed) {
    return snapshot.outcome === 'delivered'
      ? { key: 'status.delivered', tone: 'green' }
      : snapshot.outcome === 'partial'
        ? { key: 'status.partial', tone: 'amber' }
        : { key: 'status.abandoned', tone: 'red' }
  }
  return snapshot.status === 'delivered'
    ? { key: 'status.ready', tone: 'green' }
    : { key: 'status.active', tone: 'accent' }
}

/** Tone for one ring segment: covered, needs attention, or nothing recorded yet. */
function acceptanceTone(item: MissionSnapshot['acceptance'][number]): Tone {
  switch (acceptanceReason(item)) {
    case 'covered': return 'green'
    case 'expired':
    case 'selfOnly':
    case 'unverifiable': return 'amber'
    default: return 'neutral'
  }
}

/** One short next-step line: tone, localized text and an optional hover detail. */
interface NextLine {
  readonly tone: Tone
  readonly text: string
  readonly detail?: string
}

/**
 * Map the derived next-step descriptor onto the short, single-line summary.
 *
 * Only the kind/state matters here; the sidebar renders the full callout with items and
 * review details. A review keeps its reason/fix as the hover title instead of adding
 * lines to the compact summary.
 */
function nextLineOf(next: NextStep, t: (key: string) => string): NextLine {
  if (next.kind === 'empty') return { tone: 'neutral', text: '' }
  if (next.kind === 'closed') {
    const outcome = next.outcome === null ? t('card.closed') : t(`status.${next.outcome}`)
    return { tone: 'neutral', text: t('next.short.closed').replace('{outcome}', outcome) }
  }
  if (next.kind === 'review') {
    const detail = [next.review.reason, next.review.fix]
      .filter((part): part is string => typeof part === 'string' && part !== '')
      .join(' · ')
    return {
      tone: next.reviewState === 'objected' ? 'red' : 'amber',
      text: t(`next.short.review.${next.reviewState}`),
      ...(detail === '' ? {} : { detail }),
    }
  }
  if (next.kind === 'uncovered') {
    return { tone: 'amber', text: t('next.short.uncovered').replace('{n}', String(next.items.length)) }
  }
  if (next.kind === 'ready') return { tone: 'green', text: t('next.short.ready') }
  const waitingKey = next.reason === 'review'
    ? 'next.short.waiting'
    : next.reason === 'user'
      ? 'next.short.waiting.user'
      : 'next.short.waiting.unknown'
  return { tone: 'amber', text: t(waitingKey) }
}

/**
 * Render the compact Mission section for the floating Session panel.
 * @param props - snapshot, translations and the single open-card action.
 * @returns the summary body.
 */
export function MissionAsideView({ snapshot, t, onOpenSidebar, staleError }: MissionAsideViewProps): JSX.Element {
  const status = statusOf(snapshot)
  const { covered, total } = coverageOf(snapshot)
  const uncovered = total - covered
  const tones = snapshot.acceptance.map(acceptanceTone)
  const next = nextLineOf(nextStepOf(snapshot), t)
  const ringLabel = `${t('aside.title')} · ${t('card.acceptance')} ${covered}/${total} · ${t(status.key)}`
  const pending = snapshot.closed
    ? t('aside.frozen')
    : uncovered > 0
      ? t('aside.pending').replace('{n}', String(uncovered))
      : t('panel.allCovered')
  const pendingTone: Tone = snapshot.closed ? 'neutral' : uncovered > 0 ? 'amber' : 'green'

  return (
    <div
      data-dsh-mission-panel="aside"
      data-dsh-mission-aside=""
      style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
    >
      <span role="status" aria-live="polite" style={SR_ONLY}>
        {t(status.key)} · {t('card.acceptance')} {covered}/{total}
      </span>

      <div data-session-panel-row="" data-dsh-mission-aside-status="">
        <span data-row-part="body">
          <span data-row-part="icon" aria-hidden="true">
            <span style={{ width: 7, height: 7, borderRadius: 999, background: toneColor(status.tone) }} />
          </span>
          <span data-row-part="content" style={{ color: toneText(status.tone), fontWeight: 500 }}>{t(status.key)}</span>
        </span>
        <span data-row-part="trailing" style={{ fontVariantNumeric: 'tabular-nums' }}>{covered}/{total}</span>
      </div>

      <div
        data-dsh-mission-aside-goal=""
        title={snapshot.goal}
        style={{
          margin: '0 6px 5px 30px',
          display: '-webkit-box',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: 3,
          overflow: 'hidden',
          color: COLORS.text,
          fontSize: 12.5,
          fontWeight: 500,
          lineHeight: '18px',
          overflowWrap: 'anywhere',
        }}
      >
        {snapshot.goal}
      </div>

      <div data-dsh-mission-aside-coverage="" style={{ margin: '0 6px 5px 30px', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <CoverageRing tones={tones} covered={covered} total={total} size={20} label={ringLabel} />
        <span title={ringLabel} style={{ fontSize: 11.5, color: COLORS.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          {covered}/{total} {t('ring.caption')}
        </span>
        <span
          data-dsh-mission-aside-pending=""
          title={pending}
          style={{
            marginLeft: 'auto',
            fontSize: 11,
            fontWeight: 600,
            color: pendingTone === 'neutral' ? COLORS.muted : toneText(pendingTone),
            whiteSpace: 'nowrap',
          }}
        >
          {pending}
        </span>
      </div>

      {next.text !== '' && (
        <div
          data-dsh-mission-aside-next=""
          data-tone={next.tone}
          title={next.detail}
          role="note"
          aria-label={next.detail === undefined || next.detail === '' ? next.text : `${next.text} · ${next.detail}`}
          style={{
            margin: '0 6px 5px 30px',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            minWidth: 0,
            fontSize: 11.5,
            lineHeight: '17px',
            color: next.tone === 'neutral' ? COLORS.muted : toneText(next.tone),
          }}
        >
          <span aria-hidden="true" style={{ flex: 'none', width: 6, height: 6, borderRadius: 999, background: toneColor(next.tone) }} />
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{next.text}</span>
        </div>
      )}

      {staleError !== undefined && (
        <div
          data-dsh-mission-aside-stale=""
          title={staleError}
          style={{ margin: '0 6px 5px 30px', fontSize: 11, lineHeight: '16px', color: toneText('amber'), overflowWrap: 'anywhere' }}
        >
          {t('panel.staleRead')}
        </div>
      )}

      {onOpenSidebar !== undefined && (
        <div style={{ margin: '2px 6px 0', display: 'flex', minWidth: 0 }}>
          <button type="button" data-dsh-mission-aside-open="" onClick={() => { onOpenSidebar() }} style={PRIMARY_BUTTON}>
            {t('aside.open')}
          </button>
        </div>
      )}
    </div>
  )
}
