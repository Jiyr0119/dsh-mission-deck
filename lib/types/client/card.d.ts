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
 * the two deliberate checkpoints (`mission_status`, `mission_close`) keep the full card.
 * v0.9 gives the full card the same segmented coverage, readable goal and section rhythm
 * as the sidebar, while the compact row stays one line.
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
}
/**
 * Render the compact one-line summary used by the high-frequency mission tools.
 *
 * It keeps the status chip, a truncated goal, the coverage count, the evidence count and
 * an amber unverifiable count when there is one. Acceptance text and evidence refs stay
 * out of the chat row; the full card (or the `mission_status` / sidebar panel) shows them.
 * @param props - snapshot and translate seat.
 * @returns one line of summary markup.
 */
export declare function MissionCompactView({ snapshot, t }: {
    snapshot: MissionSnapshot;
    t: (key: string) => string;
}): JSX.Element;
/**
 * Render one mission card.
 * @param props - tool row phase, result block, translate seat and compact flag.
 * @returns the card, or a plain text fallback for a result this card cannot read.
 */
export declare function MissionCard(props: ToolviewProps): JSX.Element;
/** Props of the snapshot-only card view shared by the chat card and the panel. */
export interface MissionCardViewProps {
    /** Snapshot to render; `empty` is filtered by the caller. */
    readonly snapshot: MissionSnapshot;
    /** Localized string lookup. */
    readonly t: (key: string) => string;
}
/**
 * Render the full card from one snapshot (the chat checkpoint view).
 *
 * The sidebar panel composes the same sections as separate surfaces; this single-surface
 * composition stays compact in the conversation.
 * @param props - snapshot and translate seat.
 * @returns the card.
 */
export declare function MissionCardView({ snapshot, t }: MissionCardViewProps): JSX.Element;
