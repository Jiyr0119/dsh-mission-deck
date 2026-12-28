/**
 * 任务舱 / Mission Deck — Host half.
 *
 * Seven tools and one command:
 * - `mission_start` freezes the goal and acceptance criteria;
 * - `mission_plan` records an optional plan (approval, when wanted, belongs to DSH `/plan`);
 * - `mission_evidence` records a receipt (measured or self-reported) against them;
 * - `mission_status` reads the card back from the journal;
 * - `mission_close` closes the mission; `delivered` may ask the user via userQuestions;
 * - `/deck` prints the card, lists or exports missions and resumes an archived card.
 *
 * `apply()` never throws: a refused registration must not take the Host's boot with it.
 *
 * @module @jiyr0119/dsh-mission-deck
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { ACCEPTANCE_MAX, type ClosePolicy } from './shared'
import { MissionStore, defaultJournalDir } from './host/store'
import { createTools, type AcceptanceAnswer, type AcceptanceQuestion, type MissionTool, type ReviewStartRequest } from './host/tools'
import { createDeckCommand } from './host/command'
import { readField, type ConfigField } from './host/config'
import { MissionDeckService } from './host/remote'
import {
  contextBudgetFromValues,
  defaultSwarmStateDir,
  disposeObservation,
  readContextBudget,
  readSubagents,
  type ProjectionsLike,
  type SessionQueryLike,
  type SessionsLike,
  type SubagentsLike,
  type TokenMeterLike,
} from './host/adapters'

/**
 * Standing instruction that makes the ledger self-enforcing.
 *
 * Without it v0.1 depended on the model remembering to call the tools; with it every
 * session is told, once, when a mission is expected. It is short on purpose: a long
 * paragraph per request would cost more than the card saves.
 */
const USAGE_NUDGE = [
  '任务舱：多步骤交付任务先调 mission_start 冻结验收；需要计划时调 mission_plan 记录（审批用 DSH /plan，不阻塞证据/关闭）；',
  '每完成可验证的一步调 mission_evidence（test/file/commit/review 为实测，note 不算；Git 仓库自动绑定 HEAD，无指纹不算覆盖，HEAD 变了证据标 stale）；',
  '需要复核时调 mission_review（review: required 时交付必须有新鲜 pass 裁决）；',
  '声称完成前调 mission_status；收尾调 mission_close，delivered 需全部验收有新鲜实测证据（acceptance: user 时还要用户确认），否则用 partial/abandoned 并在 summary 说明。',
].join('')

/** Resolved plugin settings. */
export interface MissionDeckConfig {
  /** Journal directory; empty uses `<DSH_HOME>/mission-deck` (default `~/.dsh/mission-deck`). */
  readonly dataDir?: ConfigField<string>
  /** Most acceptance criteria a mission may freeze. */
  readonly maxAcceptance?: ConfigField<number>
  /** Delivery acceptance: `auto` (default) or `user` (delivered is confirmed through userQuestions). */
  readonly acceptance?: ConfigField<string>
  /** Reviewer requirement: `off` (default) or `required` (delivered needs a fresh pass verdict). */
  readonly review?: ConfigField<string>
  /** Subagent provider used for the reviewer (default `spawn`). */
  readonly reviewProvider?: ConfigField<string>
}

/** Persisted settings, in form order. */
export const Config = z.object({
  dataDir: z.string().default('').volatile(),
  maxAcceptance: z.number().default(ACCEPTANCE_MAX).min(1).max(ACCEPTANCE_MAX).step(1).volatile(),
  acceptance: z.string().default('auto').volatile(),
  review: z.string().default('off').volatile(),
  reviewProvider: z.string().default('spawn').volatile(),
})

/**
 * Read the close checks from the live config.
 * @param config - resolved settings.
 * @returns a getter for the current close policy (`acceptance` / `review`).
 */
function closePolicyOf(config: MissionDeckConfig): () => ClosePolicy {
  return () => ({
    acceptance: String(readField(config.acceptance, 'auto')).trim().toLowerCase() === 'user' ? 'user' : 'auto',
    review: String(readField(config.review, 'off')).trim().toLowerCase() === 'required' ? 'required' : 'off',
  })
}

