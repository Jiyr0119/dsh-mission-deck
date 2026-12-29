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
 * the two deliberate checkpoints (`mission_status`, `mission_close`) render the card.
 * v0.10 turns that card into a read-only snapshot: goal, coverage ring, evidence
 * composition counts, static acceptance cells and one next-step line. Evidence rows,
 * copy/open controls, "show all" and the detail sections now live only in the live
 * right-sidebar card; the snapshot's one action is "Open current mission card".
 *
 * @module @jiyr0119/dsh-mission-deck/client/card
 */
import type { CSSProperties, JSX } from 'react'
import { parseSnapshot, type MissionSnapshot } from '../shared'
import { acceptanceReason, coverageOf, nextStepOf, type NextStep } from './derived'
import { COLORS, MONO, tint, toneText, type Tone } from './theme'
import { Chip } from './ui'
import { CoverageRing, EvidenceComposition } from './viz'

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
  /**
   * Open the live card in the right sidebar. Injected by the toolview registration for
   * the full-card tools (`mission_status`, `mission_close`); the compact summary does
   * not render the button.
   */
  readonly onOpenCurrent?: () => void
}

/** Join every text part of a tool result block. */
function textOfBlock(block: ToolviewProps['block']): string {
  if (block === undefined || !Array.isArray(block.content)) return ''
  return block.content
    .filter((part) => part !== null && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('')
}

/** Full-width primary action used by the snapshot's single CTA. */
const PRIMARY_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  flex: 'none',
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

/** Tone for one acceptance criterion: covered → green, warning → amber, else neutral. */
function acceptanceTone(item: MissionSnapshot['acceptance'][number]): Tone {
  switch (acceptanceReason(item)) {
    case 'covered': return 'green'
    case 'expired':
    case 'selfOnly':
    case 'unverifiable': return 'amber'
    default: return 'neutral'
  }
}

/** Static symbol and readable state for one acceptance cell; never interactive. */
function acceptanceMark(item: MissionSnapshot['acceptance'][number], t: (key: string) => string): { mark: string, state: string } {
  switch (acceptanceReason(item)) {
    case 'covered': return { mark: '✓', state: t('ring.covered') }
    case 'expired': return { mark: '!', state: t('card.expired') }
    case 'selfOnly': return { mark: '~', state: t('card.self') }
    case 'unverifiable': return { mark: '?', state: t('card.unverifiable') }
    default: return { mark: '○', state: t('card.noEvidence') }
  }
}

/** One short next-step line: tone, localized text and an optional hover detail. */
interface NextLine {
  readonly tone: Tone
  readonly text: string
  readonly detail?: string
}

/** Map the derived next-step descriptor onto the snapshot's single-line summary. */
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

/** One inline evidence count in the snapshot stats row. */
function Count({ kind, label, value, tone = 'neutral' }: {
  readonly kind: string
  readonly label: string
  readonly value: number
  readonly tone?: Tone
}): JSX.Element {
  return (
    <span data-dsh-mission-count={kind} style={{ whiteSpace: 'nowrap', color: COLORS.muted }}>
      <span>{label}</span>{' '}
      <b style={{ fontFamily: MONO, fontSize: 11, fontWeight: 600, color: tone === 'neutral' ? COLORS.text : toneText(tone) }}>{value}</b>
    </span>
  )
}

/**
 * Render the compact one-line summary used by the high-frequency mission tools.
 *
 * It keeps the status chip, a truncated goal, the coverage count, the evidence count and
 * an amber unverifiable count when there is one. Acceptance text and evidence refs stay
 * out of the chat row; the checkpoint snapshot and the sidebar show them.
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
 * @param props - tool row phase, result block, translate seat, compact flag and open action.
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
  return <MissionCardView snapshot={snapshot} t={t} onOpenCurrent={props.onOpenCurrent} />
}

/** Props of the snapshot-only card view shared by the chat card and the panel. */
export interface MissionCardViewProps {
  /** Snapshot to render; `empty` is filtered by the caller. */
  readonly snapshot: MissionSnapshot
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Open the live card in the right sidebar; the button renders only when provided. */
  readonly onOpenCurrent?: () => void
}

/**
 * Render the read-only snapshot card from one tool result.
 *
 * This is a historical record, not a second live view: it holds no selection, filter or
 * polling state and never renders evidence rows or mutating controls. The only action is
 * the optional "Open current mission card" button, which jumps to the live sidebar.
 * @param props - snapshot, translate seat and optional open action.
 * @returns the snapshot card.
 */
export function MissionCardView({ snapshot, t, onOpenCurrent }: MissionCardViewProps): JSX.Element {
  const status = statusOf(snapshot)
  const { covered, total, attention, empty } = coverageOf(snapshot)
  const tones = snapshot.acceptance.map(acceptanceTone)
  const rawCounts = snapshot.counts
  const evidenceCount = rawCounts?.evidence ?? 0
  const measured = rawCounts?.measured ?? 0
  const selfCount = rawCounts?.self ?? 0
  const staleCount = rawCounts?.stale ?? 0
  const unverifiableCount = rawCounts?.unverifiable ?? 0
  const next = nextLineOf(nextStepOf(snapshot), t)
  const ringLabel = `${t('card.acceptance')} ${covered}/${total} · ${t('ring.attention')} ${attention} · ${t('ring.empty')} ${empty}`
  const compositionLabel = [
    `${t('card.evidence')} ${evidenceCount}`,
    `${t('card.measured')} ${measured}`,
    `${t('card.self')} ${selfCount}`,
    `${t('card.stale')} ${staleCount}`,
    `${t('card.unverifiable')} ${unverifiableCount}`,
  ].join(' · ')
  const summaryCounts = t('card.summaryCounts')
    .replace('{acceptance}', String(total))
    .replace('{evidence}', String(evidenceCount))
  const nextBorder: string = next.tone === 'green'
    ? COLORS.green
    : next.tone === 'red'
      ? COLORS.red
      : next.tone === 'amber'
        ? COLORS.amber
        : COLORS.lineStrong
  const nextBackground = next.tone === 'neutral' ? COLORS.raised : tint(nextBorder, 9)

  return (
    <div
      data-dsh-mission-card=""
      data-dsh-mission-snapshot=""
      role="group"
      aria-label={`${t('tab.title')} · ${t('card.snapshot')}`}
      style={{
        border: `1px solid ${COLORS.line}`,
        borderRadius: 12,
        background: COLORS.surface,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        maxWidth: 640,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 8px', minWidth: 0 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: COLORS.text, letterSpacing: '.005em' }}>{t('tab.title')}</span>
        <span
          data-dsh-mission-snapshot-badge=""
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flex: 'none',
            height: 22,
            padding: '0 8px',
            borderRadius: 999,
            border: `1px dashed ${COLORS.lineStrong}`,
            background: COLORS.raised,
            color: COLORS.muted,
            fontSize: 11,
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <rect x="3.2" y="7" width="9.6" height="6.5" rx="1.6" />
            <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" />
          </svg>
          {t('card.snapshot')}
        </span>
        <span
          data-dsh-mission-snapshot-id=""
          title={snapshot.id}
          style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 11, color: COLORS.muted }}
        >
          {snapshot.id}
        </span>
        <span style={{ marginLeft: 'auto', flex: 'none' }}>
          <Chip tone={status.tone} filled>{t(status.key)}</Chip>
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
        <CoverageRing tones={tones} covered={covered} total={total} size={44} label={ringLabel} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.04em', color: COLORS.muted }}>{t('card.goal')}</span>
          <p
            data-dsh-mission-snapshot-goal=""
            title={snapshot.goal}
            style={{
              margin: 0,
              color: COLORS.text,
              fontSize: 13,
              fontWeight: 600,
              lineHeight: 1.55,
              overflowWrap: 'anywhere',
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: 3,
              overflow: 'hidden',
            }}
          >
            {snapshot.goal}
          </p>
        </div>
      </div>

      <div data-dsh-mission-snapshot-stats="" role="group" aria-label={summaryCounts} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <EvidenceComposition
          counts={{ measured, self: selfCount, stale: staleCount, unverifiable: unverifiableCount }}
          height={8}
          label={compositionLabel}
        />
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '3px 12px', fontSize: 11.5, color: COLORS.muted, minWidth: 0 }}>
          <Count kind="evidence" label={t('card.evidence')} value={evidenceCount} />
          <Count kind="measured" label={t('card.measured')} value={measured} tone={measured > 0 ? 'green' : 'neutral'} />
          <Count kind="self" label={t('card.self')} value={selfCount} tone={selfCount > 0 ? 'amber' : 'neutral'} />
          <Count kind="stale" label={t('card.stale')} value={staleCount} tone={staleCount > 0 ? 'amber' : 'neutral'} />
          <Count kind="unverifiable" label={t('card.unverifiable')} value={unverifiableCount} tone={unverifiableCount > 0 ? 'amber' : 'neutral'} />
        </div>
      </div>

      <div data-dsh-mission-snapshot-acceptance="" style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.04em', color: COLORS.muted }}>
          {t('card.acceptance')} · {covered}/{total} {t('ring.covered')}
        </span>
        <div data-dsh-mission-snapshot-cells="" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {snapshot.acceptance.map((item) => {
            const tone = acceptanceTone(item)
            const { mark, state } = acceptanceMark(item, t)
            const border = tone === 'green' ? tint(COLORS.green, 36) : tone === 'amber' ? tint(COLORS.amber, 34) : COLORS.line
            const markColor = tone === 'green' ? toneText('green') : tone === 'amber' ? toneText('amber') : COLORS.muted
            return (
              <span
                key={item.id}
                data-dsh-mission-snapshot-cell=""
                data-acc={item.id}
                data-tone={tone}
                role="img"
                aria-label={`${t('card.acceptance')} #${item.id}: ${state}`}
                title={`${t('card.acceptance')} #${item.id}: ${state}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  height: 24,
                  padding: '0 6px',
                  borderRadius: 6,
                  border: `1px solid ${border}`,
                  background: tone === 'amber' ? tint(COLORS.amber, 9) : COLORS.raised,
                  fontFamily: MONO,
                  fontSize: 11,
                  color: COLORS.muted,
                }}
              >
                <b style={{ fontWeight: 700, color: COLORS.text }}>#{item.id}</b>
                <span aria-hidden="true" style={{ fontWeight: 700, color: markColor }}>{mark}</span>
              </span>
            )
          })}
        </div>
      </div>

      {next.text !== '' && (
        <div
          data-dsh-mission-snapshot-next=""
          data-tone={next.tone}
          title={next.detail}
          role="note"
          aria-label={next.detail === undefined || next.detail === '' ? next.text : `${next.text} · ${next.detail}`}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 7,
            minWidth: 0,
            padding: '8px 10px',
            border: `1px solid ${next.tone === 'neutral' ? COLORS.lineStrong : tint(nextBorder, 34)}`,
            borderRadius: 8,
            background: nextBackground,
          }}
        >
          <span aria-hidden="true" style={{ flex: 'none', width: 6, height: 6, marginTop: 6, borderRadius: 999, background: next.tone === 'neutral' ? COLORS.idle : nextBorder }} />
          <p style={{ margin: 0, minWidth: 0, fontSize: 12, lineHeight: 1.55, fontWeight: 500, color: next.tone === 'neutral' ? COLORS.muted : toneText(next.tone), overflowWrap: 'anywhere' }}>
            {next.text}
          </p>
        </div>
      )}

      <div data-dsh-mission-snapshot-foot="" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
        <p data-dsh-mission-snapshot-note="" style={{ flex: '1 1 190px', minWidth: 0, margin: 0, fontSize: 11.5, lineHeight: 1.55, color: COLORS.muted }}>
          {t('card.snapshotNote')}
        </p>
        {onOpenCurrent !== undefined && (
          <button
            type="button"
            data-dsh-mission-open-current=""
            onClick={() => { try { onOpenCurrent() } catch { /* the sidebar may not be mounted in this shell */ } }}
            style={PRIMARY_BUTTON}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <rect x="2.2" y="2.6" width="11.6" height="10.8" rx="2.4" />
              <path d="M9.6 2.6v10.8" />
            </svg>
            {t('card.openCurrent')}
          </button>
        )}
      </div>
    </div>
  )
}
