/**
 * The mission card, rendered inside the chat tool row.
 *
 * The Host returns the snapshot as JSON text (see `src/host/tools.ts`), so the card is a
 * pure function of that text: no remote call, no polling, no state. It renders inline
 * styles on purpose — the browser bundle must not import platform primitives, and the
 * card must look the same on both themes.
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
}
/**
 * Render one mission card.
 * @param props - tool row phase, result block and translate seat.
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
 * Render the card body from one snapshot.
 * @param props - snapshot and translate seat.
 * @returns the card.
 */
export declare function MissionCardView({ snapshot, t }: MissionCardViewProps): JSX.Element;
