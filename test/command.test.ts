import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { createDeckCommand } from '../src/host/command'

const dirs: string[] = []

async function tempStore(): Promise<MissionStore> {
  const dir = await mkdtemp(join(tmpdir(), 'mission-deck-command-'))
  dirs.push(dir)
  return new MissionStore(dir)
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('/deck', () => {
  it('explains itself with no argument', async () => {
    const command = createDeckCommand(await tempStore())
    const result = await command.handler({ agent: { id: 's1' }, rawInput: '' })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('/deck status')
    expect(result.text).toContain('mission_start')
  })

  it('reports an empty conversation without inventing a card', async () => {
    const command = createDeckCommand(await tempStore())
    const result = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(result.text).toBe('这个会话还没有任务。')
  })

  it('renders the frozen card for a conversation with a mission', async () => {
    const store = await tempStore()
    await store.append('s1', {
      v: 1,
      at: '2026-12-18T00:00:00.000Z',
      kind: 'mission/started',
      missionId: 'm-1',
      goal: '把搜索延迟降到 200ms 内',
      acceptance: ['p95 < 200ms', '47 个测试全绿'],
    })
    const command = createDeckCommand(store)
    const result = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(result.text).toContain('把搜索延迟降到 200ms 内')
    expect(result.text).toContain('验收  0/2')
  })

  it('rejects an unknown subcommand with the usage text', async () => {
    const command = createDeckCommand(await tempStore())
    const result = await command.handler({ agent: { id: 's1' }, rawInput: 'start something' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('/deck status')
  })

  it('degrades without a session id instead of writing to a shared file', async () => {
    const command = createDeckCommand(await tempStore())
    const result = await command.handler({ rawInput: 'status' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('会话')
  })
})

describe('/deck list and export', () => {
  it('lists closed missions and exports Markdown from the same journal', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'first goal', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:02.000Z', kind: 'mission/closed', missionId: 'm-1', outcome: 'partial', summary: 'half' })
    const command = createDeckCommand(store)

    const list = await command.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(list.kind).toBe('success')
    expect(list.text).toContain('部分交付')
    expect(list.text).toContain('first goal')

    const exported = await command.handler({ agent: { id: 's1' }, rawInput: 'export' })
    expect(exported.kind).toBe('success')
    expect(exported.text).toContain('# 任务 m-1')
    expect(exported.text).toContain('部分交付')
    expect(exported.text).toContain('## 结论')
    expect(exported.text).toContain('half')
  })
})

describe('/deck plan approval', () => {
  async function withPendingPlan(store: MissionStore): Promise<void> {
    await store.append('s1', { v: 1, at: '2026-12-22T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: '把搜索延迟降到 200ms 内', acceptance: ['one'] })
    await store.append('s1', { v: 1, at: '2026-12-22T00:00:01.000Z', kind: 'mission/plan', missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }], basis: '搜索延迟', recorded: false })
  }

  it('shows the pending plan and approves it', async () => {
    const store = await tempStore()
    await withPendingPlan(store)
    const command = createDeckCommand(store)

    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.text).toContain('计划 #1')
    expect(shown.text).toContain('待批准')
    expect(shown.text).toContain('量基线')

    const approved = await command.handler({ agent: { id: 's1' }, rawInput: 'approve' })
    expect(approved.kind).toBe('success')
    expect(approved.text).toContain('已批准计划 #1')

    const again = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(again.text).toContain('已批准')
  })

  it('rejects a pending plan and lets a new one be submitted', async () => {
    const store = await tempStore()
    await withPendingPlan(store)
    const command = createDeckCommand(store)
    const rejected = await command.handler({ agent: { id: 's1' }, rawInput: 'reject 1' })
    expect(rejected.kind).toBe('success')
    expect(rejected.text).toContain('已驳回计划 #1')
    await store.append('s1', { v: 1, at: '2026-12-22T00:00:02.000Z', kind: 'mission/plan', missionId: 'm-1', planId: 2, steps: [{ id: 's1', text: '换方案' }], basis: '搜索延迟', recorded: false })
    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.text).toContain('计划 #2')
    expect(shown.text).toContain('待批准')
  })

  it('refuses approve for a plan id that is not current, and for a recorded plan', async () => {
    const store = await tempStore()
    await withPendingPlan(store)
    const command = createDeckCommand(store)
    const wrong = await command.handler({ agent: { id: 's1' }, rawInput: 'approve 9' })
    expect(wrong.kind).toBe('error')
    expect(wrong.text).toContain('当前计划是 #1')
    await store.append('s2', { v: 1, at: '2026-12-22T00:00:00.000Z', kind: 'mission/started', missionId: 'm-2', goal: 'g', acceptance: ['one'] })
    await store.append('s2', { v: 1, at: '2026-12-22T00:00:01.000Z', kind: 'mission/plan', missionId: 'm-2', planId: 1, steps: [{ id: 's1', text: 'x' }], basis: 'g', recorded: true })
    const recorded = await command.handler({ agent: { id: 's2' }, rawInput: 'approve' })
    expect(recorded.kind).toBe('error')
    expect(recorded.text).toContain('gate: off')
  })
})

describe('/deck cards and resume', () => {
  it('lists archived cards and resumes one into a fresh conversation', async () => {
    const store = await tempStore()
    const { writeCard } = await import('../src/host/archive')
    await writeCard(store, {
      id: 'm-old', goal: '上次的任务', acceptance: ['one', 'two'], outcome: 'partial', summary: 'half',
      closedAt: '2026-12-22T00:00:03.000Z', cwd: '/repo', sessionId: 's1', covered: 1, total: 2, resumedFrom: null,
    }, '# card\n')
    const command = createDeckCommand(store)

    const listed = await command.handler({ agent: { id: 's2' }, rawInput: 'cards' })
    expect(listed.kind).toBe('success')
    expect(listed.text).toContain('m-old')
    expect(listed.text).toContain('部分交付')
    expect(listed.text).toContain('上次的任务')

    const resumed = await command.handler({ agent: { id: 's2' }, rawInput: 'resume last' })
    expect(resumed.kind).toBe('success')
    expect(resumed.text).toContain('已从 m-old 续接为')
    const status = await command.handler({ agent: { id: 's2' }, rawInput: 'status' })
    expect(status.text).toContain('上次的任务')
    expect(status.text).toContain('续接')
    expect(status.text).toContain('验收  0/2')

    const second = await command.handler({ agent: { id: 's2' }, rawInput: 'resume m-old' })
    expect(second.kind).toBe('error')
    expect(second.text).toContain('进行中的任务')
  })

  it('reports an empty archive and an unknown reference', async () => {
    const store = await tempStore()
    const command = createDeckCommand(store)
    const empty = await command.handler({ agent: { id: 's2' }, rawInput: 'cards' })
    expect(empty.text).toContain('还没有归档')
    const missing = await command.handler({ agent: { id: 's2' }, rawInput: 'resume m-ghost' })
    expect(missing.kind).toBe('error')
    expect(missing.text).toContain('没有找到任务卡')
  })
})
