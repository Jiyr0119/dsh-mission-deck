/**
 * Read-only adapters over the neighbouring plugins.
 *
 * The mission card answers "did we deliver, and what proves it". These adapters answer
 * "who else is working on it, and how full is the context" without writing anything and
 * without importing those plugins: swarm and tower both store JSON on disk, and context
 * exposes a session projection. Every adapter returns null when its plugin is absent,
 * the file is missing or unreadable, or the shape is not the version this file knows.
 *
 * Security: swarm is read only for the calling session id (never by scanning the
 * directory for other conversations); tower is read only from the current working
 * directory's git common dir.
 *
 * @module @jiyr0119/dsh-mission-deck/host/adapters
 */
import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type {
  ContextBudgetView,
  SubagentView,
  SwarmMemberView,
  SwarmView,
  TeamView,
  TowerMissionView,
  TowerView,
} from '../shared'

/** Largest file an adapter will read; a board or state file above this is ignored. */
const MAX_BYTES = 4 * 1024 * 1024

/** Default swarm board directory: `<DSH_HOME>/storages/swarm-board`. */
export function defaultSwarmStateDir(): string {
  const home = process.env.DSH_HOME
  const root = typeof home === 'string' && home.trim() !== '' ? home : join(homedir(), '.dsh')
  return join(root, 'storages', 'swarm-board')
}

/** Run git and return trimmed stdout, or null when it fails. */
function gitOut(args: string[], cwd: string): Promise<string | null> {
  return new Promise((done) => {
    execFile('git', args, { cwd, timeout: 2000, encoding: 'utf8' }, (error, stdout) => {
      done(error === null ? stdout.trim() : null)
    })
  })
}

/** Read a JSON file defensively: too large, missing and malformed files all yield null. */
async function readJson(file: string): Promise<unknown | null> {
  try {
    const info = await stat(file)
    if (!info.isFile() || info.size > MAX_BYTES) return null
    return JSON.parse(await readFile(file, 'utf8')) as unknown
  } catch {
    return null
  }
}

/** Read `{ v, swarm: { ... } }` for one conversation; null on any mismatch. */
export async function readSwarm(sessionId: string, stateDir: string = defaultSwarmStateDir()): Promise<SwarmView | null> {
  if (typeof sessionId !== 'string' || sessionId === '') return null
  // The swarm plugin names the file after the coordinator session id, replacing every
  // character outside [A-Za-z0-9._-] with "_".
  const stem = sessionId.replace(/[^A-Za-z0-9._-]/gu, '_')
  const raw = await readJson(join(stateDir, `${stem}.json`))
  if (typeof raw !== 'object' || raw === null) return null
  const root = raw as Record<string, unknown>
  if (root.v !== 1 || typeof root.swarm !== 'object' || root.swarm === null) return null
  const swarm = root.swarm as Record<string, unknown>
  const membersRaw = Array.isArray(swarm.members) ? swarm.members : []
  const members: SwarmMemberView[] = []
  for (const item of membersRaw) {
    if (typeof item !== 'object' || item === null) continue
    const m = item as Record<string, unknown>
    if (typeof m.name !== 'string') continue
    members.push({
      name: m.name,
      role: typeof m.role === 'string' ? m.role : 'worker',
      state: typeof m.state === 'string' ? m.state : 'waiting',
    })
  }
  const postsRaw = Array.isArray(swarm.posts) ? swarm.posts : []
  let latest: SwarmView['latest'] = null
  for (let i = postsRaw.length - 1; i >= 0; i -= 1) {
    const item = postsRaw[i]
    if (typeof item !== 'object' || item === null) continue
    const post = item as Record<string, unknown>
    if (typeof post.text !== 'string') continue
    latest = {
      from: typeof post.from === 'string' ? post.from : '?',
      text: post.text.slice(0, 160),
      at: typeof post.at === 'string' ? post.at : '',
    }
    break
  }
  return {
    title: typeof swarm.title === 'string' && swarm.title.trim() !== '' ? swarm.title : 'swarm',
    closed: swarm.closed === true,
    mode: typeof swarm.mode === 'string' ? swarm.mode : null,
    members,
    postCount: postsRaw.length,
    latest,
  }
}

