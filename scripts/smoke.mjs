#!/usr/bin/env node
/**
 * Smoke test for the built artifact.
 *
 * Imports `lib/index.js` (not `src/`), hands `apply()` a fake Cordis context that
 * captures exactly what the Host registers, and drives the three tools end to end. This
 * is the check that the *shipped* code works, not just the TypeScript sources.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import plugin from '../lib/index.js'

const dir = await mkdtemp(join(tmpdir(), 'mission-deck-smoke-'))
const tools = new Map()
const commands = new Map()

const ctx = {
  inject(deps, callback) {
    callback({
      tools: {
        register(tool) {
          tools.set(tool.name, tool)
          return () => tools.delete(tool.name)
        },
      },
      commands: {
        register(definition) {
          commands.set(definition.name, definition)
          return () => commands.delete(definition.name)
        },
      },
    })
  },
  effect() {},
}

plugin.apply(ctx, { dataDir: { get: () => dir }, maxAcceptance: { get: () => 12 } })

assert.deepEqual([...tools.keys()].sort(), ['mission_evidence', 'mission_start', 'mission_status'])
assert.deepEqual([...commands.keys()], ['deck'])

const sessionId = `smoke-${Date.now().toString(36)}`
const exec = { agent: { id: sessionId } }
const call = async (name, args = {}) => {
  const text = await tools.get(name).execute(args, exec)
  return { text, snapshot: JSON.parse(text) }
}

const started = await call('mission_start', {
  goal: 'smoke: 把搜索延迟降到 200ms 内',
  acceptance: ['p95 < 200ms', '47 个测试全绿'],
})
assert.equal(started.snapshot.empty, undefined)
assert.equal(started.snapshot.acceptance.length, 2)
assert.equal(started.snapshot.status, 'active')

const evidenced = await call('mission_evidence', {
  kind: 'test',
  ref: 'node --test test/search.test.mjs',
  acceptance: [1],
})
assert.equal(evidenced.snapshot.acceptance[0].covered, true)
assert.equal(evidenced.snapshot.counts.measured, 1)

const selfReport = await call('mission_evidence', {
  kind: 'note',
  ref: 'README 已更新',
  note: '我改了 README',
  acceptance: [2],
})
assert.equal(selfReport.snapshot.acceptance[1].covered, false)
assert.equal(selfReport.snapshot.acceptance[1].selfOnly, true)

const status = await call('mission_status')
assert.equal(status.snapshot.id, started.snapshot.id)

const deck = commands.get('deck')
const shown = await deck.handler({ agent: { id: sessionId }, rawInput: 'status' })
assert.equal(shown.kind, 'success')
assert.match(shown.text, /smoke: 把搜索延迟降到 200ms 内/u)
assert.match(shown.text, /验收 {2}1\/2/u)

await rm(dir, { recursive: true, force: true })
console.log('smoke ok: 3 tools + /deck registered; start → evidence → status → text card verified')
