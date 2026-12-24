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

/**
 * Read the context budget from the dsh-context `contextTimeline` projection.
 *
 * A session that is not live, a missing projection, or a missing window all yield null;
 * the panel then hides the budget line instead of showing a made-up percentage.
 * @param sessions - `ctx.sessions`.
 * @param projections - `ctx.sessionProjections`.
 * @param sessionId - target conversation.
 * @returns used/window/pct, or null.
 */
export function readContextBudget(sessions: SessionsLike | undefined, projections: ProjectionsLike | undefined, sessionId: string): ContextBudgetView | null {
  if (sessions?.get === undefined || projections?.getProjections === undefined) return null
  try {
    const session = sessions.get(sessionId)
    if (session === undefined || session === null) return null
    const result = projections.getProjections(session, ['contextTimeline']) as { values?: Record<string, unknown> } | null | undefined
    const head = result?.values?.contextTimeline as
      | { contextWindow?: unknown; current?: { total?: unknown }; last?: { prompt?: unknown; total?: unknown } }
      | undefined
    const window = head?.contextWindow
    if (typeof window !== 'number' || !Number.isFinite(window) || window <= 0) return null
    const currentTotal = typeof head?.current?.total === 'number' ? head.current.total : 0
    const lastPrompt = typeof head?.last?.prompt === 'number' ? head.last.prompt : null
    const lastTotal = typeof head?.last?.total === 'number' ? head.last.total : 0
    const used = lastPrompt === null ? currentTotal : lastPrompt + Math.max(0, currentTotal - lastTotal)
    const pct = Math.min(100, Math.max(0, Math.round((used / window) * 100)))
    return { used, window, pct }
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
    readonly contextOf?: (sessionId: string) => ContextBudgetView | null
    readonly swarmStateDir?: string
    readonly towerReader?: (cwd: string) => Promise<TowerView | null>
  } = {},
): Promise<TeamView> {
  const cwd = (await options.cwdOf?.(sessionId)) ?? process.cwd()
  const towerReader = options.towerReader ?? ((dir: string) => readTower(dir))
  const [swarm, tower] = await Promise.all([
    readSwarm(sessionId, options.swarmStateDir).catch(() => null),
    towerReader(cwd).catch(() => null),
  ])
  let context: ContextBudgetView | null = null
  try {
    context = options.contextOf?.(sessionId) ?? null
  } catch {
    context = null
  }
  return { v: 1, readAt: new Date().toISOString(), swarm, tower, context }
}
