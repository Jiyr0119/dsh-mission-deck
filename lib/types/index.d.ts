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
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import type { ConfigField } from './host/config';
/** Resolved plugin settings. */
export interface MissionDeckConfig {
    /** Journal directory; empty uses `<DSH_HOME>/mission-deck` (default `~/.dsh/mission-deck`). */
    readonly dataDir?: ConfigField<string>;
    /** Most acceptance criteria a mission may freeze. */
    readonly maxAcceptance?: ConfigField<number>;
}
/** Persisted settings, in form order. */
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    dataDir: z<string, string, "volatile-defined">;
    maxAcceptance: z<number, number, "volatile-defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    dataDir: z<string, string, "volatile-defined">;
    maxAcceptance: z<number, number, "volatile-defined">;
}>>, "plain">;
/** Plugin entry consumed by the Cordis Loader. */
declare const _default: {
    Config: z<Schemastery.ObjectS<NoInfer<{
        dataDir: z<string, string, "volatile-defined">;
        maxAcceptance: z<number, number, "volatile-defined">;
    }>>, Schemastery.ObjectT<NoInfer<{
        dataDir: z<string, string, "volatile-defined">;
        maxAcceptance: z<number, number, "volatile-defined">;
    }>>, "plain">;
    /**
     * Register the tool set and the command.
     * @param ctx - the plugin's Cordis context.
     * @param config - resolved settings.
     */
    apply(ctx: Context, config?: MissionDeckConfig): void;
};
export default _default;
