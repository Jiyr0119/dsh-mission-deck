/**
 * 任务舱 / Mission Deck — browser half.
 *
 * Three contributions:
 * 1. a keyed `tool.call.toolview` entry per mission tool, so the chat renders the card
 *    instead of a raw JSON row;
 * 2. a right-sidebar tab (v0.2): `sidebarRightTabs.register` declares the tab type and
 *    the keyed `sidebar.right.pane.tab` slot renders the live card for the current
 *    session, read through the plugin's own Typert Remote namespace
 *    (`ctx.remote[MISSION_NAMESPACE]`);
 * 3. a section in the floating Session panel (`conversation.session.panel.section`,
 *    the same panel that hosts Environment / Context), now a compact summary of the
 *    current mission rather than a second full card.
 * 4. a one-row mission strip in the composer dock (`conversation.input.dock`).
 *
 * v0.10 entry convergence: the right-sidebar tab is the single live card. The dock
 * strip, the floating summary and the chat snapshot's "Open current mission card" button
 * all call the same `openFullCard()` helper, which opens the tab first and only falls
 * back to the floating Session panel when `sidebarRight` is genuinely unavailable.
 *
 * Slot writes go through `registerSlot()`, which owns the explicit priority, the
 * duplicate-apply guard and the catch that keeps a delayed-declaration failure from
 * becoming a boot-fatal microtask. Everything is isolated per surface: one refused
 * registration must not take the remaining ones with it.
 *
 * @module @jiyr0119/dsh-mission-deck/client
 */
import { Component, type JSX, type ReactNode } from 'react'
import { CARD_TOOL_NAMES, MISSION_NAMESPACE, PACKAGE_NAME, TAB_KIND, emptyTeamView } from '../shared'
import { MissionCard, type ToolviewProps } from './card'
import { fileAddressFor, isAbsPath, parseFileRef } from './file-address'
import { DICTS, LOCALE_IDS } from './locales'
import { MissionPanel, type PanelProps } from './panel'
import { MissionDock, type DockProps } from './dock'
import { registerSlot, type SlotsLike } from './register-slot'
import {
  MISSION_CONTRIBUTION,
  callSnapshot,
  callTeam,
  type MissionFace,
  type RemoteLike,
} from './remote'

/** Render-error boundary: one broken card or panel must not unmount the DSH shell. */
class SafeBoundary extends Component<{ fallback: ReactNode, children?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true } }
  componentDidCatch(error: unknown): void { console.error(`[${NS}] render error caught:`, error) }
  render(): ReactNode { return this.state.failed ? this.props.fallback : this.props.children }
}

/** Locale namespace: unique per plugin, never a built-in id. */
const NS = 'dsh-mission-deck'

/**
 * Shadowing rank for the tool card entries.
 *
 * The cell is the key (the wire tool name), which only this plugin registers for, so a
 * dynamic bundle's negative rank is enough to win over any shipped default.
 */
const CARD_PRIORITY = -1

/**
 * Tools that keep the full card in chat.
 *
 * `mission_status` is the user's explicit "show me the card" request and `mission_close`
 * is the final verdict, so both render the read-only snapshot card with its "Open current
 * mission card" action. The other card tools (`mission_start`, `mission_evidence`,
 * `mission_plan`, `mission_review`) are high-frequency bookkeeping and render the compact
 * one-line summary instead (v0.7).
 */
const FULL_CARD_TOOLS: ReadonlySet<string> = new Set(['mission_status', 'mission_close'])

/**
 * Priority for this plugin's own sidebar cells: the key is its package name, so there
 * is nothing to shadow; 0 is a self-owned cell.
 */
const SIDEBAR_PRIORITY = 0

/** Stable id of the Mission section in the floating Session panel. */
export const ASIDE_SECTION_ID = 'mission-deck'

