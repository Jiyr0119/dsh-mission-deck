import { MissionStore } from './store';
import { type ConfigField } from './config';
/** Settings the tools read on every call. */
export interface MissionToolsConfig {
    /** Overrides the journal directory; empty means `~/.dsh/mission-deck`. */
    readonly dataDir?: ConfigField<string>;
    /** Most criteria one mission may freeze. */
    readonly maxAcceptance?: ConfigField<number>;
}
/** Injectable seams used by tests. */
export interface MissionToolsOptions {
    /** Current HEAD sha, or null outside a repository. */
    readonly head?: () => Promise<string | null>;
    /** Clock used for event timestamps. */
    readonly now?: () => Date;
    /** Session id of the caller, when the platform's exec object is unavailable. */
    readonly sessionId?: () => string;
    /** Working directory of the calling session; falls back to `process.cwd()`. */
    readonly cwd?: (exec: unknown) => Promise<string | null>;
}
/** Tool result text is JSON; `render` turns it into one text block. */
declare const textOutput: {
    schema: {
        type: "string";
    };
    render: (_args: unknown, value: unknown) => {
        type: "text";
        text: string;
    }[];
};
/**
 * Read `git rev-parse --short HEAD` best-effort.
 * @param cwd - directory to run git in.
 * @returns the short sha, or null when git is absent or this is not a repository.
 */
export declare function headOf(cwd?: string): Promise<string | null>;
/** One tool definition, typed loosely because the platform's tool types are injected. */
export interface MissionTool {
    readonly name: string;
    readonly description: string;
    readonly parameters: Record<string, unknown>;
    readonly output: typeof textOutput;
    execute(args: unknown, exec: unknown): Promise<string>;
}
/**
 * Build the tool set.
 * @param store - journal used by every tool.
 * @param config - live settings.
 * @param options - test seams for HEAD, clock and session id.
 * @returns the tools, in registration order.
 */
export declare function createTools(store: MissionStore, config?: MissionToolsConfig, options?: MissionToolsOptions): MissionTool[];
export {};
