import { MissionStore } from './store';
import { type ConfigField } from './config';
/** Settings the tools read on every call. */
export interface MissionToolsConfig {
    /** Overrides the journal directory; empty means `~/.dsh/mission-deck`. */
    readonly dataDir?: ConfigField<string>;
    /** Most criteria one mission may freeze. */
    readonly maxAcceptance?: ConfigField<number>;
    /** Plan gate: `off` (default) or `user` (evidence and delivered close wait for /deck approve). */
    readonly gate?: ConfigField<string>;
    /** Delivery acceptance: `auto` (default) or `user` (delivered asks the user via userQuestions). */
    readonly acceptance?: ConfigField<string>;
    /** Reviewer requirement: `off` (default) or `required` (delivered needs a fresh pass verdict). */
    readonly review?: ConfigField<string>;
}
/** Request handed to the injected reviewer launcher. */
export interface ReviewStartRequest {
    /** Coordinator agent. */
    readonly agent: unknown;
    /** Tool cancellation signal. */
    readonly signal: AbortSignal | undefined;
    /** Mission under review. */
    readonly missionId: string;
    /** Fixed reviewer brief. */
    readonly brief: string;
}
/** Question passed to the injected human-acceptance channel. */
export interface AcceptanceQuestion {
    /** Calling Agent, so the question is attached to the right conversation. */
    readonly agent: unknown;
    /** Tool cancellation signal, when the platform supplied one. */
    readonly signal: AbortSignal | undefined;
    /** Mission being delivered. */
    readonly missionId: string;
    /** Frozen goal. */
    readonly goal: string;
    /** Optional closing summary. */
    readonly summary: string | null;
    /** Digest of the evidence set the user is accepting. */
    readonly digest: string;
    /** Criteria with fresh measured evidence. */
    readonly covered: number;
    /** Total criteria. */
    readonly total: number;
}
/** Outcome of one human-acceptance prompt. */
export interface AcceptanceAnswer {
    readonly approved: boolean;
    readonly cancelled?: boolean;
    readonly unavailable?: boolean;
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
    /** Commit-tip verifier; returns the full sha, null for a bad tip, or the input when verification is unavailable. */
    readonly verifyTip?: (tip: string, cwd: string) => Promise<string | null>;
    /** Human acceptance channel, required when `acceptance: 'user'`; injected by the Host. */
    readonly askAcceptance?: (question: AcceptanceQuestion) => Promise<AcceptanceAnswer>;
    /** Spawn a reviewer subagent; returns its session id, or null when unavailable. */
    readonly startReview?: (request: ReviewStartRequest) => Promise<{
        reviewerSessionId: string;
    } | null>;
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
 * Validate a commit tip and normalize it to a full sha.
 *
 * Returns null when the working directory is a git repository but the tip is not a
 * commit there (the caller refuses it); returns the tip unchanged when git or a
 * repository is unavailable, because nothing can be verified in that environment.
 * @param tip - short or full commit sha supplied by the model.
 * @param cwd - working directory to verify in.
 * @returns full sha, null for an invalid tip, or the original tip.
 */
export declare function verifyTip(tip: string, cwd: string): Promise<string | null>;
/**
 * Read `git rev-parse HEAD` best-effort.
 * @param cwd - directory to run git in.
 * @returns the short sha, or null when git is absent or this is not a repository.
 */
export declare function headOf(cwd?: string): Promise<string | null>;
/**
 * Whether a `file` evidence reference names an existing regular file.
 *
 * The path is resolved against the session working directory. `path:line` and
 * `path:line:col` suffixes are accepted: the reference is tried verbatim first (a
 * real file may contain a colon), then with the line suffix stripped. A directory is
 * not a file.
 * @param ref - evidence reference as recorded.
 * @param cwd - session working directory.
 * @returns true when one candidate is an existing regular file.
 */
export declare function fileRefExists(ref: string, cwd: string): Promise<boolean>;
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
