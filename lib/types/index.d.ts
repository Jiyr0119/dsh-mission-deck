/**
 * 任务舱 / Mission Deck — Host half.
 *
 * Five tools and one command:
 * - `mission_start` freezes the goal and acceptance criteria;
 * - `mission_plan` submits an optional plan (pending user approval when the gate is on);
 * - `mission_evidence` records a receipt (measured or self-reported) against them;
 * - `mission_status` reads the card back from the journal;
 * - `mission_close` closes the mission; `delivered` may ask the user via userQuestions;
 * - `/deck` prints the card, approves or rejects a pending plan.
 *
 * `apply()` never throws: a refused registration must not take the Host's boot with it.
 *
 * @module @jiyr0119/dsh-mission-deck
 */
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { type ConfigField } from './host/config';
/** Resolved plugin settings. */
export interface MissionDeckConfig {
    /** Journal directory; empty uses `<DSH_HOME>/mission-deck` (default `~/.dsh/mission-deck`). */
    readonly dataDir?: ConfigField<string>;
    /** Most acceptance criteria a mission may freeze. */
    readonly maxAcceptance?: ConfigField<number>;
    /** Plan gate: `off` (default) or `user` (mission_evidence and delivered close wait for `/deck approve`). */
    readonly gate?: ConfigField<string>;
    /** Delivery acceptance: `auto` (default) or `user` (delivered is confirmed through userQuestions). */
    readonly acceptance?: ConfigField<string>;
    /** Reviewer requirement: `off` (default) or `required` (delivered needs a fresh pass verdict). */
    readonly review?: ConfigField<string>;
    /** Subagent provider used for the reviewer (default `spawn`). */
    readonly reviewProvider?: ConfigField<string>;
}
/** Persisted settings, in form order. */
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    dataDir: z<string, string, "volatile-defined">;
    maxAcceptance: z<number, number, "volatile-defined">;
    gate: z<string, string, "volatile-defined">;
    acceptance: z<string, string, "volatile-defined">;
    review: z<string, string, "volatile-defined">;
    reviewProvider: z<string, string, "volatile-defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    dataDir: z<string, string, "volatile-defined">;
    maxAcceptance: z<number, number, "volatile-defined">;
    gate: z<string, string, "volatile-defined">;
    acceptance: z<string, string, "volatile-defined">;
    review: z<string, string, "volatile-defined">;
    reviewProvider: z<string, string, "volatile-defined">;
}>>, "plain">;
/** Plugin entry consumed by the Cordis Loader. */
declare const _default: {
    Config: z<Schemastery.ObjectS<NoInfer<{
        dataDir: z<string, string, "volatile-defined">;
        maxAcceptance: z<number, number, "volatile-defined">;
        gate: z<string, string, "volatile-defined">;
        acceptance: z<string, string, "volatile-defined">;
        review: z<string, string, "volatile-defined">;
        reviewProvider: z<string, string, "volatile-defined">;
    }>>, Schemastery.ObjectT<NoInfer<{
        dataDir: z<string, string, "volatile-defined">;
        maxAcceptance: z<number, number, "volatile-defined">;
        gate: z<string, string, "volatile-defined">;
        acceptance: z<string, string, "volatile-defined">;
        review: z<string, string, "volatile-defined">;
        reviewProvider: z<string, string, "volatile-defined">;
    }>>, "plain">;
    /**
     * Register the tool set and the command.
     * @param ctx - the plugin's Cordis context.
     * @param config - resolved settings.
     */
    apply(ctx: Context, config?: MissionDeckConfig): void;
};
export default _default;
