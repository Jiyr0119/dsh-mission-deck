import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { digestOfFields, isStale, replayAll, snapshotOf, summaryOf } from '../src/host/mission'
import { missionSnapshotText } from '../src/host/remote'
import { MissionStore, type JournalEvent } from '../src/host/store'
import { formatCard, formatMarkdown, parseSnapshot } from '../src/shared'

function ev(kind: string, at: string, rest: Record<string, unknown>): JournalEvent {
  return { v: 1, at, kind, ...rest } as JournalEvent
}

const START = ev('mission/started', '2026-12-18T00:00:00.000Z', { missionId: 'm-1', goal: 'g', acceptance: ['a', 'b'] })

describe('stale detection', () => {
  it('matches a full HEAD against a short tip and the other way round', () => {
    expect(isStale('abc1234', 'abc1234ffffffffffffffffffffffffffffffff')).toBe(false)
    expect(isStale('abc1234ffffffffffffffffffffffffffffffff', 'abc1234')).toBe(false)
    expect(isStale('abc1234ffffffffffffffffffffffffffffffff', 'abc1234')).toBe(false)
    expect(isStale('abc1234', 'abc1234')).toBe(false)
  })

  it('goes stale on a different sha and ignores non-sha tips', () => {
    expect(isStale('abc1234', 'deadbee')).toBe(true)
    expect(isStale('not-a-sha', 'deadbee')).toBe(false)
    expect(isStale(null, 'deadbee')).toBe(false)
    expect(isStale('abc1234', null)).toBe(false)
  })
})

describe('replay guards', () => {
  it('attaches a v0.1 event without missionId to the open mission', () => {
    const events = [START, ev('mission/evidence', '2026-12-18T00:00:01.000Z', { evidence: { id: 'e-1', kind: 'test', ref: 'run_1', acceptance: [1] } })]
    const [state] = replayAll(events)
    expect(state?.evidence).toHaveLength(1)
    expect(state?.evidence[0]?.ref).toBe('run_1')
  })

  it('drops a named event whose mission does not exist', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-ghost', evidence: { kind: 'test', ref: 'x', acceptance: [1] } }),
      ev('mission/closed', '2026-12-18T00:00:02.000Z', { missionId: 'm-ghost', outcome: 'partial' }),
    ]
    const states = replayAll(events)
    expect(states).toHaveLength(1)
    expect(states[0]?.evidence).toHaveLength(0)
    expect(states[0]?.closed).toBe(false)
  })

  it('ignores evidence after close and keeps the first close outcome', () => {
    const events = [
      START,
      ev('mission/closed', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', outcome: 'partial', summary: 'first' }),
      ev('mission/closed', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', outcome: 'abandoned', summary: 'second' }),
      ev('mission/evidence', '2026-12-18T00:00:03.000Z', { missionId: 'm-1', evidence: { kind: 'test', ref: 'late', acceptance: [1] } }),
    ]
    const [state] = replayAll(events)
    expect(state?.outcome).toBe('partial')
    expect(state?.summary).toBe('first')
    expect(state?.evidence).toHaveLength(0)
  })
})

