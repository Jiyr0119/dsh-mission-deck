/**
 * The mission card, rendered inside the chat tool row.
 *
 * The Host returns the snapshot as JSON text (see `src/host/tools.ts`), so the card is a
 * pure function of that text: no remote call, no polling, no state. It renders inline
 * styles on purpose — the browser bundle must not import platform primitives, and the
 * card must look the same on both themes.
 *
 * v0.7 noise reduction: the high-frequency tools (`mission_start`, `mission_evidence`,
 * `mission_plan`, `mission_review`) render a compact one-line summary (`compact`), while
 * the two deliberate checkpoints (`mission_status`, `mission_close`) render the card.
 * v0.10 turns that card into a read-only snapshot: goal, coverage ring, evidence
 * composition counts, static acceptance cells and one next-step line. Evidence rows,
 * copy/open controls, "show all" and the detail sections now live only in the live
 * right-sidebar card; the snapshot's one action is "Open current mission card".
 *
 * @module @jiyr0119/dsh-mission-deck/client/card
 */
import type { JSX } from 'react';
import { type MissionSnapshot } from '../shared';
/** Props the chat tool row hands to a keyed `tool.call.toolview` entry. */
export interface ToolviewProps {
    /** `start` while the call runs, `result` once it settled. */
    readonly phase?: string;
    /** Wire tool name. */
    readonly toolName?: string;
    /** Settled result block: `content` carries the JSON string the Host returned. */
    readonly block?: {
        readonly content?: readonly {
            readonly type?: string;
            readonly text?: string;
        }[];
        readonly isError?: boolean;
        readonly error?: unknown;
    };
    /** Typed translate seat, supplied because the entry registers `locale`. */
    readonly t?: (key: string) => string;
    /**
     * Render the one-line summary instead of the full card. Set by the toolview
     * registration per wire tool name; defaults to the full card.
     */
    readonly compact?: boolean;
    /**
     * Open the live card in the right sidebar. Injected by the toolview registration for
     * the full-card tools (`mission_status`, `mission_close`); the compact summary does
     * not render the button.
     */
    readonly onOpenCurrent?: () => void;
}
/**
 * Render the compact one-line summary used by the high-frequency mission tools.
 *
 * It keeps the status chip, a truncated goal, the coverage count, the evidence count and
 * an amber unverifiable count when there is one. Acceptance text and evidence refs stay
 * out of the chat row; the checkpoint snapshot and the sidebar show them.
 * @param props - snapshot and translate seat.
 * @returns one line of summary markup.
 */
export declare function MissionCompactView({ snapshot, t }: {
    snapshot: MissionSnapshot;
    t: (key: string) => string;
}): JSX.Element;
/**
 * Render one mission card.
 * @param props - tool row phase, result block, translate seat, compact flag and open action.
 * @returns the card, or a plain text fallback for a result this card cannot read.
 */
export declare function MissionCard(props: ToolviewProps): JSX.Element;
/** Props of the snapshot-only card view shared by the chat card and the panel. */
export interface MissionCardViewProps {
    /** Snapshot to render; `empty` is filtered by the caller. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
    /** Open the live card in the right sidebar; the button renders only when provided. */
    readonly onOpenCurrent?: () => void;
}
/**
 * Render the read-only snapshot card from one tool result.
 *
 * This is a historical record, not a second live view: it holds no selection, filter or
 * polling state and never renders evidence rows or mutating controls. The only action is
 * the optional "Open current mission card" button, which jumps to the live sidebar.
 * @param props - snapshot, translate seat and optional open action.
 * @returns the snapshot card.
 */
export declare function MissionCardView({ snapshot, t, onOpenCurrent }: MissionCardViewProps): JSX.Element;
