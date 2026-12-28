import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MissionDockView, dockVisible } from '../src/client/dock'
import { emptySnapshot, type MissionSnapshot } from '../src/shared'

const t = (key: string): string => key

const open: MissionSnapshot = {
  v: 1,
  id: 'm-1',
  goal: '把搜索延迟降到 200ms 内',
  status: 'active',
  closed: false,
  outcome: null,
  summary: null,
  history: [],
  canClose: false,
  uncovered: [2],
  plan: null,
  acceptedBy: null,
  resumedFrom: null,
  review: null,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:01.000Z',
  acceptance: [
    { id: 1, text: 'p95 < 200ms', covered: true, evidence: ['run_18'], selfOnly: false, expired: false, unverifiable: false },
    { id: 2, text: 'README 更新', covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: true },
  ],
  evidence: [],
  counts: { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 },
}

/** Render the pure strip view without the polling hook. */
function renderView(snapshot: MissionSnapshot | null, onOpen?: () => void): string {
  return renderToStaticMarkup(<MissionDockView snapshot={snapshot} t={t} onOpen={onOpen} />)
}

describe('dockVisible', () => {
  it('shows the strip while a mission is open', () => {
    expect(dockVisible(open)).toBe(true)
  })

  it('keeps a delivered-but-not-closed mission visible as ready to close', () => {
    expect(dockVisible({ ...open, status: 'delivered' })).toBe(true)
  })

  it('hides the strip when there is no mission', () => {
    expect(dockVisible(null)).toBe(false)
    expect(dockVisible(emptySnapshot())).toBe(false)
    expect(dockVisible({ ...open, empty: true })).toBe(false)
  })

  it('hides the strip once the mission is closed', () => {
    expect(dockVisible({ ...open, closed: true, outcome: 'delivered' })).toBe(false)
    expect(dockVisible({ ...open, closed: true, outcome: 'partial' })).toBe(false)
    expect(dockVisible({ ...open, closed: true, outcome: 'abandoned' })).toBe(false)
    // A read that falls back to the most recently closed mission still hides the strip.
    const fallback: MissionSnapshot = { ...open, closed: true, status: 'delivered', outcome: 'delivered', acceptedBy: 'auto' }
    expect(dockVisible(fallback)).toBe(false)
  })
})

describe('MissionDockView', () => {
  it('renders status, goal, coverage and the manual open button for an open mission', () => {
    const html = renderView(open)
    expect(html).toContain('data-dsh-mission-dock')
    expect(html).toContain('dock.label')
    expect(html).toContain('status.active')
    expect(html).toContain('把搜索延迟降到 200ms 内')
    expect(html).toContain('1/2')
    expect(html).toContain('dock.open')
    expect(html).not.toContain('status.delivered')
  })

  it('shows the ready state for a delivered mission that is not closed yet', () => {
    const html = renderView({ ...open, status: 'delivered' })
    expect(html).toContain('status.ready')
    expect(html).toContain('data-dsh-mission-dock')
  })

  it('renders nothing when the snapshot is absent, empty or closed', () => {
    expect(renderView(null)).toBe('')
    expect(renderView(emptySnapshot())).toBe('')
    for (const outcome of ['delivered', 'partial', 'abandoned'] as const) {
      const closed: MissionSnapshot = { ...open, closed: true, outcome, status: outcome === 'delivered' ? 'delivered' : 'active' }
      expect(renderView(closed)).toBe('')
    }
  })

  it('does not call the open action while rendering', () => {
    let calls = 0
    const html = renderView(open, () => { calls += 1 })
    expect(html).toContain('dock.open')
    expect(calls).toBe(0)
  })

  it('uses the composer width variables so it aligns with the Service Console dock', () => {
    const html = renderView(open)
    expect(html).toContain('--dsh-composer-side-clearance')
    expect(html).toContain('--dsh-composer-card-max-width')
    expect(html).toContain('--dsh-composer-dock-inset')
    expect(html).toContain('margin:0 auto')
  })
})

describe('dock auto-open removal', () => {
  it('has no auto-open effect or per-session opened marker; only the button opens the card', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/dock.tsx'), 'utf8')
    expect(source).not.toContain('openedFor')
    expect(source).not.toContain('openTab')
    // The only call into the open ref is the button path handed to the view.
    expect(source.match(/openRef\.current\?\.\(\)/gu) ?? []).toHaveLength(1)
    expect(source).toContain('onOpen={() => openRef.current?.()}')
  })
})
