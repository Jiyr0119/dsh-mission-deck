interface CtxLike {
    get(name: string): unknown;
    effect(fn: () => (() => void) | void): unknown;
    inject(deps: string[], callback: (scope: unknown) => unknown): unknown;
}
/** Services this plugin needs before `apply()` runs. */
export declare const inject: string[];
/**
 * Mount the card registrations, the sidebar tab and the Remote contribution.
 * @param ctx - the browser plugin context.
 */
export declare function apply(ctx: CtxLike): void;
export {};