interface LocaleLike {
  register(ns: string, id: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

interface SidebarRightLike {
  openTab?(kind: string, options?: unknown): void
  /** Open a platform resource (e.g. an evidence file) in the right sidebar. */
  openResource?(address: string, options?: { params?: { line?: number } }): unknown
}

/** Outcome of asking the right sidebar to open one evidence reference. */
export interface OpenFileResult {
  readonly ok: boolean
  readonly error?: string
}

/**
 * Minimal structural face of the client `sessions` service used to resolve a working
 * directory at click time. Kept local (no platform import) so the browser bundle stays
 * pure; every member is optional because the service shape differs across DSH shells.
 */
interface SessionsLike {
  list?: {
    getSnapshot?: () => { byId?: Record<string, { cwd?: string, projectionValues?: { workingDirectory?: unknown } }> }
  }
  binding?: (id: string) => {
    session?: {
      executionWorkingDirectory?: () => string | undefined
      projections?: { faceOf?: (key: string) => { getSnapshot?: () => unknown } }
    }
  } | undefined
}

/** Shape of the `workingDirectoryHost` projection, when the shell publishes it. */
interface WorkingDirectoryHost {
  readonly id?: unknown
  readonly cwd?: unknown
}

/**
 * Resolve the session working directory and optional remote host id from the client
 * `sessions` service. Reads are best-effort and guarded: a missing service, session or
 * projection simply yields undefined and lets the caller report a named failure.
 * @param sessions - the `sessions` service from `ctx.get('sessions')`, if available.
 * @param sessionId - conversation whose evidence is being opened.
 * @returns the working directory and host id when the shell exposes them.
 */
function locateCwd(sessions: SessionsLike | undefined, sessionId: string): { cwd: string | undefined, hostId: string | undefined } {
  let bound: ReturnType<NonNullable<SessionsLike['binding']>> | undefined
  try {
    bound = sessions?.binding?.(sessionId)
  } catch {
    bound = undefined
  }
  let raw: unknown
  try {
    raw = bound?.session?.projections?.faceOf?.('workingDirectoryHost')?.getSnapshot?.()
  } catch {
    raw = undefined
  }
  const host = typeof raw === 'object' && raw !== null && typeof (raw as WorkingDirectoryHost).id === 'string' && typeof (raw as WorkingDirectoryHost).cwd === 'string'
    ? raw as { id: string, cwd: string }
    : undefined
  let listed: string | undefined
  try {
    const row = sessions?.list?.getSnapshot?.().byId?.[sessionId]
    listed = typeof row?.projectionValues?.workingDirectory === 'string' ? row.projectionValues.workingDirectory : row?.cwd
  } catch {
    listed = undefined
  }
  let executed: string | undefined
  try {
    executed = bound?.session?.executionWorkingDirectory?.()
  } catch {
    executed = undefined
  }
  return { cwd: host?.cwd ?? executed ?? listed, hostId: host?.id }
}

interface SidebarRightTabsLike {
  entries?(): readonly { readonly id?: string }[]
  register(definition: unknown): () => void
}

interface TabTitleProps {
  readonly t?: (key: string) => string
  readonly useTabInfo?: () => { tab: { title: string } }
}

interface CtxLike {
  get(name: string): unknown
  effect(fn: () => (() => void) | void): unknown
  inject(deps: string[], callback: (scope: unknown) => unknown): unknown
}

/** Services this plugin needs before `apply()` runs. */
export const inject = ['slots', 'locale']

function DeckGlyph({ size = 15 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" aria-hidden="true">
      <rect x="2.3" y="2.6" width="11.4" height="10.8" rx="2.4" />
      <path d="M5 6.2h4.4M5 8.9h5.6M5 11.2h3" />
    </svg>
  )
}

/**
 * Open the floating Session panel and bring the Mission section into view.
 *
 * The Session panel has no public toggle service (its visibility is private to
 * `dsh-client-ui-session-panel`), so this uses the stable DOM marks the panel publishes:
 * the header toggle and the per-section `data-session-panel-section` attribute. Returns
 * false when the section or a usable toggle is absent. v0.10 calls this only as the
 * fallback when `sidebarRight.openTab` is unavailable or refuses.
 * @param slots - slot ledger used to confirm this plugin's section is registered.
 * @returns true when a Session panel was found and opened or revealed.
 */
export function openMissionAside(
  slots: SlotsLike,
  doc: Pick<Document, 'querySelector' | 'querySelectorAll'> | undefined = typeof document === 'undefined' ? undefined : document,
): boolean {
  if (doc === undefined) return false
  const entries = typeof slots.entries === 'function' ? slots.entries('conversation.session.panel.section') : []
  if (!entries.some((entry) => entry.options.id === ASIDE_SECTION_ID)) return false
  const toggles = [...doc.querySelectorAll<HTMLElement>('[data-session-panel-toggle]')]
  const toggle = toggles.find((element) => element.getClientRects().length > 0) ?? toggles[0]
  if (toggle === undefined || toggle.getAttribute('aria-disabled') === 'true') return false
  const alreadyOpen = toggle.getAttribute('aria-expanded') === 'true'
  if (!alreadyOpen) toggle.click()
  let tries = 0
  const reveal = (): void => {
    const section = doc.querySelector<HTMLElement>(`[data-session-panel-section="${ASIDE_SECTION_ID}"]`)
    if (section === null) {
      tries += 1
      // The section body mounts after its first snapshot read, which can trail the
      // panel's own entrance; keep looking briefly instead of giving up at ~400 ms.
      if (tries <= 40) setTimeout(reveal, 100)
      return
    }
    const align = (): void => {
      if (section.hasAttribute('data-section-collapsed')) {
        section.querySelector<HTMLElement>('[data-section-collapse]')?.click()
      }
      // The Mission section is taller than the panel; align its top so the overview is
      // what "Open card" shows, not the bottom of the evidence list.
      section.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
    align()
    // The panel entrance and its first layout can settle after the section enters the
    // DOM; repeat once the layout is stable so the first click always lands on it.
    setTimeout(align, 300)
    setTimeout(align, 800)
  }
  if (alreadyOpen) reveal()
  else setTimeout(reveal, 60)
  return true
}

/**
 * Mount the card registrations, the sidebar tab, the Session-panel section and the
 * Remote contribution.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: CtxLike): void {
  let translate = (key: string): string => DICTS.zh[key] ?? DICTS.en[key] ?? key

  try {
    const locale = ctx.get('locale') as LocaleLike | undefined
    if (locale !== undefined) {
      try {
        ctx.effect(() => {
          const disposers = LOCALE_IDS.map((id) => locale.register(NS, id, DICTS[id]))
          return () => {
            for (const dispose of disposers) {
              try {
                dispose()
              } catch {
                /* owned by the locale service */
              }
            }
          }
        })
      } catch (error) {
        console.warn(`[${NS}] locale register failed; card falls back to bundled dictionaries`, error)
      }
      const bound = locale.bind(NS)
      translate = (key: string): string => {
        try {
          const value = bound(key)
          return typeof value === 'string' && value !== '' ? value : (DICTS.zh[key] ?? key)
        } catch {
          return DICTS.zh[key] ?? key
        }
      }
    }
  } catch (error) {
    console.warn(`[${NS}] locale service unavailable; card falls back to bundled dictionaries`, error)
  }

  const slots = ctx.get('slots') as SlotsLike | undefined
  if (slots === undefined) {
    console.warn(`[${NS}] slots service unavailable; the mission card will not mount`)
    return
  }

  // The live card is the right-sidebar tab. Both handles are assigned by the service
  // injections below; the helpers close over these bindings so they always read the
  // current mount state when an entry is clicked.
  let face: MissionFace | null = null
  let nav: SidebarRightLike | null = null

  /**
   * Open the live mission card in the right sidebar.
   *
   * This is the single action behind every entry point: the composer dock, the floating
   * summary's "Open mission card" button and the chat snapshot's "Open current mission
   * card" button. `sidebarRight.openTab(TAB_KIND)` is tried first (synchronously, guarded
   * because a shell without a mounted sidebar can throw); only when that surface is
   * absent or refuses does the old DOM-based floating Session-panel fallback run.
   */
  const openFullCard = (): void => {
    const target = nav
    const openTab = target?.openTab
    if (target !== null && typeof openTab === 'function') {
      try {
        openTab.call(target, TAB_KIND)
        return
      } catch {
        /* the right sidebar is unavailable in this shell; try the Session-panel fallback */
      }
    }
    try {
      openMissionAside(slots)
    } catch {
      /* neither surface is available in this shell */
    }
  }

  /**
   * Open one evidence file reference in the right sidebar's file preview.
   *
   * The reference may carry `:line` / `:line:column`; only the line travels in
   * `openResource` params. A relative path needs the session working directory, so the
   * click-time `sessions` read resolves it and the call fails cleanly (`no-cwd`) when the
   * shell exposes none. `sessions` is read on demand and never added to the module's
   * required `inject` deps, so a shell without it still loads the card. Every failure is
   * returned as `{ ok: false, error }` — this function never throws at the click site.
   * @param sessionId - conversation that owns the evidence record.
   * @param ref - evidence reference (file path, optionally with a trailing line).
   * @returns whether the right sidebar accepted the resource open, or a named failure.
   */
  const openEvidenceFile = async (sessionId: string | undefined, ref: string): Promise<OpenFileResult> => {
    try {
      if (typeof sessionId !== 'string' || sessionId === '') return { ok: false, error: 'no-session' }
      const { path, line } = parseFileRef(ref)
      const { cwd, hostId } = locateCwd(ctx.get('sessions') as SessionsLike | undefined, sessionId)
      if (!isAbsPath(path) && (cwd === undefined || cwd === '')) return { ok: false, error: 'no-cwd' }
      const target = nav
      const openResource = target?.openResource
      if (target === null || typeof openResource !== 'function') return { ok: false, error: 'no-sidebar' }
      openResource.call(target, fileAddressFor(sessionId, cwd, path, hostId), line === undefined ? undefined : { params: { line } })
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String((error as Error)?.message ?? error) }
    }
  }

  // ---------- chat tool cards ----------
  for (const tool of CARD_TOOL_NAMES) {
    try {
      const compact = !FULL_CARD_TOOLS.has(tool)
      const component = (props: ToolviewProps) => (
        <SafeBoundary fallback={null}>
          <MissionCard
            {...props}
            t={props.t ?? translate}
            compact={compact}
            {...(compact ? {} : { onOpenCurrent: openFullCard })}
          />
        </SafeBoundary>
      )
      registerSlot(
        ctx,
        slots,
        { name: 'tool.call.toolview', key: tool, priority: CARD_PRIORITY, locale: NS },
        component as never,
      )
    } catch (error) {
      console.error(`[${NS}] card registration failed for ${tool}:`, error)
    }
  }

  // ---------- right-sidebar panel ----------
  try {
    // Mount the Handwritten Host-for-Client contribution first: the panel cannot read
    // anything until the namespace service exists. A failure here leaves the panel in its
    // retry state instead of taking the tab down.
    ctx.inject(['remote'], (scope) => {
      const scoped = scope as unknown as { remote?: RemoteLike; effect(fn: () => () => void): void }
      const remote = scoped.remote
      if (remote === undefined || typeof remote.$mount !== 'function') return
      let disposed = false
      let release: (() => Promise<void>) | null = null
      void remote.$mount(MISSION_CONTRIBUTION).then((dispose) => {
        if (disposed) {
          void dispose()
          return
        }
        release = dispose
      }).catch((error: unknown) => {
        console.warn(`[${NS}] remote mount failed; the panel will show a retry line:`, String((error as Error)?.message ?? error))
      })
      scoped.effect(() => () => {
        disposed = true
        const dispose = release
        release = null
        if (dispose !== null) void dispose()
      })
    })
    // Two names on purpose: `remote` to read the parent, the namespaced associated service
    // so this callback runs only after the namespace service itself exists. DSH 0.4
    // names associated services with `:` (`remote:<namespace>`); property access stays
    // dotted, so the mounted face is still read as `scope.remote[MISSION_NAMESPACE]`.
    ctx.inject(['remote', `remote:${MISSION_NAMESPACE}`], (scope) => {
      const scoped = scope as unknown as { remote?: RemoteLike; effect(fn: () => () => void): void }
      const mounted = scoped.remote?.[MISSION_NAMESPACE]
      if (mounted === undefined) return
      face = mounted
      scoped.effect(() => () => { face = null })
    })
  } catch (error) {
    console.warn(`[${NS}] Remote surface unavailable; the panel shows retry lines:`, error)
  }

  try {
    ctx.inject(['sidebarRight', 'sidebarRightTabs'], (scope) => {
      const services = scope as unknown as {
        sidebarRight?: SidebarRightLike
        sidebarRightTabs?: SidebarRightTabsLike
        effect(fn: () => (() => void) | void): unknown
      }
      const tabs = services.sidebarRightTabs
      nav = services.sidebarRight ?? null
      if (tabs === undefined) return

      // The tab type is its own registry cell: a second live copy would throw, so it
      // is preflighted and isolated from the two slot registrations below.
      let disposeType: () => void = () => {}
      const existing = typeof tabs.entries === 'function'
        ? tabs.entries().find((definition) => definition.id === PACKAGE_NAME)
        : undefined
      if (existing !== undefined) {
        console.warn(`[${NS}] tab type "${PACKAGE_NAME}" is already registered; skipping duplicate apply`)
      } else {
        try {
          disposeType = tabs.register({
            id: PACKAGE_NAME,
            kind: TAB_KIND,
            priority: 'extension',
            // Switching tabs keeps the panel mounted so its scroll position survives.
            keepMounted: true,
            title: () => translate('tab.title'),
            guide: [{
              id: PACKAGE_NAME,
              order: 20,
              title: () => translate('tab.title'),
              description: () => translate('panel.hint'),
              icon: DeckGlyph,
            }],
          })
        } catch (error) {
          console.error(`[${NS}] tab type registration failed; the tab is unavailable:`, error)
        }
      }

      const disposeBody = registerSlot(scope as never, slots, {
        name: 'sidebar.right.pane.tab',
        key: PACKAGE_NAME,
        locale: NS,
        priority: SIDEBAR_PRIORITY,
        inject: () => ({
          snapshot: (sessionId: string) => callSnapshot(face, sessionId),
          team: (sessionId: string) => callTeam(face, sessionId),
          // Evidence "Open" in the sidebar: resolve the resource address at click time and
          // hand it to the right sidebar's file preview. Never throws; failures come back
          // as `{ ok: false, error }` for the row to show as a non-blocking notice.
          openFile: (sessionId: string, ref: string): Promise<OpenFileResult> => openEvidenceFile(sessionId, ref),
        }),
      }, ((props: PanelProps) => (
        <SafeBoundary fallback={<p style={{ margin: 0, padding: '12px 14px', fontSize: 12.5, color: 'var(--dsw-alias-state-error-primary, #f16d6d)' }}>{translate('panel.error')}</p>}>
          <MissionPanel {...props} />
        </SafeBoundary>
      )) as never)

      const disposeTitle = registerSlot(scope as never, slots, {
        name: 'sidebar.right.pane.tab.title',
        key: PACKAGE_NAME,
        locale: NS,
        priority: SIDEBAR_PRIORITY,
      }, ((props: TabTitleProps) => {
        const title = props.useTabInfo?.().tab.title ?? props.t?.('tab.title') ?? DICTS.zh['tab.title'] ?? ''
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <DeckGlyph size={13} />
            <span>{title}</span>
          </span>
        )
      }) as never)

      return () => {
        disposeBody()
        disposeTitle()
        disposeType()
      }
    })
  } catch (error) {
    // Older composition without the right sidebar: chat cards still mount.
    console.warn(`[${NS}] right sidebar unavailable; the panel tab is not mounted:`, error)
  }

  // ---------- floating Session panel section: after the Environment / Context / activity sections ----------
  try {
    registerSlot(ctx, slots, {
      name: 'conversation.session.panel.section',
      id: ASIDE_SECTION_ID,
      order: 1000,
      label: () => translate('aside.title'),
      locale: NS,
      priority: SIDEBAR_PRIORITY,
      inject: () => ({
        snapshot: (sessionId: string) => callSnapshot(face, sessionId),
        // The aside shows only mission data; no git/team probe is needed for this surface.
        team: async () => ({ ok: true as const, team: emptyTeamView() }),
        // The summary has exactly one action: open the live card in the right sidebar.
        openSidebar: openFullCard,
      }),
    }, ((props: PanelProps) => (
      <SafeBoundary fallback={null}>
        <MissionPanel {...props} variant="aside" />
      </SafeBoundary>
    )) as never)
  } catch (error) {
    console.warn(`[${NS}] session panel section unavailable; the floating task card is not mounted:`, error)
  }

  // ---------- composer dock: the card stays visible during the conversation ----------
  try {
    registerSlot(ctx, slots, {
      name: 'conversation.input.dock',
      id: 'mission-deck-dock',
      order: 11,
      locale: NS,
      priority: SIDEBAR_PRIORITY,
      inject: () => ({
        snapshot: (sessionId: string) => callSnapshot(face, sessionId),
        // One click goes straight to the live card (no floating panel first).
        openDeck: openFullCard,
      }),
    }, ((props: DockProps) => <MissionDock {...props} />) as never)
  } catch (error) {
    console.warn(`[${NS}] composer dock unavailable; the mission strip is not mounted:`, error)
  }
}
