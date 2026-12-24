import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readContextBudget, readSwarm, readTower, collectTeam } from '../src/host/adapters'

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
