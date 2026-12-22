import { describe, expect, it } from 'vitest'
import { isStale, replayAll, snapshotOf } from '../src/host/mission'
import type { JournalEvent } from '../src/host/store'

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
    expect(snapshot.acceptance[0]?.selfOnly).toBe(false)
    expect(snapshot.counts.stale).toBe(1)
    expect(snapshot.canClose).toBe(false)
    expect(snapshot.uncovered).toContain(1)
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

describe('plan replay', () => {
  it('tracks pending → approved and ignores a plan after approval', () => {
    const events = [
      START,
      ev('mission/plan', '2026-12-18T00:00:01.000Z', { missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: 'a' }], basis: 'g', recorded: false }),
      ev('mission/plan-approved', '2026-12-18T00:00:02.000Z', { missionId: 'm-1', planId: 1 }),
      ev('mission/plan', '2026-12-18T00:00:03.000Z', { missionId: 'm-1', planId: 2, steps: [{ id: 's1', text: 'b' }], basis: 'g', recorded: false }),
    ]
    const [state] = replayAll(events)
    expect(state?.plan?.planId).toBe(1)
    expect(state?.plan?.status).toBe('approved')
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