/** Read `<git-common-dir>/dsh-tower/state.json`, schemaVersion 5; null on any mismatch. */
export async function readTower(cwd: string, git: (args: string[], cwd: string) => Promise<string | null> = gitOut): Promise<TowerView | null> {
  if (typeof cwd !== 'string' || cwd === '') return null
  const commonDirRaw = await git(['rev-parse', '--git-common-dir'], cwd)
  if (commonDirRaw === null || commonDirRaw === '') return null
  const commonDir = resolve(cwd, commonDirRaw)
  const raw = await readJson(join(commonDir, 'dsh-tower', 'state.json'))
  if (typeof raw !== 'object' || raw === null) return null
  const root = raw as Record<string, unknown>
  if (root.schemaVersion !== 5 || !Array.isArray(root.missions)) return null

  // Latest review per mission: the biggest round (falling back to file order).
  const latestReview = new Map<string, { status: string; verdict: string | null; round: number }>()
  for (const item of Array.isArray(root.reviews) ? root.reviews : []) {
    if (typeof item !== 'object' || item === null) continue
    const r = item as Record<string, unknown>
    if (typeof r.missionId !== 'string') continue
    const round = typeof r.round === 'number' ? r.round : 0
    const status = typeof r.status === 'string' ? r.status : ''
    const verdict = typeof r.mergeVerdict === 'string' ? r.mergeVerdict : null
    const previous = latestReview.get(r.missionId)
    if (previous === undefined || round >= previous.round) latestReview.set(r.missionId, { status, verdict, round })
  }

  const missions: (TowerMissionView & { updatedAt: string })[] = []
  for (const item of root.missions) {
    if (typeof item !== 'object' || item === null) continue
    const m = item as Record<string, unknown>
    if (typeof m.id !== 'string') continue
    const tasks = Array.isArray(m.tasks) ? m.tasks : []
    let openTasks = 0
    for (const task of tasks) {
      if (typeof task !== 'object' || task === null) continue
      const status = (task as Record<string, unknown>).status
      if (status !== 'done' && status !== 'completed' && status !== 'cancelled') openTasks += 1
    }
    missions.push({
      id: m.id,
      title: typeof m.title === 'string' ? m.title : m.id,
      kind: typeof m.kind === 'string' ? m.kind : 'build',
      status: typeof m.status === 'string' ? m.status : 'planned',
      openTasks,
      totalTasks: tasks.length,
      updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : '',
      review: latestReview.get(m.id) ?? null,
    })
  }
  missions.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
  return {
    missions: missions.slice(0, 8).map(({ updatedAt: _updatedAt, ...mission }) => mission),
  }
}

/** The bit of the sessions service this adapter reads. */
export interface SessionsLike {
  get?(id: string): unknown
}

/** The bit of the sessionProjections service this adapter reads. */
export interface ProjectionsLike {
  getProjections?(session: unknown, keys?: readonly string[]): unknown
}

/** The bit of `ctx.tokenMeter` this adapter reads. */
export interface TokenMeterLike {
  contextPressure?(session: unknown): { readonly pressureTokens?: unknown, readonly contextWindow?: unknown } | null | undefined
}

/** The bit of `ctx.subagents` this adapter reads. */
export interface SubagentsLike {
  listDescendants?(rootSessionId: string, signal?: AbortSignal): Promise<readonly unknown[]> | readonly unknown[]
}

/** The bit of `ctx.sessionQuery` used to read projections of a cold session. */
export interface SessionQueryLike {
  observeSession?(sessionId: string, options?: { readonly signal?: AbortSignal, readonly projectionMode?: 'all' | 'none' }): Promise<{
    readonly header?: { readonly cwd?: unknown }
    readonly projections?: { readonly values?: Record<string, unknown> }
  }>
}

