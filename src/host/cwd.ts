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
import { disposeObservation, type ProjectionsLike, type SessionQueryLike, type SessionsLike } from './adapters'

/** The part of the Session object whose working directory we read. */
export interface SessionCwdLike {
  /** Immutable Session header; `cwd` is the original project directory, when any. */
  readonly header?: { readonly cwd?: unknown }
}

/** A live Agent as carried by a tool execution or the agents registry. */
export interface AgentCwdLike extends SessionCwdLike {
  readonly id?: unknown
  readonly session?: SessionCwdLike
}

/** The bit of the workingDirectory service used here. */
export interface WorkingDirectoryLike {
  ensure?(agent: unknown, signal?: AbortSignal): Promise<string>
  get?(session: unknown): string
}

/** The bit of the agents registry used for a cold/session-id lookup. */
export interface AgentsLike {
  get?(id: string): unknown
}

/** Services read at call time; every member may be absent in a reduced host. */
export interface CwdServices {
  readonly workingDirectory?: WorkingDirectoryLike
  readonly sessions?: SessionsLike
  readonly agents?: AgentsLike
  readonly sessionProjections?: ProjectionsLike
  readonly sessionQuery?: SessionQueryLike
}

/** A non-empty directory string. */
export function isUsableDirectory(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** Read the effective `workingDirectory` projection of a live Session, when recorded. */
function projectionDirectory(session: unknown, projections: ProjectionsLike | undefined): string | null {
  if (session === null || session === undefined || projections?.getProjections === undefined) return null
  try {
    const result = projections.getProjections(session, ['workingDirectory']) as { values?: Record<string, unknown> } | null | undefined
    const directory = result?.values?.workingDirectory
    return isUsableDirectory(directory) ? directory : null
  } catch {
    return null
  }
}

/** Read the immutable project directory from a Session header. */
function headerDirectory(session: unknown): string | null {
  const directory = (session as SessionCwdLike | null | undefined)?.header?.cwd
  return isUsableDirectory(directory) ? directory : null
}

/** The Session's effective directory: the projection first, then the original project. */
export function sessionDirectory(session: unknown, projections: ProjectionsLike | undefined): string | null {
  return projectionDirectory(session, projections) ?? headerDirectory(session)
}

/** Validate/repair a live Agent's directory through the platform service. */
async function ensuredDirectory(agent: unknown, workingDirectory: WorkingDirectoryLike | undefined): Promise<string | null> {
  if (agent === null || agent === undefined || workingDirectory?.ensure === undefined) return null
  try {
    const directory = await workingDirectory.ensure(agent)
    return isUsableDirectory(directory) ? directory : null
  } catch {
    return null
  }
}

/**
 * Resolve one live Agent's directory without requiring the workingDirectory service.
 * @param agent - the Agent carried by a tool call or returned by `agents.get`.
 * @param services - services read at call time.
 * @returns the directory, or null when no source knows it.
 */
export async function resolveAgentCwd(agent: unknown, services: CwdServices): Promise<string | null> {
  if (agent === null || agent === undefined) return null
  const live = agent as AgentCwdLike
  const fromSession = sessionDirectory(live.session ?? agent, services.sessionProjections)
  if (fromSession !== null) return fromSession
  const ensured = await ensuredDirectory(agent, services.workingDirectory)
  if (ensured !== null) return ensured
  const id = live.id
  if (typeof id === 'string' && id !== '') {
    // Look up the session through the sessions store, but never via `agents.get` for
    // the same unknown agent again: that could recurse when the agent has no session.
    return resolveSessionCwd(id, { ...services, agents: undefined })
  }
  return null
}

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
export async function resolveSessionCwd(sessionId: string, services: CwdServices): Promise<string | null> {
  if (typeof sessionId !== 'string' || sessionId === '') return null

  const agents = services.agents
  if (agents?.get !== undefined) {
    try {
      const agent = await agents.get(sessionId)
      if (agent !== null && agent !== undefined) {
        const fromSession = sessionDirectory((agent as AgentCwdLike).session ?? agent, services.sessionProjections)
        if (fromSession !== null) return fromSession
        const ensured = await ensuredDirectory(agent, services.workingDirectory)
        if (ensured !== null) return ensured
      }
    } catch {
      /* fall through to the live Session and cold observation paths */
    }
  }

  const sessions = services.sessions
  if (sessions?.get !== undefined) {
    try {
      const session = sessions.get(sessionId)
      if (session !== null && session !== undefined) {
        const fromSession = sessionDirectory(session, services.sessionProjections)
        if (fromSession !== null) return fromSession
        // A Session with no original directory at all uses the deployment default,
        // which is what workingDirectory.get is designed to return.
        const directory = services.workingDirectory?.get?.(session)
        if (isUsableDirectory(directory)) return directory
      }
    } catch {
      /* fall through to the cold observation path */
    }
  }

  const query = services.sessionQuery
  if (query?.observeSession !== undefined) {
    let observation: Awaited<ReturnType<NonNullable<SessionQueryLike['observeSession']>>> | null = null
    try {
      observation = await query.observeSession(sessionId, { projectionMode: 'all' })
      const fromProjection = observation.projections?.values?.workingDirectory
      if (isUsableDirectory(fromProjection)) return fromProjection
      const fromHeader = observation.header?.cwd
      if (isUsableDirectory(fromHeader)) return fromHeader
    } catch {
      /* no cold observation available */
    } finally {
      disposeObservation(observation)
    }
  }

  return null
}
