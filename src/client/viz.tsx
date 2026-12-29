/**
 * Presentational data graphics shared by the Mission Deck surfaces.
 *
 * Both views are pure, stateless and side-effect free: they render inline styles with the
 * host's semantic tokens (see `theme.ts`), perform no I/O and never read the DOM, a clock
 * or a timer. The caller owns the counts, the accessible label and any text legend, so
 * color is never the only carrier of meaning.
 *
 * @module @jiyr0119/dsh-mission-deck/client/viz
 */
import type { CSSProperties, JSX } from 'react'
import { COLORS, MONO, tint, toneColor, type Tone } from './theme'

/** Geometry shared by every coverage ring. */
const VIEW = 80
const CENTER = VIEW / 2
const RADIUS = 33
const STROKE = 8.5
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
/** A circle starts at 3 o'clock; rotate it so segment 1 starts at 12 o'clock. */
const ROTATION = `rotate(-90 ${CENTER} ${CENTER})`

/**
 * Tone → stroke color.
 *
 * Green and amber are the coverage states. Neutral deliberately uses the host's solid
 * idle gray (`COLORS.idle`) instead of a 45% tint of `muted`, so an uncovered segment
 * stays clearly visible on both the light and dark card fills. Accent/red are mapped for
 * completeness even though the planned callers only pass green/amber/neutral.
 */
const RING_TONES: Record<Tone, string> = {
  green: toneColor('green'),
  amber: toneColor('amber'),
  neutral: COLORS.idle,
  accent: toneColor('accent'),
  red: toneColor('red'),
}

export interface CoverageRingProps {
  /** One tone per acceptance criterion, in display order: green covered, amber needs attention, neutral uncovered. */
  readonly tones: readonly Tone[]
  /** Covered criteria count, shown in the center when the ring is large enough. */
  readonly covered: number
  /** Total criteria count. */
  readonly total: number
  /** Outer diameter in px; defaults to 64. Common sizes: 20 (dock/aside), 44 (chat snapshot), 64 (sidebar overview). */
  readonly size?: number
  /** Optional short caption under the fraction in the center (e.g. "覆盖" / "Coverage"), only when size >= 40. */
  readonly caption?: string
  /** Accessible label for the image, including counts (required). */
  readonly label: string
}

/** Geometry of one arc slot on the ring, in SVG user units. */
interface RingLayout {
  readonly arc: number
  readonly step: number
  readonly gap: number
}

/**
 * Split the circumference into `count` equal slots and leave a small gap between arcs.
 *
 * More than 8 segments narrow the gap so each arc stays legible; on a ring smaller than
 * 24px the gap shrinks once more (a 20px dock ring still separates 12 criteria). The gap
 * is capped at 40% of a slot so even an unexpectedly large `tones` array can never make
 * arcs overlap or overflow.
 */
function ringLayout(count: number, size: number): RingLayout {
  const step = CIRCUMFERENCE / count
  const desiredGap = count > 8 ? (size < 24 ? 3 : 4) : 5.5
  const gap = Math.min(desiredGap, step * 0.4)
  return { arc: step - gap, step, gap }
}

/**
 * Segmented coverage ring: one clockwise arc per acceptance criterion.
 *
 * The SVG is always 80×80 with a 33-unit radius and 8.5-unit stroke; the outer span
 * scales it to `size`. With no criteria a single gray base ring is drawn instead. The
 * center fraction and caption are HTML overlays (and hidden from assistive tech, since
 * the outer `role="img"` label already carries the counts).
 */
