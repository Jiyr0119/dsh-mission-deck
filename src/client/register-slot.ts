/**
 * Safe slot registration — the one pattern this template teaches for every
 * contribution it makes into a platform slot.
 *
 * The platform's slot ledger is strict in ways that are easy to miss:
 *
 * 1. **A slot must be declared before it can be registered into.** Declarations come
 *    from the owner package (`dsh.client.inject` must load it first) or from a parent
 *    entry. `slots.inject(name, cb)` is the supported way to wait for a declaration.
 * 2. **Same cell + same priority throws.** The cell is the whole slot for `single`,
 *    `key`, for `keyed`, `id` for `list`. A *different* priority shadows instead of
 *    throwing, and the lowest priority renders. The platform's shipped entries default
 *    to 0 and dynamically loaded bundles are handed negative priorities by the loader
 *    facade — so a plugin that wants to *replace* shipped UI must say `-1`; a plugin
 *    that *adds* a key/id of its own uses 0. Never leave it to the default by accident:
 *    state it, because the default is also what a second live copy collides with.
 * 3. **A failure while waiting for a declaration is boot-fatal.** If the slot is already
 *    declared, `slots.inject` rethrows the callback's error to the caller (catchable).
 *    If the declaration arrives later, the platform stops the injection and rethrows
 *    the error from a `queueMicrotask` — no plugin `try`/`catch` can see it, and
 *    required client entries failing means the web UI does not boot.
 * 4. **A second live copy of the same plugin is normal** (a market double install, a
 *    reloaded bundle). Both copies see the same ledger, and the second one must skip
 *    rather than throw: the throw would abort its own `apply()` and silently take the
 *    rest of its surfaces with it.
 *
 * `registerSlot()` turns those four rules into one call:
 *
 * - it requires an explicit `priority` (see each call site's comment for the reason);
 * - it preflights `spec()`/`entries()`: its own leftover entry is skipped with a
 *   warning, another package's occupant is reported with `console.error` and skipped;
 * - it registers inside `slots.inject()` **and** hands that controller to
 *   `ctx.effect()`, so the registration lives exactly as long as the calling fiber and
 *   is also removed when the slot declaration collapses;
 * - it catches *inside* the injection callback — the delayed-declaration path where any
 *   escaping throw becomes an uncatchable boot crash — and logs the slot name instead;
 * - it returns an idempotent disposer the caller can also run early (e.g. when the
 *   service that makes the surface reachable remounts).
 *
 * Copy this file into a generated plugin as-is; rename nothing. It is deliberately
 * dependency-free apart from `PACKAGE_NAME`, so the browser bundle stays pure.
 */
import type { ReactNode } from 'react'
import { PACKAGE_NAME } from '../shared'

/** Kind of target slot, as far as shadowing is concerned. */
export type SlotKind = 'single' | 'list' | 'keyed' | 'hoc' | 'chain'

/** The platform `spec()` face used to learn a slot's kind. */
export interface SlotSpecLike {
  readonly kind: SlotKind
}

/** One raw ledger entry, as exposed by the platform `entries()`. */
export interface SlotEntryLike {
  readonly options: {
    readonly key?: string
    readonly id?: string
    readonly priority?: number
  }
  /** Diagnostics label of who registered (the fiber name). */
  readonly registrant?: string
  /** Package name of the loader entry that registered. */
  readonly module?: string
}

/** Register options this plugin uses. `priority` is required at the call site by convention. */
export interface RegisterSlotOptions {
  readonly name: string
  readonly key?: string
  readonly id?: string
  readonly order?: number
  readonly label?: string | (() => string)
  readonly priority?: number
  readonly locale?: string
  readonly inject?: () => Record<string, unknown>
}

/** Idempotent cleanup returned by `slots.inject()` / `slots.register()`. */
export type SlotDisposer = () => void

/**
 * The minimal `slots` service face. Every member past `inject`/`register` is optional:
 * a platform old enough not to expose `spec()`/`entries()` still works, the preflight is
 * just skipped and the platform's own throw is caught by the registration callback.
 */
export interface SlotsLike {
  spec?(name: string): SlotSpecLike | undefined
  entries?(name: string): readonly SlotEntryLike[]
  inject(name: string, callback: () => SlotDisposer | void): SlotDisposer | void
  register(options: RegisterSlotOptions, component: (props: never) => ReactNode): SlotDisposer | void
}

/** The piece of a Cordis context this helper needs. */
export interface EffectContextLike {
  effect(fn: () => SlotDisposer | void): unknown
}

/** A no-op used for every skipped or failed registration. */
const NOOP: SlotDisposer = () => {}

const PREFIX = `[${PACKAGE_NAME}]`

/** Human-readable cell for log lines: the slot itself, or its id/key. */
function describeCell(kind: SlotKind | undefined, options: RegisterSlotOptions): string {
  if (kind === 'keyed') return `slot "${options.name}" (key "${String(options.key)}")`
  if (kind === 'list' || kind === 'hoc') return `slot "${options.name}" (id "${String(options.id)}")`
  return `slot "${options.name}"`
}

