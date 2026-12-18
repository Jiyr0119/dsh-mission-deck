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

    try {
      ctx.inject(['tools'], (scope) => {
        const tools = scope as unknown as { tools: { register(tool: unknown): () => void } }
        const disposers: Array<() => void> = []
        for (const tool of createTools(store, config) as MissionTool[]) {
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
  },
}
