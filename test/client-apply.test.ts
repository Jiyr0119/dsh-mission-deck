import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { apply, inject, openMissionAside, ASIDE_SECTION_ID } from '../src/client/index'
import type { MissionFace } from '../src/client/remote'
import type { SlotsLike } from '../src/client/register-slot'
import { MISSION_NAMESPACE, PACKAGE_NAME, TAB_KIND, emptySnapshot } from '../src/shared'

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

interface HarnessOptions {
  /** Omit the right-sidebar services entirely (older shell). */
  readonly withSidebar?: boolean
  /** Omit `openResource` from the sidebar service (created before file previews). */
  readonly withOpenResource?: boolean
  /** Omit the client `sessions` service (relative refs then have no cwd). */
  readonly withSessions?: boolean
  /** Override the `openTab` implementation (for example to make it throw). */
  readonly openTab?: (kind: string, options?: unknown) => void
  /** Override the `openResource` implementation. */
  readonly openResource?: (address: string, options?: { params?: { line?: number } }) => unknown
}

interface Harness {
  readonly ctx: Parameters<typeof apply>[0]
  readonly registrations: Registration[]
  readonly injectDeps: string[][]
  /** Spy handed to the sidebar service as `openTab`. */
  readonly openTab: ReturnType<typeof vi.fn>
  /** Spy handed to the sidebar service as `openResource`. */
  readonly openResource: ReturnType<typeof vi.fn>
  /** Mutable slot entries read by `openMissionAside`; push the section to simulate it. */
  readonly entries: { options: { id?: string } }[]
  /** Every `ctx.get(name)` call, in order. */
  readonly getCalls: string[]
  /** Change the working directory the fake `sessions` service reports at click time. */
  readonly setCwd: (cwd: string | undefined) => void
  /** Change the host id reported by the `workingDirectoryHost` projection. */
  readonly setHostId: (hostId: string | undefined) => void
}

/**
 * Minimal Cordis/slots harness for the client half: inject callbacks run synchronously
 * for the services it provides, every slot registration is captured, and the sidebar
 * spies plus a mutable `sessions` fixture let entry tests observe click-time behavior.
 */
