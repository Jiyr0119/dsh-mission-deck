/**
 * The right-sidebar mission panel.
 *
 * Session scope hands the component `sessionId`, `t` (because the entry registers
 * `locale`) and the injected `snapshot` callback. The panel polls every 2.5 seconds
 * while mounted and re-reads immediately when the session changes; a failed read keeps
 * the last good card visible and shows a retry line underneath, so a transient Remote
 * mount gap never blanks the tab.
 *
 * @module @jiyr0119/dsh-mission-deck/client/panel
 */
import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { MissionCardView } from './card'
import type { SnapshotOutcome } from './remote'
import type { MissionSnapshot } from '../shared'

/** How often the panel re-reads the card while it is open. */
const POLL_MS = 2500

/** Props the slot hands to the panel. */
export interface PanelProps {
  /** Conversation this tab is bound to (session scope supplies it). */
  readonly sessionId?: string
  /** Localized strings for this plugin's namespace. */
  readonly t: (key: string) => string
  /** Injected Host read; never throws. */
  readonly snapshot: (sessionId: string) => Promise<SnapshotOutcome>
}

interface ViewState {
  readonly phase: 'idle' | 'loading' | 'ready' | 'error'
  readonly snapshot?: MissionSnapshot
  readonly error?: string
}

/**
 * Render the mission panel.
 * @param props - session id, translate seat and Host read.
 * @returns the panel.
 */
export function MissionPanel(props: PanelProps): JSX.Element {
  const { sessionId, t } = props
  const snapshotRef = useRef(props.snapshot)
  snapshotRef.current = props.snapshot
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
    const outcome = await snapshotRef.current(target)
    // Only the latest read wins: a slow read for the previous session (or an earlier
    // poll of this one) must never overwrite a newer card.
    if (!alive.current || sessionRef.current !== target || seq !== seqRef.current) return
    if (outcome.ok) setState({ phase: 'ready', snapshot: outcome.snapshot })
    else setState((previous) => previous.snapshot === undefined ? { phase: 'error', error: outcome.error } : { phase: 'ready', snapshot: previous.snapshot, error: outcome.error })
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
        <span style={{ fontSize: 10.5, color: 'var(--dsw-alias-text-tertiary, #6b7383)', border: '1px solid var(--dsw-alias-border-secondary, rgba(255,255,255,.1))', borderRadius: 999, padding: '1px 7px' }}>
          {t('panel.readonly')}
        </span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          onClick={refresh}
          aria-label={t('panel.refresh')}
          style={{ fontSize: 11.5, color: 'var(--dsw-alias-text-secondary, #98a1b2)', background: 'transparent', border: '1px solid var(--dsw-alias-border-secondary, rgba(255,255,255,.1))', borderRadius: 7, padding: '5px 10px', minHeight: 26, cursor: 'pointer' }}
        >
          {t('panel.refresh')}
        </button>
      </div>

      <div aria-live="polite" aria-busy={state.phase === 'loading'} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {!session && (
        <p style={{ fontSize: 12.5, color: 'var(--dsw-alias-text-secondary, #98a1b2)', margin: 0 }}>
          {t('panel.noSession')}
        </p>
      )}

      {session && state.phase === 'loading' && state.snapshot === undefined && (
        <p style={{ fontSize: 12.5, color: 'var(--dsw-alias-text-secondary, #98a1b2)', margin: 0 }}>{t('panel.loading')}</p>
      )}

      {session && state.phase === 'error' && state.snapshot === undefined && (
        <div style={{ fontSize: 12.5, color: 'var(--dsw-alias-state-error-primary, #f16d6d)' }}>
          <p style={{ margin: 0 }}>{t('panel.error')}：{state.error ?? ''}</p>
        </div>
      )}

      {session && state.snapshot !== undefined && state.snapshot.empty === true && (
        <p style={{ fontSize: 12.5, color: 'var(--dsw-alias-text-secondary, #98a1b2)', margin: 0, lineHeight: 1.6 }}>
          {t('panel.empty')}
        </p>
      )}

      {session && state.snapshot !== undefined && state.snapshot.empty !== true && (
        <MissionCardView snapshot={state.snapshot} t={t} />
      )}

      {session && state.snapshot !== undefined && state.snapshot.empty !== true && (
        <p style={{ fontSize: 11, color: 'var(--dsw-alias-text-tertiary, #6b7383)', margin: 0, lineHeight: 1.6 }}>
          {t('panel.hint')}
        </p>
      )}

      {state.error !== undefined && state.snapshot !== undefined && (
        <p style={{ fontSize: 11, color: 'var(--dsw-alias-state-warning-primary, #e6b450)', margin: 0 }}>
          {t('panel.staleRead')}: {state.error}
        </p>
      )}
      </div>
    </div>
  )
}
