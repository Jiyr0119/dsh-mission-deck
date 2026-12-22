import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MissionCard } from '../src/client/card'
import type { MissionSnapshot } from '../src/shared'

const snapshot: MissionSnapshot = {
  v: 1,
  id: 'm-1',
  goal: '把搜索延迟降到 200ms 内',
  status: 'active',
  closed: false,
  outcome: null,
  summary: null,
  history: [],
  canClose: false,
  uncovered: [2, 3],
  plan: null,
  acceptedBy: null,
  resumedFrom: null,
  review: null,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:01.000Z',
  acceptance: [
    { id: 1, text: 'p95 < 200ms', covered: true, evidence: ['run_18'], selfOnly: false, expired: false },
    { id: 2, text: 'README 更新', covered: false, evidence: ['自述'], selfOnly: true, expired: false },
    { id: 3, text: '47 个测试全绿', covered: false, evidence: [], selfOnly: false, expired: false },
  ],
  evidence: [
    { id: 'e-1', kind: 'test', ref: 'node --test test/search.test.mjs', tip: 'aaaaaaa', note: null, self: false, stale: false, at: '2026-12-18T00:00:01.000Z' },
    { id: 'e-2', kind: 'note', ref: 'README 已更新', tip: null, note: '我改了 README', self: true, stale: false, at: '2026-12-18T00:00:02.000Z' },
    { id: 'e-3', kind: 'commit', ref: 'refactor: tenant scoped read', tip: 'c4d9e21', note: null, self: false, stale: true, at: '2026-12-18T00:00:03.000Z' },
  ],
  counts: { evidence: 3, measured: 1, self: 1, stale: 1 },
}

const t = (key: string): string => key

describe('MissionCard', () => {
  it('renders the goal, criteria, evidence and counts', () => {
    const html = renderToStaticMarkup(
      <MissionCard phase="result" t={t} block={{ content: [{ type: 'text', text: JSON.stringify(snapshot) }] }} />,
    )
    expect(html).toContain('把搜索延迟降到 200ms 内')
    expect(html).toContain('p95 &lt; 200ms')
    expect(html).toContain('node --test test/search.test.mjs')
    expect(html).toContain('card.self')
    expect(html).toContain('card.stale')
  })

  it('shows a running line before the result settles', () => {
    const html = renderToStaticMarkup(<MissionCard phase="start" t={t} />)
    expect(html).toContain('card.running')
  })

  it('falls back to plain text for a result it cannot read', () => {
    const html = renderToStaticMarkup(
      <MissionCard phase="result" t={t} block={{ content: [{ type: 'text', text: 'not a snapshot' }] }} />,
    )
    expect(html).toContain('not a snapshot')
  })

  it('renders the empty-state line instead of an empty card', () => {
    const empty: MissionSnapshot = { ...snapshot, empty: true, acceptance: [], evidence: [] }
    const html = renderToStaticMarkup(
      <MissionCard phase="result" t={t} block={{ content: [{ type: 'text', text: JSON.stringify(empty) }] }} />,
    )
    expect(html).toContain('card.empty')
    expect(html).not.toContain('把搜索延迟降到 200ms 内')
  })
})
