import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DICTS, LOCALE_IDS } from '../src/client/locales'
import {
  INITIAL_SELECTION,
  MissionPanel,
  MissionPanelView,
  TeamSection,
  liveSummaryOf,
  type MissionPanelViewProps,
  type PanelProps,
} from '../src/client/panel'
import {
  ACCEPTANCE_LIST_ID,
  EVIDENCE_LIST_ID,
  AcceptanceSection,
  EvidenceFocusBar,
  EvidenceSection,
  HistoryBlock,
  MissionOverview,
  NextStepBlock,
  PlanBlock,
  shortAt,
  type AcceptanceSectionProps,
  type EvidenceSectionProps,
} from '../src/client/sections'
import {
  emptySnapshot,
  emptyTeamView,
  type AcceptanceView,
  type EvidenceView,
  type MissionSnapshot,
  type PlanView,
  type ReviewView,
  type TeamView,
} from '../src/shared'

// ---------------------------------------------------------------------------
// Translators and fixtures
// ---------------------------------------------------------------------------

const tZh = (key: string): string => DICTS.zh[key] ?? key
const tEn = (key: string): string => DICTS.en[key] ?? key

const REPO_URL = 'https://github.com/Jiyr0119/dsh-mission-deck'

/** Host reads that must never run while rendering the panel statically. */
const never: PanelProps['snapshot'] = async () => ({ ok: false, code: 'unused', error: 'not read' })
const neverTeam: PanelProps['team'] = async () => ({ ok: false, code: 'unused', error: 'not read' })

/** Render the real panel once; effects (polling) do not run under static markup. */
function renderPanel(translator: (key: string) => string, sessionId: string | null = 's-1'): string {
  return renderToStaticMarkup(
    <MissionPanel sessionId={sessionId ?? undefined} t={translator} snapshot={never} team={neverTeam} />,
  )
}

const ACCEPTANCE_TEXT = [
  '验收项可点选，并高亮其关联证据',
  '证据列表可展开查看全部，计数与行数一致',
  '状态统计可点击筛选证据',
  '下一步能指出未覆盖项及原因',
  '文件证据可在右侧栏打开到指定行',
  '切换会话不残留旧卡并正确恢复',
  '浅色与深色主题对比度达标',
  '280/600/1280 宽度无横向溢出',
] as const

function makeEvidence(id: string, overrides: Partial<EvidenceView> = {}): EvidenceView {
  return {
    id,
    kind: 'test',
    ref: `ref ${id}`,
    tip: 'aaaaaaa',
    note: null,
    self: false,
    stale: false,
    unverifiable: false,
    acceptance: [],
    at: '2026-12-29T09:00:00',
    ...overrides,
  }
}

function makeAcceptance(id: number, overrides: Partial<AcceptanceView> = {}): AcceptanceView {
  return {
    id,
    text: ACCEPTANCE_TEXT[id - 1] ?? `验收 ${id}`,
    covered: false,
    evidence: [],
    selfOnly: false,
    expired: false,
    unverifiable: false,
    ...overrides,
  }
}

const PLAN: PlanView = {
  planId: 1,
  status: 'recorded',
  basis: '补齐任务卡联动',
  steps: [
    { id: 's1', text: '右侧栏收口为唯一实时完整卡' },
    { id: 's2', text: '验收行与证据双向联动' },
    { id: 's3', text: '悬浮面板收成当前任务摘要' },
    { id: 's4', text: '任务条直达右侧栏，聊天卡降级为快照' },
  ],
}

const HISTORY: MissionSnapshot['history'] = [
  { id: 'm-prev1', goal: '统一覆盖环与证据构成条的分段配色', outcome: 'delivered', closed: true, createdAt: '2026-12-24T10:00:00', closedAt: '2026-12-24T18:00:00', covered: 6, total: 6 },
  { id: 'm-prev2', goal: '给验收列表加筛选，并在切换会话时保留选中状态', outcome: 'partial', closed: true, createdAt: '2026-12-19T10:00:00', closedAt: '2026-12-19T18:00:00', covered: 3, total: 5 },
]

/** Scenario A evidence: 12 records, measured 8 / self 1 / stale 2 / unverifiable 1. */
function activeEvidence(): EvidenceView[] {
  return [
    makeEvidence('e1', { ref: 'pnpm test -- linkage', tip: 'a1f3c9d', at: '2026-12-29T09:42:00', note: '验收联动 14 项通过；点选 #1 后证据只保留关联项', acceptance: [1] }),
    makeEvidence('e2', { kind: 'file', ref: 'src/client/sections.tsx:232', tip: 'b7d20e4', at: '2026-12-29T09:58:00', note: '验收行整行改为 button，选中态用 aria-pressed 暴露', acceptance: [1] }),
    makeEvidence('e3', { kind: 'note', ref: '进展记录 · 12-29', tip: null, at: '2026-12-29T10:12:00', note: '自述：列表已支持显示全部，待补自动化验证', self: true, acceptance: [2] }),
    makeEvidence('e4', { kind: 'commit', ref: 'feat(mission): evidence filter chips', tip: 'c4e81a7', at: '2026-12-29T10:31:00', note: '筛选 chips 与计数同源；切换后保留验收选中', acceptance: [3] }),
    makeEvidence('e5', { ref: 'pnpm vitest run filter-chips', tip: 'd92b6f0', at: '2026-12-29T10:44:00', note: '5 个筛选分支、计数与 aria-pressed 均通过', acceptance: [3] }),
    makeEvidence('e6', { ref: 'pnpm test -- next-step', tip: 'e3a5c11', at: '2026-12-28T21:18:00', note: '对应旧提交 e3a5c11；HEAD 已变化，需重新实测', stale: true, acceptance: [4] }),
    makeEvidence('e7', { kind: 'file', ref: 'src/client/panel.tsx:418', tip: 'f6b0d23', at: '2026-12-28T21:40:00', note: '对应旧提交 f6b0d23；HEAD 已变化，需重新实测', stale: true, acceptance: [4] }),
    makeEvidence('e8', { kind: 'file', ref: 'src/client/sections.tsx:352', tip: '0a9c7e2', at: '2026-12-29T11:03:00', note: 'file 证据行动作接入右侧栏文件预览，定位到 :line', acceptance: [5] }),
    makeEvidence('e9', { kind: 'review', ref: 'review: v0.10 证据联动走查', tip: '1c4f8b9', at: '2026-12-29T11:26:00', note: '走查通过：复制、空状态与联动路径可用；文件打开定位见 e8 实现', acceptance: [5] }),
    makeEvidence('e10', { ref: 'pnpm test -- theme-contrast', tip: '2d7e6a5', at: '2026-12-29T11:48:00', note: '浅/深两套 token 共 42 组文本对比度全部 ≥ 4.5:1', acceptance: [7] }),
    makeEvidence('e11', { ref: 'pnpm test -- responsive', tip: '3e8a1c4', at: '2026-12-29T12:06:00', note: '375 / 900 / 1280 三档无横向溢出', acceptance: [8] }),
    makeEvidence('e12', { ref: 'pnpm test -- overflow-trace', tip: null, at: '2026-12-29T12:20:00', note: '缺少提交指纹，无法定位到具体版本', unverifiable: true, acceptance: [8] }),
  ]
}

/** Scenario A acceptance: 5/8 covered (#2 selfOnly, #4 expired, #6 no evidence). */
function activeAcceptance(): AcceptanceView[] {
  return [
    makeAcceptance(1, { covered: true, evidence: ['pnpm test -- linkage', 'src/client/sections.tsx:232'] }),
    makeAcceptance(2, { selfOnly: true, evidence: ['自述'] }),
    makeAcceptance(3, { covered: true, evidence: ['feat(mission): evidence filter chips', 'pnpm vitest run filter-chips'] }),
    makeAcceptance(4, { expired: true, evidence: ['pnpm test -- next-step', 'src/client/panel.tsx:418'] }),
    makeAcceptance(5, { covered: true, evidence: ['src/client/sections.tsx:352', 'review: v0.10 证据联动走查'] }),
    makeAcceptance(6),
    makeAcceptance(7, { covered: true, evidence: ['pnpm test -- theme-contrast'] }),
    makeAcceptance(8, { covered: true, evidence: ['pnpm test -- responsive', 'pnpm test -- overflow-trace'] }),
  ]
}

/** Scenario A: 5/8 mixed, 12 evidence records, plan and history present. */
function activeSnapshot(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return {
    v: 1,
    id: 'm-v010',
    goal: '把任务卡改成 v0.10 联动界面：右侧栏做唯一实时完整卡，悬浮面板收成摘要，任务条与聊天卡直达任务卡。',
    status: 'active',
    closed: false,
    outcome: null,
    summary: null,
    createdAt: '2026-12-29T09:00:00',
    updatedAt: '2026-12-29T12:20:00',
    acceptance: activeAcceptance(),
    evidence: activeEvidence(),
    history: HISTORY,
    canClose: false,
    uncovered: [2, 4, 6],
    plan: PLAN,
    acceptedBy: null,
    resumedFrom: null,
    review: null,
    counts: { evidence: 12, measured: 8, self: 1, stale: 2, unverifiable: 1 },
    ...overrides,
  }
}

/** Scenario B/C evidence: 14 records, measured 13 / self 1 (all stale/unknown re-tested). */
function readyEvidence(): EvidenceView[] {
  return activeEvidence().map((record) => {
    if (record.id === 'e6') return { ...record, stale: false, tip: '4f2c9a8', at: '2026-12-29T13:02:00', note: '补齐后复测通过：3 种未覆盖原因都能指向对应验收' }
    if (record.id === 'e7') return { ...record, stale: false, tip: '5a1d7c3', at: '2026-12-29T13:10:00', note: '下一步区补上空态与复核分支，文件定位到 panel.tsx:418' }
    if (record.id === 'e12') return { ...record, unverifiable: false, tip: '9f3c2a1', at: '2026-12-29T13:20:00', note: '补上提交指纹，可定位到具体构建；覆盖环 12 段内无溢出' }
    return record
  }).concat([
    makeEvidence('e13', { ref: 'pnpm test -- session-restore', tip: '6b8e4d2', at: '2026-12-29T13:34:00', note: '切换会话后旧卡选中态清空，恢复为新会话快照', acceptance: [6] }),
    makeEvidence('e14', { ref: 'pnpm test -- show-all', tip: '7c2a9e5', at: '2026-12-29T13:42:00', note: '显示全部 14 条与计数一致；筛选后自动展开全部匹配项', acceptance: [2] }),
  ])
}

/** Scenario B/C acceptance: 8/8 covered. */
function readyAcceptance(): AcceptanceView[] {
  return activeAcceptance().map((item) => {
    if (item.id === 2) return { ...item, covered: true, selfOnly: false, evidence: ['自述', 'pnpm test -- show-all'] }
    if (item.id === 4) return { ...item, covered: true, expired: false }
    if (item.id === 6) return { ...item, covered: true, evidence: ['pnpm test -- session-restore'] }
    return item
  })
}

/** Scenario B: 8/8 covered, can close, 14 evidence records. */
function readySnapshot(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return activeSnapshot({
    status: 'delivered',
    canClose: true,
    uncovered: [],
    acceptance: readyAcceptance(),
    evidence: readyEvidence(),
    counts: { evidence: 14, measured: 13, self: 1, stale: 0, unverifiable: 0 },
    updatedAt: '2026-12-29T13:42:00',
    ...overrides,
  })
}

