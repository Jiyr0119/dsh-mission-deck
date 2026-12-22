import type { MissionStore } from './store';
/** One pending reviewer session. */
export interface ReviewRequest {
    /** Coordinator (mission owner) session. */
    readonly coordinatorSessionId: string;
    /** Mission the reviewer is judging. */
    readonly missionId: string;
    /** Evidence digest the verdict must match. */
    readonly digest: string;
    /** ISO-8601 request time. */
    readonly requestedAt: string;
}
/** Directory holding pending review mappings. */
export declare function reviewsDir(store: MissionStore): string;
/**
 * Record one pending reviewer session.
 * @param store - journal store.
 * @param reviewerSessionId - child session that may call `mission_verdict`.
 * @param request - mapping to persist.
 */
export declare function writeReviewRequest(store: MissionStore, reviewerSessionId: string, request: ReviewRequest): Promise<void>;
/**
 * Read the pending mapping for one reviewer session.
 * @param store - journal store.
 * @param reviewerSessionId - calling child session.
 * @returns the request, or null when this session has none.
 */
export declare function readReviewRequest(store: MissionStore, reviewerSessionId: string): Promise<ReviewRequest | null>;
/**
 * Clear a reviewer mapping once its verdict is recorded.
 * @param store - journal store.
 * @param reviewerSessionId - calling child session.
 */
export declare function clearReviewRequest(store: MissionStore, reviewerSessionId: string): Promise<void>;
