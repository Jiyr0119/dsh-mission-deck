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
  counts: { evidence: 4, measured: 3, self: 1, stale: 1, unverifiable: 1 },
}

const t = (key: string): string => key

/** Render the chat card for a snapshot; `compact` mirrors the toolview registration. */
function renderCard(value: MissionSnapshot, compact = false): string {
  return renderToStaticMarkup(
    <MissionCard
      phase="result"
      compact={compact}
      t={t}
      block={{ content: [{ type: 'text', text: JSON.stringify(value) }] }}
    />,
  )
}

/** Slice the one acceptance row that contains `text` out of the rendered full card. */
function acceptanceRow(html: string, text: string): string {
  const at = html.indexOf(`>${text}<`)
  expect(at).toBeGreaterThan(-1)
  const start = html.lastIndexOf('<div data-dsh-acceptance-row', at)
  const end = html.indexOf('</div>', at)
  return html.slice(start, end)
}

/** Slice the one evidence row that contains `ref` out of the rendered full card. */
function evidenceRow(html: string, ref: string): string {
  const at = html.indexOf(`>${ref}<`)
  expect(at).toBeGreaterThan(-1)
  const start = html.lastIndexOf('<div data-dsh-evidence-row', at)
  const end = html.indexOf('</div>', at)
  return html.slice(start, end)
}

/** Read one evidence metric value rendered as `<span>label</span><span>value</span>`. */
function metricValue(html: string, key: string): string {
  const label = html.indexOf(`<span>${key}</span>`)
  expect(label).toBeGreaterThan(-1)
  const next = html.indexOf('<span', label + key.length + 13)
  const open = html.indexOf('>', next)
  const close = html.indexOf('</span>', open)
  return html.slice(open + 1, close)
}

