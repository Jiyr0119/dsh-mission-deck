/**
 * Mission-domain sections shared by the chat card and the sidebar panel.
 *
 * The sections are pure snapshot views: no state, polling or Remote calls. The chat card
 * stacks them inside one surface; the sidebar wraps each section in its own surface so
 * the panel reads as a dashboard rather than a single chat bubble.
 *
 * @module @jiyr0119/dsh-mission-deck/client/sections
 */
import type { JSX } from 'react';
import type { MissionSnapshot, PlanView } from '../shared';
import { type Tone } from './theme';
/** Status label and tone for one snapshot. */
export declare function statusOf(snapshot: MissionSnapshot): {
    key: string;
    tone: Tone;
};
/** Tone for one acceptance segment: covered, needs attention, or nothing yet. */
export declare function acceptanceTone(item: MissionSnapshot['acceptance'][number]): Tone;
/** Mark and trailing label for one acceptance row, in priority order. */
export declare function acceptanceState(item: MissionSnapshot['acceptance'][number], t: (key: string) => string): {
    mark: string;
    tone: Tone;
    tail: string;
    attention: boolean;
};
/** Derive the percentage covered from the snapshot itself. */
export declare function coverageOf(snapshot: MissionSnapshot): {
    covered: number;
    total: number;
    percent: number;
};
/** Props shared by the summary sections. */
export interface SectionProps {
    /** Snapshot to render. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
}
/** Goal, status, coverage and review flags. */
export declare function OverviewBlock({ snapshot, t, variant }: SectionProps & {
    readonly variant?: 'chat' | 'panel';
}): JSX.Element;
/** Acceptance criteria with their evidence state. */
export declare function AcceptanceBlock({ snapshot, t }: SectionProps): JSX.Element;
/** Counts and the most recent evidence records. */
export declare function EvidenceBlock({ snapshot, t }: SectionProps): JSX.Element;
/** Recorded plan, rendered as a compact numbered list. */
export declare function PlanBlock({ plan, t }: {
    readonly plan: PlanView;
    readonly t: (key: string) => string;
}): JSX.Element;
/** Previous missions, as a compact footer list. */
export declare function HistoryBlock({ snapshot, t }: SectionProps): JSX.Element;