describe('card fields', () => {
  it('shows expired (not self-report) when measured evidence is stale', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'bbbbbbb', '2026-12-18T00:00:02.000Z')
    expect(snapshot.acceptance[0]?.covered).toBe(false)
    expect(snapshot.acceptance[0]?.expired).toBe(true)
    expect(snapshot.acceptance[0]?.unverifiable).toBe(false)
    expect(snapshot.acceptance[0]?.selfOnly).toBe(false)
    expect(snapshot.evidence[0]?.unverifiable).toBe(false)
    expect(snapshot.counts.stale).toBe(1)
    expect(snapshot.counts.unverifiable).toBe(0)
    expect(snapshot.canClose).toBe(false)
    expect(snapshot.uncovered).toContain(1)
  })

  it('treats measured evidence without a tip as unverifiable and never covered', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'aaaaaaa', '2026-12-18T00:00:02.000Z')
    expect(snapshot.acceptance[0]).toMatchObject({ covered: false, expired: false, selfOnly: false, unverifiable: true })
    expect(snapshot.evidence[0]).toMatchObject({ tip: null, stale: false, unverifiable: true })
    expect(snapshot.counts).toMatchObject({ evidence: 1, measured: 0, self: 0, stale: 0, unverifiable: 1 })
    expect(snapshot.canClose).toBe(false)
    expect(snapshot.status).toBe('active')
  })

  it('treats sha-tipped evidence as unverifiable when HEAD is unknown', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), null, '2026-12-18T00:00:02.000Z')
    expect(snapshot.acceptance[0]).toMatchObject({ covered: false, expired: false, selfOnly: false, unverifiable: true })
    expect(snapshot.evidence[0]).toMatchObject({ tip: 'aaaaaaa', stale: false, unverifiable: true })
    expect(snapshot.counts.unverifiable).toBe(1)
    expect(snapshot.canClose).toBe(false)
  })

  it('treats a non-sha tip as unverifiable instead of covered', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'file-hash-abc', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'aaaaaaa', '2026-12-18T00:00:02.000Z')
    expect(snapshot.acceptance[0]).toMatchObject({ covered: false, expired: false, selfOnly: false, unverifiable: true })
    expect(snapshot.evidence[0]).toMatchObject({ stale: false, unverifiable: true })
    expect(snapshot.counts.unverifiable).toBe(1)
  })

  it('covers a criterion only when the sha tip matches the known HEAD', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'abc1234', acceptance: [1, 2] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'abc1234ffffffffffffffffffffffffffffffff', '2026-12-18T00:00:02.000Z')
    expect(snapshot.acceptance.every((item) => item.covered)).toBe(true)
    expect(snapshot.acceptance[0]).toMatchObject({ covered: true, expired: false, selfOnly: false, unverifiable: false })
    expect(snapshot.counts).toMatchObject({ measured: 1, stale: 0, unverifiable: 0 })
    expect(snapshot.canClose).toBe(true)
  })

  it('keeps a note as a self-report and never unverifiable', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'note', ref: 'claim', note: 'done', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'aaaaaaa', '2026-12-18T00:00:02.000Z')
    expect(snapshot.evidence[0]).toMatchObject({ tip: null, self: true, stale: false, unverifiable: false })
    expect(snapshot.acceptance[0]).toMatchObject({ covered: false, selfOnly: true, expired: false, unverifiable: false })
    expect(snapshot.counts).toMatchObject({ self: 1, measured: 0, unverifiable: 0 })
  })

  it('flags both expired and unverifiable when stale and fingerprintless evidence claim one criterion', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_stale', tip: 'aaaaaaa', acceptance: [1] } }),
      ev('mission/evidence', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', evidence: { id: 'e-2', kind: 'file', ref: 'src/index.ts', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'bbbbbbb', '2026-12-18T00:00:03.000Z')
    expect(snapshot.evidence[0]).toMatchObject({ stale: true, unverifiable: false })
    expect(snapshot.evidence[1]).toMatchObject({ stale: false, unverifiable: true })
    expect(snapshot.acceptance[0]).toMatchObject({ covered: false, expired: true, selfOnly: false, unverifiable: true })
    // The four buckets are disjoint: fresh measured, self-report, stale, unverifiable.
    expect(snapshot.counts).toMatchObject({ evidence: 2, measured: 0, stale: 1, unverifiable: 1 })
  })

  it('picks the open mission over a closed one and lists earlier closed missions', () => {
    const events = [
      START,
      ev('mission/closed', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', outcome: 'partial' }),
      ev('mission/started', '2026-12-18T00:00:02.000Z', { missionId: 'm-2', goal: 'second', acceptance: ['c'] }),
    ]
    const snapshot = snapshotOf(replayAll(events), null, '2026-12-18T00:00:03.000Z')
    expect(snapshot.id).toBe('m-2')
    expect(snapshot.history.map((item) => item.id)).toEqual(['m-1'])
  })
})