/**
 * Read a budget from already-obtained projection values.
 * @param values - session projection values (live or cold observation).
 * @returns used/window/pct, or null.
 */
export function contextBudgetFromValues(values: Record<string, unknown> | undefined): ContextBudgetView | null {
  const budget = (used: unknown, window: unknown): ContextBudgetView | null => {
    if (
      typeof used !== 'number' || !Number.isFinite(used) || used < 0
      || typeof window !== 'number' || !Number.isFinite(window) || window <= 0
    ) return null
    return { used, window, pct: Math.min(100, Math.max(0, Math.round((used / window) * 100))) }
  }
  const head = values?.contextTimeline as
    | { contextWindow?: unknown; current?: { total?: unknown }; last?: { prompt?: unknown; total?: unknown } }
    | undefined
  if (head !== undefined) {
    const currentTotal = typeof head.current?.total === 'number' ? head.current.total : 0
    const lastPrompt = typeof head.last?.prompt === 'number' ? head.last.prompt : null
    const lastTotal = typeof head.last?.total === 'number' ? head.last.total : 0
    const used = lastPrompt === null ? currentTotal : lastPrompt + Math.max(0, currentTotal - lastTotal)
    const fromTimeline = budget(used, head.contextWindow)
    if (fromTimeline !== null) return fromTimeline
  }
  const pressure = values?.contextPressure as
    | { pressureTokens?: unknown; projectedTokens?: unknown; contextWindow?: unknown }
    | undefined
  return budget(pressure?.projectedTokens ?? pressure?.pressureTokens, pressure?.contextWindow)
}

/** Synchronously dispose a SessionObservation returned by `sessionQuery`. */
export function disposeObservation(observation: unknown): void {
  if (observation === null || typeof observation !== 'object') return
  try {
    const symbol = (Symbol as unknown as { dispose?: symbol }).dispose
    if (symbol === undefined) return
    const dispose = (observation as Record<symbol, unknown>)[symbol]
    if (typeof dispose === 'function') dispose.call(observation)
  } catch {
    /* the observation owner can still reclaim it */
  }
}

/**
 * Read the context budget for one conversation.
 *
 * The dsh-context `contextTimeline` is preferred, then the token-meter
 * `contextPressure` projection (which the host's own context meter uses), then the
 * `tokenMeter` service. A session that is not live, a missing service, or a missing
 * window all yield null — the panel then hides the budget line instead of showing a
 * made-up percentage. Cold sessions are handled by the caller through
 * `sessionQuery.observeSession`.
 * @param sessions - `ctx.sessions`.
 * @param projections - `ctx.sessionProjections`.
 * @param sessionId - target conversation.
 * @param tokenMeter - `ctx.tokenMeter`, when present.
 * @returns used/window/pct, or null.
 */
export function readContextBudget(
  sessions: SessionsLike | undefined,
  projections: ProjectionsLike | undefined,
  sessionId: string,
  tokenMeter?: TokenMeterLike,
): ContextBudgetView | null {
  if (sessions?.get === undefined) return null
  try {
    const session = sessions.get(sessionId)
    if (session === undefined || session === null) return null

    if (projections?.getProjections !== undefined) {
      for (const keys of [['contextTimeline'], ['contextPressure']] as const) {
        try {
          const result = projections.getProjections(session, keys) as { values?: Record<string, unknown> } | null | undefined
          const fromProjection = contextBudgetFromValues(result?.values)
          if (fromProjection !== null) return fromProjection
        } catch {
          /* try the other projection, then the token-meter service */
        }
      }
    }

    if (tokenMeter?.contextPressure !== undefined) {
      try {
        const pressure = tokenMeter.contextPressure(session)
        const fromMeter = contextBudgetFromValues({ contextPressure: pressure })
        if (fromMeter !== null) return fromMeter
      } catch {
        /* fall through to null */
      }
    }
    return null
  } catch {
    return null
  }
}

