import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { createTools, type AcceptanceQuestion, type MissionTool, type MissionToolsOptions } from '../src/host/tools'
import { parseSnapshot, type MissionSnapshot } from '../src/shared'
import { readCards } from '../src/host/archive'
import { readReviewRequest, writeReviewRequest } from '../src/host/review'

const dirs: string[] = []
let store: MissionStore
let head = 'aaaaaaa'
let clock = 0
let tools: MissionTool[]

const exec = { agent: { id: 'session-1' } }

function tool(name: string): MissionTool {
  const found = tools.find((candidate) => candidate.name === name)
  if (found === undefined) throw new Error(`missing tool ${name}`)
  return found
}

async function run(name: string, args: Record<string, unknown> = {}): Promise<MissionSnapshot> {
  const text = await tool(name).execute(args, exec)
  const snapshot = parseSnapshot(text)
  if (snapshot === null) throw new Error(`tool ${name} did not return a snapshot: ${text}`)
  return snapshot
}

beforeEach(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mission-deck-tools-'))
  dirs.push(dir)
  store = new MissionStore(dir)
  head = 'aaaaaaa'
  clock = 0
  tools = createTools(store, {}, {
    head: async () => head,
    now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
    // Tests run inside this git repository; a fake sha must not be rejected as a tip.
    verifyTip: async (tip) => tip,
  })
})

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('mission_start', () => {
  it('freezes the goal and acceptance criteria', async () => {
    const snapshot = await run('mission_start', {
      goal: '把搜索延迟降到 200ms 内',
      acceptance: ['p95 < 200ms', '47 个测试全绿'],
    })
    expect(snapshot.empty).toBeUndefined()
    expect(snapshot.goal).toBe('把搜索延迟降到 200ms 内')
    expect(snapshot.acceptance.map((item) => item.text)).toEqual(['p95 < 200ms', '47 个测试全绿'])
    expect(snapshot.acceptance.every((item) => !item.covered)).toBe(true)
    expect(snapshot.status).toBe('active')
  })

  it('refuses a second open mission in the same conversation', async () => {
    await run('mission_start', { goal: 'a', acceptance: ['x'] })
    await expect(tool('mission_start').execute({ goal: 'b', acceptance: ['y'] }, exec)).rejects.toThrow(/\[mission:MISSION_OPEN\].*already has open mission/u)
  })

  it('rejects an empty goal and an empty acceptance list', async () => {
    await expect(tool('mission_start').execute({ goal: '  ', acceptance: ['x'] }, exec)).rejects.toThrow(/goal/u)
    await expect(tool('mission_start').execute({ goal: 'g', acceptance: [] }, exec)).rejects.toThrow(/at least one/u)
  })

  it('refuses more criteria than the profile allows instead of dropping the extras', async () => {
    const many = Array.from({ length: 13 }, (_, index) => `item ${index + 1}`)
    await expect(tool('mission_start').execute({ goal: 'g', acceptance: many }, exec)).rejects.toThrow(/at most 12/u)
  })

  it('exposes resumeFrom through oneOf and allows goal + acceptance', () => {
    const params = tool('mission_start').parameters as {
      anyOf?: unknown
      oneOf?: {
        type?: unknown
        additionalProperties?: unknown
        required?: unknown
        properties?: Record<string, { type?: unknown, description?: unknown }>
      }[]
    }
    expect(params.anyOf).toBeUndefined()
    expect(params.oneOf).toHaveLength(2)
    const [goalBranch, resumeBranch] = params.oneOf ?? []
    expect(goalBranch?.type).toBe('object')
    expect(goalBranch?.additionalProperties).toBe(false)
    expect(goalBranch?.required).toEqual(['goal', 'acceptance'])
    expect(goalBranch?.properties?.goal?.type).toBe('string')
    expect(goalBranch?.properties?.acceptance?.type).toBe('array')
    expect(resumeBranch?.type).toBe('object')
    expect(resumeBranch?.additionalProperties).toBe(false)
    expect(resumeBranch?.required).toEqual(['resumeFrom'])
    expect(resumeBranch?.properties?.resumeFrom?.type).toBe('string')
    expect(String(resumeBranch?.properties?.resumeFrom?.description)).toMatch(/archived|last/u)
  })

  it('starts from resumeFrom alone when only resumeFrom is passed', async () => {
    await run('mission_start', { goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms', '测试全绿'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_1', acceptance: [1] })
    await run('mission_close', { outcome: 'partial', summary: '一条没做完' })
    const text = await tool('mission_start').execute({ resumeFrom: 'last' }, { agent: { id: 'session-resume-only' } })
    const snapshot = parseSnapshot(text)
    expect(snapshot?.resumedFrom).not.toBeNull()
    expect(snapshot?.goal).toBe('把搜索延迟降到 200ms 内')
    expect(snapshot?.acceptance.map((item) => item.text)).toEqual(['p95 < 200ms', '测试全绿'])
    expect(snapshot?.evidence).toHaveLength(0)
  })
})

