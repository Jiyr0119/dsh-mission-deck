/**
 * 任务舱 / Mission Deck — browser half.
 *
 * One contribution: a keyed `tool.call.toolview` entry per mission tool, so the chat
 * renders the card instead of a raw JSON row. There is no sidebar tab in v0.1 on
 * purpose — the card follows the conversation, and a panel is a later milestone.
 *
 * Registration goes through `registerSlot()`, which owns the explicit priority, the
 * duplicate-apply guard and the catch that keeps a delayed-declaration failure from
 * becoming a boot-fatal microtask.
 *
 * @module @jiyr0119/dsh-mission-deck/client
 */
import { CARD_TOOL_NAMES } from '../shared'
import { MissionCard, type ToolviewProps } from './card'
import { DICTS, LOCALE_IDS } from './locales'
import { registerSlot, type SlotsLike } from './register-slot'

/** Locale namespace: unique per plugin, never a built-in id. */
const NS = 'dsh-mission-deck'

/**
 * Shadowing rank for the keyed slot.
 *
 * The cell is the key (the wire tool name), which only this plugin registers for, so a
 * dynamic bundle's negative rank is enough to win over any shipped default. Stated
 * explicitly because omitting it leaves a second live copy colliding at the default.
 */
const SLOT_PRIORITY = -1

interface LocaleLike {
  register(ns: string, id: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

interface CtxLike {
  get(name: string): unknown
  effect(fn: () => (() => void) | void): unknown
}

/** Services this plugin needs before `apply()` runs. */
export const inject = ['slots', 'locale']

/**
 * Mount the card registrations.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: CtxLike): void {
  let translate = (key: string): string => DICTS.zh[key] ?? DICTS.en[key] ?? key

  try {
    const locale = ctx.get('locale') as LocaleLike | undefined
    if (locale !== undefined) {
      for (const id of LOCALE_IDS) locale.register(NS, id, DICTS[id])
      const bound = locale.bind(NS)
      translate = (key: string): string => {
        try {
          const value = bound(key)
          return typeof value === 'string' && value !== '' ? value : (DICTS.zh[key] ?? key)
        } catch {
          return DICTS.zh[key] ?? key
        }
      }
    }
  } catch (error) {
    console.warn(`[${NS}] locale service unavailable; card falls back to bundled dictionaries`, error)
  }

  const slots = ctx.get('slots') as SlotsLike | undefined
  if (slots === undefined) {
    console.warn(`[${NS}] slots service unavailable; the mission card will not mount`)
    return
  }

  for (const tool of CARD_TOOL_NAMES) {
    try {
      const component = (props: ToolviewProps) => <MissionCard {...props} t={props.t ?? translate} />
      registerSlot(
        ctx,
        slots,
        { name: 'tool.call.toolview', key: tool, priority: SLOT_PRIORITY, locale: NS },
        component as never,
      )
    } catch (error) {
      // One refused card must not take the remaining two with it.
      console.error(`[${NS}] card registration failed for ${tool}:`, error)
    }
  }
}
