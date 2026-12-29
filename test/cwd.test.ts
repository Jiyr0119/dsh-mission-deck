import { describe, expect, it, vi } from 'vitest'
import {
  isUsableDirectory,
  resolveAgentCwd,
  resolveSessionCwd,
  sessionDirectory,
  type CwdServices,
} from '../src/host/cwd'

/** A session-shaped object with a header cwd. */
function session(headerCwd: unknown): { header: { cwd: unknown } } {
  return { header: { cwd: headerCwd } }
}

function projectionsReturning(value: unknown): CwdServices['sessionProjections'] {
  return {
    getProjections: vi.fn((_session: unknown, keys?: readonly string[]) => {
      expect(keys).toEqual(['workingDirectory'])
      return { values: { workingDirectory: value } }
    }),
  }
}

const disposed = (): { readonly observation: Record<string | symbol, unknown>, readonly calls: () => number } => {
  const sym = (Symbol as unknown as { dispose: symbol }).dispose
  let count = 0
  return {
    observation: {
      header: { cwd: '/cold/header' },
      projections: { values: {} },
      [sym]: () => { count += 1 },
    },
    calls: () => count,
  }
}

describe('isUsableDirectory', () => {
  it('accepts only non-empty strings', () => {
    expect(isUsableDirectory('/repo')).toBe(true)
    expect(isUsableDirectory('  /repo  ')).toBe(true)
    expect(isUsableDirectory('')).toBe(false)
    expect(isUsableDirectory('   ')).toBe(false)
    expect(isUsableDirectory(null)).toBe(false)
    expect(isUsableDirectory(undefined)).toBe(false)
    expect(isUsableDirectory(42)).toBe(false)
  })
})

describe('sessionDirectory', () => {
  it('prefers the effective workingDirectory projection over the original project header', () => {
    expect(sessionDirectory(session('/original'), projectionsReturning('/worktree'))).toBe('/worktree')
  })

  it('falls back to the header when the projection is absent, null or throws', () => {
    expect(sessionDirectory(session('/repo'), undefined)).toBe('/repo')
    expect(sessionDirectory(session('/repo'), projectionsReturning(null))).toBe('/repo')
    expect(sessionDirectory(session('/repo'), {
      getProjections: () => { throw new Error('not ready') },
    })).toBe('/repo')
    expect(sessionDirectory(session('/repo'), {
      getProjections: () => ({ values: { workingDirectory: '  ' } }),
    })).toBe('/repo')
  })

  it('returns null when neither source records a directory', () => {
    expect(sessionDirectory(session(null), undefined)).toBeNull()
    expect(sessionDirectory(undefined, undefined)).toBeNull()
  })
})

describe('resolveAgentCwd', () => {
  it('resolves from the Agent Session header with no services at all (late-mounted services)', async () => {
    // The plugin used to capture workingDirectory/sessions/agents during apply();
    // when they mounted later, this returned null and callers fell back to the DSH
    // profile directory. The Agent itself must be enough.
    const agent = { id: 's-1', session: session('/Users/me/repo') }
    await expect(resolveAgentCwd(agent, {})).resolves.toBe('/Users/me/repo')
  })

  it('prefers the Agent Session projection when the working directory moved', async () => {
    const ensure = vi.fn(async () => '/ensured')
    const agent = { id: 's-1', session: session('/original') }
    const services: CwdServices = {
      workingDirectory: { ensure },
      sessionProjections: projectionsReturning('/worktree'),
    }
    await expect(resolveAgentCwd(agent, services)).resolves.toBe('/worktree')
    expect(ensure).not.toHaveBeenCalled()
  })

  it('uses workingDirectory.ensure only when neither the projection nor header knows the directory', async () => {
    const ensure = vi.fn(async () => '/ensured')
    const agent = { id: 's-1', session: { header: { cwd: null } } }
    await expect(resolveAgentCwd(agent, { workingDirectory: { ensure } })).resolves.toBe('/ensured')
    expect(ensure).toHaveBeenCalledWith(agent)
  })

  it('returns null when the Agent has no directory and no other source knows it', async () => {
    expect(await resolveAgentCwd({ id: 's-1' }, {})).toBeNull()
    expect(await resolveAgentCwd(undefined, {})).toBeNull()
    expect(await resolveAgentCwd({ id: 's-1' }, {
      workingDirectory: { ensure: async () => { throw new Error('missing') } },
    })).toBeNull()
  })

  it('falls back to the Session lookup by Agent id without recursing through agents.get', async () => {
    const ensure = vi.fn(async () => { throw new Error('unavailable') })
    const agentsGet = vi.fn(() => {
      throw new Error('must not be consulted for the same agent again')
    })
    const services: CwdServices = {
      workingDirectory: { ensure },
      agents: { get: agentsGet },
      sessionQuery: {
        observeSession: async () => ({ header: { cwd: '/cold/repo' }, projections: { values: {} } }),
      },
    }
    await expect(resolveAgentCwd({ id: 's-1' }, services)).resolves.toBe('/cold/repo')
    expect(ensure).toHaveBeenCalledTimes(1)
    expect(agentsGet).not.toHaveBeenCalled()
  })
})

