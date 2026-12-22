/**
 * The `mission` Typert Remote service, used by the right-sidebar panel.
 *
 * One unary method: `snapshot(sessionId)`. The parameter is named `sessionId` on
 * purpose — the gateway's default resource resolver authorizes a call by the session it
 * targets, so a browser peer can only read a conversation it is allowed to see. The
 * service never enumerates sessions and never accepts a path.
 *
 * The panel needs a Host bridge at all because the mission card lives in the plugin's
 * journal, not in the session event log: there is nothing for a session projection to
 * fold.
 *
 * @module @jiyr0119/dsh-mission-deck/host/remote
 */
import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { MissionStore } from './store';
/**
 * Serialize the current card for one session.
 * @param store - journal to read.
 * @param sessionId - target session; empty is refused, not defaulted.
 * @param head - current HEAD sha, or null.
 * @returns the snapshot JSON the panel renders.
 */
export declare function missionSnapshotText(store: MissionStore, sessionId: string, head: string | null): Promise<string>;
/** Host half of the panel channel. */
export declare class MissionDeckService extends TypertRemoteService {
    private readonly store;
    private readonly cwdOf;
    /**
     * @param ctx - owning Cordis context.
     * @param store - journal this service reads.
     * @param cwdOf - working directory of a session, when its live Agent is known.
     */
    constructor(ctx: Context, store: MissionStore, cwdOf?: (sessionId: string) => string | null);
    /**
     * Read one conversation's mission card.
     * @param sessionId - target session, authorized by the gateway.
     * @param signal - cancellation channel owned by the gateway.
     * @returns the snapshot JSON (empty snapshot when no mission exists).
     */
    snapshot(sessionId: string, signal: AbortSignal): Promise<string>;
}
