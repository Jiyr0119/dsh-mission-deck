import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { missionSnapshotText } from '../src/host/remote'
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

  it('passes the close policy through to canClose', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } })
    const open = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa'))
    expect(open?.acceptance[0]?.covered).toBe(true)
    expect(open?.canClose).toBe(true)
    const gated = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa', { gate: 'user', acceptance: 'auto', review: 'off' }))
    expect(gated?.canClose).toBe(false)
    const accepted = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa', { gate: 'off', acceptance: 'user', review: 'off' }))
    expect(accepted?.canClose).toBe(false)
    const reviewed = parseSnapshot(await missionSnapshotText(store, 's1', 'aaaaaaa', { gate: 'off', acceptance: 'auto', review: 'required' }))
    expect(reviewed?.canClose).toBe(false)
  })
})