/** Option labels of the human acceptance question; only the exact accept label records. */
const ACCEPT_LABEL = '接受交付 · Accept delivery'
const REJECT_LABEL = '暂不接受 · Keep open'

/**
 * Launch a reviewer subagent through the platform's subagents service.
 *
 * The reviewer runs in its own child session and is told, in the brief, to answer only
 * through `mission_verdict`; the mapping written by `mission_review` is the only thing
 * that lets that child session record a verdict.
 * @param ctx - plugin context.
 * @param provider - subagent provider name.
 * @returns a starter that returns the child session id, or null when unavailable.
 */
function reviewerStarter(ctx: Context, provider: () => string): (request: ReviewStartRequest) => Promise<{ reviewerSessionId: string } | null> {
  return async (request) => {
    const subagents = ctx.get('subagents') as { startActivation?: (spec: unknown) => Promise<{ childId?: unknown }> } | undefined
    if (subagents?.startActivation === undefined || request.agent === undefined) return null
    try {
      const activation = await subagents.startActivation({
        provider: provider(),
        label: `mission-review-${request.missionId}`,
        parent: request.agent,
        delivery: 'parent',
        signal: request.signal ?? new AbortController().signal,
        prompt: [{ type: 'text', text: request.brief }],
      })
      const childId = activation?.childId
      return typeof childId === 'string' && childId !== '' ? { reviewerSessionId: childId } : null
    } catch (error) {
      console.warn('[mission-deck] could not start the reviewer subagent:', error)
      return null
    }
  }
}

/**
 * Resolve the `userQuestions` service lazily on every question: the service may mount
 * after this plugin, and an unavailable service must report `unavailable`, never
 * auto-accept.
 * @param ctx - plugin context.
 * @returns the acceptance channel.
 */
function userAcceptance(ctx: Context): (question: AcceptanceQuestion) => Promise<AcceptanceAnswer> {
  return async (question) => {
    const questions = ctx.get('userQuestions') as { ask?: (input: unknown) => Promise<unknown> } | undefined
    if (questions?.ask === undefined) return { approved: false, unavailable: true }
    try {
      const answer = await questions.ask({
        agent: question.agent,
        signal: question.signal,
        questions: [{
          id: 'mission-deck-accept',
          header: '交付确认',
          question: `接受任务 ${question.missionId} 的交付？`,
          detail: [
            `目标：${question.goal.slice(0, 200)}`,
            `验收：${question.covered}/${question.total} 条有新鲜实测证据${question.summary === null ? '' : `；结论：${question.summary}`}`,
            `接受会记录为这一次交付的确认（摘要 ${question.digest}）；不接受可继续补证据，或用 partial/abandoned 结案。`,
          ].join('\n'),
          options: [
            { label: ACCEPT_LABEL, description: '记录人类接受，任务以 delivered 关闭。' },
            { label: REJECT_LABEL, description: '不记录接受，任务保持打开。' },
          ],
        }],
      })
      const record = answer as { answers?: unknown } | unknown[] | null
      const list = Array.isArray(record)
        ? record
        : Array.isArray((record as { answers?: unknown } | null)?.answers)
          ? (record as { answers: unknown[] }).answers
          : []
      const choice = list.find((item): item is { id?: unknown, selected?: unknown, custom?: unknown } => typeof item === 'object' && item !== null && (item as { id?: unknown }).id === 'mission-deck-accept')
      const selected = Array.isArray(choice?.selected) ? choice.selected : []
      const approved = selected.length === 1 && selected[0] === ACCEPT_LABEL && !choice?.custom
      return { approved }
    } catch (error) {
      const code = (error as { code?: unknown, cause?: { code?: unknown } } | undefined)?.cause?.code
        ?? (error as { code?: unknown } | undefined)?.code
      if (code === 'ASK_CANCELLED') return { approved: false, cancelled: true }
      console.warn('[mission-deck] userQuestions.ask failed:', error)
      return { approved: false, unavailable: true }
    }
  }
}