function makeReview(overrides: Partial<ReviewView> = {}): ReviewView {
  return {
    status: 'objected',
    fresh: true,
    reviewer: 'r-1',
    at: '2026-12-29T13:50:00',
    reason: null,
    fix: null,
    ...overrides,
  }
}

/** Scenario C: 8/8 covered, review objected with reason and fix. */
function objectedSnapshot(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return readySnapshot({
    canClose: false,
    closePolicy: { acceptance: 'auto', review: 'required' },
    review: makeReview({
      reason: '验收 #5 只验证了「打开」按钮的 toast 提示，没有断言右侧栏文件预览真的定位到 src/client/sections.tsx:352。',
      fix: '补一条 e2e：点击 e8 的「打开」后，右侧栏文件预览可见且光标落在 sections.tsx:352，再重新请求复核。',
    }),
    ...overrides,
  })
}

/** Scenario D: closed as partial, 6/8 covered, 12 evidence records. */
function closedSnapshot(overrides: Partial<MissionSnapshot> = {}): MissionSnapshot {
  return activeSnapshot({
    closed: true,
    outcome: 'partial',
    status: 'active',
    summary: '本次交付完成 6/8 条验收：#2 只有一条自述记录、#6 未补证据；其余 6 条由实测证据覆盖。已按部分交付关闭，不再追加验收。',
    canClose: false,
    uncovered: [2, 6],
    acceptance: activeAcceptance().map((item) => item.id === 4 ? { ...item, covered: true, expired: false } : item),
    evidence: activeEvidence().map((record) => (record.id === 'e6' || record.id === 'e7')
      ? { ...record, stale: false, tip: 'newtip1', note: '复测通过' }
      : record),
    counts: { evidence: 12, measured: 10, self: 1, stale: 0, unverifiable: 1 },
    updatedAt: '2026-12-29T14:02:00',
    ...overrides,
  })
}

const TEAM: TeamView = {
  v: 1,
  readAt: '2026-12-29T00:00:00.000Z',
  swarm: null,
  tower: null,
  context: { used: 103_500, window: 1_000_000, pct: 10 },
  subagents: [
    { id: 'c1', label: '编写 AIS 接入调用指南草稿', mode: 'one-shot', activity: 'running', depth: 1, parentId: 's1', path: 'writer' },
    { id: 'c2', label: '设计接口契约与幂等语义', mode: 'continuable', activity: 'inactive', depth: 2, parentId: 'c1', path: null },
  ],
}

// ---------------------------------------------------------------------------
// Rendering and extraction helpers
// ---------------------------------------------------------------------------

function renderView(overrides: Partial<MissionPanelViewProps> = {}): string {
  return renderToStaticMarkup(
    <MissionPanelView t={tZh} sessionId="s-1" phase="ready" snapshot={activeSnapshot()} {...overrides} />,
  )
}

function renderOverview(snapshot: MissionSnapshot, translator: (key: string) => string = tZh): string {
  return renderToStaticMarkup(<MissionOverview snapshot={snapshot} t={translator} />)
}

function renderNext(snapshot: MissionSnapshot, translator: (key: string) => string = tZh): string {
  return renderToStaticMarkup(<NextStepBlock snapshot={snapshot} t={translator} />)
}

function renderAcceptance(props: Partial<AcceptanceSectionProps> = {}, translator: (key: string) => string = tZh): string {
  return renderToStaticMarkup(<AcceptanceSection snapshot={activeSnapshot()} t={translator} {...props} />)
}

function renderEvidence(props: Partial<EvidenceSectionProps> = {}, translator: (key: string) => string = tZh): string {
  return renderToStaticMarkup(<EvidenceSection snapshot={activeSnapshot()} t={translator} {...props} />)
}

/** Count non-overlapping occurrences of a literal needle. */
function countOf(html: string, needle: string): number {
  return html.split(needle).length - 1
}

/** Slice from `start` to the next `end` (or the end of the document). */
function segment(html: string, start: string, end: string, from = 0): string {
  const at = html.indexOf(start, from)
  expect(at, `missing ${start}`).toBeGreaterThan(-1)
  const stop = html.indexOf(end, at + start.length)
  return stop === -1 ? html.slice(at) : html.slice(at, stop)
}

/** Extract the markup of one acceptance row (from its id attribute to the next row). */
function accRow(html: string, id: number): string {
  const start = html.indexOf(`data-dsh-acc-id="${id}"`)
  expect(start, `missing acceptance row #${id}`).toBeGreaterThan(-1)
  const next = html.indexOf('data-dsh-acc-row=', start + 1)
  return next === -1 ? html.slice(start) : html.slice(start, next)
}

/** Extract the markup of one evidence row (from its id attribute to the next row). */
function evRow(html: string, id: string): string {
  const start = html.indexOf(`data-dsh-ev-id="${id}"`)
  expect(start, `missing evidence row ${id}`).toBeGreaterThan(-1)
  const next = html.indexOf('data-dsh-ev-row=', start + 1)
  return next === -1 ? html.slice(start) : html.slice(start, next)
}

/** Text content of the SR-only span carrying `marker` (e.g. `data-dsh-live="`). */
function srSpanText(html: string, marker: string): string {
  const at = html.indexOf(marker)
  expect(at, `missing ${marker}`).toBeGreaterThan(-1)
  const open = html.indexOf('>', at)
  const close = html.indexOf('</span>', open)
  return html.slice(open + 1, close)
}

/** Slice the evidence empty state (up to the end of its section). */
function emptyBox(html: string): string {
  const at = html.indexOf('data-dsh-ev-empty="true"')
  expect(at, 'missing evidence empty state').toBeGreaterThan(-1)
  const end = html.indexOf('</section>', at)
  return end === -1 ? html.slice(at) : html.slice(at, end)
}

/** Text content of the feedback div. */
function feedbackText(html: string): string {
  const at = html.indexOf('data-dsh-feedback="')
  expect(at, 'missing data-dsh-feedback').toBeGreaterThan(-1)
  const open = html.indexOf('>', at)
  const close = html.indexOf('</div>', open)
  return html.slice(open + 1, close)
}

/** Order check: every needle appears and they appear in the listed order. */
function expectOrder(html: string, needles: readonly string[]): void {
  const positions = needles.map((needle) => html.indexOf(needle))
  for (let index = 0; index < needles.length; index += 1) {
    expect(positions[index], `missing ${needles[index]}`).toBeGreaterThan(-1)
    if (index > 0) expect(positions[index]).toBeGreaterThan(positions[index - 1])
  }
}

// ---------------------------------------------------------------------------
// Star row, dictionaries and team (retained v0.9 guarantees)
// ---------------------------------------------------------------------------

describe('MissionPanel Star row', () => {
  it('renders a plain GitHub link with target and rel hints', () => {
    const html = renderPanel(tZh)
    expect(html).toContain('data-dsh-mission-star')
    expect(html).toContain(`href="${REPO_URL}"`)
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noreferrer"')
    expect(html).toContain(DICTS.zh['star.ask'])
    expect(html).toContain(DICTS.zh['star.cta'])
  })

  it('is the last block of the card, after team, stale-read, hint and feedback', () => {
    const html = renderView({ team: TEAM, error: 'network down', feedback: '已复制 e2 的 ref' })
    const star = html.lastIndexOf('data-dsh-mission-star')
    expect(star).toBeGreaterThan(html.indexOf('data-dsh-mission-team'))
    expect(star).toBeGreaterThan(html.indexOf('data-dsh-stale-read'))
    expect(star).toBeGreaterThan(html.indexOf('data-dsh-hint'))
    expect(star).toBeGreaterThan(html.indexOf('data-dsh-feedback="'))
    expect(html.lastIndexOf(DICTS.zh['star.cta'])).toBeGreaterThan(html.lastIndexOf(DICTS.zh['star.ask']))
    // Nothing but the StarRow, scroll container and panel wrappers closes after the link.
    const linkClose = html.lastIndexOf('</a>')
    expect(linkClose).toBeGreaterThan(star)
    expect(html.slice(linkClose + 4)).toBe('</div></div></div>')

    // Source order mirrors the DOM order.
    const source = readFileSync(resolve(process.cwd(), 'src/client/panel.tsx'), 'utf8')
    const viewSource = source.slice(source.indexOf('export function MissionPanelView'))
    const starInSource = viewSource.indexOf('<StarRow')
    expect(starInSource).toBeGreaterThan(viewSource.indexOf('<TeamSection team='))
    expect(starInSource).toBeGreaterThan(viewSource.indexOf("t('panel.staleRead')"))
    expect(starInSource).toBeGreaterThan(viewSource.indexOf('data-dsh-hint'))
  })

  it('renders even when no session is selected', () => {
    const html = renderPanel(tZh, null)
    expect(html).toContain(DICTS.zh['panel.noSession'])
    expect(html).toContain('data-dsh-mission-star')
    expect(html).toContain(`href="${REPO_URL}"`)
  })

  it('uses a plain anchor with no click handler or Remote call', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/panel.tsx'), 'utf8')
    const start = source.indexOf('data-dsh-mission-star')
    const anchor = source.indexOf('<a', start)
    const end = source.indexOf('</a>', anchor)
    expect(anchor).toBeGreaterThan(start)
    const linkSource = source.slice(anchor, end)
    expect(linkSource).toContain('href={REPO_URL}')
    expect(linkSource).toContain('target="_blank"')
    expect(linkSource).toContain('rel="noreferrer"')
    expect(linkSource).not.toMatch(/on[A-Z]|fetch\(|snapshotRef|teamRef/u)
  })
})