describe('MissionCard', () => {
  it('renders the goal, criteria, evidence and counts', () => {
    const html = renderCard(snapshot)
    expect(html).toContain('把搜索延迟降到 200ms 内')
    expect(html).toContain('p95 &lt; 200ms')
    expect(html).toContain('node --test test/search.test.mjs')
    expect(html).toContain('card.self')
    expect(html).toContain('card.stale')
    expect(html).not.toContain('data-dsh-mission-compact')
  })

  it('shows the unverifiable state on acceptance rows, evidence rows and counts', () => {
    const html = renderCard(snapshot)
    // The unverifiable criterion uses the "?" mark and the localized tail.
    expect(html).toContain('旧提交的测试回执可用')
    expect(html).toContain('>?<')
    expect(html).toContain('node --test test/legacy.test.mjs')
    // Acceptance tail, evidence meta and the counts line all read card.unverifiable.
    expect(html).toContain('card.unverifiable')
    expect(metricValue(html, 'card.unverifiable')).toBe('1')
    // The covered, self-report and stale rows keep their existing marks/labels.
    expect(html).toContain('>✓<')
    expect(html).toContain('>~<')
    expect(html).toContain('>○<')
  })

  it('orders acceptance reasons as covered > expired > selfOnly > unverifiable > no evidence', () => {
    const mixed: MissionSnapshot = {
      ...snapshot,
      uncovered: [2, 3, 4, 5],
      acceptance: [
        { id: 1, text: '命中已覆盖', covered: true, evidence: ['run_18'], selfOnly: false, expired: false, unverifiable: true },
        { id: 2, text: '过期且不可验证', covered: false, evidence: ['run_old'], selfOnly: false, expired: true, unverifiable: true },
        { id: 3, text: '自述且不可验证', covered: false, evidence: ['自述'], selfOnly: true, expired: false, unverifiable: true },
        { id: 4, text: '仅不可验证', covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: true },
        { id: 5, text: '完全没有证据', covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: false },
      ],
      evidence: [],
      counts: { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 },
    }
    const html = renderCard(mixed)

    const covered = acceptanceRow(html, '命中已覆盖')
    expect(covered).toContain('>✓<')
    expect(covered).toContain('run_18')
    expect(covered).not.toContain('card.unverifiable')

    const expired = acceptanceRow(html, '过期且不可验证')
    expect(expired).toContain('>!<')
    expect(expired).toContain('card.expired')
    expect(expired).not.toContain('card.unverifiable')

    const self = acceptanceRow(html, '自述且不可验证')
    expect(self).toContain('>~<')
    expect(self).toContain('card.self')
    expect(self).not.toContain('card.unverifiable')

    const unverifiable = acceptanceRow(html, '仅不可验证')
    expect(unverifiable).toContain('>?<')
    expect(unverifiable).toContain('card.unverifiable')

    const none = acceptanceRow(html, '完全没有证据')
    expect(none).toContain('>○<')
    expect(none).toContain('card.noEvidence')
    expect(none).not.toContain('card.unverifiable')
  })

  it('orders evidence labels as stale > unverifiable > self-report > measured', () => {
    const mixed: MissionSnapshot = {
      ...snapshot,
      acceptance: snapshot.acceptance.slice(0, 1),
      evidence: [
        { id: 'e-1', kind: 'test', ref: 'stale-and-unverifiable', tip: 'oldsha', note: null, self: false, stale: true, unverifiable: true, at: '2026-12-18T00:00:01.000Z' },
        { id: 'e-2', kind: 'test', ref: 'unverifiable-and-self', tip: null, note: null, self: true, stale: false, unverifiable: true, at: '2026-12-18T00:00:02.000Z' },
        { id: 'e-3', kind: 'note', ref: 'self-only', tip: null, note: null, self: true, stale: false, unverifiable: false, at: '2026-12-18T00:00:03.000Z' },
        { id: 'e-4', kind: 'test', ref: 'measured-only', tip: 'abc1234', note: null, self: false, stale: false, unverifiable: false, at: '2026-12-18T00:00:04.000Z' },
      ],
      counts: { evidence: 4, measured: 2, self: 2, stale: 1, unverifiable: 2 },
    }
    const html = renderCard(mixed)

    const stale = evidenceRow(html, 'stale-and-unverifiable')
    expect(stale).toContain('card.stale')
    expect(stale).not.toContain('card.unverifiable')

    const unverifiable = evidenceRow(html, 'unverifiable-and-self')
    expect(unverifiable).toContain('card.unverifiable')
    expect(unverifiable).not.toContain('card.self')

    const self = evidenceRow(html, 'self-only')
    expect(self).toContain('card.self')
    expect(self).not.toContain('card.unverifiable')

    const measured = evidenceRow(html, 'measured-only')
    expect(measured).toContain('abc1234')
    expect(measured).not.toContain('card.stale')
    expect(measured).not.toContain('card.unverifiable')
    expect(measured).not.toContain('card.self')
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
    const html = renderCard(empty)
    expect(html).toContain('card.empty')
    expect(html).not.toContain('把搜索延迟降到 200ms 内')
    // Compact mode shares the same fallback.
    expect(renderCard(empty, true)).toContain('card.empty')
  })

  it('renders compact mode as one summary line without criteria or evidence details', () => {
    const full = renderCard(snapshot)
    const compact = renderCard(snapshot, true)
    expect(compact).toContain('data-dsh-mission-compact')
    // Summary: status chip, goal, coverage count, evidence count, unverifiable count.
    expect(compact).toContain('status.active')
    expect(compact).toContain('把搜索延迟降到 200ms 内')
    expect(compact).toContain('card.acceptance 1/4')
    expect(compact).toContain('card.evidence 4')
    expect(compact).toContain('card.unverifiable 1')
    // No full acceptance rows and no evidence refs.
    expect(compact).not.toContain('p95 &lt; 200ms')
    expect(compact).not.toContain('README 更新')
    expect(compact).not.toContain('47 个测试全绿')
    expect(compact).not.toContain('旧提交的测试回执可用')
    expect(compact).not.toContain('node --test test/search.test.mjs')
    expect(compact).not.toContain('refactor: tenant scoped read')
    expect(compact).not.toContain('>?<')
    // The summary is substantially smaller than the full card.
    expect(compact.length).toBeLessThan(full.length)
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
    expect(metricValue(html, 'card.unverifiable')).toBe('0')
    expect(html).not.toContain('NaN')
    expect(html).not.toContain('undefined')
    // The old row fallbacks still apply; no "?" unverifiable mark.
    expect(html).toContain('card.noEvidence')
    expect(html).not.toContain('>?<')
    expect(html).toContain('把搜索延迟降到 200ms 内')

    const compact = renderCard(legacy as unknown as MissionSnapshot, true)
    expect(compact).toContain('card.acceptance 1/4')
    expect(compact).toContain('card.evidence 4')
    expect(compact).not.toContain('card.unverifiable 1')
    expect(compact).not.toContain('NaN')
  })

  it('treats undefined unverifiable fields as false/0 in the shared views', () => {
    const legacy = {
      ...snapshot,
      acceptance: snapshot.acceptance.map(({ unverifiable: _unverifiable, ...rest }) => rest),
      evidence: snapshot.evidence.map(({ unverifiable: _unverifiable, ...rest }) => rest),
      counts: { evidence: 4, measured: 3, self: 1, stale: 1 },
    } as unknown as MissionSnapshot

    const html = renderToStaticMarkup(<MissionCardView snapshot={legacy} t={t} />)
    expect(metricValue(html, 'card.unverifiable')).toBe('0')
    expect(html).not.toContain('>?<')
    expect(html).toContain('card.noEvidence')
    expect(html).not.toContain('NaN')

    const compact = renderToStaticMarkup(<MissionCompactView snapshot={legacy} t={t} />)
    expect(compact).toContain('card.acceptance 1/4')
    expect(compact).toContain('card.evidence 4')
    expect(compact).not.toContain('card.unverifiable 1')
  })
})

describe('chat tool card wiring', () => {
  it('registers full cards for status/close and compact summaries for the other card tools', () => {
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

    // Deliberate checkpoints keep the full card.
    for (const tool of ['mission_status', 'mission_close']) {
      const html = render(tool)
      expect(html).toContain('p95 &lt; 200ms')
      expect(html).toContain('node --test test/search.test.mjs')
      expect(html).not.toContain('data-dsh-mission-compact')
    }

    // High-frequency bookkeeping tools render the compact summary.
    for (const tool of ['mission_start', 'mission_evidence', 'mission_plan', 'mission_review']) {
      const html = render(tool)
      expect(html).toContain('data-dsh-mission-compact')
      expect(html).toContain('把搜索延迟降到 200ms 内')
      expect(html).toContain('card.acceptance 1/4')
      expect(html).toContain('card.evidence 4')
      expect(html).toContain('card.unverifiable 1')
      expect(html).not.toContain('p95 &lt; 200ms')
      expect(html).not.toContain('node --test test/search.test.mjs')
    }
  })
})
