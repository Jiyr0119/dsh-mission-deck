import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Tone } from '../src/client/theme'
import { CoverageRing, EvidenceComposition } from '../src/client/viz'

const CIRCUMFERENCE = 2 * Math.PI * 33

/** Every opening tag named `tag` in the static markup. */
function tags(html: string, tag: string): string[] {
  return html.match(new RegExp(`<${tag}\\b[^>]*>`, 'g')) ?? []
}

/** Read one attribute from a single tag. */
function attr(tag: string, name: string): string {
  return tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? ''
}

/** Visible text with every tag (and therefore every attribute) removed. */
function textOf(html: string): string {
  return html.replace(/<[^>]*>/g, '')
}

/** The four-kind segments of a composition bar (the all-zero track is not one). */
function compositionSegments(html: string): string[] {
  return tags(html, 'span').filter((tag) => attr(tag, 'data-kind') !== '')
}

function parseArc(circle: string): { arc: number; rest: number; offset: number } {
  const [arcText, restText] = attr(circle, 'stroke-dasharray').split(/\s+/)
  return {
    arc: Number(arcText),
    rest: Number(restText),
    offset: Number(attr(circle, 'stroke-dashoffset')),
  }
}

describe('CoverageRing', () => {
  it('renders an accessible 80×80 SVG with one arc per criterion and the center fraction at 64px', () => {
    const label = '验收覆盖 1/2：已覆盖 1，需关注 1'
    const html = renderToStaticMarkup(
      <CoverageRing tones={['green', 'amber']} covered={1} total={2} size={64} caption="覆盖" label={label} />,
    )

    expect(html).toContain('role="img"')
    expect(html).toContain(`aria-label="${label}"`)
    expect(html).toContain('data-dsh-mission-coverage-ring')
    expect(html).toContain('viewBox="0 0 80 80"')
    expect(html).toContain('width:64px;height:64px')
    // The ring is exposed once as role="img"; the SVG and the center overlay are hidden.
    expect((html.match(/role="img"/g) ?? []).length).toBe(1)
    expect((html.match(/aria-hidden="true"/g) ?? []).length).toBe(2)
    expect(html).toContain('focusable="false"')

    const circles = tags(html, 'circle')
    expect(circles).toHaveLength(2)
    expect(circles[0]).toContain('data-tone="green"')
    expect(circles[0]).toContain('data-segment="1"')
    expect(circles[0]).toMatch(/stroke:var\(--dsw-alias-state-success-primary/)
    expect(circles[1]).toContain('data-tone="amber"')
    expect(circles[1]).toContain('data-segment="2"')
    expect(circles[1]).toMatch(/stroke:var\(--dsw-alias-state-warn-primary/)

    for (const circle of circles) {
      expect(circle).toContain('stroke-width="8.5"')
      expect(circle).toContain('stroke-dasharray="')
      expect(circle).toContain('stroke-dashoffset="')
      expect(circle).toContain('transform="rotate(-90 40 40)"')
      // Colors are inline CSS strokes, never presentation attributes (CSS vars/mixes).
      expect(circle).not.toMatch(/\sstroke="/)
    }

    const text = textOf(html)
    expect(text).toContain('1/2')
    expect(text).toContain('覆盖')
    // Large covered count, smaller muted "/total", bold tabular figures.
    expect(html).toMatch(/font-weight:700/)
    expect(html).toContain('font-variant-numeric:tabular-nums')
    expect(html).toContain('--dsw-alias-label-secondary')
  })

  it('defaults to a 64px ring', () => {
    const html = renderToStaticMarkup(
      <CoverageRing tones={['green']} covered={1} total={1} caption="Coverage" label="Coverage 1/1" />,
    )
    expect(html).toContain('width:64px;height:64px')
    expect(textOf(html)).toContain('1/1')
    expect(textOf(html)).toContain('Coverage')
  })

  it('omits the center text and caption at 20px so the caller can show x/y beside it', () => {
    const html = renderToStaticMarkup(
      <CoverageRing tones={['green', 'neutral']} covered={1} total={2} size={20} caption="覆盖" label="验收覆盖 1/2" />,
    )

    expect(html).toContain('width:20px;height:20px')
    expect(tags(html, 'circle')).toHaveLength(2)
    expect(textOf(html)).not.toContain('1/2')
    expect(textOf(html)).not.toContain('覆盖')
    expect(html).not.toContain('font-variant-numeric')
    expect(html).not.toContain('position:absolute')
    // Only the SVG is hidden; there is no center overlay.
    expect((html.match(/aria-hidden="true"/g) ?? []).length).toBe(1)
    expect(html).toContain('role="img"')
  })

  it('switches the center on at exactly 40px', () => {
    const at40 = renderToStaticMarkup(
      <CoverageRing tones={['green', 'green']} covered={2} total={2} size={40} caption="覆盖" label="验收覆盖 2/2" />,
    )
    const at39 = renderToStaticMarkup(
      <CoverageRing tones={['green', 'green']} covered={2} total={2} size={39} caption="覆盖" label="验收覆盖 2/2" />,
    )
    expect(textOf(at40)).toContain('2/2')
    expect(textOf(at40)).toContain('覆盖')
    expect(textOf(at39)).not.toContain('2/2')
    expect(textOf(at39)).not.toContain('覆盖')
  })

  it('draws a single gray base ring when there are no criteria', () => {
    const html = renderToStaticMarkup(
      <CoverageRing tones={[]} covered={0} total={0} caption="覆盖" label="验收覆盖 0/0：还没有验收标准" />,
    )

    expect(html).toContain('<svg')
    expect(html).toContain('viewBox="0 0 80 80"')
    const circles = tags(html, 'circle')
    expect(circles).toHaveLength(1)
    expect(circles[0]).toContain('data-role="track"')
    expect(circles[0]).not.toContain('stroke-dasharray')
    expect(circles[0]).toMatch(/stroke:var\(--dsw-alias-state-idle-primary/)
    expect(textOf(html)).toContain('0/0')
    expect(textOf(html)).toContain('覆盖')
  })

  it('keeps all 12 arcs finite, separated and inside the ring at 20px', () => {
    const tones: Tone[] = Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? 'green' : 'amber'))
    const small = renderToStaticMarkup(
      <CoverageRing tones={tones} covered={6} total={12} size={20} label="验收覆盖 6/12" />,
    )
    const large = renderToStaticMarkup(
      <CoverageRing tones={tones} covered={6} total={12} size={64} label="验收覆盖 6/12" />,
    )

    for (const html of [small, large]) {
      expect(html).not.toMatch(/NaN|Infinity|undefined/)
      expect(tags(html, 'circle')).toHaveLength(12)
    }

    const smallArcs = tags(small, 'circle').map(parseArc)
    const largeArcs = tags(large, 'circle').map(parseArc)
    for (const { arc, rest, offset } of [...smallArcs, ...largeArcs]) {
      expect(Number.isFinite(arc)).toBe(true)
      expect(Number.isFinite(rest)).toBe(true)
      expect(Number.isFinite(offset)).toBe(true)
      expect(arc).toBeGreaterThan(0)
      expect(rest).toBeGreaterThan(0)
      expect(arc).toBeLessThan(CIRCUMFERENCE)
      expect(offset).toBeLessThan(0)
      expect(offset).toBeGreaterThanOrEqual(-CIRCUMFERENCE)
    }

    const smallTotal = smallArcs.reduce((sum, { arc }) => sum + arc, 0)
    const largeTotal = largeArcs.reduce((sum, { arc }) => sum + arc, 0)
    // Arcs never overlap: their total length plus gaps stays within the circumference.
    expect(smallTotal).toBeLessThan(CIRCUMFERENCE)
    expect(largeTotal).toBeLessThan(CIRCUMFERENCE)
    expect(CIRCUMFERENCE - smallTotal).toBeGreaterThan(30)
    // The 20px ring narrows its gap below 24px, so its arcs are slightly longer.
    expect(smallArcs[0]!.arc).toBeGreaterThan(largeArcs[0]!.arc)
  })

  it('maps every tone onto a host token, with the neutral ring using the solid idle gray', () => {
    const html = renderToStaticMarkup(
      <CoverageRing tones={['neutral', 'red', 'accent']} covered={0} total={3} size={20} label="验收覆盖 0/3" />,
    )
    const circles = tags(html, 'circle')
    expect(circles).toHaveLength(3)
    expect(circles[0]).toMatch(/stroke:var\(--dsw-alias-state-idle-primary/)
    expect(circles[1]).toMatch(/stroke:var\(--dsw-alias-state-error-primary/)
    expect(circles[2]).toMatch(/stroke:var\(--dsw-alias-button-info-fill/)
    expect(circles[0]).not.toContain('color-mix')
  })
})

describe('EvidenceComposition', () => {
  const label = '证据构成：实测 3 条，自述 1 条，已过期 2 条，不可验证 4 条'

  it('paints four ordered segments whose flex growth matches the counts and whose fills are token-derived', () => {
    const html = renderToStaticMarkup(
      <EvidenceComposition counts={{ measured: 3, self: 1, stale: 2, unverifiable: 4 }} label={label} />,
    )

    expect(html).toContain('role="img"')
    expect(html).toContain(`aria-label="${label}"`)
    expect(html).toContain('data-dsh-mission-evidence-composition')
    expect(textOf(html)).toBe('')
    expect(html).not.toContain('<style')

    const outer = tags(html, 'div')[0]
    expect(outer).toContain('display:flex')
    expect(outer).toContain('gap:3px')
    expect(outer).toContain('align-items:stretch')
    expect(outer).toContain('width:100%')
    expect(outer).toContain('min-width:0')
    expect(outer).toContain('height:6px')

    const segments = compositionSegments(html)
    expect(segments).toHaveLength(4)
    expect(segments.map((tag) => attr(tag, 'data-kind'))).toEqual(['measured', 'self', 'stale', 'unverifiable'])
    expect(segments.map((tag) => attr(tag, 'data-count'))).toEqual(['3', '1', '2', '4'])
    for (const tag of segments) {
      expect(tag).toContain('flex-basis:0')
      expect(tag).toContain('min-width:4px')
      expect(tag).toContain('border-radius:999px')
    }

    const measured = segments[0]!
    expect(measured).toContain('flex-grow:3')
    const measuredStyle = attr(measured, 'style')
    expect(measuredStyle).toContain('background-color:var(--dsw-alias-state-success-primary')
    expect(measuredStyle).not.toContain('gradient')
    expect(measuredStyle).not.toContain('box-shadow')

    const self = segments[1]!
    expect(self).toContain('flex-grow:1')
    const selfStyle = attr(self, 'style')
    expect(selfStyle).toContain('background-color:color-mix(in srgb,')
    expect(selfStyle).toContain('--dsw-alias-state-warn-primary')
    expect(selfStyle).toContain('55%')
    expect(selfStyle).toContain('--dsw-alias-bg-layer-3')
    // Self-reported evidence carries an inset outline so it reads apart from stale amber.
    expect(selfStyle).toContain('box-shadow:inset 0 0 0 1px color-mix(in srgb,')
    expect(selfStyle).toContain('80%')
    expect(selfStyle).not.toContain('gradient')

    const stale = segments[2]!
    expect(stale).toContain('flex-grow:2')
    const staleStyle = attr(stale, 'style')
    expect(staleStyle).toContain('background-color:var(--dsw-alias-state-warn-primary')
    expect(staleStyle).not.toContain('box-shadow')
    expect(staleStyle).not.toContain('gradient')

    const unverifiable = segments[3]!
    expect(unverifiable).toContain('flex-grow:4')
    const unverifiableStyle = attr(unverifiable, 'style')
    expect(unverifiableStyle).toContain('background-color:color-mix(in srgb,')
    expect(unverifiableStyle).toContain('14%, transparent)')
    expect(unverifiableStyle).toContain('--dsw-alias-state-warn-primary')
    expect(unverifiableStyle).toContain('background-image:repeating-linear-gradient(135deg,')
    expect(unverifiableStyle).toContain(' 0 2px, transparent 2px 5px)')
  })

  it('omits zero-count buckets without leaving gaps and keeps their counts in the label', () => {
    const mixedLabel = '证据构成：实测 2 条，自述 0 条，已过期 0 条，不可验证 1 条'
    const html = renderToStaticMarkup(
      <EvidenceComposition counts={{ measured: 2, self: 0, stale: 0, unverifiable: 1 }} label={mixedLabel} />,
    )

    expect(html).toContain(`aria-label="${mixedLabel}"`)
    const segments = compositionSegments(html)
    expect(segments).toHaveLength(2)
    expect(segments.map((tag) => attr(tag, 'data-kind'))).toEqual(['measured', 'unverifiable'])
    expect(segments.map((tag) => attr(tag, 'data-count'))).toEqual(['2', '1'])
    expect(segments[0]).toContain('flex-grow:2')
    expect(segments[1]).toContain('flex-grow:1')
    expect(html).not.toContain('data-kind="self"')
    expect(html).not.toContain('data-kind="stale"')
    expect(html).not.toContain('data-role="track"')
  })

  it('keeps its height and width with a muted track when every count is zero', () => {
    const zeroLabel = '证据构成：实测 0 条，自述 0 条，已过期 0 条，不可验证 0 条'
    const html = renderToStaticMarkup(
      <EvidenceComposition counts={{ measured: 0, self: 0, stale: 0, unverifiable: 0 }} height={8} label={zeroLabel} />,
    )

    expect(html).toContain('role="img"')
    expect(html).toContain(`aria-label="${zeroLabel}"`)
    expect(textOf(html)).toBe('')
    expect(compositionSegments(html)).toHaveLength(0)

    const spans = tags(html, 'span')
    expect(spans).toHaveLength(1)
    expect(spans[0]).toContain('data-role="track"')
    const trackStyle = attr(spans[0]!, 'style')
    expect(trackStyle).toContain('background-color:color-mix(in srgb, var(--dsw-alias-label-secondary')
    expect(trackStyle).toContain('16%, transparent)')
    expect(trackStyle).toContain('border-radius:999px')

    const outer = tags(html, 'div')[0]!
    expect(outer).toContain('height:8px')
    expect(outer).toContain('width:100%')
    expect(outer).toContain('min-width:0')
  })
})

describe('viz source', () => {
  it('stays pure, token-only and free of private palettes, global CSS or network calls', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/viz.tsx'), 'utf8')

    // No private palette: every color arrives through theme tokens/helpers.
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(source).not.toMatch(/\brgba?\(/)
    expect(source).toContain("from './theme'")
    expect(source).toContain('toneColor')
    expect(source).toContain('tint')
    expect(source).toContain('COLORS.green')
    expect(source).toContain('COLORS.amber')
    expect(source).toContain('COLORS.idle')

    // Stateless, side-effect-free, no network, no stylesheet injection.
    expect(source).not.toMatch(/useState|useEffect|useLayoutEffect|useMemo|useRef/)
    expect(source).not.toMatch(/setInterval|setTimeout|requestAnimationFrame|MutationObserver/)
    expect(source).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket/)
    expect(source).not.toContain('<style')
    expect(source).not.toMatch(/\.css['"]/)
    expect(source).not.toMatch(/https?:\/\//)
    // No default export: the module is a named-export surface only.
    expect(source).not.toMatch(/export\s+default\b/)
  })
})