describe('Star dictionaries', () => {
  it('ships star.ask and star.cta in every locale, in zh/en parity', () => {
    const keys = Object.keys(DICTS.en).sort()
    for (const id of LOCALE_IDS) {
      expect(Object.keys(DICTS[id]).sort()).toEqual(keys)
      expect(DICTS[id]['star.ask']).toBeTruthy()
      expect(DICTS[id]['star.cta']).toBeTruthy()
    }
    expect(DICTS.zh['star.ask']).toBe('⭐ 顺手留颗 Star，作者能高兴一整天')
    expect(DICTS.zh['star.cta']).toBe('★ 给一颗 Star')
    expect(DICTS.en['star.ask']).toBe("⭐ Drop a Star if it helped — it makes the author's day")
    expect(DICTS.en['star.cta']).toBe('★ Give a Star')
  })

  it('renders the localized strings from the zh and en dictionaries', () => {
    const zh = renderPanel((key) => DICTS.zh[key] ?? key)
    expect(zh).toContain('⭐ 顺手留颗 Star，作者能高兴一整天')
    expect(zh).toContain('★ 给一颗 Star')

    const en = renderPanel((key) => DICTS.en[key] ?? key)
    expect(en).toContain('⭐ Drop a Star if it helped')
    expect(en).toContain('★ Give a Star')
  })

  it('uses a Chinese stale label and keeps the English one', () => {
    expect(DICTS.zh['card.stale']).toBe('已过期')
    expect(DICTS.en['card.stale']).toBe('stale')
  })

  it('ships every key the v0.10 blocks look up', () => {
    const used = [
      'panel.title', 'panel.live', 'panel.frozen', 'panel.refresh', 'panel.loading', 'panel.empty', 'panel.error',
      'panel.noSession', 'panel.hint', 'panel.staleRead', 'panel.retry',
      'card.goal', 'card.summaryCounts', 'card.acceptance', 'card.evidence', 'card.measured', 'card.self', 'card.stale',
      'card.unverifiable', 'card.expired', 'card.noEvidence', 'card.plan', 'card.basis', 'card.history', 'card.steps',
      'card.closed', 'card.review', 'card.accepted', 'card.resumed', 'card.empty', 'review.requested', 'review.passed',
      'review.objected', 'review.stale', 'accepted.user', 'accepted.auto', 'status.active', 'status.ready',
      'status.delivered', 'status.partial', 'status.abandoned', 'ring.caption', 'ring.covered', 'ring.attention',
      'ring.empty', 'ring.aria', 'next.kicker', 'next.uncovered.title', 'next.uncovered.sub', 'next.ready.title',
      'next.ready.sub', 'next.waiting.title', 'next.waiting.sub', 'next.closed.kicker', 'next.closed.title',
      'next.closed.sub', 'next.closed.foot', 'next.review.objected', 'next.review.requested', 'next.review.stale',
      'next.review.status', 'next.review.reason', 'next.review.fix', 'next.review.foot.objected',
      'next.review.foot.pending', 'next.review.foot.stale', 'next.review.sub', 'next.item.locate',
      'next.reason.selfOnly', 'next.reason.expired', 'next.reason.unverifiable', 'next.reason.none',
      'acc.filter.aria', 'acc.filter.all', 'acc.filter.uncovered', 'acc.filter.covered', 'acc.meta.evidence',
      'acc.empty.uncovered', 'acc.empty.uncoveredSub', 'acc.empty.covered', 'acc.empty.coveredSub', 'acc.empty.clear',
      'acc.row.linked', 'acc.row.linkedTitle', 'ev.filter.aria', 'ev.filter.all', 'ev.count', 'ev.count.title',
      'ev.showAll', 'ev.collapse', 'ev.copy', 'ev.open', 'ev.copy.aria', 'ev.open.aria', 'ev.copied', 'ev.copyFailed',
      'ev.openFailed', 'ev.claims', 'ev.claims.none', 'ev.linked', 'ev.clear', 'ev.clearAcc', 'ev.clearFilter',
      'ev.empty.noLinked', 'ev.empty.noLinkedSub', 'ev.empty.noMatch', 'ev.empty.noMatchSub', 'ev.empty.none',
      'ev.empty.noneSub', 'ev.empty.noAny', 'ev.empty.noAnySub', 'ev.focus.linked', 'ev.focus.locate',
      'ev.focus.clear', 'ev.time', 'ev.time.title', 'ev.explain.measured', 'ev.explain.self', 'ev.explain.stale',
      'ev.explain.unverifiable',
    ]
    for (const key of used) {
      expect(DICTS.zh[key], `zh missing ${key}`).toBeTruthy()
      expect(DICTS.en[key], `en missing ${key}`).toBeTruthy()
    }
  })
})

describe('TeamSection', () => {
  it('shows the real context budget and the subagent roster', () => {
    const html = renderToStaticMarkup(<TeamSection team={TEAM} t={tZh} />)
    expect(html).toContain(DICTS.zh['team.title'])
    expect(html).toContain(DICTS.zh['team.context'])
    expect(html).toContain('103.5k / 1.0M')
    expect(html).toContain('10%')
    expect(html).toContain(DICTS.zh['team.subagents'])
    expect(html).toContain('编写 AIS 接入调用指南草稿')
    expect(html).toContain('设计接口契约与幂等语义')
    expect(html).toContain(DICTS.zh['team.subagentRunning'])
    expect(html).toContain(DICTS.zh['team.subagentInactive'])
    expect(html).toContain('aria-label="上下文 10%"')
  })

  it('renders nothing when every team adapter is empty', () => {
    expect(renderToStaticMarkup(<TeamSection team={emptyTeamView()} t={tZh} />)).toBe('')
  })
})

// ---------------------------------------------------------------------------
// Panel shell: states, header, live regions
// ---------------------------------------------------------------------------

describe('MissionPanelView states', () => {
  it('renders a static loading skeleton with no animation', () => {
    const html = renderView({ phase: 'loading', snapshot: undefined })
    expect(html).toContain('data-dsh-mission-surface="loading"')
    expect(html).toContain(DICTS.zh['panel.loading'])
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain('data-dsh-mission-overview')
    expect(html).not.toContain('data-dsh-mission-acceptance')
    expect(html).not.toContain('data-dsh-mission-evidence')
    expect(html).not.toContain('animation')
    expect(html).toContain('data-dsh-mission-star')
    expect(srSpanText(html, 'data-dsh-live="')).toBe(DICTS.zh['panel.loading'])
  })

  it('renders an error alert with a retry button', () => {
    const html = renderView({ phase: 'error', snapshot: undefined, error: 'boom' })
    expect(html).toContain('data-dsh-mission-surface="error"')
    expect(html).toContain('role="alert"')
    expect(html).toContain(`${DICTS.zh['panel.error']}: boom`)
    expect(html).toContain(DICTS.zh['panel.retry'])
    expect(html).toMatch(/<button type="button" data-dsh-retry="true"/u)
    expect(html).not.toContain('data-dsh-mission-overview')
    expect(srSpanText(html, 'data-dsh-live="')).toBe(`${DICTS.zh['panel.error']}: boom`)
  })

  it('renders the empty state without any mission card', () => {
    const html = renderView({ snapshot: emptySnapshot() })
    expect(html).toContain('data-dsh-mission-surface="empty"')
    expect(html).toContain(DICTS.zh['panel.empty'])
    expect(html).not.toContain('data-dsh-mission-overview')
    expect(html).not.toContain('data-dsh-mission-acceptance')
    expect(html).not.toContain('data-dsh-mission-evidence')
    expect(html).not.toContain('data-dsh-live-state')
    expect(html).not.toContain(DICTS.zh['panel.live'])
    expect(html).toContain('data-dsh-mission-star')
    expect(srSpanText(html, 'data-dsh-live="')).toBe(DICTS.zh['card.empty'])
  })

  it('renders the live header, sections in order, team, hint and star in the ready state', () => {
    const html = renderView({ team: TEAM })
    expect(html).toContain(DICTS.zh['panel.title'])
    expect(html).toContain(DICTS.zh['panel.live'])
    expect(html).toContain('data-dsh-live-state="live"')
    expect(html).not.toContain(DICTS.zh['panel.frozen'])
    expect(html).toContain(`aria-label="${DICTS.zh['panel.refresh']}"`)
    expect(html).toContain(`title="${DICTS.zh['panel.refresh']}"`)
    expectOrder(html, [
      'data-dsh-mission-overview',
      'data-dsh-mission-acceptance',
      'data-dsh-mission-evidence',
      'data-dsh-mission-plan',
      'data-dsh-mission-history',
      'data-dsh-mission-team',
      'data-dsh-hint',
      'data-dsh-mission-star',
    ])
    expect(html).toContain(DICTS.zh['panel.hint'])
    expect(srSpanText(html, 'data-dsh-live="')).toBe(`${DICTS.zh['status.active']} · ${DICTS.zh['card.acceptance']} 5/8`)
  })

  it('uses the frozen header for a closed mission and keeps the cards visible', () => {
    const html = renderView({ snapshot: closedSnapshot() })
    expect(html).toContain(DICTS.zh['panel.frozen'])
    expect(html).toContain('data-dsh-live-state="frozen"')
    expect(html).not.toContain(DICTS.zh['panel.live'])
    expect(html).toContain('data-dsh-next-kind="closed"')
    expect(html).toContain('data-dsh-mission-acceptance')
    expect(html).toContain('data-dsh-mission-evidence')
    expect(srSpanText(html, 'data-dsh-live="')).toBe(`${DICTS.zh['status.partial']} · ${DICTS.zh['card.acceptance']} 6/8`)
  })

  it('keeps the old card, adds a stale-read line with retry, and still ends with Star', () => {
    const html = renderView({ error: 'network down', team: TEAM })
    const stale = segment(html, 'data-dsh-stale-read="true"', 'data-dsh-hint')
    expect(stale).toContain(DICTS.zh['panel.staleRead'])
    expect(stale).toContain('network down')
    expect(stale).toContain(DICTS.zh['panel.retry'])
    expect(html).toContain('data-dsh-mission-overview')
    expect(html).toContain('data-dsh-mission-evidence')
    expect(html.indexOf('data-dsh-mission-star')).toBeGreaterThan(html.indexOf('data-dsh-stale-read'))
    expect(srSpanText(html, 'data-dsh-live="')).toBe(`${DICTS.zh['status.active']} · ${DICTS.zh['card.acceptance']} 5/8`)
  })

  it('renders only the no-session card plus Star when sessionId is absent', () => {
    const html = renderView({ sessionId: undefined, snapshot: undefined, phase: 'idle' })
    expect(html).toContain('data-dsh-mission-surface="no-session"')
    expect(html).toContain(DICTS.zh['panel.noSession'])
    expect(html).not.toContain('data-dsh-mission-overview')
    expect(html).toContain('data-dsh-mission-star')
    expect(srSpanText(html, 'data-dsh-live="')).toBe(DICTS.zh['panel.noSession'])
  })

  it('keeps a compact summary live region separate from the action announcements', () => {
    const html = renderView()
    expect(srSpanText(html, 'data-dsh-live="')).toBe(`${DICTS.zh['status.active']} · ${DICTS.zh['card.acceptance']} 5/8`)
    expect(srSpanText(html, 'data-dsh-announce="')).toBe('')
    // The summary region is its own tiny span and never carries the card.
    const live = segment(html, 'data-dsh-live="', '</span>')
    expect(live).not.toContain('data-dsh-mission-overview')
    expect(live).not.toContain('data-dsh-mission-acceptance')
    // There are exactly three live regions: summary, action announcements and feedback.
    expect(countOf(html, 'aria-live="polite"')).toBe(3)
    expect(html).toContain('data-dsh-feedback="true"')
  })

  it('shows action announcements in the SR-only announcement region', () => {
    const html = renderView({ announcement: '已选中验收 #4，证据区显示 2 条关联证据' })
    expect(srSpanText(html, 'data-dsh-announce="')).toBe('已选中验收 #4，证据区显示 2 条关联证据')
  })

  it('renders copy/open feedback in a visible status line that stays mounted', () => {
    const clean = renderView()
    expect(feedbackText(clean)).toBe('')
    expect(segment(clean, 'data-dsh-feedback="', '>')).toContain('clip:rect(0, 0, 0, 0)')

    const withFeedback = renderView({ feedback: '已复制 e2 的 ref：src/client/sections.tsx:232' })
    expect(feedbackText(withFeedback)).toBe('已复制 e2 的 ref：src/client/sections.tsx:232')
    expect(segment(withFeedback, 'data-dsh-feedback="', '>')).not.toContain('clip:rect(0, 0, 0, 0)')
    expect(withFeedback.indexOf('data-dsh-feedback="')).toBeLessThan(withFeedback.indexOf('data-dsh-mission-star'))
  })

  it('omits the next step entirely for an empty snapshot but renders it in the overview otherwise', () => {
    expect(renderNext(emptySnapshot())).toBe('')
    expect(renderOverview(activeSnapshot())).toContain('data-dsh-next-step')
  })
})

