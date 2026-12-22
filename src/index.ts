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

/**
 * Standing instruction that makes the ledger self-enforcing.
 *
 * Without it v0.1 depended on the model remembering to call the tools; with it every
 * session is told, once, when a mission is expected. It is short on purpose: a long
 * paragraph per request would cost more than the card saves.
 */
const USAGE_NUDGE = [
  '任务舱（mission-deck）用法：用户交办多步骤、需要交付物或验收的任务时，先调用 mission_start 冻结目标与验收标准（验收不可后加）；',
  '每完成一项可验证的工作就调用 mission_evidence（kind: test/file/commit/review 为实测，note 仅自述，不覆盖验收；带 tip 时会随 HEAD 变化标 stale）；',
  '声称完成前调用 mission_status 确认每条验收都被新鲜实测证据覆盖；收尾调用 mission_close（delivered 需要全部覆盖，否则用 partial 或 abandoned 并写 summary）。',
  '一句话能答完的问题不要开任务。',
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

    // The panel channel: one unary method authorized by the gateway against the
    // sessionId parameter. A duplicate mount (second copy of this bundle) throws on
    // the namespace; the tools and command below still register.
    try {
      new MissionDeckService(ctx, store)
    } catch (error) {
      console.error('[mission-deck] Remote service unavailable; the sidebar panel will show a retry line:', error)
    }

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
