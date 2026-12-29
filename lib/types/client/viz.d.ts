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
import type { JSX } from 'react';
import { type Tone } from './theme';
export interface CoverageRingProps {
    /** One tone per acceptance criterion, in display order: green covered, amber needs attention, neutral uncovered. */
    readonly tones: readonly Tone[];
    /** Covered criteria count, shown in the center when the ring is large enough. */
    readonly covered: number;
    /** Total criteria count. */
    readonly total: number;
    /** Outer diameter in px; defaults to 64. Common sizes: 20 (dock/aside), 44 (chat snapshot), 64 (sidebar overview). */
    readonly size?: number;
    /** Optional short caption under the fraction in the center (e.g. "覆盖" / "Coverage"), only when size >= 40. */
    readonly caption?: string;
    /** Accessible label for the image, including counts (required). */
    readonly label: string;
}
/**
 * Segmented coverage ring: one clockwise arc per acceptance criterion.
 *
 * The SVG is always 80×80 with a 33-unit radius and 8.5-unit stroke; the outer span
 * scales it to `size`. With no criteria a single gray base ring is drawn instead. The
 * center fraction and caption are HTML overlays (and hidden from assistive tech, since
 * the outer `role="img"` label already carries the counts).
 */
export declare function CoverageRing({ tones, covered, total, size, caption, label, }: CoverageRingProps): JSX.Element;
export interface EvidenceCompositionCounts {
    readonly measured: number;
    readonly self: number;
    readonly stale: number;
    readonly unverifiable: number;
}
export interface EvidenceCompositionProps {
    readonly counts: EvidenceCompositionCounts;
    /** Bar height in px; defaults to 6. */
    readonly height?: number;
    /** Accessible label including all four counts (required). */
    readonly label: string;
}
/**
 * Evidence composition bar: measured → self → stale → unverifiable.
 *
 * Each non-zero bucket gets one flex segment (`flexGrow = count`, `flexBasis = 0`,
 * `minWidth = 4px`) in that fixed order; zero-count buckets are omitted so they leave no
 * gap. When every bucket is zero a single muted track preserves the bar's height and
 * width, so callers always render a stable block.
 */
export declare function EvidenceComposition({ counts, height, label, }: EvidenceCompositionProps): JSX.Element;