describe('liveSummaryOf', () => {
  it('summarizes every phase compactly', () => {
    expect(liveSummaryOf({ session: false, phase: 'idle', t: tZh })).toBe(DICTS.zh['panel.noSession'])
    expect(liveSummaryOf({ session: true, phase: 'loading', t: tZh })).toBe(DICTS.zh['panel.loading'])
    expect(liveSummaryOf({ session: true, phase: 'error', error: 'x', t: tZh })).toBe(`${DICTS.zh['panel.error']}: x`)
    expect(liveSummaryOf({ session: true, phase: 'ready', snapshot: emptySnapshot(), t: tZh })).toBe(DICTS.zh['card.empty'])
    expect(liveSummaryOf({ session: true, phase: 'ready', snapshot: activeSnapshot(), t: tZh })).toBe(`${DICTS.zh['status.active']} · ${DICTS.zh['card.acceptance']} 5/8`)
    expect(liveSummaryOf({ session: true, phase: 'ready', snapshot: closedSnapshot(), t: tZh })).toBe(`${DICTS.zh['status.partial']} · ${DICTS.zh['card.acceptance']} 6/8`)
  })
})

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

describe('MissionOverview', () => {
  it('renders the segmented ring with a numeric accessible label and visible legend', () => {
    const html = renderOverview(activeSnapshot())
    const ringAt = html.indexOf('data-dsh-mission-coverage-ring="true"')
    expect(ringAt).toBeGreaterThan(-1)
    const ringOpen = html.slice(html.lastIndexOf('<span', ringAt), html.indexOf('>', ringAt))
    expect(ringOpen).toContain('role="img"')
    expect(ringOpen).toContain('aria-label="验收覆盖 5/8：已覆盖 5，需关注 2，无证据 1"')
    const ringBody = html.slice(ringAt, html.indexOf('</span>', html.indexOf('</svg>', ringAt)))
    expect(ringBody).toContain('width="64"')
    expect(ringBody).toContain('>5<')
    expect(ringBody).toContain('/8')
    // The caption sits after the fraction span; it is only used by the ring.
    expect(html).toContain(DICTS.zh['ring.caption'])
    // 5 covered (green), 2 attention (amber: #2 self, #4 stale), 1 neutral (#6 no evidence)
    expect(countOf(html, 'data-tone="green"')).toBeGreaterThanOrEqual(5)
    expect(html).toContain('data-tone="amber"')
    expect(html).toContain('data-tone="neutral"')
    // Visible legend with counts, not color-only.
    expect(html).toContain(`${DICTS.zh['ring.covered']} 5`)
    expect(html).toContain(`${DICTS.zh['ring.attention']} 2`)
    expect(html).toContain(`${DICTS.zh['ring.empty']} 1`)
    expect(html).toContain('8 条验收 · 12 条证据')
  })

  it('shows the status chip, goal, id, and clamps the goal to four lines', () => {
    const html = renderOverview(activeSnapshot())
    expect(html).toContain('data-dsh-mission-overview')
    expect(html).toContain(DICTS.zh['status.active'])
    expect(html).toContain('m-v010')
    expect(html).toContain(DICTS.zh['card.goal'])
    const goal = '把任务卡改成 v0.10 联动界面：右侧栏做唯一实时完整卡，悬浮面板收成摘要，任务条与聊天卡直达任务卡。'
    expect(html).toContain(`title="${goal}"`)
    expect(html).toContain('-webkit-line-clamp:4')
    expect(html).toContain(goal)
  })

  it('maps status semantics for active, ready, delivered, partial and abandoned', () => {
    expect(renderOverview(activeSnapshot())).toContain(DICTS.zh['status.active'])
    expect(renderOverview(readySnapshot())).toContain(DICTS.zh['status.ready'])
    const delivered = closedSnapshot({ outcome: 'delivered', acceptedBy: 'user', summary: '全部交付。' })
    const deliveredHtml = renderOverview(delivered)
    expect(deliveredHtml).toContain(DICTS.zh['status.delivered'])
    expect(deliveredHtml).toContain(`${DICTS.zh['card.accepted']}: ${DICTS.zh['accepted.user']}`)
    expect(renderOverview(closedSnapshot())).toContain(DICTS.zh['status.partial'])
    expect(renderOverview(closedSnapshot({ outcome: 'abandoned', acceptedBy: null }))).toContain(DICTS.zh['status.abandoned'])
  })

  it('keeps review, acceptance and resume markers', () => {
    const passed = readySnapshot({ review: makeReview({ status: 'passed', fresh: true, reason: null, fix: null }) })
    expect(renderOverview(passed)).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.passed']}`)

    const objected = renderOverview(objectedSnapshot())
    expect(objected).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.objected']}`)

    const stale = readySnapshot({ review: makeReview({ status: 'passed', fresh: false, reason: null, fix: null }) })
    const staleHtml = renderOverview(stale)
    expect(staleHtml).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.passed']} · ${DICTS.zh['review.stale']}`)

    const requested = readySnapshot({ review: makeReview({ status: 'requested', fresh: true, reviewer: null, reason: null, fix: null }) })
    expect(renderOverview(requested)).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.requested']}`)

    const accepted = closedSnapshot({ outcome: 'delivered', acceptedBy: 'auto', summary: '全部交付。' })
    expect(renderOverview(accepted)).toContain(`${DICTS.zh['card.accepted']}: ${DICTS.zh['accepted.auto']}`)
    // A non-delivered close never shows an "accepted by" marker.
    expect(renderOverview(closedSnapshot())).not.toContain(DICTS.zh['card.accepted'])

    const resumed = renderOverview(activeSnapshot({ resumedFrom: 'm-prev9' }))
    expect(resumed).toContain(DICTS.zh['card.resumed'])
    expect(resumed).toContain('m-prev9')
  })

  it('embeds the derived next-step callout', () => {
    const html = renderOverview(activeSnapshot())
    expect(html).toContain('data-dsh-next-step="true"')
    expect(html).toContain('data-dsh-next-kind="uncovered"')
    expect(html).toContain('还差 3 条验收未覆盖')
  })
})

// ---------------------------------------------------------------------------
// Next step
// ---------------------------------------------------------------------------

describe('NextStepBlock', () => {
  it('lists the three uncovered criteria with id, text and reason, as locatable buttons', () => {
    const html = renderNext(activeSnapshot())
    expect(html).toContain('data-dsh-next-step="true"')
    expect(html).toContain('data-dsh-next-kind="uncovered"')
    expect(html).toContain('data-dsh-next-tone="amber"')
    expect(html).toContain(DICTS.zh['next.kicker'])
    expect(html).toContain('还差 3 条验收未覆盖')
    expect(html).toContain(DICTS.zh['next.uncovered.sub'])
    expectOrder(html, ['data-dsh-next-item="2"', 'data-dsh-next-item="4"', 'data-dsh-next-item="6"'])
    for (const id of [2, 4, 6]) {
      expect(html).toMatch(new RegExp(`<button type="button" data-dsh-next-item="${id}"`, 'u'))
    }
    expect(html).toContain('#2')
    expect(html).toContain('证据列表可展开查看全部，计数与行数一致')
    expect(html).toContain(DICTS.zh['next.reason.selfOnly'])
    expect(html).toContain('#4')
    expect(html).toContain('下一步能指出未覆盖项及原因')
    expect(html).toContain(DICTS.zh['next.reason.expired'])
    expect(html).toContain('#6')
    expect(html).toContain('切换会话不残留旧卡并正确恢复')
    expect(html).toContain(DICTS.zh['next.reason.none'])
    expect(html).toContain(DICTS.zh['next.item.locate'])
  })

  it('shows the ready callout in green with measured evidence count', () => {
    const html = renderNext(readySnapshot())
    expect(html).toContain('data-dsh-next-kind="ready"')
    expect(html).toContain('data-dsh-next-tone="green"')
    expect(html).toContain(DICTS.zh['next.ready.title'])
    expect(html).toContain('8/8 验收 · 13 条实测证据')
    expect(html).not.toContain('data-dsh-next-item')
  })

  it('shows the waiting callout when coverage is complete but closing is not allowed', () => {
    const html = renderNext(readySnapshot({ canClose: false }))
    expect(html).toContain('data-dsh-next-kind="waiting"')
    expect(html).toContain('data-dsh-wait-reason="unknown"')
    expect(html).toContain(DICTS.zh['next.waiting.unknown.title'])
    expect(html).toContain(DICTS.zh['next.waiting.unknown.sub'])
    expect(html).toContain('data-dsh-next-tone="amber"')
  })

  it('uses the review and user waiting wording only when the close policy asks for it', () => {
    const waitingForReview = renderNext(readySnapshot({
      canClose: false,
      closePolicy: { acceptance: 'auto', review: 'required' },
    }))
    expect(waitingForReview).toContain('data-dsh-next-kind="waiting"')
    expect(waitingForReview).toContain('data-dsh-wait-reason="review"')
    expect(waitingForReview).toContain(DICTS.zh['next.waiting.title'])
    expect(waitingForReview).toContain(DICTS.zh['next.waiting.sub'])

    const waitingForUser = renderNext(readySnapshot({
      canClose: false,
      closePolicy: { acceptance: 'user', review: 'off' },
    }))
    expect(waitingForUser).toContain('data-dsh-next-kind="waiting"')
    expect(waitingForUser).toContain('data-dsh-wait-reason="user"')
    expect(waitingForUser).toContain(DICTS.zh['next.waiting.user.title'])
    expect(waitingForUser).toContain(DICTS.zh['next.waiting.user.sub'])
  })

  it('does not let a review block closing when the policy does not require one', () => {
    const html = renderNext(readySnapshot({
      canClose: true,
      review: makeReview({ status: 'objected', fresh: true, reason: '旧异议', fix: '旧建议' }),
      closePolicy: { acceptance: 'auto', review: 'off' },
    }))
    expect(html).toContain('data-dsh-next-kind="ready"')
    expect(html).not.toContain('data-dsh-next-kind="review"')
    expect(html).not.toContain(DICTS.zh['next.review.objected'])
  })

  it('renders the frozen delivery summary for a closed mission and never asks for more evidence', () => {
    const html = renderNext(closedSnapshot())
    expect(html).toContain('data-dsh-next-kind="closed"')
    expect(html).toContain('data-dsh-next-tone="neutral"')
    expect(html).toContain(DICTS.zh['next.closed.kicker'])
    expect(html).toContain('已关闭为「部分交付」')
    expect(html).toContain('关闭于 12-29 14:02 · 覆盖 6/8')
    expect(html).toContain('本次交付完成 6/8 条验收')
    expect(html).toContain(DICTS.zh['next.closed.foot'])
    expect(html).not.toContain('data-dsh-next-item')
    expect(html).not.toContain(DICTS.zh['next.uncovered.title'].replace('{n}', '2'))
    expect(html).not.toContain(DICTS.zh['next.kicker'])
    expect(html).not.toContain(DICTS.zh['next.review.objected'])
  })

  it('maps the closed outcome label for delivered and abandoned', () => {
    expect(renderNext(closedSnapshot({ outcome: 'delivered' }))).toContain('已关闭为「已交付」')
    expect(renderNext(closedSnapshot({ outcome: 'abandoned' }))).toContain('已关闭为「已放弃」')
  })

  it('shows the review objection title, status chip, reason, fix and footer', () => {
    const html = renderNext(objectedSnapshot())
    expect(html).toContain('data-dsh-next-kind="review"')
    expect(html).toContain('data-dsh-next-tone="red"')
    expect(html).toContain('data-dsh-review-state="objected"')
    expect(html).toContain(DICTS.zh['next.review.objected'])
    expect(html).toContain('8/8 验收已覆盖')
    expect(html).toContain(DICTS.zh['next.review.status'])
    expect(html).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.objected']}`)
    expect(html).toContain(DICTS.zh['next.review.reason'])
    expect(html).toContain('验收 #5 只验证了「打开」按钮的 toast 提示')
    expect(html).toContain(DICTS.zh['next.review.fix'])
    expect(html).toContain('补一条 e2e：点击 e8 的「打开」后')
    expect(html).toContain(DICTS.zh['next.review.foot.objected'])
    expect(html).not.toContain('data-dsh-next-item')
  })

  it('maps requested and stale reviews to their own title, chip and footer', () => {
    const requested = renderNext(readySnapshot({
      canClose: false,
      closePolicy: { acceptance: 'auto', review: 'required' },
      review: makeReview({ status: 'requested', fresh: true, reviewer: null, reason: null, fix: null }),
    }))
    expect(requested).toContain('data-dsh-next-tone="amber"')
    expect(requested).toContain('data-dsh-review-state="requested"')
    expect(requested).toContain(DICTS.zh['next.review.requested'])
    expect(requested).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.requested']}`)
    expect(requested).toContain(DICTS.zh['next.review.foot.pending'])
    expect(requested).not.toContain(DICTS.zh['next.review.reason'])

    const stale = renderNext(readySnapshot({
      canClose: false,
      closePolicy: { acceptance: 'auto', review: 'required' },
      review: makeReview({ status: 'passed', fresh: false, reason: null, fix: null }),
    }))
    expect(stale).toContain('data-dsh-next-tone="amber"')
    expect(stale).toContain('data-dsh-review-state="stale"')
    expect(stale).toContain(DICTS.zh['next.review.stale'])
    expect(stale).toContain(`${DICTS.zh['card.review']} · ${DICTS.zh['review.passed']} · ${DICTS.zh['review.stale']}`)
    expect(stale).toContain(DICTS.zh['next.review.foot.stale'])
  })

  it('still lists locatable uncovered criteria under a review objection', () => {
    const html = renderNext(activeSnapshot({
      closePolicy: { acceptance: 'auto', review: 'required' },
      review: makeReview({ reason: '证据还不够。', fix: '补齐 #2、#4、#6。' }),
    }))
    expect(html).toContain('data-dsh-next-kind="review"')
    expect(html).toContain('证据还不够。')
    expect(html).toContain('补齐 #2、#4、#6。')
    expectOrder(html, ['data-dsh-next-item="2"', 'data-dsh-next-item="4"', 'data-dsh-next-item="6"'])
    expect(html).toContain(DICTS.zh['next.reason.selfOnly'])
    expect(html).toContain(DICTS.zh['next.reason.none'])
  })

  it('formats short ledger times locally as MM-DD HH:mm', () => {
    expect(shortAt('2026-12-29T14:02:00')).toBe('12-29 14:02')
    expect(shortAt('2026-01-05T08:07:00')).toBe('01-05 08:07')
    expect(shortAt('')).toBe('')
    expect(shortAt('not-a-date')).toBe('')
  })

  it('renders English copy from the en dictionary (no hardcoded Chinese labels)', () => {
    const html = renderNext(activeSnapshot(), tEn)
    expect(html).toContain('Next step')
    expect(html).toContain('3 criteria still need evidence')
    expect(html).toContain('Self-report · not measured')
    expect(html).not.toContain('还差')
    expect(html).not.toContain('点一下定位验收')
  })
})

