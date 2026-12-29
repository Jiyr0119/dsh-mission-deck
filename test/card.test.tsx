import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MissionCard, MissionCardView, MissionCompactView, type ToolviewProps } from '../src/client/card'
import { apply } from '../src/client/index'
import { CARD_TOOL_NAMES, type MissionSnapshot } from '../src/shared'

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
  uncovered: [2, 3, 4],
  plan: null,
  acceptedBy: null,
  resumedFrom: null,
  review: null,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:01.000Z',
  acceptance: [
    { id: 1, text: 'p95 < 200ms', covered: true, evidence: ['run_18'], selfOnly: false, expired: false, unverifiable: false },
    { id: 2, text: 'README 更新', covered: false, evidence: ['自述'], selfOnly: true, expired: false, unverifiable: false },
    { id: 3, text: '47 个测试全绿', covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: false },
    { id: 4, text: '旧提交的测试回执可用', covered: false, evidence: ['e-4'], selfOnly: false, expired: false, unverifiable: true },
  ],
  evidence: [
    { id: 'e-1', kind: 'test', ref: 'node --test test/search.test.mjs', tip: 'aaaaaaa', note: null, self: false, stale: false, unverifiable: false, at: '2026-12-18T00:00:01.000Z' },
    { id: 'e-2', kind: 'note', ref: 'README 已更新', tip: null, note: '我改了 README', self: true, stale: false, unverifiable: false, at: '2026-12-18T00:00:02.000Z' },
    { id: 'e-3', kind: 'commit', ref: 'refactor: tenant scoped read', tip: 'c4d9e21', note: null, self: false, stale: true, unverifiable: false, at: '2026-12-18T00:00:03.000Z' },
    { id: 'e-4', kind: 'test', ref: 'node --test test/legacy.test.mjs', tip: null, note: null, self: false, stale: false, unverifiable: true, at: '2026-12-18T00:00:04.000Z' },
  ],
  // Measured 1 + self 1 + stale 1 + unverifiable 1 = 4 records.
  counts: { evidence: 4, measured: 1, self: 1, stale: 1, unverifiable: 1 },
}

/**
 * `t=key`, except for the keys whose own text carries placeholders: those keep their
 * placeholders so the test can observe the substitution without depending on Chinese
 * or English copy.
 */
const t = (key: string): string => {
  if (key === 'next.short.uncovered') return 'next uncovered {n}'
  if (key === 'next.short.closed') return 'frozen {outcome}'
  if (key === 'card.summaryCounts') return '{acceptance} criteria · {evidence} evidence items'
  return key
}

/** Render the chat card for a snapshot; `compact` mirrors the toolview registration. */
function renderCard(
  value: MissionSnapshot,
  options: { compact?: boolean; onOpenCurrent?: () => void } = {},
): string {
  return renderToStaticMarkup(
    <MissionCard
      phase="result"
      compact={options.compact}
      t={t}
      onOpenCurrent={options.onOpenCurrent}
      block={{ content: [{ type: 'text', text: JSON.stringify(value) }] }}
    />,
  )
}

/** Read one snapshot count rendered as `<span data-dsh-mission-count="kind">label <b>N</b></span>`. */
function countValue(html: string, kind: string): string {
  const at = html.indexOf(`data-dsh-mission-count="${kind}"`)
  expect(at).toBeGreaterThan(-1)
  const b = html.indexOf('<b', at)
  expect(b).toBeGreaterThan(-1)
  const open = html.indexOf('>', b)
  const close = html.indexOf('</b>', open)
  return html.slice(open + 1, close)
}

/** Read one static acceptance cell's tone and mark by its acceptance id. */
function cellInfo(html: string, acc: number): { tone: string; mark: string } {
  const match = new RegExp(`data-acc="${acc}"[^>]*?data-tone="([a-z]+)"[^>]*>[\\s\\S]*?<span[^>]*>([^<]+)</span>`, 'u').exec(html)
  expect(match).not.toBeNull()
  return { tone: match![1]!, mark: match![2]! }
}

/** Add one review verdict to the base snapshot. */
function withReview(review: NonNullable<MissionSnapshot['review']>): MissionSnapshot {
  return { ...snapshot, review, closePolicy: { acceptance: 'auto', review: 'required' } }
}

