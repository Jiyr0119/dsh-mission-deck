import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { MissionDeckService, missionSnapshotText } from '../src/host/remote'
import { parseSnapshot } from '../src/shared'

const dirs: string[] = []

async function tempStore(): Promise<MissionStore> {
  const dir = await mkdtemp(join(tmpdir(), 'mission-deck-remote-'))
  dirs.push(dir)
  return new MissionStore(dir)
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

/** Run one git command in `cwd` and return trimmed stdout. */
function git(cwd: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout: 5000, encoding: 'utf8' }, (error, stdout) => {
      if (error !== null) {
        reject(error)
        return
      }
      resolve(stdout.trim())
    })
  })
}

describe('mission panel read', () => {
  it('returns an empty snapshot for a session with no mission', async () => {
    const store = await tempStore()
    const snapshot = parseSnapshot(await missionSnapshotText(store, 's1', null))
    expect(snapshot?.empty).toBe(true)
  })

  it('refuses an empty session id instead of defaulting to another session', async () => {
    const store = await tempStore()
    await expect(missionSnapshotText(store, '   ', null)).rejects.toThrow(/sessionId is required/u)
  })

  it('reads the same card the tools write, including closed missions', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } })
    const open = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(open?.id).toBe('m-1')
    expect(open?.acceptance[0]?.covered).toBe(true)
    expect(open?.canClose).toBe(true)

    await store.append('s1', { v: 1, at: '2026-12-18T00:00:02.000Z', kind: 'mission/closed', missionId: 'm-1', outcome: 'delivered', summary: 'done' })
    const closed = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(closed?.closed).toBe(true)
    expect(closed?.outcome).toBe('delivered')
    expect(closed?.summary).toBe('done')
  })

  it('shows measured evidence without a tip as unverifiable instead of covered', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', acceptance: [1] } })
    const open = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(open?.acceptance[0]).toMatchObject({ covered: false, unverifiable: true, expired: false, selfOnly: false })
    expect(open?.evidence[0]).toMatchObject({ stale: false, unverifiable: true })
    expect(open?.counts.unverifiable).toBe(1)
    expect(open?.canClose).toBe(false)
  })

  it('shows sha-tipped evidence as unverifiable when HEAD is unknown', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } })
    const open = parseSnapshot(await missionSnapshotText(store, 's1', null))
    expect(open?.acceptance[0]).toMatchObject({ covered: false, unverifiable: true, expired: false, selfOnly: false })
    expect(open?.evidence[0]).toMatchObject({ stale: false, unverifiable: true })
    expect(open?.canClose).toBe(false)
  })

  it('passes the close policy through to canClose and never blocks on a plan', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } })
    const open = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(open?.acceptance[0]?.covered).toBe(true)
    expect(open?.canClose).toBe(true)
    const accepted = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa', { acceptance: 'user', review: 'off' }))
    expect(accepted?.canClose).toBe(false)
    const reviewed = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa', { acceptance: 'auto', review: 'required' }))
    expect(reviewed?.canClose).toBe(false)

    // A recorded plan does not change closeability.
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:02.000Z', kind: 'mission/plan', missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'x' }], basis: 'g', recorded: true })
    const recorded = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(recorded?.plan).toMatchObject({ planId: 1, status: 'recorded' })
    expect(recorded?.canClose).toBe(true)

    // An old journal's approved plan does not block close either.
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:03.000Z', kind: 'mission/plan', missionId: 'm-1', planId: 2, steps: [{ id: 's1', text: 'y' }], basis: 'g', recorded: false })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:04.000Z', kind: 'mission/plan-approved', missionId: 'm-1', planId: 2 })
    const legacy = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(legacy?.plan).toMatchObject({ planId: 2, status: 'approved' })
    expect(legacy?.canClose).toBe(true)
  })

  it('awaits an async cwd resolver before reading HEAD for the panel', async () => {
    const store = await tempStore()
    const dir = await mkdtemp(join(tmpdir(), 'mission-deck-remote-cwd-'))
    dirs.push(dir)
    await git(dir, ['init', '-q'])
    await git(dir, ['config', 'user.email', 'mission-deck@example.test'])
    await git(dir, ['config', 'user.name', 'Mission Deck Test'])
    await git(dir, ['config', 'commit.gpgsign', 'false'])
    await writeFile(join(dir, 'note.txt'), 'one\n')
    await git(dir, ['add', 'note.txt'])
    await git(dir, ['commit', '-q', '-m', 'init'])
    const repoHead = await git(dir, ['rev-parse', 'HEAD'])
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: repoHead, acceptance: [1] } })

    // If snapshot() did not await cwdOf, headOf would run against `[object Promise]`
    // and the evidence would fall back to unverifiable instead of covered.
    const ctx = new Context()
    const service = new MissionDeckService(ctx, store, { cwdOf: async () => dir })
    const snapshot = parseSnapshot(await service.snapshot('s1', new AbortController().signal))
    expect(snapshot?.acceptance[0]?.covered).toBe(true)
    expect(snapshot?.canClose).toBe(true)
  })
})
