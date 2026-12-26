/**
 * Client-side access to the `mission` Remote namespace.
 *
 * Third-party namespaces are not statically known to the client bundle, so the plugin
 * mounts its own Host-for-Client contribution: `ctx.remote.$mount(contribution)`. Once
 * mounted, the namespace appears as `ctx.remote[MISSION_NAMESPACE]`, which is how the
 * panel waits for it instead of racing the mount.
 *
 * The descriptor is handwritten because the official Typert generator only supports the
 * DSH monorepo layout. The invocation shape is the generated one: a strict codec
 * (`mode: 'strict'` plus a `create()` factory) per parameter and for the result.
 *
 * @module @jiyr0119/dsh-mission-deck/client/remote
 */
import { MISSION_NAMESPACE, type MissionSnapshot, type TeamView } from '../shared';
/** One Remote failure as it crosses the wire. */
export interface RemoteFailureLike {
    readonly code?: string;
    readonly message?: string;
}
/** Wire envelope of one unary Remote call. */
export type RemoteResultLike<T> = {
    readonly ok: true;
    readonly value: T;
} | {
    readonly ok: false;
    readonly error?: RemoteFailureLike;
};
/** A strict codec: the shape must match generated output. */
export interface StrictCodec<Value = unknown> {
    readonly mode: 'strict';
    readonly typeSymbol: string;
    readonly create: () => {
        parse(value: unknown): Value;
    };
    readonly description?: string;
}
/** The mounted namespace face: two unary calls. */
export interface MissionFace {
    snapshot(sessionId: string, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>;
    team(sessionId: string, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>;
}
/** Structural subset of `ctx.remote` used by this plugin. */
export interface RemoteLike {
    $mount(contribution: unknown): Promise<() => Promise<void>>;
    readonly [MISSION_NAMESPACE]?: MissionFace;
}
/** Host-for-Client contribution consumed by `ctx.remote.$mount()`. */
export interface MissionContribution {
    readonly package: string;
    readonly descriptors: readonly unknown[];
}
/** The contribution the browser half mounts. */
export declare const MISSION_CONTRIBUTION: MissionContribution;
/** Outcome of one team read, flattened for rendering. */
export type TeamOutcome = {
    readonly ok: true;
    readonly team: TeamView;
} | {
    readonly ok: false;
    readonly code: string;
    readonly error: string;
};
/**
 * Call `team(sessionId)` and parse the view.
 * @param face - mounted namespace face, or null while the contribution is mounting.
 * @param sessionId - target session.
 * @returns the view or a named failure; never throws.
 */
export declare function callTeam(face: MissionFace | null, sessionId: string): Promise<TeamOutcome>;
/** Outcome of one panel read, flattened for rendering. */
export type SnapshotOutcome = {
    readonly ok: true;
    readonly snapshot: MissionSnapshot;
} | {
    readonly ok: false;
    readonly code: string;
    readonly error: string;
};
/**
 * Call `mission.snapshot` and parse the card.
 *
 * Never throws: the panel renders a retry line on failure instead of a crashed tab.
 * @param face - mounted namespace face, or null while the contribution is still mounting.
 * @param sessionId - target session; empty is reported, not defaulted.
 * @returns the parsed snapshot or a named failure.
 */
export declare function callSnapshot(face: MissionFace | null, sessionId: string): Promise<SnapshotOutcome>;