// ---------------------------------------------------------------------------
// Acceptance
// ---------------------------------------------------------------------------

describe('AcceptanceSection', () => {
  it('renders the heading and filter chips with counts and pressed state', () => {
    const html = renderAcceptance()
    expect(html).toContain('data-dsh-mission-acceptance="true"')
    expect(html).toContain('id="dsh-acceptance-heading"')
    expect(html).toContain('tabindex="-1"')
    expect(html).toContain('data-dsh-acceptance-heading')
    expect(html).toContain('>5</b> / 8 已覆盖')
    const accHeadingStart = html.indexOf('<h2 id="dsh-acceptance-heading"')
    expect(accHeadingStart).toBeGreaterThan(-1)
    const accHeadingTag = html.slice(accHeadingStart, html.indexOf('>', accHeadingStart))
    expect(accHeadingTag).toContain('tabindex="-1"')
    expect(accHeadingTag).toContain('data-dsh-acceptance-heading="true"')
    expect(html).toContain('role="group" aria-label="筛选验收"')
    expectOrder(html, ['data-dsh-acc-filter="all"', 'data-dsh-acc-filter="uncovered"', 'data-dsh-acc-filter="covered"'])
    // Counts: all 8, uncovered 3, covered 5.
    for (const [filter, count] of [['all', 8], ['uncovered', 3], ['covered', 5]] as const) {
      const chip = segment(html, `<button type="button" data-dsh-acc-filter="${filter}"`, '</button>')
      expect(chip).toMatch(/^<button type="button" data-dsh-acc-filter="[a-z]+"/u)
      expect(chip).toContain(`aria-controls="${ACCEPTANCE_LIST_ID}"`)
      expect(chip).toContain(count > 0 ? `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;font-size:11px` : '')
      expect(chip).toContain(`>${count}</span>`)
      if (filter === 'all') expect(chip).toContain('aria-pressed="true"')
      else expect(chip).toContain('aria-pressed="false"')
    }
    expect(html).toContain(`id="${ACCEPTANCE_LIST_ID}"`)
  })

  it('renders all 8 rows as buttons with number, text, state tag and reason data', () => {
    const html = renderAcceptance()
    expect(countOf(html, 'data-dsh-acc-id="')).toBe(8)
    expect(countOf(html, 'data-dsh-acc-row=')).toBe(8)
    for (let id = 1; id <= 8; id += 1) {
      const row = accRow(html, id)
      expect(row).toContain('aria-pressed="false"')
      expect(row).toContain(`aria-controls="${EVIDENCE_LIST_ID}"`)
      expect(row).toContain('#')
    }
    expectOrder(html, [
      'data-dsh-acc-id="1"', 'data-dsh-acc-id="2"', 'data-dsh-acc-id="3"', 'data-dsh-acc-id="4"',
      'data-dsh-acc-id="5"', 'data-dsh-acc-id="6"', 'data-dsh-acc-id="7"', 'data-dsh-acc-id="8"',
    ])

    const row1 = accRow(html, 1)
    expect(row1).toContain('data-dsh-tone="green"')
    expect(row1).toContain('data-dsh-reason="covered"')
    expect(row1).toContain('验收项可点选，并高亮其关联证据')
    expect(row1).toContain('✓')
    expect(row1).toContain('已覆盖')
    expect(row1).toContain('data-dsh-acc-meta')
    expect(row1).toContain('证据')
    expect(row1).toContain('pnpm test -- linkage')
    expect(row1).toMatch(/<button type="button"/u)

    const row2 = accRow(html, 2)
    expect(row2).toContain('data-dsh-tone="amber"')
    expect(row2).toContain('data-dsh-reason="selfOnly"')
    expect(row2).toContain('~')
    expect(row2).toContain('自述')
    expect(row2).toContain('证据列表可展开查看全部，计数与行数一致')
    expect(row2).toContain('data-dsh-acc-meta')

    const row4 = accRow(html, 4)
    expect(row4).toContain('data-dsh-tone="amber"')
    expect(row4).toContain('data-dsh-reason="expired"')
    expect(row4).toContain('!')
    expect(row4).toContain(DICTS.zh['card.expired'])
    expect(row4).toContain('下一步能指出未覆盖项及原因')

    const row6 = accRow(html, 6)
    expect(row6).toContain('data-dsh-tone="neutral"')
    expect(row6).toContain('data-dsh-reason="none"')
    expect(row6).toContain('○')
    expect(row6).toContain(DICTS.zh['card.noEvidence'])
    expect(row6).toContain('切换会话不残留旧卡并正确恢复')
    // No evidence refs repeated for a criterion with nothing recorded.
    expect(row6).not.toContain('data-dsh-acc-meta')
  })

  it('marks the selected row with aria-pressed and the accent treatment', () => {
    const html = renderAcceptance({ selectedAccId: 4 })
    expect(accRow(html, 4)).toContain('aria-pressed="true"')
    for (const id of [1, 2, 3, 5, 6, 7, 8]) {
      expect(accRow(html, id)).toContain('aria-pressed="false"')
    }
    expect(accRow(html, 4)).toContain('border:1px solid var(--dsw-alias-button-info-fill, #4176e6)')
  })

  it('highlights linked criteria with the evidence marker without hiding others', () => {
    const html = renderAcceptance({ highlightedAccIds: [3], linkedEvidenceId: 'e4' })
    const row3 = accRow(html, 3)
    expect(row3).toContain('e4 指向')
    expect(row3).toContain('title="证据 e4 关联这条验收"')
    expect(row3).toContain('aria-pressed="false"')
    expect(countOf(html, 'data-dsh-acc-id="')).toBe(8)
    expect(accRow(html, 1)).not.toContain('e4 指向')
    expect(accRow(html, 4)).not.toContain('e4 指向')
  })

  it('filters rows by uncovered and covered while keeping the chip counts', () => {
    const uncovered = renderAcceptance({ accFilter: 'uncovered' })
    expect(countOf(uncovered, 'data-dsh-acc-id="')).toBe(3)
    expect(uncovered).toContain('data-dsh-acc-id="2"')
    expect(uncovered).toContain('data-dsh-acc-id="4"')
    expect(uncovered).toContain('data-dsh-acc-id="6"')
    expect(uncovered).not.toContain('data-dsh-acc-id="1"')
    expect(segment(uncovered, 'data-dsh-acc-filter="uncovered"', '</button>')).toContain('aria-pressed="true"')
    expect(segment(uncovered, 'data-dsh-acc-filter="all"', '</button>')).toContain('aria-pressed="false"')
    expect(segment(uncovered, 'data-dsh-acc-filter="uncovered"', '</button>')).toContain('>3</span>')

    const covered = renderAcceptance({ accFilter: 'covered' })
    expect(countOf(covered, 'data-dsh-acc-id="')).toBe(5)
    for (const id of [1, 3, 5, 7, 8]) expect(covered).toContain(`data-dsh-acc-id="${id}"`)
    expect(covered).not.toContain('data-dsh-acc-id="2"')
    expect(segment(covered, 'data-dsh-acc-filter="covered"', '</button>')).toContain('aria-pressed="true"')

    // Selected row highlights only when it is the clicked id.
    expect(accRow(renderAcceptance({ accFilter: 'covered', selectedAccId: 1 }), 1)).toContain('aria-pressed="true"')
  })

  it('renders the uncovered-empty state with a show-all-criteria button', () => {
    const snapshot = readySnapshot()
    const html = renderToStaticMarkup(
      <AcceptanceSection snapshot={snapshot} t={tZh} accFilter="uncovered" onClearFilter={() => {}} />,
    )
    expect(html).toContain('data-dsh-acc-empty')
    expect(html).toContain(DICTS.zh['acc.empty.uncovered'])
    expect(html).toContain('当前 8 条验收都有实测证据覆盖。')
    expect(html).toMatch(/<button type="button" data-dsh-acc-empty-clear="true"[^>]*>查看全部验收<\/button>/u)
    expect(countOf(html, 'data-dsh-acc-id="')).toBe(0)
  })

  it('renders the covered-empty state for a mission with no covered criteria', () => {
    const emptyCovered = activeSnapshot({
      acceptance: activeAcceptance().map((item) => ({ ...item, covered: false, evidence: [], selfOnly: false, expired: false, unverifiable: false })),
      uncovered: [1, 2, 3, 4, 5, 6, 7, 8],
      counts: { evidence: 12, measured: 8, self: 1, stale: 2, unverifiable: 1 },
    })
    const html = renderToStaticMarkup(
      <AcceptanceSection snapshot={emptyCovered} t={tZh} accFilter="covered" onClearFilter={() => {}} />,
    )
    expect(html).toContain(DICTS.zh['acc.empty.covered'])
    expect(html).toContain('当前还没有验收取得实测证据。')
    expect(html).toContain('查看全部验收')
  })

  it('renders English labels from the dictionary', () => {
    const html = renderAcceptance({ selectedAccId: 4 }, tEn)
    expect(html).toContain('Acceptance')
    expect(html).toContain('>5</b> / 8 Covered')
    expect(html).toContain('All')
    expect(html).toContain('Uncovered')
    expect(html).toContain('Covered')
    expect(html).toContain('evidence expired (stale)')
    expect(html).toContain('Filter acceptance')
    expect(html).not.toContain('筛选验收')
    expect(html).not.toContain('筛选验收')
    expect(html).not.toContain('已覆盖')
  })
})

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

