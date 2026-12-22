/**
 * The right-sidebar mission panel.
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot` callback. The panel polls every 2.5 seconds
 * while mounted and re-reads immediately when the session changes; a failed read keeps
 * the last good card visible and shows a retry line underneath, so a transient Remote
 * mount gap never blanks the tab.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { type JSX } from 'react';
import type { SnapshotOutcome } from './remote';
/** Props the slot hands to the panel. */
export interface PanelProps {
    /** Conversation this tab is bound to (session scope supplies it). */
    readonly sessionId?: string;
    /** Localized strings for this plugin's namespace. */
    readonly t: (key: string) => string;
    /** Injected Host read; never throws. */
    readonly snapshot: (sessionId: string) => Promise<SnapshotOutcome>;
}
/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host read.
 * @returns the panel.
 */
export declare function MissionPanel(props: PanelProps): JSX.Element;
