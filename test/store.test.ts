import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionStore, journalStem } from '../src/host/store'

const dirs: string[] = []

async function tempStore(): Promise<MissionStore> {
  const dir = await mkdtemp(join(tmpdir(), 'mission-deck-store-'))
  dirs.push(dir)
  return new MissionStore(dir)
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('journal stem', () => {
  it('keeps safe ids and neutralizes path characters', () => {
    expect(journalStem('abc-123_X.Y')).toMatch(/^abc-123_X\.Y-[0-9a-f]{12}$/u)
    expect(journalStem('../../etc/passwd')).toMatch(/^\.\._\.\._etc_passwd-[0-9a-f]{12}$/u)
    expect(journalStem('')).toMatch(/^anonymous-[0-9a-f]{12}$/u)
  })

  it('keeps ids that sanitize to the same prefix on separate files', () => {
    expect(journalStem('a/b')).not.toBe(journalStem('a_b'))
    expect(journalStem('x'.repeat(200))).not.toBe(journalStem('x'.repeat(201)))
  })
})

describe('MissionStore', () => {
  it('appends and replays events in write order', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['a'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:01.000Z', kind: 'mission/evidence', evidence: { id: 'e-1' } })
    const read = await store.read('s1')
    expect(read.corrupt).toBe(0)
    expect(read.events.map((event) => event.kind)).toEqual(['mission/started', 'mission/evidence'])
  })

  it('creates the journal 0600 and the directory 0700', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started' })
    const file = await stat(store.fileFor('s1'))
    const dir = await stat(store.dir)
    expect(file.mode & 0o777).toBe(0o600)
    expect(dir.mode & 0o777).toBe(0o700)
  })

  it('skips corrupt lines instead of failing the read', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started' })
    const { appendFile } = await import('node:fs/promises')
    await appendFile(store.fileFor('s1'), 'not json\n{"v":2,"at":"x","kind":"mission/started"}\n')
    const read = await store.read('s1')
    expect(read.events).toHaveLength(1)
    expect(read.corrupt).toBe(2)
  })

  it('returns an empty journal for a missing file', async () => {
    const store = await tempStore()
    await expect(store.read('nobody')).resolves.toEqual({ events: [], corrupt: 0 })
    await expect(readFile(store.fileFor('nobody'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
