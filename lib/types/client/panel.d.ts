/**
 * The right-sidebar mission panel.
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot`/`team` callbacks. The panel polls every 2.5
 * seconds while mounted and re-reads immediately when the session changes; a failed read
 * keeps the last good view visible and shows a retry line underneath, so a transient
 * Remote mount gap never blanks the tab.
 *
 * v0.9 gives the sidebar its own information architecture instead of embedding the chat
 * bubble: a goal/progress overview, separate acceptance / plan / evidence cards, then the
 * read-only team snapshot (context budget, subagents, swarm board and Tower missions).
 * Every color comes from the host's semantic theme tokens, so light and dark themes both
 * use native surfaces and text colors.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { type JSX } from 'react';
import type { SnapshotOutcome, TeamOutcome } from './remote';
import type { TeamView } from '../shared';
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
    /** `sidebar` fills the right-sidebar tab; `aside` renders compactly inside the floating Session panel section. */
    readonly variant?: 'sidebar' | 'aside';
    /** Open the full card in the right-sidebar tab (used by the aside footer). */
    readonly openSidebar?: () => void;
}
/**
 * Read-only neighbours: context budget, subagents, swarm board, tower missions.
 * Each card is independent; a missing plugin simply removes its card. The whole section
 * disappears when the Host found no neighbour data at all.
 * @param props - team view and translate seat.
 * @returns the section, or null when nothing is available.
 */
export declare function TeamSection({ team, t }: {
    team: TeamView;
    t: (key: string) => string;
}): JSX.Element | null;
/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host reads.
 * @returns the panel.
 */
export declare function MissionPanel(props: PanelProps): JSX.Element | null;
