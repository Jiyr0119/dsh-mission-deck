/**
 * The right-sidebar mission panel: the one live, complete task card (v0.10).
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot`/`team`/`openFile` callbacks. The panel polls
 * every 2.5 seconds while mounted and re-reads immediately when the session changes; a
 * failed read keeps the last good view visible and shows a retry line underneath, so a
 * transient Remote mount gap never blanks the tab.
 *
 * The live card is the only surface that owns filters and selection: acceptance rows
 * filter the evidence list, evidence rows highlight their linked acceptance, and
 * "show all" expands the latest-six default. `derived.ts` holds the pure rules
 * (evidence status, acceptance reasons, filtering, next-step priority and
 * reconciliation); `sections.tsx` holds the pure views; this module owns the data
 * loading, the interaction state, focus/scroll placement and clipboard/file actions.
 * Every color comes from the host's semantic theme tokens, so light and dark themes
 * both use native surfaces and text colors.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type JSX, type ReactNode, type RefObject } from 'react'
import { MissionAsideView } from './aside'
import {
  AcceptanceSection,
  EvidenceFocusBar,
  EvidenceSection,
  HistoryBlock,
  MissionOverview,
  PlanBlock,
  evidenceFilterLabelOf,
  fill,
  statusOf,
} from './sections'
import {
  coverageOf,
  evidenceListOf,
  filterAcceptance,
  reconcileSelection,
  type AcceptanceFilter,
  type EvidenceFilter,
  type SelectionState,
} from './derived'
import type { SnapshotOutcome, TeamOutcome } from './remote'
import type { EvidenceView, MissionSnapshot, TeamView } from '../shared'
import { COLORS, LINK_TEXT, MONO, tint, toneColor, toneText } from './theme'
import { Chip, ProgressBar, SurfaceCard } from './ui'

/** How often the panel re-reads the card while it is open. */
const POLL_MS = 2500

/** How long a copy/open feedback line stays on screen. */
const FEEDBACK_MS = 3000

/** Repository the Star CTA points at. A plain external link: no request, no Remote call. */
const REPO_URL = 'https://github.com/Jiyr0119/dsh-mission-deck'

/** Visually hidden but available to assistive technology. */
const SR_ONLY: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

/** Props the slot hands to the panel. */
export interface PanelProps {
  /** Conversation this tab is bound to (session scope supplies it). */
  readonly sessionId?: string
  /** Localized strings for this plugin's namespace. */
  readonly t: (key: string) => string
  /** Injected Host read for the mission card; never throws. */
  readonly snapshot: (sessionId: string) => Promise<SnapshotOutcome>
  /** Injected Host read for the read-only neighbours; never throws. */
  readonly team: (sessionId: string) => Promise<TeamOutcome>
  /** `sidebar` fills the right-sidebar tab; `aside` renders compactly inside the floating Session panel section. */
  readonly variant?: 'sidebar' | 'aside'
  /** Open the full card in the right-sidebar tab (used by the aside footer). */
  readonly openSidebar?: () => void
  /** v0.10.0: open a file evidence ref in the right-sidebar preview; absent in older shells. */
  readonly openFile?: (sessionId: string, ref: string) => Promise<{ readonly ok: boolean; readonly error?: string }>
}

/** Loading phase of the panel's own view state. */
export type PanelPhase = 'idle' | 'loading' | 'ready' | 'error'

interface ViewState {
  readonly phase: PanelPhase
  readonly snapshot?: MissionSnapshot
  readonly team?: TeamView
  readonly error?: string
}

/** Initial interaction state: nothing selected, no filters, latest six evidence rows. */
export const INITIAL_SELECTION: SelectionState = {
  selectedAccId: null,
  selectedEvId: null,
  accFilter: 'all',
  evFilter: 'all',
  showAll: false,
}

/** Callbacks the pure panel view fires; the stateful container supplies all of them. */
export interface PanelActions {
  readonly refresh: () => void
  readonly selectAcc: (id: number) => void
  readonly gotoAcc: (id: number) => void
  readonly filterAcc: (filter: AcceptanceFilter) => void
  readonly clearAccFilter: () => void
  readonly toggleEvidence: (id: string) => void
  readonly filterEvidence: (filter: EvidenceFilter) => void
  readonly clearEvidenceFilter: () => void
  readonly toggleShowAll: () => void
  readonly clearAcc: () => void
  readonly locateLinked: () => void
  readonly clearEvidenceFocus: () => void
  readonly copy: (record: EvidenceView) => void
  readonly open: (record: EvidenceView) => void
}

/** Props of the pure sidebar view (exported so tests can render every state). */
export interface MissionPanelViewProps {
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Session id; absent/empty renders the no-session state. */
  readonly sessionId?: string
  /** Loading phase of the last read. */
  readonly phase: PanelPhase
  /** Latest snapshot, when any read succeeded. */
  readonly snapshot?: MissionSnapshot
  /** Latest read-only team snapshot, when any read succeeded. */
  readonly team?: TeamView
  /** Last read error; with a snapshot present it renders the stale-read line. */
  readonly error?: string
  /** Interaction state (defaults to `INITIAL_SELECTION`). */
  readonly selection?: SelectionState
  /** Action-announcement text for the screen-reader live region. */
  readonly announcement?: string
  /** Copy/open feedback text; empty/absent hides the toast. */
  readonly feedback?: string | null
  /** True when the shell provided `openFile`; controls the file "Open" button. */
  readonly canOpenFile?: boolean
  /** Interaction callbacks; all optional so tests can render without wiring. */
  readonly actions?: Partial<PanelActions>
  /** Scroll container ref, owned by the stateful container that places focus and scroll. */
  readonly scrollRef?: RefObject<HTMLDivElement | null>
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Compact status line read by the summary live region (never the whole card). */
export function liveSummaryOf(options: {
  readonly session: boolean
  readonly phase: PanelPhase
  readonly snapshot?: MissionSnapshot
  readonly error?: string
  readonly t: (key: string) => string
}): string {
  const { session, phase, snapshot, error, t } = options
  if (!session) return t('panel.noSession')
  if (snapshot === undefined) {
    if (phase === 'error') return `${t('panel.error')}${error === undefined ? '' : `: ${error}`}`
    if (phase === 'loading') return t('panel.loading')
    return ''
  }
  if (snapshot.empty === true) return t('card.empty')
  const status = statusOf(snapshot)
  const { covered, total } = coverageOf(snapshot)
  return `${t(status.key)} · ${t('card.acceptance')} ${covered}/${total}`
}

/** Shorten a copied ref for the toast; the clipboard always receives the full string. */
function truncateText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

/** Message of an unknown thrown value. */
function errorTextOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * Copy text to the clipboard: `navigator.clipboard.writeText` first, then a hidden
 * textarea + `document.execCommand('copy')`. Only ever called from a click handler, so
 * static rendering never touches `navigator` or `document`; failures return false.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined') {
      const clipboard = navigator.clipboard
      if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
        try {
          await clipboard.writeText(text)
          return true
        } catch {
          /* permission denied or insecure context: fall back below */
        }
      }
    }
  } catch {
    /* no navigator clipboard: fall back below */
  }
  return fallbackCopy(text)
}