describe('mission_evidence', () => {
  it('covers a criterion with measured evidence and leaves a note uncovered', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one', 'two'] })
    const afterTest = await run('mission_evidence', {
      kind: 'test',
      ref: 'node --test test/search.test.mjs',
      tip: 'aaaaaaa',
      acceptance: [1],
    })
    expect(afterTest.acceptance[0].covered).toBe(true)
    expect(afterTest.acceptance[1].covered).toBe(false)
    expect(afterTest.status).toBe('active')

    const afterNote = await run('mission_evidence', {
      kind: 'note',
      ref: 'README 已更新',
      note: '我改了 README',
      acceptance: [2],
    })
    expect(afterNote.acceptance[1].covered).toBe(false)
    expect(afterNote.acceptance[1].selfOnly).toBe(true)
    expect(afterNote.counts.self).toBe(1)
    expect(afterNote.status).toBe('active')
  })

  it('keeps the claimed acceptance ids on evidence rows in mission_evidence, mission_status and mission_close', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one', 'two'] })
    const recorded = await run('mission_evidence', {
      kind: 'test',
      ref: 'run_1',
      tip: 'aaaaaaa',
      acceptance: [1, 2],
    })
    expect(recorded.evidence[0]?.acceptance).toEqual([1, 2])

    // Evidence recorded without acceptance ids projects as an empty list.
    await run('mission_evidence', { kind: 'note', ref: 'claim', note: 'no criterion' })
    const status = await run('mission_status')
    expect(status.evidence.map((record) => record.acceptance)).toEqual([[1, 2], []])

    const closed = await run('mission_close', { outcome: 'delivered' })
    expect(closed.closed).toBe(true)
    expect(closed.evidence.map((record) => record.acceptance)).toEqual([[1, 2], []])
  })

  it('marks evidence stale when HEAD moves and withdraws its coverage', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_18', tip: 'aaaaaaa', acceptance: [1] })
    head = 'bbbbbbb'
    const snapshot = await run('mission_status')
    expect(snapshot.evidence[0].stale).toBe(true)
    expect(snapshot.evidence[0].unverifiable).toBe(false)
    expect(snapshot.acceptance[0].covered).toBe(false)
    expect(snapshot.acceptance[0].expired).toBe(true)
    expect(snapshot.acceptance[0].unverifiable).toBe(false)
    expect(snapshot.counts.stale).toBe(1)
    expect(snapshot.canClose).toBe(false)
  })

  it('reports delivered only when every criterion is covered by fresh measured evidence', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one', 'two'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] })
    await run('mission_evidence', { kind: 'file', ref: 'src/index.ts', tip: 'aaaaaaa', acceptance: [2] })
    const snapshot = await run('mission_status')
    expect(snapshot.status).toBe('delivered')
    expect(snapshot.counts.measured).toBe(2)
  })

  it('refuses a tip that is not a commit in the repository', async () => {
    const strict = createTools(store, {}, {
      head: async () => 'aaaaaaa',
      now: () => new Date(),
      verifyTip: async () => null,
    })
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const evidence = strict.find((candidate) => candidate.name === 'mission_evidence')
    await expect(evidence?.execute({ kind: 'test', ref: 'run_1', tip: 'not-a-commit' }, exec)).rejects.toThrow(/TIP_NOT_COMMIT/u)
  })

  it('rejects an acceptance id outside the frozen list', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await expect(tool('mission_evidence').execute({ kind: 'test', ref: 'x', acceptance: [9] }, exec)).rejects.toThrow(/outside/u)
  })

  it('refuses evidence without a mission', async () => {
    await expect(tool('mission_evidence').execute({ kind: 'test', ref: 'x' }, exec)).rejects.toThrow(/no mission/u)
  })

  it('binds measured evidence to the current HEAD when tip is omitted', async () => {
    const full = 'c'.repeat(40)
    head = full
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const snapshot = await run('mission_evidence', { kind: 'test', ref: 'run_auto', acceptance: [1] })
    expect(snapshot.evidence[0]?.tip).toBe(full)
    expect(snapshot.evidence[0]).toMatchObject({ self: false, stale: false, unverifiable: false })
    expect(snapshot.acceptance[0]).toMatchObject({ covered: true, unverifiable: false, expired: false, selfOnly: false })
    expect(snapshot.canClose).toBe(true)
    expect(snapshot.counts).toMatchObject({ measured: 1, unverifiable: 0 })
  })

  it('never covers measured evidence when HEAD is unknown', async () => {
    const noGit = createTools(store, {}, {
      head: async () => null,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
    })
    const e = { agent: { id: 'session-nogit' } }
    await noGit.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, e)
    const after = parseSnapshot(await noGit.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_1', acceptance: [1] }, e))
    expect(after?.evidence[0]).toMatchObject({ tip: null, stale: false, unverifiable: true })
    expect(after?.acceptance[0]).toMatchObject({ covered: false, expired: false, selfOnly: false, unverifiable: true })
    expect(after?.counts.unverifiable).toBe(1)
    expect(after?.canClose).toBe(false)
    expect(after?.status).toBe('active')
    await expect(noGit.find((t) => t.name === 'mission_close')!.execute({ outcome: 'delivered' }, e)).rejects.toThrow(/acceptance 1/u)
    const read = parseSnapshot(await noGit.find((t) => t.name === 'mission_status')!.execute({}, e))
    expect(read?.acceptance[0]?.unverifiable).toBe(true)
    expect(read?.canClose).toBe(false)
  })

  it('never covers a measured record whose tip is not a sha', async () => {
    const loose = createTools(store, {}, {
      head: async () => 'aaaaaaa',
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
    })
    const e = { agent: { id: 'session-nonsha' } }
    await loose.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, e)
    const after = parseSnapshot(await loose.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_1', tip: 'file-hash-abc', acceptance: [1] }, e))
    expect(after?.evidence[0]).toMatchObject({ tip: 'file-hash-abc', stale: false, unverifiable: true })
    expect(after?.acceptance[0]).toMatchObject({ covered: false, expired: false, selfOnly: false, unverifiable: true })
    expect(after?.counts.unverifiable).toBe(1)
    expect(after?.canClose).toBe(false)
  })

  it('marks a sha-tipped record unverifiable when HEAD is unknown', async () => {
    const noGit = createTools(store, {}, {
      head: async () => null,
      now: () => new Date(),
      verifyTip: async (tip) => tip,
    })
    const e = { agent: { id: 'session-nogit-tip' } }
    await noGit.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, e)
    const after = parseSnapshot(await noGit.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] }, e))
    expect(after?.evidence[0]).toMatchObject({ tip: 'aaaaaaa', stale: false, unverifiable: true })
    expect(after?.acceptance[0]).toMatchObject({ covered: false, expired: false, selfOnly: false, unverifiable: true })
  })

  it('keeps a note as a self-report with no fingerprint', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const after = await run('mission_evidence', { kind: 'note', ref: 'claim', note: 'done by hand', acceptance: [1] })
    expect(after.evidence[0]).toMatchObject({ tip: null, self: true, stale: false, unverifiable: false })
    expect(after.acceptance[0]).toMatchObject({ covered: false, selfOnly: true, expired: false, unverifiable: false })
    expect(after.counts.unverifiable).toBe(0)
  })

  it('ignores a tip on a note: a self-report never binds HEAD and never goes stale', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const after = await run('mission_evidence', { kind: 'note', ref: 'claim', tip: 'bbbbbbb', acceptance: [1] })
    expect(after.evidence[0]).toMatchObject({ tip: null, self: true, stale: false, unverifiable: false })
    expect(after.counts).toMatchObject({ evidence: 1, measured: 0, self: 1, stale: 0, unverifiable: 0 })
    expect(after.acceptance[0]).toMatchObject({ covered: false, selfOnly: true })
  })

  it('refuses a non-array acceptance argument instead of silently recording zero coverage', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await expect(tool('mission_evidence').execute({ kind: 'test', ref: 'run_1', acceptance: 1 }, exec)).rejects.toThrow(/\[mission:BAD_ARGUMENT\]/u)
    const status = await run('mission_status')
    expect(status.evidence).toHaveLength(0)
  })

  it('accepts file evidence with path:line and path:line:col suffixes and keeps the ref verbatim', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one', 'two'] })
    const line = await run('mission_evidence', { kind: 'file', ref: 'src/index.ts:10', tip: 'aaaaaaa', acceptance: [1] })
    expect(line.evidence[0]?.ref).toBe('src/index.ts:10')
    expect(line.acceptance[0]?.covered).toBe(true)
    const col = await run('mission_evidence', { kind: 'file', ref: 'src/index.ts:10:5', tip: 'aaaaaaa', acceptance: [2] })
    expect(col.evidence[1]?.ref).toBe('src/index.ts:10:5')
    expect(col.acceptance[1]?.covered).toBe(true)
    expect(col.status).toBe('delivered')
  })

  it('refuses file evidence that names a missing path or a directory', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await expect(tool('mission_evidence').execute({ kind: 'file', ref: 'src/definitely-missing.ts', acceptance: [1] }, exec)).rejects.toThrow(/\[mission:FILE_NOT_FOUND\].*next:/u)
    await expect(tool('mission_evidence').execute({ kind: 'file', ref: 'src', acceptance: [1] }, exec)).rejects.toThrow(/\[mission:FILE_NOT_FOUND\]/u)
    const status = await run('mission_status')
    expect(status.evidence).toHaveLength(0)
    expect(status.acceptance[0]?.covered).toBe(false)
  })

  it('resolves file evidence against the session working directory', async () => {
    const workdir = await mkdtemp(join(tmpdir(), 'mission-deck-cwd-'))
    dirs.push(workdir)
    await writeFile(join(workdir, 'receipt.txt'), 'ok')
    const scoped = createTools(store, {}, {
      head: async () => 'aaaaaaa',
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      cwd: async () => workdir,
    })
    const e = { agent: { id: 'session-cwd' } }
    await scoped.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, e)
    const evidence = scoped.find((t) => t.name === 'mission_evidence')!
    const ok = parseSnapshot(await evidence.execute({ kind: 'file', ref: 'receipt.txt', acceptance: [1] }, e))
    expect(ok?.evidence[0]?.ref).toBe('receipt.txt')
    expect(ok?.acceptance[0]?.covered).toBe(true)
    await expect(evidence.execute({ kind: 'file', ref: 'missing.txt', acceptance: [1] }, e)).rejects.toThrow(/\[mission:FILE_NOT_FOUND\]/u)
  })
})

