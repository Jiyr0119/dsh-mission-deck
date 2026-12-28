/**
 * Mission-domain sections shared by the chat card and the sidebar panel.
 *
 * The sections are pure snapshot views: no state, polling or Remote calls. The chat card
 * stacks them inside one surface; the sidebar wraps each section in its own surface so
 * the panel reads as a dashboard rather than a single chat bubble.
 *
 * @module @jiyr0119/dsh-mission-deck/client/sections
 */
import type { CSSProperties, JSX } from 'react'
import type { MissionSnapshot, PlanView } from '../shared'
import { COLORS, MONO, toneText, type Tone } from './theme'
import { Chip, Metric, ProgressSegments, SectionHeading } from './ui'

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

/** Status label and tone for one snapshot. */
export function statusOf(snapshot: MissionSnapshot): { key: string, tone: Tone } {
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

/** Tone for one acceptance segment: covered, needs attention, or nothing yet. */
export function acceptanceTone(item: MissionSnapshot['acceptance'][number]): Tone {
  if (item.covered) return 'green'
  if (item.expired || item.selfOnly || item.unverifiable === true) return 'amber'
  return 'neutral'
}

/** Mark and trailing label for one acceptance row, in priority order. */
export function acceptanceState(item: MissionSnapshot['acceptance'][number], t: (key: string) => string): {
  mark: string
  tone: Tone
  tail: string
  attention: boolean
} {
  if (item.covered) return { mark: '✓', tone: 'green', tail: item.evidence.join(', '), attention: false }
  if (item.expired) return { mark: '!', tone: 'amber', tail: t('card.expired'), attention: true }
  if (item.selfOnly) return { mark: '~', tone: 'amber', tail: t('card.self'), attention: true }
  if (item.unverifiable === true) return { mark: '?', tone: 'amber', tail: t('card.unverifiable'), attention: true }
  return { mark: '○', tone: 'neutral', tail: t('card.noEvidence'), attention: false }
}

/** Derive the percentage covered from the snapshot itself. */
export function coverageOf(snapshot: MissionSnapshot): { covered: number, total: number, percent: number } {
  const covered = snapshot.acceptance.filter((item) => item.covered).length
  const total = snapshot.acceptance.length
  return { covered, total, percent: total === 0 ? 0 : Math.round((covered / total) * 100) }
}

/** Props shared by the summary sections. */
export interface SectionProps {
  /** Snapshot to render. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
}

/** Goal, status, coverage and review flags. */
export function OverviewBlock({ snapshot, t, variant = 'chat' }: SectionProps & { readonly variant?: 'chat' | 'panel' }): JSX.Element {
  const { covered, total, percent } = coverageOf(snapshot)
  const status = statusOf(snapshot)
  const tones = snapshot.acceptance.map(acceptanceTone)
  const allCovered = total > 0 && covered === total
  const review = snapshot.review
  const reviewTone: Tone = review === null
    ? 'neutral'
    : review.status === 'passed' && review.fresh
      ? 'green'
      : review.status === 'objected' && review.fresh
        ? 'red'
        : 'amber'
  const goalStyles: CSSProperties = {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: variant === 'panel' ? 4 : 2,
    overflow: 'hidden',
    color: COLORS.text,
    fontSize: variant === 'panel' ? 14.5 : 13.5,
    fontWeight: 600,
    lineHeight: 1.5,
    overflowWrap: 'anywhere',
  }
  const summary = snapshot.closed
    ? null
    : snapshot.uncovered.length > 0
      ? t('panel.remaining').replace('{n}', String(snapshot.uncovered.length))
      : t('panel.allCovered')
  const hasFlags = review !== null
    || (snapshot.closed && snapshot.outcome === 'delivered' && snapshot.acceptedBy !== null)
    || snapshot.resumedFrom !== null
  return (
    <div data-dsh-mission-overview style={{ display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <Chip tone={status.tone} filled>{t(status.key)}</Chip>
        <span title={snapshot.id} style={{ marginLeft: 'auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 10.5, color: COLORS.faint }}>
          {snapshot.id} <span style={{ fontFamily: 'inherit' }}>· {t('card.frozen')}</span>
        </span>
      </div>

      <div title={snapshot.goal} style={goalStyles}>{snapshot.goal}</div>

      {hasFlags && (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          {review !== null && (
            <Chip tone={reviewTone} title={review.reason ?? undefined}>
              {t('card.review')} · {t(`review.${review.status}`)}{review.fresh ? '' : ` · ${t('review.stale')}`}
            </Chip>
          )}
          {snapshot.closed && snapshot.outcome === 'delivered' && snapshot.acceptedBy !== null && (
            <Chip>{t('card.accepted')}: {t(`accepted.${snapshot.acceptedBy}`)}</Chip>
          )}
          {snapshot.resumedFrom !== null && (
            <span style={{ fontSize: 10.5, color: COLORS.faint, whiteSpace: 'nowrap' }}>
              {t('card.resumed')} <span style={{ fontFamily: MONO }}>{snapshot.resumedFrom}</span>
            </span>
          )}
        </div>
      )}

      {review !== null && review.reason !== null && (
        <div title={review.reason} style={{ fontSize: 11, lineHeight: 1.5, color: COLORS.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {review.reason}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <div style={{ flex: 'none', minWidth: 64 }}>
          <div style={{ fontSize: 10.5, color: COLORS.faint, lineHeight: 1.3 }}>{t('card.acceptance')}</div>
          <div style={{ marginTop: 2, fontSize: 22, fontWeight: 650, lineHeight: 1.1, letterSpacing: '-.02em', color: allCovered ? toneText('green') : COLORS.text, fontVariantNumeric: 'tabular-nums' }}>
            {covered}<span style={{ fontSize: 12, fontWeight: 500, color: COLORS.faint }}>/{total}</span>
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 80, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <ProgressSegments tones={tones.length > 0 ? tones : ['neutral']} label={`${t('card.acceptance')} ${covered}/${total}`} />
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 11, lineHeight: 1.35, color: COLORS.muted, minWidth: 0 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {summary ?? ''}
            </span>
            <span style={{ flex: 'none', fontFamily: MONO, fontSize: 10.5, color: COLORS.faint }}>{percent}%</span>
          </div>
        </div>
      </div>

      {snapshot.closed && snapshot.summary !== null && (
        <div style={{ fontSize: 12, lineHeight: 1.55, color: COLORS.muted, borderLeft: `2px solid ${COLORS.lineStrong}`, paddingLeft: 10, overflowWrap: 'anywhere' }}>
          {snapshot.summary}
        </div>
      )}
    </div>
  )
}

/** Acceptance criteria with their evidence state. */
export function AcceptanceBlock({ snapshot, t }: SectionProps): JSX.Element {
  const { covered, total } = coverageOf(snapshot)
  return (
    <div data-dsh-mission-acceptance>
      <SectionHeading title={<>{t('card.acceptance')} <span style={{ fontFamily: MONO, fontSize: 10.5 }}>{covered}/{total}</span></>} />
      <div>
        {snapshot.acceptance.map((item, index) => {
          const state = acceptanceState(item, t)
          const tailStyle: CSSProperties = {
            flex: '0 1 auto',
            alignSelf: 'flex-start',
            marginTop: 1,
            maxWidth: '46%',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontFamily: MONO,
            fontSize: 10.5,
            lineHeight: 1.55,
            color: state.tone === 'neutral' ? COLORS.faint : toneText(state.tone),
          }
          return (
            <div
              key={item.id}
              data-dsh-acceptance-row
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '7px 0',
                borderTop: index === 0 ? 'none' : `1px solid ${COLORS.line}`,
                minWidth: 0,
              }}
            >
              <span style={{ flex: 'none', width: 16, paddingTop: 1, fontFamily: MONO, fontSize: 10, lineHeight: 1.75, textAlign: 'right', color: COLORS.faint }}>
                {item.id}
              </span>
              <span aria-hidden="true" style={{ flex: 'none', width: 12, textAlign: 'center', color: state.tone === 'neutral' ? COLORS.faint : toneText(state.tone), fontSize: 12.5, lineHeight: 1.55 }}>
                {state.mark}
              </span>
              <span style={{ flex: 1, minWidth: 0, color: item.covered ? COLORS.muted : COLORS.text, fontSize: 12.5, lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                {item.text}
              </span>
              {state.attention && <Chip tone={state.tone} title={state.tail} style={{ marginTop: 1 }}>{state.tail}</Chip>}
              {!state.attention && item.covered && state.tail !== '' && <span title={state.tail} style={tailStyle}>{state.tail}</span>}
              {!state.attention && !item.covered && <span style={SR_ONLY}>{state.tail}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Counts and the most recent evidence records. */
export function EvidenceBlock({ snapshot, t }: SectionProps): JSX.Element {
  const unverifiableCount = snapshot.counts.unverifiable ?? 0
  const records = snapshot.evidence.slice(-6)
  return (
    <div data-dsh-mission-evidence>
      <SectionHeading title={<>{t('card.evidence')} <span style={{ fontFamily: MONO, fontSize: 10.5 }}>{snapshot.counts.evidence}</span></>} />
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 10px', marginBottom: 6 }}>
        <Metric label={t('card.measured')} value={snapshot.counts.measured} tone={snapshot.counts.measured > 0 ? 'green' : 'neutral'} />
        <Metric label={t('card.self')} value={snapshot.counts.self} tone={snapshot.counts.self > 0 ? 'amber' : 'neutral'} />
        <Metric label={t('card.stale')} value={snapshot.counts.stale} tone={snapshot.counts.stale > 0 ? 'amber' : 'neutral'} />
        <Metric label={t('card.unverifiable')} value={unverifiableCount} tone={unverifiableCount > 0 ? 'amber' : 'neutral'} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {records.map((record) => {
          const unverifiable = record.unverifiable === true
          const tone: Tone = unverifiable || record.stale || record.self ? 'amber' : 'neutral'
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
          const note = record.note !== null && record.note.trim() !== '' && record.note !== record.ref ? record.note : null
          return (
            <div key={record.id} style={{ minWidth: 0 }}>
              <div
                data-dsh-evidence-row
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 8px',
                  borderRadius: 8,
                  fontSize: 11.5,
                  minWidth: 0,
                  background: flagged ? `color-mix(in srgb, ${COLORS.amber} 8%, transparent)` : 'transparent',
                  boxShadow: flagged ? `inset 2px 0 0 ${COLORS.amber}` : 'none',
                }}
              >
                <span style={{ flex: 'none', minWidth: 44, fontFamily: MONO, fontSize: 10, color: tone === 'neutral' ? COLORS.muted : toneText(tone) }}>
                  {record.kind}
                </span>
                <span title={record.ref} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, color: COLORS.muted }}>
                  {record.ref}
                </span>
                <span style={{ flex: 'none', fontFamily: meta.length > 0 && meta !== t('card.self') && meta !== t('card.stale') && meta !== t('card.unverifiable') ? MONO : undefined, fontSize: 10.5, color: tone === 'neutral' ? COLORS.faint : toneText(tone), whiteSpace: 'nowrap' }}>
                  {meta}
                </span>
              </div>
              {note !== null && (
                <div style={{ padding: '2px 8px 3px 60px', fontSize: 10.5, lineHeight: 1.5, color: COLORS.faint, overflowWrap: 'anywhere' }}>
                  {note}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Recorded plan, rendered as a compact numbered list. */
export function PlanBlock({ plan, t }: { readonly plan: PlanView, readonly t: (key: string) => string }): JSX.Element {
  const tone: Tone = plan.status === 'approved' ? 'green' : plan.status === 'rejected' ? 'red' : plan.status === 'pending' ? 'amber' : 'neutral'
  return (
    <div data-dsh-mission-plan>
      <SectionHeading
        title={<>{t('card.plan')} <span style={{ fontFamily: MONO, fontSize: 10.5 }}>#{plan.planId}</span></>}
        trailing={(
          <>
            <Chip tone={tone}>{t(`plan.${plan.status}`)}</Chip>
            <span style={{ fontSize: 10.5, color: COLORS.faint }}>{t('card.steps').replace('{n}', String(plan.steps.length))}</span>
          </>
        )}
      />
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {plan.steps.map((step, index) => (
          <li key={step.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
            <span style={{ flex: 'none', width: 18, height: 18, marginTop: 1, borderRadius: 999, background: `color-mix(in srgb, ${COLORS.muted} 15%, transparent)`, color: COLORS.muted, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 10, lineHeight: 1 }}>
              {index + 1}
            </span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 1.55, color: COLORS.text, overflowWrap: 'anywhere' }}>{step.text}</span>
          </li>
        ))}
      </ol>
      <div style={{ marginTop: 8, fontSize: 10.5, lineHeight: 1.55, color: COLORS.faint, overflowWrap: 'anywhere' }}>
        <span style={{ fontWeight: 600 }}>{t('card.basis')}</span> · {plan.basis}
      </div>
    </div>
  )
}

/** Previous missions, as a compact footer list. */
export function HistoryBlock({ snapshot, t }: SectionProps): JSX.Element {
  return (
    <div data-dsh-mission-history>
      <SectionHeading title={t('card.history')} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {snapshot.history.map((item) => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 10.5, color: COLORS.faint, minWidth: 0 }}>
            <span style={{ flex: 'none', fontFamily: MONO }}>{item.id}</span>
            <span style={{ flex: 'none' }}>{item.outcome === null ? t('card.closed') : t(`status.${item.outcome}`)}</span>
            <span style={{ flex: 'none', marginLeft: 'auto', fontFamily: MONO }}>{item.covered}/{item.total}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