/** A snapshot where every criterion is covered. */
function allCovered(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return {
    ...snapshot,
    status: 'delivered',
    canClose: true,
    uncovered: [],
    acceptance: snapshot.acceptance.map((item) => ({
      ...item,
      covered: true,
      selfOnly: false,
      expired: false,
      unverifiable: false,
      evidence: ['run_18'],
    })),
    counts: { evidence: 4, measured: 4, self: 0, stale: 0, unverifiable: 0 },
    ...overrides,
  }
}

describe('MissionCard snapshot', () => {
  it('renders the header, goal, coverage ring and static acceptance cells', () => {
    const html = renderCard(snapshot)
    expect(html).toContain('data-dsh-mission-card')
    expect(html).toContain('data-dsh-mission-snapshot')
    expect(html).not.toContain('data-dsh-mission-compact')
    // Header: title + read-only snapshot badge + id + status chip.
    expect(html).toContain('tab.title')
    expect(html).toContain('card.snapshot')
    expect(html).toContain('title="m-1"')
    expect(html).toContain('status.active')
    // Goal label + text.
    expect(html).toContain('card.goal')
    expect(html).toContain('把搜索延迟降到 200ms 内')
    // 44px coverage ring with counts in the label.
    expect(html).toContain('data-dsh-mission-coverage-ring')
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="card.acceptance 1/4 · ring.attention 2 · ring.empty 1"')
    // Acceptance strip label and all four static cells.
    expect(html).toContain('card.acceptance · 1/4 ring.covered')
    expect((html.match(/data-acc="\d+"/gu) ?? []).length).toBe(4)
    expect(cellInfo(html, 1)).toEqual({ tone: 'green', mark: '✓' })
    expect(cellInfo(html, 2)).toEqual({ tone: 'amber', mark: '~' })
    expect(cellInfo(html, 3)).toEqual({ tone: 'neutral', mark: '○' })
    expect(cellInfo(html, 4)).toEqual({ tone: 'amber', mark: '?' })
    // Accessible label combines the section name, id and readable state.
    expect(html).toContain('aria-label="card.acceptance #4: card.unverifiable"')
    expect(html).toContain('aria-label="card.acceptance #2: card.self"')
    // Cells are static: no button around them.
    expect(html).not.toContain('<button')
  })

  it('renders the evidence composition and counts without any evidence detail rows', () => {
    const html = renderCard(snapshot)
    expect(html).toContain('data-dsh-mission-evidence-composition')
    expect(html).toContain('data-kind="measured" data-count="1"')
    expect(html).toContain('data-kind="self" data-count="1"')
    expect(html).toContain('data-kind="stale" data-count="1"')
    expect(html).toContain('data-kind="unverifiable" data-count="1"')
    expect(html).toContain('aria-label="card.evidence 4 · card.measured 1 · card.self 1 · card.stale 1 · card.unverifiable 1"')
    expect(countValue(html, 'evidence')).toBe('4')
    expect(countValue(html, 'measured')).toBe('1')
    expect(countValue(html, 'self')).toBe('1')
    expect(countValue(html, 'stale')).toBe('1')
    expect(countValue(html, 'unverifiable')).toBe('1')
    // The localized summary label is assembled from the snapshot counts.
    expect(html).toContain('aria-label="4 criteria · 4 evidence items"')

    // The snapshot is summary-only: no evidence refs, no acceptance texts, no old
    // evidence/acceptance/plan/history sections and no copy/open/show-all controls.
    expect(html).not.toContain('node --test test/search.test.mjs')
    expect(html).not.toContain('README 已更新')
    expect(html).not.toContain('refactor: tenant scoped read')
    expect(html).not.toContain('node --test test/legacy.test.mjs')
    expect(html).not.toContain('p95 &lt; 200ms')
    expect(html).not.toContain('README 更新')
    expect(html).not.toContain('47 个测试全绿')
    expect(html).not.toContain('旧提交的测试回执可用')
    expect(html).not.toContain('data-dsh-mission-evidence=""')
    expect(html).not.toContain('data-dsh-mission-evidence-row')
    expect(html).not.toContain('data-dsh-evidence-row')
    expect(html).not.toContain('data-dsh-mission-acceptance')
    expect(html).not.toContain('data-dsh-acceptance-row')
    expect(html).not.toContain('data-dsh-mission-plan')
    expect(html).not.toContain('data-dsh-mission-history')
    expect(html).not.toContain('ev.copy')
    expect(html).not.toContain('ev.open')
    expect(html).not.toContain('ev.showAll')
    expect(html).not.toContain('ev.collapse')
    expect(html).not.toContain('card.plan')
    expect(html).not.toContain('card.history')
    expect(html).not.toContain('card.basis')
    // The footnote explains that the snapshot is separate from the live sidebar.
    expect(html).toContain('data-dsh-mission-snapshot-note')
    expect(html).toContain('card.snapshotNote')
  })

  it('renders the snapshot CTA only with onOpenCurrent and never calls it while rendering', () => {
    let calls = 0
    const withCta = renderCard(snapshot, { onOpenCurrent: () => { calls += 1 } })
    expect(calls).toBe(0)
    expect(withCta).toContain('data-dsh-mission-open-current')
    expect(withCta).toContain('card.openCurrent')
    expect(withCta).toContain('type="button"')
    expect((withCta.match(/<button/gu) ?? []).length).toBe(1)

    const withoutCta = renderCard(snapshot)
    expect(withoutCta).not.toContain('data-dsh-mission-open-current')
    expect(withoutCta).not.toContain('card.openCurrent')
    expect(withoutCta).not.toContain('<button')
    expect(withoutCta).toContain('card.snapshotNote')
  })

  it('shows the closed outcome with a frozen next-step line', () => {
    const partial = renderCard({ ...snapshot, closed: true, outcome: 'partial', summary: '部分交付' })
    expect(partial).toContain('status.partial')
    expect(partial).toContain('frozen status.partial')
    expect(partial).toContain('data-dsh-mission-snapshot-next')
    expect(partial).toContain('data-tone="neutral"')
    expect(partial).toContain('把搜索延迟降到 200ms 内')
    expect(partial).not.toContain('next uncovered')

    const delivered = renderCard({ ...snapshot, closed: true, outcome: 'delivered' })
    expect(delivered).toContain('status.delivered')
    expect(delivered).toContain('frozen status.delivered')

    const abandoned = renderCard({ ...snapshot, closed: true, outcome: 'abandoned' })
    expect(abandoned).toContain('status.abandoned')
    expect(abandoned).toContain('frozen status.abandoned')
  })

  it('maps next-step kinds onto the short summary line', () => {
    // Uncovered: n = number of uncovered criteria.
    const uncovered = renderCard(snapshot)
    expect(uncovered).toContain('next uncovered 3')
    expect(uncovered).toContain('data-dsh-mission-snapshot-next')
    expect(uncovered).toContain('data-tone="amber"')

    // Ready to close.
    const ready = renderCard(allCovered())
    expect(ready).toContain('status.ready')
    expect(ready).toContain('next.short.ready')
    expect(ready).toContain('data-tone="green"')

    // Covered but still waiting for review/confirmation.
    const waiting = renderCard(allCovered({ canClose: false }))
    expect(waiting).toContain('next.short.waiting.unknown')
    expect(waiting).toContain('data-tone="amber"')

    // Review states: objected (red), requested (amber) and stale (amber).
    const objected = renderCard(withReview({ status: 'objected', fresh: true, reviewer: 'r-1', at: '2026-12-18T00:00:05.000Z', reason: '缺少回归测试', fix: '补一条测试' }))
    expect(objected).toContain('next.short.review.objected')
    expect(objected).toContain('data-tone="red"')
    expect(objected).toContain('title="缺少回归测试 · 补一条测试"')

    const requested = renderCard(withReview({ status: 'requested', fresh: true, reviewer: null, at: '2026-12-18T00:00:05.000Z', reason: null, fix: null }))
    expect(requested).toContain('next.short.review.requested')
    expect(requested).toContain('data-tone="amber"')
    expect(requested).not.toContain('title=" · "')

    const stale = renderCard(withReview({ status: 'passed', fresh: false, reviewer: 'r-1', at: '2026-12-18T00:00:05.000Z', reason: null, fix: null }))
    expect(stale).toContain('next.short.review.stale')
    expect(stale).toContain('data-tone="amber"')
  })

  it('renders compact mode as one summary line without details or the snapshot CTA', () => {
    const full = renderCard(snapshot)
    const compact = renderCard(snapshot, { compact: true, onOpenCurrent: () => {} })
    expect(compact).toContain('data-dsh-mission-compact')
    // Summary: status chip, goal, coverage count, evidence count, unverifiable count.
    expect(compact).toContain('status.active')
    expect(compact).toContain('把搜索延迟降到 200ms 内')
    expect(compact).toContain('card.acceptance 1/4')
    expect(compact).toContain('card.evidence 4')
    expect(compact).toContain('card.unverifiable 1')
    // Compact keeps only the summary: no snapshot card, cells, ring or CTA.
    expect(compact).not.toContain('data-dsh-mission-card')
    expect(compact).not.toContain('card.snapshot')
    expect(compact).not.toContain('data-dsh-mission-coverage-ring')
    expect(compact).not.toContain('data-dsh-mission-open-current')
    expect(compact).not.toContain('card.openCurrent')
    expect(compact).not.toContain('p95 &lt; 200ms')
    expect(compact).not.toContain('node --test test/search.test.mjs')
    expect(compact).not.toContain('>?<')
    // The summary is substantially smaller than the full card.
    expect(compact.length).toBeLessThan(full.length)
  })

  it('shows a running line before the result settles and plain text for unreadable results', () => {
    const running = renderToStaticMarkup(<MissionCard phase="start" t={t} />)
    expect(running).toContain('card.running')

    const unreadable = renderToStaticMarkup(
      <MissionCard phase="result" t={t} block={{ content: [{ type: 'text', text: 'not a snapshot' }] }} />,
    )
    expect(unreadable).toContain('not a snapshot')
  })

  it('renders the empty-state line instead of an empty card', () => {
    const empty: MissionSnapshot = { ...snapshot, empty: true, acceptance: [], evidence: [] }
    const html = renderCard(empty)
    expect(html).toContain('card.empty')
    expect(html).not.toContain('把搜索延迟降到 200ms 内')
    expect(html).not.toContain('data-dsh-mission-card')
    // Compact mode shares the same fallback.
    expect(renderCard(empty, { compact: true })).toContain('card.empty')
  })

  it('keeps the fallback lines in compact mode', () => {
    const running = renderToStaticMarkup(<MissionCard phase="start" compact t={t} />)
    expect(running).toContain('card.running')
    expect(running).not.toContain('data-dsh-mission-compact')

    const unreadable = renderToStaticMarkup(
      <MissionCard phase="result" compact t={t} block={{ content: [{ type: 'text', text: 'not a snapshot' }] }} />,
    )
    expect(unreadable).toContain('not a snapshot')
    expect(unreadable).not.toContain('data-dsh-mission-compact')
  })

  it('treats a legacy snapshot JSON without unverifiable fields as false/0', () => {
    const legacy = JSON.parse(JSON.stringify(snapshot)) as {
      acceptance: Record<string, unknown>[]
      evidence: Record<string, unknown>[]
      counts: Record<string, number>
    }
    for (const item of legacy.acceptance) delete item.unverifiable
    for (const record of legacy.evidence) delete record.unverifiable
    delete legacy.counts.unverifiable

    const html = renderCard(legacy as unknown as MissionSnapshot)
    // Missing counts default to zero instead of NaN/undefined.
    expect(countValue(html, 'unverifiable')).toBe('0')
    expect(html).not.toContain('NaN')
    expect(html).not.toContain('undefined')
    // Missing unverifiable flags read as "no evidence", not as the "?" warning mark.
    expect(html).not.toContain('>?<')
    expect(html).toContain('card.noEvidence')
    expect(cellInfo(html, 4)).toEqual({ tone: 'neutral', mark: '○' })
    expect(html).toContain('把搜索延迟降到 200ms 内')
    expect(html).toContain('data-dsh-mission-evidence-composition')

    const compact = renderCard(legacy as unknown as MissionSnapshot, { compact: true })
    expect(compact).toContain('card.acceptance 1/4')
    expect(compact).toContain('card.evidence 4')
    expect(compact).not.toContain('card.unverifiable 1')
    expect(compact).not.toContain('NaN')
  })

  it('treats undefined unverifiable fields as false/0 in the snapshot and compact views', () => {
    const legacy = {
      ...snapshot,
      acceptance: snapshot.acceptance.map(({ unverifiable: _unverifiable, ...rest }) => rest),
      evidence: snapshot.evidence.map(({ unverifiable: _unverifiable, ...rest }) => rest),
      counts: { evidence: 4, measured: 1, self: 1, stale: 1 },
    } as unknown as MissionSnapshot

    const html = renderCard(legacy)
    expect(countValue(html, 'unverifiable')).toBe('0')
    expect(html).not.toContain('>?<')
    expect(html).toContain('card.noEvidence')
    expect(html).not.toContain('NaN')

    const compact = renderToStaticMarkup(<MissionCompactView snapshot={legacy} t={t} />)
    expect(compact).toContain('card.acceptance 1/4')
    expect(compact).toContain('card.evidence 4')
    expect(compact).not.toContain('card.unverifiable 1')
  })

  it('keeps a 12-criteria / 14-evidence mission to a summary snapshot', () => {
    const acceptance = Array.from({ length: 12 }, (_, index) => {
      const id = index + 1
      if (id <= 8) {
        return { id, text: `acceptance-text-${id}`, covered: true, evidence: [`run_${id}`], selfOnly: false, expired: false, unverifiable: false }
      }
      if (id === 9) return { id, text: `acceptance-text-${id}`, covered: false, evidence: ['e-old'], selfOnly: false, expired: true, unverifiable: false }
      if (id === 10) return { id, text: `acceptance-text-${id}`, covered: false, evidence: ['自述'], selfOnly: true, expired: false, unverifiable: false }
      if (id === 11) return { id, text: `acceptance-text-${id}`, covered: false, evidence: ['e-11'], selfOnly: false, expired: false, unverifiable: true }
      return { id, text: `acceptance-text-${id}`, covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: false }
    })
    const evidence = Array.from({ length: 14 }, (_, index) => {
      const id = `e-${index + 1}`
      return {
        id,
        kind: 'test' as const,
        ref: `evidence-ref-${index + 1} node --test suite-${index + 1}`,
        tip: `${index + 1}`.padStart(7, 'a'),
        note: null,
        self: false,
        stale: false,
        unverifiable: false,
        at: '2026-12-18T00:00:01.000Z',
      }
    })
    const big: MissionSnapshot = {
      ...snapshot,
      id: 'm-big',
      goal: '把 12 条验收与 14 条证据压缩成一张只读快照',
      acceptance,
      evidence,
      uncovered: [9, 10, 11, 12],
      counts: { evidence: 14, measured: 10, self: 1, stale: 2, unverifiable: 1 },
    }
    const html = renderCard(big)
    // All 12 criteria still get a static cell, with their derived marks.
    expect((html.match(/data-acc="\d+"/gu) ?? []).length).toBe(12)
    expect(cellInfo(html, 8)).toEqual({ tone: 'green', mark: '✓' })
    expect(cellInfo(html, 9)).toEqual({ tone: 'amber', mark: '!' })
    expect(cellInfo(html, 10)).toEqual({ tone: 'amber', mark: '~' })
    expect(cellInfo(html, 11)).toEqual({ tone: 'amber', mark: '?' })
    expect(cellInfo(html, 12)).toEqual({ tone: 'neutral', mark: '○' })
    expect(html).toContain('card.acceptance · 8/12 ring.covered')
    expect(html).toContain('aria-label="card.acceptance 8/12 · ring.attention 3 · ring.empty 1"')
    // Evidence is summarized by counts only, even with 14 records.
    expect(countValue(html, 'evidence')).toBe('14')
    expect(countValue(html, 'measured')).toBe('10')
    expect(html).toContain('data-kind="measured" data-count="10"')
    expect(html).toContain('data-kind="stale" data-count="2"')
    expect(html).toContain('aria-label="12 criteria · 14 evidence items"')
    expect(html).toContain('next uncovered 4')
    // No evidence ref, command, acceptance text or row leaked into the chat snapshot.
    expect(html).not.toContain('evidence-ref-')
    expect(html).not.toContain('node --test')
    expect(html).not.toContain('acceptance-text-')
    expect(html).not.toContain('data-dsh-evidence-row')
    expect(html).not.toContain('data-dsh-mission-evidence=""')
    expect((html.match(/<button/gu) ?? []).length).toBe(0)
  })
})

