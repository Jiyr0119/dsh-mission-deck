/**
 * `/deck` — the face of the mission card the user drives.
 *
 * Read-only subcommands: `status`, `list`, `export`, `plan`, `help`. Two subcommands
 * write, and only because a slash command is a user action: `approve` and `reject`
 * decide a pending plan when the plan gate is on. No tool can approve its own plan.
 *
 * The command deliberately cannot start a mission: starting is a tool call so the model
 * and the card stay on the same record.
 *
 * Working directory: every subcommand resolves the calling session's own directory
 * (`options.cwdOf(sessionId)`, falling back to `process.cwd()` only when the platform
 * cannot name one) and reads HEAD there. Stale detection therefore judges evidence
 * against the repository the session works in, never the Host process's directory.
 *
 * Concurrency: the journal is shared with the mission tools, so every subcommand runs
 * under the same in-process lock (`withLock(store.fileFor(sessionId))`). In particular
 * `approve`/`reject` hold it across read → replay → append, so a plan decision cannot
 * interleave with a concurrent `mission_plan` resubmission or a second `/deck approve`.
 *
 * @module @jiyr0119/dsh-mission-deck/host/command
 */
import { type ClosePolicy } from '../shared';
import type { MissionStore } from './store';
/** The two outcomes a command handler may return. */
export interface CommandResult {
    readonly kind: 'success' | 'error';
    readonly text: string;
}
/** The command definition the platform registers. */
export interface DeckCommand {
    readonly name: string;
    readonly description: string;
    readonly input: {
        readonly hint: string;
    };
    handler(invocation: {
        readonly agent?: {
            readonly id?: string;
        };
        readonly rawInput: string;
    }): Promise<CommandResult>;
}
/** Injectable seams used by the Host wiring and by tests. */
export interface DeckCommandOptions {
    /** Working directory of the calling session; null falls back to `process.cwd()`. */
    readonly cwdOf?: (sessionId: string) => string | null;
    /** Read the current HEAD of a working directory; defaults to git in that directory. */
    readonly head?: (cwd: string) => Promise<string | null>;
    /** Close gates in effect when a snapshot is rendered; omitted keeps the default policy. */
    readonly policy?: () => ClosePolicy;
}
/**
 * Build the `/deck` command.
 * @param store - journal the command reads (and, for approve/reject, appends to).
 * @param options - session-directory, HEAD and close-policy seams; every field is optional.
 * @returns the command definition.
 */
export declare function createDeckCommand(store: MissionStore, options?: DeckCommandOptions): DeckCommand;
