/**
 * The right-sidebar mission panel.
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot`/`team` callbacks. The panel polls every 2.5
 * seconds while mounted and re-reads immediately when the session changes; a failed read
 * keeps the last good view visible and shows a retry line underneath, so a transient
 * Remote mount gap never blanks the tab.
 *
 * The mission card is v0.1/v0.2 behaviour. The "team" block below it is the v0.3
 * read-only adapter layer: swarm board, tower missions and the context budget, each
 * optional and each degrading to nothing when its plugin is absent.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { MissionCardView } from './card'
import type { SnapshotOutcome, TeamOutcome } from './remote'
import type { MissionSnapshot, TeamView } from '../shared'

/** How often the panel re-reads the card while it is open. */
const POLL_MS = 2500

/** Repository the Star CTA points at. A plain external link: no request, no Remote call. */
const REPO_URL = 'https://github.com/Jiyr0119/dsh-mission-deck'

const COLORS = {
  muted: 'var(--dsw-alias-text-secondary, #98a1b2)',
  faint: 'var(--dsw-alias-text-tertiary, #6b7383)',
  line: 'var(--dsw-alias-border-secondary, rgba(255,255,255,.1))',
  accent: 'var(--dsw-alias-brand-primary, #5b9dff)',
  green: 'var(--dsw-alias-state-success-primary, #3ecf8e)',
  amber: 'var(--dsw-alias-state-warning-primary, #e6b450)',
  red: 'var(--dsw-alias-state-error-primary, #f16d6d)',
} as const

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
}

interface ViewState {
  readonly phase: 'idle' | 'loading' | 'ready' | 'error'
  readonly snapshot?: MissionSnapshot
  readonly team?: TeamView
  readonly error?: string
}

/** Compact token count. */
function fmtTokens(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
}

/** Colour for one tower mission status. */
function towerStatusColor(status: string): string {
  if (status === 'merged' || status === 'completed') return COLORS.green
  if (status === 'blocked' || status === 'abandoned') return COLORS.red
  if (status === 'active' || status === 'paused') return COLORS.accent
  return COLORS.faint
}

/**
 * Read-only neighbours: context budget, swarm board, tower missions.
 * @param props - team view and translate seat.
 * @returns the block, or a muted "none found" line.
 */
function TeamSection({ team, t }: { team: TeamView, t: (key: string) => string }): JSX.Element {
  const { swarm, tower, context } = team
  if (swarm === null && tower === null && context === null) {
    return <p style={{ fontSize: 11, color: COLORS.faint, margin: 0 }}>{t('team.none')}</p>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 10.5, letterSpacing: '.06em', color: COLORS.faint }}>{t('team.title')}</div>

      {context !== null && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: COLORS.muted }}>
            <span>{t('team.context')}</span>
            <span>{context.pct}% · {fmtTokens(context.used)}/{fmtTokens(context.window)}</span>
          </div>
          <div style={{ height: 5, borderRadius: 999, background: 'var(--dsw-alias-border-secondary, rgba(255,255,255,.08))', overflow: 'hidden', marginTop: 4 }}>
            <div style={{ width: `${context.pct}%`, height: '100%', background: context.pct >= 80 ? COLORS.amber : COLORS.accent }} />
          </div>
        </div>
      )}

      {swarm !== null && (
        <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>{t('team.swarm')}</span>
            <span style={{ color: COLORS.muted, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{swarm.title}</span>
            <span style={{ fontSize: 10, color: swarm.closed ? COLORS.faint : COLORS.green }}>{swarm.closed ? t('team.closed') : t('team.active')}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {swarm.members.map((member) => (
              <span key={member.name} style={{
                fontSize: 10.5,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                border: `1px solid ${COLORS.line}`,
                borderRadius: 999,
                padding: '1px 6px',
                color: member.state === 'running' ? COLORS.green : COLORS.muted,
              }}>
                @{member.name} · {member.role}
              </span>
            ))}
          </div>
          {swarm.latest !== null && (
            <div style={{ fontSize: 11, color: COLORS.muted, lineHeight: 1.5 }}>
              @{swarm.latest.from}: {swarm.latest.text}
            </div>
          )}
          <div style={{ fontSize: 10.5, color: COLORS.faint }}>{t('team.posts')} {swarm.postCount}</div>
        </div>
      )}

      {tower !== null && (
        <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontWeight: 600, fontSize: 12 }}>{t('team.tower')}</div>
          {tower.missions.length === 0 && (
            <div style={{ fontSize: 11, color: COLORS.faint }}>{t('team.towerEmpty')}</div>
          )}
          {tower.missions.map((mission) => (
            <div key={mission.id} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 11.5 }}>
              <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 10, color: towerStatusColor(mission.status), flex: 'none' }}>
                {mission.status}
              </span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: COLORS.muted }}>
                {mission.title}
              </span>
              <span style={{ fontSize: 10.5, color: COLORS.faint, flex: 'none' }}>
                {mission.totalTasks - mission.openTasks}/{mission.totalTasks}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host reads.
 * @returns the panel.
 */