describe('resolveSessionCwd', () => {
  it('reads the live Agent Session directory first', async () => {
    const ensure = vi.fn(async () => '/ensured')
    const services: CwdServices = {
      agents: { get: async () => ({ session: session('/repo') }) },
      workingDirectory: { ensure, get: () => '/profile' },
    }
    await expect(resolveSessionCwd('s-1', services)).resolves.toBe('/repo')
    expect(ensure).not.toHaveBeenCalled()
  })

  it('reads a live Session header before the deployment default returned by workingDirectory.get', async () => {
    const get = vi.fn(() => '/Users/me/.dsh/profiles/desktop')
    const services: CwdServices = {
      sessions: { get: () => session('/repo') },
      workingDirectory: { get },
    }
    await expect(resolveSessionCwd('s-1', services)).resolves.toBe('/repo')
    expect(get).not.toHaveBeenCalled()
  })

  it('uses workingDirectory.get only for a Session with no recorded project directory', async () => {
    const services: CwdServices = {
      sessions: { get: () => session(null) },
      workingDirectory: { get: () => '/deployment/default' },
    }
    await expect(resolveSessionCwd('s-1', services)).resolves.toBe('/deployment/default')
  })

  it('falls back to agents.get when no live Session is registered', async () => {
    const services: CwdServices = {
      agents: { get: async () => ({ session: session('/repo/from-agent') }) },
      sessions: { get: () => undefined },
    }
    await expect(resolveSessionCwd('s-1', services)).resolves.toBe('/repo/from-agent')
  })

  it('reads a cold Session through sessionQuery with all projections and disposes the observation', async () => {
    const sym = (Symbol as unknown as { dispose: symbol }).dispose
    let disposedCount = 0
    const observeSession = vi.fn(async (_id: string, options?: { projectionMode?: string }) => {
      expect(options?.projectionMode).toBe('all')
      return {
        header: { cwd: '/cold/header' },
        projections: { values: { workingDirectory: '/cold/projection' } },
        [sym]: () => { disposedCount += 1 },
      }
    })
    const services: CwdServices = {
      sessionQuery: { observeSession } as unknown as CwdServices['sessionQuery'],
    }
    await expect(resolveSessionCwd('cold-1', services)).resolves.toBe('/cold/projection')
    expect(observeSession).toHaveBeenCalledTimes(1)
    expect(disposedCount).toBe(1)
  })

  it('uses a cold observation header when the projection has no recorded directory', async () => {
    const { observation, calls } = disposed()
    const observeSession = vi.fn(async () => observation)
    const services: CwdServices = {
      sessionQuery: { observeSession } as unknown as CwdServices['sessionQuery'],
    }
    await expect(resolveSessionCwd('cold-1', services)).resolves.toBe('/cold/header')
    expect(calls()).toBe(1)
  })

  it('degrades to null when every source fails and still disposes a rejected observation', async () => {
    const observeSession = vi.fn(async () => { throw new Error('not persisted') })
    const services: CwdServices = {
      agents: { get: () => { throw new Error('no agents') } },
      sessions: { get: () => { throw new Error('no sessions') } },
      workingDirectory: { ensure: async () => { throw new Error('no wd') }, get: () => { throw new Error('no wd') } },
      sessionQuery: { observeSession },
    }
    await expect(resolveSessionCwd('s-1', services)).resolves.toBeNull()
    expect(await resolveSessionCwd('', services)).toBeNull()
    expect(observeSession).toHaveBeenCalledTimes(1)
  })
})
