/**
 * The `jiyr0119MissionDeck` Typert Remote service, used by the right-sidebar panel.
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
import { type ClosePolicy, type ContextBudgetView, type SubagentView } from '../shared';
import type { MissionStore } from './store';
/**
 * Serialize the current card for one session.
 * @param store - journal to read.
 * @param sessionId - target session; empty is refused, not defaulted.
 * @param head - current HEAD sha, or null.
 * @param policy - close checks in effect; omitted means the default policy.
 * @returns the snapshot JSON the panel renders.
 */
export declare function missionSnapshotText(store: MissionStore, sessionId: string, head: string | null, policy?: ClosePolicy): Promise<string>;
/** Resolvers the panel channel needs from the Host. */
export interface MissionDeckServiceOptions {
    /** Working directory of a session, when its live Agent is known; sync or async. */
    readonly cwdOf?: (sessionId: string) => string | null | Promise<string | null>;
    /** Context budget of a live or cold session; null hides the card. */
    readonly contextOf?: (sessionId: string, signal?: AbortSignal) => ContextBudgetView | null | Promise<ContextBudgetView | null>;
    /** Child subagent sessions of a conversation, when the host catalog is available. */
    readonly subagentsOf?: (sessionId: string, signal?: AbortSignal) => Promise<readonly SubagentView[] | null> | readonly SubagentView[] | null;
    /** Swarm board directory; defaults to `<DSH_HOME>/storages/swarm-board`. */
    readonly swarmStateDir?: string;
    /** Close checks in effect for the card (`acceptance` / `review`); omitted means the default policy. */
    readonly policy?: () => ClosePolicy;
}
/** Host half of the panel channel. */
export declare class MissionDeckService extends TypertRemoteService {
    private readonly store;
    private readonly cwdOf;
    private readonly options;
    /**
     * @param ctx - owning Cordis context.
     * @param store - journal this service reads.
     * @param options - session directory, context budget and swarm directory resolvers.
     */
    constructor(ctx: Context, store: MissionStore, options?: MissionDeckServiceOptions);
    /**
     * Read one conversation's mission card.
     * @param sessionId - target session, authorized by the gateway.
     * @param signal - cancellation channel owned by the gateway.
     * @returns the snapshot JSON (empty snapshot when no mission exists).
     */
    snapshot(sessionId: string, signal: AbortSignal): Promise<string>;
    /**
     * Read the read-only neighbours for one conversation: swarm board, tower missions
     * and the context budget. Every adapter degrades to null on its own.
     * @param sessionId - target session, authorized by the gateway.
     * @param signal - cancellation channel owned by the gateway.
     * @returns JSON of `TeamView`.
     */
    team(sessionId: string, signal: AbortSignal): Promise<string>;
}
