import { describe, expect, it, vi } from 'vitest'
import { apply, openMissionAside, ASIDE_SECTION_ID } from '../src/client/index'
import type { MissionFace } from '../src/client/remote'
import type { SlotsLike } from '../src/client/register-slot'
import { MISSION_NAMESPACE, PACKAGE_NAME, emptySnapshot } from '../src/shared'

interface Registration {
  readonly options: {
    readonly name: string
    readonly key?: string
    readonly id?: string
    readonly order?: number
    readonly label?: string | (() => string)
    readonly locale?: string
    readonly inject?: () => Record<string, unknown>
  }
  readonly component: unknown
}

/**
 * Minimal Cordis/slots harness for the client half: inject callbacks run synchronously
 * for the services it provides, and every slot registration is captured.
 */
function harness(): {
  ctx: Parameters<typeof apply>[0]
  registrations: Registration[]
  injectDeps: string[][]
} {
  const registrations: Registration[] = []
  const injectDeps: string[][] = []
  const slots = {
    spec: (name: string) => ({ kind: name === 'conversation.session.panel.section' ? 'list' as const : 'keyed' as const }),
    entries: () => [],
    inject: (_name: string, callback: () => (() => void) | void) => {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    register: (options: Registration['options'], component: unknown) => {
      registrations.push({ options, component })
      return () => {}
    },
  }
  const face: MissionFace = {
    snapshot: async () => ({ ok: true, value: JSON.stringify(emptySnapshot()) }),
    team: async () => ({ ok: true, value: JSON.stringify({ v: 1, readAt: '', swarm: null, tower: null, context: null }) }),
  }
  const remote: Record<string, unknown> = {
    $mount: async () => async () => {},
    [MISSION_NAMESPACE]: face,
  }
  const services: Record<string, unknown> = {
    remote,
    sidebarRight: { openTab: () => {} },
    sidebarRightTabs: { entries: () => [], register: () => () => {} },
    // DSH 0.4 associated service keys use `:` instead of `.`. The second inject waits
    // for the namespaced service; the callback reads the face from the parent `remote`
    // object under the same key (property access stays dotted).
    [`remote:${MISSION_NAMESPACE}`]: face,
  }
  const ctx = {
    get(name: string) {
      return name === 'slots' ? slots : undefined
    },
    effect(fn: () => (() => void) | void) {
      fn()
      return () => {}
    },
    inject(deps: string[], callback: (scope: unknown) => unknown) {
      injectDeps.push([...deps])
      if (!deps.every((dep) => dep in services)) return
      callback({
        remote: services.remote,
        sidebarRight: services.sidebarRight,
        sidebarRightTabs: services.sidebarRightTabs,
        effect: ctx.effect,
      })
    },
  }
  return { ctx, registrations, injectDeps }
}

describe('client apply wiring', () => {
  it('waits on the associated remote: namespace key, not the legacy dotted key', () => {
    const { ctx, injectDeps } = harness()
    apply(ctx)
    expect(injectDeps).toContainEqual(['remote', `remote:${MISSION_NAMESPACE}`])
    expect(injectDeps.flat().some((dep) => dep.startsWith('remote.'))).toBe(false)
  })

  it('reads the mounted namespace by MISSION_NAMESPACE, not a hardcoded name', async () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const panel = registrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
    expect(panel?.options.key).toBe(PACKAGE_NAME)
    const injected = panel?.options.inject?.() as {
      snapshot: (sessionId: string) => Promise<{ ok: boolean; snapshot?: { empty?: boolean } }>
    }
    const outcome = await injected.snapshot('session-1')
    expect(outcome.ok).toBe(true)
    expect(outcome.snapshot?.empty).toBe(true)
  })

  it('feeds the composer dock from the same mounted face', async () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const dock = registrations.find((entry) => entry.options.name === 'conversation.input.dock')
    const injected = dock?.options.inject?.() as {
      snapshot: (sessionId: string) => Promise<{ ok: boolean }>
    }
    expect((await injected.snapshot('session-1')).ok).toBe(true)
  })

  it('registers a Mission section in the floating Session panel', async () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const section = registrations.find((entry) => entry.options.name === 'conversation.session.panel.section')
    expect(section?.options.id).toBe(ASIDE_SECTION_ID)
    expect(section?.options.id).toBe('mission-deck')
    expect(section?.options.order).toBe(1000)
    expect(section?.options.locale).toBe('dsh-mission-deck')
    expect(typeof section?.options.label).toBe('function')
    expect((section?.options.label as () => string)()).toBe('任务卡')
    const injected = section?.options.inject?.() as {
      snapshot: (sessionId: string) => Promise<{ ok: boolean }>
      team: (sessionId: string) => Promise<{ ok: boolean, team: unknown }>
      openSidebar: () => void
    }
    expect((await injected.snapshot('session-1')).ok).toBe(true)
    expect((await injected.team('session-1')).ok).toBe(true)
    expect(typeof injected.openSidebar).toBe('function')
  })

  it('keeps its own section id and never claims the reserved environment row', () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const section = registrations.find((entry) => entry.options.name === 'conversation.session.panel.section')
    expect(section?.options.id).toBe(ASIDE_SECTION_ID)
    expect(section?.options.id).not.toBe('environment')
    expect(registrations.some((entry) => entry.options.name === 'conversation.session.panel.environment.row')).toBe(false)
  })
})

describe('openMissionAside', () => {
  const fakeSlots = (entries: readonly { options: { id?: string } }[]): SlotsLike => ({
    entries: () => entries as never,
    inject: () => () => {},
    register: () => () => {},
  })

  it('returns false when the section is not registered', () => {
    expect(openMissionAside(fakeSlots([]), undefined)).toBe(false)
  })

  it('returns false when the Session panel toggle is absent or disabled', () => {
    const slots = fakeSlots([{ options: { id: ASIDE_SECTION_ID } }])
    expect(openMissionAside(slots, { querySelectorAll: () => [], querySelector: () => null } as never)).toBe(false)
    const disabled = { getClientRects: () => [{}], getAttribute: (name: string) => name === 'aria-disabled' ? 'true' : null }
    expect(openMissionAside(slots, {
      querySelectorAll: () => [disabled],
      querySelector: () => null,
    } as never)).toBe(false)
  })

  it('reveals and uncollapses the section when the Session panel is already open', () => {
    const slots = fakeSlots([{ options: { id: ASIDE_SECTION_ID } }])
    const click = vi.fn()
    const collapse = vi.fn()
    const scrollIntoView = vi.fn()
    const toggle = {
      click,
      getClientRects: () => [{}],
      getAttribute: (name: string) => name === 'aria-expanded' ? 'true' : null,
    }
    const section = {
      hasAttribute: (name: string) => name === 'data-section-collapsed',
      querySelector: (selector: string) => selector === '[data-section-collapse]' ? { click: collapse } : null,
      scrollIntoView,
    }
    const doc = {
      querySelectorAll: (selector: string) => selector === '[data-session-panel-toggle]' ? [toggle] : [],
      querySelector: (selector: string) => selector === `[data-session-panel-section="${ASIDE_SECTION_ID}"]` ? section : null,
    }
    expect(openMissionAside(slots, doc as never)).toBe(true)
    expect(click).not.toHaveBeenCalled()
    expect(collapse).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })
})
