/**
 * Reviewer session routing (v0.6).
 *
 * `mission_review` starts a reviewer subagent and records the mapping
 * `reviewerSessionId → { coordinatorSessionId, missionId, digest }` under
 * `<journal dir>/reviews/<reviewerSessionId>.json` (mode 0600, atomic). The reviewer
 * calls `mission_verdict` from its own session; the tool resolves that mapping, appends
 * the verdict to the coordinator's journal, and clears the mapping. A session with no
 * mapping cannot record a verdict.
 *
 * @module @jiyr0119/dsh-mission-deck/host/review
 */
import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MissionStore } from './store'

/** One pending reviewer session. */
export interface ReviewRequest {
  /** Coordinator (mission owner) session. */
  readonly coordinatorSessionId: string
  /** Mission the reviewer is judging. */
  readonly missionId: string
  /** Evidence digest the verdict must match. */
  readonly digest: string
  /** ISO-8601 request time. */
  readonly requestedAt: string
}

/** Directory holding pending review mappings. */
export function reviewsDir(store: MissionStore): string {
  return join(store.dir, 'reviews')
}

function fileFor(store: MissionStore, reviewerSessionId: string): string {
  return join(reviewsDir(store), `${reviewerSessionId.replace(/[^A-Za-z0-9._-]/gu, '_')}.json`)
}

/**
 * Record one pending reviewer session.
 * @param store - journal store.
 * @param reviewerSessionId - child session that may call `mission_verdict`.
 * @param request - mapping to persist.
 */
export async function writeReviewRequest(store: MissionStore, reviewerSessionId: string, request: ReviewRequest): Promise<void> {
  const dir = reviewsDir(store)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700).catch(() => undefined)
  const file = fileFor(store, reviewerSessionId)
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(request, null, 2)}\n`, { mode: 0o600 })
  await chmod(tmp, 0o600).catch(() => undefined)
  await rename(tmp, file)
}

/**
 * Read the pending mapping for one reviewer session.
 * @param store - journal store.
 * @param reviewerSessionId - calling child session.
 * @returns the request, or null when this session has none.
 */
export async function readReviewRequest(store: MissionStore, reviewerSessionId: string): Promise<ReviewRequest | null> {
  try {
    const raw: unknown = JSON.parse(await readFile(fileFor(store, reviewerSessionId), 'utf8'))
    if (typeof raw !== 'object' || raw === null) return null
    const row = raw as Record<string, unknown>
    if (
      typeof row.coordinatorSessionId !== 'string'
      || typeof row.missionId !== 'string'
      || typeof row.digest !== 'string'
      || typeof row.requestedAt !== 'string'
    ) return null
    return {
      coordinatorSessionId: row.coordinatorSessionId,
      missionId: row.missionId,
      digest: row.digest,
      requestedAt: row.requestedAt,
    }
  } catch {
    return null
  }
}

/**
 * Clear a reviewer mapping once its verdict is recorded.
 * @param store - journal store.
 * @param reviewerSessionId - calling child session.
 */
export async function clearReviewRequest(store: MissionStore, reviewerSessionId: string): Promise<void> {
  try {
    await unlink(fileFor(store, reviewerSessionId))
  } catch {
    /* already gone */
  }
}
