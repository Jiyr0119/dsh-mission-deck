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
import { type JSX } from 'react';
import type { MissionSnapshot } from '../shared';
/** Props of the pure aside view (the live panel wrapper supplies the snapshot and actions). */
export interface MissionAsideViewProps {
    /** Snapshot to render; never empty here. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Re-read the card now; the panel also polls every 2.5 s. */
    readonly onRefresh?: () => void;
    /** Open the full card in the right-sidebar tab. */
    readonly onOpenSidebar?: () => void;
    /** Last refresh error while an older snapshot is still on screen. */
    readonly staleError?: string;
}
/**
 * Render the compact Mission section for the floating Session panel.
 * @param props - snapshot, translations and the two panel-local actions.
 * @returns the section body.
 */
export declare function MissionAsideView({ snapshot, t, onRefresh, onOpenSidebar, staleError }: MissionAsideViewProps): JSX.Element;
