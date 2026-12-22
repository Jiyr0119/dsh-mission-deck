/**
 * 任务舱 / Mission Deck — Host half.
 *
 * Three tools and one read-only command, nothing else:
 * - `mission_start` freezes the goal and acceptance criteria;
 * - `mission_evidence` records a receipt (measured or self-reported) against them;
 * - `mission_status` reads the card back from the journal;
 * - `/deck status` prints the same card in chat.
 *
 * `apply()` never throws: a refused registration must not take the Host's boot with it.
 *
 * @module @jiyr0119/dsh-mission-deck
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { ACCEPTANCE_MAX } from './shared'
import { MissionStore, defaultJournalDir } from './host/store'
import { createTools, type MissionTool } from './host/tools'
import { createDeckCommand } from './host/command'
import { readField, type ConfigField } from './host/config'
import { MissionDeckService } from './host/remote'
import { defaultSwarmStateDir, readContextBudget } from './host/adapters'

/**
 * Standing instruction that makes the ledger self-enforcing.
 *
 * Without it v0.1 depended on the model remembering to call the tools; with it every
 * session is told, once, when a mission is expected. It is short on purpose: a long
 * paragraph per request would cost more than the card saves.
 */
const USAGE_NUDGE = [
  '任务舱：多步骤交付任务先调 mission_start 冻结验收；每完成可验证的一步调 mission_evidence（test/file/commit 为实测，note 不算；带 tip 用当前提交 sha）；',
  '声称完成前调 mission_status；收尾调 mission_close，delivered 需全部验收有新鲜实测证据，否则用 partial/abandoned 并在 summary 说明。一句话能答的问题不要开任务。',
].join('')

/** Resolved plugin settings. */
export interface MissionDeckConfig {
  /** Journal directory; empty uses `<DSH_HOME>/mission-deck` (default `~/.dsh/mission-deck`). */
  readonly dataDir?: ConfigField<string>
  /** Most acceptance criteria a mission may freeze. */
  readonly maxAcceptance?: ConfigField<number>
}

/** Persisted settings, in form order. */
export const Config = z.object({
  dataDir: z.string().default('').volatile(),
  maxAcceptance: z.number().default(ACCEPTANCE_MAX).min(1).max(ACCEPTANCE_MAX).step(1).volatile(),
})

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

    // A session works in its own directory, not the Host process's: read it through
    // the platform's workingDirectory service. `ensure` validates and repairs the
    // directory for a live Agent; `get` answers for a live Session the panel names.
    const workingDirectory = ctx.get('workingDirectory') as unknown as {
      ensure?(agent: unknown, signal?: AbortSignal): Promise<string>
      get?(session: unknown): string
    } | undefined
    const sessions = ctx.get('sessions') as unknown as {
      get?(id: string): unknown
    } | undefined
    const projections = ctx.get('sessionProjections') as unknown as {
      getProjections?(session: unknown, keys?: readonly string[]): unknown
    } | undefined
    const contextOf = (sessionId: string) => readContextBudget(sessions, projections, sessionId)
    const cwdOfExec = async (exec: unknown): Promise<string | null> => {
      const agent = (exec as { agent?: unknown } | undefined)?.agent
      if (workingDirectory?.ensure === undefined || agent === undefined) return null
      try {
        return await workingDirectory.ensure(agent)
      } catch {
        return null
      }
    }
    const cwdOfSession = (sessionId: string): string | null => {
      if (workingDirectory?.get === undefined || sessions?.get === undefined) return null
      try {
        const session = sessions.get(sessionId)
        return session === undefined ? null : workingDirectory.get(session)
      } catch {
        return null
      }
    }

    // The panel channel: one unary method authorized by the gateway against the
    // sessionId parameter. A duplicate mount (second copy of this bundle) throws on
    // the namespace; the tools and command below still register.
    try {
      new MissionDeckService(ctx, store, { cwdOf: cwdOfSession, contextOf, swarmStateDir: defaultSwarmStateDir() })
    } catch (error) {
      console.error('[mission-deck] Remote service unavailable; the sidebar panel will show a retry line:', error)
    }

    try {
      ctx.inject(['tools'], (scope) => {
        const tools = scope as unknown as { tools: { register(tool: unknown): () => void } }
        const disposers: Array<() => void> = []
        for (const tool of createTools(store, config, { cwd: cwdOfExec }) as MissionTool[]) {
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
        const dispose = commands.commands.register(createDeckCommand(store))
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
