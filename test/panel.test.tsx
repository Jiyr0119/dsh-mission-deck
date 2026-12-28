import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DICTS, LOCALE_IDS } from '../src/client/locales'
import { MissionPanel, TeamSection, type PanelProps } from '../src/client/panel'
import { emptyTeamView, type TeamView } from '../src/shared'

const REPO_URL = 'https://github.com/Jiyr0119/dsh-mission-deck'
const t = (key: string): string => key

/** Host reads that must never run while rendering the panel statically. */
const never: PanelProps['snapshot'] = async () => ({ ok: false, code: 'unused', error: 'not read' })
const neverTeam: PanelProps['team'] = async () => ({ ok: false, code: 'unused', error: 'not read' })

/** Render the panel once; effects (polling) do not run under static markup. */
function renderPanel(t: (key: string) => string, sessionId: string | null = 's-1'): string {
  return renderToStaticMarkup(
    <MissionPanel sessionId={sessionId ?? undefined} t={t} snapshot={never} team={neverTeam} />,
  )
}

describe('MissionPanel Star row', () => {
  it('renders a plain GitHub link with target and rel hints', () => {
    const html = renderPanel(t)
    expect(html).toContain('data-dsh-mission-star')
    expect(html).toContain(`href="${REPO_URL}"`)
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noreferrer"')
    expect(html).toContain('star.ask')
    expect(html).toContain('star.cta')
  })

  it('is the last block of the panel, after the team section and stale-read error block', () => {
    const html = renderPanel(t)
    expect(html.indexOf('data-dsh-mission-star')).toBeGreaterThan(html.indexOf('aria-live="polite"'))
    expect(html.lastIndexOf('star.cta')).toBeGreaterThan(html.indexOf('aria-live="polite"'))

    // Source order mirrors the DOM order: Star row after TeamSection, the error block and
    // the closing aria-live region.
    const source = readFileSync(resolve(process.cwd(), 'src/client/panel.tsx'), 'utf8')
    const star = source.lastIndexOf('<StarRow')
    expect(star).toBeGreaterThan(source.indexOf('<TeamSection team='))
    expect(star).toBeGreaterThan(source.indexOf("t('panel.staleRead')"))
  })

  it('renders even when no session is selected', () => {
    const html = renderPanel(t, null)
    expect(html).toContain('panel.noSession')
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
})

describe('MissionPanel layout', () => {
  it('places the mission sections in overview → acceptance → plan → evidence order, then team and star', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/panel.tsx'), 'utf8')
    const order = ['data="overview"', 'data="acceptance"', 'data="plan"', 'data="evidence"', '<TeamSection team=', '<StarRow']
    const positions = order.map((needle) => source.indexOf(needle))
    for (const position of positions) expect(position).toBeGreaterThan(-1)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('announces only a compact status line, not the whole polling card', () => {
    const html = renderPanel(t)
    expect(html.match(/aria-live="polite"/gu) ?? []).toHaveLength(1)
    const live = html.slice(html.indexOf('aria-live="polite"') - 80, html.indexOf('aria-live="polite"') + 120)
    expect(live).toContain('role="status"')
    expect(live).not.toContain('data-dsh-mission-overview')
  })

  it('keeps the floating aside section empty until a mission exists', () => {
    const html = renderToStaticMarkup(
      <MissionPanel sessionId="s-1" t={t} snapshot={never} team={neverTeam} variant="aside" />,
    )
    expect(html).toBe('')
  })
})

describe('TeamSection', () => {
  const team: TeamView = {
    v: 1,
    readAt: '2026-12-28T00:00:00.000Z',
    swarm: null,
    tower: null,
    context: { used: 103_500, window: 1_000_000, pct: 10 },
    subagents: [
      { id: 'c1', label: '编写 AIS 接入调用指南草稿', mode: 'one-shot', activity: 'running', depth: 1, parentId: 's1', path: 'writer' },
      { id: 'c2', label: '设计接口契约与幂等语义', mode: 'continuable', activity: 'inactive', depth: 2, parentId: 'c1', path: null },
    ],
  }

  it('shows the real context budget and the subagent roster', () => {
    const html = renderToStaticMarkup(<TeamSection team={team} t={t} />)
    expect(html).toContain('team.title')
    expect(html).toContain('team.context')
    expect(html).toContain('103.5k / 1.0M')
    expect(html).toContain('10%')
    expect(html).toContain('team.subagents')
    expect(html).toContain('编写 AIS 接入调用指南草稿')
    expect(html).toContain('设计接口契约与幂等语义')
    expect(html).toContain('team.subagentRunning')
    expect(html).toContain('team.subagentInactive')
    expect(html).toContain('aria-label="team.context 10%"')
  })

  it('renders nothing when every team adapter is empty', () => {
    expect(renderToStaticMarkup(<TeamSection team={emptyTeamView()} t={t} />)).toBe('')
  })
})
