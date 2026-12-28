/**
 * Small, dependency-free presentational primitives shared by the Mission Deck views.
 *
 * Everything here uses inline styles and the host's semantic tokens (see `theme.ts`).
 * No platform component library is imported: the client bundle stays portable and the
 * surfaces follow the active DSH light/dark theme.
 *
 * @module @jiyr0119/dsh-mission-deck/client/ui
 */
import type { CSSProperties, JSX, ReactNode } from 'react'
import { COLORS, tint, toneColor, toneText, type Tone } from './theme'

/** A compact rounded label. */
export function Chip({
  children,
  tone = 'neutral',
  filled = false,
  mono = false,
  title,
  style,
}: {
  readonly children: ReactNode
  readonly tone?: Tone
  readonly filled?: boolean
  readonly mono?: boolean
  readonly title?: string
  readonly style?: CSSProperties
}): JSX.Element {
  const color = toneColor(tone)
  const text = toneText(tone)
  const neutral = tone === 'neutral'
  return (
    <span
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        flex: 'none',
        padding: '1px 7px',
        borderRadius: 999,
        border: `1px solid ${neutral ? COLORS.line : tint(color, 32)}`,
        background: filled && !neutral ? tint(color, 12) : 'transparent',
        color: neutral ? COLORS.muted : text,
        fontFamily: mono ? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' : undefined,
        fontSize: 10.5,
        lineHeight: 1.55,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {children}
    </span>
  )
}

/** A rounded surface card following the host's card fill and border tokens. */
export function SurfaceCard({
  children,
  style,
  data,
}: {
  readonly children: ReactNode
  readonly style?: CSSProperties
  readonly data?: string
}): JSX.Element {
  return (
    <div
      data-dsh-mission-surface={data}
      style={{
        border: `1px solid ${COLORS.line}`,
        borderRadius: 12,
        background: COLORS.surface,
        padding: '12px 14px',
        minWidth: 0,
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/** A section heading with optional trailing content. */
export function SectionHeading({
  title,
  trailing,
}: {
  readonly title: ReactNode
  readonly trailing?: ReactNode
}): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, marginBottom: 6 }}>
      <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.04em', color: COLORS.faint, minWidth: 0 }}>
        {title}
      </span>
      {trailing !== undefined && <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}>{trailing}</span>}
    </div>
  )
}

/** A thin continuous progress bar. */
export function ProgressBar({
  percent,
  tone = 'accent',
  height = 5,
  label,
}: {
  readonly percent: number
  readonly tone?: Tone
  readonly height?: number
  readonly label?: string
}): JSX.Element {
  const value = Math.min(100, Math.max(0, percent))
  const color = toneColor(tone)
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      aria-label={label}
      style={{
        height,
        borderRadius: 999,
        background: tint(COLORS.muted, 16),
        overflow: 'hidden',
      }}
    >
      <div style={{ width: `${value}%`, height: '100%', borderRadius: 999, background: color, transition: 'width .2s ease' }} />
    </div>
  )
}

/**
 * One segment per acceptance criterion.
 *
 * A segmented track stays legible even at 0/N, where a continuous 0%-wide fill would
 * disappear; amber segments flag criteria that cannot count as covered yet.
 */
export function ProgressSegments({
  tones,
  height = 6,
  label,
}: {
  readonly tones: readonly Tone[]
  readonly height?: number
  readonly label?: string
}): JSX.Element {
  return (
    <div
      role="img"
      aria-label={label}
      style={{ display: 'flex', alignItems: 'stretch', gap: 3, height }}
    >
      {tones.map((tone, index) => {
        const color = tone === 'neutral' ? tint(COLORS.muted, 20) : toneColor(tone)
        return (
          <span
            key={index}
            style={{
              flex: 1,
              minWidth: 3,
              borderRadius: 999,
              background: color,
              opacity: tone === 'neutral' ? 1 : 0.92,
            }}
          />
        )
      })}
    </div>
  )
}

/** A compact metric (label + count) used under section headings. */
export function Metric({
  label,
  value,
  tone = 'neutral',
}: {
  readonly label: string
  readonly value: number
  readonly tone?: Tone
}): JSX.Element {
  const color = toneText(tone)
  return (
    <span
      data-dsh-mission-metric
      style={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 4,
        fontSize: 10.5,
        color: tone === 'neutral' ? COLORS.faint : color,
        whiteSpace: 'nowrap',
      }}
    >
      <span>{label}</span>
      <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}>{value}</span>
    </span>
  )
}
