/**
 * Client-side access to the `mission` Remote namespace.
 *
 * Third-party namespaces are not statically known to the client bundle, so the plugin
 * mounts its own Host-for-Client contribution: `ctx.remote.$mount(contribution)`. Once
 * mounted, the namespace appears as `ctx.remote[MISSION_NAMESPACE]`, which is how the
 * panel waits for it instead of racing the mount.
 *
 * The descriptor is handwritten because the official Typert generator only supports the
 * DSH monorepo layout. The invocation shape is the generated one: a strict codec
 * (`mode: 'strict'` plus a `create()` factory) per parameter and for the result.
 *
 * @module @jiyr0119/dsh-mission-deck/client/remote
 */
import { MISSION_NAMESPACE, PACKAGE_NAME, parseSnapshot, parseTeamView, type MissionSnapshot, type TeamView } from '../shared'

/** One Remote failure as it crosses the wire. */
export interface RemoteFailureLike {
  readonly code?: string
  readonly message?: string
}

/** Wire envelope of one unary Remote call. */
export type RemoteResultLike<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error?: RemoteFailureLike }

/** A strict codec: the shape must match generated output. */
export interface StrictCodec<Value = unknown> {
  readonly mode: 'strict'
  readonly typeSymbol: string
  readonly create: () => { parse(value: unknown): Value }
  readonly description?: string
}

/** The mounted namespace face: two unary calls. */
export interface MissionFace {
  snapshot(sessionId: string, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
  team(sessionId: string, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
}

/** Structural subset of `ctx.remote` used by this plugin. */
export interface RemoteLike {
  $mount(contribution: unknown): Promise<() => Promise<void>>
  readonly [MISSION_NAMESPACE]?: MissionFace
}

/** Host-for-Client contribution consumed by `ctx.remote.$mount()`. */
export interface MissionContribution {
  readonly package: string
  readonly descriptors: readonly unknown[]
}

/** Build a strict codec around an explicit parser. */
function strictCodec<Value>(typeSymbol: string, parse: (value: unknown) => Value, description?: string): StrictCodec<Value> {
  return { mode: 'strict', typeSymbol, create: () => ({ parse }), ...description === undefined ? {} : { description } }
}

const STRING_CODEC = strictCodec<string>(
  `${PACKAGE_NAME}#${MISSION_NAMESPACE}/snapshot:sessionId`,
  (value) => {
    if (typeof value !== 'string') throw new TypeError('sessionId must be a string')
    return value
  },
  'target session id; the gateway authorizes the call against this session.',
)

const RESULT_CODEC = strictCodec<string>(
  `${PACKAGE_NAME}#${MISSION_NAMESPACE}/snapshot:result`,
  (value) => {
    if (typeof value !== 'string') throw new TypeError('snapshot result must be a string')
    return value
  },
  'mission card snapshot as JSON.',
)

/** The contribution the browser half mounts. */
export const MISSION_CONTRIBUTION: MissionContribution = {
  package: PACKAGE_NAME,
  descriptors: [
    {
      id: `${PACKAGE_NAME}#${MISSION_NAMESPACE}/snapshot`,
      service: MISSION_NAMESPACE,
      namespace: MISSION_NAMESPACE,
      method: 'snapshot',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'sessionId', wire: 'sessionId', source: 'json', codec: STRING_CODEC }],
      cancellation: { parameter: 'signal' },
      result: RESULT_CODEC,
      description: 'Read one conversation\'s mission card.',
    },
    {
      id: `${PACKAGE_NAME}#${MISSION_NAMESPACE}/team`,
      service: MISSION_NAMESPACE,
      namespace: MISSION_NAMESPACE,
      method: 'team',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'sessionId', wire: 'sessionId', source: 'json', codec: STRING_CODEC }],
      cancellation: { parameter: 'signal' },
      result: RESULT_CODEC,
      description: 'Read the read-only neighbours (swarm board, tower missions, context budget) for one conversation.',
    },
  ],
}

/** Outcome of one team read, flattened for rendering. */
export type TeamOutcome =
  | { readonly ok: true, readonly team: TeamView }
  | { readonly ok: false, readonly code: string, readonly error: string }

/**
 * Call `team(sessionId)` and parse the view.
 * @param face - mounted namespace face, or null while the contribution is mounting.
 * @param sessionId - target session.
 * @returns the view or a named failure; never throws.
 */
export async function callTeam(face: MissionFace | null, sessionId: string): Promise<TeamOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the mission channel is still mounting' }
  if (typeof sessionId !== 'string' || sessionId === '') {
    return { ok: false, code: 'no-session', error: 'no conversation selected' }
  }
  try {
    const result = await face.team(sessionId)
    if (result.ok !== true) {
      return { ok: false, code: result.error?.code ?? 'remote', error: result.error?.message ?? 'the Host refused the read' }
    }
    if (typeof result.value !== 'string') return { ok: false, code: 'bad-response', error: 'the Host returned a non-string team view' }
    const team = parseTeamView(result.value)
    if (team === null) return { ok: false, code: 'bad-response', error: 'the team view could not be parsed' }
    return { ok: true, team }
  } catch (error) {
    return { ok: false, code: 'local-error', error: String((error as Error)?.message ?? error) }
  }
}

/** Outcome of one panel read, flattened for rendering. */
export type SnapshotOutcome =
  | { readonly ok: true, readonly snapshot: MissionSnapshot }
  | { readonly ok: false, readonly code: string, readonly error: string }

/**
 * Call `mission.snapshot` and parse the card.
 *
 * Never throws: the panel renders a retry line on failure instead of a crashed tab.
 * @param face - mounted namespace face, or null while the contribution is still mounting.
 * @param sessionId - target session; empty is reported, not defaulted.
 * @returns the parsed snapshot or a named failure.
 */
export async function callSnapshot(face: MissionFace | null, sessionId: string): Promise<SnapshotOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the mission channel is still mounting' }
  if (typeof sessionId !== 'string' || sessionId === '') {
    return { ok: false, code: 'no-session', error: 'no conversation selected' }
  }
  try {
    const result = await face.snapshot(sessionId)
    if (result.ok !== true) {
      return { ok: false, code: result.error?.code ?? 'remote', error: result.error?.message ?? 'the Host refused the read' }
    }
    if (typeof result.value !== 'string') return { ok: false, code: 'bad-response', error: 'the Host returned a non-string snapshot' }
    const snapshot = parseSnapshot(result.value)
    if (snapshot === null) return { ok: false, code: 'bad-response', error: 'the snapshot could not be parsed' }
    return { ok: true, snapshot }
  } catch (error) {
    return { ok: false, code: 'local-error', error: String((error as Error)?.message ?? error) }
  }
}
