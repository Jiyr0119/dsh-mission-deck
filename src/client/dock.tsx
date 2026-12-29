/**
 * The input-dock mission strip.
 *
 * Registered in `conversation.input.dock` — full-width entries above the composer card,
 * the same place dsh-service-console puts its background-services bar. Shown only while
 * the current conversation has an open mission. v0.10 keeps it to one compact row:
 * status dot + status word + truncated goal + a 20px coverage ring with `x/y` + the
 * "View mission card" button. The strip never opens the sidebar tab by itself; the button
 * (or the caller's other entry points) opens the right-sidebar card directly.
 *
 * @module @jiyr0119/dsh-mission-deck/client/dock
 */
import { useEffect, useRef, useState, type JSX } from 'react'
import type { MissionSnapshot } from '../shared'
import type { SnapshotOutcome } from './remote'
import { acceptanceReason, coverageOf } from './derived'
import { COLORS, LINK_TEXT, MONO, toneColor, toneText, type Tone } from './theme'
import { CoverageRing } from './viz'

/** How often the strip re-reads the card while the conversation is open. */
const POLL_MS = 3000

/** Visually hidden but available to assistive technology. */
const SR_ONLY = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const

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

/** Status label and tone for one snapshot; same rules as the sidebar status chip. */
function statusOf(snapshot: MissionSnapshot): { key: string, tone: Tone } {
  if (snapshot.closed) {
    return snapshot.outcome === 'delivered'
      ? { key: 'status.delivered', tone: 'green' }
      : snapshot.outcome === 'partial'
        ? { key: 'status.partial', tone: 'amber' }
        : { key: 'status.abandoned', tone: 'red' }
  }
  return snapshot.status === 'delivered'
    ? { key: 'status.ready', tone: 'green' }
    : { key: 'status.active', tone: 'accent' }
}

/**
 * Tone for one ring segment: covered → green, uncovered with a warning flag → amber,
 * everything else → neutral. Mirrors the three buckets `coverageOf` returns: covered,
 * attention and empty.
 */
function acceptanceTone(item: MissionSnapshot['acceptance'][number]): Tone {
  switch (acceptanceReason(item)) {
    case 'covered': return 'green'
    case 'expired':
    case 'selfOnly':
    case 'unverifiable': return 'amber'
    default: return 'neutral'
  }
}

/**
 * Render the compact mission strip, or nothing when there is no open mission.
 * @param props - snapshot, translate seat and open action.
 * @returns the strip or null.
 */
export function MissionDockView({ snapshot, t, onOpen }: MissionDockViewProps): JSX.Element | null {
  if (snapshot === null || !dockVisible(snapshot)) return null

  const { covered, total, percent, attention, empty } = coverageOf(snapshot)
  const status = statusOf(snapshot)
  const statusColor = toneColor(status.tone)
  const statusText = toneText(status.tone)
  const tones = snapshot.acceptance.map(acceptanceTone)
  const ringLabel = `${t('dock.label')} · ${t(status.key)} · ${t('card.acceptance')} ${covered}/${total} · ${t('ring.attention')} ${attention} · ${t('ring.empty')} ${empty}`

  return (
    <div
      data-dsh-mission-dock=""
      style={{
        boxSizing: 'border-box',
        width: 'calc(100% - var(--dsh-composer-side-clearance) - var(--dsh-composer-side-clearance) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset))',
        maxWidth: 'calc(var(--dsh-composer-card-max-width) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset))',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '2px 2px 6px',
        margin: '0 auto',
        fontSize: 12,
        minWidth: 0,
      }}
    >
      <span style={SR_ONLY}>{t('dock.label')}</span>
      <span aria-hidden="true" style={{ flex: 'none', width: 7, height: 7, borderRadius: 999, background: statusColor }} />
      <span style={{ flex: 'none', fontSize: 11.5, fontWeight: 600, color: statusText, whiteSpace: 'nowrap' }}>
        {t(status.key)}
      </span>
      <span
        title={snapshot.goal}
        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.muted, fontSize: 12.5 }}
      >
        {snapshot.goal}
      </span>
      <span
        data-dsh-mission-dock-coverage=""
        style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}
      >
        <CoverageRing tones={tones} covered={covered} total={total} size={20} label={ringLabel} />
        <span
          title={`${t('card.acceptance')} ${covered}/${total} · ${percent}%`}
          style={{ fontFamily: MONO, fontSize: 10.5, color: COLORS.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
        >
          {covered}/{total}
        </span>
      </span>
      <button
        type="button"
        data-dsh-mission-dock-open=""
        onClick={() => { try { onOpen?.() } catch { /* the sidebar may not be mounted in this shell */ } }}
        style={{
          flex: 'none',
          minHeight: 28,
          fontSize: 11.5,
          fontWeight: 500,
          color: LINK_TEXT,
          background: 'transparent',
          border: 'none',
          borderRadius: 6,
          padding: '3px 6px',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {t('dock.open')}
      </button>
    </div>
  )
}

/**
 * Render the live mission strip: poll the Host and hand the snapshot to the view.
 * The strip never opens the sidebar on its own; only the button does.
 *
 * Reads are sequenced: only the newest read may write state, and a session switch bumps
 * the sequence and drops the previous snapshot, so a slow read from the old session (or
 * an earlier poll) can never resurrect a stale card. A failed refresh keeps the last good
 * snapshot; a closed or empty mission is handled by the view returning null. Polling is
 * skipped while the document is hidden, and the timer is cleared on unmount.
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
  /** Monotonic read sequence: only the latest in-flight read may commit its snapshot. */
  const seqRef = useRef(0)
  const [snapshot, setSnapshot] = useState<MissionSnapshot | null>(null)

  useEffect(() => {
    alive.current = true
    sessionRef.current = sessionId
    // Bump on every session change so a read started for the previous session can never
    // pass the sequence check, even before its promise settles.
    seqRef.current += 1
    // A different session must not keep showing the previous card while its read is in
    // flight; a failed refresh of the same session keeps the previous snapshot.
    setSnapshot(null)
    if (typeof sessionId !== 'string' || sessionId === '') {
      return () => { alive.current = false }
    }
    const target = sessionId
    let inFlight = false
    const load = async (): Promise<void> => {
      // Coalesce polling ticks while a read is slow: invalidating the only in-flight
      // read on every tick could starve the strip forever (and stack requests).
      if (inFlight) return
      inFlight = true
      const seq = ++seqRef.current
      try {
        const outcome = await snapshotRef.current(target)
        if (!alive.current || sessionRef.current !== target || seq !== seqRef.current) return
        if (outcome.ok) setSnapshot(outcome.snapshot)
      } catch {
        /* keep the previous strip; the next tick retries */
      } finally {
        inFlight = false
      }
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
