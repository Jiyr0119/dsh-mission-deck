/**
 * The four tools v0.2 ships.
 *
 * Deliberate limits:
 * - `mission_start` freezes the goal and acceptance criteria; nothing can add a
 *   criterion later, so `delivered` cannot be reached by moving the line.
 * - `mission_evidence` accepts a `tip` (a commit or file fingerprint). Only a sha-like
 *   tip can go stale, and `note` is always a self-report: it never covers a criterion.
 * - `mission_close` refuses `delivered` while any criterion lacks fresh measured
 *   evidence, so closing is a claim the ledger can check.
 * - `mission_status` reads the journal only; there is no in-memory mission state to
 *   drift from what was persisted.
 *
 * Every tool returns the snapshot as JSON, which is what the client card parses. The
 * platform renders the same string in its native row when the card is not mounted.
 *
 * @module @jiyr0119/dsh-mission-deck/host/tools
 */
import { execFile } from 'node:child_process'
import {
  ACCEPTANCE_MAX,
  EVIDENCE_KINDS,
  EVIDENCE_REF_MAX,
  GOAL_MAX,
  NOTE_MAX,
  OUTCOMES,
  SUMMARY_MAX,
  emptySnapshot,
  encodeSnapshot,
  type EvidenceKind,
  type MissionOutcome,
} from '../shared'
import { MissionStore } from './store'
import { replayAll, snapshotOf, type MissionState } from './mission'
import { readField, type ConfigField } from './config'

/** Settings the tools read on every call. */
export interface MissionToolsConfig {
  /** Overrides the journal directory; empty means `~/.dsh/mission-deck`. */
  readonly dataDir?: ConfigField<string>
  /** Most criteria one mission may freeze. */
  readonly maxAcceptance?: ConfigField<number>
}

/** Injectable seams used by tests. */
export interface MissionToolsOptions {
  /** Current HEAD sha, or null outside a repository. */
  readonly head?: () => Promise<string | null>
  /** Clock used for event timestamps. */
  readonly now?: () => Date
  /** Session id of the caller, when the platform's exec object is unavailable. */
  readonly sessionId?: () => string
  /** Working directory of the calling session; falls back to `process.cwd()`. */
  readonly cwd?: (exec: unknown) => Promise<string | null>
  /** Commit-tip verifier; returns the full sha, null for a bad tip, or the input when verification is unavailable. */
  readonly verifyTip?: (tip: string, cwd: string) => Promise<string | null>
}

/** In-process serialization per journal file, so read-modify-append cannot interleave. */
const LOCKS = new Map<string, Promise<unknown>>()

function withLock<T>(key: string, run: () => Promise<T>): Promise<T> {
  const previous = LOCKS.get(key) ?? Promise.resolve()
  const next = previous.then(run, run)
  LOCKS.set(key, next.catch(() => undefined))
  return next
}

/** Tool result text is JSON; `render` turns it into one text block. */
const textOutput = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: unknown) => [
    { type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value) },
  ],
}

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
export function verifyTip(tip: string, cwd: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('git', ['rev-parse', '--verify', '--quiet', `${tip}^{commit}`], { cwd, timeout: 2000, encoding: 'utf8' }, (error, stdout) => {
      if (error === null) {
        const sha = stdout.trim()
        resolve(sha === '' ? null : sha)
        return
      }
      execFile('git', ['rev-parse', '--is-inside-work-tree'], { cwd, timeout: 2000, encoding: 'utf8' }, (probeError, probeOut) => {
        resolve(probeError === null && probeOut.trim() === 'true' ? null : tip)
      })
    })
  })
}

/**
 * Stable error shape: `[mission:<CODE>] message next: action`.
 * @param code - machine-readable error code.
 * @param message - what went wrong.
 * @param next - the action that fixes it.
 * @returns never (throws).
 */
function fail(code: string, message: string, next: string): never {
  throw new Error(`[mission:${code}] ${message} next: ${next}`)
}

/**
 * Read `git rev-parse HEAD` best-effort.
 * @param cwd - directory to run git in.
 * @returns the short sha, or null when git is absent or this is not a repository.
 */
