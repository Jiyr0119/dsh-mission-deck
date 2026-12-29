import type { ContextBudgetView, SubagentView, SwarmView, TeamView, TowerView } from '../shared';
/** Default swarm board directory: `<DSH_HOME>/storages/swarm-board`. */
export declare function defaultSwarmStateDir(): string;
/** Read `{ v, swarm: { ... } }` for one conversation; null on any mismatch. */
export declare function readSwarm(sessionId: string, stateDir?: string): Promise<SwarmView | null>;
/** Read `<git-common-dir>/dsh-tower/state.json`, schemaVersion 5; null on any mismatch. */
export declare function readTower(cwd: string, git?: (args: string[], cwd: string) => Promise<string | null>): Promise<TowerView | null>;
/** The bit of the sessions service this adapter reads. */
export interface SessionsLike {
    get?(id: string): unknown;
}
/** The bit of the sessionProjections service this adapter reads. */
export interface ProjectionsLike {
    getProjections?(session: unknown, keys?: readonly string[]): unknown;
}
/** The bit of `ctx.tokenMeter` this adapter reads. */
export interface TokenMeterLike {
    contextPressure?(session: unknown): {
        readonly pressureTokens?: unknown;
        readonly contextWindow?: unknown;
    } | null | undefined;
}
/** The bit of `ctx.subagents` this adapter reads. */
export interface SubagentsLike {
    listDescendants?(rootSessionId: string, signal?: AbortSignal): Promise<readonly unknown[]> | readonly unknown[];
}
/** The bit of `ctx.sessionQuery` used to read projections of a cold session. */
export interface SessionQueryLike {
    observeSession?(sessionId: string, options?: {
        readonly signal?: AbortSignal;
        readonly projectionMode?: 'all' | 'none';
    }): Promise<{
        readonly header?: {
            readonly cwd?: unknown;
        };
        readonly projections?: {
            readonly values?: Record<string, unknown>;
        };
    }>;
}
/**
 * Read a budget from already-obtained projection values.
 * @param values - session projection values (live or cold observation).
 * @returns used/window/pct, or null.
 */
export declare function contextBudgetFromValues(values: Record<string, unknown> | undefined): ContextBudgetView | null;
/** Synchronously dispose a SessionObservation returned by `sessionQuery`. */
export declare function disposeObservation(observation: unknown): void;
/**
 * Read the context budget for one conversation.
 *
 * The dsh-context `contextTimeline` is preferred, then the token-meter
 * `contextPressure` projection (which the host's own context meter uses), then the
 * `tokenMeter` service. A session that is not live, a missing service, or a missing
 * window all yield null — the panel then hides the budget line instead of showing a
 * made-up percentage. Cold sessions are handled by the caller through
 * `sessionQuery.observeSession`.
 * @param sessions - `ctx.sessions`.
 * @param projections - `ctx.sessionProjections`.
 * @param sessionId - target conversation.
 * @param tokenMeter - `ctx.tokenMeter`, when present.
 * @returns used/window/pct, or null.
 */
export declare function readContextBudget(sessions: SessionsLike | undefined, projections: ProjectionsLike | undefined, sessionId: string, tokenMeter?: TokenMeterLike): ContextBudgetView | null;
/**
 * Read child subagent sessions from the Host's subagent catalog.
 *
 * Only `kind: 'child'` rows are exposed; diagnostic rows (a corrupt or unsupported
 * branch) are skipped. The service resolves children from the authorized root session
 * id; this adapter never enumerates other conversations. Any missing service or thrown
 * error degrades to null.
 * @param service - `ctx.subagents`.
 * @param sessionId - root conversation id.
 * @param signal - optional cancellation.
 * @returns up to 30 child entries, or null when the catalog is unavailable.
 */
export declare function readSubagents(service: SubagentsLike | undefined, sessionId: string, signal?: AbortSignal): Promise<readonly SubagentView[] | null>;
/**
 * Compose the team view for one conversation.
 * @param sessionId - target conversation.
 * @param options - resolvers supplied by the Host.
 * @returns the view; adapters that found nothing are null.
 */
export declare function collectTeam(sessionId: string, options?: {
    /** Session working directory; may resolve asynchronously (the Host wires it async). */
    readonly cwdOf?: (sessionId: string) => string | null | Promise<string | null>;
    readonly contextOf?: (sessionId: string) => ContextBudgetView | null | Promise<ContextBudgetView | null>;
    /** Child subagent catalog reader; omitted when the host service is unavailable. */
    readonly subagentsOf?: (sessionId: string, signal?: AbortSignal) => Promise<readonly SubagentView[] | null> | readonly SubagentView[] | null;
    /** Cancellation forwarded to the subagent catalog reader. */
    readonly signal?: AbortSignal;
    readonly swarmStateDir?: string;
    readonly towerReader?: (cwd: string) => Promise<TowerView | null>;
}): Promise<TeamView>;
