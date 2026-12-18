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
import type { ReactNode } from 'react';
/** Kind of target slot, as far as shadowing is concerned. */
export type SlotKind = 'single' | 'list' | 'keyed' | 'hoc' | 'chain';
/** The platform `spec()` face used to learn a slot's kind. */
export interface SlotSpecLike {
    readonly kind: SlotKind;
}
/** One raw ledger entry, as exposed by the platform `entries()`. */
export interface SlotEntryLike {
    readonly options: {
        readonly key?: string;
        readonly id?: string;
        readonly priority?: number;
    };
    /** Diagnostics label of who registered (the fiber name). */
    readonly registrant?: string;
    /** Package name of the loader entry that registered. */
    readonly module?: string;
}
/** Register options this plugin uses. `priority` is required at the call site by convention. */
export interface RegisterSlotOptions {
    readonly name: string;
    readonly key?: string;
    readonly id?: string;
    readonly order?: number;
    readonly label?: string | (() => string);
    readonly priority?: number;
    readonly locale?: string;
    readonly inject?: () => Record<string, unknown>;
}
/** Idempotent cleanup returned by `slots.inject()` / `slots.register()`. */
export type SlotDisposer = () => void;
/**
 * The minimal `slots` service face. Every member past `inject`/`register` is optional:
 * a platform old enough not to expose `spec()`/`entries()` still works, the preflight is
 * just skipped and the platform's own throw is caught by the registration callback.
 */
export interface SlotsLike {
    spec?(name: string): SlotSpecLike | undefined;
    entries?(name: string): readonly SlotEntryLike[];
    inject(name: string, callback: () => SlotDisposer | void): SlotDisposer | void;
    register(options: RegisterSlotOptions, component: (props: never) => ReactNode): SlotDisposer | void;
}
/** The piece of a Cordis context this helper needs. */
export interface EffectContextLike {
    effect(fn: () => SlotDisposer | void): unknown;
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
export declare function registerSlot(ctx: EffectContextLike, slots: SlotsLike, options: RegisterSlotOptions, component: (props: never) => ReactNode): SlotDisposer;
