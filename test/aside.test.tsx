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

/**
 * `t=key`, except for the keys whose own text carries placeholders: those keep their
 * placeholders so the test can observe the substitution.
 */
const t = (key: string): string => {
  if (key === 'aside.pending') return '{n} pending'
  if (key === 'next.short.uncovered') return 'next uncovered {n}'
  if (key === 'next.short.closed') return 'frozen {outcome}'
  return key
}

/** Render the pure summary view. */
function renderAside(
  value: MissionSnapshot,
  options: { onOpenSidebar?: () => void; staleError?: string } = {},
): string {
  return renderToStaticMarkup(
    <MissionAsideView
      snapshot={value}
      t={t}
      onOpenSidebar={options.onOpenSidebar}
      staleError={options.staleError}
    />,
  )
}

/** A snapshot where every criterion is covered. */
function allCovered(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return {
    ...snapshot,
    status: 'delivered',
    canClose: true,
    uncovered: [],
    acceptance: snapshot.acceptance.map((item) => ({ ...item, covered: true, evidence: ['run'] })),
    ...overrides,
  }
}

/** Add one review verdict to the base snapshot. */
function withReview(review: NonNullable<MissionSnapshot['review']>): MissionSnapshot {
  return { ...snapshot, review, closePolicy: { acceptance: 'auto', review: 'required' } }
}

