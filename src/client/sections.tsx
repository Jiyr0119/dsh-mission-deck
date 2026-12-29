/**
 * Presentational blocks of the v0.10 live sidebar card.
 *
 * Everything here is a pure view over a `MissionSnapshot` plus the interaction state
 * owned by `panel.tsx`: no timers, no polling, no DOM reads and no Remote calls. The
 * sidebar composes these blocks inside its own surfaces; `test/panel.test.tsx` renders
 * them directly with fixed snapshots. Every color comes from the host's semantic theme
 * tokens (see `theme.ts`) and every label goes through `t()` (see `locales.ts`).
 *
 * The v0.10 split keeps the interesting decisions in `derived.ts` (evidence status,
 * acceptance reasons, list filters, the next-step priority and selection
 * reconciliation), so this module only decides markup and geometry.
 *
 * @module @jiyr0119/dsh-mission-deck/client/sections
 */
import type { CSSProperties, JSX } from 'react'
import type { AcceptanceView, EvidenceView, MissionSnapshot, PlanView, ReviewView } from '../shared'
import {
  acceptanceReason,
  coverageOf,
  evidenceListOf,
  evidenceStatus,
  filterAcceptance,
  nextStepOf,
  type AcceptanceFilter,
  type EvidenceFilter,
  type EvidenceStatus,
  type NextStep,
  type UncoveredItem,
} from './derived'
import { COLORS, LINK_TEXT, MONO, tint, toneColor, toneText, type Tone } from './theme'
import { Chip } from './ui'
import { CoverageRing, EvidenceComposition, type EvidenceCompositionCounts } from './viz'

/** Stable ids used by `aria-controls` / `aria-labelledby` inside one live sidebar card. */
export const ACCEPTANCE_LIST_ID = 'dsh-acceptance-list'
export const ACCEPTANCE_HEADING_ID = 'dsh-acceptance-heading'
export const EVIDENCE_LIST_ID = 'dsh-evidence-list'
export const EVIDENCE_HEADING_ID = 'dsh-evidence-heading'

/** Fill `{name}` placeholders in one localized template. Unknown placeholders stay intact. */
export function fill(template: string, params: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/gu, (match, key: string) => {
    const value = params[key]
    return value === undefined ? match : String(value)
  })
}

/** Short local ledger time, `MM-DD HH:mm` (never a relative "x minutes ago" phrase). */
export function shortAt(value: string): string {
  if (typeof value !== 'string' || value === '') return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Status label and tone for one snapshot; same rules as the floating aside summary. */
export function statusOf(snapshot: MissionSnapshot): { key: string; tone: Tone } {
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

/** Tone for one coverage-ring segment: covered, needs attention, or nothing yet. */
export function acceptanceTone(item: AcceptanceView): Tone {
  switch (acceptanceReason(item)) {
    case 'covered': return 'green'
    case 'expired':
    case 'selfOnly':
    case 'unverifiable': return 'amber'
    default: return 'neutral'
  }
}

/**
 * Mark, tone and trailing text for one acceptance row (kept for compatibility with
 * older callers; the interactive row uses {@link acceptanceTagOf} via the same reason).
 */
export function acceptanceState(item: AcceptanceView, t: (key: string) => string): {
  mark: string
  tone: Tone
  tail: string
  attention: boolean
} {
  switch (acceptanceReason(item)) {
    case 'covered': return { mark: '✓', tone: 'green', tail: item.evidence.join(', '), attention: false }
    case 'expired': return { mark: '!', tone: 'amber', tail: t('card.expired'), attention: true }
    case 'selfOnly': return { mark: '~', tone: 'amber', tail: t('card.self'), attention: true }
    case 'unverifiable': return { mark: '?', tone: 'amber', tail: t('card.unverifiable'), attention: true }
    default: return { mark: '○', tone: 'neutral', tail: t('card.noEvidence'), attention: false }
  }
}

// ---------------------------------------------------------------------------
// Small shared styles and inline glyphs
// ---------------------------------------------------------------------------

const HEAD_ROW: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: '6px 8px',
  minWidth: 0,
  marginBottom: 9,
}

const H2: CSSProperties = {
  margin: 0,
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '.02em',
  lineHeight: 1.4,
  color: COLORS.text,
}

const CHIP_ROW: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  marginBottom: 10,
  minWidth: 0,
}

const LINK_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 28,
  padding: '0 6px',
  margin: '-3px -2px',
  border: 0,
  borderRadius: 6,
  background: 'transparent',
  color: LINK_TEXT,
  fontFamily: 'inherit',
  fontSize: 11.5,
  fontWeight: 600,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}

const SOFT_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  minHeight: 28,
  height: 28,
  padding: '0 9px',
  border: `1px solid ${tint(COLORS.accent, 32)}`,
  borderRadius: 8,
  background: tint(COLORS.accent, 10),
  color: LINK_TEXT,
  fontFamily: 'inherit',
  fontSize: 11.5,
  fontWeight: 600,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}

const MINI_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 3,
  height: 28,
  minHeight: 28,
  padding: '0 6px',
  border: `1px solid ${COLORS.line}`,
  borderRadius: 7,
  background: COLORS.surface,
  color: COLORS.muted,
  fontFamily: 'inherit',
  fontSize: 11,
  fontWeight: 500,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}

const EMPTY_BOX: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
  padding: '16px 10px 14px',
  border: `1px dashed ${COLORS.lineStrong}`,
  borderRadius: 10,
  background: COLORS.raised,
  textAlign: 'center',
  minWidth: 0,
}

const EMPTY_ACTIONS: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  gap: 6,
  marginTop: 4,
}

type IconName =
  | 'alert'
  | 'check'
  | 'lock'
  | 'refresh'
  | 'info'
  | 'copy'
  | 'file'
  | 'clock'
  | 'chevronRight'
  | 'chevronDown'
  | 'chevronUp'

/** Decorative 16px glyph; every icon sits next to text or inside an aria-hidden mark. */
function Icon({ name, size = 14 }: { readonly name: IconName; readonly size?: number }): JSX.Element {
  const base = {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
  }
  switch (name) {
    case 'alert':
      return <svg {...base}><path d="M8 2.3 14.2 13.2H1.8L8 2.3Z" /><path d="M8 6.4v3.3" /><path d="M8 11.6v.1" /></svg>
    case 'check':
      return <svg {...base}><path d="M8 1.8 13 3.8v4.1c0 3-2.1 4.9-5 6.3-2.9-1.4-5-3.3-5-6.3V3.8L8 1.8Z" /><path d="m5.6 7.9 1.7 1.7 3.2-3.4" /></svg>
    case 'lock':
      return <svg {...base}><rect x="3.2" y="7" width="9.6" height="6.8" rx="1.8" /><path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" /></svg>
    case 'refresh':
      return <svg {...base}><path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.98" /><path d="M13.5 2.8v2.9h-2.9" /></svg>
    case 'info':
      return <svg {...base}><circle cx="8" cy="8" r="6" /><path d="M8 7.2v3.6" /><path d="M8 5.2v.1" /></svg>
    case 'copy':
      return <svg {...base}><rect x="5.4" y="5.4" width="8" height="8" rx="1.6" /><path d="M10.6 5.4V4.2a1.6 1.6 0 0 0-1.6-1.6H4.2a1.6 1.6 0 0 0-1.6 1.6V9a1.6 1.6 0 0 0 1.6 1.6h1.2" /></svg>
    case 'file':
      return <svg {...base}><path d="M4 1.8h5l3 3v9.4H4V1.8Z" /><path d="M9 1.8v3h3" /></svg>
    case 'clock':
      return <svg {...base}><circle cx="8" cy="8" r="6" /><path d="M8 4.6V8l2.2 1.3" /></svg>
    case 'chevronRight':
      return <svg {...base}><path d="m6 4 4 4-4 4" /></svg>
    case 'chevronDown':
      return <svg {...base}><path d="m4 6 4 4 4-4" /></svg>
    case 'chevronUp':
      return <svg {...base}><path d="m4 10 4-4 4 4" /></svg>
  }
}

