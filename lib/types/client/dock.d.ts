/**
 * The input-dock mission strip (v0.7).
 *
 * Registered in `conversation.input.dock` — full-width entries above the composer card,
 * the same place dsh-service-console puts its background-services bar. Shown whenever the
 * current conversation has a mission: status, goal, coverage, and a button that opens the
 * full card in the right sidebar. When a mission first appears for the session, the
 * deck tab opens once by itself (the user asked for the card to be visible by default
 * while working); the strip stays as the always-available entry.
 *
 * @module @jiyr0119/dsh-mission-deck/client/dock
 */
import { type JSX } from 'react';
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
 * Render the one-line mission strip, or nothing when the conversation has no mission.
 * @param props - session id, translate seat, Host read and open action.
 * @returns the strip or null.
 */
export declare function MissionDock(props: DockProps): JSX.Element | null;