describe('MissionAsideView summary', () => {
  it('renders the compact summary using native Session-panel rows', () => {
    const html = renderAside(snapshot, { onOpenSidebar: () => {} })
    // Native panel marks and the section's stable hooks.
    expect(html).toContain('data-dsh-mission-panel="aside"')
    expect(html).toContain('data-dsh-mission-aside')
    expect(html).toContain('data-session-panel-row')
    expect(html).toContain('data-row-part="icon"')
    expect(html).toContain('data-row-part="content"')
    expect(html).toContain('data-row-part="trailing"')
    // Status row: status word + covered/total.
    expect(html).toContain('status.active')
    expect(html).toContain('1/2')
    // Goal is line-clamped to 3 lines and keeps the full text as its title.
    expect(html).toContain('data-dsh-mission-aside-goal')
    expect(html).toContain('title="把搜索延迟降到 200ms 内，并补齐可回滚的发布说明"')
    expect(html).toContain('-webkit-line-clamp:3')
    // Coverage row: 20px ring + x/y + pending count.
    expect(html).toContain('data-dsh-mission-aside-coverage')
    expect(html).toContain('data-dsh-mission-coverage-ring')
    expect(html).toContain('aria-label="aside.title · card.acceptance 1/2 · status.active"')
    expect(html).toContain('1/2 ring.caption')
    expect(html).toContain('data-dsh-mission-aside-pending')
    expect(html).toContain('1 pending')
    // One next-step line, derived from the uncovered count.
    expect(html).toContain('data-dsh-mission-aside-next')
    expect(html).toContain('next uncovered 1')
    expect(html).toContain('data-tone="amber"')
    // Single footer button.
    expect(html).toContain('data-dsh-mission-aside-open')
    expect(html).toContain('aside.open')
    // SR summary announces status + counts.
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('status.active · card.acceptance 1/2')
  })

  it('contains no detail groups, fold controls, refresh button or evidence refs', () => {
    const html = renderAside(snapshot, { onOpenSidebar: () => {} })
    // Old aside detail/fold/refresh code is gone.
    expect(html).not.toContain('aria-expanded')
    expect(html).not.toContain('aria-controls')
    expect(html).not.toContain('data-dsh-mission-fold')
    expect(html).not.toContain('panel.refresh')
    expect(html).not.toContain('aside.openFull')
    expect(html).not.toContain('card.plan')
    expect(html).not.toContain('card.evidence')
    // No acceptance text, plan step or evidence ref is rendered.
    expect(html).not.toContain('p95 &lt; 200ms')
    expect(html).not.toContain('README 已更新')
    expect(html).not.toContain('测量基线')
    expect(html).not.toContain('node --test')
    // Sidebar-only surfaces stay out of the floating summary.
    expect(html).not.toContain('data-dsh-mission-surface')
    expect(html).not.toContain('star.ask')
    expect(html).not.toContain('panel.hint')
  })

  it('renders the open button only when onOpenSidebar is provided', () => {
    const withButton = renderAside(snapshot, { onOpenSidebar: () => {} })
    expect((withButton.match(/<button/gu) ?? []).length).toBe(1)
    expect(withButton).toContain('type="button"')
    expect(withButton).toContain('aside.open')
    expect(withButton).toContain('data-dsh-mission-aside-open')

    const withoutButton = renderAside(snapshot)
    expect(withoutButton).not.toContain('<button')
    expect(withoutButton).not.toContain('aside.open')
    expect(withoutButton).not.toContain('data-dsh-mission-aside-open')
    // Everything else still renders without the action.
    expect(withoutButton).toContain('data-dsh-mission-aside')
    expect(withoutButton).toContain('把搜索延迟降到 200ms 内，并补齐可回滚的发布说明')
  })

  it('does not call the open action while rendering', () => {
    let calls = 0
    renderAside(snapshot, { onOpenSidebar: () => { calls += 1 } })
    expect(calls).toBe(0)
  })

  it('maps ready and waiting coverage states', () => {
    const ready = renderAside(allCovered(), { onOpenSidebar: () => {} })
    expect(ready).toContain('status.ready')
    expect(ready).toContain('2/2')
    expect(ready).toContain('panel.allCovered')
    expect(ready).not.toContain('aside.pending')
    expect(ready).toContain('next.short.ready')
    expect(ready).toContain('data-tone="green"')

    const waiting = renderAside(allCovered({ canClose: false }))
    expect(waiting).toContain('next.short.waiting.unknown')
    expect(waiting).toContain('data-tone="amber"')
    expect(waiting).toContain('panel.allCovered')
    expect(waiting).toContain('status.ready')
  })

  it('maps review states and keeps reason/fix as the hover title', () => {
    const objected = renderAside(withReview({
      status: 'objected',
      fresh: true,
      reviewer: 'r-1',
      at: '2026-12-28T00:00:05.000Z',
      reason: '缺少回归测试',
      fix: '补一条测试',
    }))
    expect(objected).toContain('next.short.review.objected')
    expect(objected).toContain('data-tone="red"')
    expect(objected).toContain('title="缺少回归测试 · 补一条测试"')
    // Text still carries the meaning: a blocked state is never color-only.
    expect(objected).toContain('next.short.review.objected')

    const requested = renderAside(withReview({ status: 'requested', fresh: true, reviewer: null, at: '2026-12-28T00:00:05.000Z', reason: null, fix: null }))
    expect(requested).toContain('next.short.review.requested')
    expect(requested).toContain('data-tone="amber"')

    const stale = renderAside(withReview({ status: 'passed', fresh: false, reviewer: 'r-1', at: '2026-12-28T00:00:05.000Z', reason: null, fix: null }))
    expect(stale).toContain('next.short.review.stale')
    expect(stale).toContain('data-tone="amber"')
  })

  it('shows the frozen summary and outcome for closed missions', () => {
    const partial = renderAside({ ...snapshot, closed: true, outcome: 'partial', status: 'delivered', summary: '部分交付' }, { onOpenSidebar: () => {} })
    expect(partial).toContain('status.partial')
    expect(partial).toContain('aside.frozen')
    expect(partial).not.toContain('aside.pending')
    expect(partial).toContain('frozen status.partial')
    expect(partial).toContain('data-tone="neutral"')
    expect(partial).toContain('aside.open')
    expect(partial).toContain('status.partial · card.acceptance 1/2')

    const delivered = renderAside({ ...snapshot, closed: true, outcome: 'delivered', status: 'delivered' })
    expect(delivered).toContain('status.delivered')
    expect(delivered).toContain('frozen status.delivered')

    const abandoned = renderAside({ ...snapshot, closed: true, outcome: 'abandoned', status: 'active' })
    expect(abandoned).toContain('status.abandoned')
    expect(abandoned).toContain('frozen status.abandoned')
  })

  it('shows a non-blocking stale-read line when staleError is present', () => {
    const html = renderAside(snapshot, { onOpenSidebar: () => {}, staleError: 'network down' })
    expect(html).toContain('data-dsh-mission-aside-stale')
    expect(html).toContain('panel.staleRead')
    expect(html).toContain('title="network down"')
    // The action stays available while a previous snapshot is shown.
    expect(html).toContain('data-dsh-mission-aside-open')
    expect(html).toContain('aside.open')

    const clean = renderAside(snapshot, { onOpenSidebar: () => {} })
    expect(clean).not.toContain('panel.staleRead')
    expect(clean).not.toContain('data-dsh-mission-aside-stale')
  })
})