/** Hidden-textarea copy fallback for shells without the async clipboard API. */
function fallbackCopy(text: string): boolean {
  try {
    if (typeof document === 'undefined' || document.body === null) return false
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '0'
    area.style.left = '0'
    area.style.opacity = '0'
    const previous = document.activeElement
    document.body.appendChild(area)
    let ok = false
    try {
      area.select()
      ok = typeof document.execCommand === 'function' && document.execCommand('copy')
    } catch {
      ok = false
    }
    document.body.removeChild(area)
    // Selecting the off-screen textarea moves focus; restore the control the user was
    // on so keyboard users do not lose their place after a copy fallback.
    if (previous !== null && previous !== undefined && typeof (previous as HTMLElement).focus === 'function') {
      try { (previous as HTMLElement).focus({ preventScroll: true }) } catch { /* ignore */ }
    }
    return ok
  } catch {
    return false
  }
}

/** Requested focus/scroll destination, applied after the render that created it. */
interface FocusRequest {
  readonly kind: 'evidence-heading' | 'evidence-row' | 'acc-row' | 'acc-heading' | 'acc-filter' | 'ev-filter'
  readonly id?: string | number
}

function focusElement(element: Element | null): void {
  if (element === null) return
  const target = element as HTMLElement
  if (typeof target.focus !== 'function') return
  try {
    target.focus({ preventScroll: true })
  } catch {
    try {
      target.focus()
    } catch {
      /* focus is best-effort; never break a click */
    }
  }
}

/** Scroll the panel's own scroll container so `target` is at the top, centered or visible. */
function scrollContainerTo(root: HTMLElement, target: HTMLElement, mode: 'top' | 'center' | 'nearest', margin = 8): void {
  try {
    const rootRect = root.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    if (mode === 'top') {
      root.scrollTop += targetRect.top - rootRect.top - margin
    } else if (mode === 'center') {
      root.scrollTop += targetRect.top - rootRect.top - Math.max(margin, (root.clientHeight - targetRect.height) / 2)
    } else if (targetRect.top < rootRect.top + margin) {
      root.scrollTop -= rootRect.top + margin - targetRect.top
    } else if (targetRect.bottom > rootRect.bottom - margin) {
      root.scrollTop += targetRect.bottom - rootRect.bottom + margin
    }
  } catch {
    /* layout unavailable (for example in a non-browser test): ignore */
  }
}

/** Apply one focus/scroll request inside the scroll container. */
function applyFocusRequest(root: HTMLElement, request: FocusRequest): void {
  switch (request.kind) {
    case 'evidence-heading': {
      const card = root.querySelector<HTMLElement>('[data-dsh-mission-evidence]')
      if (card !== null) scrollContainerTo(root, card, 'top', 8)
      focusElement(root.querySelector<HTMLElement>('[data-dsh-evidence-heading]'))
      return
    }
    case 'evidence-row': {
      const row = root.querySelector<HTMLElement>(`[data-dsh-ev-row][data-dsh-ev-id="${String(request.id)}"] [data-dsh-ev-main]`)
      if (row !== null) {
        scrollContainerTo(root, row, 'nearest', 12)
        focusElement(row)
      } else {
        focusElement(root.querySelector<HTMLElement>('[data-dsh-evidence-heading]'))
      }
      return
    }
    case 'acc-row': {
      const row = root.querySelector<HTMLElement>(`[data-dsh-acc-row][data-dsh-acc-id="${String(request.id)}"]`)
      if (row !== null) {
        scrollContainerTo(root, row, 'center', 24)
        focusElement(row)
      } else {
        const card = root.querySelector<HTMLElement>('[data-dsh-mission-acceptance]')
        if (card !== null) scrollContainerTo(root, card, 'top', 8)
        focusElement(root.querySelector<HTMLElement>('[data-dsh-acceptance-heading]'))
      }
      return
    }
    case 'acc-heading': {
      const card = root.querySelector<HTMLElement>('[data-dsh-mission-acceptance]')
      if (card !== null) scrollContainerTo(root, card, 'top', 8)
      focusElement(root.querySelector<HTMLElement>('[data-dsh-acceptance-heading]'))
      return
    }
    case 'acc-filter':
      {
        const chip = root.querySelector<HTMLElement>(`[data-dsh-acc-filter="${String(request.id)}"]`)
        if (chip !== null) scrollContainerTo(root, chip, 'nearest', 12)
        focusElement(chip)
      }
      return
    case 'ev-filter':
      {
        const chip = root.querySelector<HTMLElement>(`[data-dsh-ev-filter="${String(request.id)}"]`)
        if (chip !== null) scrollContainerTo(root, chip, 'nearest', 12)
        focusElement(chip)
      }
      return
  }
}

// ---------------------------------------------------------------------------
// Read-only neighbours (unchanged v0.9 block) and the Star row
// ---------------------------------------------------------------------------

/** Compact token count. */
function fmtTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
}

/** Colour for one tower mission status. */
function towerStatusColor(status: string): string {
  if (status === 'merged' || status === 'completed') return toneText('green')
  if (status === 'blocked' || status === 'abandoned') return toneText('red')
  if (status === 'active' || status === 'paused') return toneText('accent')
  return COLORS.faint
}

