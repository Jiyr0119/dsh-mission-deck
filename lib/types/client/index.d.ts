import { type SlotsLike } from './register-slot';
/** Stable id of the Mission section in the floating Session panel. */
export declare const ASIDE_SECTION_ID = "mission-deck";
/** Outcome of asking the right sidebar to open one evidence reference. */
export interface OpenFileResult {
    readonly ok: boolean;
    readonly error?: string;
}
interface CtxLike {
    get(name: string): unknown;
    effect(fn: () => (() => void) | void): unknown;
    inject(deps: string[], callback: (scope: unknown) => unknown): unknown;
}
/** Services this plugin needs before `apply()` runs. */
export declare const inject: string[];
/**
 * Open the floating Session panel and bring the Mission section into view.
 *
 * The Session panel has no public toggle service (its visibility is private to
 * `dsh-client-ui-session-panel`), so this uses the stable DOM marks the panel publishes:
 * the header toggle and the per-section `data-session-panel-section` attribute. Returns
 * false when the section or a usable toggle is absent. v0.10 calls this only as the
 * fallback when `sidebarRight.openTab` is unavailable or refuses.
 * @param slots - slot ledger used to confirm this plugin's section is registered.
 * @returns true when a Session panel was found and opened or revealed.
 */
export declare function openMissionAside(slots: SlotsLike, doc?: Pick<Document, 'querySelector' | 'querySelectorAll'> | undefined): boolean;
/**
 * Mount the card registrations, the sidebar tab, the Session-panel section and the
 * Remote contribution.
 * @param ctx - the browser plugin context.
 */
export declare function apply(ctx: CtxLike): void;
export {};
