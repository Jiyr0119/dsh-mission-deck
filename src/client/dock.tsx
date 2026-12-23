/**
 * The input-dock mission strip (v0.7).
 *
 * Registered in `conversation.input.dock` — full-width entries above the composer card,
 * the same place dsh-service-console puts its background-services bar. Shown only while
 * the current conversation has an open mission: status, goal, coverage, and a button
 * that opens the full card in the right sidebar. The strip never opens the sidebar tab
 * by itself; the user clicks the button when they want the detail (v0.7 removed the
 * auto-open that used to steal focus on the first mission).
 *
 * @module @jiyr0119/dsh-mission-deck/client/dock
 */
import { useEffect, useRef, useState, type JSX } from 'react'
import type { MissionSnapshot } from '../shared'
import type { SnapshotOutcome } from './remote'

/** How often the strip re-reads the card while the conversation is open. */
const POLL_MS = 3000

/** Props the composer dock hands to the strip. */
export interface DockProps {
  /** Conversation this composer belongs to (session scope supplies it). */
  readonly sessionId?: string
  /** Localized strings for this plugin's namespace. */
  readonly t: (key: string) => string
  /** Injected Host read; never throws. */
  readonly snapshot: (sessionId: string) => Promise<SnapshotOutcome>
  /** Opens the full card in the right sidebar. */
  readonly openDeck?: () => void
}

const COLORS = {
  muted: 'var(--dsw-alias-text-secondary, #98a1b2)',
  faint: 'var(--dsw-alias-text-tertiary, #6b7383)',
  line: 'var(--dsw-alias-border-secondary, rgba(255,255,255,.1))',
  panel: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))',
  green: 'var(--dsw-alias-state-success-primary, #3ecf8e)',
  amber: 'var(--dsw-alias-state-warning-primary, #e6b450)',
  red: 'var(--dsw-alias-state-error-primary, #f16d6d)',
  accent: 'var(--dsw-alias-brand-primary, #5b9dff)',
} as const

/**
 * Whether the strip should be shown for a snapshot.
 *
 * Only an in-progress mission gets the strip. No mission, an empty snapshot, or a
 * closed mission hides it — including when a read falls back to the most recently
 * closed mission. A delivered-but-not-yet-closed mission still shows as "ready to close".
 * @param snapshot - current snapshot, or null before the first read.
 * @returns true when the strip belongs on screen.
 */
export function dockVisible(snapshot: MissionSnapshot | null): boolean {
  return snapshot !== null && snapshot.empty !== true && snapshot.closed !== true
}

/** Props of the pure strip view, shared by the live dock and static-markup tests. */
export interface MissionDockViewProps {
  /** Snapshot to render; hidden when absent, empty or closed. */
  readonly snapshot: MissionSnapshot | null
  /** Localized string lookup. */
  readonly t: (key: string) => string
  /** Opens the full card in the right sidebar. */
  readonly onOpen?: () => void
}

/**
 * Render the one-line mission strip, or nothing when there is no open mission.
 * @param props - snapshot, translate seat and open action.
 * @returns the strip or null.
 */
export function MissionDockView({ snapshot, t, onOpen }: MissionDockViewProps): JSX.Element | null {
  if (snapshot === null || !dockVisible(snapshot)) return null

  const covered = snapshot.acceptance.filter((item) => item.covered).length
  const statusKey = snapshot.closed
    ? snapshot.outcome === 'delivered' ? 'status.delivered' : snapshot.outcome === 'partial' ? 'status.partial' : 'status.abandoned'
    : snapshot.status === 'delivered' ? 'status.ready' : 'status.active'
  const statusColor = snapshot.closed
    ? snapshot.outcome === 'delivered' ? COLORS.green : snapshot.outcome === 'partial' ? COLORS.amber : COLORS.red
    : snapshot.status === 'delivered' ? COLORS.green : COLORS.accent

  return (
    <div
      data-dsh-mission-dock
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 10px',
        margin: '0 0 6px',
        borderRadius: 10,
        border: `1px solid ${COLORS.line}`,
        background: COLORS.panel,
        fontSize: 12,
        minWidth: 0,
      }}
    >
      <span style={{ fontSize: 10.5, letterSpacing: '.06em', color: COLORS.faint, flex: 'none' }}>{t('dock.label')}</span>
      <span style={{ fontSize: 10.5, color: statusColor, border: `1px solid ${statusColor}`, borderRadius: 999, padding: '1px 7px', flex: 'none' }}>
        {t(statusKey)}
      </span>
      <span title={snapshot.goal} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.muted }}>
        {snapshot.goal}
      </span>
      <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 10.5, color: COLORS.faint, flex: 'none' }}>
        {covered}/{snapshot.acceptance.length}
      </span>
      <button
        type="button"
        onClick={() => { try { onOpen?.() } catch { /* the sidebar may not be mounted in this shell */ } }}
        style={{ flex: 'none', fontSize: 11, color: COLORS.muted, background: 'transparent', border: `1px solid ${COLORS.line}`, borderRadius: 7, padding: '4px 9px', minHeight: 24, cursor: 'pointer' }}
      >
        {t('dock.open')}
      </button>
    </div>
  )
}

/**
 * Render the live mission strip: poll the Host and hand the snapshot to the view.
 * The strip never opens the sidebar on its own; only the button does.
 * @param props - session id, translate seat, Host read and open action.
 * @returns the strip or null while there is no open mission.
 */
export function MissionDock(props: DockProps): JSX.Element | null {
  const { sessionId, t } = props
  const snapshotRef = useRef(props.snapshot)
  snapshotRef.current = props.snapshot
  const openRef = useRef(props.openDeck)
  openRef.current = props.openDeck
  const alive = useRef(true)
  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const [snapshot, setSnapshot] = useState<MissionSnapshot | null>(null)

  useEffect(() => {
    alive.current = true
    setSnapshot(null)
    if (typeof sessionId !== 'string' || sessionId === '') {
      return () => { alive.current = false }
    }
    const load = async (): Promise<void> => {
      const outcome = await snapshotRef.current(sessionId)
      if (!alive.current || sessionRef.current !== sessionId) return
      if (outcome.ok) setSnapshot(outcome.snapshot)
    }
    void load()
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void load()
    }, POLL_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [sessionId])

  return <MissionDockView snapshot={snapshot} t={t} onOpen={() => openRef.current?.()} />
}
