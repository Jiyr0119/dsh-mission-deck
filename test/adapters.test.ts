import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readContextBudget, readSubagents, readSwarm, readTower, collectTeam } from '../src/host/adapters'
import { parseTeamView } from '../src/shared'

const dirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'mission-deck-adapters-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('swarm adapter', () => {
  it('reads the board for the calling session only', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'sess-1.json'), JSON.stringify({
      v: 1,
      savedAt: '2026-12-22T00:00:00.000Z',
      swarm: {
        title: '延迟排查',
        closed: false,
        mode: 'work',
        members: [{ name: 'bench', role: 'worker', state: 'running' }, { name: 'auditor', role: 'auditor', state: 'waiting' }],
        posts: [
          { seq: 1, from: 'lead', text: 'start', at: '2026-12-22T00:00:01.000Z' },
          { seq: 2, from: 'bench', text: 'p95 164ms', at: '2026-12-22T00:00:02.000Z' },
        ],
      },
    }))
    const view = await readSwarm('sess-1', dir)
    expect(view?.title).toBe('延迟排查')
    expect(view?.closed).toBe(false)
    expect(view?.members.map((m) => m.name)).toEqual(['bench', 'auditor'])
    expect(view?.latest?.from).toBe('bench')
    expect(view?.postCount).toBe(2)

    expect(await readSwarm('sess-2', dir)).toBeNull()
  })

  it('sanitizes the same way and degrades on wrong schema or bad json', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a_b.json'), JSON.stringify({ v: 2, swarm: {} }))
    await writeFile(join(dir, 'bad.json'), 'not json')
    expect(await readSwarm('a/b', dir)).toBeNull()
    expect(await readSwarm('bad', dir)).toBeNull()
  })
})

describe('tower adapter', () => {
  it('reads missions and the latest review from state.json', async () => {
    const dir = await tempDir()
    await mkdir(join(dir, 'dsh-tower'), { recursive: true })
    await writeFile(join(dir, 'dsh-tower', 'state.json'), JSON.stringify({
      schemaVersion: 5,
      missions: [
        {
          id: 'm-1', title: 'fix merge', kind: 'build', status: 'active', updatedAt: '2026-12-22T01:00:00.000Z',
          tasks: [{ text: 'a', status: 'done' }, { text: 'b', status: 'open' }],
        },
        {
          id: 'm-2', title: 'older', kind: 'survey', status: 'completed', updatedAt: '2026-12-21T01:00:00.000Z',
          tasks: [],
        },
      ],
      reviews: [
        { missionId: 'm-1', round: 1, status: 'p1-2items', mergeVerdict: 'hold' },
        { missionId: 'm-1', round: 2, status: 'clean', mergeVerdict: 'merge' },
      ],
    }))
    const view = await readTower(dir, async () => '.')
    expect(view?.missions.map((m) => m.id)).toEqual(['m-1', 'm-2'])
    expect(view?.missions[0]).toMatchObject({ openTasks: 1, totalTasks: 2, kind: 'build', status: 'active' })
    expect(view?.missions[0]?.review).toEqual({ status: 'clean', verdict: 'merge', round: 2 })
    expect(view?.missions[1]?.review).toBeNull()
  })

  it('returns null without a repo, without the directory, or with another schema', async () => {
    const dir = await tempDir()
    expect(await readTower(dir, async () => null)).toBeNull()
    expect(await readTower(dir, async () => '.')).toBeNull()
    await mkdir(join(dir, 'dsh-tower'), { recursive: true })
    await writeFile(join(dir, 'dsh-tower', 'state.json'), JSON.stringify({ schemaVersion: 4, missions: [] }))
    expect(await readTower(dir, async () => '.')).toBeNull()
  })
})

describe('context budget', () => {
  const sessions = { get: (id: string) => id === 's1' ? { id } : undefined }
  const projections = {
    getProjections: () => ({ values: { contextTimeline: { contextWindow: 200000, current: { total: 80000 }, last: { prompt: 70000, total: 76000 } } } }),
  }

  it('computes used tokens and a percentage', () => {
    expect(readContextBudget(sessions, projections, 's1')).toEqual({ used: 74000, window: 200000, pct: 37 })
  })

  it('returns null for a cold session, missing services or a missing window', () => {
    expect(readContextBudget(sessions, projections, 'cold')).toBeNull()
    expect(readContextBudget(undefined, projections, 's1')).toBeNull()
    expect(readContextBudget(sessions, { getProjections: () => ({ values: {} }) }, 's1')).toBeNull()
  })

  it('falls back to the token-meter contextPressure projection, preferring projectedTokens', () => {
    const withPressure = {
      getProjections: () => ({
        values: { contextPressure: { pressureTokens: 60000, projectedTokens: 64000, contextWindow: 200000 } },
      }),
    }
    expect(readContextBudget(sessions, withPressure, 's1')).toEqual({ used: 64000, window: 200000, pct: 32 })

    const pressureOnly = {
      getProjections: () => ({
        values: { contextPressure: { pressureTokens: 50000, contextWindow: 200000 } },
      }),
    }
    expect(readContextBudget(sessions, pressureOnly, 's1')).toEqual({ used: 50000, window: 200000, pct: 25 })
  })

  it('uses the tokenMeter service when projections have no budget', () => {
    const meter = { contextPressure: () => ({ pressureTokens: 40000, contextWindow: 160000 }) }
    expect(readContextBudget(sessions, { getProjections: () => ({ values: {} }) }, 's1', meter))
      .toEqual({ used: 40000, window: 160000, pct: 25 })
    // A cold session is never handed to tokenMeter.
    let calls = 0
    expect(readContextBudget(sessions, { getProjections: () => ({ values: {} }) }, 'cold', {
      contextPressure: () => { calls += 1; return { pressureTokens: 1, contextWindow: 2 } },
    })).toBeNull()
    expect(calls).toBe(0)
  })
})