export function headOf(cwd: string = process.cwd()): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('git', ['rev-parse', 'HEAD'], { cwd, timeout: 2000, encoding: 'utf8' }, (error, stdout) => {
      if (error !== null) {
        resolve(null)
        return
      }
      const sha = stdout.trim()
      resolve(sha === '' ? null : sha)
    })
  })
}

/** Read the calling session id from the platform exec object. */
function sessionOf(exec: unknown, fallback?: () => string): string {
  const agent = (exec as { agent?: { id?: unknown } } | undefined)?.agent
  if (typeof agent?.id === 'string' && agent.id !== '') return agent.id
  if (fallback !== undefined) return fallback()
  fail('NO_SESSION', 'the calling session is unavailable; mission tools need an agent', 'call the tool from a conversation')
}

/** Clamp one string argument after trimming. */
function textArg(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`)
  const text = value.trim()
  if (text === '') throw new Error(`${field} must not be empty`)
  if (text.length > max) throw new Error(`${field} is longer than ${max} characters`)
  return text
}

/** The open mission, or undefined when every mission is closed. */
function openMission(states: readonly MissionState[]): MissionState | undefined {
  return [...states].reverse().find((state) => !state.closed)
}

/** One tool definition, typed loosely because the platform's tool types are injected. */
export interface MissionTool {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly output: typeof textOutput
  execute(args: unknown, exec: unknown): Promise<string>
}

/**
 * Build the tool set.
 * @param store - journal used by every tool.
 * @param config - live settings.
 * @param options - test seams for HEAD, clock and session id.
 * @returns the tools, in registration order.
 */
export function createTools(
  store: MissionStore,
  config: MissionToolsConfig = {},
  options: MissionToolsOptions = {},
): MissionTool[] {
  const head = options.head ?? (async (exec?: unknown) => {
    let cwd: string | null = null
    try {
      cwd = options.cwd === undefined ? null : await options.cwd(exec)
    } catch {
      cwd = null
    }
    return headOf(cwd ?? process.cwd())
  })
  const now = options.now ?? (() => new Date())
  const maxAcceptance = (): number => {
    const configured = readField(config.maxAcceptance, ACCEPTANCE_MAX)
    return Math.min(Math.max(1, Math.trunc(configured)), ACCEPTANCE_MAX)
  }

  const append = async (sessionId: string, event: { readonly kind: string } & Record<string, unknown>): Promise<void> => {
    await store.append(sessionId, { v: 1, at: now().toISOString(), ...event })
  }

  const readStates = async (sessionId: string): Promise<MissionState[]> => replayAll((await store.read(sessionId)).events)

  const start: MissionTool = {
    name: 'mission_start',
    description:
      'Open a mission in this conversation: freeze the user\'s goal and 1-12 acceptance criteria before doing any work. '
      + 'The criteria cannot be added to later, so "delivered" cannot be reached by moving the line. '
      + 'A conversation has at most one open mission; close it with mission_close before starting the next. '
      + 'Call it only when the user asked for a multi-step deliverable; a one-line answer needs no mission.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['goal', 'acceptance'],
      properties: {
        goal: {
          type: 'string',
          description: `The user's goal in their own words (quoted from their request), at most ${GOAL_MAX} characters.`,
        },
        acceptance: {
          type: 'array',
          description: `1-${ACCEPTANCE_MAX} checkable criteria; each one must be provable by a command, a file change or a review.`,
          items: { type: 'string' },
          minItems: 1,
          maxItems: ACCEPTANCE_MAX,
        },
      },
    },
    output: textOutput,
    async execute(args, exec): Promise<string> {
      const input = (args ?? {}) as Record<string, unknown>
      const sessionId = sessionOf(exec, options.sessionId)
      const goal = textArg(input.goal, 'goal', GOAL_MAX)
      if (!Array.isArray(input.acceptance)) fail('BAD_ARGUMENT', 'acceptance must be an array of strings', 'pass acceptance as an array of 1-12 strings')
      const acceptance = input.acceptance.map((item) => textArg(item, 'acceptance item', 200))
      if (acceptance.length === 0) fail('BAD_ARGUMENT', 'acceptance needs at least one criterion', 'freeze at least one checkable criterion')
      const limit = maxAcceptance()
      if (acceptance.length > limit) {
        fail('TOO_MANY_ACCEPTANCE', `acceptance has ${acceptance.length} items; this profile allows at most ${limit}`, 'split the task into separate missions or raise maxAcceptance')
      }

      return withLock(store.fileFor(sessionId), async () => {
        const open = openMission(await readStates(sessionId))
        if (open !== undefined) {
          fail('MISSION_OPEN', `this conversation already has open mission ${open.id}`, 'close it with mission_close or inspect it with mission_status before opening another')
        }

        const at = now()
        let id = ''
        let states: MissionState[] = []
        for (let attempt = 0; attempt < 3; attempt += 1) {
          id = `m-${at.getTime().toString(36)}-${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`
          states = await readStates(sessionId)
          if (states.some((state) => state.id === id)) continue
          await append(sessionId, { kind: 'mission/started', missionId: id, goal, acceptance })
          states = await readStates(sessionId)
          if (states.some((state) => state.id === id)) break
        }
        if (!states.some((state) => state.id === id)) fail('ID_COLLISION', 'could not allocate a unique mission id', 'retry mission_start')
        return encodeSnapshot(snapshotOf(states, await head(exec), now().toISOString()))
      })
    },
  }

  const evidence: MissionTool = {
    name: 'mission_evidence',
    description:
      'Record one piece of evidence against the open mission. A measured kind (test, file, commit, review) can cover acceptance criteria; '
      + '`note` is a self-report and never counts as proof. Pass `tip` with the short git commit sha the evidence was produced at; '
      + 'once HEAD moves past it the record is marked stale and stops covering its criteria. Returns the updated card snapshot (JSON).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'ref'],
      properties: {
        kind: {
          type: 'string',
          enum: [...EVIDENCE_KINDS],
          description: 'test = a run receipt; file = a path you changed; commit = a sha; review = a review record; note = a claim (never proof).',
        },
        ref: {
          type: 'string',
          description: `The command, path, sha or short claim, at most ${EVIDENCE_REF_MAX} characters.`,
        },
        tip: {
          type: 'string',
          description: 'Optional commit fingerprint: a short (7-40 hex) git sha this evidence was produced at. Evidence whose sha no longer equals HEAD is marked stale.',
        },
        note: {
          type: 'string',
          description: `Optional explanation, at most ${NOTE_MAX} characters. For a \`note\` record this is the claim itself.`,
        },
        acceptance: {
          type: 'array',
          description: 'Acceptance ids (1-based) this evidence covers. Omit when it proves nothing in particular.',
          items: { type: 'integer' },
        },
      },
    },
    output: textOutput,
    async execute(args, exec): Promise<string> {
      const input = (args ?? {}) as Record<string, unknown>
      const sessionId = sessionOf(exec, options.sessionId)
      const kind = input.kind
      if (typeof kind !== 'string' || !(EVIDENCE_KINDS as readonly string[]).includes(kind)) {
        fail('BAD_KIND', `kind must be one of ${EVIDENCE_KINDS.join(', ')}`, 'use test, file, commit, review or note')
      }
      const ref = textArg(input.ref, 'ref', EVIDENCE_REF_MAX)
      let tip = input.tip === undefined ? null : textArg(input.tip, 'tip', 120)
      if (tip !== null) {
        let cwd = process.cwd()
        try {
          cwd = (await options.cwd?.(exec)) ?? process.cwd()
        } catch {
          cwd = process.cwd()
        }
        const verify = options.verifyTip ?? verifyTip
        const verified = await verify(tip, cwd)
        if (verified === null) fail('TIP_NOT_COMMIT', `tip ${tip} is not a commit in this repository`, 'pass the current commit sha (git rev-parse HEAD) or omit tip')
        tip = verified
      }
      const note = input.note === undefined ? null : textArg(input.note, 'note', NOTE_MAX)

      return withLock(store.fileFor(sessionId), async () => {
      const states = await readStates(sessionId)
      const open = openMission(states)
      if (open === undefined) {
        if (states.length === 0) fail('NO_MISSION', 'no mission in this conversation', 'call mission_start first')
        fail('MISSION_CLOSED', `mission ${states[states.length - 1]!.id} is closed`, 'call mission_start to open a new one')
      }

      const covered = Array.isArray(input.acceptance)
        ? input.acceptance.map((item) => {
            if (typeof item !== 'number' || !Number.isInteger(item)) fail('BAD_ACCEPTANCE_ID', 'acceptance ids must be integers', 'pass 1-based integer ids')
            if (item < 1 || item > open.acceptance.length) {
              fail('BAD_ACCEPTANCE_ID', `acceptance id ${item} is outside 1..${open.acceptance.length}`, 'use an id from mission_status')
            }
            return item
          })
        : []

      await append(sessionId, {
        kind: 'mission/evidence',
        missionId: open.id,
        evidence: {
          id: `e-${open.evidence.length + 1}`,
          kind: kind as EvidenceKind,
          ref,
          tip,
          note,
          acceptance: covered,
        },
      })
      const next = await readStates(sessionId)
      return encodeSnapshot(snapshotOf(next, await head(exec), now().toISOString()))
      })
    },
  }

  const status: MissionTool = {
    name: 'mission_status',
    description:
      'Read the mission card for this conversation: frozen criteria, which are covered by measured evidence, and which evidence has gone stale. '
      + 'Returns the open mission (or the latest closed one when every mission is closed), with earlier closed missions under `history`. '
      + 'Returns an empty snapshot (JSON) when no mission was started here. Call it before claiming a task is done.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: textOutput,
    async execute(_args, exec): Promise<string> {
      const sessionId = sessionOf(exec, options.sessionId)
      const states = await readStates(sessionId)
      if (states.length === 0) return encodeSnapshot(emptySnapshot())
      return encodeSnapshot(snapshotOf(states, await head(exec), now().toISOString()))
    },
  }

  const close: MissionTool = {
    name: 'mission_close',
    description:
      'Close the open mission with an outcome. `delivered` is refused unless every acceptance criterion is covered by fresh measured evidence; '
      + 'use `partial` (some criteria unmet) or `abandoned` (stopped) and say why in `summary`. After closing, mission_start opens the next mission. '
      + 'Returns the closed card snapshot (JSON).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['outcome'],
      properties: {
        outcome: {
          type: 'string',
          enum: [...OUTCOMES],
          description: 'delivered = every criterion covered by fresh measured evidence; partial = some unmet; abandoned = stopped without delivery.',
        },
        summary: {
          type: 'string',
          description: `Optional closing note (what was delivered, what was left), at most ${SUMMARY_MAX} characters.`,
        },
      },
    },
    output: textOutput,
    async execute(args, exec): Promise<string> {
      const input = (args ?? {}) as Record<string, unknown>
      const sessionId = sessionOf(exec, options.sessionId)
      const outcome = input.outcome
      if (typeof outcome !== 'string' || !(OUTCOMES as readonly string[]).includes(outcome)) {
        fail('BAD_OUTCOME', `outcome must be one of ${OUTCOMES.join(', ')}`, 'use delivered, partial or abandoned')
      }
      const summary = input.summary === undefined ? null : textArg(input.summary, 'summary', SUMMARY_MAX)

      return withLock(store.fileFor(sessionId), async () => {
      const states = await readStates(sessionId)
      const open = openMission(states)
      if (open === undefined) fail('NO_OPEN_MISSION', 'no open mission in this conversation', 'call mission_start first')
      if (open.acceptance.length === 0) fail('NO_ACCEPTANCE', 'the open mission has no acceptance criteria', 'close it as abandoned or reopen a mission')

      const currentHead = await head(exec)
      const snapshot = snapshotOf(states, currentHead, now().toISOString())
      if (outcome === 'delivered') {
        const missing = snapshot.acceptance.filter((item) => !item.covered)
        if (missing.length > 0) {
          fail(
            'UNMET_ACCEPTANCE',
            `cannot close as delivered: acceptance ${missing.map((item) => item.id).join(', ')} lacks fresh measured evidence (a note is not proof)`,
            'record fresh measured evidence for those ids, or close with outcome partial or abandoned',
          )
        }
      }

      await append(sessionId, {
        kind: 'mission/closed',
        missionId: open.id,
        outcome: outcome as MissionOutcome,
        ...summary === null ? {} : { summary },
      })
      const next = await readStates(sessionId)
      return encodeSnapshot(snapshotOf(next, currentHead, now().toISOString()))
      })
    },
  }

  return [start, evidence, status, close]
}