export function MissionPanel(props: PanelProps): JSX.Element {
  const { sessionId, t } = props
  const snapshotRef = useRef(props.snapshot)
  snapshotRef.current = props.snapshot
  const teamRef = useRef(props.team)
  teamRef.current = props.team
  const alive = useRef(true)
  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const seqRef = useRef(0)
  const [state, setState] = useState<ViewState>({ phase: 'idle' })

  const load = useCallback(async (): Promise<void> => {
    if (typeof sessionId !== 'string' || sessionId === '') {
      setState({ phase: 'idle' })
      return
    }
    const target = sessionId
    const seq = ++seqRef.current
    setState((previous) => previous.snapshot === undefined ? { phase: 'loading' } : previous)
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

  return (
    <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, height: '100%', overflow: 'auto', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{t('panel.title')}</span>
        <span style={{ fontSize: 10.5, color: COLORS.faint, border: `1px solid ${COLORS.line}`, borderRadius: 999, padding: '1px 7px' }}>
          {t('panel.readonly')}
        </span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          onClick={refresh}
          aria-label={t('panel.refresh')}
          style={{ fontSize: 11.5, color: COLORS.muted, background: 'transparent', border: `1px solid ${COLORS.line}`, borderRadius: 7, padding: '5px 10px', minHeight: 26, cursor: 'pointer' }}
        >
          {t('panel.refresh')}
        </button>
      </div>

      <div aria-live="polite" aria-busy={state.phase === 'loading'} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!session && (
          <p style={{ fontSize: 12.5, color: COLORS.muted, margin: 0 }}>{t('panel.noSession')}</p>
        )}

        {session && state.phase === 'loading' && state.snapshot === undefined && (
          <p style={{ fontSize: 12.5, color: COLORS.muted, margin: 0 }}>{t('panel.loading')}</p>
        )}

        {session && state.phase === 'error' && state.snapshot === undefined && (
          <p role="alert" style={{ fontSize: 12.5, color: COLORS.red, margin: 0 }}>{t('panel.error')}: {state.error ?? ''}</p>
        )}

        {session && state.snapshot !== undefined && state.snapshot.empty === true && (
          <p style={{ fontSize: 12.5, color: COLORS.muted, margin: 0, lineHeight: 1.6 }}>{t('panel.empty')}</p>
        )}

        {session && state.snapshot !== undefined && state.snapshot.empty !== true && (
          <MissionCardView snapshot={state.snapshot} t={t} />
        )}

        {session && state.snapshot !== undefined && state.snapshot.empty !== true && (
          <p style={{ fontSize: 11, color: COLORS.faint, margin: 0, lineHeight: 1.6 }}>{t('panel.hint')}</p>
        )}

        {session && state.team !== undefined && <TeamSection team={state.team} t={t} />}

        {state.error !== undefined && state.snapshot !== undefined && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: COLORS.amber }}>
            <span>{t('panel.staleRead')}: {state.error}</span>
            <button
              type="button"
              onClick={refresh}
              style={{ fontSize: 11, color: COLORS.amber, background: 'transparent', border: `1px solid ${COLORS.amber}`, borderRadius: 7, padding: '4px 9px', minHeight: 24, cursor: 'pointer' }}
            >
              {t('panel.retry')}
            </button>
          </div>
        )}
      </div>

      <div
        data-dsh-mission-star
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          marginTop: 'auto',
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
            border: `1px solid ${COLORS.line}`,
            borderRadius: 8,
            background: 'transparent',
            color: COLORS.accent,
            fontSize: 12,
            textDecoration: 'none',
            whiteSpace: 'nowrap',
            cursor: 'pointer',
          }}
        >
          {t('star.cta')}
        </a>
      </div>
    </div>
  )
}