describe('evidence acceptance projection', () => {
  const at = '2026-12-18T00:00:03.000Z'
  const head = 'aaaaaaa'
  const events = [
    START,
    ev('mission/evidence', '2026-12-18T00:00:01.000Z', {
      missionId: 'm-1',
      evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: head, acceptance: [1, 2] },
    }),
    ev('mission/evidence', '2026-12-18T00:00:01.500Z', {
      missionId: 'm-1',
      evidence: { id: 'e-2', kind: 'note', ref: 'claim', note: 'done' },
    }),
  ]

  it('projects the acceptance ids written in the journal onto each evidence row', () => {
    const [state] = replayAll(events)
    const snapshot = snapshotOf(replayAll(events), head, at)
    expect(snapshot.evidence[0]?.acceptance).toEqual([1, 2])
    // An evidence record written without acceptance ids projects as an empty list.
    expect(snapshot.evidence[1]?.acceptance).toEqual([])
    // The card row agrees with the replayed journal record, including order.
    expect(snapshot.evidence.map((record) => record.acceptance)).toEqual(state?.evidence.map((record) => record.acceptance))
  })

  it('keeps acceptance through a snapshot JSON round-trip', () => {
    const snapshot = snapshotOf(replayAll(events), head, at)
    const parsed = parseSnapshot(JSON.stringify(snapshot))
    expect(parsed).not.toBeNull()
    expect(parsed?.evidence.map((record) => record.acceptance)).toEqual([[1, 2], []])
    expect(parsed?.acceptance).toEqual(snapshot.acceptance)
    expect(parsed?.status).toBe(snapshot.status)
  })

  it('reads pre-v0.10 snapshot JSON without acceptance as an empty list', () => {
    const snapshot = snapshotOf(replayAll(events), head, at)
    const legacy = JSON.parse(JSON.stringify(snapshot)) as { evidence: Record<string, unknown>[] }
    for (const record of legacy.evidence) delete record.acceptance
    const parsed = parseSnapshot(JSON.stringify(legacy))
    expect(parsed).not.toBeNull()
    expect(parsed?.evidence).toHaveLength(2)
    expect(parsed?.evidence.map((record) => record.acceptance)).toEqual([[], []])
    // Everything else stays exactly as the legacy snapshot had it.
    expect(parsed?.acceptance).toEqual(snapshot.acceptance)
    expect(parsed?.status).toBe(snapshot.status)
    expect(parsed?.counts).toEqual(snapshot.counts)
  })

  it('keeps acceptance after close and leaves history rows without evidence fields', () => {
    const closed = [
      ...events,
      ev('mission/closed', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', outcome: 'delivered', acceptedBy: 'auto', covered: 2, total: 2 }),
      ev('mission/started', '2026-12-18T00:00:02.500Z', { missionId: 'm-2', goal: 'next', acceptance: ['x'] }),
    ]
    // The closed mission is shown as the card itself when nothing is open.
    const latestClosed = snapshotOf(replayAll(closed.slice(0, events.length + 1)), head, at)
    expect(latestClosed.closed).toBe(true)
    expect(latestClosed.evidence[0]?.acceptance).toEqual([1, 2])

    // Earlier closed missions travel as history rows with no evidence or acceptance fields.
    const snapshot = snapshotOf(replayAll(closed), head, at)
    expect(snapshot.id).toBe('m-2')
    expect(snapshot.history[0]).toMatchObject({ id: 'm-1' })
    expect(snapshot.history[0]).not.toHaveProperty('evidence')
    expect(snapshot.history[0]).not.toHaveProperty('acceptance')
  })

  it('serializes acceptance through missionSnapshotText for the panel read', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mission-deck-acceptance-'))
    try {
      const store = new MissionStore(dir)
      for (const event of events) await store.append('s1', event)
      const parsed = parseSnapshot(await missionSnapshotText(store, 's1', head))
      expect(parsed?.evidence[0]?.acceptance).toEqual([1, 2])
      expect(parsed?.evidence[1]?.acceptance).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('plan replay', () => {
  it('keeps reading legacy pending → approved journals', () => {
    const events = [
      START,
      ev('mission/plan', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'a' }], basis: 'g', recorded: false }),
      ev('mission/plan-approved', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', planId: 1 }),
    ]
    const [state] = replayAll(events)
    expect(state?.plan?.planId).toBe(1)
    expect(state?.plan?.status).toBe('approved')
  })

  it('replaces an old approved plan with the newest plan instead of locking it', () => {
    const events = [
      START,
      ev('mission/plan', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'a' }], basis: 'g', recorded: false }),
      ev('mission/plan-approved', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', planId: 1 }),
      ev('mission/plan', '2026-12-18T00:00:03.000Z', { missionId: 'm-1', planId: 2, steps: [{ id: 's1', text: 'b' }], basis: 'g', recorded: true }),
    ]
    const [state] = replayAll(events)
    expect(state?.plan).toMatchObject({ planId: 2, status: 'recorded', steps: [{ id: 's1', text: 'b' }] })
    expect(snapshotOf(replayAll(events), null, '2026-12-18T00:00:04.000Z').plan).toMatchObject({ planId: 2, status: 'recorded' })
  })

  it('records new plans as recorded and ignores a legacy decision for them', () => {
    const events = [
      START,
      ev('mission/plan', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'a' }], basis: 'g', recorded: true }),
      ev('mission/plan-approved', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', planId: 1 }),
      ev('mission/plan', '2026-12-18T00:00:03.000Z', { missionId: 'm-1', planId: 2, steps: [{ id: 's1', text: 'b' }], basis: 'g', recorded: true }),
    ]
    const [state] = replayAll(events)
    expect(state?.plan).toMatchObject({ planId: 2, status: 'recorded' })
  })

  it('records who accepted a delivered close', () => {
    const events = [
      START,
      ev('mission/closed', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', outcome: 'delivered', acceptedBy: 'user' }),
    ]
    const snapshot = snapshotOf(replayAll(events), null, '2026-12-18T00:00:02.000Z')
    expect(snapshot.acceptedBy).toBe('user')
    expect(snapshot.closed).toBe(true)
  })
})