describe('mission_status', () => {
  it('returns an empty snapshot when no mission exists', async () => {
    const snapshot = await run('mission_status')
    expect(snapshot.empty).toBe(true)
  })

  it('rebuilds from the journal, not from memory', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const fresh = createTools(store, {}, { head: async () => head, now: () => new Date() })
    const text = await fresh.find((candidate) => candidate.name === 'mission_status')?.execute({}, exec)
    const snapshot = parseSnapshot(String(text))
    expect(snapshot?.goal).toBe('g')
  })
})

describe('mission_close', () => {
  it('refuses delivered while a criterion lacks fresh measured evidence', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one', 'two'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] })
    await expect(tool('mission_close').execute({ outcome: 'delivered' }, exec)).rejects.toThrow(/acceptance 2/u)
  })

  it('accepts delivered when every criterion is covered, then opens the next mission', async () => {
    await run('mission_start', { goal: 'first', acceptance: ['one'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] })
    const closed = await run('mission_close', { outcome: 'delivered', summary: 'done in run_1' })
    expect(closed.closed).toBe(true)
    expect(closed.outcome).toBe('delivered')
    expect(closed.summary).toBe('done in run_1')

    const next = await run('mission_start', { goal: 'second', acceptance: ['two'] })
    expect(next.id).not.toBe(closed.id)
    expect(next.history.map((item) => item.id)).toEqual([closed.id])
    expect(next.history[0]?.outcome).toBe('delivered')
    expect(next.history[0]?.covered).toBe(1)
  })

  it('accepts partial and abandoned without coverage, and refuses evidence after close', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const closed = await run('mission_close', { outcome: 'abandoned', summary: 'superseded' })
    expect(closed.outcome).toBe('abandoned')
    await expect(tool('mission_evidence').execute({ kind: 'test', ref: 'x' }, exec)).rejects.toThrow(/closed/u)
  })

  it('refuses to close when nothing is open', async () => {
    await expect(tool('mission_close').execute({ outcome: 'partial' }, exec)).rejects.toThrow(/no open mission/u)
  })
})

