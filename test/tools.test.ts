import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { createTools, type AcceptanceQuestion, type MissionTool, type MissionToolsOptions } from '../src/host/tools'
import { parseSnapshot, type MissionSnapshot } from '../src/shared'
import { readCards } from '../src/host/archive'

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

  it('marks evidence stale when HEAD moves and withdraws its coverage', async () => {
    await run('mission_start', { goal: 'g', acceptance: ['one'] })
    await run('mission_evidence', { kind: 'test', ref: 'run_18', tip: 'aaaaaaa', acceptance: [1] })
    head = 'bbbbbbb'
    const snapshot = await run('mission_status')
    expect(snapshot.evidence[0].stale).toBe(true)
    expect(snapshot.acceptance[0].covered).toBe(false)
    expect(snapshot.counts.stale).toBe(1)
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

describe('plan gate (gate: user)', () => {
  function gated(options: Record<string, unknown> = {}) {
    return createTools(store, { gate: 'user' }, {
      head: async () => head,
      now: () => new Date(Date.UTC(2026, 11, 18, 0, 0, clock++)),
      verifyTip: async (tip) => tip,
      ...options,
    })
  }
  function callGated(tool: MissionTool, args: Record<string, unknown>) {
    return tool.execute(args, exec)
  }

  it('blocks evidence until the plan is approved and locks an approved plan', async () => {
    const tools2 = gated()
    const start = tools2.find((t) => t.name === 'mission_start')!
    const plan = tools2.find((t) => t.name === 'mission_plan')!
    const evidence = tools2.find((t) => t.name === 'mission_evidence')!
    const status = tools2.find((t) => t.name === 'mission_status')!

    const started = JSON.parse(await callGated(start, { goal: '把搜索延迟降到 200ms 内', acceptance: ['p95 < 200ms'] })) as { id: string }
    await expect(callGated(evidence, { kind: 'test', ref: 'run_1' })).rejects.toThrow(/PLAN_NOT_APPROVED/u)

    await expect(callGated(plan, { steps: [{ id: 's1', text: '量基线' }], basis: '预算不够' })).rejects.toThrow(/BASIS_NOT_IN_GOAL/u)

    const pending = JSON.parse(await callGated(plan, {
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
      basis: '搜索延迟降到 200ms',
    })) as { plan: { planId: number, status: string, steps: unknown[] } }
    expect(pending.plan.planId).toBe(1)
    expect(pending.plan.status).toBe('pending')
    expect(pending.plan.steps).toHaveLength(2)

    await callGated(evidence, { kind: 'test', ref: 'run_1' }).catch((error: Error) => expect(error.message).toMatch(/PLAN_NOT_APPROVED/u))

    // the user approves through /deck approve (same journal event)
    await store.append('session-1', {
      v: 1, at: new Date().toISOString(), kind: 'mission/plan-approved', missionId: started.id, planId: 1,
    })
    const approved = JSON.parse(await callGated(status, {})) as { plan: { status: string } }
    expect(approved.plan.status).toBe('approved')

    await expect(callGated(plan, { steps: [{ id: 's1', text: '再来' }], basis: '搜索延迟' })).rejects.toThrow(/PLAN_LOCKED/u)
    const ok = await callGated(evidence, { kind: 'test', ref: 'run_1', acceptance: [1] })
    expect(JSON.parse(ok).acceptance[0].covered).toBe(true)
  })

  it('records a plan without approval when the gate is off', async () => {
    await store.append('session-plain', { v: 1, at: new Date().toISOString(), kind: 'mission/started', missionId: 'm-plain', goal: 'plain goal', acceptance: ['one'] })
    const plain = createTools(store, {}, { head: async () => head, now: () => new Date(), verifyTip: async (tip) => tip })
    const plainExec = { agent: { id: 'session-plain' } }
    const plan = plain.find((t) => t.name === 'mission_plan')!
    const planOut = JSON.parse(await plan.execute({ steps: [{ id: 's1', text: 'do it' }], basis: 'plain goal' }, plainExec)) as { plan: { status: string, planId: number } }
    expect(planOut.plan.status).toBe('recorded')
    expect(planOut.plan.planId).toBe(1)
    const evidence = plain.find((t) => t.name === 'mission_evidence')!
    const evOut = JSON.parse(await evidence.execute({ kind: 'test', ref: 'run_1', acceptance: [1] }, plainExec)) as { acceptance: { covered: boolean }[] }
    expect(evOut.acceptance[0].covered).toBe(true)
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
})
