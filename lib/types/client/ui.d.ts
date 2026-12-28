/**
 * Small, dependency-free presentational primitives shared by the Mission Deck views.
 *
 * Everything here uses inline styles and the host's semantic tokens (see `theme.ts`).
 * No platform component library is imported: the client bundle stays portable and the
 * surfaces follow the active DSH light/dark theme.
 *
 * @module @jiyr0119/dsh-mission-deck/client/ui
 */
import type { CSSProperties, JSX, ReactNode } from 'react';
import { type Tone } from './theme';
/** A compact rounded label. */
export declare function Chip({ children, tone, filled, mono, title, style, }: {
    readonly children: ReactNode;
    readonly tone?: Tone;
    readonly filled?: boolean;
    readonly mono?: boolean;
    readonly title?: string;
    readonly style?: CSSProperties;
}): JSX.Element;
/** A rounded surface card following the host's card fill and border tokens. */
export declare function SurfaceCard({ children, style, data, }: {
    readonly children: ReactNode;
    readonly style?: CSSProperties;
    readonly data?: string;
}): JSX.Element;
/** A section heading with optional trailing content. */
export declare function SectionHeading({ title, trailing, }: {
    readonly title: ReactNode;
    readonly trailing?: ReactNode;
}): JSX.Element;
/** A thin continuous progress bar. */
export declare function ProgressBar({ percent, tone, height, label, }: {
    readonly percent: number;
    readonly tone?: Tone;
    readonly height?: number;
    readonly label?: string;
}): JSX.Element;
/**
 * One segment per acceptance criterion.
 *
 * A segmented track stays legible even at 0/N, where a continuous 0%-wide fill would
 * disappear; amber segments flag criteria that cannot count as covered yet.
 */
export declare function ProgressSegments({ tones, height, label, }: {
    readonly tones: readonly Tone[];
    readonly height?: number;
    readonly label?: string;
}): JSX.Element;
/** A compact metric (label + count) used under section headings. */
export declare function Metric({ label, value, tone, }: {
    readonly label: string;
    readonly value: number;
    readonly tone?: Tone;
}): JSX.Element;
