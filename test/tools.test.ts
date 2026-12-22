import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { createTools, type MissionTool } from '../src/host/tools'
import { parseSnapshot, type MissionSnapshot } from '../src/shared'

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