describe('plan is a record only (v0.8)', () => {
  it('records a plan as recorded and never blocks evidence or close', async () => {
    await run('mission_start', { goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms'] })
    const planned = await run('mission_plan', {
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
      basis: '搜索延迟降到 200ms',
    })
    expect(planned.plan).toMatchObject({ planId: 1, status: 'recorded', basis: '搜索延迟降到 200ms' })
    expect(planned.plan?.steps).toEqual([{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }])
    expect(planned.canClose).toBe(false)

    const covered = await run('mission_evidence', { kind: 'test', ref: 'run_1', acceptance: [1] })
    expect(covered.acceptance[0]?.covered).toBe(true)
    expect(covered.canClose).toBe(true)
    const closed = await run('mission_close', { outcome: 'delivered', summary: 'done' })
    expect(closed.outcome).toBe('delivered')
  })

  it('still validates the basis and the step count', async () => {
    await run('mission_start', { goal: '把搜索延迟降到 200ms 内', acceptance: ['one'] })
    await expect(tool('mission_plan').execute({ steps: [{ id: 's1', text: '量基线' }], basis: '预算不够' }, exec)).rejects.toThrow(/BASIS_NOT_IN_GOAL/u)
    const tooMany = Array.from({ length: 13 }, (_, index) => ({ id: `s${index + 1}`, text: 'x' }))
    await expect(tool('mission_plan').execute({ steps: tooMany, basis: '搜索延迟' }, exec)).rejects.toThrow(/TOO_MANY_STEPS/u)
  })

  it('allows resubmission and replaces an old approved plan instead of locking it', async () => {
    const started = await run('mission_start', { goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms'] })
    // Legacy journal: /deck approve wrote plan-approved while a plan gate existed.
    await store.append('session-1', {
      v: 1, at: new Date().toISOString(), kind: 'mission/plan', missionId: started.id, planId: 1,
      steps: [{ id: 's1', text: 'v1' }], basis: '搜索延迟', recorded: false,
    })
    await store.append('session-1', { v: 1, at: new Date().toISOString(), kind: 'mission/plan-approved', missionId: started.id, planId: 1 })
    expect((await run('mission_status')).plan?.status).toBe('approved')

    const replaced = await run('mission_plan', { steps: [{ id: 's1', text: 'v2' }, { id: 's2', text: 'v3' }], basis: '搜索延迟降到 200ms' })
    expect(replaced.plan).toMatchObject({ planId: 2, status: 'recorded' })
    expect(replaced.plan?.steps).toEqual([{ id: 's1', text: 'v2' }, { id: 's2', text: 'v3' }])
    // The newest plan can also be replaced again; planId keeps increasing.
    const third = await run('mission_plan', { steps: [{ id: 's1', text: 'v4' }], basis: '搜索延迟' })
    expect(third.plan).toMatchObject({ planId: 3, status: 'recorded' })
  })

  it('never blocks close on an old approved plan', async () => {
    const started = await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await store.append('session-1', {
      v: 1, at: new Date().toISOString(), kind: 'mission/plan', missionId: started.id, planId: 1,
      steps: [{ id: 's1', text: 'do it' }], basis: 'g', recorded: false,
    })
    await store.append('session-1', { v: 1, at: new Date().toISOString(), kind: 'mission/plan-approved', missionId: started.id, planId: 1 })
    const covered = await run('mission_evidence', { kind: 'test', ref: 'run_1', acceptance: [1] })
    expect(covered.plan?.status).toBe('approved')
    expect(covered.canClose).toBe(true)
    const closed = await run('mission_close', { outcome: 'delivered' })
    expect(closed.outcome).toBe('delivered')
  })
})

describe('human acceptance (acceptance: user)', () => {
  function accepting(ask: MissionToolsOptions['askAcceptance']) {
    return createTools(store, { acceptance: 'user' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      askAcceptance: ask,
    })
  }

  async function coveredSession(tools3: MissionTool[], session = 'session-accept') {
    const exec3 = { agent: { id: session } }
    const start = tools3.find((t) => t.name === 'mission_start')!
    const evidence = tools3.find((t) => t.name === 'mission_evidence')!
    const close = tools3.find((t) => t.name === 'mission_close')!
    await start.execute({ goal: 'g', acceptance: ['one'] }, exec3)
    await evidence.execute({ kind: 'test', ref: 'run_1', tip: head, acceptance: [1] }, exec3)
    return { close, exec3 }
  }

  it('closes delivered only after the user selects the accept option', async () => {
    const asked: AcceptanceQuestion[] = []
    const tools3 = accepting(async (question) => { asked.push(question); return { approved: true } })
    const { close, exec3 } = await coveredSession(tools3)
    const snapshot = JSON.parse(await close.execute({ outcome: 'delivered', summary: 'done' }, exec3)) as { closed: boolean, acceptedBy: string | null, outcome: string }
    expect(snapshot.closed).toBe(true)
    expect(snapshot.acceptedBy).toBe('user')
    expect(asked).toHaveLength(1)
    expect(asked[0]?.missionId).toBeDefined()
    expect(asked[0]?.covered).toBe(1)
  })

  it('refuses delivered when the user rejects, cancels or no channel exists', async () => {
    const rejecting = accepting(async () => ({ approved: false }))
    const { close, exec3 } = await coveredSession(rejecting, 'session-reject')
    await expect(close.execute({ outcome: 'delivered' }, exec3)).rejects.toThrow(/ACCEPTANCE_REJECTED/u)

    const cancelling = accepting(async () => ({ approved: false, cancelled: true }))
    const covered2 = await coveredSession(cancelling, 'session-cancel')
    await expect(covered2.close.execute({ outcome: 'delivered' }, covered2.exec3)).rejects.toThrow(/ACCEPTANCE_CANCELLED/u)

    const unavailable = accepting(async () => ({ approved: false, unavailable: true }))
    const covered3 = await coveredSession(unavailable, 'session-unavailable')
    await expect(covered3.close.execute({ outcome: 'delivered' }, covered3.exec3)).rejects.toThrow(/ACCEPTANCE_UNAVAILABLE/u)

    const none = accepting(undefined)
    const covered4 = await coveredSession(none, 'session-none')
    await expect(covered4.close.execute({ outcome: 'delivered' }, covered4.exec3)).rejects.toThrow(/ACCEPTANCE_UNAVAILABLE/u)
  })

  it('does not ask the user for partial or abandoned closes', async () => {
    let asked = 0
    const tools3 = accepting(async () => { asked += 1; return { approved: true } })
    const exec3 = { agent: { id: 'session-partial' } }
    await tools3.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, exec3)
    const snapshot = JSON.parse(await tools3.find((t) => t.name === 'mission_close')!.execute({ outcome: 'partial', summary: 'half' }, exec3)) as { outcome: string, acceptedBy: string | null }
    expect(snapshot.outcome).toBe('partial')
    expect(snapshot.acceptedBy).toBeNull()
    expect(asked).toBe(0)
  })
})


describe('archive and resume', () => {
  it('archives on close and resumes into a new conversation with fresh evidence', async () => {
    await run('mission_start', { goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms', '测试全绿'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] })
    const closed = await run('mission_close', { outcome: 'partial', summary: '一条没做完' })
    expect(closed.closed).toBe(true)

    const cards = await readCards(store)
    expect(cards).toHaveLength(1)
    expect(cards[0]?.id).toBe(closed.id)
    expect(cards[0]?.outcome).toBe('partial')
    expect(cards[0]?.acceptance).toEqual(['p95 < 200ms', '测试全绿'])

    const text = await tool('mission_start').execute({ resumeFrom: 'last' }, { agent: { id: 'session-resume' } })
    const resumed = parseSnapshot(text)
    expect(resumed).not.toBeNull()
    expect(resumed?.id).not.toBe(closed.id)
    expect(resumed?.goal).toBe('把搜索延迟降到 200ms 内')
    expect(resumed?.acceptance.map((item) => item.text)).toEqual(['p95 < 200ms', '测试全绿'])
    expect(resumed?.resumedFrom).toBe(closed.id)
    expect(resumed?.evidence).toHaveLength(0)
  })

  it('refuses an unknown archive reference', async () => {
    await expect(run('mission_start', { resumeFrom: 'm-ghost' })).rejects.toThrow(/CARD_NOT_FOUND/u)
  })

  it('freezes coverage at close, archives the plan, and restores it on resume with evidence starting empty', async () => {
    await run('mission_start', { goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms', '测试全绿'] })
    await run('mission_plan', {
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
      basis: '搜索延迟降到 200ms',
    })
    await run('mission_evidence', { kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] })
    const closed = await run('mission_close', { outcome: 'partial', summary: '一条没做完' })
    expect(closed.plan).toMatchObject({ planId: 1, status: 'recorded' })

    // The close event and the archive row freeze the close-time coverage.
    const events = (await store.read('session-1')).events
    const closeEvent = events.find((event) => event.kind === 'mission/closed')
    expect(closeEvent).toMatchObject({ covered: 1, total: 2 })
    const cards = await readCards(store)
    expect(cards[0]).toMatchObject({ id: closed.id, covered: 1, total: 2 })
    expect(cards[0]?.plan).toEqual({
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
      basis: '搜索延迟降到 200ms',
    })

    // HEAD moves after close: a new mission's history row keeps the frozen 1/2.
    head = 'bbbbbbb'
    const next = await run('mission_start', { goal: 'next', acceptance: ['x'] })
    expect(next.history[0]).toMatchObject({ id: closed.id, covered: 1, total: 2 })

    // Resume in a fresh conversation: the plan comes back, evidence starts empty.
    const text = await tool('mission_start').execute({ resumeFrom: 'last' }, { agent: { id: 'session-resume-plan' } })
    const resumed = parseSnapshot(text)
    expect(resumed?.resumedFrom).toBe(closed.id)
    expect(resumed?.goal).toBe('把搜索延迟降到 200ms 内')
    expect(resumed?.plan).toMatchObject({
      planId: 1,
      status: 'recorded',
      basis: '搜索延迟降到 200ms',
    })
    expect(resumed?.plan?.steps).toEqual([{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }])
    expect(resumed?.evidence).toHaveLength(0)
    expect(resumed?.acceptance.every((item) => !item.covered)).toBe(true)
    expect(resumed?.history).toEqual([])
  })

  it('resumes a card that had no plan without inventing one', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const closed = await run('mission_close', { outcome: 'abandoned' })
    const text = await tool('mission_start').execute({ resumeFrom: closed.id }, { agent: { id: 'session-resume-noplan' } })
    const resumed = parseSnapshot(text)
    expect(resumed?.resumedFrom).toBe(closed.id)
    expect(resumed?.plan).toBeNull()
  })
})

describe('review gate (review: required)', () => {
  function reviewing() {
    return createTools(store, { review: 'required' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      startReview: async () => ({ reviewerSessionId: 'rev-1' }),
    })
  }

  async function prepare(tools4: MissionTool[], session: string) {
    const e = { agent: { id: session } }
    await tools4.find((t) => t.name === 'mission_start')!.execute({ goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms'] }, e)
    await tools4.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_1', tip: head, acceptance: [1] }, e)
    return {
      review: tools4.find((t) => t.name === 'mission_review')!,
      verdict: tools4.find((t) => t.name === 'mission_verdict')!,
      close: tools4.find((t) => t.name === 'mission_close')!,
      exec: e,
    }
  }

  it('requires a fresh pass verdict, refuses other sessions and bad basis', async () => {
    const tools4 = reviewing()
    const { review, verdict, close, exec } = await prepare(tools4, 'session-review')

    await expect(close.execute({ outcome: 'delivered' }, exec)).rejects.toThrow(/REVIEW_REQUIRED/u)

    const requested = JSON.parse(await review.execute({}, exec)) as { review: { status: string, reviewer: string } }
    expect(requested.review.status).toBe('requested')
    expect(requested.review.reviewer).toBe('rev-1')

    await expect(verdict.execute({ verdict: 'pass', basis: '搜索延迟' }, { agent: { id: 'intruder' } })).rejects.toThrow(/NO_REVIEW_REQUEST/u)
    await expect(verdict.execute({ verdict: 'pass', basis: '别的目标' }, { agent: { id: 'rev-1' } })).rejects.toThrow(/BASIS_NOT_IN_GOAL/u)
    const recorded = JSON.parse(await verdict.execute({ verdict: 'pass', basis: '搜索延迟降到 200ms 内' }, { agent: { id: 'rev-1' } })) as { ok: boolean, verdict: string }
    expect(recorded).toMatchObject({ ok: true, verdict: 'pass' })

    const status = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, exec)) as { review: { status: string, fresh: boolean } }
    expect(status.review).toMatchObject({ status: 'passed', fresh: true })

    const closed = JSON.parse(await close.execute({ outcome: 'delivered' }, exec)) as { outcome: string }
    expect(closed.outcome).toBe('delivered')
  })

  it('marks the verdict stale after new evidence and refuses an objection', async () => {
    const tools4 = reviewing()
    const { review, verdict, close, exec } = await prepare(tools4, 'session-object')
    await review.execute({}, exec)
    await verdict.execute({ verdict: 'object', basis: '搜索延迟降到 200ms 内', reason: '缺 p95 实测', fix: '补 p95 基准' }, { agent: { id: 'rev-1' } })
    await expect(close.execute({ outcome: 'delivered' }, exec)).rejects.toThrow(/REVIEW_OBJECTED/u)

    // new evidence changes the digest → a fresh review is required
    await tools4.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_2', tip: head, acceptance: [1] }, exec)
    const status = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, exec)) as { review: { status: string, fresh: boolean } }
    expect(status.review).toMatchObject({ status: 'objected', fresh: false })
    await expect(close.execute({ outcome: 'delivered' }, exec)).rejects.toThrow(/REVIEW_STALE/u)
  })

  it('refuses a review request while criteria are uncovered', async () => {
    const tools4 = reviewing()
    const e = { agent: { id: 'session-uncovered' } }
    await tools4.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, e)
    await expect(tools4.find((t) => t.name === 'mission_review')!.execute({}, e)).rejects.toThrow(/UNMET_ACCEPTANCE/u)
  })

  it('reports REVIEW_UNAVAILABLE when no reviewer channel is bound', async () => {
    const tools5 = createTools(store, { review: 'required' }, {
      head: async () => head,
      now: () => new Date(),
      verifyTip: async (tip) => tip,
    })
    const e = { agent: { id: 'session-noreview' } }
    await tools5.find((t) => t.name === 'mission_start')!.execute({ goal: 'g', acceptance: ['one'] }, e)
    await tools5.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_1', acceptance: [1] }, e)
    await expect(tools5.find((t) => t.name === 'mission_review')!.execute({}, e)).rejects.toThrow(/REVIEW_UNAVAILABLE/u)
  })

  it('clears the old mapping on a new review and refuses the superseded reviewer', async () => {
    const ids = ['rev-1', 'rev-2']
    let next = 0
    const tools4 = createTools(store, { review: 'required' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      startReview: async () => ({ reviewerSessionId: ids[next++]! }),
    })
    const e = { agent: { id: 'session-supersede' } }
    const { review, verdict, close } = await prepare(tools4, 'session-supersede')

    await review.execute({}, e)
    expect(await readReviewRequest(store, 'rev-1')).not.toBeNull()

    // New evidence changes the digest, so a fresh review round is required.
    await tools4.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_2', tip: head, acceptance: [1] }, e)
    const requested = JSON.parse(await review.execute({}, e)) as { id: string, review: { status: string, reviewer: string } }
    expect(requested.review).toMatchObject({ status: 'requested', reviewer: 'rev-2' })
    // Now that the new reviewer started, the old mapping has been cleared.
    expect(await readReviewRequest(store, 'rev-1')).toBeNull()
    await expect(verdict.execute({ verdict: 'pass', basis: '搜索延迟' }, { agent: { id: 'rev-1' } })).rejects.toThrow(/NO_REVIEW_REQUEST/u)

    // Even if the old reviewer's mapping is re-created for the active digest, the
    // journal names rev-2, so the superseded reviewer is still refused.
    const mapping = await readReviewRequest(store, 'rev-2')
    expect(mapping).not.toBeNull()
    await writeReviewRequest(store, 'rev-1', {
      coordinatorSessionId: 'session-supersede',
      missionId: requested.id,
      digest: mapping!.digest,
      requestedAt: new Date().toISOString(),
    })
    await expect(verdict.execute({ verdict: 'pass', basis: '搜索延迟' }, { agent: { id: 'rev-1' } })).rejects.toThrow(/NO_REVIEW_REQUEST/u)
    const pending = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, e)) as { review: { status: string, reviewer: string } }
    expect(pending.review).toMatchObject({ status: 'requested', reviewer: 'rev-2' })

    // The reviewer of the current round records the fresh pass.
    await verdict.execute({ verdict: 'pass', basis: '搜索延迟降到 200ms 内' }, { agent: { id: 'rev-2' } })
    const passed = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, e)) as { review: { status: string, fresh: boolean, reviewer: string } }
    expect(passed.review).toMatchObject({ status: 'passed', fresh: true, reviewer: 'rev-2' })
    const closed = JSON.parse(await close.execute({ outcome: 'delivered' }, e)) as { outcome: string }
    expect(closed.outcome).toBe('delivered')
  })

  it('does not let a late pass from the superseded reviewer replace the new round objection', async () => {
    const ids = ['rev-1', 'rev-2']
    let next = 0
    const tools4 = createTools(store, { review: 'required' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      startReview: async () => ({ reviewerSessionId: ids[next++]! }),
    })
    const e = { agent: { id: 'session-late-pass' } }
    const { review, verdict, close } = await prepare(tools4, 'session-late-pass')
    await review.execute({}, e)
    await tools4.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_2', tip: head, acceptance: [1] }, e)
    await review.execute({}, e)
    const waiting = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, e)) as { review: { status: string, reviewer: string } }
    expect(waiting.review).toMatchObject({ status: 'requested', reviewer: 'rev-2' })

    // The new reviewer objects; a late pass from the superseded reviewer must not land.
    await verdict.execute({ verdict: 'object', basis: '搜索延迟降到 200ms 内', reason: '缺 p95 实测', fix: '补 p95 基准' }, { agent: { id: 'rev-2' } })
    await expect(verdict.execute({ verdict: 'pass', basis: '搜索延迟降到 200ms 内' }, { agent: { id: 'rev-1' } })).rejects.toThrow(/NO_REVIEW_REQUEST/u)
    const status = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, e)) as { review: { status: string, fresh: boolean, reviewer: string } }
    expect(status.review).toMatchObject({ status: 'objected', fresh: true, reviewer: 'rev-2' })
    await expect(close.execute({ outcome: 'delivered' }, e)).rejects.toThrow(/REVIEW_OBJECTED/u)
  })

  it('keeps the old reviewer mapping usable when starting the next reviewer fails', async () => {
    let calls = 0
    const tools4 = createTools(store, { review: 'required' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      startReview: async () => {
        calls += 1
        return calls === 1 ? { reviewerSessionId: 'rev-1' } : null
      },
    })
    const e = { agent: { id: 'session-review-fail' } }
    const { review, verdict } = await prepare(tools4, 'session-review-fail')
    await review.execute({}, e)
    expect(await readReviewRequest(store, 'rev-1')).not.toBeNull()

    // A failed attempt to start another reviewer must not invalidate the first one.
    await expect(review.execute({}, e)).rejects.toThrow(/REVIEW_UNAVAILABLE/u)
    expect(await readReviewRequest(store, 'rev-1')).not.toBeNull()
    const recorded = JSON.parse(await verdict.execute({ verdict: 'pass', basis: '搜索延迟降到 200ms 内' }, { agent: { id: 'rev-1' } })) as { ok: boolean }
    expect(recorded.ok).toBe(true)
  })

  it('clears a pending reviewer mapping when the mission closes', async () => {
    const tools4 = reviewing()
    const { review, close } = await prepare(tools4, 'session-close-review')
    await review.execute({}, { agent: { id: 'session-close-review' } })
    expect(await readReviewRequest(store, 'rev-1')).not.toBeNull()
    await close.execute({ outcome: 'partial', summary: 'stopped' }, { agent: { id: 'session-close-review' } })
    expect(await readReviewRequest(store, 'rev-1')).toBeNull()
  })

  it('refuses a verdict whose mapping digest does not match the active request', async () => {
    const tools4 = reviewing()
    const { review, verdict, exec } = await prepare(tools4, 'session-stale-map')
    const requested = JSON.parse(await review.execute({}, exec)) as { id: string }
    await writeReviewRequest(store, 'rev-1', {
      coordinatorSessionId: 'session-stale-map',
      missionId: requested.id,
      digest: '0000000000000000',
      requestedAt: new Date().toISOString(),
    })
    await expect(verdict.execute({ verdict: 'pass', basis: '搜索延迟' }, { agent: { id: 'rev-1' } })).rejects.toThrow(/REVIEW_STALE/u)
    const status = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, exec)) as { review: { status: string } }
    expect(status.review.status).toBe('requested')
  })

  it('refuses a verdict whose digest went stale after the request', async () => {
    const tools4 = reviewing()
    const { review, verdict, exec } = await prepare(tools4, 'session-stale-verdict')
    await review.execute({}, exec)
    await tools4.find((t) => t.name === 'mission_evidence')!.execute({ kind: 'test', ref: 'run_2', tip: head, acceptance: [1] }, exec)
    await expect(verdict.execute({ verdict: 'pass', basis: '搜索延迟' }, { agent: { id: 'rev-1' } })).rejects.toThrow(/REVIEW_STALE/u)
    const status = JSON.parse(await tools4.find((t) => t.name === 'mission_status')!.execute({}, exec)) as { review: { status: string, fresh: boolean } }
    expect(status.review).toMatchObject({ status: 'requested', fresh: false })
  })
})

