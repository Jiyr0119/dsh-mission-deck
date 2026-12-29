/**
 * The input-dock mission strip.
 *
 * Registered in `conversation.input.dock` — full-width entries above the composer card,
 * the same place dsh-service-console puts its background-services bar. Shown only while
 * the current conversation has an open mission. v0.10 keeps it to one compact row:
 * status dot + status word + truncated goal + a 20px coverage ring with `x/y` + the
 * "View mission card" button. The strip never opens the sidebar tab by itself; the button
 * (or the caller's other entry points) opens the right-sidebar card directly.
 *
 * @module @jiyr0119/dsh-mission-deck/client/dock
 */
import { type JSX } from 'react';
import type { MissionSnapshot } from '../shared';
import type { SnapshotOutcome } from './remote';
/** Props the composer dock hands to the strip. */
export interface DockProps {
    /** Conversation this composer belongs to (session scope supplies it). */
    readonly sessionId?: string;
    /** Localized strings for this plugin's namespace. */
    readonly t: (key: string) => string;
    /** Injected Host read; never throws. */
    readonly snapshot: (sessionId: string) => Promise<SnapshotOutcome>;
    /** Opens the full card in the right sidebar. */
    readonly openDeck?: () => void;
}
/**
 * Whether the strip should be shown for a snapshot.
 *
 * Only an in-progress mission gets the strip. No mission, an empty snapshot, or a
 * closed mission hides it — including when a read falls back to the most recently
 * closed mission. A delivered-but-not-yet-closed mission still shows as "ready to close".
 * @param snapshot - current snapshot, or null before the first read.
 * @returns true when the strip belongs on screen.
 */
export declare function dockVisible(snapshot: MissionSnapshot | null): boolean;
/** Props of the pure strip view, shared by the live dock and static-markup tests. */
export interface MissionDockViewProps {
    /** Snapshot to render; hidden when absent, empty or closed. */
    readonly snapshot: MissionSnapshot | null;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Opens the full card in the right sidebar. */
    readonly onOpen?: () => void;
}
/**
 * Render the compact mission strip, or nothing when there is no open mission.
 * @param props - snapshot, translate seat and open action.
 * @returns the strip or null.
 */
export declare function MissionDockView({ snapshot, t, onOpen }: MissionDockViewProps): JSX.Element | null;
/**
 * Render the live mission strip: poll the Host and hand the snapshot to the view.
 * The strip never opens the sidebar on its own; only the button does.
 *
 * Reads are sequenced: only the newest read may write state, and a session switch bumps
 * the sequence and drops the previous snapshot, so a slow read from the old session (or
 * an earlier poll) can never resurrect a stale card. A failed refresh keeps the last good
 * snapshot; a closed or empty mission is handled by the view returning null. Polling is
 * skipped while the document is hidden, and the timer is cleared on unmount.
 * @param props - session id, translate seat, Host read and open action.
 * @returns the strip or null while there is no open mission.
 */
export declare function MissionDock(props: DockProps): JSX.Element | null;
