/**
 * The Mission section inside DSH's floating Session panel.
 *
 * The Session panel is a compact 280–360px aside shared with Environment, Context and
 * the background activities. This view follows that panel's own visual language: native
 * `data-session-panel-row` groups, 12–13px type, quiet metadata and chevron rows that
 * open the detail on demand. It never edits the ledger (the Host tools do that); its
 * interactions are expand/collapse, refresh and opening the full right-sidebar card.
 *
 * @module @jiyr0119/dsh-mission-deck/client/aside
 */
import { useId, useState, type CSSProperties, type JSX } from 'react'
import type { MissionSnapshot } from '../shared'
import { acceptanceState, acceptanceTone, coverageOf, statusOf } from './sections'
import { COLORS, LINK_TEXT, MONO, toneColor, toneText, type Tone } from './theme'
import { ProgressSegments } from './ui'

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

/** Empty-state expanded content uses the row content column, as the Session panel does. */
const EXPANDED: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: '2px 6px 8px 30px',
  minWidth: 0,
}

/** Quiet link-like row for panel-local controls. */
const LINK_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  minHeight: 24,
  padding: '0 4px',
  border: 0,
  borderRadius: 6,
  background: 'transparent',
  color: LINK_TEXT,
  font: 'inherit',
  fontSize: 11.5,
  lineHeight: '16px',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** Props of the pure aside view (the live panel wrapper supplies the snapshot and actions). */
export interface MissionAsideViewProps {
  /** Snapshot to render; never empty here. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Re-read the card now; the panel also polls every 2.5 s. */
  readonly onRefresh?: () => void
  /** Open the full card in the right-sidebar tab. */
  readonly onOpenSidebar?: () => void
  /** Last refresh error while an older snapshot is still on screen. */
  readonly staleError?: string
}

type GroupKey = 'acceptance' | 'plan' | 'evidence'

/**
 * One native Session-panel row that opens or closes its detail.
 * The row uses the platform's `data-session-panel-row` / `data-row-part` marks, so the
 * Session panel's own CSS supplies 28px rows, hover, focus-visible and the 13px type.
 */
