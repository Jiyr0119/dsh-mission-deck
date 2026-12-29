/**
 * Resolve the working directory of a Session for mission tools, the command and the
 * panel Remote reader.
 *
 * The mission ledger is tied to the Session's project directory: relative file
 * evidence resolves against it and measured evidence binds to its git HEAD. The
 * platform's `workingDirectory` service is authoritative, but it must not be the only
 * source:
 *
 * - A live Agent's Session carries the immutable header cwd and the effective
 *   `workingDirectory` projection (which follows `workspace-root/change`). Reading
 *   those first works even when the service mounted after this plugin or the Agent is
 *   not in the service registry.
 * - A cold Session has no Agent and is usually absent from `sessions.get`; its
 *   projections and header are still available through `sessionQuery.observeSession`.
 * - Only when the Session has no recorded project at all does the platform fall back to
 *   its deployment default, which is what `workingDirectory.ensure`/`get` would return.
 *
 * Every service is passed in by the caller at call time (never cached at plugin apply
 * time); all failures degrade to `null` so callers can report a named error instead of
 * silently binding evidence to the Host process cwd.
 *
 * @module @jiyr0119/dsh-mission-deck/host/cwd
 */
import { type ProjectionsLike, type SessionQueryLike, type SessionsLike } from './adapters';
/** The part of the Session object whose working directory we read. */
export interface SessionCwdLike {
    /** Immutable Session header; `cwd` is the original project directory, when any. */
    readonly header?: {
        readonly cwd?: unknown;
    };
}
/** A live Agent as carried by a tool execution or the agents registry. */
export interface AgentCwdLike extends SessionCwdLike {
    readonly id?: unknown;
    readonly session?: SessionCwdLike;
}
/** The bit of the workingDirectory service used here. */
export interface WorkingDirectoryLike {
    ensure?(agent: unknown, signal?: AbortSignal): Promise<string>;
    get?(session: unknown): string;
}
/** The bit of the agents registry used for a cold/session-id lookup. */
export interface AgentsLike {
    get?(id: string): unknown;
}
/** Services read at call time; every member may be absent in a reduced host. */
export interface CwdServices {
    readonly workingDirectory?: WorkingDirectoryLike;
    readonly sessions?: SessionsLike;
    readonly agents?: AgentsLike;
    readonly sessionProjections?: ProjectionsLike;
    readonly sessionQuery?: SessionQueryLike;
}
/** A non-empty directory string. */
export declare function isUsableDirectory(value: unknown): value is string;
/** The Session's effective directory: the projection first, then the original project. */
export declare function sessionDirectory(session: unknown, projections: ProjectionsLike | undefined): string | null;
/**
 * Resolve one live Agent's directory without requiring the workingDirectory service.
 * @param agent - the Agent carried by a tool call or returned by `agents.get`.
 * @param services - services read at call time.
 * @returns the directory, or null when no source knows it.
 */
export declare function resolveAgentCwd(agent: unknown, services: CwdServices): Promise<string | null>;
/**
 * Resolve one Session's directory.
 *
 * Order: live Agent (projection/header → ensure) → live Session projection/header →
 * `workingDirectory.get` for a Session with no recorded project → cold observation
 * (`projectionMode: 'all'`, projection/header). A cold observation is always disposed.
 * @param sessionId - target conversation.
 * @param services - services read at call time.
 * @returns the directory, or null when no source knows it.
 */
export declare function resolveSessionCwd(sessionId: string, services: CwdServices): Promise<string | null>;
