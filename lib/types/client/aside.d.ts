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
import type { JSX } from 'react';
import type { MissionSnapshot } from '../shared';
/** Props of the pure aside view (the panel wrapper supplies the snapshot and actions). */
export interface MissionAsideViewProps {
    /** Snapshot to render; the panel filters empty snapshots before mounting this view. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Open the live card in the right-sidebar tab. */
    readonly onOpenSidebar?: () => void;
    /** Last refresh error while an older snapshot is still on screen. */
    readonly staleError?: string;
}
/**
 * Render the compact Mission section for the floating Session panel.
 * @param props - snapshot, translations and the single open-card action.
 * @returns the summary body.
 */
export declare function MissionAsideView({ snapshot, t, onOpenSidebar, staleError }: MissionAsideViewProps): JSX.Element;