describe('close-time coverage freeze', () => {
  const at = '2026-12-18T00:00:03.000Z'
  const covered = [
    START,
    ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } }),
  ]

  it('freezes covered/total in the close event so history ignores later HEAD moves', () => {
    const events = [
      ...covered,
      ev('mission/closed', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', outcome: 'partial', covered: 1, total: 2 }),
      ev('mission/started', '2026-12-18T00:00:02.500Z', { missionId: 'm-2', goal: 'next', acceptance: ['x'] }),
    ]
    const [first] = replayAll(events)
    expect(first).toMatchObject({ closed: true, closedCovered: 1, closedTotal: 2 })

    // HEAD moved past the evidence: current coverage would be 0, the frozen row stays 1/2.
    const snapshot = snapshotOf(replayAll(events), 'bbbbbbb', at)
    expect(snapshot.id).toBe('m-2')
    expect(snapshot.history[0]).toMatchObject({ id: 'm-1', covered: 1, total: 2 })
    expect(summaryOf(first!, 'bbbbbbb')).toMatchObject({ covered: 1, total: 2 })
  })

  it('falls back to the current calculation for old close events without frozen counts', () => {
    const legacy = [...covered, ev('mission/closed', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', outcome: 'delivered' })]
    const [state] = replayAll(legacy)
    expect(state).toMatchObject({ closed: true, closedCovered: null, closedTotal: null })
    expect(summaryOf(state!, 'aaaaaaa')).toMatchObject({ covered: 1, total: 2 })
    // With the old log, HEAD still decides coverage at read time.
    expect(summaryOf(state!, 'bbbbbbb')).toMatchObject({ covered: 0, total: 2 })
  })

  it('rejects malformed frozen counts and keeps the current calculation', () => {
    const cases: { frozen: Record<string, unknown>; closedCovered: number | null; closedTotal: number | null }[] = [
      { frozen: { covered: -1, total: 2 }, closedCovered: null, closedTotal: 2 },
      { frozen: { covered: 1.5, total: 2 }, closedCovered: null, closedTotal: 2 },
      { frozen: { covered: '1', total: 2 }, closedCovered: null, closedTotal: 2 },
      { frozen: { covered: 1, total: null }, closedCovered: 1, closedTotal: null },
      { frozen: { covered: 9, total: 2 }, closedCovered: 9, closedTotal: 2 },
      { frozen: { covered: 1, total: 3 }, closedCovered: 1, closedTotal: 3 },
    ]
    for (const { frozen, closedCovered, closedTotal } of cases) {
      const events = [...covered, ev('mission/closed', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', outcome: 'delivered', ...frozen })]
      const [state] = replayAll(events)
      expect(state?.closedCovered).toBe(closedCovered)
      expect(state?.closedTotal).toBe(closedTotal)
      // The malformed side falls back to the current calculation at the given HEAD.
      expect(summaryOf(state!, 'aaaaaaa')).toMatchObject({ covered: 1, total: 2 })
    }
  })
})

describe('text card and markdown for uncovered reasons', () => {
  const now = '2026-12-18T00:00:03.000Z'

  it('shows covered evidence as ✓ and 实测', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'aaaaaaa', now)
    const card = formatCard(snapshot)
    expect(card).toContain('✓ a  [run_1]')
    expect(card).toContain('实测 1')
    expect(card).not.toContain('不可验证 1')
    const md = formatMarkdown(snapshot)
    expect(md).toContain('| a | ✅ | run_1 |')
    expect(md).toContain('| 实测 |')
  })

  it('shows stale measured evidence as expired', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: 'aaaaaaa', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'bbbbbbb', now)
    const card = formatCard(snapshot)
    expect(card).toContain('! a  [证据已过期（stale）]')
    expect(card).toContain('[stale]')
    expect(card).toContain('stale 1')
    expect(card).not.toContain('不可验证 1')
    const md = formatMarkdown(snapshot)
    expect(md).toContain('| a | 🟠 已过期 |')
    expect(md).toContain('| stale |')
  })

  it('shows a self-report as 自述', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'note', ref: 'claim', note: 'done', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'aaaaaaa', now)
    const card = formatCard(snapshot)
    expect(card).toContain('~ a  [自述，无实测]')
    expect(card).toContain('[自述]')
    const md = formatMarkdown(snapshot)
    expect(md).toContain('| a | 🟡 自述 |')
    expect(md).toContain('| 自述 |')
  })

  it('shows measured evidence with no fingerprint as unverifiable in the card and export', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'file', ref: 'src/index.ts', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'aaaaaaa', now)
    const card = formatCard(snapshot)
    expect(card).toContain('? a  [未绑定指纹（不可验证）]')
    expect(card).not.toContain('✓')
    expect(card).toContain('[不可验证]')
    expect(card).toContain('不可验证 1')
    const md = formatMarkdown(snapshot)
    expect(md).toContain('| a | ❓ 不可验证 |')
    expect(md).toContain('| 不可验证 |')
  })

  it('prefers expired over unverifiable when both apply to one criterion', () => {
    const events = [
      START,
      ev('mission/evidence', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', evidence: { id: 'e-1', kind: 'test', ref: 'run_stale', tip: 'aaaaaaa', acceptance: [1] } }),
      ev('mission/evidence', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', evidence: { id: 'e-2', kind: 'file', ref: 'src/index.ts', acceptance: [1] } }),
    ]
    const snapshot = snapshotOf(replayAll(events), 'bbbbbbb', now)
    const card = formatCard(snapshot)
    expect(card).toContain('! a  [证据已过期（stale）]')
    expect(card).not.toContain('? a')
    const md = formatMarkdown(snapshot)
    expect(md).toContain('| a | 🟠 已过期 |')
    expect(md).not.toContain('| a | ❓ 不可验证 |')
  })
})