describe('EvidenceSection', () => {
  it('shows the latest six rows newest-first with a "show all" control', () => {
    const html = renderEvidence()
    expect(html).toContain('data-dsh-mission-evidence="true"')
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(6)
    expectOrder(html, [
      'data-dsh-ev-id="e12"', 'data-dsh-ev-id="e11"', 'data-dsh-ev-id="e10"',
      'data-dsh-ev-id="e9"', 'data-dsh-ev-id="e8"', 'data-dsh-ev-id="e7"',
    ])
    expect(html).not.toContain('data-dsh-ev-id="e2"')
    const count = segment(html, 'data-dsh-evidence-count="true"', '>')
    expect(count).toContain('data-visible="6"')
    expect(count).toContain('data-total="12"')
    const countText = segment(html, 'data-dsh-evidence-count="true"', '</span>')
    expect(countText).toContain('显示 6 / 12 条')
    expect(html).toContain(`title="${DICTS.zh['ev.count.title']}"`)
    const showAll = segment(html, '<button type="button" data-dsh-show-all="true"', '</button>')
    expect(showAll).toMatch(/^<button type="button" data-dsh-show-all="true"/u)
    expect(showAll).toContain('aria-expanded="false"')
    expect(showAll).toContain(`aria-controls="${EVIDENCE_LIST_ID}"`)
    expect(showAll).toContain('显示全部 12 条')
    expect(html).not.toContain(DICTS.zh['ev.collapse'])
    expect(html).toContain(`id="${EVIDENCE_LIST_ID}"`)
  })

  it('expands to all 12 rows with "collapse" and aria-expanded true', () => {
    const html = renderEvidence({ showAll: true })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(12)
    expect(countOf(html, 'data-dsh-ev-status=')).toBe(12)
    const showAll = segment(html, '<button type="button" data-dsh-show-all="true"', '</button>')
    expect(showAll).toContain('aria-expanded="true"')
    expect(showAll).toContain(DICTS.zh['ev.collapse'])
    expect(showAll).not.toContain('显示全部')
    const countText = segment(html, 'data-dsh-evidence-count="true"', '</span>')
    expect(countText).toContain('显示 12 / 12 条')
    expect(html.indexOf('data-dsh-ev-id="e12"')).toBeLessThan(html.indexOf('data-dsh-ev-id="e1"'))
  })

  it('filters by measured, stale, self and unverifiable, auto-expanding and hiding show-all', () => {
    const measured = renderEvidence({ evidenceFilter: 'measured' })
    expect(countOf(measured, 'data-dsh-ev-id="')).toBe(8)
    expect(segment(measured, 'data-dsh-evidence-count="true"', '</span>')).toContain('显示 8 / 12 条')
    expect(measured).not.toContain('data-dsh-show-all')
    expect(segment(measured, 'data-dsh-ev-filter="measured"', '</button>')).toContain('aria-pressed="true"')
    expect(segment(measured, 'data-dsh-ev-filter="all"', '</button>')).toContain('aria-pressed="false"')
    expectOrder(measured, ['data-dsh-ev-id="e11"', 'data-dsh-ev-id="e10"', 'data-dsh-ev-id="e9"', 'data-dsh-ev-id="e8"', 'data-dsh-ev-id="e5"', 'data-dsh-ev-id="e4"', 'data-dsh-ev-id="e2"', 'data-dsh-ev-id="e1"'])
    expect(measured).not.toContain('data-dsh-ev-id="e6"')
    expect(measured).not.toContain('data-dsh-ev-id="e3"')
    expect(measured).not.toContain('data-dsh-ev-id="e12"')

    const stale = renderEvidence({ evidenceFilter: 'stale' })
    expect(countOf(stale, 'data-dsh-ev-id="')).toBe(2)
    expect(segment(stale, 'data-dsh-evidence-count="true"', '</span>')).toContain('显示 2 / 12 条')
    expect(stale).not.toContain('data-dsh-show-all')
    expect(stale).toContain('data-dsh-ev-id="e7"')
    expect(stale).toContain('data-dsh-ev-id="e6"')
    expect(segment(stale, 'data-dsh-ev-filter="stale"', '</button>')).toContain('aria-pressed="true"')
    expect(segment(stale, 'data-dsh-clear-filter="true"', '</button>')).toContain('清除筛选')

    const self = renderEvidence({ evidenceFilter: 'self' })
    expect(countOf(self, 'data-dsh-ev-id="')).toBe(1)
    expect(self).toContain('data-dsh-ev-id="e3"')
    expect(self).not.toContain('data-dsh-show-all')

    const unverifiable = renderEvidence({ evidenceFilter: 'unverifiable' })
    expect(countOf(unverifiable, 'data-dsh-ev-id="')).toBe(1)
    expect(unverifiable).toContain('data-dsh-ev-id="e12"')
    expect(unverifiable).not.toContain('data-dsh-show-all')

    const all = renderEvidence()
    expect(countOf(all, 'data-dsh-ev-id="')).toBe(6)
    expect(all).toContain('data-dsh-show-all')
  })

  it('renders chips with four disjoint counts that add up to the total', () => {
    const html = renderEvidence()
    expect(html).toContain('role="group" aria-label="筛选证据"')
    for (const [filter, count] of [['all', 12], ['measured', 8], ['self', 1], ['stale', 2], ['unverifiable', 1]] as const) {
      const chip = segment(html, `<button type="button" data-dsh-ev-filter="${filter}"`, '</button>')
      expect(chip).toMatch(/^<button type="button" data-dsh-ev-filter="(all|measured|self|stale|unverifiable)"/u)
      expect(chip).toContain(`aria-controls="${EVIDENCE_LIST_ID}"`)
      expect(chip).toContain(`>${count}</span>`)
      expect(chip).toContain(filter === 'all' ? 'aria-pressed="true"' : 'aria-pressed="false"')
    }
    expect(html).toContain(`aria-label="${DICTS.zh['ev.filter.aria']}"`)
  })

  it('places the composition bar with an accessible four-bucket label', () => {
    const html = renderEvidence()
    const compAt = html.indexOf('data-dsh-mission-evidence-composition="true"')
    expect(compAt).toBeGreaterThan(-1)
    const compOpen = html.slice(html.lastIndexOf('<div', compAt), html.indexOf('>', compAt))
    expect(compOpen).toContain('role="img"')
    expect(compOpen).toContain('aria-label="证据: 实测 8 · 自述 1 · 已过期 2 · 不可验证 1"')
    const comp = html.slice(compAt, html.indexOf('</div>', compAt))
    for (const [kind, count] of [['measured', 8], ['self', 1], ['stale', 2], ['unverifiable', 1]] as const) {
      expect(comp).toContain(`data-kind="${kind}" data-count="${count}"`)
    }
  })

  it('renders row details: kind, ref, status tag, explanation, ledger time, note and linked criteria', () => {
    const html = renderEvidence({ showAll: true })
    const row = evRow(html, 'e2')
    expect(row).toContain('data-dsh-ev-status="measured"')
    expect(row).toContain('data-dsh-ev-kind="file"')
    expect(row).toContain('e2')
    expect(row).toContain('>file</span>')
    expect(row).toContain('✓')
    expect(row).toContain(DICTS.zh['card.measured'])
    expect(row).toContain('src/client/sections.tsx:232')
    expect(row).toContain('验收行整行改为 button，选中态用 aria-pressed 暴露')
    expect(row).toContain(DICTS.zh['ev.explain.measured'])
    expect(row).toContain(DICTS.zh['ev.time'].replace('{time}', '12-29 09:58'))
    expect(row).toContain(`title="${DICTS.zh['ev.time.title']}"`)
    expect(row).toContain('关联验收 #1')
    expect(row).toContain(`aria-label="复制 e2 的 ref"`)
    expect(row).toContain('data-dsh-copy="e2"')
    expect(row).toContain('>复制</span>')

    const stale = evRow(html, 'e7')
    expect(stale).toContain('data-dsh-ev-status="stale"')
    expect(stale).toContain('!')
    expect(stale).toContain(DICTS.zh['card.stale'])
    expect(stale).toContain(DICTS.zh['ev.explain.stale'])
    expect(stale).toContain('关联验收 #4')

    const self = evRow(html, 'e3')
    expect(self).toContain('data-dsh-ev-status="self"')
    expect(self).toContain('~')
    expect(self).toContain(DICTS.zh['card.self'])
    expect(self).toContain(DICTS.zh['ev.explain.self'])
    expect(self).toContain('关联验收 #2')

    const unknown = evRow(html, 'e12')
    expect(unknown).toContain('data-dsh-ev-status="unverifiable"')
    expect(unknown).toContain('?')
    expect(unknown).toContain(DICTS.zh['card.unverifiable'])
    expect(unknown).toContain(DICTS.zh['ev.explain.unverifiable'])
    expect(unknown).toContain('关联验收 #8')
    expect(unknown).toContain('pnpm test -- overflow-trace')
  })

  it('renders copy on every row and open only on file rows when openFile exists', () => {
    const withOpen = renderEvidence({ showAll: true, canOpenFile: true })
    expect(countOf(withOpen, 'data-dsh-copy="')).toBe(12)
    expect(countOf(withOpen, 'data-dsh-open="')).toBe(3)
    for (const id of ['e2', 'e7', 'e8']) {
      const row = evRow(withOpen, id)
      expect(row).toContain(`data-dsh-open="${id}"`)
      expect(row).toContain(`aria-label="打开 ${id} 的文件位置"`)
      expect(row).toContain('>打开</span>')
      expect(row).toContain(`data-dsh-copy="${id}"`)
    }
    for (const id of ['e1', 'e3', 'e4', 'e5', 'e6', 'e9', 'e10', 'e11', 'e12']) {
      expect(evRow(withOpen, id)).not.toContain('data-dsh-open')
    }

    const withoutOpen = renderEvidence({ showAll: true })
    expect(countOf(withoutOpen, 'data-dsh-copy="')).toBe(12)
    expect(withoutOpen).not.toContain('data-dsh-open')
    expect(withoutOpen).not.toContain(DICTS.zh['ev.open.aria'].replace('{id}', 'e2'))
    expect(evRow(withoutOpen, 'e2')).not.toContain('>打开</span>')
  })

  it('filters to the selected acceptance and shows the linked-count banner', () => {
    const html = renderEvidence({ selectedAccId: 4 })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(2)
    expectOrder(html, ['data-dsh-ev-id="e7"', 'data-dsh-ev-id="e6"'])
    expect(html).toContain('data-dsh-selection-banner="true"')
    expect(html).toContain('验收 #4 关联 2 条')
    expect(html).toMatch(/<button type="button" data-dsh-clear-acc="true"[^>]*>清除<\/button>/u)
    expect(segment(html, 'data-dsh-evidence-count="true"', '</span>')).toContain('显示 2 / 12 条')
    expect(html).not.toContain('data-dsh-show-all')
  })

  it('renders no-match empty state for a selected criterion with an active filter', () => {
    const html = renderEvidence({ selectedAccId: 4, evidenceFilter: 'measured' })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(0)
    const empty = emptyBox(html)
    expect(empty).toContain('data-dsh-ev-empty-kind="noMatchSelected"')
    expect(empty).toContain('验收 #4 没有「实测」证据')
    expect(empty).toContain(DICTS.zh['ev.empty.noMatchSub'])
    expect(empty).toContain('清除筛选')
    expect(empty).toContain('清除验收选中')
    expect(segment(html, 'data-dsh-evidence-count="true"', '</span>')).toContain('显示 0 / 12 条')
    // With an active filter the show-all control is hidden; selection banner stays.
    expect(html).not.toContain('data-dsh-show-all')
    expect(html).toContain('验收 #4 关联 2 条')
  })

  it('renders the no-linked empty state with "clear criterion selection"', () => {
    const html = renderEvidence({ selectedAccId: 6 })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(0)
    const empty = emptyBox(html)
    expect(empty).toContain('data-dsh-ev-empty-kind="noLinked"')
    expect(empty).toContain('验收 #6 暂无关联证据')
    expect(empty).toContain(DICTS.zh['ev.empty.noLinkedSub'])
    expect(empty).toMatch(/data-dsh-clear-acc-empty="true"[^>]*>清除验收选中<\/button>/u)
    expect(empty).not.toContain('清除筛选')
    // The banner still lets the user clear the acceptance; there is no filter to clear.
    expect(html).toContain('验收 #6 关联 0 条')
    expect(html).not.toContain('data-dsh-clear-filter-empty')
    expect(html).not.toContain('data-dsh-show-all')
  })

  it('renders the none-matching empty state for an active filter with no selected criterion', () => {
    const html = renderToStaticMarkup(
      <EvidenceSection snapshot={readySnapshot()} t={tZh} evidenceFilter="stale" />,
    )
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(0)
    const empty = emptyBox(html)
    expect(empty).toContain('data-dsh-ev-empty-kind="none"')
    expect(empty).toContain('没有「已过期」证据')
    expect(empty).toContain(DICTS.zh['ev.empty.noneSub'])
    expect(empty).toContain('清除筛选')
    expect(empty).not.toContain('清除验收选中')
    expect(html).not.toContain('data-dsh-show-all')
  })

  it('renders the no-evidence empty state for an empty ledger', () => {
    const empty = activeSnapshot({
      evidence: [],
      acceptance: [makeAcceptance(1)],
      counts: { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 },
    })
    const html = renderToStaticMarkup(<EvidenceSection snapshot={empty} t={tZh} />)
    expect(html).toContain('data-dsh-ev-empty-kind="noAny"')
    expect(html).toContain(DICTS.zh['ev.empty.noAny'])
    expect(html).toContain(DICTS.zh['ev.empty.noAnySub'])
    expect(html).not.toContain('data-dsh-show-all')
    expect(html).not.toContain('data-dsh-clear-filter-empty')
    expect(html).not.toContain('data-dsh-clear-acc-empty')
    expect(segment(html, 'data-dsh-evidence-count="true"', '</span>')).toContain('显示 0 / 0 条')
  })

  it('hides a note that merely repeats the ref, and shows unlinked claims explicitly', () => {
    const snapshot = activeSnapshot({
      evidence: [
        makeEvidence('e-legacy', { ref: 'duplicate-ref', note: 'duplicate-ref', at: '2026-12-29T09:00:00' }),
      ],
      counts: { evidence: 1, measured: 1, self: 0, stale: 0, unverifiable: 0 },
    })
    const html = renderToStaticMarkup(<EvidenceSection snapshot={snapshot} t={tZh} />)
    expect(countOf(html, 'duplicate-ref')).toBe(1)
    expect(html).toContain('data-dsh-ev-row')
    const row = evRow(html, 'e-legacy')
    expect(row).toContain(DICTS.zh['ev.claims.none'])
    expect(row).not.toContain('data-dsh-acc-meta')
    // A record with both empty and missing acceptance never matches a criterion filter.
    expect(row).not.toContain('关联验收 #')
  })

  it('does not match legacy evidence by ref text when an acceptance is selected', () => {
    const snapshot = activeSnapshot({
      evidence: [
        makeEvidence('e-legacy', { ref: 'pnpm test -- linkage', at: '2026-12-29T09:00:00' }),
      ],
      counts: { evidence: 1, measured: 1, self: 0, stale: 0, unverifiable: 0 },
    })
    const html = renderToStaticMarkup(<EvidenceSection snapshot={snapshot} t={tZh} selectedAccId={1} />)
    expect(html).toContain('data-dsh-ev-empty-kind="noLinked"')
    expect(html).not.toContain('data-dsh-ev-id="e-legacy"')
  })

  it('renders English labels from the dictionary', () => {
    const html = renderEvidence({ showAll: true, canOpenFile: true }, tEn)
    expect(html).toContain('Evidence')
    expect(html).toContain('Showing 12 / 12')
    expect(html).toContain('Show less')
    expect(html).toContain('Copy')
    expect(html).toContain('Open')
    expect(html).toContain('Linked acceptance #1')
    expect(html).toContain('Logged 12-29 09:58')
    expect(html).toContain('Measured: fingerprinted and not stale')
    expect(html).not.toContain('关联验收')
    expect(html).not.toContain('显示 12 / 12')
  })
})

