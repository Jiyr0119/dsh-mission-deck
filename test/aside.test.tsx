import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MissionAsideView } from '../src/client/aside'
import type { MissionSnapshot } from '../src/shared'

const snapshot: MissionSnapshot = {
  v: 1,
  id: 'm-aside-1',
  goal: '把搜索延迟降到 200ms 内，并补齐可回滚的发布说明',
  status: 'active',
  closed: false,
  outcome: null,
  summary: null,
  history: [],
  canClose: false,
  uncovered: [2],
  plan: {
    planId: 1,
    status: 'recorded',
    basis: '把搜索延迟降到 200ms 内',
    steps: [{ id: 's1', text: '测量基线' }, { id: 's2', text: '优化索引' }],
  },
  acceptedBy: null,
  resumedFrom: null,
  review: null,
  createdAt: '2026-12-28T00:00:00.000Z',
  updatedAt: '2026-12-28T00:00:01.000Z',
  acceptance: [
    { id: 1, text: 'p95 < 200ms', covered: true, evidence: ['run'], selfOnly: false, expired: false, unverifiable: false },
    { id: 2, text: 'README 已更新', covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: false },
  ],
  evidence: [
    { id: 'e-1', kind: 'test', ref: 'node --test', tip: 'aaaaaaa', note: null, self: false, stale: false, unverifiable: false, at: '2026-12-28T00:00:01.000Z' },
    { id: 'e-2', kind: 'note', ref: 'README 已更新', tip: null, note: '待提交', self: true, stale: false, unverifiable: false, at: '2026-12-28T00:00:02.000Z' },
  ],
  counts: { evidence: 2, measured: 1, self: 1, stale: 0, unverifiable: 0 },
}

const t = (key: string): string => key

describe('MissionAsideView', () => {
  it('uses native Session-panel rows and starts with every detail group folded', () => {
    const html = renderToStaticMarkup(
      <MissionAsideView snapshot={snapshot} t={t} onRefresh={() => {}} onOpenSidebar={() => {}} />,
    )
    expect(html).toContain('data-dsh-mission-aside')
    expect(html).toContain('data-session-panel-row')
    expect(html).toContain('data-row-part="body"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-controls')
    expect(html).toContain('把搜索延迟降到 200ms 内，并补齐可回滚的发布说明')
    expect(html).toContain('card.acceptance')
    expect(html).toContain('card.plan')
    expect(html).toContain('card.evidence')
    expect(html).toContain('panel.refresh')
    expect(html).toContain('aside.openFull')
    // Folded groups do not render rows, steps or evidence refs yet.
    expect(html).not.toContain('p95 &lt; 200ms')
    expect(html).not.toContain('测量基线')
    expect(html).not.toContain('node --test')
    // No sidebar-only cards, star row or hint in the compact aside.
    expect(html).not.toContain('data-dsh-mission-surface')
    expect(html).not.toContain('star.ask')
    expect(html).not.toContain('panel.hint')
  })

  it('does not call the panel actions while rendering', () => {
    let calls = 0
    renderToStaticMarkup(
      <MissionAsideView snapshot={snapshot} t={t} onRefresh={() => { calls += 1 }} onOpenSidebar={() => { calls += 1 }} />,
    )
    expect(calls).toBe(0)
  })
})