export function CoverageRing({
  tones,
  covered,
  total,
  size = 64,
  caption,
  label,
}: CoverageRingProps): JSX.Element {
  const count = tones.length
  const showCenter = size >= 40
  const layout = count > 0 ? ringLayout(count, size) : null
  const dash = layout === null
    ? ''
    : `${layout.arc.toFixed(2)} ${(CIRCUMFERENCE - layout.arc).toFixed(2)}`
  const fractionSize = Math.max(9, Math.round(size * 0.265))
  const captionSize = size >= 56 ? 11 : 9

  return (
    <span
      role="img"
      aria-label={label}
      data-dsh-mission-coverage-ring
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
        width: size,
        height: size,
        lineHeight: 1,
      }}
    >
      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        width={size}
        height={size}
        aria-hidden="true"
        focusable="false"
        style={{ display: 'block', width: '100%', height: '100%' }}
      >
        {layout === null ? (
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="butt"
            style={{ stroke: COLORS.idle }}
            data-role="track"
          />
        ) : (
          tones.map((tone, index) => {
            // Negative dash offset pushes the dash pattern forward so the arc begins at
            // `index * step + gap / 2` and ends at `(index + 1) * step - gap / 2`.
            const offset = -(index * layout.step + layout.gap / 2)
            return (
              <circle
                key={index}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                strokeWidth={STROKE}
                strokeLinecap="butt"
                strokeDasharray={dash}
                strokeDashoffset={offset.toFixed(2)}
                transform={ROTATION}
                style={{ stroke: RING_TONES[tone] }}
                data-tone={tone}
                data-segment={index + 1}
              />
            )
          })
        )}
      </svg>
      {showCenter && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            lineHeight: 1,
            textAlign: 'center',
          }}
        >
          <span
            style={{
              fontFamily: MONO,
              fontSize: fractionSize,
              fontWeight: 700,
              letterSpacing: '-0.03em',
              color: COLORS.text,
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            {covered}
            <span style={{ fontStyle: 'normal', fontWeight: 500, fontSize: '0.74em', color: COLORS.muted, marginLeft: 1 }}>
              /{total}
            </span>
          </span>
          {caption ? (
            <span
              style={{
                marginTop: 3,
                fontSize: captionSize,
                fontWeight: 500,
                color: COLORS.muted,
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
              }}
            >
              {caption}
            </span>
          ) : null}
        </span>
      )}
    </span>
  )
}

export interface EvidenceCompositionCounts {
  readonly measured: number
  readonly self: number
  readonly stale: number
  readonly unverifiable: number
}

export interface EvidenceCompositionProps {
  readonly counts: EvidenceCompositionCounts
  /** Bar height in px; defaults to 6. */
  readonly height?: number
  /** Accessible label including all four counts (required). */
  readonly label: string
}

type CompositionKind = keyof EvidenceCompositionCounts

/** Fixed display order of the four evidence buckets. */
const COMPOSITION_ORDER: readonly CompositionKind[] = ['measured', 'self', 'stale', 'unverifiable']

/**
 * Per-bucket paint. Self-reported evidence is a washed amber with an inset ring so it
 * reads differently from stale evidence (solid amber); unverifiable evidence adds a
 * diagonal hatch on top of a faint amber fill. All paints come from host tokens.
 */
const COMPOSITION_PAINT: Record<CompositionKind, CSSProperties> = {
  measured: { backgroundColor: COLORS.green },
  self: {
    backgroundColor: `color-mix(in srgb, ${COLORS.amber} 55%, ${COLORS.raised})`,
    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${COLORS.amber} 80%, ${COLORS.text})`,
  },
  stale: { backgroundColor: COLORS.amber },
  unverifiable: {
    backgroundColor: tint(COLORS.amber, 14),
    backgroundImage: `repeating-linear-gradient(135deg, ${COLORS.amber} 0 2px, transparent 2px 5px)`,
  },
}

/** Ignore negative, NaN or infinite counts so flex sizing can never break. */
function countOf(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Evidence composition bar: measured → self → stale → unverifiable.
 *
 * Each non-zero bucket gets one flex segment (`flexGrow = count`, `flexBasis = 0`,
 * `minWidth = 4px`) in that fixed order; zero-count buckets are omitted so they leave no
 * gap. When every bucket is zero a single muted track preserves the bar's height and
 * width, so callers always render a stable block.
 */
export function EvidenceComposition({
  counts,
  height = 6,
  label,
}: EvidenceCompositionProps): JSX.Element {
  const segments = COMPOSITION_ORDER
    .map((kind) => ({ kind, count: countOf(counts[kind]) }))
    .filter((segment) => segment.count > 0)

  return (
    <div
      role="img"
      aria-label={label}
      data-dsh-mission-evidence-composition
      style={{
        display: 'flex',
        gap: 3,
        alignItems: 'stretch',
        width: '100%',
        minWidth: 0,
        height,
        borderRadius: 999,
        overflow: 'hidden',
      }}
    >
      {segments.length === 0 ? (
        <span
          data-role="track"
          style={{
            flexGrow: 1,
            flexBasis: 0,
            minWidth: 4,
            height: '100%',
            borderRadius: 999,
            backgroundColor: tint(COLORS.muted, 16),
          }}
        />
      ) : (
        segments.map(({ kind, count }) => (
          <span
            key={kind}
            data-kind={kind}
            data-count={count}
            style={{
              flexGrow: count,
              flexBasis: 0,
              minWidth: count > 0 ? 4 : 0,
              height: '100%',
              borderRadius: 999,
              ...COMPOSITION_PAINT[kind],
            }}
          />
        ))
      )}
    </div>
  )
}