// ---------------------------------------------------------------------------
// Evidence focus bar
// ---------------------------------------------------------------------------

describe('EvidenceFocusBar', () => {
  it('lists the linked criteria and offers locate + clear', () => {
    const record = activeEvidence().find((item) => item.id === 'e4')!
    const html = renderToStaticMarkup(<EvidenceFocusBar record={record} t={tZh} onLocate={() => {}} onClear={() => {}} />)
    expect(html).toContain('data-dsh-evidence-focus="true"')
    expect(html).toContain('证据 e4 关联验收 #3')
    expect(html).toContain('定位验收')
    expect(html).toContain('取消高亮')
    expect(html).toMatch(/<button type="button" data-dsh-locate="true"[^>]*>定位验收<\/button>/u)
    expect(html).toMatch(/<button type="button" data-dsh-clear-focus="true"[^>]*>取消高亮<\/button>/u)
  })

  it('says no linked acceptance and still offers clear for an unlinked record', () => {
    const record = makeEvidence('e-solo', { acceptance: [] })
    const html = renderToStaticMarkup(<EvidenceFocusBar record={record} t={tZh} onLocate={() => {}} onClear={() => {}} />)
    expect(html).toContain(DICTS.zh['ev.claims.none'])
    expect(html).not.toContain('data-dsh-locate')
    expect(html).toContain('data-dsh-clear-focus')
    expect(html).toContain('取消高亮')
  })
})

// ---------------------------------------------------------------------------
// Panel selection wiring
// ---------------------------------------------------------------------------