/**
 * Read child subagent sessions from the Host's subagent catalog.
 *
 * Only `kind: 'child'` rows are exposed; diagnostic rows (a corrupt or unsupported
 * branch) are skipped. The service resolves children from the authorized root session
 * id; this adapter never enumerates other conversations. Any missing service or thrown
 * error degrades to null.
 * @param service - `ctx.subagents`.
 * @param sessionId - root conversation id.
 * @param signal - optional cancellation.
 * @returns up to 30 child entries, or null when the catalog is unavailable.
 */
export async function readSubagents(
  service: SubagentsLike | undefined,
  sessionId: string,
  signal?: AbortSignal,
): Promise<readonly SubagentView[] | null> {
  if (typeof sessionId !== 'string' || sessionId === '' || typeof service?.listDescendants !== 'function') return null
  try {
    const raw = await service.listDescendants(sessionId, signal)
    if (!Array.isArray(raw)) return null
    const items: SubagentView[] = []
    for (const item of raw) {
      if (items.length >= 30) break
      if (typeof item !== 'object' || item === null) continue
      const entry = item as Record<string, unknown>
      if (entry.kind !== 'child' || typeof entry.id !== 'string' || entry.id === '') continue
      const label = typeof entry.label === 'string' && entry.label.trim() !== ''
        ? entry.label.trim()
        : typeof entry.name === 'string' && entry.name.trim() !== ''
          ? entry.name.trim()
          : entry.id
      const depth = typeof entry.depth === 'number' && Number.isFinite(entry.depth) ? Math.max(1, Math.floor(entry.depth)) : 1
      items.push({
        id: entry.id,
        label,
        mode: typeof entry.mode === 'string' ? entry.mode : 'unknown',
        activity: entry.activity === 'running' ? 'running' : 'inactive',
        depth,
        parentId: typeof entry.parentId === 'string' ? entry.parentId : '',
        path: typeof entry.path === 'string' && entry.path !== '' ? entry.path : null,
      })
    }
    return items
  } catch {
    return null
  }
}

/**
 * Compose the team view for one conversation.
 * @param sessionId - target conversation.
 * @param options - resolvers supplied by the Host.
 * @returns the view; adapters that found nothing are null.
 */
export async function collectTeam(
  sessionId: string,
  options: {
    /** Session working directory; may resolve asynchronously (the Host wires it async). */
    readonly cwdOf?: (sessionId: string) => string | null | Promise<string | null>
    readonly contextOf?: (sessionId: string) => ContextBudgetView | null | Promise<ContextBudgetView | null>
    /** Child subagent catalog reader; omitted when the host service is unavailable. */
    readonly subagentsOf?: (sessionId: string, signal?: AbortSignal) => Promise<readonly SubagentView[] | null> | readonly SubagentView[] | null
    /** Cancellation forwarded to the subagent catalog reader. */
    readonly signal?: AbortSignal
    readonly swarmStateDir?: string
    readonly towerReader?: (cwd: string) => Promise<TowerView | null>
  } = {},
): Promise<TeamView> {
  const cwd = (await options.cwdOf?.(sessionId)) ?? process.cwd()
  const towerReader = options.towerReader ?? ((dir: string) => readTower(dir))
  const [swarm, tower, subagents] = await Promise.all([
    readSwarm(sessionId, options.swarmStateDir).catch(() => null),
    towerReader(cwd).catch(() => null),
    Promise.resolve()
      .then(() => options.subagentsOf?.(sessionId, options.signal) ?? null)
      .then((value) => value ?? null)
      .catch(() => null),
  ])
  let context: ContextBudgetView | null = null
  try {
    context = await options.contextOf?.(sessionId) ?? null
  } catch {
    context = null
  }
  return { v: 1, readAt: new Date().toISOString(), swarm, tower, context, subagents }
}