describe('subagent adapter', () => {
  const signal = new AbortController().signal

  it('maps child rows only, keeps labels and bounds the list', async () => {
    const calls: Array<{ id: string, signal: AbortSignal | undefined }> = []
    const service = {
      listDescendants: async (id: string, passed?: AbortSignal) => {
        calls.push({ id, signal: passed })
        return [
          { kind: 'child', id: 'c1', mode: 'one-shot', label: '编写接入指南', activity: 'running', depth: 1, parentId: 's1', path: 'writer' },
          { kind: 'diagnostic', id: 'bad', reason: 'corrupt', depth: 1, parentId: 's1' },
          { kind: 'child', id: 'c2', mode: 'continuable', name: 'reviewer', activity: 'inactive', depth: 2, parentId: 'c1' },
        ]
      },
    }
    const items = await readSubagents(service, 's1', signal)
    expect(calls).toEqual([{ id: 's1', signal }])
    expect(items).toEqual([
      { id: 'c1', label: '编写接入指南', mode: 'one-shot', activity: 'running', depth: 1, parentId: 's1', path: 'writer' },
      { id: 'c2', label: 'reviewer', mode: 'continuable', activity: 'inactive', depth: 2, parentId: 'c1', path: null },
    ])

    const many = { listDescendants: async () => Array.from({ length: 35 }, (_, i) => ({ kind: 'child', id: `c${i}`, mode: 'one-shot', activity: 'inactive', depth: 1, parentId: 's1' })) }
    expect((await readSubagents(many, 's1'))?.length).toBe(30)
  })

  it('degrades to null without a service or on errors', async () => {
    expect(await readSubagents(undefined, 's1')).toBeNull()
    expect(await readSubagents({ listDescendants: async () => { throw new Error('SUBAGENT_CONTROL_QUERY_UNAVAILABLE') } }, 's1')).toBeNull()
    expect(await readSubagents({ listDescendants: async () => [] }, '')).toBeNull()
  })
})

describe('collectTeam', () => {
  it('keeps adapters independent and returns nulls when nothing is found', async () => {
    const view = await collectTeam('s1', { cwdOf: () => '/nonexistent', towerReader: async () => null })
    expect(view.v).toBe(1)
    expect(view.swarm).toBeNull()
    expect(view.tower).toBeNull()
    expect(view.context).toBeNull()
    expect(typeof view.readAt).toBe('string')
  })

  it('passes a synchronously resolved cwd to the tower reader', async () => {
    const seen: string[] = []
    const view = await collectTeam('s1', {
      cwdOf: () => '/sync/dir',
      towerReader: async (cwd) => {
        seen.push(cwd)
        return null
      },
    })
    expect(seen).toEqual(['/sync/dir'])
    expect(view.tower).toBeNull()
  })

  it('includes subagents in the team view and degrades when the reader is absent', async () => {
    const view = await collectTeam('s1', {
      cwdOf: () => '/nonexistent',
      towerReader: async () => null,
      subagentsOf: async () => [{ id: 'c1', label: 'agent', mode: 'one-shot', activity: 'running', depth: 1, parentId: 's1', path: null }],
    })
    expect(view.subagents?.map((item) => item.id)).toEqual(['c1'])
    const missing = await collectTeam('s1', { cwdOf: () => '/nonexistent', towerReader: async () => null })
    expect(missing.subagents).toBeNull()
  })

  it('awaits a cold context observation when contextOf is async', async () => {
    const view = await collectTeam('s1', {
      cwdOf: () => '/nonexistent',
      towerReader: async () => null,
      contextOf: async () => ({ used: 103500, window: 1000000, pct: 10 }),
    })
    expect(view.context).toEqual({ used: 103500, window: 1000000, pct: 10 })
  })

  it('parses old team JSON without subagents and rejects malformed entries', () => {
    expect(parseTeamView(JSON.stringify({ v: 1, readAt: '', swarm: null, tower: null, context: null }))?.subagents).toBeNull()
    const parsed = parseTeamView(JSON.stringify({
      v: 1,
      subagents: [
        { id: 'c1', label: 'ok', mode: 'one-shot', activity: 'running', depth: 1, parentId: 's1' },
        { id: 'c2', label: 'bad activity', activity: 'sleeping' },
      ],
    }))
    expect(parsed?.subagents).toEqual([
      { id: 'c1', label: 'ok', mode: 'one-shot', activity: 'running', depth: 1, parentId: 's1', path: null },
    ])
  })

  it('awaits an asynchronously resolved cwd before reading tower state', async () => {
    const seen: string[] = []
    const view = await collectTeam('s1', {
      cwdOf: async () => '/async/dir',
      towerReader: async (cwd) => {
        seen.push(cwd)
        return { missions: [] }
      },
    })
    expect(seen).toEqual(['/async/dir'])
    expect(view.tower).toEqual({ missions: [] })
  })

  it('falls back to the Host cwd when cwdOf resolves null', async () => {
    const seen: string[] = []
    await collectTeam('s1', {
      cwdOf: async () => null,
      towerReader: async (cwd) => {
        seen.push(cwd)
        return null
      },
    })
    expect(seen).toEqual([process.cwd()])
  })
})
