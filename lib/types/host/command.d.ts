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
/**
 * Build the `/deck` command.
 * @param store - journal the command reads (and, for approve/reject, appends to).
 * @returns the command definition.
 */
export declare function createDeckCommand(store: MissionStore): DeckCommand;
