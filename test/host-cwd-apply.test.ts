import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import plugin, { Config } from '../src/index'

/**
 * Regression: working-directory services may mount after this plugin's apply().
 * Capturing them at apply time left the mission tools on the Host process cwd (the
 * DSH profile directory in Desktop), so relative file evidence resolved against the
 * wrong directory and measured evidence could not bind to the project's HEAD.
 */
describe('lazy working-directory resolution through apply()', () => {
  it('resolves file evidence against a sessions service mounted after apply()', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mission-deck-cwd-'))
    await writeFile(join(dir, 'note.txt'), 'fixture\n')
    try {
      const tools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<string> }>()
      const ctx = new Context()
      ctx.provide('tools', {
        register(tool: { name: string } & { execute: (args: unknown, exec: unknown) => Promise<string> }) {
          tools.set(tool.name, tool)
          return () => tools.delete(tool.name)
        },
      })
      ctx.provide('commands', { register: () => () => {} })
      ctx.provide('systemPrompt', { section: () => () => {} })

      plugin.apply(ctx, Config({ dataDir: join(dir, 'journal') }))
      await new Promise((resolve) => setTimeout(resolve, 50))

      const sessionId = 'session-lazy-cwd'
      // Mounted only AFTER apply(): the plugin must read it at call time.
      ctx.provide('sessions', {
        get(id: string) {
          return id === sessionId ? { header: { cwd: dir } } : undefined
        },
      })
      await new Promise((resolve) => setTimeout(resolve, 20))

      const exec = { agent: { id: sessionId } }
      const start = await tools.get('mission_start')!.execute({ goal: '验证延迟挂载的工作目录', acceptance: ['note.txt 存在'] }, exec)
      expect(start).toContain('m-')

      const text = await tools.get('mission_evidence')!.execute({ kind: 'file', ref: 'note.txt' }, exec)
      const snapshot = JSON.parse(text) as {
        evidence: { kind: string; ref: string; acceptance?: number[] }[]
        counts: { evidence: number }
      }
      expect(snapshot.evidence[0]).toMatchObject({ kind: 'file', ref: 'note.txt' })
      expect(snapshot.counts.evidence).toBe(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('resolves from the Agent Session header when no cwd service ever mounts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mission-deck-cwd-agent-'))
    await writeFile(join(dir, 'note.txt'), 'fixture\n')
    try {
      const tools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<string> }>()
      const ctx = new Context()
      ctx.provide('tools', {
        register(tool: { name: string } & { execute: (args: unknown, exec: unknown) => Promise<string> }) {
          tools.set(tool.name, tool)
          return () => tools.delete(tool.name)
        },
      })
      ctx.provide('commands', { register: () => () => {} })
      ctx.provide('systemPrompt', { section: () => () => {} })

      plugin.apply(ctx, Config({ dataDir: join(dir, 'journal') }))
      await new Promise((resolve) => setTimeout(resolve, 50))

      // No sessions/agents/workingDirectory/sessionProjections/sessionQuery services:
      // the live Agent object itself carries the Session header cwd.
      const exec = { agent: { id: 'session-agent-only', session: { header: { cwd: dir } } } }
      await tools.get('mission_start')!.execute({ goal: '验证 Agent Session header 解析目录', acceptance: ['note.txt 存在'] }, exec)
      const text = await tools.get('mission_evidence')!.execute({ kind: 'file', ref: 'note.txt' }, exec)
      const snapshot = JSON.parse(text) as { evidence: { ref: string }[] }
      expect(snapshot.evidence[0]?.ref).toBe('note.txt')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