/** Decorative tone swatch used in legends, chips and counts. */
function Swatch({ kind }: { readonly kind: EvidenceStatus | 'covered' | 'empty' }): JSX.Element {
  const base: CSSProperties = { width: 8, height: 8, borderRadius: 2, flex: 'none', display: 'inline-block' }
  if (kind === 'covered' || kind === 'measured') return <span aria-hidden="true" style={{ ...base, background: COLORS.green }} />
  if (kind === 'empty') return <span aria-hidden="true" style={{ ...base, background: COLORS.idle }} />
  if (kind === 'self') {
    return <span aria-hidden="true" style={{ ...base, background: `color-mix(in srgb, ${COLORS.amber} 55%, ${COLORS.raised})`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${COLORS.amber} 80%, ${COLORS.text})` }} />
  }
  if (kind === 'unverifiable') {
    return <span aria-hidden="true" style={{ ...base, backgroundColor: tint(COLORS.amber, 14), backgroundImage: `repeating-linear-gradient(135deg, ${COLORS.amber} 0 1.5px, transparent 1.5px 4px)` }} />
  }
  return <span aria-hidden="true" style={{ ...base, background: COLORS.amber }} />
}

/** One pill tag used by acceptance rows and evidence rows. */
function StateTag({ mark, label, tone, title }: { readonly mark: string; readonly label: string; readonly tone: Tone; readonly title?: string }): JSX.Element {
  const color = toneColor(tone)
  return (
    <span
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        height: 20,
        padding: '0 6px',
        borderRadius: 999,
        border: `1px solid ${tone === 'neutral' ? COLORS.line : tint(color, 32)}`,
        background: tone === 'neutral' ? COLORS.surface : tint(color, 10),
        color: tone === 'neutral' ? COLORS.muted : toneText(tone),
        fontSize: 11,
        fontWeight: 600,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        flex: 'none',
      }}
    >
      <span aria-hidden="true" style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, lineHeight: 1 }}>{mark}</span>
      {label}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Overview + next step
// ---------------------------------------------------------------------------

const REASON_MARK: Record<UncoveredItem['reason'], string> = {
  selfOnly: '~',
  expired: '!',
  unverifiable: '?',
  none: '○',
}

type NextTone = 'amber' | 'green' | 'red' | 'neutral'

/** Tone → container colors for the next-step callout. Neutral is quiet, never an alert. */
function nextToneStyle(tone: NextTone): CSSProperties {
  if (tone === 'neutral') {
    return {
      border: `1px solid ${COLORS.line}`,
      borderLeft: `3px solid ${COLORS.idle}`,
      background: COLORS.raised,
    }
  }
  const color = toneColor(tone)
  return {
    border: `1px solid ${tint(color, 32)}`,
    borderLeft: `3px solid ${color}`,
    background: `color-mix(in srgb, ${color} 7%, ${COLORS.surface})`,
  }
}

/** Header of the next-step callout: decorative icon, kicker, title and subtitle. */
function NextHead({
  tone,
  icon,
  kicker,
  title,
  sub,
}: {
  readonly tone: NextTone
  readonly icon: IconName
  readonly kicker: string
  readonly title: string
  readonly sub: string
}): JSX.Element {
  const color = tone === 'neutral' ? COLORS.idle : toneColor(tone)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          width: 27,
          height: 27,
          borderRadius: 8,
          border: `1px solid ${tone === 'neutral' ? COLORS.line : tint(color, 32)}`,
          background: tone === 'neutral' ? COLORS.surface : tint(color, 10),
          color: tone === 'neutral' ? COLORS.muted : toneText(tone),
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flex: 'none',
        }}
      >
        <Icon name={icon} size={15} />
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <p style={{ margin: 0, fontSize: 11, fontWeight: 600, letterSpacing: '.04em', lineHeight: 1.4, color: tone === 'neutral' ? COLORS.muted : toneText(tone) }}>
          {kicker}
        </p>
        <p style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 600, lineHeight: 1.45, color: COLORS.text, overflowWrap: 'anywhere' }}>
          {title}
        </p>
        {sub !== '' && (
          <p style={{ margin: '2px 0 0', fontSize: 11.5, lineHeight: 1.55, color: COLORS.muted, overflowWrap: 'anywhere' }}>
            {sub}
          </p>
        )}
      </div>
    </div>
  )
}

/** Locatable uncovered items shared by the uncovered and review callouts. */
function NextItems({
  items,
  t,
  onGotoAcceptance,
}: {
  readonly items: readonly UncoveredItem[]
  readonly t: (key: string) => string
  readonly onGotoAcceptance?: (id: number) => void
}): JSX.Element | null {
  if (items.length === 0) return null
  return (
    <div data-dsh-next-items style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          data-dsh-next-item={item.id}
          onClick={() => { onGotoAcceptance?.(item.id) }}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            width: '100%',
            minWidth: 0,
            minHeight: 44,
            padding: '6px 8px',
            textAlign: 'left',
            border: `1px solid ${COLORS.line}`,
            borderRadius: 8,
            background: COLORS.raised,
            color: COLORS.text,
            fontFamily: 'inherit',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              flex: 'none',
              width: 22,
              height: 22,
              marginTop: 1,
              borderRadius: 6,
              background: tint(COLORS.amber, 14),
              color: toneText('amber'),
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: MONO,
              fontSize: 12,
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            {REASON_MARK[item.reason]}
          </span>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.5, overflowWrap: 'anywhere', color: COLORS.text }}>
              <span style={{ fontFamily: MONO, color: toneText('amber'), marginRight: 5 }}>#{item.id}</span>
              {item.text}
            </span>
            <span style={{ fontSize: 11.5, lineHeight: 1.5, color: COLORS.muted, overflowWrap: 'anywhere' }}>
              {t(`next.reason.${item.reason}`)}
            </span>
          </span>
          <span
            aria-hidden="true"
            style={{ flex: 'none', alignSelf: 'center', display: 'inline-flex', alignItems: 'center', gap: 1, fontSize: 11, fontWeight: 600, color: toneText('amber'), whiteSpace: 'nowrap' }}
          >
            {t('next.item.locate')}
            <Icon name="chevronRight" size={12} />
          </span>
        </button>
      ))}
    </div>
  )
}

/** Props of the next-step callout: a snapshot, the translator and the locate action. */
export interface NextStepBlockProps {
  /** Snapshot to derive the next step from. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Focus and select one acceptance criterion (called by the locatable items). */
  readonly onGotoAcceptance?: (id: number) => void
}

/**
 * The "next step" callout: always derived from the snapshot, never stored.
 *
 * Priority comes from `nextStepOf`: closed → blocking review (only when the close policy
 * requires a review) → uncovered items → ready to close → waiting (review / user /
 * unknown). Colors follow the DSH tokens, and every tone also carries a full sentence
 * so the meaning never rests on color alone.
 * @param props - snapshot, translator and locate callback.
 * @returns the callout, or null for an empty snapshot.
 */
export function NextStepBlock({ snapshot, t, onGotoAcceptance }: NextStepBlockProps): JSX.Element | null {
  const step: NextStep = nextStepOf(snapshot)
  if (step.kind === 'empty') return null

  const rootStyle = (tone: NextTone): CSSProperties => ({
    padding: '10px 12px 11px',
    borderRadius: 10,
    display: 'flex',
    flexDirection: 'column',
    gap: 9,
    minWidth: 0,
    ...nextToneStyle(tone),
  })

  if (step.kind === 'uncovered') {
    return (
      <div data-dsh-next-step data-dsh-next-kind="uncovered" data-dsh-next-tone="amber" style={rootStyle('amber')}>
        <NextHead
          tone="amber"
          icon="alert"
          kicker={t('next.kicker')}
          title={fill(t('next.uncovered.title'), { n: step.items.length })}
          sub={t('next.uncovered.sub')}
        />
        <NextItems items={step.items} t={t} onGotoAcceptance={onGotoAcceptance} />
      </div>
    )
  }

  if (step.kind === 'review') {
    const tone: NextTone = step.reviewState === 'objected' ? 'red' : 'amber'
    const titleKey = step.reviewState === 'objected'
      ? 'next.review.objected'
      : step.reviewState === 'requested'
        ? 'next.review.requested'
        : 'next.review.stale'
    const footKey = step.reviewState === 'objected'
      ? 'next.review.foot.objected'
      : step.reviewState === 'requested'
        ? 'next.review.foot.pending'
        : 'next.review.foot.stale'
    const review = step.review
    const reviewChip = `${t('card.review')} · ${t(`review.${review.status}`)}${review.fresh !== false ? '' : ` · ${t('review.stale')}`}`
    const reason = review.reason !== null && review.reason.trim() !== '' ? review.reason : null
    const fix = review.fix !== null && review.fix.trim() !== '' ? review.fix : null
    const labelColor = tone === 'red' ? toneText('red') : toneText('amber')
    return (
      <div data-dsh-next-step data-dsh-next-kind="review" data-dsh-next-tone={tone} data-dsh-review-state={step.reviewState} style={rootStyle(tone)}>
        <NextHead
          tone={tone}
          icon={step.reviewState === 'objected' ? 'alert' : 'refresh'}
          kicker={t('next.kicker')}
          title={t(titleKey)}
          sub={fill(t('next.review.sub'), { covered: step.covered, total: step.total })}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 11.5, color: COLORS.muted }}>
          <span style={{ fontWeight: 600 }}>{t('next.review.status')}</span>
          <Chip tone={tone === 'red' ? 'red' : 'amber'}>{reviewChip}</Chip>
        </div>
        {reason !== null && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '7px 9px', border: `1px solid ${COLORS.line}`, borderRadius: 8, background: COLORS.raised, minWidth: 0 }}>
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.03em', color: labelColor }}>{t('next.review.reason')}</span>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: COLORS.text, overflowWrap: 'anywhere' }}>{reason}</p>
          </div>
        )}
        {fix !== null && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '7px 9px', border: `1px solid ${COLORS.line}`, borderRadius: 8, background: COLORS.raised, minWidth: 0 }}>
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.03em', color: labelColor }}>{t('next.review.fix')}</span>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: COLORS.text, overflowWrap: 'anywhere' }}>{fix}</p>
          </div>
        )}
        <NextItems items={step.items} t={t} onGotoAcceptance={onGotoAcceptance} />
        <p style={{ margin: 0, fontSize: 11, lineHeight: 1.5, color: COLORS.muted, overflowWrap: 'anywhere' }}>{t(footKey)}</p>
      </div>
    )
  }

  if (step.kind === 'ready') {
    return (
      <div data-dsh-next-step data-dsh-next-kind="ready" data-dsh-next-tone="green" style={rootStyle('green')}>
        <NextHead
          tone="green"
          icon="check"
          kicker={t('next.kicker')}
          title={t('next.ready.title')}
          sub={fill(t('next.ready.sub'), { covered: step.covered, total: step.total, measured: step.measured })}
        />
      </div>
    )
  }

  if (step.kind === 'waiting') {
    const waiting = step.reason === 'review'
      ? { title: t('next.waiting.title'), sub: t('next.waiting.sub') }
      : step.reason === 'user'
        ? { title: t('next.waiting.user.title'), sub: t('next.waiting.user.sub') }
        : { title: t('next.waiting.unknown.title'), sub: t('next.waiting.unknown.sub') }
    return (
      <div data-dsh-next-step data-dsh-next-kind="waiting" data-dsh-wait-reason={step.reason} data-dsh-next-tone="amber" style={rootStyle('amber')}>
        <NextHead
          tone="amber"
          icon="refresh"
          kicker={t('next.kicker')}
          title={waiting.title}
          sub={waiting.sub}
        />
      </div>
    )
  }

  // step.kind === 'closed'
  const outcomeLabel = step.outcome === null ? t('card.closed') : t(`status.${step.outcome}`)
  const summary = step.summary !== null && step.summary.trim() !== '' ? step.summary : null
  return (
    <div data-dsh-next-step data-dsh-next-kind="closed" data-dsh-next-tone="neutral" style={rootStyle('neutral')}>
      <NextHead
        tone="neutral"
        icon="lock"
        kicker={t('next.closed.kicker')}
        title={fill(t('next.closed.title'), { outcome: outcomeLabel })}
        sub={fill(t('next.closed.sub'), { time: shortAt(step.at), covered: step.covered, total: step.total })}
      />
      {summary !== null && (
        <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: COLORS.text, overflowWrap: 'anywhere' }}>{summary}</p>
      )}
      <p style={{ margin: 0, fontSize: 11, lineHeight: 1.5, color: COLORS.muted, overflowWrap: 'anywhere' }}>{t('next.closed.foot')}</p>
    </div>
  )
}

/** Props of the overview card content. */
export interface MissionOverviewProps {
  /** Snapshot to summarize. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Locate one acceptance criterion from the next-step callout. */
  readonly onGotoAcceptance?: (id: number) => void
}

/** Tone for the small review chip in the overview status line. */
function reviewToneOf(review: ReviewView): Tone {
  if (review.status === 'passed' && review.fresh !== false) return 'green'
  if (review.status === 'objected' && review.fresh !== false) return 'red'
  return 'amber'
}

/**
 * Overview card content: segmented coverage ring, status, goal, review/acceptance
 * markers, visible color legend with counts, and the derived next step.
 * @param props - snapshot, translator and next-step locate callback.
 * @returns the overview content wrapped in `data-dsh-mission-overview`.
 */
export function MissionOverview({ snapshot, t, onGotoAcceptance }: MissionOverviewProps): JSX.Element {
  const { covered, total, attention, empty } = coverageOf(snapshot)
  const status = statusOf(snapshot)
  const tones = snapshot.acceptance.map(acceptanceTone)
  const review = snapshot.review
  const accepted = snapshot.closed && snapshot.outcome === 'delivered' && snapshot.acceptedBy !== null
  const ringLabel = fill(t('ring.aria'), { covered, total, attention, empty })
  const legend = [
    { tone: 'covered' as const, label: t('ring.covered'), count: covered },
    { tone: 'stale' as const, label: t('ring.attention'), count: attention },
    { tone: 'empty' as const, label: t('ring.empty'), count: empty },
  ]
  return (
    <div data-dsh-mission-overview style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, minWidth: 0 }}>
        <CoverageRing
          tones={tones}
          covered={covered}
          total={total}
          size={64}
          caption={t('ring.caption')}
          label={ringLabel}
        />
        <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            <Chip tone={status.tone} filled>{t(status.key)}</Chip>
            {review !== null && (
              <Chip tone={reviewToneOf(review)} title={review.reason ?? undefined}>
                {t('card.review')} · {t(`review.${review.status}`)}{review.fresh !== false ? '' : ` · ${t('review.stale')}`}
              </Chip>
            )}
            {accepted && (
              <Chip>{t('card.accepted')}: {t(`accepted.${snapshot.acceptedBy as 'user' | 'auto'}`)}</Chip>
            )}
            <span
              title={snapshot.id}
              style={{ marginLeft: 'auto', minWidth: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 10.5, color: COLORS.faint }}
            >
              {snapshot.id}
            </span>
          </div>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.04em', color: COLORS.muted }}>{t('card.goal')}</span>
          <p
            title={snapshot.goal}
            style={{
              margin: 0,
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: 4,
              overflow: 'hidden',
              color: COLORS.text,
              fontSize: 13.5,
              fontWeight: 600,
              lineHeight: 1.55,
              overflowWrap: 'anywhere',
            }}
          >
            {snapshot.goal}
          </p>
          {snapshot.resumedFrom !== null && (
            <span style={{ fontSize: 10.5, color: COLORS.faint, overflowWrap: 'anywhere' }}>
              {t('card.resumed')} <span style={{ fontFamily: MONO }}>{snapshot.resumedFrom}</span>
            </span>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', minWidth: 0, fontSize: 11, lineHeight: 1.45, color: COLORS.muted }}>
        {legend.map((entry) => (
          <span key={entry.tone} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
            <Swatch kind={entry.tone} />
            {entry.label} {entry.count}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', whiteSpace: 'nowrap', color: COLORS.muted }}>
          {fill(t('card.summaryCounts'), { acceptance: total, evidence: snapshot.counts.evidence })}
        </span>
      </div>

      <NextStepBlock snapshot={snapshot} t={t} onGotoAcceptance={onGotoAcceptance} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Acceptance
// ---------------------------------------------------------------------------

/** Filter definitions for acceptance rows, in display order. */
const ACCEPTANCE_FILTERS: readonly { readonly value: AcceptanceFilter; readonly key: string }[] = [
  { value: 'all', key: 'acc.filter.all' },
  { value: 'uncovered', key: 'acc.filter.uncovered' },
  { value: 'covered', key: 'acc.filter.covered' },
]

/** Label + mark pair for one acceptance row's state tag. */
function acceptanceTagOf(item: AcceptanceView, t: (key: string) => string): { mark: string; label: string; tone: Tone; attention: boolean } {
  switch (acceptanceReason(item)) {
    case 'covered': return { mark: '✓', label: t('ring.covered'), tone: 'green', attention: false }
    case 'expired': return { mark: '!', label: t('card.expired'), tone: 'amber', attention: true }
    case 'selfOnly': return { mark: '~', label: t('card.self'), tone: 'amber', attention: true }
    case 'unverifiable': return { mark: '?', label: t('card.unverifiable'), tone: 'amber', attention: true }
    default: return { mark: '○', label: t('card.noEvidence'), tone: 'neutral', attention: false }
  }
}

/** Props of the interactive acceptance card. */
export interface AcceptanceSectionProps {
  /** Snapshot to render. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Selected acceptance id, or null. */
  readonly selectedAccId?: number | null
  /** Active acceptance filter. */
  readonly accFilter?: AcceptanceFilter
  /** Acceptance ids claimed by the focused evidence record (highlighted, not hidden). */
  readonly highlightedAccIds?: readonly number[] | null
  /** Id of the focused evidence record, shown in each linked row's marker. */
  readonly linkedEvidenceId?: string | null
  /** Toggle one acceptance row. */
  readonly onSelect?: (id: number) => void
  /** Change the acceptance filter. */
  readonly onFilter?: (filter: AcceptanceFilter) => void
  /** Reset the acceptance filter to `all` (empty-state button). */
  readonly onClearFilter?: () => void
  /** Id of the evidence list controlled by the filter and referenced by each row. */
  readonly evidenceListId?: string
  /** Id of the acceptance list controlled by the filter chips. */
  readonly acceptanceListId?: string
  /** Id of the section heading. */
  readonly headingId?: string
}

/**
 * Acceptance card: filter chips with counts and one interactive button per criterion.
 *
 * Rows toggle selection through `aria-pressed`; covered criteria are visually quieter,
 * uncovered criteria keep the stronger text, and each row carries a text state tag (the
 * mark and label are never color-only). When evidence is focused, its linked criteria
 * stay visible and get a tinted highlight plus an "eX points here" marker.
 * @param props - snapshot, interaction state and callbacks.
 * @returns the acceptance card content.
 */
export function AcceptanceSection({
  snapshot,
  t,
  selectedAccId = null,
  accFilter = 'all',
  highlightedAccIds = null,
  linkedEvidenceId = null,
  onSelect,
  onFilter,
  onClearFilter,
  evidenceListId = EVIDENCE_LIST_ID,
  acceptanceListId = ACCEPTANCE_LIST_ID,
  headingId = ACCEPTANCE_HEADING_ID,
}: AcceptanceSectionProps): JSX.Element {
  const { covered, total } = coverageOf(snapshot)
  const uncovered = total - covered
  const filtered = filterAcceptance(snapshot.acceptance, accFilter)
  const highlighted = highlightedAccIds === null ? null : new Set(highlightedAccIds)
  const counts: Record<AcceptanceFilter, number> = { all: total, uncovered, covered }
  return (
    <section data-dsh-mission-acceptance aria-labelledby={headingId} style={{ minWidth: 0 }}>
      <div style={HEAD_ROW}>
        <h2 id={headingId} tabIndex={-1} data-dsh-acceptance-heading style={H2}>{t('card.acceptance')}</h2>
        <span style={{ marginLeft: 'auto', fontSize: 11.5, color: COLORS.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          <b style={{ fontFamily: MONO, fontWeight: 600, color: COLORS.text }}>{covered}</b>
          {' / '}
          {total}
          {' '}
          {t('ring.covered')}
        </span>
      </div>

      <div role="group" aria-label={t('acc.filter.aria')} style={CHIP_ROW}>
        {ACCEPTANCE_FILTERS.map((filter) => {
          const active = accFilter === filter.value
          return (
            <button
              key={filter.value}
              type="button"
              data-dsh-acc-filter={filter.value}
              aria-pressed={active}
              aria-controls={acceptanceListId}
              onClick={() => { onFilter?.(filter.value) }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 28,
                minHeight: 28,
                padding: '0 9px',
                borderRadius: 999,
                border: `1px solid ${active ? COLORS.accent : COLORS.line}`,
                background: active ? tint(COLORS.accent, 12) : 'transparent',
                color: active ? COLORS.text : COLORS.muted,
                fontFamily: 'inherit',
                fontSize: 11.5,
                fontWeight: active ? 600 : 500,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {t(filter.key)}
              <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: active ? 600 : 500, color: active ? toneText('accent') : COLORS.muted }}>{counts[filter.value]}</span>
            </button>
          )
        })}
      </div>

      <div id={acceptanceListId} data-dsh-acceptance-list style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        {filtered.length === 0 && (
          <div data-dsh-acc-empty style={EMPTY_BOX}>
            <span aria-hidden="true" style={{ width: 32, height: 32, marginBottom: 2, border: `1px dashed ${COLORS.lineStrong}`, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: COLORS.muted }}>
              <Icon name="info" size={15} />
            </span>
            <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: COLORS.text, overflowWrap: 'anywhere' }}>
              {t(accFilter === 'covered' ? 'acc.empty.covered' : 'acc.empty.uncovered')}
            </p>
            <p style={{ margin: 0, maxWidth: 320, fontSize: 11.5, lineHeight: 1.55, color: COLORS.muted, overflowWrap: 'anywhere' }}>
              {fill(t(accFilter === 'covered' ? 'acc.empty.coveredSub' : 'acc.empty.uncoveredSub'), { total })}
            </p>
            {accFilter !== 'all' && (
              <div style={EMPTY_ACTIONS}>
                <button type="button" data-dsh-acc-empty-clear onClick={() => { onClearFilter?.() }} style={SOFT_BUTTON}>
                  {t('acc.empty.clear')}
                </button>
              </div>
            )}
          </div>
        )}
        {filtered.map((item) => {
          const selected = selectedAccId === item.id
          const linked = highlighted !== null && highlighted.has(item.id)
          const tag = acceptanceTagOf(item, t)
          const reason = acceptanceReason(item)
          const toneColorValue = toneColor(tag.tone)
          const refs = item.evidence.join(' · ')
          const rowStyle: CSSProperties = {
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            width: '100%',
            minWidth: 0,
            minHeight: 44,
            padding: '8px 8px 8px 14px',
            textAlign: 'left',
            border: `1px solid ${selected ? COLORS.accent : linked ? tint(toneColorValue, 32) : 'transparent'}`,
            borderRadius: 9,
            background: selected
              ? `color-mix(in srgb, ${COLORS.accent} 12%, ${COLORS.surface})`
              : linked
                ? tint(toneColorValue, 10)
                : 'transparent',
            boxShadow: selected ? `inset 3px 0 0 ${COLORS.accent}` : 'none',
            color: COLORS.text,
            fontFamily: 'inherit',
            cursor: 'pointer',
          }
          return (
            <button
              key={item.id}
              type="button"
              data-dsh-acc-row
              data-dsh-acceptance-row
              data-dsh-acc-id={item.id}
              data-dsh-tone={tag.tone}
              data-dsh-reason={reason}
              aria-pressed={selected}
              aria-controls={evidenceListId}
              onClick={() => { onSelect?.(item.id) }}
              style={rowStyle}
            >
              <span style={{ flex: 'none', width: 24, paddingTop: 1, fontFamily: MONO, fontSize: 11.5, fontWeight: 600, lineHeight: 1.5, color: selected ? toneText('accent') : COLORS.muted }}>
                #{item.id}
              </span>
              <span style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 12.5, fontWeight: item.covered ? 500 : 600, lineHeight: 1.5, color: item.covered ? COLORS.muted : COLORS.text, overflowWrap: 'anywhere' }}>
                  {item.text}
                </span>
                {item.evidence.length > 0 && (
                  <span data-dsh-acc-meta style={{ fontSize: 11, lineHeight: 1.5, color: COLORS.muted, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={refs}>
                    <span style={{ fontWeight: 600 }}>{t('acc.meta.evidence')}</span>
                    {' '}
                    <span style={{ fontFamily: MONO, fontSize: 10.5 }}>{refs}</span>
                  </span>
                )}
              </span>
              <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, paddingTop: 1 }}>
                <StateTag mark={tag.mark} label={tag.label} tone={tag.tone} />
                {linked && linkedEvidenceId !== null && (
                  <span
                    title={fill(t('acc.row.linkedTitle'), { id: linkedEvidenceId })}
                    style={{ fontSize: 11, fontWeight: 600, color: tag.tone === 'neutral' ? toneText('accent') : toneText(tag.tone), whiteSpace: 'nowrap' }}
                  >
                    {fill(t('acc.row.linked'), { id: linkedEvidenceId })}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

const EVIDENCE_FILTERS: readonly { readonly value: EvidenceFilter; readonly key: string }[] = [
  { value: 'all', key: 'ev.filter.all' },
  { value: 'measured', key: 'card.measured' },
  { value: 'self', key: 'card.self' },
  { value: 'stale', key: 'card.stale' },
  { value: 'unverifiable', key: 'card.unverifiable' },
]

/** Per-status presentation: mark, label key, tone, explanation key and left-bar paint. */
const EVIDENCE_STATUS_META: Record<EvidenceStatus, {
  readonly mark: string
  readonly labelKey: string
  readonly explainKey: string
  readonly tone: Tone
  readonly bar: CSSProperties
}> = {
  measured: {
    mark: '✓',
    labelKey: 'card.measured',
    explainKey: 'ev.explain.measured',
    tone: 'green',
    bar: { background: COLORS.green },
  },
  self: {
    mark: '~',
    labelKey: 'card.self',
    explainKey: 'ev.explain.self',
    tone: 'amber',
    bar: { background: `color-mix(in srgb, ${COLORS.amber} 55%, ${COLORS.raised})` },
  },
  stale: {
    mark: '!',
    labelKey: 'card.stale',
    explainKey: 'ev.explain.stale',
    tone: 'amber',
    bar: { background: COLORS.amber },
  },
  unverifiable: {
    mark: '?',
    labelKey: 'card.unverifiable',
    explainKey: 'ev.explain.unverifiable',
    tone: 'amber',
    bar: { backgroundColor: tint(COLORS.amber, 14), backgroundImage: `repeating-linear-gradient(180deg, ${COLORS.amber} 0 2px, transparent 2px 5px)` },
  },
}

/** The four disjoint evidence counts, derived from the records (same rules as the Host). */
function evidenceCountsOf(snapshot: MissionSnapshot): EvidenceCompositionCounts {
  const counts = { measured: 0, self: 0, stale: 0, unverifiable: 0 }
  for (const record of snapshot.evidence) counts[evidenceStatus(record)] += 1
  return counts
}

/** Localized label for an evidence filter value (also used in empty states). */
export function evidenceFilterLabelOf(filter: EvidenceFilter, t: (key: string) => string): string {
  if (filter === 'all') return t('ev.filter.all')
  return t(EVIDENCE_STATUS_META[filter].labelKey)
}

function evidenceFilterKey(filter: EvidenceFilter): string {
  if (filter === 'all') return 'ev.filter.all'
  return EVIDENCE_STATUS_META[filter].labelKey
}

/** Props of the interactive evidence card. */
export interface EvidenceSectionProps {
  /** Snapshot to render. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Selected acceptance id (filters the list and shows the selection banner). */
  readonly selectedAccId?: number | null
  /** Focused evidence id, or null. */
  readonly selectedEvId?: string | null
  /** Active evidence status filter. */
  readonly evidenceFilter?: EvidenceFilter
  /** Whether the list is expanded beyond the latest six rows. */
  readonly showAll?: boolean
  /** Whether an `openFile` callback exists in the shell; controls the file "Open" button. */
  readonly canOpenFile?: boolean
  /** Toggle one evidence row focus. */
  readonly onToggleEvidence?: (id: string) => void
  /** Change the evidence status filter. */
  readonly onFilter?: (filter: EvidenceFilter) => void
  /** Copy one record's ref (clipboard + fallback). */
  readonly onCopy?: (record: EvidenceView) => void
  /** Open one file record's location in the right-sidebar preview. */
  readonly onOpen?: (record: EvidenceView) => void
  /** Toggle expanded/collapsed for the latest-six list. */
  readonly onShowAll?: () => void
  /** Clear the selected acceptance and its evidence filter (empty-state / banner). */
  readonly onClearAcc?: () => void
  /** Clear the evidence status filter. */
  readonly onClearFilter?: () => void
  /** Id of the evidence list (controlled by filters and show-all). */
  readonly evidenceListId?: string
  /** Id of the acceptance list (controlled by evidence rows). */
  readonly acceptanceListId?: string
  /** Id of the section heading. */
  readonly headingId?: string
}

/**
 * Evidence card: count line, composition bar, status filter chips, latest-six list with
 * "show all", per-row copy/open actions and the four empty states.
 *
 * Selection rows are real buttons (`aria-pressed`); copy/open are sibling buttons so
 * activating them never toggles the row. Copy and open callbacks are supplied by the
 * panel; this view itself never touches the clipboard, DOM or Remote.
 * @param props - snapshot, view state, callbacks and element ids.
 * @returns the evidence card content.
 */
export function EvidenceSection({
  snapshot,
  t,
  selectedAccId = null,
  selectedEvId = null,
  evidenceFilter = 'all',
  showAll = false,
  canOpenFile = false,
  onToggleEvidence,
  onFilter,
  onCopy,
  onOpen,
  onShowAll,
  onClearAcc,
  onClearFilter,
  evidenceListId = EVIDENCE_LIST_ID,
  acceptanceListId = ACCEPTANCE_LIST_ID,
  headingId = EVIDENCE_HEADING_ID,
}: EvidenceSectionProps): JSX.Element {
  const list = evidenceListOf(snapshot, { selectedAccId, evidenceFilter, showAll })
  const counts = evidenceCountsOf(snapshot)
  const total = list.total
  const visible = list.visible
  const filterActive = evidenceFilter !== 'all'
  const filterLabel = evidenceFilterLabelOf(evidenceFilter, t)
  const linkedTotal = selectedAccId === null ? 0 : snapshot.evidence.filter((record) => (record.acceptance ?? []).includes(selectedAccId)).length
  const compositionLabel = `${t('card.evidence')}: ${t('card.measured')} ${counts.measured} · ${t('card.self')} ${counts.self} · ${t('card.stale')} ${counts.stale} · ${t('card.unverifiable')} ${counts.unverifiable}`
  const showAllEligible = selectedAccId === null && !filterActive && total > 6
  const clearFilterEligible = filterActive && visible.length > 0
  const filterCounts: Record<EvidenceFilter, number> = {
    all: total,
    measured: counts.measured,
    self: counts.self,
    stale: counts.stale,
    unverifiable: counts.unverifiable,
  }

  // Empty-state kind. With an acceptance selected, an active filter is a "no match"
  // case; without one, only an entirely empty ledger is `noAny`.
  const emptyKind: 'noLinked' | 'noMatchSelected' | 'none' | 'noAny' = selectedAccId !== null
    ? (filterActive ? 'noMatchSelected' : 'noLinked')
    : filterActive
      ? 'none'
      : 'noAny'

  return (
    <section data-dsh-mission-evidence aria-labelledby={headingId} style={{ minWidth: 0 }}>
      <div style={HEAD_ROW}>
        <h2 id={headingId} tabIndex={-1} data-dsh-evidence-heading style={H2}>{t('card.evidence')}</h2>
        <span
          data-dsh-evidence-count
          data-visible={visible.length}
          data-total={total}
          title={t('ev.count.title')}
          style={{ marginLeft: 'auto', fontSize: 11.5, color: COLORS.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
        >
          {fill(t('ev.count'), { visible: visible.length, total })}
        </span>
      </div>

      {selectedAccId !== null && (
        <div
          data-dsh-selection-banner
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
            minWidth: 0,
            marginBottom: 9,
            padding: '5px 8px 5px 10px',
            border: `1px solid ${tint(COLORS.accent, 32)}`,
            borderLeft: `3px solid ${COLORS.accent}`,
            borderRadius: 8,
            background: `color-mix(in srgb, ${COLORS.accent} 7%, ${COLORS.raised})`,
            fontSize: 11.5,
            color: COLORS.text,
          }}
        >
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{fill(t('ev.linked'), { id: selectedAccId, n: linkedTotal })}</span>
          <button type="button" data-dsh-clear-acc onClick={() => { onClearAcc?.() }} style={{ ...LINK_BUTTON, marginLeft: 'auto' }}>
            {t('ev.clear')}
          </button>
        </div>
      )}

      <div style={{ marginBottom: 9, minWidth: 0 }}>
        <EvidenceComposition counts={counts} height={8} label={compositionLabel} />
      </div>

      <div role="group" aria-label={t('ev.filter.aria')} style={CHIP_ROW}>
        {EVIDENCE_FILTERS.map((filter) => {
          const active = evidenceFilter === filter.value
          return (
            <button
              key={filter.value}
              type="button"
              data-dsh-ev-filter={filter.value}
              aria-pressed={active}
              aria-controls={evidenceListId}
              onClick={() => { onFilter?.(filter.value) }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 28,
                minHeight: 28,
                padding: '0 9px',
                borderRadius: 999,
                border: `1px solid ${active ? COLORS.accent : COLORS.line}`,
                background: active ? tint(COLORS.accent, 12) : 'transparent',
                color: active ? COLORS.text : COLORS.muted,
                fontFamily: 'inherit',
                fontSize: 11.5,
                fontWeight: active ? 600 : 500,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {filter.value !== 'all' && <Swatch kind={filter.value} />}
              {t(evidenceFilterKey(filter.value))}
              <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: active ? 600 : 500, color: active ? toneText('accent') : COLORS.muted }}>{filterCounts[filter.value]}</span>
            </button>
          )
        })}
      </div>

      <div id={evidenceListId} data-dsh-evidence-list style={{ display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0 }}>
        {visible.length === 0 && (
          <div data-dsh-ev-empty data-dsh-ev-empty-kind={emptyKind} style={EMPTY_BOX}>
            <span aria-hidden="true" style={{ width: 32, height: 32, marginBottom: 2, border: `1px dashed ${COLORS.lineStrong}`, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: COLORS.muted }}>
              <Icon name="info" size={15} />
            </span>
            <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: COLORS.text, overflowWrap: 'anywhere' }}>
              {emptyKind === 'noLinked' && selectedAccId !== null && fill(t('ev.empty.noLinked'), { id: selectedAccId })}
              {emptyKind === 'noMatchSelected' && selectedAccId !== null && fill(t('ev.empty.noMatch'), { id: selectedAccId, label: filterLabel })}
              {emptyKind === 'none' && fill(t('ev.empty.none'), { label: filterLabel })}
              {emptyKind === 'noAny' && t('ev.empty.noAny')}
            </p>
            <p style={{ margin: 0, maxWidth: 320, fontSize: 11.5, lineHeight: 1.55, color: COLORS.muted, overflowWrap: 'anywhere' }}>
              {emptyKind === 'noLinked' && t('ev.empty.noLinkedSub')}
              {emptyKind === 'noMatchSelected' && t('ev.empty.noMatchSub')}
              {emptyKind === 'none' && t('ev.empty.noneSub')}
              {emptyKind === 'noAny' && t('ev.empty.noAnySub')}
            </p>
            {emptyKind !== 'noAny' && (
              <div style={EMPTY_ACTIONS}>
                {emptyKind !== 'noLinked' && (
                  <button type="button" data-dsh-clear-filter-empty onClick={() => { onClearFilter?.() }} style={SOFT_BUTTON}>
                    <Icon name="chevronUp" size={12} />
                    {t('ev.clearFilter')}
                  </button>
                )}
                {selectedAccId !== null && (
                  <button type="button" data-dsh-clear-acc-empty onClick={() => { onClearAcc?.() }} style={SOFT_BUTTON}>
                    {t('ev.clearAcc')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {visible.map((record) => {
          const status = evidenceStatus(record)
          const meta = EVIDENCE_STATUS_META[status]
          const focused = selectedEvId === record.id
          const related = selectedAccId !== null
          const linked = record.acceptance ?? []
          const linkedIds = linked.map((id) => `#${id}`).join(' · ')
          const note = record.note !== null && record.note.trim() !== '' && record.note !== record.ref ? record.note : null
          const loggedAt = shortAt(record.at)
          return (
            <div
              key={record.id}
              data-dsh-ev-row
              data-dsh-ev-id={record.id}
              data-dsh-ev-status={status}
              data-dsh-ev-kind={record.kind}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 2,
                minWidth: 0,
                border: `1px solid ${focused ? COLORS.accent : related ? tint(COLORS.accent, 32) : COLORS.line}`,
                borderRadius: 10,
                background: focused
                  ? `color-mix(in srgb, ${COLORS.accent} 12%, ${COLORS.raised})`
                  : related
                    ? `color-mix(in srgb, ${COLORS.accent} 6%, ${COLORS.raised})`
                    : COLORS.raised,
              }}
            >
              <span aria-hidden="true" style={{ position: 'absolute', left: 5, top: 10, bottom: 10, width: 3, borderRadius: 2, ...meta.bar }} />
              <button
                type="button"
                data-dsh-ev-main
                aria-pressed={focused}
                aria-controls={acceptanceListId}
                onClick={() => { onToggleEvidence?.(record.id) }}
                style={{
                  flex: '1 1 auto',
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  padding: '9px 4px 9px 14px',
                  textAlign: 'left',
                  border: 0,
                  borderRadius: 9,
                  background: 'transparent',
                  color: 'inherit',
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 6px', minWidth: 0 }}>
                  <span style={{ fontFamily: MONO, fontSize: 11.5, fontWeight: 700, lineHeight: 1.5, color: COLORS.text }}>{record.id}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', height: 20, padding: '0 5px', borderRadius: 5, border: `1px solid ${COLORS.line}`, background: COLORS.surface, color: COLORS.muted, fontFamily: MONO, fontSize: 10.5, fontWeight: 500, lineHeight: 1 }}>{record.kind}</span>
                  <StateTag mark={meta.mark} label={t(meta.labelKey)} tone={meta.tone} />
                  {loggedAt !== '' && (
                    <span title={t('ev.time.title')} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 'auto', fontSize: 11, color: COLORS.muted, whiteSpace: 'nowrap' }}>
                      <Icon name="clock" size={11} />
                      {fill(t('ev.time'), { time: loggedAt })}
                    </span>
                  )}
                </span>
                <span data-dsh-ev-ref style={{ fontFamily: MONO, fontSize: 11.5, lineHeight: 1.5, color: COLORS.text, overflowWrap: 'anywhere', wordBreak: 'break-word', userSelect: 'text' }}>{record.ref}</span>
                {note !== null && (
                  <span style={{ fontSize: 12.5, lineHeight: 1.55, color: COLORS.text, overflowWrap: 'anywhere' }}>{note}</span>
                )}
                <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '3px 10px', minWidth: 0, fontSize: 11, lineHeight: 1.5, color: COLORS.muted }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t(meta.explainKey)}</span>
                  <span
                    style={{
                      marginLeft: 'auto',
                      maxWidth: '100%',
                      fontFamily: MONO,
                      fontSize: 10.5,
                      color: focused || related ? toneText('accent') : COLORS.muted,
                      fontWeight: focused || related ? 600 : 400,
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      textAlign: 'right',
                    }}
                  >
                    {linked.length > 0 ? fill(t('ev.claims'), { ids: linkedIds }) : t('ev.claims.none')}
                  </span>
                </span>
              </button>
              <div data-dsh-ev-actions style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 5, padding: '8px 7px 8px 0' }}>
                <button
                  type="button"
                  data-dsh-copy={record.id}
                  aria-label={fill(t('ev.copy.aria'), { id: record.id })}
                  onClick={(event) => {
                    event.stopPropagation()
                    onCopy?.(record)
                  }}
                  style={MINI_BUTTON}
                >
                  <Icon name="copy" size={13} />
                  <span>{t('ev.copy')}</span>
                </button>
                {canOpenFile && record.kind === 'file' && (
                  <button
                    type="button"
                    data-dsh-open={record.id}
                    aria-label={fill(t('ev.open.aria'), { id: record.id })}
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpen?.(record)
                    }}
                    style={MINI_BUTTON}
                  >
                    <Icon name="file" size={13} />
                    <span>{t('ev.open')}</span>
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {(clearFilterEligible || showAllEligible) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8, minWidth: 0 }}>
          {clearFilterEligible && (
            <button type="button" data-dsh-clear-filter onClick={() => { onClearFilter?.() }} style={{ ...SOFT_BUTTON, alignSelf: 'flex-start' }}>
              <Icon name="chevronUp" size={12} />
              {t('ev.clearFilter')}
            </button>
          )}
          {showAllEligible && (
            <button
              type="button"
              data-dsh-show-all
              aria-expanded={showAll}
              aria-controls={evidenceListId}
              onClick={() => { onShowAll?.() }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                width: '100%',
                height: 34,
                minHeight: 34,
                padding: '0 10px',
                border: `1px dashed ${COLORS.lineStrong}`,
                borderRadius: 8,
                background: COLORS.raised,
                color: LINK_TEXT,
                fontFamily: 'inherit',
                fontSize: 11.5,
                fontWeight: 600,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              <Icon name={showAll ? 'chevronUp' : 'chevronDown'} size={13} />
              {showAll ? t('ev.collapse') : fill(t('ev.showAll'), { n: total })}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/**
 * Sticky prompt shown while an evidence row is focused: linked acceptance ids, a
 * "locate criterion" action for the first linked criterion and "clear highlight".
 * An unlinked record says so (`ev.claims.none`) and still offers "clear highlight".
 * @param props - focused record, translator and the two actions.
 * @returns the focus bar.
 */
export function EvidenceFocusBar({
  record,
  t,
  onLocate,
  onClear,
}: {
  readonly record: EvidenceView
  readonly t: (key: string) => string
  readonly onLocate?: () => void
  readonly onClear?: () => void
}): JSX.Element {
  const linked = record.acceptance ?? []
  const ids = linked.map((id) => `#${id}`).join(' · ')
  return (
    <div
      data-dsh-evidence-focus
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 3,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '4px 8px',
        minWidth: 0,
        padding: '7px 9px 7px 10px',
        border: `1px solid ${tint(COLORS.accent, 32)}`,
        borderLeft: `3px solid ${COLORS.accent}`,
        borderRadius: 10,
        background: `color-mix(in srgb, ${COLORS.accent} 7%, ${COLORS.raised})`,
        fontSize: 11.5,
        lineHeight: 1.5,
        color: COLORS.text,
      }}
    >
      <span aria-hidden="true" style={{ flex: 'none', color: toneText('accent'), display: 'inline-flex' }}>
        <Icon name="info" size={13} />
      </span>
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {linked.length > 0 ? fill(t('ev.focus.linked'), { id: record.id, ids }) : t('ev.claims.none')}
      </span>
      <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {linked.length > 0 && (
          <button type="button" data-dsh-locate onClick={() => { onLocate?.() }} style={LINK_BUTTON}>
            {t('ev.focus.locate')}
          </button>
        )}
        <button type="button" data-dsh-clear-focus onClick={() => { onClear?.() }} style={LINK_BUTTON}>
          {t('ev.focus.clear')}
        </button>
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Plan and history
// ---------------------------------------------------------------------------

/**
 * Recorded plan, rendered as a numbered list with its basis.
 * @param props - plan and translator.
 * @returns the plan card content.
 */
export function PlanBlock({ plan, t }: { readonly plan: PlanView; readonly t: (key: string) => string }): JSX.Element {
  const tone: Tone = plan.status === 'approved' ? 'green' : plan.status === 'rejected' ? 'red' : plan.status === 'pending' ? 'amber' : 'neutral'
  return (
    <div data-dsh-mission-plan style={{ minWidth: 0 }}>
      <div style={HEAD_ROW}>
        <h2 style={H2}>
          {t('card.plan')}
          {' '}
          <span style={{ fontFamily: MONO, fontSize: 10.5, fontWeight: 500, color: COLORS.faint }}>#{plan.planId}</span>
        </h2>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Chip tone={tone}>{t(`plan.${plan.status}`)}</Chip>
          <span style={{ fontSize: 10.5, color: COLORS.faint, whiteSpace: 'nowrap' }}>{fill(t('card.steps'), { n: plan.steps.length })}</span>
        </span>
      </div>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {plan.steps.map((step, index) => (
          <li key={step.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
            <span style={{ flex: 'none', width: 18, height: 18, marginTop: 1, borderRadius: 999, background: tint(COLORS.muted, 15), color: COLORS.muted, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 10, lineHeight: 1 }}>
              {index + 1}
            </span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 1.55, color: COLORS.text, overflowWrap: 'anywhere' }}>{step.text}</span>
          </li>
        ))}
      </ol>
      <div style={{ marginTop: 8, fontSize: 10.5, lineHeight: 1.55, color: COLORS.muted, overflowWrap: 'anywhere' }}>
        <span style={{ fontWeight: 600 }}>{t('card.basis')}</span>
        {' · '}
        {plan.basis}
      </div>
    </div>
  )
}

/** Tone for one historical outcome. */
function historyToneOf(outcome: MissionSnapshot['history'][number]['outcome']): Tone {
  if (outcome === 'delivered') return 'green'
  if (outcome === 'partial') return 'amber'
  if (outcome === 'abandoned') return 'red'
  return 'neutral'
}

/**
 * Previous missions, as a compact footer list with outcome, goal and frozen coverage.
 * @param props - snapshot and translator.
 * @returns the history card content.
 */
export function HistoryBlock({ snapshot, t }: { readonly snapshot: MissionSnapshot; readonly t: (key: string) => string }): JSX.Element {
  return (
    <div data-dsh-mission-history style={{ minWidth: 0 }}>
      <div style={HEAD_ROW}>
        <h2 style={H2}>{t('card.history')}</h2>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {snapshot.history.map((item) => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10.5, color: COLORS.muted, minWidth: 0 }}>
            <Chip tone={historyToneOf(item.outcome)}>
              {item.outcome === null ? t('card.closed') : t(`status.${item.outcome}`)}
            </Chip>
            <span style={{ flex: 'none', fontFamily: MONO, color: COLORS.faint }}>{item.id}</span>
            <span title={item.goal} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.goal}</span>
            <span style={{ flex: 'none', marginLeft: 'auto', fontFamily: MONO, color: COLORS.faint }}>{item.covered}/{item.total}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
