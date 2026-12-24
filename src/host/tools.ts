/**
 * The mission tools (v0.8).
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
import { stat } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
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
  formatMarkdown,
  newMissionId,
  type ClosePolicy,
  type EvidenceKind,
  type MissionOutcome,
  type MissionSnapshot,
} from '../shared'
import { MissionStore } from './store'
import { digestOfFields, replayAll, snapshotOf, type MissionState } from './mission'
import { readField, type ConfigField } from './config'
import { findCard, writeCard, type ArchivedPlan } from './archive'
import { clearReviewRequest, readReviewRequest, writeReviewRequest } from './review'
import { withLock } from './lock'

/** Settings the tools read on every call. */
export interface MissionToolsConfig {
  /** Overrides the journal directory; empty means `~/.dsh/mission-deck`. */
  readonly dataDir?: ConfigField<string>
  /** Most criteria one mission may freeze. */
  readonly maxAcceptance?: ConfigField<number>
  /** Delivery acceptance: `auto` (default) or `user` (delivered asks the user via userQuestions). */
  readonly acceptance?: ConfigField<string>
  /** Reviewer requirement: `off` (default) or `required` (delivered needs a fresh pass verdict). */
  readonly review?: ConfigField<string>
}

/** Request handed to the injected reviewer launcher. */
export interface ReviewStartRequest {
  /** Coordinator agent. */
  readonly agent: unknown
  /** Tool cancellation signal. */
  readonly signal: AbortSignal | undefined
  /** Mission under review. */
  readonly missionId: string
  /** Fixed reviewer brief. */
  readonly brief: string
}

/** Question passed to the injected human-acceptance channel. */
export interface AcceptanceQuestion {
  /** Calling Agent, so the question is attached to the right conversation. */
  readonly agent: unknown
  /** Tool cancellation signal, when the platform supplied one. */
  readonly signal: AbortSignal | undefined
  /** Mission being delivered. */
  readonly missionId: string
  /** Frozen goal. */
  readonly goal: string
  /** Optional closing summary. */
  readonly summary: string | null
  /** Digest of the evidence set the user is accepting. */
  readonly digest: string
  /** Criteria with fresh measured evidence. */
  readonly covered: number
  /** Total criteria. */
  readonly total: number
}

/** Outcome of one human-acceptance prompt. */
export interface AcceptanceAnswer {
  readonly approved: boolean
  readonly cancelled?: boolean
  readonly unavailable?: boolean
}