describe('chat tool card wiring', () => {
  it('registers snapshot cards for status/close and compact summaries for the other card tools', () => {
    const registered = new Map<string, (props: ToolviewProps) => unknown>()
    const slots = {
      spec: () => ({ kind: 'keyed' as const }),
      entries: () => [],
      inject: (_name: string, callback: () => (() => void) | void) => callback(),
      register: (options: { name: string, key?: string }, component: (props: never) => unknown) => {
        if (options.name === 'tool.call.toolview' && typeof options.key === 'string') {
          registered.set(options.key, component as unknown as (props: ToolviewProps) => unknown)
        }
        return () => {}
      },
    }
    const ctx = {
      get: (name: string) => name === 'slots' ? slots : undefined,
      effect: (fn: () => (() => void) | void) => { fn(); return () => {} },
      inject: (_deps: string[], callback: (scope: unknown) => unknown) => { callback({}); return () => {} },
    }
    apply(ctx as Parameters<typeof apply>[0])

    // Every card tool gets a view; mission_verdict is not a card tool.
    expect([...registered.keys()].sort()).toEqual([...CARD_TOOL_NAMES].sort())
    expect(registered.has('mission_verdict')).toBe(false)

    const block = { content: [{ type: 'text' as const, text: JSON.stringify(snapshot) }] }
    const render = (tool: string): string => {
      const component = registered.get(tool)
      expect(component).toBeDefined()
      return renderToStaticMarkup(component?.({ phase: 'result', toolName: tool, t, block }) as never)
    }

    // Deliberate checkpoints render the read-only snapshot, wired to the shared open action.
    for (const tool of ['mission_status', 'mission_close']) {
      const html = render(tool)
      expect(html).toContain('data-dsh-mission-card')
      expect(html).toContain('data-dsh-mission-snapshot')
      expect(html).toContain('card.snapshot')
      expect(html).toContain('把搜索延迟降到 200ms 内')
      expect(html).toContain('data-dsh-mission-open-current')
      expect(html).toContain('card.openCurrent')
      expect(html).toContain('card.snapshotNote')
      // The snapshot never lists evidence rows or refs, even for the full-card tools.
      expect(html).not.toContain('data-dsh-mission-compact')
      expect(html).not.toContain('node --test test/search.test.mjs')
      expect(html).not.toContain('data-dsh-mission-evidence=""')
      expect(html).not.toContain('data-dsh-evidence-row')
    }

    // High-frequency bookkeeping tools render the compact summary and get no CTA.
    for (const tool of ['mission_start', 'mission_evidence', 'mission_plan', 'mission_review']) {
      const html = render(tool)
      expect(html).toContain('data-dsh-mission-compact')
      expect(html).toContain('把搜索延迟降到 200ms 内')
      expect(html).toContain('card.acceptance 1/4')
      expect(html).toContain('card.evidence 4')
      expect(html).toContain('card.unverifiable 1')
      expect(html).not.toContain('data-dsh-mission-card')
      expect(html).not.toContain('data-dsh-mission-open-current')
      expect(html).not.toContain('card.openCurrent')
      expect(html).not.toContain('p95 &lt; 200ms')
      expect(html).not.toContain('node --test test/search.test.mjs')
    }
  })
})

describe('MissionCardView direct rendering', () => {
  it('uses the default key fallback when no translate seat is supplied', () => {
    const html = renderToStaticMarkup(
      <MissionCardView snapshot={snapshot} t={(key) => key} onOpenCurrent={() => {}} />,
    )
    expect(html).toContain('data-dsh-mission-card')
    expect(html).toContain('card.openCurrent')
  })
})
