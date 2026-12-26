import { describe, expect, it } from 'vitest'
import { apply } from '../src/client/index'
import type { MissionFace } from '../src/client/remote'
import { MISSION_NAMESPACE, PACKAGE_NAME, emptySnapshot } from '../src/shared'

interface Registration {
  readonly options: {
    readonly name: string
    readonly key?: string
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
} {
  const registrations: Registration[] = []
  const slots = {
    spec: () => ({ kind: 'keyed' as const }),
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
    // The second inject waits for the namespace service; the callback reads the face
    // from the parent `remote` object under the same key.
    [`remote.${MISSION_NAMESPACE}`]: face,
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
      if (!deps.every((dep) => dep in services)) return
      callback({
        remote: services.remote,
        sidebarRight: services.sidebarRight,
        sidebarRightTabs: services.sidebarRightTabs,
        effect: ctx.effect,
      })
    },
  }
  return { ctx, registrations }
}

describe('client apply wiring', () => {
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
})