describe('canClose mirrors the close gates', () => {
  it('is true with the default policy once every criterion is covered and the mission is open', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    const open = await run('mission_evidence', { kind: 'test', ref: 'run_1', acceptance: [1] })
    expect(open.acceptance[0]?.covered).toBe(true)
    expect(open.canClose).toBe(true)
    const closed = await run('mission_close', { outcome: 'delivered' })
    expect(closed.outcome).toBe('delivered')
    expect(closed.canClose).toBe(false)
  })

  it('is true with a recorded plan or an old approved plan, and close agrees', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await run('mission_plan', { steps: [{ id: 's1', text: 'do it' }], basis: 'g' })
    const snap = await run('mission_evidence', { kind: 'test', ref: 'run_1', acceptance: [1] })
    expect(snap.plan?.status).toBe('recorded')
    expect(snap.canClose).toBe(true)
    const closed = await run('mission_close', { outcome: 'delivered' })
    expect(closed.outcome).toBe('delivered')
    expect(closed.canClose).toBe(false)

    // Legacy journal: a pending plan approved by /deck approve still leaves close open.
    const legacy = createTools(store, {}, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
    })
    const e = { agent: { id: 'session-legacy-canclose' } }
    const t = (name: string) => legacy.find((candidate) => candidate.name === name)!
    const started = parseSnapshot(await t('mission_start').execute({ goal: 'g', acceptance: ['one'] }, e))
    await store.append('session-legacy-canclose', {
      v: 1, at: new Date().toISOString(), kind: 'mission/plan', missionId: started!.id, planId: 1,
      steps: [{ id: 's1', text: 'do it' }], basis: 'g', recorded: false,
    })
    await store.append('session-legacy-canclose', { v: 1, at: new Date().toISOString(), kind: 'mission/plan-approved', missionId: started!.id, planId: 1 })
    const legacySnap = parseSnapshot(await t('mission_evidence').execute({ kind: 'test', ref: 'run_1', acceptance: [1] }, e))
    expect(legacySnap?.plan?.status).toBe('approved')
    expect(legacySnap?.canClose).toBe(true)
    const legacyClosed = parseSnapshot(await t('mission_close').execute({ outcome: 'delivered' }, e))
    expect(legacyClosed?.outcome).toBe('delivered')
    expect(legacyClosed?.canClose).toBe(false)
  })

  it('is false under review: required until a fresh pass verdict exists, and close agrees', async () => {
    const ids = ['rev-1', 'rev-2']
    let next = 0
    const revTools = createTools(store, { review: 'required' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      startReview: async () => ({ reviewerSessionId: ids[next++]! }),
    })
    const e = { agent: { id: 'session-review-canclose' } }
    const t = (name: string) => revTools.find((candidate) => candidate.name === name)!
    await t('mission_start').execute({ goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms'] }, e)
    await t('mission_evidence').execute({ kind: 'test', ref: 'run_1', acceptance: [1] }, e)
    let snap = parseSnapshot(await t('mission_status').execute({}, e))
    expect(snap?.acceptance[0]?.covered).toBe(true)
    expect(snap?.canClose).toBe(false)
    await expect(t('mission_close').execute({ outcome: 'delivered' }, e)).rejects.toThrow(/REVIEW_REQUIRED/u)

    await t('mission_review').execute({}, e)
    snap = parseSnapshot(await t('mission_status').execute({}, e))
    expect(snap?.review?.status).toBe('requested')
    expect(snap?.canClose).toBe(false)

    await t('mission_verdict').execute({ verdict: 'object', basis: '搜索延迟', reason: '缺 p95 实测', fix: '补 p95 基准' }, { agent: { id: 'rev-1' } })
    snap = parseSnapshot(await t('mission_status').execute({}, e))
    expect(snap?.review).toMatchObject({ status: 'objected', fresh: true })
    expect(snap?.canClose).toBe(false)
    await expect(t('mission_close').execute({ outcome: 'delivered' }, e)).rejects.toThrow(/REVIEW_OBJECTED/u)

    await t('mission_review').execute({}, e)
    await t('mission_verdict').execute({ verdict: 'pass', basis: '搜索延迟降到 200ms 内' }, { agent: { id: 'rev-2' } })
    snap = parseSnapshot(await t('mission_status').execute({}, e))
    expect(snap?.review).toMatchObject({ status: 'passed', fresh: true, reviewer: 'rev-2' })
    expect(snap?.canClose).toBe(true)
    const closed = parseSnapshot(await t('mission_close').execute({ outcome: 'delivered', summary: 'done' }, e))
    expect(closed?.outcome).toBe('delivered')
    expect(closed?.canClose).toBe(false)
  })

  it('is false under acceptance: user even when covered, and close still asks the user', async () => {
    let asked = 0
    const accTools = createTools(store, { acceptance: 'user' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      askAcceptance: async () => { asked += 1; return { approved: true } },
    })
    const e = { agent: { id: 'session-accept-canclose' } }
    const t = (name: string) => accTools.find((candidate) => candidate.name === name)!
    await t('mission_start').execute({ goal: 'g', acceptance: ['one'] }, e)
    const snap = parseSnapshot(await t('mission_evidence').execute({ kind: 'test', ref: 'run_1', acceptance: [1] }, e))
    expect(snap?.acceptance[0]?.covered).toBe(true)
    expect(snap?.canClose).toBe(false)
    const closed = parseSnapshot(await t('mission_close').execute({ outcome: 'delivered' }, e))
    expect(closed?.outcome).toBe('delivered')
    expect(closed?.acceptedBy).toBe('user')
    expect(closed?.canClose).toBe(false)
    expect(asked).toBe(1)
  })
})