/** A small label + value line used inside team cards. */
function TeamCardTitle({ children, trailing }: { readonly children: ReactNode, readonly trailing?: ReactNode }): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.text, minWidth: 0 }}>{children}</span>
      {trailing !== undefined && <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none' }}>{trailing}</span>}
    </div>
  )
}

/**
 * Read-only neighbours: context budget, subagents, swarm board, tower missions.
 * Each card is independent; a missing plugin simply removes its card. The whole section
 * disappears when the Host found no neighbour data at all.
 * @param props - team view and translate seat.
 * @returns the section, or null when nothing is available.
 */
export function TeamSection({ team, t }: { team: TeamView, t: (key: string) => string }): JSX.Element | null {
  const { swarm, tower, context } = team
  const subagents = team.subagents ?? null
  const hasSubagents = subagents !== null && subagents.length > 0
  if (swarm === null && tower === null && context === null && !hasSubagents) return null
  const contextTone = context !== null && context.pct >= 80 ? 'amber' as const : 'accent' as const
  return (
    <section data-dsh-mission-team style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.04em', color: COLORS.faint }}>{t('team.title')}</div>

      {context !== null && (
        <SurfaceCard data="context" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 7 }}>
          <TeamCardTitle trailing={<span style={{ fontFamily: MONO, fontSize: 10.5, color: COLORS.faint }}>{fmtTokens(context.used)} / {fmtTokens(context.window)}</span>}>
            {t('team.context')}
          </TeamCardTitle>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 'none', fontSize: 17, fontWeight: 650, lineHeight: 1.1, color: contextTone === 'amber' ? toneText('amber') : COLORS.text, fontVariantNumeric: 'tabular-nums' }}>
              {context.pct}%
            </span>
            <div style={{ flex: 1, minWidth: 40 }}>
              <ProgressBar percent={context.pct} tone={contextTone} height={5} label={`${t('team.context')} ${context.pct}%`} />
            </div>
          </div>
        </SurfaceCard>
      )}

      {hasSubagents && subagents !== null && (
        <SurfaceCard data="subagents" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
          <TeamCardTitle trailing={<Chip>{subagents.length}</Chip>}>{t('team.subagents')}</TeamCardTitle>
          {subagents.map((subagent) => {
            const running = subagent.activity === 'running'
            const activity = running ? t('team.subagentRunning') : t('team.subagentInactive')
            return (
              <div
                key={subagent.id}
                title={`${subagent.label}${subagent.path !== null ? ` · ${subagent.path}` : ''} · ${activity}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  minWidth: 0,
                  padding: '3px 0',
                  paddingLeft: Math.min(24, Math.max(0, subagent.depth - 1) * 12),
                }}
              >
                <span aria-hidden="true" style={{ flex: 'none', width: 7, height: 7, borderRadius: 999, background: running ? COLORS.green : COLORS.idle }} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, color: running ? COLORS.text : COLORS.muted }}>
                  {subagent.label}
                </span>
                {running
                  ? <span style={{ flex: 'none', fontSize: 10, color: toneText('green'), whiteSpace: 'nowrap' }}>{activity}</span>
                  : <span style={SR_ONLY}>{activity}</span>}
              </div>
            )
          })}
        </SurfaceCard>
      )}

      {swarm !== null && (
        <SurfaceCard data="swarm" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 7 }}>
          <TeamCardTitle trailing={<Chip tone={swarm.closed ? 'neutral' : 'green'}>{swarm.closed ? t('team.closed') : t('team.active')}</Chip>}>
            {t('team.swarm')}
          </TeamCardTitle>
          <div style={{ fontSize: 12, color: COLORS.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{swarm.title}</div>
          {swarm.members.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {swarm.members.map((member) => (
                <span key={member.name} style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 10.5,
                  fontFamily: MONO,
                  border: `1px solid ${COLORS.line}`,
                  borderRadius: 999,
                  padding: '1px 7px',
                  color: member.state === 'running' ? toneText('green') : COLORS.muted,
                }}>
                  <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: 999, background: member.state === 'running' ? COLORS.green : COLORS.idle }} />
                  @{member.name} · {member.role}
                </span>
              ))}
            </div>
          )}
          {swarm.latest !== null && (
            <div style={{ fontSize: 11, lineHeight: 1.55, color: COLORS.muted, overflowWrap: 'anywhere' }}>
              <span style={{ fontFamily: MONO, color: COLORS.faint }}>@{swarm.latest.from}</span>：{swarm.latest.text}
            </div>
          )}
          <div style={{ fontSize: 10.5, color: COLORS.faint }}>{t('team.posts')} {swarm.postCount}</div>
        </SurfaceCard>
      )}

      {tower !== null && (
        <SurfaceCard data="tower" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <TeamCardTitle>{t('team.tower')}</TeamCardTitle>
          {tower.missions.length === 0 && (
            <div style={{ fontSize: 11, color: COLORS.faint }}>{t('team.towerEmpty')}</div>
          )}
          {tower.missions.map((mission) => (
            <div key={mission.id} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 11.5, minWidth: 0 }}>
              <span style={{ flex: 'none', fontFamily: MONO, fontSize: 10, color: towerStatusColor(mission.status) }}>
                {mission.status}
              </span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.muted }}>
                {mission.title}
              </span>
              <span style={{ flex: 'none', fontFamily: MONO, fontSize: 10.5, color: COLORS.faint }}>
                {mission.totalTasks - mission.openTasks}/{mission.totalTasks}
              </span>
            </div>
          ))}
        </SurfaceCard>
      )}
    </section>
  )
}

/** The bottom Star row; a plain external link, last in the panel DOM. */
function StarRow({ t }: { readonly t: (key: string) => string }): JSX.Element {
  return (
    <div
      data-dsh-mission-star
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        paddingTop: 10,
        borderTop: `1px solid ${COLORS.line}`,
      }}
    >
      <span style={{ flex: '1 1 160px', minWidth: 0, fontSize: 12, lineHeight: 1.5, color: COLORS.muted }}>
        {t('star.ask')}
      </span>
      <a
        href={REPO_URL}
        target="_blank"
        rel="noreferrer"
        style={{
          flex: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: 28,
          padding: '0 12px',
          border: `1px solid ${COLORS.lineStrong}`,
          borderRadius: 8,
          background: 'transparent',
          color: LINK_TEXT,
          fontSize: 12,
          textDecoration: 'none',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        {t('star.cta')}
      </a>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pure view
// ---------------------------------------------------------------------------

const PANEL_ROOT: CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minHeight: 0,
  overflow: 'hidden',
  boxSizing: 'border-box',
}

const PANEL_HEADER: CSSProperties = {
  flex: 'none',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
  padding: '12px 14px 8px',
}

const PANEL_SCROLL: CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  overflow: 'auto',
  padding: '4px 14px 14px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  boxSizing: 'border-box',
}

const REFRESH_BUTTON: CSSProperties = {
  flex: 'none',
  width: 28,
  height: 28,
  minHeight: 28,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: COLORS.muted,
  background: 'transparent',
  border: `1px solid ${COLORS.line}`,
  borderRadius: 8,
  padding: 0,
  cursor: 'pointer',
}

const RETRY_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 28,
  padding: '0 9px',
  border: `1px solid ${tint(COLORS.amber, 42)}`,
  borderRadius: 8,
  background: 'transparent',
  color: toneText('amber'),
  fontFamily: 'inherit',
  fontSize: 11,
  fontWeight: 600,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}

const PARAGRAPH: CSSProperties = {
  fontSize: 12.5,
  color: COLORS.muted,
  margin: 0,
  lineHeight: 1.6,
}

/**
 * Render the sidebar panel from explicit state, without hooks.
 *
 * Exported so tests can statically render loading, error, empty, ready, closed and
 * stale-read states (the stateful wrapper cannot reach those states without effects).
 * @param props - display state, selection, feedback and callbacks.
 * @returns the sidebar panel markup.
 */
export function MissionPanelView(props: MissionPanelViewProps): JSX.Element {
  const { t, phase, snapshot, team, error } = props
  // Every mounted live card owns its DOM ids: right-sidebar tabs stay mounted for
  // background Sessions, so fixed ids would collide across instances and make
  // aria-controls / aria-labelledby point at another card's nodes.
  const baseId = useId().replace(/:/gu, '')
  const acceptanceListId = `${baseId}-acceptance-list`
  const acceptanceHeadingId = `${baseId}-acceptance-heading`
  const evidenceListId = `${baseId}-evidence-list`
  const evidenceHeadingId = `${baseId}-evidence-heading`
  const selection = props.selection ?? INITIAL_SELECTION
  const actions = props.actions ?? {}
  const session = typeof props.sessionId === 'string' && props.sessionId !== ''
  const mission = snapshot !== undefined && snapshot.empty !== true ? snapshot : undefined
  const focusedEvidence = mission !== undefined && selection.selectedEvId !== null
    ? mission.evidence.find((record) => record.id === selection.selectedEvId)
    : undefined
  const closed = mission !== undefined && mission.closed
  const statusColor = mission !== undefined ? toneColor(statusOf(mission).tone) : COLORS.idle
  const liveSummary = liveSummaryOf({
    session,
    phase,
    ...(snapshot === undefined ? {} : { snapshot }),
    ...(error === undefined ? {} : { error }),
    t,
  })
  const announcement = props.announcement ?? ''
  const feedback = props.feedback ?? null
  const feedbackShown = feedback !== null && feedback !== ''

  return (
    <div
      data-dsh-mission-panel="sidebar"
      data-dsh-mission-variant="sidebar"
      aria-busy={phase === 'loading'}
      style={PANEL_ROOT}
    >
      <div data-dsh-mission-header style={PANEL_HEADER}>
        <span style={{ flex: 'none', fontSize: 14, fontWeight: 600, color: COLORS.text, whiteSpace: 'nowrap' }}>{t('panel.title')}</span>
        {mission !== undefined && (
          <span
            data-dsh-live-state={closed ? 'frozen' : 'live'}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, fontSize: 11, color: COLORS.faint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            <span aria-hidden="true" style={{ flex: 'none', width: 6, height: 6, borderRadius: 999, background: closed ? COLORS.idle : COLORS.green }} />
            {t(closed ? 'panel.frozen' : 'panel.live')}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          data-dsh-refresh
          onClick={() => { actions.refresh?.() }}
          aria-label={t('panel.refresh')}
          title={t('panel.refresh')}
          style={REFRESH_BUTTON}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.98" />
            <path d="M13.5 2.8v2.9h-2.9" />
          </svg>
        </button>
      </div>

      {/* Compact summary live region: identical text across polls is not re-announced. */}
      <span role="status" aria-live="polite" data-dsh-live style={SR_ONLY}>{liveSummary}</span>
      {/* Action announcements (selection, filters, show-all, locate) live on their own. */}
      <span role="status" aria-live="polite" aria-atomic="true" data-dsh-announce style={SR_ONLY}>{announcement}</span>
      {/* Copy/open feedback: mounted from the start so updates are announced reliably. */}
      <div
        data-dsh-feedback
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={feedbackShown
          ? {
              position: 'absolute',
              left: 14,
              right: 14,
              bottom: 10,
              zIndex: 5,
              padding: '8px 10px',
              border: `1px solid ${tint(COLORS.accent, 32)}`,
              borderLeft: `3px solid ${COLORS.accent}`,
              borderRadius: 8,
              background: COLORS.raised,
              color: COLORS.text,
              fontSize: 11.5,
              lineHeight: 1.5,
              overflowWrap: 'anywhere',
              boxShadow: `0 2px 10px color-mix(in srgb, ${COLORS.text} 14%, transparent)`,
              pointerEvents: 'none',
            }
          : SR_ONLY}
      >
        {feedback ?? ''}
      </div>

      <div ref={props.scrollRef} data-dsh-mission-scroll style={PANEL_SCROLL}>
        {focusedEvidence !== undefined && (
          <EvidenceFocusBar
            record={focusedEvidence}
            t={t}
            onLocate={() => { actions.locateLinked?.() }}
            onClear={() => { actions.clearEvidenceFocus?.() }}
          />
        )}

        {!session && (
          <SurfaceCard data="no-session" style={{ padding: '18px 14px' }}>
            <p style={PARAGRAPH}>{t('panel.noSession')}</p>
          </SurfaceCard>
        )}

        {session && phase === 'loading' && snapshot === undefined && (
          <SurfaceCard data="loading" style={{ padding: '16px 14px' }}>
            <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ display: 'block', height: 10, width: '38%', borderRadius: 999, background: tint(COLORS.muted, 14) }} />
              <span style={{ display: 'block', height: 8, width: '78%', borderRadius: 999, background: tint(COLORS.muted, 10) }} />
              <span style={{ display: 'block', height: 8, width: '56%', borderRadius: 999, background: tint(COLORS.muted, 10) }} />
            </div>
            <p style={{ ...PARAGRAPH, marginTop: 10 }}>{t('panel.loading')}</p>
          </SurfaceCard>
        )}

        {session && phase === 'error' && snapshot === undefined && (
          <SurfaceCard data="error" style={{ padding: '12px 14px', borderColor: tint(COLORS.red, 34), background: tint(COLORS.red, 7) }}>
            <p role="alert" style={{ ...PARAGRAPH, color: toneText('red') }}>
              {t('panel.error')}{error === undefined ? '' : `: ${error}`}
            </p>
            <button type="button" data-dsh-retry onClick={() => { actions.refresh?.() }} style={{ ...RETRY_BUTTON, marginTop: 8 }}>
              {t('panel.retry')}
            </button>
          </SurfaceCard>
        )}

        {session && snapshot !== undefined && snapshot.empty === true && (
          <SurfaceCard data="empty" style={{ padding: '22px 16px', textAlign: 'center' }}>
            <div aria-hidden="true" style={{ width: 28, height: 28, margin: '0 auto 8px', borderRadius: 9, border: `1px solid ${COLORS.lineStrong}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: COLORS.faint, fontFamily: MONO, fontSize: 13 }}>
              ○
            </div>
            <p style={{ ...PARAGRAPH, textAlign: 'center' }}>{t('panel.empty')}</p>
          </SurfaceCard>
        )}

        {mission !== undefined && (
          <>
            <SurfaceCard data="overview" style={{ padding: '13px 14px 13px 16px', boxShadow: `inset 3px 0 0 ${statusColor}` }}>
              <MissionOverview
                snapshot={mission}
                t={t}
                onGotoAcceptance={(id) => { actions.gotoAcc?.(id) }}
              />
            </SurfaceCard>
            <SurfaceCard data="acceptance">
              <AcceptanceSection
                snapshot={mission}
                t={t}
                selectedAccId={selection.selectedAccId}
                accFilter={selection.accFilter}
                highlightedAccIds={focusedEvidence === undefined ? null : focusedEvidence.acceptance ?? []}
                linkedEvidenceId={focusedEvidence?.id ?? null}
                onSelect={(id) => { actions.selectAcc?.(id) }}
                onFilter={(filter) => { actions.filterAcc?.(filter) }}
                onClearFilter={() => { actions.clearAccFilter?.() }}
                evidenceListId={evidenceListId}
                acceptanceListId={acceptanceListId}
                headingId={acceptanceHeadingId}
              />
            </SurfaceCard>
            <SurfaceCard data="evidence">
              <EvidenceSection
                snapshot={mission}
                t={t}
                selectedAccId={selection.selectedAccId}
                selectedEvId={selection.selectedEvId}
                evidenceFilter={selection.evFilter}
                showAll={selection.showAll}
                canOpenFile={props.canOpenFile === true}
                onToggleEvidence={(id) => { actions.toggleEvidence?.(id) }}
                onFilter={(filter) => { actions.filterEvidence?.(filter) }}
                onCopy={(record) => { actions.copy?.(record) }}
                onOpen={(record) => { actions.open?.(record) }}
                onShowAll={() => { actions.toggleShowAll?.() }}
                onClearAcc={() => { actions.clearAcc?.() }}
                onClearFilter={() => { actions.clearEvidenceFilter?.() }}
                evidenceListId={evidenceListId}
                acceptanceListId={acceptanceListId}
                headingId={evidenceHeadingId}
              />
            </SurfaceCard>
            {mission.plan !== null && (
              <SurfaceCard data="plan">
                <PlanBlock plan={mission.plan} t={t} />
              </SurfaceCard>
            )}
            {mission.history.length > 0 && (
              <SurfaceCard data="history">
                <HistoryBlock snapshot={mission} t={t} />
              </SurfaceCard>
            )}
          </>
        )}

        {session && team !== undefined && <TeamSection team={team} t={t} />}

        {error !== undefined && snapshot !== undefined && (
          <div
            data-dsh-stale-read
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              padding: '8px 10px',
              border: `1px solid ${tint(COLORS.amber, 34)}`,
              borderRadius: 8,
              background: tint(COLORS.amber, 7),
              fontSize: 11,
              lineHeight: 1.5,
              color: toneText('amber'),
            }}
          >
            <span style={{ flex: '1 1 180px', minWidth: 0, overflowWrap: 'anywhere' }}>
              {t('panel.staleRead')}{`: ${error}`}
            </span>
            <button type="button" data-dsh-retry onClick={() => { actions.refresh?.() }} style={RETRY_BUTTON}>
              {t('panel.retry')}
            </button>
          </div>
        )}

        {mission !== undefined && (
          <p data-dsh-hint style={{ fontSize: 11, color: COLORS.faint, margin: 0, lineHeight: 1.6 }}>{t('panel.hint')}</p>
        )}

        <StarRow t={t} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stateful container
// ---------------------------------------------------------------------------

/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host reads.
 * @returns the panel.
 */
export function MissionPanel(props: PanelProps): JSX.Element | null {
  const { sessionId, t } = props
  const aside = props.variant === 'aside'
  const snapshotRef = useRef(props.snapshot)
  snapshotRef.current = props.snapshot
  const teamRef = useRef(props.team)
  teamRef.current = props.team
  const openFileRef = useRef(props.openFile)
  openFileRef.current = props.openFile
  const alive = useRef(true)
  const mountedRef = useRef(true)
  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const loadedSessionRef = useRef<string | undefined>(undefined)
  const seqRef = useRef(0)
  /** The one read currently in flight; polls coalesce instead of starving it. */
  const inFlightRef = useRef<{ readonly session: string; readonly seq: number } | null>(null)
  const [state, setState] = useState<ViewState>({ phase: 'idle' })
  const viewRef = useRef(state)
  viewRef.current = state

  const [selection, setSelection] = useState<SelectionState>(INITIAL_SELECTION)
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const [announcementState, setAnnouncementState] = useState<{ readonly text: string; readonly seq: number }>({ text: '', seq: 0 })
  const [feedback, setFeedback] = useState<string | null>(null)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pendingFocusRef = useRef<FocusRequest | null>(null)
  const identityRef = useRef<{ readonly session: string | undefined; readonly missionId: string | undefined } | null>(null)

  const commitSelection = useCallback((next: SelectionState): void => {
    selectionRef.current = next
    setSelection(next)
  }, [])

  const announce = useCallback((text: string): void => {
    setAnnouncementState((previous) => ({ text, seq: previous.seq + 1 }))
  }, [])

  const showFeedback = useCallback((text: string): void => {
    if (!mountedRef.current) return
    if (feedbackTimer.current !== null) {
      clearTimeout(feedbackTimer.current)
      feedbackTimer.current = null
    }
    setFeedback(text)
    feedbackTimer.current = setTimeout(() => {
      feedbackTimer.current = null
      if (mountedRef.current) setFeedback(null)
    }, FEEDBACK_MS)
  }, [])

  const load = useCallback(async (): Promise<void> => {
    if (typeof sessionId !== 'string' || sessionId === '') {
      setState({ phase: 'idle' })
      return
    }
    const target = sessionId
    // A slow read must not be invalidated by the next poll tick: wait for the read in
    // flight instead of bumping the sequence again (which could starve every result
    // forever and pile up requests). A different session still starts a fresh read.
    if (inFlightRef.current !== null && inFlightRef.current.session === target) return
    const seq = ++seqRef.current
    inFlightRef.current = { session: target, seq }
    const switchingSession = loadedSessionRef.current !== target
    loadedSessionRef.current = target
    // A different session must not keep showing the previous card while its read is in
    // flight; only a failed refresh of the same session falls back to the previous card.
    setState((previous) => switchingSession || previous.snapshot === undefined ? { phase: 'loading' } : previous)
    let outcome: SnapshotOutcome
    let teamOutcome: TeamOutcome
    try {
      ;[outcome, teamOutcome] = await Promise.all([snapshotRef.current(target), teamRef.current(target)])
    } catch (error) {
      if (alive.current && sessionRef.current === target && seq === seqRef.current) {
        setState((previous) => previous.snapshot === undefined
          ? { phase: 'error', error: errorTextOf(error) }
          : { phase: 'ready', snapshot: previous.snapshot, error: errorTextOf(error), ...(previous.team === undefined ? {} : { team: previous.team }) })
      }
      return
    } finally {
      if (inFlightRef.current !== null && inFlightRef.current.seq === seq) inFlightRef.current = null
    }
    // Only the latest read wins: a slow read for the previous session (or an earlier
    // poll of this one) must never overwrite a newer card.
    if (!alive.current || sessionRef.current !== target || seq !== seqRef.current) return
    if (outcome.ok) {
      setState((previous) => ({
        phase: 'ready',
        snapshot: outcome.snapshot,
        ...(teamOutcome.ok ? { team: teamOutcome.team } : previous.team === undefined ? {} : { team: previous.team }),
      }))
    } else {
      setState((previous) => previous.snapshot === undefined
        ? { phase: 'error', error: outcome.error }
        : { phase: 'ready', snapshot: previous.snapshot, error: outcome.error, ...(previous.team === undefined ? {} : { team: previous.team }) })
    }
  }, [sessionId])

  useEffect(() => {
    alive.current = true
    void load()
    const timer = setInterval(() => {
      // Do not poll a hidden document or a mounted-but-not-rendered surface: a
      // kept-mounted tab of a background session (or a non-selected right-sidebar tab)
      // would otherwise spawn a git probe every 2.5 s for nothing.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const surface = scrollRef.current
      if (!aside && surface !== null && surface.getClientRects().length === 0) return
      void load()
    }, POLL_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [load, aside])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (feedbackTimer.current !== null) {
        clearTimeout(feedbackTimer.current)
        feedbackTimer.current = null
      }
    }
  }, [])

  // Reset the interaction state when the session or the mission id changes. A poll of
  // the same mission never resets filters, selection, expansion, focus or scroll.
  useEffect(() => {
    const current = { session: sessionId, missionId: state.snapshot?.id }
    const previous = identityRef.current
    identityRef.current = current
    if (previous === null) return
    const sessionChanged = previous.session !== current.session
    const missionChanged = previous.missionId !== current.missionId
    if (!sessionChanged && !missionChanged) return
    commitSelection(INITIAL_SELECTION)
    pendingFocusRef.current = null
    setAnnouncementState({ text: '', seq: 0 })
    if (feedbackTimer.current !== null) {
      clearTimeout(feedbackTimer.current)
      feedbackTimer.current = null
    }
    setFeedback(null)
    if (sessionChanged || previous.missionId !== undefined) {
      const root = scrollRef.current
      if (root !== null) root.scrollTop = 0
    }
  }, [sessionId, state.snapshot?.id, commitSelection])

  // After a new snapshot arrives (including a 2.5 s poll), drop selections whose rows
  // are no longer rendered and report it through the action live region. No focus or
  // scroll is moved here: polling never disturbs the user.
  useEffect(() => {
    if (aside) return
    const snapshot = state.snapshot
    if (snapshot === undefined || snapshot.empty === true) return
    const current = selectionRef.current
    const reconciled = reconcileSelection(current, snapshot)
    if (!reconciled.accCleared && !reconciled.evCleared) return
    commitSelection(reconciled.state)
    if (reconciled.accCleared) announce(t('ev.announce.selectionCleared'))
    else announce(t('ev.announce.evidenceClearedHidden'))
  }, [state.snapshot, t, aside, commitSelection, announce])

  // Apply a pending focus/scroll request after the DOM has committed. Only event
  // handlers set one; polling and reconciliation never do.
  useEffect(() => {
    if (aside) return
    const pending = pendingFocusRef.current
    if (pending === null) return
    pendingFocusRef.current = null
    const root = scrollRef.current
    if (root !== null) applyFocusRequest(root, pending)
  })

  const refresh = useCallback((): void => {
    void load()
  }, [load])

  /** Latest non-empty mission snapshot, read synchronously so rapid clicks chain. */
  const missionNow = (): MissionSnapshot | undefined => {
    const snapshot = viewRef.current.snapshot
    return snapshot !== undefined && snapshot.empty !== true ? snapshot : undefined
  }

  const announceSelection = (mission: MissionSnapshot, next: SelectionState, id: number): void => {
    const list = evidenceListOf(mission, { selectedAccId: id, evidenceFilter: next.evFilter, showAll: next.showAll })
    const linkedTotal = mission.evidence.filter((record) => (record.acceptance ?? []).includes(id)).length
    const visible = list.visible.length
    if (visible === 0) announce(fill(t('ev.announce.selectedNone'), { id, n: linkedTotal }))
    else announce(fill(t('ev.announce.selected'), { id, n: visible }))
  }

  // ----- acceptance -----

  const handleSelectAcc = (id: number): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    if (current.selectedAccId === id) {
      commitSelection({ ...current, selectedAccId: null, selectedEvId: null })
      pendingFocusRef.current = { kind: 'acc-row', id }
      announce(fill(t('ev.announce.cleared'), { id }))
      return
    }
    const next: SelectionState = { ...current, selectedAccId: id, selectedEvId: null }
    const reconciled = reconcileSelection(next, mission)
    commitSelection(reconciled.state)
    pendingFocusRef.current = { kind: 'evidence-heading' }
    announceSelection(mission, reconciled.state, id)
  }

  const handleGotoAcc = (id: number): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const next: SelectionState = {
      ...selectionRef.current,
      selectedAccId: id,
      selectedEvId: null,
      accFilter: 'all',
      evFilter: 'all',
    }
    const reconciled = reconcileSelection(next, mission)
    commitSelection(reconciled.state)
    pendingFocusRef.current = { kind: 'acc-row', id }
    announceSelection(mission, reconciled.state, id)
  }

  const handleClearAcc = (): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    const id = current.selectedAccId
    if (id === null) return
    const reconciled = reconcileSelection({ ...current, selectedAccId: null, selectedEvId: null }, mission)
    commitSelection(reconciled.state)
    pendingFocusRef.current = { kind: 'acc-row', id }
    announce(fill(t('ev.announce.cleared'), { id }))
  }

  const handleFilterAcc = (filter: AcceptanceFilter): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    if (current.accFilter === filter) return
    const reconciled = reconcileSelection({ ...current, accFilter: filter }, mission)
    commitSelection(reconciled.state)
    const visibleCount = filterAcceptance(mission.acceptance, filter).length
    let message = fill(t('ev.announce.accFilter'), { label: t(`acc.filter.${filter}`), n: visibleCount })
    if (reconciled.accCleared) message = `${message}; ${t('ev.announce.selectionCleared')}`
    else if (reconciled.evCleared) message = `${message}; ${t('ev.announce.evidenceClearedHidden')}`
    announce(message)
  }

  const handleClearAccFilter = (): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    if (current.accFilter === 'all') return
    const reconciled = reconcileSelection({ ...current, accFilter: 'all' }, mission)
    commitSelection(reconciled.state)
    pendingFocusRef.current = { kind: 'acc-filter', id: 'all' }
    let message = t('ev.announce.clearAccFilter')
    if (reconciled.accCleared) message = `${message}; ${t('ev.announce.selectionCleared')}`
    else if (reconciled.evCleared) message = `${message}; ${t('ev.announce.evidenceClearedHidden')}`
    announce(message)
  }

  // ----- evidence -----

  const handleToggleEvidence = (id: string): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const record = mission.evidence.find((item) => item.id === id)
    if (record === undefined) return
    const current = selectionRef.current
    if (current.selectedEvId === id) {
      const reconciled = reconcileSelection({ ...current, selectedEvId: null }, mission)
      commitSelection(reconciled.state)
      announce(fill(t('ev.announce.evidenceCleared'), { id }))
      return
    }
    const next: SelectionState = { ...current, selectedEvId: id, accFilter: 'all' }
    const reconciled = reconcileSelection(next, mission)
    commitSelection(reconciled.state)
    const linked = record.acceptance ?? []
    if (linked.length > 0) {
      announce(fill(t('ev.announce.evidence'), { id, ids: linked.map((acceptanceId) => `#${acceptanceId}`).join(' · ') }))
    } else {
      announce(`${id} · ${t('ev.claims.none')}`)
    }
  }

  const handleFilterEvidence = (filter: EvidenceFilter): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    if (current.evFilter === filter) return
    const reconciled = reconcileSelection({ ...current, evFilter: filter }, mission)
    commitSelection(reconciled.state)
    const list = evidenceListOf(mission, {
      selectedAccId: reconciled.state.selectedAccId,
      evidenceFilter: filter,
      showAll: reconciled.state.showAll,
    })
    let message = fill(t('ev.announce.evFilter'), { label: evidenceFilterLabelOf(filter, t), n: list.visible.length })
    if (reconciled.accCleared) message = `${message}; ${t('ev.announce.selectionCleared')}`
    else if (reconciled.evCleared) message = `${message}; ${t('ev.announce.evidenceClearedHidden')}`
    announce(message)
  }

  const handleClearEvidenceFilter = (): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    if (current.evFilter === 'all') return
    const reconciled = reconcileSelection({ ...current, evFilter: 'all' }, mission)
    commitSelection(reconciled.state)
    const list = evidenceListOf(mission, {
      selectedAccId: reconciled.state.selectedAccId,
      evidenceFilter: 'all',
      showAll: reconciled.state.showAll,
    })
    pendingFocusRef.current = { kind: 'ev-filter', id: 'all' }
    let message = fill(t('ev.announce.clearFilter'), { n: list.visible.length })
    if (reconciled.accCleared) message = `${message}; ${t('ev.announce.selectionCleared')}`
    else if (reconciled.evCleared) message = `${message}; ${t('ev.announce.evidenceClearedHidden')}`
    announce(message)
  }

  const handleToggleShowAll = (): void => {
    const mission = missionNow()
    if (mission === undefined) return
    const current = selectionRef.current
    const next: SelectionState = { ...current, showAll: !current.showAll }
    const reconciled = reconcileSelection(next, mission)
    commitSelection(reconciled.state)
    const list = evidenceListOf(mission, {
      selectedAccId: reconciled.state.selectedAccId,
      evidenceFilter: reconciled.state.evFilter,
      showAll: reconciled.state.showAll,
    })
    let message = next.showAll
      ? fill(t('ev.announce.showAll'), { n: list.visible.length })
      : fill(t('ev.announce.collapse'), { n: list.visible.length })
    if (reconciled.accCleared) message = `${message}; ${t('ev.announce.selectionCleared')}`
    else if (reconciled.evCleared) message = `${message}; ${t('ev.announce.evidenceClearedHidden')}`
    announce(message)
  }

  const handleLocateLinked = (): void => {
    const mission = missionNow()
    const selectedEvId = selectionRef.current.selectedEvId
    if (mission === undefined || selectedEvId === null) return
    const record = mission.evidence.find((item) => item.id === selectedEvId)
    const first = record?.acceptance?.[0]
    if (first === undefined) return
    const root = scrollRef.current
    if (root !== null) applyFocusRequest(root, { kind: 'acc-row', id: first })
    announce(fill(t('ev.announce.located'), { id: first }))
  }

  const handleClearEvidenceFocus = (): void => {
    const mission = missionNow()
    const id = selectionRef.current.selectedEvId
    if (mission === undefined || id === null) return
    const reconciled = reconcileSelection({ ...selectionRef.current, selectedEvId: null }, mission)
    commitSelection(reconciled.state)
    pendingFocusRef.current = { kind: 'evidence-row', id }
    announce(fill(t('ev.announce.evidenceCleared'), { id }))
  }

  // ----- evidence operations -----

  const handleCopy = (record: EvidenceView): void => {
    const originSession = sessionRef.current
    const originMission = viewRef.current.snapshot?.id
    const stillHere = (): boolean => sessionRef.current === originSession && viewRef.current.snapshot?.id === originMission
    void copyText(record.ref).then((ok) => {
      if (!stillHere()) return
      if (ok) showFeedback(fill(t('ev.copied'), { id: record.id, ref: truncateText(record.ref, 60) }))
      else showFeedback(fill(t('ev.copyFailed'), { id: record.id }))
    }).catch(() => {
      if (!stillHere()) return
      showFeedback(fill(t('ev.copyFailed'), { id: record.id }))
    })
  }

  const handleOpen = (record: EvidenceView): void => {
    if (record.kind !== 'file') return
    const open = openFileRef.current
    if (open === undefined) return
    const target = sessionRef.current
    if (typeof target !== 'string' || target === '') return
    const originMission = viewRef.current.snapshot?.id
    const stillHere = (): boolean => sessionRef.current === target && viewRef.current.snapshot?.id === originMission
    void (async () => {
      try {
        const result = await open(target, record.ref)
        if (result.ok === false && stillHere()) {
          const base = fill(t('ev.openFailed'), { ref: record.ref })
          showFeedback(result.error !== undefined && result.error !== '' ? `${base}: ${result.error}` : base)
        }
      } catch (error) {
        if (!stillHere()) return
        const base = fill(t('ev.openFailed'), { ref: record.ref })
        showFeedback(`${base}: ${errorTextOf(error)}`)
      }
    })()
  }

  const snapshot = state.snapshot
  const mission = snapshot !== undefined && snapshot.empty !== true ? snapshot : undefined
  const announcement = announcementState.text === ''
    ? ''
    : `${announcementState.text}${announcementState.seq % 2 === 1 ? '\u00a0' : ''}`
  // The floating Session panel is a narrow (280–360px) native section: it has its own
  // compact summary view, and renders nothing while loading or when there is no mission
  // so the section title does not claim space for an empty card.
  if (aside) {
    if (mission !== undefined) {
      return (
        <MissionAsideView
          snapshot={mission}
          t={t}
          {...props.openSidebar === undefined ? {} : { onOpenSidebar: props.openSidebar }}
          {...state.error === undefined ? {} : { staleError: state.error }}
        />
      )
    }
    if (state.phase === 'error' && snapshot === undefined) {
      return (
        <div data-dsh-mission-panel="aside" data-dsh-mission-aside="" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <p role="alert" style={{ margin: '2px 6px', fontSize: 12, lineHeight: '17px', color: toneText('red') }}>
            {t('panel.error')}: {state.error ?? ''}
          </p>
        </div>
      )
    }
    return null
  }

  const actions: PanelActions = {
    refresh,
    selectAcc: handleSelectAcc,
    gotoAcc: handleGotoAcc,
    filterAcc: handleFilterAcc,
    clearAccFilter: handleClearAccFilter,
    toggleEvidence: handleToggleEvidence,
    filterEvidence: handleFilterEvidence,
    clearEvidenceFilter: handleClearEvidenceFilter,
    toggleShowAll: handleToggleShowAll,
    clearAcc: handleClearAcc,
    locateLinked: handleLocateLinked,
    clearEvidenceFocus: handleClearEvidenceFocus,
    copy: handleCopy,
    open: handleOpen,
  }

  return (
    <MissionPanelView
      t={t}
      sessionId={sessionId}
      phase={state.phase}
      snapshot={snapshot}
      team={state.team}
      error={state.error}
      selection={selection}
      announcement={announcement}
      feedback={feedback}
      canOpenFile={props.openFile !== undefined}
      actions={actions}
      scrollRef={scrollRef}
    />
  )
}