/** Injectable seams used by tests. */
export interface MissionToolsOptions {
  /** Current HEAD sha, or null outside a repository. */
  readonly head?: () => Promise<string | null>
  /** Clock used for event timestamps. */
  readonly now?: () => Date
  /** Session id of the caller, when the platform's exec object is unavailable. */
  readonly sessionId?: () => string
  /** Working directory of the calling session; sync or async; falls back to `process.cwd()`. */
  readonly cwd?: (exec: unknown) => string | null | Promise<string | null>
  /** Commit-tip verifier; returns the full sha, null for a bad tip, or the input when verification is unavailable. */
  readonly verifyTip?: (tip: string, cwd: string) => Promise<string | null>
  /** Human acceptance channel, required when `acceptance: 'user'`; injected by the Host. */
  readonly askAcceptance?: (question: AcceptanceQuestion) => Promise<AcceptanceAnswer>
  /** Spawn a reviewer subagent; returns its session id, or null when unavailable. */
  readonly startReview?: (request: ReviewStartRequest) => Promise<{ reviewerSessionId: string } | null>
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
export async function fileRefExists(ref: string, cwd: string): Promise<boolean> {
  const candidates = [ref]
  const stripped = ref.replace(/:\d+(?::\d+)?$/u, '')
  if (stripped !== ref) candidates.push(stripped)
  for (const candidate of candidates) {
    const path = isAbsolute(candidate) ? candidate : resolve(cwd, candidate)
    try {
      if ((await stat(path)).isFile()) return true
    } catch {
      /* try the next candidate */
    }
  }
  return false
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
  const acceptance = (): 'auto' | 'user' => (String(readField(config.acceptance, 'auto')).trim().toLowerCase() === 'user' ? 'user' : 'auto')
  const reviewRequired = (): boolean => String(readField(config.review, 'off')).trim().toLowerCase() === 'required'
  /** Close checks in effect for the card snapshot (mirrors mission_close's checks). */
  const policy = (): ClosePolicy => ({
    acceptance: acceptance(),
    review: reviewRequired() ? 'required' : 'off',
  })

  /** Session working directory without the process fallback; null when unavailable. */
  const cwdFrom = async (exec: unknown): Promise<string | null> => {
    try {
      return (await options.cwd?.(exec)) ?? null
    } catch {
      return null
    }
  }

  /** Session working directory, falling back to the Host process cwd. */
  const cwdOf = async (exec: unknown): Promise<string> => {
    return (await cwdFrom(exec)) ?? process.cwd()
  }

  /** Stable digest of the evidence the user is asked to accept. */
  const digestOf = (snapshot: MissionSnapshot): string => digestOfFields(snapshot.acceptance, snapshot.evidence)

  const append = async (sessionId: string, event: { readonly kind: string } & Record<string, unknown>): Promise<void> => {
    await store.append(sessionId, { v: 1, at: now().toISOString(), ...event })
  }

  const readStates = async (sessionId: string): Promise<MissionState[]> => replayAll((await store.read(sessionId)).events)

  const start: MissionTool = {
    name: 'mission_start',
    description:
      'Open a mission in this conversation: freeze the user\'s goal and 1-12 acceptance criteria before doing any work. '
      + 'The criteria cannot be added to later, so "delivered" cannot be reached by moving the line. '
      + 'Pass `resumeFrom` (an archived mission id or `last`) alone to copy the goal and criteria, and restore any archived plan, from a closed card instead; evidence starts fresh. '
      + 'A conversation has at most one open mission; close it with mission_close before starting the next. '
      + 'Call it only when the user asked for a multi-step deliverable; a one-line answer needs no mission.',
    parameters: {
      // One of two shapes. `oneOf` (not `anyOf`) is the union keyword the DSH tool
      // schema subset supports; the branches mirror the two accepted call forms.
      oneOf: [
        {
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
            },
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['resumeFrom'],
          properties: {
            resumeFrom: {
              type: 'string',
              description: 'Resume an archived card instead of passing goal + acceptance: a mission id (m-…), or `last` for the newest archived card in this session\'s working directory. When set, goal and acceptance are copied from the card and evidence starts empty.',
            },
          },
        },
      ],
    },
    output: textOutput,
    async execute(args, exec): Promise<string> {
      const input = (args ?? {}) as Record<string, unknown>
      const sessionId = sessionOf(exec, options.sessionId)
      const resumeRef = typeof input.resumeFrom === 'string' ? input.resumeFrom.trim() : ''
      let goal: string
      let acceptance: string[]
      let resumedFrom: string | null = null
      let resumedPlan: ArchivedPlan | null = null
      if (resumeRef !== '') {
        const cwd = await cwdFrom(exec)
        const card = await findCard(store, resumeRef, cwd)
        if (card === null) {
          fail('CARD_NOT_FOUND', `no archived card matches "${resumeRef}"`, 'run /deck cards to list archived missions, or omit resumeFrom to start fresh')
        }
        goal = card.goal
        acceptance = [...card.acceptance]
        resumedFrom = card.id
        resumedPlan = card.plan ?? null
      } else {
        goal = textArg(input.goal, 'goal', GOAL_MAX)
        if (!Array.isArray(input.acceptance)) fail('BAD_ARGUMENT', 'acceptance must be an array of strings', 'pass acceptance as an array of 1-12 strings, or resumeFrom')
        acceptance = input.acceptance.map((item) => textArg(item, 'acceptance item', 200))
      }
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
          id = newMissionId(at.getTime())
          states = await readStates(sessionId)
          if (states.some((state) => state.id === id)) continue
          await append(sessionId, {
            kind: 'mission/started',
            missionId: id,
            goal,
            acceptance,
            ...resumedFrom === null ? {} : { resumedFrom },
          })
          states = await readStates(sessionId)
          if (states.some((state) => state.id === id)) break
        }
        if (!states.some((state) => state.id === id)) fail('ID_COLLISION', 'could not allocate a unique mission id', 'retry mission_start')
        // A resumed card carries its plan: restore it as a recorded plan under the same
        // lock as the start event, with a fresh planId and no evidence carried over.
        if (resumedPlan !== null && resumedPlan.steps.length > 0) {
          await append(sessionId, {
            kind: 'mission/plan',
            missionId: id,
            planId: 1,
            steps: resumedPlan.steps,
            basis: resumedPlan.basis,
            recorded: true,
          })
          states = await readStates(sessionId)
        }
        return encodeSnapshot(snapshotOf(states, await head(exec), now().toISOString(), policy()))
      })
    },
  }

  const plan: MissionTool = {
    name: 'mission_plan',
    description:
      'Submit a short plan for the open mission: ordered steps plus `basis`, quoted verbatim from the goal. '
      + 'The plan is recorded only: it never blocks mission_evidence or mission_close, and approval (when wanted) belongs to DSH plan-mode (`/plan`). '
      + 'A plan can be resubmitted at any time; the newest plan replaces the previous one, including an old approved plan. '
      + 'Returns the card snapshot (JSON).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['steps', 'basis'],
      properties: {
        steps: {
          type: 'array',
          description: '1-12 ordered steps; each id is unique within the plan (`s1`, `s2`, ...).',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'text'],
            properties: {
              id: { type: 'string', description: 'Step id (`s1`, `s2`, ...).' },
              text: { type: 'string', description: 'What this step produces (at most 200 characters).' },
            },
          },
        },
        basis: {
          type: 'string',
          description: 'The part of the goal this plan serves, quoted verbatim from `goal`.',
        },
      },
    },
    output: textOutput,
    async execute(args, exec): Promise<string> {
      const input = (args ?? {}) as Record<string, unknown>
      const sessionId = sessionOf(exec, options.sessionId)
      if (!Array.isArray(input.steps) || input.steps.length === 0) {
        fail('BAD_ARGUMENT', 'steps must be a non-empty array', 'pass 1-12 steps as {id, text}')
      }
      if (input.steps.length > 12) {
        fail('TOO_MANY_STEPS', `plan has ${input.steps.length} steps; at most 12`, 'merge or drop steps')
      }
      const steps: { id: string; text: string }[] = []
      const ids = new Set<string>()
      for (const item of input.steps) {
        if (typeof item !== 'object' || item === null) fail('BAD_ARGUMENT', 'each step must be an object', 'pass {id, text}')
        const raw = item as Record<string, unknown>
        const id = textArg(raw.id, 'step id', 16)
        const text = textArg(raw.text, 'step text', 200)
        if (ids.has(id)) fail('BAD_ARGUMENT', `duplicate step id ${id}`, 'give every step a unique id')
        ids.add(id)
        steps.push({ id, text })
      }
      const basis = textArg(input.basis, 'basis', 400)
      const normalize = (value: string): string => value.toLowerCase().replace(/\s+/gu, ' ').trim()
      const basisNorm = normalize(basis)

      return withLock(store.fileFor(sessionId), async () => {
        const states = await readStates(sessionId)
        const open = openMission(states)
        if (open === undefined) {
          if (states.length === 0) fail('NO_MISSION', 'no mission in this conversation', 'call mission_start first')
          fail('MISSION_CLOSED', `mission ${states[states.length - 1]!.id} is closed`, 'call mission_start to open a new one')
        }
        if (!normalize(open.goal).includes(basisNorm)) {
          fail('BASIS_NOT_IN_GOAL', 'basis must quote the goal verbatim', 'copy the relevant words from the mission goal into basis')
        }
        const planId = (open.plan?.planId ?? 0) + 1
        await append(sessionId, {
          kind: 'mission/plan',
          missionId: open.id,
          planId,
          steps,
          basis,
          recorded: true,
        })
        const next = await readStates(sessionId)
        return encodeSnapshot(snapshotOf(next, await head(exec), now().toISOString(), policy()))
      })
    },
  }

  const evidence: MissionTool = {
    name: 'mission_evidence',
    description:
      'Record one piece of evidence against the open mission. A measured kind (test, file, commit, review) can cover acceptance criteria; '
      + '`note` is a self-report and never counts as proof. In a git repository, measured evidence without `tip` is bound to the current HEAD automatically; '
      + 'outside a git repository (or when HEAD is unknown) it is marked unverifiable and never covers a criterion. '
      + 'Pass `tip` to name the commit the evidence was produced at; it is verified as a real commit and once HEAD moves past it the record is marked stale and stops covering its criteria. '
      + '`file` evidence must point to an existing regular file (path, or path:line / path:line:col), resolved against the session working directory. '
      + 'Returns the updated card snapshot (JSON).',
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
          description: 'Optional commit fingerprint: a short (7-40 hex) git sha this evidence was produced at. Omit to bind to the current HEAD automatically in a git repository; a sha that no longer matches HEAD marks the record stale, and a missing or non-sha tip with unknown HEAD is unverifiable.',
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
      const measured = kind !== 'note'
      // A note is a self-report: any tip is ignored so it can never go stale or be
      // mistaken for measured evidence bound to HEAD.
      let tip = measured && input.tip !== undefined ? textArg(input.tip, 'tip', 120) : null

      if (kind === 'file') {
        const cwd = await cwdOf(exec)
        if (!(await fileRefExists(ref, cwd))) {
          fail(
            'FILE_NOT_FOUND',
            `file evidence must name an existing regular file: ${ref} (resolved against ${cwd})`,
            'pass a path that exists in the session working directory (path, path:line or path:line:col), or use kind note for a claim',
          )
        }
      }

      if (tip !== null) {
        const verify = options.verifyTip ?? verifyTip
        const verified = await verify(tip, await cwdOf(exec))
        if (verified === null) fail('TIP_NOT_COMMIT', `tip ${tip} is not a commit in this repository`, 'pass the current commit sha (git rev-parse HEAD) or omit tip')
        tip = verified
      } else if (measured) {
        // Auto-bind measured evidence to the current HEAD. Outside a git repository
        // (or when HEAD is unknown) the tip stays null and the record is shown as
        // unverifiable: it never covers a criterion.
        const current = await head(exec)
        tip = typeof current === 'string' && current.trim() !== '' ? current.trim() : null
      }
      const note = input.note === undefined ? null : textArg(input.note, 'note', NOTE_MAX)

      return withLock(store.fileFor(sessionId), async () => {
      const states = await readStates(sessionId)
      const open = openMission(states)
      if (open === undefined) {
        if (states.length === 0) fail('NO_MISSION', 'no mission in this conversation', 'call mission_start first')
        fail('MISSION_CLOSED', `mission ${states[states.length - 1]!.id} is closed`, 'call mission_start to open a new one')
      }

      if (input.acceptance !== undefined && !Array.isArray(input.acceptance)) {
        fail('BAD_ARGUMENT', 'acceptance must be an array of 1-based acceptance ids', 'pass acceptance as an integer array, or omit it')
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
      return encodeSnapshot(snapshotOf(next, await head(exec), now().toISOString(), policy()))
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
      return encodeSnapshot(snapshotOf(states, await head(exec), now().toISOString(), policy()))
    },
  }

  const requestReview: MissionTool = {
    name: 'mission_review',
    description:
      'Ask an independent reviewer subagent to judge the open mission against its frozen goal and evidence. '
      + 'Requires every criterion to be covered by fresh measured evidence. The reviewer is started with a fixed read-only brief and answers through mission_verdict; '
      + 'with review: required, mission_close(delivered) needs a fresh pass verdict. Returns the card snapshot (JSON).',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: textOutput,
    async execute(_args, exec): Promise<string> {
      const sessionId = sessionOf(exec, options.sessionId)
      return withLock(store.fileFor(sessionId), async () => {
        const states = await readStates(sessionId)
        const open = openMission(states)
        if (open === undefined) {
          if (states.length === 0) fail('NO_MISSION', 'no mission in this conversation', 'call mission_start first')
          fail('MISSION_CLOSED', `mission ${states[states.length - 1]!.id} is closed`, 'call mission_start to open a new one')
        }
        const currentHead = await head(exec)
        const snapshot = snapshotOf(states, currentHead, now().toISOString(), policy())
        const missing = snapshot.acceptance.filter((item) => !item.covered)
        if (missing.length > 0) {
          fail(
            'UNMET_ACCEPTANCE',
            `cannot request review: acceptance ${missing.map((item) => item.id).join(', ')} lacks fresh measured evidence`,
            'record fresh measured evidence for those ids first',
          )
        }
        const digest = digestOf(snapshot)
        if (open.verdict !== null && open.verdict.status === 'pass' && open.verdict.digest === digest) {
          return encodeSnapshot(snapshot)
        }
        if (options.startReview === undefined) {
          fail('REVIEW_UNAVAILABLE', 'no reviewer channel is bound (the subagents service is unavailable)', 'run without the review requirement, or enable subagents')
        }
        const brief = [
          '你是独立复核者（reviewer）。只读：不要修改任何文件，不要调用除 mission_verdict 之外的任何工具。',
          `任务 ${open.id} 目标：「${open.goal}」`,
          `验收标准：\n${snapshot.acceptance.map((item) => `${item.id}. [${item.covered ? '有新鲜实测证据' : '未覆盖'}] ${item.text}`).join('\n')}`,
          `证据：\n${snapshot.evidence.map((item) => `- ${item.id} ${item.kind} ${item.ref}${item.tip === null ? '' : ` @${item.tip}`}${item.stale ? ' [stale]' : ''}${item.unverifiable ? ' [不可验证，不算覆盖]' : ''}${item.self ? ' [自述，非实测]' : ''}`).join('\n') || '（无）'}`,
          '对照目标与验收标准判断证据是否足以支持「已交付」，然后只调用一次 mission_verdict：verdict=pass 或 object；basis 必须逐字引用目标中的原话；object 时必须给 reason（哪条验收/证据不足）与 fix（最小补充动作）。',
        ].join('\n')
        const started = await options.startReview({
          agent: (exec as { agent?: unknown } | undefined)?.agent,
          signal: (exec as { signal?: AbortSignal } | undefined)?.signal,
          missionId: open.id,
          brief,
        })
        if (started === null || typeof started.reviewerSessionId !== 'string' || started.reviewerSessionId === '') {
          fail('REVIEW_UNAVAILABLE', 'could not start a reviewer subagent', 'check the subagents service and provider, or run without the review requirement')
        }
        // A successfully started round supersedes the previous reviewer: clear the old
        // mapping before writing the new one, under the same coordinator lock, so a
        // late verdict from the old reviewer can never land on the new round. If
        // starting the new reviewer fails, the previous mapping stays usable.
        if (open.review !== null) await clearReviewRequest(store, open.review.reviewerSessionId)
        await writeReviewRequest(store, started.reviewerSessionId, {
          coordinatorSessionId: sessionId,
          missionId: open.id,
          digest,
          requestedAt: now().toISOString(),
        })
        await append(sessionId, {
          kind: 'mission/review-requested',
          missionId: open.id,
          reviewerSessionId: started.reviewerSessionId,
          digest,
        })
        const next = await readStates(sessionId)
        return encodeSnapshot(snapshotOf(next, currentHead, now().toISOString(), policy()))
      })
    },
  }

  const verdict: MissionTool = {
    name: 'mission_verdict',
    description:
      'Record the reviewer verdict for a mission whose review this session was asked to perform. Only the reviewer session of the current mission_review request may call it; a superseded reviewer is refused and its late verdict cannot overwrite a newer round. '
      + 'verdict is pass or object; basis must quote the goal verbatim; object requires reason and fix. Returns a small JSON acknowledgement.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['verdict', 'basis'],
      properties: {
        verdict: {
          type: 'string',
          enum: ['pass', 'object'],
          description: 'pass = the evidence supports every criterion; object = something diverges.',
        },
        basis: {
          type: 'string',
          description: 'The goal words this verdict relies on, quoted verbatim from the goal.',
        },
        reason: {
          type: 'string',
          description: 'Required for object: which criterion or piece of evidence diverges.',
        },
        fix: {
          type: 'string',
          description: 'Required for object: the smallest action that would resolve it.',
        },
      },
    },
    output: textOutput,
    async execute(args, exec): Promise<string> {
      const input = (args ?? {}) as Record<string, unknown>
      const reviewerSessionId = sessionOf(exec, options.sessionId)
      const request = await readReviewRequest(store, reviewerSessionId)
      if (request === null) {
        fail('NO_REVIEW_REQUEST', 'this session has no pending review request', 'mission_review must be called by the coordinator first')
      }
      const kind = input.verdict
      if (kind !== 'pass' && kind !== 'object') {
        fail('BAD_OUTCOME', 'verdict must be pass or object', 'pass or object')
      }
      const basis = textArg(input.basis, 'basis', 400)
      const reason = input.reason === undefined ? null : textArg(input.reason, 'reason', 400)
      const fix = input.fix === undefined ? null : textArg(input.fix, 'fix', 400)
      if (kind === 'object' && (reason === null || fix === null)) {
        fail('BAD_ARGUMENT', 'object requires reason and fix', 'say which criterion diverges and the smallest fix')
      }
      const coordinator = request.coordinatorSessionId
      return withLock(store.fileFor(coordinator), async () => {
        // Re-read the mapping inside the lock: a newer mission_review clears this
        // session's mapping, so a superseded reviewer can never record a verdict.
        const live = await readReviewRequest(store, reviewerSessionId)
        if (
          live === null
          || live.coordinatorSessionId !== request.coordinatorSessionId
          || live.missionId !== request.missionId
        ) {
          fail('NO_REVIEW_REQUEST', 'this review request was superseded or cleared', 'the coordinator must call mission_review again; only the current reviewer may record a verdict')
        }
        const states = (await store.read(coordinator)).events
        const all = replayAll(states)
        const target = all.find((state) => state.id === live.missionId)
        if (target === undefined) fail('NO_MISSION', 'the reviewed mission no longer exists', 'ask the coordinator to start a new mission')
        if (target.closed) fail('MISSION_CLOSED', 'the reviewed mission is already closed', 'nothing to record')
        // Bind the verdict to the active review request: the journal must still name
        // this reviewer, and the digest it was asked to judge must be the current one.
        if (target.review === null || target.review.reviewerSessionId !== reviewerSessionId) {
          await clearReviewRequest(store, reviewerSessionId)
          fail(
            'NO_REVIEW_REQUEST',
            target.review === null ? 'the mission has no active review request' : 'the active review request names a different reviewer',
            'the coordinator must call mission_review again; only its current reviewer may record a verdict',
          )
        }
        if (target.review.digest !== live.digest) {
          await clearReviewRequest(store, reviewerSessionId)
          fail('REVIEW_STALE', 'the review request no longer matches the active card digest', 'the coordinator must call mission_review again')
        }
        const snapshot = snapshotOf(all, await head(exec), now().toISOString(), policy())
        const digest = digestOf(snapshot)
        if (digest !== live.digest) {
          await clearReviewRequest(store, reviewerSessionId)
          fail('REVIEW_STALE', 'the card changed after this review was requested', 'the coordinator must call mission_review again')
        }
        const normalize = (value: string): string => value.toLowerCase().replace(/\s+/gu, ' ').trim()
        if (!normalize(target.goal).includes(normalize(basis))) {
          fail('BASIS_NOT_IN_GOAL', 'basis must quote the goal verbatim', 'copy the relevant words from the mission goal into basis')
        }
        await append(coordinator, {
          kind: 'mission/verdict',
          missionId: target.id,
          reviewerSessionId,
          verdict: kind,
          basis,
          digest,
          ...reason === null ? {} : { reason },
          ...fix === null ? {} : { fix },
        })
        await clearReviewRequest(store, reviewerSessionId)
        return JSON.stringify({ ok: true, missionId: target.id, verdict: kind })
      })
    },
  }

  const close: MissionTool = {
    name: 'mission_close',
    description:
      'Close the open mission with an outcome. `delivered` is refused unless every acceptance criterion is covered by fresh measured evidence; '
      + 'use `partial` (some criteria unmet) or `abandoned` (stopped) and say why in `summary`. The close freezes the covered/total counts for history. '
      + 'After closing, mission_start opens the next mission. '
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
      const snapshot = snapshotOf(states, currentHead, now().toISOString(), policy())
      let acceptedBy: 'user' | 'auto' | undefined
      if (outcome === 'delivered') {
        const missing = snapshot.acceptance.filter((item) => !item.covered)
        if (missing.length > 0) {
          fail(
            'UNMET_ACCEPTANCE',
            `cannot close as delivered: acceptance ${missing.map((item) => item.id).join(', ')} lacks fresh measured evidence (a note is not proof)`,
            'record fresh measured evidence for those ids, or close with outcome partial or abandoned',
          )
        }
        if (reviewRequired()) {
          const digest = digestOf(snapshot)
          if (open.verdict === null) {
            fail('REVIEW_REQUIRED', 'delivered needs a reviewer verdict (review: required)', 'call mission_review and wait for the reviewer to call mission_verdict')
          }
          if (open.verdict.digest !== digest) {
            fail('REVIEW_STALE', 'evidence changed after the reviewer verdict', 'call mission_review again for a fresh verdict')
          }
          if (open.verdict.status === 'object') {
            fail('REVIEW_OBJECTED', `the reviewer objected: ${open.verdict.reason ?? 'no reason'}`, `fix: ${open.verdict.fix ?? 'address the objection'}, then call mission_review again`)
          }
        }
        acceptedBy = 'auto'
        if (acceptance() === 'user') {
          if (options.askAcceptance === undefined) {
            fail('ACCEPTANCE_UNAVAILABLE', 'human acceptance is required but no confirmation channel is bound', 'set acceptance: auto or use outcome partial/abandoned')
          }
          const digest = digestOf(snapshot)
          const answer = await options.askAcceptance({
            agent: (exec as { agent?: unknown } | undefined)?.agent,
            signal: (exec as { signal?: AbortSignal } | undefined)?.signal,
            missionId: open.id,
            goal: open.goal,
            summary,
            digest,
            covered: snapshot.acceptance.length - missing.length,
            total: snapshot.acceptance.length,
          })
          if (answer.unavailable === true) {
            fail('ACCEPTANCE_UNAVAILABLE', 'the userQuestions service is unavailable; delivery cannot be confirmed', 'set acceptance: auto or use outcome partial/abandoned')
          }
          if (answer.cancelled === true) {
            fail('ACCEPTANCE_CANCELLED', 'the delivery confirmation was cancelled', 'retry mission_close delivered while the user is present, or use outcome partial/abandoned')
          }
          if (!answer.approved) {
            fail('ACCEPTANCE_REJECTED', 'the user did not accept the delivery', 'add what is missing, or close with outcome partial/abandoned and a summary')
          }
          const after = snapshotOf(await readStates(sessionId), await head(exec), now().toISOString(), policy())
          if (digestOf(after) !== digest) {
            fail('STATE_CHANGED', 'the card changed while waiting for the user', 'call mission_status and retry mission_close')
          }
          acceptedBy = 'user'
        }
      }

      // Freeze coverage at close time: a later HEAD move must not rewrite the history
      // row, and the archive row records the same numbers the close event carries.
      const closeCovered = snapshot.acceptance.filter((item) => item.covered).length
      const closeTotal = snapshot.acceptance.length

      await append(sessionId, {
        kind: 'mission/closed',
        missionId: open.id,
        outcome: outcome as MissionOutcome,
        ...summary === null ? {} : { summary },
        ...acceptedBy === undefined ? {} : { acceptedBy },
        covered: closeCovered,
        total: closeTotal,
      })
      // No reviewer may record a verdict for a mission that is already closed; drop
      // the pending mapping instead of leaving it to fail later with MISSION_CLOSED.
      if (open.review !== null) await clearReviewRequest(store, open.review.reviewerSessionId).catch(() => undefined)
      const next = await readStates(sessionId)
      const finalSnapshot = snapshotOf(next, currentHead, now().toISOString(), policy())
      try {
        const cwd = await cwdFrom(exec)
        await writeCard(store, {
          id: open.id,
          goal: open.goal,
          acceptance: open.acceptance,
          outcome: finalSnapshot.outcome,
          summary: finalSnapshot.summary,
          closedAt: finalSnapshot.updatedAt,
          cwd,
          sessionId,
          covered: closeCovered,
          total: closeTotal,
          resumedFrom: open.resumedFrom,
          plan: open.plan === null
            ? null
            : {
                steps: open.plan.steps.map((step) => ({ id: step.id, text: step.text })),
                basis: open.plan.basis,
              },
        }, formatMarkdown(finalSnapshot))
      } catch (error) {
        // Archiving is a convenience; the journal already holds the card.
        console.warn('[mission-deck] card archive failed:', error)
      }
      return encodeSnapshot(finalSnapshot)
      })
    },
  }

  return [start, plan, evidence, status, requestReview, verdict, close]
}
