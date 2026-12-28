/**
 * The right-sidebar mission panel.
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot`/`team` callbacks. The panel polls every 2.5
 * seconds while mounted and re-reads immediately when the session changes; a failed read
 * keeps the last good view visible and shows a retry line underneath, so a transient
 * Remote mount gap never blanks the tab.
 *
 * v0.9 gives the sidebar its own information architecture instead of embedding the chat
 * bubble: a goal/progress overview, separate acceptance / plan / evidence cards, then the
 * read-only team snapshot (context budget, subagents, swarm board and Tower missions).
 * Every color comes from the host's semantic theme tokens, so light and dark themes both
 * use native surfaces and text colors.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react'
import { MissionAsideView } from './aside'
import { AcceptanceBlock, EvidenceBlock, HistoryBlock, OverviewBlock, PlanBlock, coverageOf, statusOf } from './sections'
import type { SnapshotOutcome, TeamOutcome } from './remote'
import type { MissionSnapshot, TeamView } from '../shared'
import { COLORS, LINK_TEXT, MONO, tint, toneColor, toneText } from './theme'
import { Chip, ProgressBar, SurfaceCard } from './ui'

/** How often the panel re-reads the card while it is open. */
const POLL_MS = 2500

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
}

interface ViewState {
  readonly phase: 'idle' | 'loading' | 'ready' | 'error'
  readonly snapshot?: MissionSnapshot
  readonly team?: TeamView
  readonly error?: string
}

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
  const alive = useRef(true)
  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const loadedSessionRef = useRef<string | undefined>(undefined)
  const seqRef = useRef(0)
  const [state, setState] = useState<ViewState>({ phase: 'idle' })

  const load = useCallback(async (): Promise<void> => {
    if (typeof sessionId !== 'string' || sessionId === '') {
      setState({ phase: 'idle' })
      return
    }
    const target = sessionId
    const seq = ++seqRef.current
    const switchingSession = loadedSessionRef.current !== target
    loadedSessionRef.current = target
    // A different session must not keep showing the previous card while its read is in
    // flight; only a failed refresh of the same session falls back to the previous card.
    setState((previous) => switchingSession || previous.snapshot === undefined ? { phase: 'loading' } : previous)
    const [outcome, teamOutcome] = await Promise.all([snapshotRef.current(target), teamRef.current(target)])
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
      // Do not poll a hidden document: a kept-mounted tab of a background session
      // would otherwise spawn a git probe every 2.5 s for nothing.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void load()
    }, POLL_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [load])

  const refresh = (): void => {
    void load()
  }

  const session = typeof sessionId === 'string' && sessionId !== ''
  const snapshot = state.snapshot
  const mission = snapshot !== undefined && snapshot.empty !== true ? snapshot : undefined
  const status = mission !== undefined ? statusOf(mission) : null
  const coverage = mission !== undefined ? coverageOf(mission) : null
  const announcement = !session
    ? t('panel.noSession')
    : state.phase === 'loading' && snapshot === undefined
      ? t('panel.loading')
      : state.phase === 'error' && snapshot === undefined
        ? `${t('panel.error')}${state.error === undefined ? '' : `: ${state.error}`}`
        : snapshot?.empty === true
          ? t('card.empty')
          : status !== null && coverage !== null
            ? `${t(status.key)} · ${t('card.acceptance')} ${coverage.covered}/${coverage.total}`
            : ''
  const statusColor = status === null ? COLORS.idle : toneColor(status.tone)
  // The floating Session panel is a narrow (280–360px) native section: it has its own
  // compact view, and renders nothing while loading or when there is no mission so
  // the section title does not claim space for an empty card.
  if (aside) {
    if (mission !== undefined) {
      return (
        <MissionAsideView
          snapshot={mission}
          t={t}
          onRefresh={refresh}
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

  return (
    <div
      data-dsh-mission-panel
      data-dsh-mission-variant="sidebar"
      aria-busy={state.phase === 'loading'}
      style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 12, height: '100%', overflow: 'auto', boxSizing: 'border-box' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 12 }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: COLORS.text }}>{t('panel.title')}</span>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            onClick={refresh}
            aria-label={t('panel.refresh')}
            title={t('panel.refresh')}
            style={{
              flex: 'none',
              width: 28,
              height: 28,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: COLORS.muted,
              background: 'transparent',
              border: `1px solid ${COLORS.line}`,
              borderRadius: 8,
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.98" />
              <path d="M13.5 2.8v2.9h-2.9" />
            </svg>
          </button>
      </div>

      <span role="status" aria-live="polite" style={SR_ONLY}>{announcement}</span>

      {!session && (
        <SurfaceCard data="no-session" style={{ padding: '18px 14px' }}>
          <p style={{ fontSize: 12.5, color: COLORS.muted, margin: 0, lineHeight: 1.6 }}>{t('panel.noSession')}</p>
        </SurfaceCard>
      )}

      {session && state.phase === 'loading' && snapshot === undefined && (
        <SurfaceCard data="loading" style={{ padding: '18px 14px' }}>
          <p style={{ fontSize: 12.5, color: COLORS.muted, margin: 0, lineHeight: 1.6 }}>{t('panel.loading')}</p>
        </SurfaceCard>
      )}

      {session && state.phase === 'error' && snapshot === undefined && (
        <SurfaceCard data="error" style={{ padding: '12px 14px', borderColor: tint(COLORS.red, 34), background: tint(COLORS.red, 7) }}>
          <p role="alert" style={{ fontSize: 12.5, color: toneText('red'), margin: 0, lineHeight: 1.6 }}>{t('panel.error')}: {state.error ?? ''}</p>
        </SurfaceCard>
      )}

      {session && snapshot !== undefined && snapshot.empty === true && (
        <SurfaceCard data="empty" style={{ padding: '22px 16px', textAlign: 'center' }}>
          <div aria-hidden="true" style={{ width: 28, height: 28, margin: '0 auto 8px', borderRadius: 9, border: `1px solid ${COLORS.lineStrong}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: COLORS.faint, fontFamily: MONO, fontSize: 13 }}>
            ○
          </div>
          <p style={{ fontSize: 12.5, color: COLORS.muted, margin: 0, lineHeight: 1.6 }}>{t('panel.empty')}</p>
        </SurfaceCard>
      )}

      {mission !== undefined && (
        <>
          <SurfaceCard data="overview" style={{ padding: '13px 14px 13px 16px', boxShadow: `inset 3px 0 0 ${statusColor}` }}>
            <OverviewBlock snapshot={mission} t={t} variant="panel" />
          </SurfaceCard>
          <SurfaceCard data="acceptance">
            <AcceptanceBlock snapshot={mission} t={t} />
          </SurfaceCard>
          {mission.plan !== null && (
            <SurfaceCard data="plan">
              <PlanBlock plan={mission.plan} t={t} />
            </SurfaceCard>
          )}
          {mission.evidence.length > 0 && (
            <SurfaceCard data="evidence">
              <EvidenceBlock snapshot={mission} t={t} />
            </SurfaceCard>
          )}
          {mission.history.length > 0 && (
            <SurfaceCard data="history">
              <HistoryBlock snapshot={mission} t={t} />
            </SurfaceCard>
          )}
        </>
      )}

      {session && state.team !== undefined && <TeamSection team={state.team} t={t} />}

      {state.error !== undefined && snapshot !== undefined && (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 11, color: toneText('amber') }}>
          <span>{t('panel.staleRead')}: {state.error}</span>
          <button
            type="button"
            onClick={refresh}
            style={{ fontSize: 11, color: toneText('amber'), background: 'transparent', border: `1px solid ${tint(COLORS.amber, 42)}`, borderRadius: 8, padding: '4px 9px', minHeight: 28, cursor: 'pointer' }}
          >
            {t('panel.retry')}
          </button>
        </div>
      )}

      {mission !== undefined && (
        <p style={{ fontSize: 11, color: COLORS.faint, margin: 0, lineHeight: 1.6 }}>{t('panel.hint')}</p>
      )}

      <StarRow t={t} />
    </div>
  )
}