describe('close policy and canClose', () => {
  const at = '2026-12-18T00:00:02.000Z'
  const head = 'aaaaaaa'
  const covered = [
    START,
    ev('mission/evidence', '2026-12-18T00:00:01.000Z', {
      missionId: 'm-1',
      evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: head, acceptance: [1, 2] },
    }),
  ]

  function digestOf(events: readonly JournalEvent[]): string {
    const snapshot = snapshotOf(replayAll(events), head, at)
    return digestOfFields(snapshot.acceptance, snapshot.evidence)
  }

  it('defaults to the off policy and reports closeable once covered', () => {
    expect(snapshotOf(replayAll(covered), head, at).canClose).toBe(true)
    expect(snapshotOf(replayAll(covered), head, at, { acceptance: 'auto', review: 'off' }).canClose).toBe(true)
  })

  it('carries the effective close policy in the snapshot and keeps it through parseSnapshot', () => {
    expect(snapshotOf(replayAll(covered), head, at).closePolicy).toEqual({ acceptance: 'auto', review: 'off' })
    const snapshot = snapshotOf(replayAll(covered), head, at, { acceptance: 'user', review: 'required' })
    expect(snapshot.closePolicy).toEqual({ acceptance: 'user', review: 'required' })
    expect(parseSnapshot(JSON.stringify(snapshot))?.closePolicy).toEqual({ acceptance: 'user', review: 'required' })
    const legacy = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>
    delete legacy.closePolicy
    expect(parseSnapshot(JSON.stringify(legacy))?.closePolicy).toBeUndefined()
    expect(snapshotOf(replayAll(covered), head, at, { acceptance: 'user', review: 'off' }).closePolicy)
      .toEqual({ acceptance: 'user', review: 'off' })
  })

  it('never lets a plan block close: recorded or legacy approved plans stay closeable', () => {
    const pending = [
      ...covered,
      ev('mission/plan', '2026-12-18T00:00:01.500Z', { missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'do it' }], basis: 'g', recorded: false }),
    ]
    const recorded = [
      ...covered,
      ev('mission/plan', '2026-12-18T00:00:01.500Z', { missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'do it' }], basis: 'g', recorded: true }),
    ]
    expect(snapshotOf(replayAll(pending), head, at).canClose).toBe(true)
    expect(snapshotOf(replayAll(recorded), head, at).canClose).toBe(true)
    // The plan status never blocks the default policy.
    expect(snapshotOf(replayAll(pending), head, at).canClose).toBe(true)
    const approved = [...pending, ev('mission/plan-approved', '2026-12-18T00:00:01.750Z', { missionId: 'm-1', planId: 1 })]
    expect(snapshotOf(replayAll(approved), head, at, { acceptance: 'auto', review: 'off' }).canClose).toBe(true)
  })

  it('requires a fresh pass verdict when review is required', () => {
    const policy = { acceptance: 'auto', review: 'required' } as const
    const digest = digestOf(covered)
    const requested = [...covered, ev('mission/review-requested', '2026-12-18T00:00:01.500Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', digest })]
    const objected = [...requested, ev('mission/verdict', '2026-12-18T00:00:01.600Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', verdict: 'object', basis: 'g', reason: 'r', fix: 'f', digest })]
    const passed = [...requested, ev('mission/verdict', '2026-12-18T00:00:01.600Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', verdict: 'pass', basis: 'g', digest })]
    expect(snapshotOf(replayAll(covered), head, at, policy).canClose).toBe(false)
    expect(snapshotOf(replayAll(requested), head, at, policy).canClose).toBe(false)
    expect(snapshotOf(replayAll(objected), head, at, policy).canClose).toBe(false)
    expect(snapshotOf(replayAll(passed), head, at, policy).canClose).toBe(true)
    // A fresh pass never matters when the review gate is off.
    expect(snapshotOf(replayAll(objected), head, at).canClose).toBe(true)

    // New evidence after the pass changes the digest: the old verdict is no longer fresh.
    const changed = [
      ...passed,
      ev('mission/evidence', '2026-12-18T00:00:01.700Z', {
        missionId: 'm-1',
        evidence: { id: 'e-2', kind: 'test', ref: 'run_2', tip: head, acceptance: [1] },
      }),
    ]
    const snapshot = snapshotOf(replayAll(changed), head, at, policy)
    expect(snapshot.acceptance.every((item) => item.covered)).toBe(true)
    expect(snapshot.review).toMatchObject({ status: 'passed', fresh: false })
    expect(snapshot.canClose).toBe(false)
  })

  it('never reports closeable when acceptance is user', () => {
    expect(snapshotOf(replayAll(covered), head, at, { acceptance: 'user', review: 'off' }).canClose).toBe(false)
  })

  it('is false once closed or when a criterion is uncovered', () => {
    const closed = [...covered, ev('mission/closed', '2026-12-18T00:00:01.500Z', { missionId: 'm-1', outcome: 'delivered', acceptedBy: 'auto' })]
    expect(snapshotOf(replayAll(closed), head, at).canClose).toBe(false)
    expect(snapshotOf(replayAll([START]), head, at).canClose).toBe(false)
  })
})

