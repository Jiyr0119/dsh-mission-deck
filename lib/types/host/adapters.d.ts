import type { ContextBudgetView, SwarmView, TeamView, TowerView } from '../shared';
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
/**
 * Read the context budget from the dsh-context `contextTimeline` projection.
 *
 * A session that is not live, a missing projection, or a missing window all yield null;
 * the panel then hides the budget line instead of showing a made-up percentage.
 * @param sessions - `ctx.sessions`.
 * @param projections - `ctx.sessionProjections`.
 * @param sessionId - target conversation.
 * @returns used/window/pct, or null.
 */
export declare function readContextBudget(sessions: SessionsLike | undefined, projections: ProjectionsLike | undefined, sessionId: string): ContextBudgetView | null;
/**
 * Compose the team view for one conversation.
 * @param sessionId - target conversation.
 * @param options - resolvers supplied by the Host.
 * @returns the view; adapters that found nothing are null.
 */
export declare function collectTeam(sessionId: string, options?: {
    /** Session working directory; may resolve asynchronously (the Host wires it async). */
    readonly cwdOf?: (sessionId: string) => string | null | Promise<string | null>;
    readonly contextOf?: (sessionId: string) => ContextBudgetView | null;
    readonly swarmStateDir?: string;
    readonly towerReader?: (cwd: string) => Promise<TowerView | null>;
}): Promise<TeamView>;
