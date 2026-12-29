/**
 * The right-sidebar mission panel: the one live, complete task card (v0.10).
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot`/`team`/`openFile` callbacks. The panel polls
 * every 2.5 seconds while mounted and re-reads immediately when the session changes; a
 * failed read keeps the last good view visible and shows a retry line underneath, so a
 * transient Remote mount gap never blanks the tab.
 *
 * The live card is the only surface that owns filters and selection: acceptance rows
 * filter the evidence list, evidence rows highlight their linked acceptance, and
 * "show all" expands the latest-six default. `derived.ts` holds the pure rules
 * (evidence status, acceptance reasons, filtering, next-step priority and
 * reconciliation); `sections.tsx` holds the pure views; this module owns the data
 * loading, the interaction state, focus/scroll placement and clipboard/file actions.
 * Every color comes from the host's semantic theme tokens, so light and dark themes
 * both use native surfaces and text colors.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { type JSX, type RefObject } from 'react';
import { type AcceptanceFilter, type EvidenceFilter, type SelectionState } from './derived';
import type { SnapshotOutcome, TeamOutcome } from './remote';
import type { EvidenceView, MissionSnapshot, TeamView } from '../shared';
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
    /** v0.10.0: open a file evidence ref in the right-sidebar preview; absent in older shells. */
    readonly openFile?: (sessionId: string, ref: string) => Promise<{
        readonly ok: boolean;
        readonly error?: string;
    }>;
}
/** Loading phase of the panel's own view state. */
export type PanelPhase = 'idle' | 'loading' | 'ready' | 'error';
/** Initial interaction state: nothing selected, no filters, latest six evidence rows. */
export declare const INITIAL_SELECTION: SelectionState;
/** Callbacks the pure panel view fires; the stateful container supplies all of them. */
export interface PanelActions {
    readonly refresh: () => void;
    readonly selectAcc: (id: number) => void;
    readonly gotoAcc: (id: number) => void;
    readonly filterAcc: (filter: AcceptanceFilter) => void;
    readonly clearAccFilter: () => void;
    readonly toggleEvidence: (id: string) => void;
    readonly filterEvidence: (filter: EvidenceFilter) => void;
    readonly clearEvidenceFilter: () => void;
    readonly toggleShowAll: () => void;
    readonly clearAcc: () => void;
    readonly locateLinked: () => void;
    readonly clearEvidenceFocus: () => void;
    readonly copy: (record: EvidenceView) => void;
    readonly open: (record: EvidenceView) => void;
}
/** Props of the pure sidebar view (exported so tests can render every state). */
export interface MissionPanelViewProps {
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Session id; absent/empty renders the no-session state. */
    readonly sessionId?: string;
    /** Loading phase of the last read. */
    readonly phase: PanelPhase;
    /** Latest snapshot, when any read succeeded. */
    readonly snapshot?: MissionSnapshot;
    /** Latest read-only team snapshot, when any read succeeded. */
    readonly team?: TeamView;
    /** Last read error; with a snapshot present it renders the stale-read line. */
    readonly error?: string;
    /** Interaction state (defaults to `INITIAL_SELECTION`). */
    readonly selection?: SelectionState;
    /** Action-announcement text for the screen-reader live region. */
    readonly announcement?: string;
    /** Copy/open feedback text; empty/absent hides the toast. */
    readonly feedback?: string | null;
    /** True when the shell provided `openFile`; controls the file "Open" button. */
    readonly canOpenFile?: boolean;
    /** Interaction callbacks; all optional so tests can render without wiring. */
    readonly actions?: Partial<PanelActions>;
    /** Scroll container ref, owned by the stateful container that places focus and scroll. */
    readonly scrollRef?: RefObject<HTMLDivElement | null>;
}
/** Compact status line read by the summary live region (never the whole card). */
export declare function liveSummaryOf(options: {
    readonly session: boolean;
    readonly phase: PanelPhase;
    readonly snapshot?: MissionSnapshot;
    readonly error?: string;
    readonly t: (key: string) => string;
}): string;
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
 * Render the sidebar panel from explicit state, without hooks.
 *
 * Exported so tests can statically render loading, error, empty, ready, closed and
 * stale-read states (the stateful wrapper cannot reach those states without effects).
 * @param props - display state, selection, feedback and callbacks.
 * @returns the sidebar panel markup.
 */
export declare function MissionPanelView(props: MissionPanelViewProps): JSX.Element;
/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host reads.
 * @returns the panel.
 */
export declare function MissionPanel(props: PanelProps): JSX.Element | null;
