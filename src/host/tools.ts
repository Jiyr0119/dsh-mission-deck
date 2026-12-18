/**
 * The three tools v0.1 ships.
 *
 * Deliberate limits:
 * - `mission_start` freezes the goal and acceptance criteria; nothing can add a
 *   criterion later, so `delivered` cannot be reached by moving the line.
 * - `mission_evidence` accepts a `tip` (a commit or file fingerprint). Only a sha-like
 *   tip can go stale, and `note` is always a self-report: it never covers a criterion.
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
  emptySnapshot,
  encodeSnapshot,
  type EvidenceKind,
} from '../shared'
import { MissionStore, type JournalEvent } from './store'
import { replay, snapshotOf } from './mission'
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
}

/** Tool result text is JSON; `render` turns it into one text block. */
const textOutput = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: unknown) => [
    { type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value) },
  ],
}

/**
 * Read `git rev-parse --short HEAD` best-effort.
 * @param cwd - directory to run git in.
 * @returns the short sha, or null when git is absent or this is not a repository.
 */
export function headOf(cwd: string = process.cwd()): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('git', ['rev-parse', '--short', 'HEAD'], { cwd, timeout: 800, encoding: 'utf8' }, (error, stdout) => {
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
  throw new Error('mission-deck: the calling session is unavailable; mission tools need an agent')
}

/** Clamp one string argument after trimming. */
function textArg(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`)
  const text = value.trim()
  if (text === '') throw new Error(`${field} must not be empty`)
  if (text.length > max) throw new Error(`${field} is longer than ${max} characters`)
  return text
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
 * Build the v0.1 tool set.
 * @param store - journal used by every tool.
 * @param config - live settings.
 * @param options - test seams for HEAD, clock and session id.
 * @returns the three tools, in registration order.
 */
export function createTools(
  store: MissionStore,
  config: MissionToolsConfig = {},
  options: MissionToolsOptions = {},
): MissionTool[] {
  const head = options.head ?? (() => headOf())
  const now = options.now ?? (() => new Date())
  const maxAcceptance = (): number => {
    const configured = readField(config.maxAcceptance, ACCEPTANCE_MAX)
    return Math.min(Math.max(1, Math.trunc(configured)), ACCEPTANCE_MAX)
  }

  const append = async (sessionId: string, event: { readonly kind: string } & Record<string, unknown>): Promise<void> => {
    await store.append(sessionId, { v: 1, at: now().toISOString(), ...event })
  }

  const start: MissionTool = {
    name: 'mission_start',
    description:
      'Open a mission in this conversation: freeze the user\'s goal and 1-12 acceptance criteria before doing any work. '
      + 'The criteria cannot be added to later, so "delivered" cannot be reached by moving the line. '
      + 'Returns a mission card snapshot (JSON). Call it only when the user asked for a multi-step deliverable; a one-line answer needs no mission.',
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
      if (!Array.isArray(input.acceptance)) throw new Error('acceptance must be an array of strings')
      const acceptance = input.acceptance
        .map((item) => textArg(item, 'acceptance item', 200))
        .slice(0, maxAcceptance())
      if (acceptance.length === 0) throw new Error('acceptance needs at least one criterion')

      const { events } = await store.read(sessionId)
      const existing = replay(events)
      if (existing !== null && !existing.closed) {
        throw new Error(
          `this conversation already has mission ${existing.id}; inspect it with mission_status instead of opening a second one`,
        )
      }

      const at = now()
      const id = `m-${at.getTime().toString(36)}-${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`
      await append(sessionId, {
        kind: 'mission/started',
        missionId: id,
        goal,
        acceptance,
      })
      const state = replay(await store.read(sessionId).then((read) => read.events))
      if (state === null) throw new Error('mission journal did not replay after start')
      return encodeSnapshot(snapshotOf(state, await head(), now().toISOString()))
    },
  }

  const evidence: MissionTool = {
    name: 'mission_evidence',
    description:
      'Record one piece of evidence against the open mission. A measured kind (test, file, commit, review) can cover acceptance criteria; '
      + '`note` is a self-report and never counts as proof. Pass `tip` with the commit or file fingerprint the evidence was produced at, '
      + 'so it is marked stale once the tree moves. Returns the updated card snapshot (JSON).',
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
          description: 'Optional fingerprint (short git sha or file hash) this evidence was produced at; enables stale detection.',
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
        throw new Error(`kind must be one of ${EVIDENCE_KINDS.join(', ')}`)
      }
      const ref = textArg(input.ref, 'ref', EVIDENCE_REF_MAX)
      const tip = input.tip === undefined ? null : textArg(input.tip, 'tip', 120)
      const note = input.note === undefined ? null : textArg(input.note, 'note', NOTE_MAX)

      const { events } = await store.read(sessionId)
      const state = replay(events)
      if (state === null) throw new Error('no mission in this conversation; call mission_start first')
      if (state.closed) throw new Error(`mission ${state.id} is closed; start a new one`)

      const covered = Array.isArray(input.acceptance)
        ? input.acceptance.map((item) => {
            if (typeof item !== 'number' || !Number.isInteger(item)) throw new Error('acceptance ids must be integers')
            if (item < 1 || item > state.acceptance.length) {
              throw new Error(`acceptance id ${item} is outside 1..${state.acceptance.length}`)
            }
            return item
          })
        : []

      await append(sessionId, {
        kind: 'mission/evidence',
        evidence: {
          id: `e-${state.evidence.length + 1}`,
          kind: kind as EvidenceKind,
          ref,
          tip,
          note,
          acceptance: covered,
        },
      })
      const next = replay(await store.read(sessionId).then((read) => read.events))
      if (next === null) throw new Error('mission journal did not replay after evidence')
      return encodeSnapshot(snapshotOf(next, await head(), now().toISOString()))
    },
  }

  const status: MissionTool = {
    name: 'mission_status',
    description:
      'Read the mission card for this conversation: frozen criteria, which are covered by measured evidence, and which evidence has gone stale. '
      + 'Returns an empty snapshot (JSON) when no mission was started here. Call it before claiming a task is done.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: textOutput,
    async execute(_args, exec): Promise<string> {
      const sessionId = sessionOf(exec, options.sessionId)
      const { events } = await store.read(sessionId)
      const state = replay(events)
      if (state === null) return encodeSnapshot(emptySnapshot())
      return encodeSnapshot(snapshotOf(state, await head(), now().toISOString()))
    },
  }

  return [start, evidence, status]
}