function harness(options: HarnessOptions = {}): Harness {
  const registrations: Registration[] = []
  const injectDeps: string[][] = []
  const entries: { options: { id?: string } }[] = []
  const getCalls: string[] = []
  const openTab = vi.fn(options.openTab ?? (() => {}))
  const openResource = vi.fn(options.openResource ?? (() => {}))
  let cwd: string | undefined = '/Users/me/repo'
  let hostId: string | undefined

  const slots = {
    spec: (name: string) => ({ kind: name === 'conversation.session.panel.section' ? 'list' as const : 'keyed' as const }),
    entries: (name?: string) => name === 'conversation.session.panel.section' ? entries : [],
    inject: (_name: string, callback: () => (() => void) | void) => {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    register: (regOptions: Registration['options'], component: unknown) => {
      registrations.push({ options: regOptions, component })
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
  // Mirrors the host shapes the index reads at click time: `list.getSnapshot().byId`,
  // `binding(id).session.executionWorkingDirectory()` and the workingDirectoryHost face.
  const sessions = {
    list: {
      getSnapshot: () => ({
        byId: cwd === undefined ? {} : { 'session-1': { cwd } },
      }),
    },
    binding: (id: string) => id !== 'session-1'
      ? undefined
      : {
          session: {
            executionWorkingDirectory: () => cwd,
            projections: {
              faceOf: (key: string) => ({
                getSnapshot: () => key === 'workingDirectoryHost' && hostId !== undefined && cwd !== undefined
                  ? { id: hostId, cwd }
                  : undefined,
              }),
            },
          },
        },
  }
  const sidebarRight = options.withSidebar === false
    ? undefined
    : {
        openTab,
        ...(options.withOpenResource === false ? {} : { openResource }),
      }
  const sidebarRightTabs = { entries: () => [], register: () => () => {} }
  const services: Record<string, unknown> = {
    remote,
    // DSH 0.4 associated service keys use `:` instead of `.`. The second inject waits
    // for the namespaced service; the callback reads the face from the parent `remote`
    // object under the same key (property access stays dotted).
    [`remote:${MISSION_NAMESPACE}`]: face,
    ...(sidebarRight === undefined ? {} : { sidebarRight, sidebarRightTabs }),
  }
  const ctx = {
    get(name: string) {
      getCalls.push(name)
      if (name === 'slots') return slots
      if (name === 'sessions' && options.withSessions !== false) return sessions
      return undefined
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
        ...(sidebarRight === undefined ? {} : { sidebarRight, sidebarRightTabs }),
        effect: ctx.effect,
      })
    },
  }
  return {
    ctx,
    registrations,
    injectDeps,
    openTab,
    openResource,
    entries,
    getCalls,
    setCwd: (value) => { cwd = value },
    setHostId: (value) => { hostId = value },
  }
}

/** Run `fn` with a fake `document` installed, restoring the previous value afterwards. */
function withDocument<T>(doc: unknown, fn: () => T): T {
  const globals = globalThis as unknown as { document?: unknown }
  const previous = globals.document
  globals.document = doc
  try {
    return fn()
  } finally {
    if (previous === undefined) delete globals.document
    else globals.document = previous
  }
}

/** The injected props of the right-sidebar panel slot. */
function panelInject(registrations: readonly Registration[]): {
  snapshot: (sessionId: string) => Promise<{ ok: boolean }>
  team: (sessionId: string) => Promise<{ ok: boolean }>
  openFile: (sessionId: string, ref: string) => Promise<{ ok: boolean; error?: string }>
} {
  const panel = registrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
  expect(panel?.options.inject).toBeTypeOf('function')
  return panel?.options.inject?.() as ReturnType<typeof panelInject>
}

describe('client apply wiring', () => {
  it('waits on the associated remote: namespace key, not the legacy dotted key', () => {
    const { ctx, injectDeps } = harness()
    apply(ctx)
    expect(injectDeps).toContainEqual(['remote', `remote:${MISSION_NAMESPACE}`])
    expect(injectDeps.flat().some((dep) => dep.startsWith('remote.'))).toBe(false)
  })

  it('keeps sessions out of the module-level inject dependencies', () => {
    // cwd is resolved on demand at click time; the card must mount in a shell without
    // a sessions service, so `sessions` is never a required inject dep.
    expect(inject).toEqual(['slots', 'locale'])
  })

  it('reads the mounted namespace by MISSION_NAMESPACE, not a hardcoded name', async () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const panel = registrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
    expect(panel?.options.key).toBe(PACKAGE_NAME)
    const injected = panelInject(registrations)
    const outcome = await injected.snapshot('session-1')
    expect(outcome.ok).toBe(true)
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

  it('registers a Current mission section in the floating Session panel', async () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const section = registrations.find((entry) => entry.options.name === 'conversation.session.panel.section')
    expect(section?.options.id).toBe(ASIDE_SECTION_ID)
    expect(section?.options.id).toBe('mission-deck')
    expect(section?.options.order).toBe(1000)
    expect(section?.options.locale).toBe('dsh-mission-deck')
    expect(typeof section?.options.label).toBe('function')
    // v0.10: the section title is the summary's own label, not the sidebar card title.
    expect((section?.options.label as () => string)()).toBe('当前任务')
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

describe('entry convergence', () => {
  it('opens the right-sidebar tab directly from the dock without touching the floating panel', () => {
    const { ctx, registrations, entries, openTab } = harness()
    apply(ctx)
    // Make the floating section look registered and install a document whose queries
    // would reveal the old openMissionAside-first path.
    entries.push({ options: { id: ASIDE_SECTION_ID } })
    const querySelectorAll = vi.fn(() => { throw new Error('floating fallback must not run') })
    withDocument({ querySelectorAll, querySelector: () => null }, () => {
      const dock = registrations.find((entry) => entry.options.name === 'conversation.input.dock')
      const injected = dock?.options.inject?.() as { openDeck: () => void }
      expect(() => { injected.openDeck() }).not.toThrow()
    })
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(openTab).toHaveBeenCalledWith(TAB_KIND)
    expect(querySelectorAll).not.toHaveBeenCalled()
  })

  it('opens the right-sidebar tab directly from the floating summary', () => {
    const { ctx, registrations, entries, openTab } = harness()
    apply(ctx)
    entries.push({ options: { id: ASIDE_SECTION_ID } })
    const querySelectorAll = vi.fn(() => { throw new Error('floating fallback must not run') })
    withDocument({ querySelectorAll, querySelector: () => null }, () => {
      const section = registrations.find((entry) => entry.options.name === 'conversation.session.panel.section')
      const injected = section?.options.inject?.() as { openSidebar: () => void }
      expect(() => { injected.openSidebar() }).not.toThrow()
    })
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(openTab).toHaveBeenCalledWith(TAB_KIND)
    expect(querySelectorAll).not.toHaveBeenCalled()
  })

  it('falls back to reveal the floating Session panel when the sidebar is absent', () => {
    const { ctx, registrations, entries, openTab } = harness({ withSidebar: false })
    apply(ctx)
    entries.push({ options: { id: ASIDE_SECTION_ID } })
    const querySelectorAll = vi.fn(() => [])
    withDocument({ querySelectorAll, querySelector: () => null }, () => {
      const dock = registrations.find((entry) => entry.options.name === 'conversation.input.dock')
      const injected = dock?.options.inject?.() as { openDeck: () => void }
      expect(() => { injected.openDeck() }).not.toThrow()
    })
    // `openMissionAside` ran and queried the toggle before giving up gracefully.
    expect(querySelectorAll).toHaveBeenCalledWith('[data-session-panel-toggle]')
    expect(openTab).not.toHaveBeenCalled()
  })

  it('falls back to the floating Session panel when openTab throws synchronously', () => {
    const { ctx, registrations, entries, openTab } = harness({ openTab: () => { throw new Error('sidebar not mounted') } })
    apply(ctx)
    entries.push({ options: { id: ASIDE_SECTION_ID } })
    const querySelectorAll = vi.fn(() => [])
    withDocument({ querySelectorAll, querySelector: () => null }, () => {
      const section = registrations.find((entry) => entry.options.name === 'conversation.session.panel.section')
      const injected = section?.options.inject?.() as { openSidebar: () => void }
      expect(() => { injected.openSidebar() }).not.toThrow()
    })
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(querySelectorAll).toHaveBeenCalledWith('[data-session-panel-toggle]')
  })

  it('passes the same open action to the full-card chat tools, but not to compact ones', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/index.tsx'), 'utf8')
    // The toolview component hands `onOpenCurrent` only to the full-card tools; the
    // compact branch passes no callback so no open button renders in the summary row.
    expect(source).toContain('onOpenCurrent: openFullCard')
    expect(source).toContain('compact ? {} : { onOpenCurrent: openFullCard }')
    expect(source).toMatch(/FULL_CARD_TOOLS/)
    // One shared action is used by the dock, the floating summary and the chat card.
    const openDeck = /openDeck:\s*openFullCard/u
    const openSidebar = /openSidebar:\s*openFullCard/u
    expect(source).toMatch(openDeck)
    expect(source).toMatch(openSidebar)
    expect(source.match(/openFullCard/gu)?.length ?? 0).toBeGreaterThanOrEqual(4)
  })

  it('uses the summary label in the floating section and keeps the sidebar tab title', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/index.tsx'), 'utf8')
    expect(source).toContain("label: () => translate('aside.title')")
    expect(source).not.toContain("translate('panel.title')")
    expect(source).toContain("title: () => translate('tab.title')")
  })
})

describe('sidebar evidence file opening', () => {
  it('exposes openFile alongside snapshot and team on the sidebar tab inject', () => {
    const { ctx, registrations } = harness()
    apply(ctx)
    const injected = panelInject(registrations)
    expect(typeof injected.openFile).toBe('function')
  })

  it('resolves a relative ref against the session cwd and sends the line in params', async () => {
    const { ctx, registrations, openResource } = harness()
    apply(ctx)
    const { openFile } = panelInject(registrations)
    const result = await openFile('session-1', 'src/client/panel.tsx:418')
    expect(result).toEqual({ ok: true })
    expect(openResource).toHaveBeenCalledTimes(1)
    expect(openResource).toHaveBeenCalledWith(
      'dsh-resource://file/session/session-1//Users/me/repo/src/client/panel.tsx',
      { params: { line: 418 } },
    )
  })

  it('omits params when the ref has no line suffix', async () => {
    const { ctx, registrations, openResource } = harness()
    apply(ctx)
    const { openFile } = panelInject(registrations)
    const result = await openFile('session-1', 'src/client/panel.tsx')
    expect(result).toEqual({ ok: true })
    expect(openResource).toHaveBeenCalledWith(
      'dsh-resource://file/session/session-1//Users/me/repo/src/client/panel.tsx',
      undefined,
    )
  })

  it('uses the first line of a line:column ref', async () => {
    const { ctx, registrations, openResource } = harness()
    apply(ctx)
    const { openFile } = panelInject(registrations)
    await openFile('session-1', 'src/client/panel.tsx:12:4')
    expect(openResource).toHaveBeenCalledWith(
      'dsh-resource://file/session/session-1//Users/me/repo/src/client/panel.tsx',
      { params: { line: 12 } },
    )
  })

  it('re-reads sessions on every click instead of caching the cwd', async () => {
    const { ctx, registrations, openResource, setCwd, getCalls } = harness()
    apply(ctx)
    const { openFile } = panelInject(registrations)
    await openFile('session-1', 'src/a.ts')
    setCwd('/Users/me/other')
    await openFile('session-1', 'src/a.ts')
    expect(openResource).toHaveBeenNthCalledWith(1, 'dsh-resource://file/session/session-1//Users/me/repo/src/a.ts', undefined)
    expect(openResource).toHaveBeenNthCalledWith(2, 'dsh-resource://file/session/session-1//Users/me/other/src/a.ts', undefined)
    expect(getCalls.filter((name) => name === 'sessions')).toHaveLength(2)
  })

  it('opens an absolute ref even when the shell exposes no sessions service', async () => {
    const { ctx, registrations, openResource } = harness({ withSessions: false })
    apply(ctx)
    const { openFile } = panelInject(registrations)
    const result = await openFile('session-1', '/etc/hosts:3')
    expect(result).toEqual({ ok: true })
    expect(openResource).toHaveBeenCalledWith(
      'dsh-resource://file/session/session-1//etc/hosts',
      { params: { line: 3 } },
    )
  })

  it('adds the remote host query when the workingDirectoryHost projection names a host', async () => {
    const { ctx, registrations, openResource, setCwd, setHostId } = harness()
    apply(ctx)
    setCwd('/remote/repo')
    setHostId('host-1')
    const { openFile } = panelInject(registrations)
    const result = await openFile('session-1', 'src/a.ts:5')
    expect(result).toEqual({ ok: true })
    expect(openResource).toHaveBeenCalledWith(
      'dsh-resource://file/session/session-1//remote/repo/src/a.ts?host=host-1',
      { params: { line: 5 } },
    )
  })

  it('fails cleanly with no-cwd for a relative ref when no working directory is known', async () => {
    const { ctx, registrations, openResource } = harness({ withSessions: false })
    apply(ctx)
    const { openFile } = panelInject(registrations)
    const result = await openFile('session-1', 'src/a.ts:5')
    expect(result).toEqual({ ok: false, error: 'no-cwd' })
    expect(openResource).not.toHaveBeenCalled()
  })

  it('fails cleanly with no-session for an empty session id', async () => {
    const { ctx, registrations, openResource } = harness()
    apply(ctx)
    const { openFile } = panelInject(registrations)
    const result = await openFile('', 'src/a.ts')
    expect(result).toEqual({ ok: false, error: 'no-session' })
    expect(openResource).not.toHaveBeenCalled()
  })

  it('fails cleanly with no-sidebar when the shell has no openResource', async () => {
    const { ctx, registrations } = harness({ withOpenResource: false })
    apply(ctx)
    const { openFile } = panelInject(registrations)
    const result = await openFile('session-1', 'src/a.ts:5')
    expect(result).toEqual({ ok: false, error: 'no-sidebar' })
  })

  it('turns a throwing openResource into a failure result instead of throwing', async () => {
    const { ctx, registrations } = harness({ openResource: () => { throw new Error('no mounted session') } })
    apply(ctx)
    const { openFile } = panelInject(registrations)
    await expect(openFile('session-1', 'src/a.ts:5')).resolves.toEqual({ ok: false, error: 'no mounted session' })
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