/** Plugin entry consumed by the Cordis Loader. */
export default {
  Config,
  /**
   * Register the tool set and the command.
   * @param ctx - the plugin's Cordis context.
   * @param config - resolved settings.
   */
  apply(ctx: Context, config: MissionDeckConfig = {}): void {
    // Volatile fields arrive as live getters, so read through the field instead of
    // testing `typeof` (a getter object is not a string and would silently fall back).
    const configured = readField(config.dataDir, '').trim()
    const store = new MissionStore(configured === '' ? defaultJournalDir() : configured)
    const closePolicy = closePolicyOf(config)

    // A session works in its own directory, not the Host process's: read it through
    // the platform's workingDirectory service. `ensure` validates and repairs the
    // directory for a live Agent; `get` answers for a live Session the panel names.
    // `agents` maps a session id to its live Agent so `ensure` can be tried first.
    const workingDirectory = ctx.get('workingDirectory') as unknown as {
      ensure?(agent: unknown, signal?: AbortSignal): Promise<string>
      get?(session: unknown): string
    } | undefined
    const sessions = ctx.get('sessions') as unknown as {
      get?(id: string): unknown
    } | undefined
    const agents = ctx.get('agents') as unknown as {
      get?(id: string): unknown
    } | undefined
    // Resolve these lazily on every read: sessionProjections/tokenMeter/subagents may
    // mount after this plugin, and the panel polls long after apply() has returned.
    const contextOf = async (sessionId: string, signal?: AbortSignal) => {
      const sessions = ctx.get('sessions') as SessionsLike | undefined
      const projections = ctx.get('sessionProjections') as ProjectionsLike | undefined
      const tokenMeter = ctx.get('tokenMeter') as TokenMeterLike | undefined
      const live = readContextBudget(sessions, projections, sessionId, tokenMeter)
      if (live !== null) return live
      // A cold session has no live projection table; read the same projections
      // through the query service's observation lease, then dispose it.
      const query = ctx.get('sessionQuery') as SessionQueryLike | undefined
      if (query?.observeSession === undefined) return null
      let observation: Awaited<ReturnType<NonNullable<SessionQueryLike['observeSession']>>> | null = null
      try {
        observation = await query.observeSession(sessionId, signal === undefined ? {} : { signal })
        return contextBudgetFromValues(observation.projections?.values)
      } catch {
        return null
      } finally {
        if (observation !== null) disposeObservation(observation)
      }
    }
    const subagentsOf = async (sessionId: string, signal?: AbortSignal) => {
      // The catalog can be cold (persisted session), so bound one panel poll with a
      // short timeout while still forwarding the caller's cancellation.
      const controller = new AbortController()
      const abort = (): void => controller.abort()
      if (signal?.aborted === true) controller.abort()
      else signal?.addEventListener('abort', abort, { once: true })
      const timer = setTimeout(abort, 2000)
      try {
        return await readSubagents(ctx.get('subagents') as SubagentsLike | undefined, sessionId, controller.signal)
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
      }
    }
    const isDir = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
    /** Validate/repair a live Agent's directory; null when `ensure` is unavailable or fails. */
    const ensureAgent = async (agent: unknown): Promise<string | null> => {
      if (agent === undefined || agent === null || workingDirectory?.ensure === undefined) return null
      try {
        const dir = await workingDirectory.ensure(agent)
        return isDir(dir) ? dir : null
      } catch {
        return null
      }
    }
    /**
     * Async session directory: first resolve the live Agent through `agents.get` and
     * `workingDirectory.ensure`; then fall back to `sessions.get` + `workingDirectory.get`.
     * Returns null when neither path knows the session (never `process.cwd()`).
     */
    const cwdOfSession = async (sessionId: string): Promise<string | null> => {
      if (agents?.get !== undefined) {
        try {
          const ensured = await ensureAgent(await agents.get(sessionId))
          if (ensured !== null) return ensured
        } catch {
          /* fall through to the session lookup */
        }
      }
      if (workingDirectory?.get === undefined || sessions?.get === undefined) return null
      try {
        const session = sessions.get(sessionId)
        if (session === undefined || session === null) return null
        const dir = workingDirectory.get(session)
        return isDir(dir) ? dir : null
      } catch {
        return null
      }
    }
    /**
     * Directory of a live Agent carried by a tool call: prefer `ensure`, then fall back
     * to the async session lookup by the agent's id; null when neither is available.
     */
    const cwdOfAgent = async (agent: unknown): Promise<string | null> => {
      if (agent === undefined || agent === null) return null
      const ensured = await ensureAgent(agent)
      if (ensured !== null) return ensured
      const id = (agent as { id?: unknown }).id
      return isDir(id) ? cwdOfSession(id) : null
    }

    // The panel channel: one unary method authorized by the gateway against the
    // sessionId parameter. A duplicate mount (second copy of this bundle) throws on
    // the namespace; the tools and command below still register.
    try {
      new MissionDeckService(ctx, store, {
        cwdOf: cwdOfSession,
        contextOf,
        subagentsOf,
        swarmStateDir: defaultSwarmStateDir(),
        policy: closePolicy,
      })
    } catch (error) {
      console.error('[mission-deck] Remote service unavailable; the sidebar panel will show a retry line:', error)
    }

    try {
      ctx.inject(['tools'], (scope) => {
        const tools = scope as unknown as { tools: { register(tool: unknown): () => void } }
        const disposers: Array<() => void> = []
        const startReview = reviewerStarter(ctx, () => {
          const configured = readField(config.reviewProvider, 'spawn').trim()
          return configured === '' ? 'spawn' : configured
        })
        for (const tool of createTools(store, config, { cwd: (exec) => cwdOfAgent((exec as { agent?: unknown } | undefined)?.agent), askAcceptance: userAcceptance(ctx), startReview }) as MissionTool[]) {
          try {
            disposers.push(tools.tools.register(tool))
          } catch (error) {
            console.error('[mission-deck] tool registration failed:', tool.name, error)
          }
        }
        ;(ctx as unknown as { effect(fn: () => void): void }).effect(() => () => {
          for (const dispose of disposers) {
            try {
              dispose()
            } catch {
              /* a disposed registration is already gone */
            }
          }
        })
      })
    } catch (error) {
      console.error('[mission-deck] tools service unavailable; mission tools are off:', error)
    }

    try {
      ctx.inject(['commands'], (scope) => {
        const commands = scope as unknown as { commands: { register(definition: unknown): () => void } }
        const dispose = commands.commands.register(createDeckCommand(store, {
          cwdOf: (sessionId, agent) => agent === undefined ? cwdOfSession(sessionId) : cwdOfAgent(agent),
          policy: closePolicy,
          maxAcceptance: () => Math.min(Math.max(1, Math.trunc(readField(config.maxAcceptance, ACCEPTANCE_MAX))), ACCEPTANCE_MAX),
        }))
        ;(ctx as unknown as { effect(fn: () => void): void }).effect(() => () => {
          try {
            dispose()
          } catch {
            /* already gone */
          }
        })
      })
    } catch (error) {
      console.error('[mission-deck] commands service unavailable; /deck is off:', error)
    }

    try {
      ctx.inject(['systemPrompt'], (scope) => {
        const systemPrompt = (scope as unknown as { systemPrompt?: { section?(definition: unknown): (() => void) | void } }).systemPrompt
        if (systemPrompt?.section === undefined) return
        const dispose = systemPrompt.section({ name: 'mission-deck:usage', order: 16000, text: USAGE_NUDGE })
        ;(ctx as unknown as { effect(fn: () => void): void }).effect(() => () => {
          try {
            dispose?.()
          } catch {
            /* already gone */
          }
        })
      })
    } catch (error) {
      console.error('[mission-deck] systemPrompt service unavailable; the usage nudge is off:', error)
    }
  },
}