function FoldRow({
  label,
  trailing,
  open,
  onToggle,
  controlsId,
}: {
  readonly label: string
  readonly trailing: string
  readonly open: boolean
  readonly onToggle: () => void
  readonly controlsId: string
}): JSX.Element {
  return (
    <div data-session-panel-row="" data-dsh-mission-fold="">
      <button
        type="button"
        data-row-part="body"
        aria-expanded={open}
        aria-controls={controlsId}
        aria-label={`${label} · ${trailing}`}
        onClick={onToggle}
        style={{ color: COLORS.muted, fontSize: 12, fontWeight: 500 }}
      >
        <span
          data-row-part="icon"
          aria-hidden="true"
          style={{ color: COLORS.faint, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .12s ease' }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 4l4 4-4 4" />
          </svg>
        </span>
        <span data-row-part="content">{label}</span>
      </button>
      <span data-row-part="trailing" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{trailing}</span>
    </div>
  )
}

/** Compact metric in the evidence detail. */
function Count({ label, value, tone = 'neutral' }: { readonly label: string, readonly value: number, readonly tone?: Tone }): JSX.Element {
  return (
    <span style={{ color: tone === 'neutral' ? COLORS.faint : toneText(tone), whiteSpace: 'nowrap' }}>
      {label} <span style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</span>
    </span>
  )
}

/**
 * Render the compact Mission section for the floating Session panel.
 * @param props - snapshot, translations and the two panel-local actions.
 * @returns the section body.
 */
export function MissionAsideView({ snapshot, t, onRefresh, onOpenSidebar, staleError }: MissionAsideViewProps): JSX.Element {
  const status = statusOf(snapshot)
  const { covered, total, percent } = coverageOf(snapshot)
  const baseId = useId().replace(/:/gu, '')
  const [open, setOpen] = useState<Record<GroupKey, boolean>>({ acceptance: false, plan: false, evidence: false })
  const toggle = (key: GroupKey): void => setOpen((previous) => ({ ...previous, [key]: !previous[key] }))
  const tones = snapshot.acceptance.map(acceptanceTone)
  const plan = snapshot.plan
  const records = snapshot.evidence.slice(-6)
  const evidenceFlags = (snapshot.counts.unverifiable ?? 0) > 0
  const summary = snapshot.closed
    ? snapshot.summary ?? ''
    : snapshot.uncovered.length > 0
      ? t('panel.remaining').replace('{n}', String(snapshot.uncovered.length))
      : t('panel.allCovered')
  const flags: string[] = []
  if (snapshot.review !== null) {
    flags.push(`${t('card.review')} · ${t(`review.${snapshot.review.status}`)}${snapshot.review.fresh ? '' : ` · ${t('review.stale')}`}`)
  }
  if (snapshot.closed && snapshot.outcome === 'delivered' && snapshot.acceptedBy !== null) {
    flags.push(`${t('card.accepted')}: ${t(`accepted.${snapshot.acceptedBy}`)}`)
  }
  if (snapshot.resumedFrom !== null) flags.push(`${t('card.resumed')} ${snapshot.resumedFrom}`)

  const acceptanceId = `${baseId}-acceptance`
  const planId = `${baseId}-plan`
  const evidenceId = `${baseId}-evidence`

  return (
    <div
      data-dsh-mission-panel="aside"
      data-dsh-mission-aside=""
      style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
    >
      <span role="status" aria-live="polite" style={SR_ONLY}>
        {t(status.key)} · {t('card.acceptance')} {covered}/{total}
      </span>

      <div data-session-panel-row="">
        <span data-row-part="body">
          <span data-row-part="icon" aria-hidden="true">
            <span style={{ width: 7, height: 7, borderRadius: 999, background: toneColor(status.tone) }} />
          </span>
          <span data-row-part="content" style={{ color: toneText(status.tone), fontWeight: 500 }}>{t(status.key)}</span>
        </span>
        <span data-row-part="trailing" style={{ fontVariantNumeric: 'tabular-nums' }}>{covered}/{total}</span>
      </div>

      <div
        title={snapshot.goal}
        style={{
          margin: '0 6px 5px 30px',
          display: '-webkit-box',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: 3,
          overflow: 'hidden',
          color: COLORS.text,
          fontSize: 12,
          lineHeight: '17px',
          overflowWrap: 'anywhere',
        }}
      >
        {snapshot.goal}
      </div>

      <div style={{ margin: '0 6px 5px 30px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <ProgressSegments tones={tones.length > 0 ? tones : ['neutral']} height={4} label={`${t('card.acceptance')} ${covered}/${total}`} />
      </div>

      {summary !== '' && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0, margin: '0 6px 4px 30px', fontSize: 12, lineHeight: '17px', color: COLORS.muted }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary}</span>
          {!snapshot.closed && <span style={{ flex: 'none', fontSize: 11, color: COLORS.faint, fontVariantNumeric: 'tabular-nums' }}>{percent}%</span>}
        </div>
      )}

      {flags.length > 0 && (
        <div style={{ margin: '0 6px 5px 30px', fontSize: 11, lineHeight: '16px', color: COLORS.faint, overflowWrap: 'anywhere' }}>
          {flags.join(' · ')}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 2, paddingTop: 2, borderTop: `0.5px solid ${COLORS.lineStrong}` }}>
        <FoldRow
          label={t('card.acceptance')}
          trailing={`${covered}/${total}`}
          open={open.acceptance}
          onToggle={() => { toggle('acceptance') }}
          controlsId={acceptanceId}
        />
        {open.acceptance && (
          <div id={acceptanceId} style={EXPANDED}>
            {snapshot.acceptance.map((item) => {
              const state = acceptanceState(item, t)
              return (
                <div key={item.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, minWidth: 0, padding: '2px 0' }}>
                  <span aria-hidden="true" style={{ flex: 'none', width: 12, textAlign: 'center', fontSize: 12, lineHeight: '18px', color: state.tone === 'neutral' ? COLORS.faint : toneText(state.tone) }}>
                    {state.mark}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: '18px', color: item.covered ? COLORS.muted : COLORS.text, overflowWrap: 'anywhere' }}>
                    {item.text}
                  </span>
                  {state.attention && (
                    <span style={{ flex: 'none', fontSize: 11, lineHeight: '18px', color: toneText('amber'), whiteSpace: 'nowrap' }}>{state.tail}</span>
                  )}
                  {!state.attention && !item.covered && <span style={SR_ONLY}>{state.tail}</span>}
                </div>
              )
            })}
          </div>
        )}

        {plan !== null && (
          <>
            <FoldRow
              label={t('card.plan')}
              trailing={`${t(`plan.${plan.status}`)} · ${t('card.steps').replace('{n}', String(plan.steps.length))}`}
              open={open.plan}
              onToggle={() => { toggle('plan') }}
              controlsId={planId}
            />
            {open.plan && (
              <div id={planId} style={EXPANDED}>
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {plan.steps.map((step, index) => (
                    <li key={step.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 5, minWidth: 0, fontSize: 12, lineHeight: '18px', color: COLORS.text }}>
                      <span style={{ flex: 'none', width: 14, fontFamily: MONO, fontSize: 10, lineHeight: '18px', color: COLORS.faint }}>{index + 1}.</span>
                      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{step.text}</span>
                    </li>
                  ))}
                </ol>
                <div style={{ marginTop: 3, fontSize: 11, lineHeight: '16px', color: COLORS.faint, overflowWrap: 'anywhere' }}>
                  <span style={{ fontWeight: 600 }}>{t('card.basis')}</span> · {plan.basis}
                </div>
              </div>
            )}
          </>
        )}

        {snapshot.evidence.length > 0 && (
          <>
            <FoldRow
              label={t('card.evidence')}
              trailing={String(snapshot.counts.evidence)}
              open={open.evidence}
              onToggle={() => { toggle('evidence') }}
              controlsId={evidenceId}
            />
            {open.evidence && (
              <div id={evidenceId} style={EXPANDED}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 8px', fontSize: 11, lineHeight: '16px' }}>
                  <Count label={t('card.measured')} value={snapshot.counts.measured} tone={snapshot.counts.measured > 0 ? 'green' : 'neutral'} />
                  <Count label={t('card.self')} value={snapshot.counts.self} tone={snapshot.counts.self > 0 ? 'amber' : 'neutral'} />
                  <Count label={t('card.stale')} value={snapshot.counts.stale} tone={snapshot.counts.stale > 0 ? 'amber' : 'neutral'} />
                  <Count label={t('card.unverifiable')} value={snapshot.counts.unverifiable ?? 0} tone={evidenceFlags ? 'amber' : 'neutral'} />
                </div>
                {records.map((record) => {
                  const unverifiable = record.unverifiable === true
                  const tone: Tone = unverifiable || record.stale || record.self ? 'amber' : 'neutral'
                  const meta = record.stale
                    ? t('card.stale')
                    : unverifiable
                      ? t('card.unverifiable')
                      : record.self
                        ? t('card.self')
                        : record.tip ?? ''
                  return (
                    <div
                      key={record.id}
                      title={record.note !== null && record.note !== record.ref ? record.note : record.ref}
                      style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0, padding: '2px 0' }}
                    >
                      <span style={{ flex: 'none', width: 34, fontFamily: MONO, fontSize: 10, color: tone === 'neutral' ? COLORS.muted : toneText(tone) }}>{record.kind}</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 11, color: COLORS.muted }}>
                        {record.ref}
                      </span>
                      {meta !== '' && <span style={{ flex: 'none', fontSize: 10.5, color: tone === 'neutral' ? COLORS.faint : toneText(tone), whiteSpace: 'nowrap' }}>{meta}</span>}
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      {staleError !== undefined && (
        <div title={staleError} style={{ margin: '4px 6px 0 30px', fontSize: 11, lineHeight: '16px', color: toneText('amber') }}>
          {t('panel.staleRead')}
        </div>
      )}

      {(onRefresh !== undefined || onOpenSidebar !== undefined) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, paddingTop: 4, paddingLeft: 6, paddingRight: 6, borderTop: `0.5px solid ${COLORS.line}` }}>
          {onRefresh !== undefined && (
            <button type="button" onClick={onRefresh} style={LINK_BUTTON}>
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.98" />
                <path d="M13.5 2.8v2.9h-2.9" />
              </svg>
              {t('panel.refresh')}
            </button>
          )}
          {onOpenSidebar !== undefined && (
            <button type="button" onClick={onOpenSidebar} style={{ ...LINK_BUTTON, marginLeft: 'auto' }}>
              {t('aside.openFull')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