describe('MissionPanelView selection wiring', () => {
  it('shows the default selection: latest six rows, no filters, no banner or focus bar', () => {
    const html = renderView()
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(6)
    expect(html).toContain('显示 6 / 12 条')
    expect(html).toContain('data-dsh-show-all')
    expect(html).not.toContain('data-dsh-selection-banner')
    expect(html).not.toContain('data-dsh-evidence-focus')
    expect(html).not.toContain('data-dsh-ev-empty')
    expect(countOf(html, 'aria-pressed="true"')).toBe(2) // the two "all" filter chips
    expect(segment(html, 'data-dsh-acc-filter="all"', '</button>')).toContain('aria-pressed="true"')
    expect(segment(html, 'data-dsh-ev-filter="all"', '</button>')).toContain('aria-pressed="true"')
    // Evidence heading is a focusable -1 heading.
    const headingAt = html.indexOf('data-dsh-evidence-heading="true"')
    expect(headingAt).toBeGreaterThan(-1)
    const headingTag = html.slice(html.lastIndexOf('<h2', headingAt), html.indexOf('>', headingAt))
    expect(headingTag).toMatch(/id="[^"]*-evidence-heading"/u)
    expect(headingTag).toContain('tabindex="-1"')
  })

  it('filters evidence when an acceptance is selected and hides show-all', () => {
    const html = renderView({ selection: { ...INITIAL_SELECTION, selectedAccId: 4 } })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(2)
    expectOrder(html, ['data-dsh-ev-id="e7"', 'data-dsh-ev-id="e6"'])
    expect(html).toContain('显示 2 / 12 条')
    expect(html).not.toContain('data-dsh-show-all')
    expect(html).toContain('验收 #4 关联 2 条')
    expect(accRow(html, 4)).toContain('aria-pressed="true"')
    for (const id of [1, 2, 3, 5, 6, 7, 8]) expect(accRow(html, id)).toContain('aria-pressed="false"')
    // Other criteria stay visible while one is selected.
    expect(countOf(html, 'data-dsh-acc-id="')).toBe(8)
    expect(html).not.toContain('data-dsh-evidence-focus')
  })

  it('highlights linked criteria and shows the focus bar when evidence is focused', () => {
    const html = renderView({ selection: { ...INITIAL_SELECTION, selectedEvId: 'e12' } })
    expect(html).toContain('data-dsh-evidence-focus="true"')
    expect(html).toContain('证据 e12 关联验收 #8')
    expect(html).toContain('定位验收')
    expect(evRow(html, 'e12')).toContain('aria-pressed="true"')
    expect(evRow(html, 'e11')).toContain('aria-pressed="false"')
    expect(accRow(html, 8)).toContain('e12 指向')
    expect(accRow(html, 8)).toContain('aria-pressed="false"')
    expect(countOf(html, 'data-dsh-acc-id="')).toBe(8)
    for (const id of [1, 2, 3, 4, 5, 6, 7]) expect(accRow(html, id)).not.toContain('e12 指向')
    expect(html).toContain('data-dsh-show-all')
    expect(segment(html, 'data-dsh-show-all="true"', '</button>')).toContain('aria-expanded="false"')
  })

  it('keeps all rows when evidence focus is combined with show-all', () => {
    const html = renderView({ selection: { ...INITIAL_SELECTION, selectedEvId: 'e4', showAll: true } })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(12)
    expect(evRow(html, 'e4')).toContain('aria-pressed="true"')
    expect(accRow(html, 3)).toContain('e4 指向')
    expect(html).toContain('证据 e4 关联验收 #3')
    expect(segment(html, 'data-dsh-show-all="true"', '</button>')).toContain('aria-expanded="true"')
    expect(segment(html, 'data-dsh-show-all="true"', '</button>')).toContain(DICTS.zh['ev.collapse'])
  })

  it('supports selecting an acceptance and an evidence row at once', () => {
    const html = renderView({ selection: { ...INITIAL_SELECTION, selectedAccId: 4, selectedEvId: 'e7' } })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(2)
    expect(evRow(html, 'e7')).toContain('aria-pressed="true"')
    expect(accRow(html, 4)).toContain('aria-pressed="true"')
    expect(accRow(html, 4)).toContain('e7 指向')
    expect(html).toContain('验收 #4 关联 2 条')
    expect(html).toContain('证据 e7 关联验收 #4')
  })

  it('auto-expands matching rows for a non-all evidence filter', () => {
    const html = renderView({ selection: { ...INITIAL_SELECTION, evFilter: 'measured', showAll: true } })
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(8)
    expect(html).toContain('显示 8 / 12 条')
    expect(html).not.toContain('data-dsh-show-all')
    expect(segment(html, 'data-dsh-ev-filter="measured"', '</button>')).toContain('aria-pressed="true"')
    expect(segment(html, 'data-dsh-ev-filter="all"', '</button>')).toContain('aria-pressed="false"')
  })

  it('shows the no-linked empty state and count 0 for a criterion without evidence', () => {
    const html = renderView({ selection: { ...INITIAL_SELECTION, selectedAccId: 6 } })
    expect(html).toContain('data-dsh-ev-empty-kind="noLinked"')
    expect(html).toContain('验收 #6 暂无关联证据')
    expect(html).toContain('清除验收选中')
    expect(html).toContain('显示 0 / 12 条')
    expect(accRow(html, 6)).toContain('aria-pressed="true"')
  })

  it('renders open buttons for file rows only when openFile is available', () => {
    const withOpen = renderView({
      selection: { ...INITIAL_SELECTION, showAll: true },
      canOpenFile: true,
    })
    expect(countOf(withOpen, 'data-dsh-open="')).toBe(3)
    expect(withOpen).toContain('data-dsh-open="e2"')
    expect(withOpen).toContain('data-dsh-open="e7"')
    expect(withOpen).toContain('data-dsh-open="e8"')
    expect(countOf(withOpen, 'data-dsh-copy="')).toBe(12)

    const withoutOpen = renderView({ selection: { ...INITIAL_SELECTION, showAll: true } })
    expect(withoutOpen).not.toContain('data-dsh-open')
    expect(countOf(withoutOpen, 'data-dsh-copy="')).toBe(12)
  })

  it('keeps every button typed and every aria-controls target present', () => {
    const html = renderView()
    // No <button> without an explicit type="button".
    const buttons = html.match(/<button[^>]*>/gu) ?? []
    expect(buttons.length).toBeGreaterThan(20)
    for (const button of buttons) expect(button).toContain('type="button"')
    // Both list ids exist and every aria-controls points at one of them. Live cards
    // generate per-instance ids (useId), because right-sidebar tabs stay mounted for
    // background Sessions; fixed ids would collide across mounted cards.
    const acceptanceId = /id="([^"]*-acceptance-list)"/u.exec(html)?.[1]
    const evidenceId = /id="([^"]*-evidence-list)"/u.exec(html)?.[1]
    expect(acceptanceId).toBeTruthy()
    expect(evidenceId).toBeTruthy()
    const controls = [...html.matchAll(/aria-controls="([^"]+)"/gu)].map((match) => match[1])
    expect(controls.length).toBeGreaterThan(10)
    for (const target of controls) {
      expect([acceptanceId, evidenceId]).toContain(target)
      expect(html).toContain(`id="${target}"`)
    }
    // Filter chips expose aria-pressed, show-all exposes aria-expanded.
    expect(html).toContain('aria-pressed=')
    expect(html).toContain('aria-expanded="false"')
    // The only aria-label attributes sit on interactive roles or role="img".
    const labels = [...html.matchAll(/aria-label="([^"]*)"/gu)]
    expect(labels.length).toBeGreaterThan(8)
    // role=status live regions use polite, and the summary is SR-only.
    expect(html).toContain('role="status" aria-live="polite"')
    // Refresh is a 28px button; filter chips are 28px; rows are at least 44px.
    expect(segment(html, 'data-dsh-acc-filter="all"', '>')).toContain('min-height:28px')
    expect(segment(html, 'data-dsh-acc-row=', '>')).toContain('min-height:44px')
  })

  it('renders the closed mission with the same interactive card (only the status is frozen)', () => {
    const html = renderView({ snapshot: closedSnapshot() })
    expect(html).toContain('data-dsh-next-kind="closed"')
    expect(html).toContain('data-dsh-next-tone="neutral"')
    expect(countOf(html, 'data-dsh-ev-id="')).toBe(6)
    expect(countOf(html, 'data-dsh-acc-id="')).toBe(8)
    expect(html).toContain('显示 6 / 12 条')
    expect(accRow(html, 2)).toContain('data-dsh-reason="selfOnly"')
    expect(accRow(html, 6)).toContain('data-dsh-reason="none"')
    // No "next step asks for evidence" wording remains in the frozen card.
    expect(html).not.toContain('还差 2 条验收未覆盖')
    expect(html).not.toContain('data-dsh-next-item')
  })
})

// ---------------------------------------------------------------------------
// Source wiring
// ---------------------------------------------------------------------------

describe('source wiring', () => {
  const panelSource = readFileSync(resolve(process.cwd(), 'src/client/panel.tsx'), 'utf8')
  const sectionsSource = readFileSync(resolve(process.cwd(), 'src/client/sections.tsx'), 'utf8')

  it('wires every selection/filter/evidence announcement key through the action live region', () => {
    const keys = [
      'ev.announce.selected', 'ev.announce.selectedNone', 'ev.announce.cleared', 'ev.announce.evidence',
      'ev.announce.evidenceCleared', 'ev.announce.evFilter', 'ev.announce.accFilter', 'ev.announce.showAll',
      'ev.announce.collapse', 'ev.announce.selectionCleared', 'ev.announce.evidenceClearedHidden',
      'ev.announce.located', 'ev.announce.clearFilter', 'ev.announce.clearAccFilter',
    ]
    for (const key of keys) {
      expect(panelSource, `panel should announce ${key}`).toContain(key)
    }
  })

  it('calls reconcileSelection when filters/expansion change and after new snapshots', () => {
    expect(countOf(panelSource, 'reconcileSelection(')).toBeGreaterThanOrEqual(8)
    expect(panelSource).toContain("t('ev.announce.selectionCleared')")
    expect(panelSource).toContain("t('ev.announce.evidenceClearedHidden')")
  })

  it('does not reset on a same-mission poll and resets on session or mission change', () => {
    expect(panelSource).toContain("previous.session !== current.session")
    expect(panelSource).toContain('previous.missionId !== current.missionId')
    expect(panelSource).toContain('commitSelection(INITIAL_SELECTION)')
    // Polling semantics retained.
    expect(panelSource).toContain('const POLL_MS = 2500')
    expect(panelSource).toContain('document.visibilityState === \'hidden\'')
    expect(panelSource).toContain('seq !== seqRef.current')
    expect(panelSource).toContain('loadedSessionRef.current !== target')
    expect(panelSource).toContain("{ phase: 'loading' }")
  })

  it('uses the new aside contract without onRefresh and forwards staleError', () => {
    const call = segment(panelSource, '<MissionAsideView', '/>')
    expect(call).not.toContain('onRefresh')
    expect(call).not.toContain('refresh')
    expect(call).toContain('onOpenSidebar')
    expect(call).toContain('staleError')
    expect(call).toContain('snapshot={mission}')
  })

  it('consumes openFile only for file rows and keeps clipboard work in click handlers', () => {
    expect(panelSource).toContain('props.openFile !== undefined')
    expect(panelSource).toContain('openFileRef.current')
    expect(panelSource).toContain("if (record.kind !== 'file') return")
    expect(panelSource).toContain('navigator.clipboard')
    expect(panelSource).toContain("document.execCommand('copy')")
    expect(panelSource).toContain('area.value = text')
    expect(panelSource).toContain('async function copyText')
    expect(sectionsSource).not.toContain('navigator')
    expect(sectionsSource).not.toContain('document.')
    expect(sectionsSource).not.toContain('addEventListener')
    expect(panelSource).not.toContain('addEventListener')
  })

  it('keeps the panel self-contained (no card/dock imports, no network calls)', () => {
    expect(panelSource).not.toContain("from './card'")
    expect(panelSource).not.toContain("from './dock'")
    expect(panelSource).not.toContain('fetch(')
    expect(sectionsSource).not.toContain("from './card'")
    expect(sectionsSource).not.toContain("from './panel'")
    expect(sectionsSource).not.toContain('fetch(')
    // The legacy D1 block exports are gone from sections; only pure helpers remain for the aside.
    expect(sectionsSource).not.toContain('export function OverviewBlock')
    expect(sectionsSource).not.toContain('export function EvidenceBlock')
  })
})

// ---------------------------------------------------------------------------
// Direct helper checks retained from the v0.9 suite
// ---------------------------------------------------------------------------

describe('retained helpers', () => {
  it('keeps the legacy helper exports functional', () => {
    const snapshot = activeSnapshot()
    expect(snapshot.acceptance.length).toBe(8)
    // HistoryBlock keeps the goal, outcome and frozen fraction.
    const history = renderToStaticMarkup(<HistoryBlock snapshot={snapshot} t={tZh} />)
    expect(history).toContain('data-dsh-mission-history')
    expect(history).toContain('m-prev1')
    expect(history).toContain('已交付')
    expect(history).toContain('6/6')
    expect(history).toContain('部分交付')
    expect(history).toContain('统一覆盖环与证据构成条的分段配色')
    // PlanBlock keeps steps and basis.
    const plan = renderToStaticMarkup(<PlanBlock plan={PLAN} t={tZh} />)
    expect(plan).toContain('data-dsh-mission-plan')
    expect(plan).toContain('计划')
    expect(plan).toContain('#1')
    expect(plan).toContain('已记录')
    expect(plan).toContain('4 步')
    expect(plan).toContain('右侧栏收口为唯一实时完整卡')
    expect(plan).toContain('依据')
  })
})