describe('verdict replay binding', () => {
  const at = '2026-12-18T00:00:02.000Z'
  const head = 'aaaaaaa'
  const base = [
    START,
    ev('mission/evidence', '2026-12-18T00:00:01.000Z', {
      missionId: 'm-1',
      evidence: { id: 'e-1', kind: 'test', ref: 'run_1', tip: head, acceptance: [1, 2] },
    }),
  ]

  function digestOf(events: readonly JournalEvent[]): string {
    const snapshot = snapshotOf(replayAll(events), head, at)
    return digestOfFields(snapshot.acceptance, snapshot.evidence)
  }

  it('accepts a verdict only from the reviewer and digest named by the active request', () => {
    const digest = digestOf(base)
    const requested = [...base, ev('mission/review-requested', '2026-12-18T00:00:01.500Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', digest })]

    const wrongReviewer = [...requested, ev('mission/verdict', '2026-12-18T00:00:01.600Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', verdict: 'pass', basis: 'g', digest })]
    expect(replayAll(wrongReviewer)[0]?.verdict).toBeNull()

    const wrongDigest = [...requested, ev('mission/verdict', '2026-12-18T00:00:01.600Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', verdict: 'pass', basis: 'g', digest: '0000000000000000' })]
    expect(replayAll(wrongDigest)[0]?.verdict).toBeNull()

    const good = [...requested, ev('mission/verdict', '2026-12-18T00:00:01.600Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', verdict: 'pass', basis: 'g', digest })]
    const state = replayAll(good)[0]
    expect(state?.verdict).toMatchObject({ status: 'pass', digest, reviewerSessionId: 'rev-2' })
    expect(snapshotOf(replayAll(good), head, at).review).toMatchObject({ status: 'passed', fresh: true, reviewer: 'rev-2' })
  })

  it('ignores a verdict when no review request exists', () => {
    const digest = digestOf(base)
    const events = [...base, ev('mission/verdict', '2026-12-18T00:00:01.600Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', verdict: 'pass', basis: 'g', digest })]
    expect(replayAll(events)[0]?.verdict).toBeNull()
  })

  it('keeps a superseded reviewer from overwriting the newer round', () => {
    const digest = digestOf(base)
    const events = [
      ...base,
      ev('mission/review-requested', '2026-12-18T00:00:01.100Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', digest }),
      ev('mission/review-requested', '2026-12-18T00:00:01.200Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', digest }),
      ev('mission/verdict', '2026-12-18T00:00:01.300Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', verdict: 'object', basis: 'g', reason: 'old', fix: 'old', digest }),
      ev('mission/verdict', '2026-12-18T00:00:01.400Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', verdict: 'pass', basis: 'g', digest }),
    ]
    expect(replayAll(events)[0]?.verdict).toMatchObject({ status: 'pass', reviewerSessionId: 'rev-2' })
  })

  it('ignores a late pass from the superseded reviewer after the new reviewer objected', () => {
    const digest = digestOf(base)
    const events = [
      ...base,
      ev('mission/review-requested', '2026-12-18T00:00:01.100Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', digest }),
      ev('mission/review-requested', '2026-12-18T00:00:01.200Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', digest }),
      ev('mission/verdict', '2026-12-18T00:00:01.300Z', { missionId: 'm-1', reviewerSessionId: 'rev-2', verdict: 'object', basis: 'g', reason: 'r', fix: 'f', digest }),
      ev('mission/verdict', '2026-12-18T00:00:01.400Z', { missionId: 'm-1', reviewerSessionId: 'rev-1', verdict: 'pass', basis: 'g', digest }),
    ]
    const state = replayAll(events)[0]
    expect(state?.verdict).toMatchObject({ status: 'object', reviewerSessionId: 'rev-2' })
    const snapshot = snapshotOf(replayAll(events), head, at, { acceptance: 'auto', review: 'required' })
    expect(snapshot.review).toMatchObject({ status: 'objected', fresh: true, reviewer: 'rev-2' })
    expect(snapshot.canClose).toBe(false)
  })
})
