/**
 * The right-sidebar mission panel.
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot`/`team` callbacks. The panel polls every 2.5
 * seconds while mounted and re-reads immediately when the session changes; a failed read
 * keeps the last good view visible and shows a retry line underneath, so a transient
 * Remote mount gap never blanks the tab.
 *
 * The mission card is v0.1/v0.2 behaviour. The "team" block below it is the v0.3
 * read-only adapter layer: swarm board, tower missions and the context budget, each
 * optional and each degrading to nothing when its plugin is absent.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { type JSX } from 'react';
import type { SnapshotOutcome, TeamOutcome } from './remote';
/** Props the slot hands to the panel. */
export interface PanelProps {
    /** Conversation this tab is bound to (session scope supplies it). */
    readonly sessionId?: string;
    /** Localized strings for this plugin's namespace. */
    readonly t: (key: string) => string;
    /** Injected Host read for the mission card; never throws. */
    readonly snapshot: (sessionId: string) => Promise<SnapshotOutcome>;
    /** Injected Host read for the read-only neighbours; never throws. */
    readonly team: (sessionId: string) => Promise<TeamOutcome>;
}
/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host reads.
 * @returns the panel.
 */
export declare function MissionPanel(props: PanelProps): JSX.Element;
