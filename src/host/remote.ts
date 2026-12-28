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
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { MISSION_NAMESPACE, emptySnapshot, encodeSnapshot, type ClosePolicy, type ContextBudgetView, type SubagentView } from '../shared'
import { replayAll, snapshotOf } from './mission'
import { headOf } from './tools'
import { collectTeam } from './adapters'
import type { MissionStore } from './store'

/**
 * Serialize the current card for one session.
 * @param store - journal to read.
 * @param sessionId - target session; empty is refused, not defaulted.
 * @param head - current HEAD sha, or null.
 * @param policy - close checks in effect; omitted means the default policy.
 * @returns the snapshot JSON the panel renders.
 */
export async function missionSnapshotText(store: MissionStore, sessionId: string, head: string | null, policy?: ClosePolicy): Promise<string> {
  if (typeof sessionId !== 'string' || sessionId.trim() === '') {
    throw new Error('sessionId is required')
  }
  const { events } = await store.read(sessionId)
  const states = replayAll(events)
  if (states.length === 0) return encodeSnapshot(emptySnapshot())
  return encodeSnapshot(snapshotOf(states, head, new Date().toISOString(), policy))
}

/** Resolvers the panel channel needs from the Host. */
export interface MissionDeckServiceOptions {
  /** Working directory of a session, when its live Agent is known; sync or async. */
  readonly cwdOf?: (sessionId: string) => string | null | Promise<string | null>
  /** Context budget of a live or cold session; null hides the card. */
  readonly contextOf?: (sessionId: string, signal?: AbortSignal) => ContextBudgetView | null | Promise<ContextBudgetView | null>
  /** Child subagent sessions of a conversation, when the host catalog is available. */
  readonly subagentsOf?: (sessionId: string, signal?: AbortSignal) => Promise<readonly SubagentView[] | null> | readonly SubagentView[] | null
  /** Swarm board directory; defaults to `<DSH_HOME>/storages/swarm-board`. */
  readonly swarmStateDir?: string
  /** Close checks in effect for the card (`acceptance` / `review`); omitted means the default policy. */
  readonly policy?: () => ClosePolicy
}

/** Host half of the panel channel. */
export class MissionDeckService extends TypertRemoteService {
  private readonly store: MissionStore
  private readonly cwdOf: (sessionId: string) => string | null | Promise<string | null>
  private readonly options: MissionDeckServiceOptions

  /**
   * @param ctx - owning Cordis context.
   * @param store - journal this service reads.
   * @param options - session directory, context budget and swarm directory resolvers.
   */
  constructor(ctx: Context, store: MissionStore, options: MissionDeckServiceOptions = {}) {
    super(ctx, MISSION_NAMESPACE)
    this.store = store
    this.options = options
    this.cwdOf = options.cwdOf ?? (() => null)
  }

  /**
   * Read one conversation's mission card.
   * @param sessionId - target session, authorized by the gateway.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the snapshot JSON (empty snapshot when no mission exists).
   */
  @Remote
  async snapshot(sessionId: string, signal: AbortSignal): Promise<string> {
    signal.throwIfAborted()
    const cwd = typeof sessionId === 'string' ? await this.cwdOf(sessionId) : null
    return missionSnapshotText(this.store, sessionId, await headOf(cwd ?? process.cwd()), this.options.policy?.())
  }

  /**
   * Read the read-only neighbours for one conversation: swarm board, tower missions
   * and the context budget. Every adapter degrades to null on its own.
   * @param sessionId - target session, authorized by the gateway.
   * @param signal - cancellation channel owned by the gateway.
   * @returns JSON of `TeamView`.
   */
  @Remote
  async team(sessionId: string, signal: AbortSignal): Promise<string> {
    signal.throwIfAborted()
    if (typeof sessionId !== 'string' || sessionId.trim() === '') {
      throw new Error('sessionId is required')
    }
    const view = await collectTeam(sessionId, {
      cwdOf: (id) => this.cwdOf(id),
      ...this.options.contextOf === undefined ? {} : { contextOf: (id: string) => this.options.contextOf?.(id, signal) ?? null },
      ...this.options.subagentsOf === undefined ? {} : { subagentsOf: this.options.subagentsOf },
      ...this.options.swarmStateDir === undefined ? {} : { swarmStateDir: this.options.swarmStateDir },
      signal,
    })
    return JSON.stringify(view)
  }
}