/** Whether this entry was registered by this very package (a duplicate apply). */
function isOwnEntry(entry: SlotEntryLike): boolean {
  return entry.module === PACKAGE_NAME || entry.registrant === PACKAGE_NAME
}

/** The same-priority occupant of the target cell, if the ledger can be read. */
function findOccupant(
  slots: SlotsLike,
  options: RegisterSlotOptions,
  priority: number,
  kind: SlotKind | undefined,
): SlotEntryLike | undefined {
  if (typeof slots.entries !== 'function') return undefined
  return slots.entries(options.name).find((entry) => {
    if ((entry.options.priority ?? 0) !== priority) return false
    if (kind === 'keyed') return entry.options.key === options.key
    if (kind === 'list' || kind === 'hoc') return entry.options.id === options.id
    // single (and an unknown kind, where the ledger is normally empty anyway): the
    // slot itself is the cell.
    return true
  })
}

/**
 * Register one component into a platform slot, safely.
 *
 * @param ctx - the context whose fiber owns the registration (a service-scoped
 *   context when the surface only makes sense while that service is mounted).
 * @param slots - the platform `slots` service.
 * @param options - registration options; pass `priority` explicitly and explain why.
 * @param component - the slot component.
 * @returns idempotent disposer; the registration is also owned by `ctx.effect()`.
 */
export function registerSlot(
  ctx: EffectContextLike,
  slots: SlotsLike,
  options: RegisterSlotOptions,
  component: (props: never) => ReactNode,
): SlotDisposer {
  const priority = options.priority ?? 0
  const spec = typeof slots.spec === 'function' ? slots.spec(options.name) : undefined
  if (typeof slots.spec === 'function' && spec === undefined) {
    // Not fatal: `slots.inject` below waits for the declaration. The warning exists
    // because a slot that never declares is a wiring error (usually a missing owner
    // package in `dsh.client.inject`) that renders nothing and reports nothing.
    console.warn(`${PREFIX} ${describeCell(undefined, options)} is not declared yet; waiting for its owner package (check dsh.client.inject)`)
  }

  const occupant = findOccupant(slots, options, priority, spec?.kind)
  if (occupant !== undefined) {
    if (isOwnEntry(occupant)) {
      // Duplicate apply: the first copy is live and owns the cell. Skipping keeps the
      // second copy's later registrations running; reporting makes the double load
      // visible instead of silently producing a second, empty surface.
      console.warn(`${PREFIX} ${describeCell(spec?.kind, options)} is already registered by this package; skipping duplicate apply`)
    } else {
      // Someone else owns the exact cell at this priority. Registering would throw —
      // and a throw here would abort the caller's remaining registrations.
      console.error(`${PREFIX} ${describeCell(spec?.kind, options)} is already occupied at priority ${priority} by ${occupant.module ?? occupant.registrant ?? 'another package'}; choose a fresh id/key or an explicit replacement priority`)
    }
    return NOOP
  }

  let disposeRegistration: SlotDisposer | undefined
  let disposeInjection: SlotDisposer | undefined
  let disposed = false
  const dispose: SlotDisposer = () => {
    if (disposed) return
    disposed = true
    const current = disposeRegistration
    disposeRegistration = undefined
    // Stop the injection as well as the registration: without this, a later
    // declaration collapse + redeclare would run the callback again and resurrect a
    // surface the caller already released.
    const stop = disposeInjection
    disposeInjection = undefined
    for (const cleanup of [current, stop]) {
      if (cleanup === undefined) continue
      try {
        cleanup()
      } catch (error) {
        // A stale disposer after a cascade is a no-op on the platform; anything else is
        // worth one line, but never worth breaking the caller's teardown.
        console.warn(`${PREFIX} cleanup for ${describeCell(spec?.kind, options)} failed:`, error)
      }
    }
  }

  try {
    ctx.effect(() => {
      const injected = slots.inject(options.name, () => {
        try {
          const registered = slots.register({ ...options, priority }, component)
          disposeRegistration = typeof registered === 'function' ? registered : undefined
          return disposeRegistration ?? NOOP
        } catch (error) {
          // The delayed-declaration path: the platform would rethrow this from a
          // microtask and take web boot down. Log the slot and stay alive instead.
          console.error(`${PREFIX} ${describeCell(spec?.kind, options)} registration failed; this surface is unavailable:`, error)
          return NOOP
        }
      })
      disposeInjection = typeof injected === 'function' ? injected : undefined
      // The injection controller is the caller-fiber cleanup; the returned disposer is
      // the manual/early path. Both are idempotent.
      return disposeInjection ?? dispose
    })
  } catch (error) {
    console.error(`${PREFIX} ${describeCell(spec?.kind, options)} could not be mounted on the caller fiber:`, error)
  }
  return dispose
}
