#!/usr/bin/env node
/**
 * Smoke test for the built artifact.
 *
 * Imports `lib/index.js` (not `src/`), hands `apply()` a fake Cordis context that
 * captures exactly what the Host registers, and drives the tools, the command and the
 * system-prompt section end to end. This is the check that the *shipped* code works,
 * not just the TypeScript sources.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Context } from '@deepseek-ai/cordis'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import plugin, { Config } from '../lib/index.js'

const dir = await mkdtemp(join(tmpdir(), 'mission-deck-smoke-'))
const tools = new Map()
const commands = new Map()
const sections = new Map()

const ctx = new Context()
ctx.provide('tools', {
  register(tool) {
    tools.set(tool.name, tool)
    return () => tools.delete(tool.name)
  },
})
ctx.provide('commands', {
  register(definition) {
    commands.set(definition.name, definition)
    return () => commands.delete(definition.name)
  },
})
ctx.provide('systemPrompt', {
  section(definition) {
    sections.set(definition.name, definition)
    return () => sections.delete(definition.name)
  },
})
let reviewerSeq = 0
const usedReviewerNames = new Set()
ctx.provide('subagents', {
  async startActivation(spec) {
    // DSH child names must be unique within one parent conversation. A fixed name
    // would make the second review round fail; the plugin must let the runtime pick.
    const name = spec?.name
    if (typeof name === 'string' && name !== '') {
      if (usedReviewerNames.has(name)) {
        const error = new Error('duplicate agent name')
        error.code = 'DUPLICATE_AGENT_NAME'
        throw error
      }
      usedReviewerNames.add(name)
    }
    reviewerSeq += 1
    return { childId: `smoke-reviewer-${reviewerSeq}` }
  },
})

plugin.apply(ctx, Config({ dataDir: dir, maxAcceptance: 12 }))
// ctx.inject callbacks run asynchronously once the provided services are visible
await new Promise((resolve) => setTimeout(resolve, 50))

assert.deepEqual(
  [...tools.keys()].sort(),
  ['mission_close', 'mission_evidence', 'mission_plan', 'mission_review', 'mission_start', 'mission_status', 'mission_verdict'],
)
assert.deepEqual([...commands.keys()], ['deck'])
assert.equal(sections.has('mission-deck:usage'), true)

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

// delivered is refused until every criterion has measured evidence
await assert.rejects(() => call('mission_close', { outcome: 'delivered' }), /acceptance 1, 2/u)

const planned = await call('mission_plan', {
  steps: [{ id: 's1', text: 'measure' }, { id: 's2', text: 'fix' }],
  basis: '把搜索延迟降到 200ms 内',
})
assert.equal(planned.snapshot.plan.planId, 1)
assert.equal(planned.snapshot.plan.status, 'recorded')

const first = await call('mission_evidence', {
  kind: 'test',
  ref: 'node --test test/search.test.mjs',
  acceptance: [1],
})
assert.equal(first.snapshot.acceptance[0].covered, true)

const selfReport = await call('mission_evidence', {
  kind: 'note',
  ref: 'README 已更新',
  note: '我改了 README',
  acceptance: [2],
})
assert.equal(selfReport.snapshot.acceptance[1].covered, false)
assert.equal(selfReport.snapshot.acceptance[1].selfOnly, true)

await assert.rejects(() => call('mission_close', { outcome: 'delivered' }), /acceptance 2/u)

await call('mission_evidence', { kind: 'file', ref: 'README.md', acceptance: [2] })

// two review rounds: the first reviewer objects, a second reviewer passes, and the
// superseded reviewer can no longer record a verdict
const reviewed = await call('mission_review')
assert.equal(reviewed.snapshot.review.status, 'requested')
assert.equal(reviewed.snapshot.review.reviewer, 'smoke-reviewer-1')
const objectionText = await tools.get('mission_verdict').execute(
  { verdict: 'object', basis: '把搜索延迟降到 200ms 内', reason: 'smoke objection', fix: 'smoke fix' },
  { agent: { id: 'smoke-reviewer-1' } },
)
assert.equal(JSON.parse(objectionText).verdict, 'object')
const afterObjection = await call('mission_status')
assert.equal(afterObjection.snapshot.review.status, 'objected')
const secondReview = await call('mission_review')
assert.equal(secondReview.snapshot.review.status, 'requested')
assert.equal(secondReview.snapshot.review.reviewer, 'smoke-reviewer-2')
await assert.rejects(
  () => tools.get('mission_verdict').execute(
    { verdict: 'pass', basis: '把搜索延迟降到 200ms 内' },
    { agent: { id: 'smoke-reviewer-1' } },
  ),
  /NO_REVIEW_REQUEST/u,
)
const verdictText = await tools.get('mission_verdict').execute(
  { verdict: 'pass', basis: '把搜索延迟降到 200ms 内' },
  { agent: { id: 'smoke-reviewer-2' } },
)
assert.equal(JSON.parse(verdictText).ok, true)
const afterReview = await call('mission_status')
assert.equal(afterReview.snapshot.review.status, 'passed')
assert.equal(afterReview.snapshot.review.fresh, true)

const closed = await call('mission_close', { outcome: 'delivered', summary: '验收全绿' })
assert.equal(closed.snapshot.closed, true)
assert.equal(closed.snapshot.outcome, 'delivered')
assert.equal(closed.snapshot.summary, '验收全绿')

const next = await call('mission_start', {
  goal: 'smoke: 下一件事',
  acceptance: ['一项'],
})
assert.notEqual(next.snapshot.id, closed.snapshot.id)
assert.deepEqual(next.snapshot.history.map((item) => item.id), [closed.snapshot.id])
assert.equal(next.snapshot.history[0].outcome, 'delivered')

const status = await call('mission_status')
assert.equal(status.snapshot.id, next.snapshot.id)

const deck = commands.get('deck')
const shown = await deck.handler({ agent: { id: sessionId }, rawInput: 'status' })
assert.equal(shown.kind, 'success')
assert.match(shown.text, /验收 {2}0\/1/u)

const list = await deck.handler({ agent: { id: sessionId }, rawInput: 'list' })
assert.match(list.text, /已交付/u)
assert.match(list.text, /smoke: 把搜索延迟降到 200ms 内/u)

const exported = await deck.handler({ agent: { id: sessionId }, rawInput: 'export' })
assert.match(exported.text, /^# 任务 /u)
assert.match(exported.text, /## 验收/u)

const archived = await deck.handler({ agent: { id: sessionId }, rawInput: 'cards' })
assert.match(archived.text, /已交付/u)

// close the second mission, then resume the newest card into the same conversation
await call('mission_close', { outcome: 'abandoned', summary: 'smoke done' })
const resumedText = await deck.handler({ agent: { id: sessionId }, rawInput: 'resume last' })
assert.match(resumedText.text, /续接为/u)
const resumed = await call('mission_status')
assert.equal(resumed.snapshot.evidence.length, 0)
assert.equal(typeof resumed.snapshot.resumedFrom, 'string')

// the panel channel: built service answers the same snapshot as the tools
const service = ctx.get('jiyr0119MissionDeck')
assert.equal(typeof service?.snapshot, 'function')
assert.equal(service?.typertRemote?.namespace, 'jiyr0119MissionDeck')
assert.deepEqual(remoteMethods(service).map((marker) => marker.method).sort(), ['snapshot', 'team'])
const fromService = JSON.parse(await service.snapshot(sessionId, new AbortController().signal))
assert.equal(fromService.id, resumed.snapshot.id)

// the adapter channel: shape is stable and every adapter degrades to null
const team = JSON.parse(await service.team(sessionId, new AbortController().signal))
assert.equal(team.v, 1)
assert.equal(typeof team.readAt, 'string')
for (const key of ['swarm', 'tower', 'context']) assert.ok(key in team)

await rm(dir, { recursive: true, force: true })
console.log('smoke ok: 7 tools + /deck (status/list/export/cards/resume) + archive + review verdict + snapshot/team services verified')
