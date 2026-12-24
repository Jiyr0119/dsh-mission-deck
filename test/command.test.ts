import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeCard } from '../src/host/archive'
import { createDeckCommand } from '../src/host/command'
import { MissionStore, type JournalRead } from '../src/host/store'
import { createTools, headOf, type MissionTool } from '../src/host/tools'

/** Arguments every `snapshotOf` call in this file was made with. */
const snapshotCalls = vi.hoisted(() => [] as unknown[][])
/** Arguments every `summaryOf` call in this file was made with. */
const summaryCalls = vi.hoisted(() => [] as unknown[][])

// Wrap the real projections so the close-policy and list tests can inspect what the
// command asks of them without changing any behaviour.
vi.mock('../src/host/mission', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/host/mission')>()
  return {
    ...actual,
    snapshotOf: (...args: unknown[]) => {
      snapshotCalls.push(args)
      return actual.snapshotOf(...(args as Parameters<typeof actual.snapshotOf>))
    },
    summaryOf: (...args: unknown[]) => {
      summaryCalls.push(args)
      return actual.summaryOf(...(args as Parameters<typeof actual.summaryOf>))
    },
  }
})

const dirs: string[] = []

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

async function tempStore(): Promise<MissionStore> {
  return new MissionStore(await tempDir('mission-deck-command-'))
}

/** Run one git command in `cwd` and return trimmed stdout. */
function git(cwd: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout: 5000, encoding: 'utf8' }, (error, stdout) => {
      if (error !== null) {
        reject(error)
        return
      }
      resolve(stdout.trim())
    })
  })
}

/** A fresh git repository with one commit; `head` is its full HEAD sha. */
async function tempRepo(): Promise<{ dir: string; head: string }> {
  const dir = await tempDir('mission-deck-command-repo-')
  await git(dir, ['init', '-q'])
  await git(dir, ['config', 'user.email', 'mission-deck@example.test'])
  await git(dir, ['config', 'user.name', 'Mission Deck Test'])
  await git(dir, ['config', 'commit.gpgsign', 'false'])
  await writeFile(join(dir, 'note.txt'), 'one\n')
  await git(dir, ['add', 'note.txt'])
  await git(dir, ['commit', '-q', '-m', 'one'])
  return { dir, head: await git(dir, ['rev-parse', 'HEAD']) }
}

/** Store whose read yields once, widening any read-modify-append race. */
class SlowReadStore extends MissionStore {
  override async read(sessionId: string): Promise<JournalRead> {
    const result = await super.read(sessionId)
    await new Promise<void>((resolve) => setTimeout(resolve, 25))
    return result
  }
}

/** A session with one open mission and a plan #1 (#1 steps: 量基线 / 改索引). */
async function withPlan(store: MissionStore, recorded = true): Promise<void> {
  await store.append('s1', { v: 1, at: '2026-12-22T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: '把搜索延迟降到 200ms 内', acceptance: ['one'] })
  await store.append('s1', { v: 1, at: '2026-12-22T00:00:01.000Z', kind: 'mission/plan', missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }], basis: '搜索延迟', recorded })
}

/** Look up one tool by name, failing loudly when the set changed. */
function toolNamed(tools: readonly MissionTool[], name: string): MissionTool {
  const found = tools.find((candidate) => candidate.name === name)
  if (found === undefined) throw new Error(`missing tool ${name}`)
  return found
}

/** The mission snapshot the tools see for one conversation, parsed from mission_status. */
async function missionSnapshot(store: MissionStore, sessionId: string): Promise<Record<string, unknown>> {
  const tools = createTools(store, {}, { head: async () => null, cwd: async () => null })
  const raw = await toolNamed(tools, 'mission_status').execute({}, { agent: { id: sessionId } })
  return JSON.parse(raw) as Record<string, unknown>
}

afterEach(async () => {
  snapshotCalls.length = 0
  summaryCalls.length = 0
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('/deck', () => {
  it('explains itself with no argument', async () => {
    const command = createDeckCommand(await tempStore())
    const result = await command.handler({ agent: { id: 's1' }, rawInput: '' })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('/deck status')
    expect(result.text).toContain('/deck plan')
    expect(result.text).toContain('/deck resume')
    expect(result.text).toContain('mission_start')
  })

  it('no longer advertises plan approval in help, hint or description', async () => {
    const command = createDeckCommand(await tempStore())
    const help = await command.handler({ agent: { id: 's1' }, rawInput: 'help' })
    expect(help.kind).toBe('success')
    for (const text of [help.text, command.input.hint, command.description]) {
      expect(text).not.toContain('approve')
      expect(text).not.toContain('reject')
      expect(text).not.toContain('门禁')
      expect(text).not.toContain('gate')
    }
    expect(command.input.hint).toContain('status')
    expect(command.input.hint).toContain('resume')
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

describe('/deck plan (read-only)', () => {
  it('shows a recorded plan with its steps and basis', async () => {
    const store = await tempStore()
    await withPlan(store)
    const command = createDeckCommand(store)

    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.kind).toBe('success')
    expect(shown.text).toContain('计划 #1 · 已记录')
    expect(shown.text).toContain('依据  搜索延迟')
    expect(shown.text).toContain('s1. 量基线')
    expect(shown.text).toContain('s2. 改索引')
    expect(shown.text).not.toContain('/deck approve')
    expect(shown.text).not.toContain('/deck reject')
  })

  it('still reads a legacy pending plan without offering approval', async () => {
    const store = await tempStore()
    await withPlan(store, false)
    const command = createDeckCommand(store)

    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.kind).toBe('success')
    expect(shown.text).toContain('计划 #1 · 待批准')
    expect(shown.text).toContain('s1. 量基线')
    expect(shown.text).not.toContain('/deck approve')
    expect(shown.text).not.toContain('/deck reject')
  })

  it('explains a mission without a plan and a conversation without a mission', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-22T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: 'g', acceptance: ['one'] })
    const command = createDeckCommand(store)
    const noPlan = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(noPlan.kind).toBe('success')
    expect(noPlan.text).toContain('还没有提交计划')

    const empty = createDeckCommand(await tempStore())
    const noMission = await empty.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(noMission.kind).toBe('error')
    expect(noMission.text).toContain('没有进行中的任务')
  })
})

describe('/deck removed approval commands', () => {
  it.each(['approve', 'approve 1', 'reject', 'reject 1'])('treats "%s" as an unknown subcommand with usage', async (rawInput) => {
    const store = await tempStore()
    await withPlan(store)
    const command = createDeckCommand(store)

    const result = await command.handler({ agent: { id: 's1' }, rawInput })
    expect(result.kind).toBe('error')
    expect(result.text).toContain(`未知子命令：${rawInput}`)
    // The error carries the full usage, which no longer has an approve/reject row.
    expect(result.text).toContain('/deck status')
    expect(result.text).toContain('/deck plan')
    expect(result.text).toContain('/deck resume')
    expect(result.text).not.toContain('/deck approve')
    expect(result.text).not.toContain('/deck reject')

    // Nothing was decided or written: the plan stays a recorded record.
    const { events } = await store.read('s1')
    expect(events.some((event) => event.kind === 'mission/plan-approved' || event.kind === 'mission/plan-rejected')).toBe(false)
    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.text).toContain('已记录')
  })

  it('does not decide a legacy pending plan either', async () => {
    const store = await tempStore()
    await withPlan(store, false)
    const command = createDeckCommand(store)

    const result = await command.handler({ agent: { id: 's1' }, rawInput: 'approve 1' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('未知子命令：approve 1')

    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.text).toContain('待批准')
    const { events } = await store.read('s1')
    expect(events.some((event) => event.kind === 'mission/plan-approved' || event.kind === 'mission/plan-rejected')).toBe(false)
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
    // An old close event without frozen counts falls back to the live calculation.
    expect(list.text).toContain('m-1  部分交付  0/1  first goal')

    const exported = await command.handler({ agent: { id: 's1' }, rawInput: 'export' })
    expect(exported.kind).toBe('success')
    expect(exported.text).toContain('# 任务 m-1')
    expect(exported.text).toContain('部分交付')
    expect(exported.text).toContain('## 结论')
    expect(exported.text).toContain('half')
  })
})

describe('/deck list close-time coverage', () => {
  it('keeps the close-time covered/total after HEAD moves and computes every row with summaryOf', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: '冻结口径', acceptance: ['one', 'two'] })
    await store.append('s1', {
      v: 1,
      at: '2026-12-18T00:00:01.000Z',
      kind: 'mission/evidence',
      missionId: 'm-1',
      evidence: { kind: 'test', ref: 'run_full', tip: 'aaaaaaaa', acceptance: [1, 2] },
    })
    // At close time both criteria were covered; the close event freezes 2/2.
    await store.append('s1', {
      v: 1,
      at: '2026-12-18T00:00:02.000Z',
      kind: 'mission/closed',
      missionId: 'm-1',
      outcome: 'delivered',
      summary: 'done',
      covered: 2,
      total: 2,
    })
    let head = 'aaaaaaaa'
    const command = createDeckCommand(store, { head: async () => head })

    const before = await command.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(before.kind).toBe('success')
    expect(before.text).toContain('m-1  已交付  2/2  冻结口径')
    // list reads one summary per mission and never projects a snapshot.
    expect(snapshotCalls).toHaveLength(0)
    expect(summaryCalls).toHaveLength(1)
    expect(summaryCalls[0]?.[1]).toBe('aaaaaaaa')

    // A new commit moves HEAD: live coverage would now be 0/2, but the list keeps 2/2.
    head = 'bbbbbbbb'
    const after = await command.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(after.kind).toBe('success')
    expect(after.text).toContain('m-1  已交付  2/2  冻结口径')
    expect(snapshotCalls).toHaveLength(0)
    expect(summaryCalls).toHaveLength(2)
    expect(summaryCalls[1]?.[1]).toBe('bbbbbbbb')

    // Sanity: `/deck status` recomputes live coverage against the moved HEAD (0/2),
    // which is exactly what the list no longer does for a closed mission.
    const live = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(live.kind).toBe('success')
    expect(live.text).toContain('验收  0/2')
  })

  it('falls back to the live computation for old close events without frozen counts', async () => {
    const store = await tempStore()
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: '旧日志', acceptance: ['one', 'two'] })
    await store.append('s1', {
      v: 1,
      at: '2026-12-18T00:00:01.000Z',
      kind: 'mission/evidence',
      missionId: 'm-1',
      evidence: { kind: 'test', ref: 'run_one', tip: 'aaaaaaaa', acceptance: [1] },
    })
    await store.append('s1', { v: 1, at: '2026-12-18T00:00:02.000Z', kind: 'mission/closed', missionId: 'm-1', outcome: 'partial', summary: 'half' })

    const moved = createDeckCommand(store, { head: async () => 'bbbbbbbb' })
    const stale = await moved.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(stale.kind).toBe('success')
    expect(stale.text).toContain('m-1  部分交付  0/2  旧日志')

    // Against the matching HEAD the same fallback computes 1/2 instead.
    const matching = createDeckCommand(store, { head: async () => 'aaaaaaaa' })
    const fresh = await matching.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(fresh.kind).toBe('success')
    expect(fresh.text).toContain('m-1  部分交付  1/2  旧日志')
  })
})

describe('/deck cards and resume', () => {
  it('lists archived cards and resumes one into a fresh conversation', async () => {
    const store = await tempStore()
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
    // An old card without a plan restores no plan and writes only the start event.
    expect((await store.read('s2')).events.map((event) => event.kind)).toEqual(['mission/started'])
    expect(resumed.text).not.toContain('计划')

    const status = await command.handler({ agent: { id: 's2' }, rawInput: 'status' })
    expect(status.text).toContain('上次的任务')
    expect(status.text).toContain('续接')
    expect(status.text).toContain('验收  0/2')

    const plan = await command.handler({ agent: { id: 's2' }, rawInput: 'plan' })
    expect(plan.kind).toBe('success')
    expect(plan.text).toContain('还没有提交计划')

    const second = await command.handler({ agent: { id: 's2' }, rawInput: 'resume m-old' })
    expect(second.kind).toBe('error')
    expect(second.text).toContain('进行中的任务')
  })

  it('resumes the archived plan as a recorded plan while evidence starts empty', async () => {
    const store = await tempStore()
    await writeCard(store, {
      id: 'm-plan', goal: '带着计划续接', acceptance: ['alpha', 'beta'], outcome: 'partial', summary: 'half',
      closedAt: '2026-12-22T00:00:03.000Z', cwd: '/repo', sessionId: 's1', covered: 1, total: 2, resumedFrom: null,
      plan: { steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }], basis: '带着计划续接' },
    }, '# card\n')
    const command = createDeckCommand(store, { head: async () => null })

    const resumed = await command.handler({ agent: { id: 's2' }, rawInput: 'resume last' })
    expect(resumed.kind).toBe('success')
    expect(resumed.text).toContain('已从 m-plan 续接为')
    expect(resumed.text).toContain('计划 2 步已带入')

    // Journal order: the start event, then one recorded plan for the new mission.
    const { events } = await store.read('s2')
    expect(events.map((event) => event.kind)).toEqual(['mission/started', 'mission/plan'])
    const started = events[0]!
    expect(started).toMatchObject({ goal: '带着计划续接', acceptance: ['alpha', 'beta'], resumedFrom: 'm-plan' })
    expect(events[1]).toMatchObject({
      missionId: started.missionId,
      planId: 1,
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
      basis: '带着计划续接',
      recorded: true,
    })

    // `/deck plan` shows the restored steps and basis.
    const shown = await command.handler({ agent: { id: 's2' }, rawInput: 'plan' })
    expect(shown.kind).toBe('success')
    expect(shown.text).toContain('计划 #1 · 已记录')
    expect(shown.text).toContain('依据  带着计划续接')
    expect(shown.text).toContain('s1. 量基线')
    expect(shown.text).toContain('s2. 改索引')

    // The mission snapshot sees the plan, 0/2 acceptance and zero evidence.
    const snapshot = await missionSnapshot(store, 's2')
    expect(snapshot.resumedFrom).toBe('m-plan')
    expect(snapshot.plan).toMatchObject({
      planId: 1,
      status: 'recorded',
      basis: '带着计划续接',
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
    })
    expect(snapshot.acceptance).toHaveLength(2)
    expect((snapshot.acceptance as { covered: boolean }[]).every((item) => !item.covered)).toBe(true)
    expect(snapshot.evidence).toEqual([])
    expect(snapshot.counts).toMatchObject({ evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 })

    // `/deck status` shows the plan line and 0/2.
    const status = await command.handler({ agent: { id: 's2' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    expect(status.text).toContain('验收  0/2')
    expect(status.text).toContain('计划  #1 · 已记录 · 2 步')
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

  it('refuses an archived card with no criteria or more criteria than this profile allows', async () => {
    const store = await tempStore()
    await writeCard(store, {
      id: 'm-empty', goal: '坏卡', acceptance: [], outcome: 'partial', summary: null,
      closedAt: '2026-12-22T00:00:01.000Z', cwd: null, sessionId: 's1', covered: 0, total: 0, resumedFrom: null,
    }, '# card\n')
    const command = createDeckCommand(store)
    const empty = await command.handler({ agent: { id: 's2' }, rawInput: 'resume m-empty' })
    expect(empty.kind).toBe('error')
    expect(empty.text).toContain('没有验收标准')

    await writeCard(store, {
      id: 'm-too-many', goal: '大卡', acceptance: ['a', 'b'], outcome: 'partial', summary: null,
      closedAt: '2026-12-22T00:00:02.000Z', cwd: null, sessionId: 's1', covered: 1, total: 2, resumedFrom: null,
    }, '# card\n')
    const limited = createDeckCommand(store, { maxAcceptance: () => 1 })
    const tooMany = await limited.handler({ agent: { id: 's3' }, rawInput: 'resume m-too-many' })
    expect(tooMany.kind).toBe('error')
    expect(tooMany.text).toContain('最多允许 1 条')
    expect((await store.read('s3')).events).toHaveLength(0)
  })

  it('resume last prefers the card archived from the session cwd over a newer card elsewhere', async () => {
    const store = await tempStore()
    const dirA = await tempDir('mission-deck-command-a-')
    const dirB = await tempDir('mission-deck-command-b-')
    // m-a is archived first, so m-b is newer and would win a plain "last" lookup.
    await writeCard(store, {
      id: 'm-a', goal: 'A 目录的任务', acceptance: ['a1', 'a2'], outcome: 'delivered', summary: 'A done',
      closedAt: '2026-12-22T00:00:01.000Z', cwd: dirA, sessionId: 's-a', covered: 2, total: 2, resumedFrom: null,
    }, '# A\n')
    await writeCard(store, {
      id: 'm-b', goal: 'B 目录的任务', acceptance: ['b1'], outcome: 'partial', summary: 'B half',
      closedAt: '2026-12-22T00:00:05.000Z', cwd: dirB, sessionId: 's-b', covered: 0, total: 1, resumedFrom: null,
    }, '# B\n')

    const command = createDeckCommand(store, { cwdOf: () => dirA })
    const resumed = await command.handler({ agent: { id: 's-target' }, rawInput: 'resume last' })
    expect(resumed.kind).toBe('success')
    expect(resumed.text).toContain('已从 m-a 续接为')
    expect(resumed.text).toContain('A 目录的任务')
    expect(resumed.text).toContain('验收 2 条已冻结')

    const status = await command.handler({ agent: { id: 's-target' }, rawInput: 'status' })
    expect(status.text).toContain('A 目录的任务')
    expect(status.text).toContain('续接')
    expect(status.text).toContain('m-a')
  })
})

describe('/deck session working directory', () => {
  it('judges evidence against the session cwd HEAD, not the Host process cwd', async () => {
    const store = await tempStore()
    const repo = await tempRepo()
    // Premise: the Host process cwd is a different repository (or none), so its HEAD can
    // never match the fresh commit in the session's temp repo.
    expect(await headOf(process.cwd())).not.toBe(repo.head)

    const tools = createTools(store, {}, { cwd: async () => repo.dir })
    const exec = { agent: { id: 's-cwd' } }
    await toolNamed(tools, 'mission_start').execute({ goal: '把 cwd 判定做对', acceptance: ['one', 'two'] }, exec)
    // Real git: the tip is verified in the session cwd and recorded as its HEAD sha.
    await toolNamed(tools, 'mission_evidence').execute({ kind: 'test', ref: 'run_cwd', tip: repo.head, acceptance: [1] }, exec)

    const command = createDeckCommand(store, { cwdOf: () => repo.dir })

    const fresh = await command.handler({ agent: { id: 's-cwd' }, rawInput: 'status' })
    expect(fresh.kind).toBe('success')
    expect(fresh.text).toContain('验收  1/2')
    expect(fresh.text).toContain('[run_cwd]')
    expect(fresh.text).not.toContain('[stale]')

    // list and export resolve HEAD from the same cwd.
    const listed = await command.handler({ agent: { id: 's-cwd' }, rawInput: 'list' })
    expect(listed.text).toContain('1/2')
    expect(listed.text).toContain('进行中')
    const exported = await command.handler({ agent: { id: 's-cwd' }, rawInput: 'export' })
    expect(exported.text).toContain('✅')
    expect(exported.text).toContain('run_cwd')

    // A new commit in the session repo moves HEAD: the same evidence goes stale.
    await writeFile(join(repo.dir, 'note.txt'), 'two\n')
    await git(repo.dir, ['add', 'note.txt'])
    await git(repo.dir, ['commit', '-q', '-m', 'two'])
    const moved = await command.handler({ agent: { id: 's-cwd' }, rawInput: 'status' })
    expect(moved.text).toContain('验收  0/2')
    expect(moved.text).toContain('[stale]')
    expect(moved.text).not.toContain('[run_cwd]')

    const movedList = await command.handler({ agent: { id: 's-cwd' }, rawInput: 'list' })
    expect(movedList.text).toContain('0/2')
  })

  it('awaits an async cwdOf for HEAD, findCard and the invocation agent', async () => {
    const store = await tempStore()
    const repo = await tempRepo()
    const elsewhere = await tempDir('mission-deck-command-elsewhere-')
    const seen: { sessionId: string; agent: unknown }[] = []
    const tools = createTools(store, {}, { cwd: async () => repo.dir })
    const exec = { agent: { id: 's-async' } }
    await toolNamed(tools, 'mission_start').execute({ goal: '异步 cwd', acceptance: ['one', 'two'] }, exec)
    await toolNamed(tools, 'mission_evidence').execute({ kind: 'test', ref: 'run_async', tip: repo.head, acceptance: [1] }, exec)

    const command = createDeckCommand(store, {
      cwdOf: async (sessionId, agent) => {
        seen.push({ sessionId, agent })
        // A little latency: a caller that forgot to await would treat the Promise as a cwd.
        await new Promise<void>((resolve) => setTimeout(resolve, 5))
        return repo.dir
      },
    })

    const status = await command.handler({ agent: { id: 's-async' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    expect(status.text).toContain('验收  1/2')
    expect(status.text).toContain('[run_async]')
    expect(status.text).not.toContain('[stale]')
    expect(seen.at(-1)).toEqual({ sessionId: 's-async', agent: { id: 's-async' } })

    // list and export resolve HEAD through the awaited cwd too.
    const listed = await command.handler({ agent: { id: 's-async' }, rawInput: 'list' })
    expect(listed.kind).toBe('success')
    expect(listed.text).toContain('1/2')
    const exported = await command.handler({ agent: { id: 's-async' }, rawInput: 'export' })
    expect(exported.kind).toBe('success')
    expect(exported.text).toContain('✅')
    expect(exported.text).toContain('run_async')

    // resume last also matches the archive through the awaited cwd: the card from this
    // directory wins over a newer card archived elsewhere.
    await writeCard(store, {
      id: 'm-in-dir', goal: '同目录的卡', acceptance: ['a'], outcome: 'delivered', summary: 'done',
      closedAt: '2026-12-22T00:00:01.000Z', cwd: repo.dir, sessionId: 's-old', covered: 1, total: 1, resumedFrom: null,
    }, '# in\n')
    await writeCard(store, {
      id: 'm-elsewhere', goal: '别处的卡', acceptance: ['b'], outcome: 'partial', summary: 'half',
      closedAt: '2026-12-22T00:00:05.000Z', cwd: elsewhere, sessionId: 's-other', covered: 0, total: 1, resumedFrom: null,
    }, '# out\n')
    const resumed = await command.handler({ agent: { id: 's-resume' }, rawInput: 'resume last' })
    expect(resumed.kind).toBe('success')
    expect(resumed.text).toContain('已从 m-in-dir 续接为')
    expect(seen.at(-1)).toEqual({ sessionId: 's-resume', agent: { id: 's-resume' } })
    expect(seen).toHaveLength(4)
  })

  it('marks evidence unverifiable when the session cwd has no git HEAD, never fresh coverage', async () => {
    const store = await tempStore()
    const plain = await tempDir('mission-deck-command-nogit-')
    await writeFile(join(plain, 'note.txt'), 'no repository here\n')
    // The temp dir must not sit inside a repository, or HEAD would be inherited.
    expect(await headOf(plain)).toBeNull()

    const tools = createTools(store, {}, { cwd: async () => plain })
    const exec = { agent: { id: 's-nogit' } }
    await toolNamed(tools, 'mission_start').execute({ goal: '没有 git 的会话目录', acceptance: ['one'] }, exec)
    // Without a repository the tip cannot be verified or rejected, so the record is written.
    await toolNamed(tools, 'mission_evidence').execute({ kind: 'test', ref: 'run_nogit', tip: 'aaaaaaa', acceptance: [1] }, exec)

    const command = createDeckCommand(store, { cwdOf: () => plain })
    const status = await command.handler({ agent: { id: 's-nogit' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    // HEAD is unknown: the evidence is neither fresh coverage nor stale.
    expect(status.text).toContain('验收  0/1')
    expect(status.text).not.toContain('✓')
    expect(status.text).toContain('未绑定指纹（不可验证）')
    expect(status.text).toContain('[不可验证]')
    expect(status.text).not.toContain('[run_nogit]')
    expect(status.text).not.toContain('证据已过期')
    expect(status.text).toContain('不可验证 1')

    const exported = await command.handler({ agent: { id: 's-nogit' }, rawInput: 'export' })
    expect(exported.text).toContain('❓ 不可验证')
    expect(exported.text).toContain('不可验证')
  })
})

describe('/deck journal lock', () => {
  it('serializes concurrent /deck resume calls so only one mission is opened', async () => {
    const store = new SlowReadStore(await tempDir('mission-deck-command-lock-'))
    await writeCard(store, {
      id: 'm-old', goal: '并发续接', acceptance: ['one', 'two'], outcome: 'partial', summary: 'half',
      closedAt: '2026-12-22T00:00:03.000Z', cwd: null, sessionId: 's1', covered: 1, total: 2, resumedFrom: null,
    }, '# card\n')
    const command = createDeckCommand(store)

    const results = await Promise.all([
      command.handler({ agent: { id: 's2' }, rawInput: 'resume last' }),
      command.handler({ agent: { id: 's2' }, rawInput: 'resume last' }),
    ])
    expect(results.filter((result) => result.kind === 'success')).toHaveLength(1)
    const failures = results.filter((result) => result.kind === 'error')
    expect(failures).toHaveLength(1)
    expect(failures[0]?.text).toContain('进行中的任务')

    // The lock held read → find card → append: exactly one start event landed.
    const { events } = await store.read('s2')
    expect(events.map((event) => event.kind)).toEqual(['mission/started'])
  })
})

describe('/deck close policy', () => {
  it('passes the live close policy as the fourth snapshot argument for status and export', async () => {
    const store = await tempStore()
    await withPlan(store)
    const checked = { acceptance: 'user' as const, review: 'required' as const }
    let builds = 0
    const command = createDeckCommand(store, {
      head: async () => null,
      policy: () => {
        builds += 1
        return checked
      },
    })
    snapshotCalls.length = 0

    const status = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    expect(builds).toBe(1)
    expect(snapshotCalls).toHaveLength(1)
    expect(snapshotCalls[0]?.[3]).toBe(checked)

    // `list` reads summaries rather than snapshots, so it neither calls nor needs the policy.
    const list = await command.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(list.kind).toBe('success')
    expect(builds).toBe(1)
    expect(snapshotCalls).toHaveLength(1)

    const exported = await command.handler({ agent: { id: 's1' }, rawInput: 'export' })
    expect(exported.kind).toBe('success')
    expect(builds).toBe(2)
    expect(snapshotCalls).toHaveLength(2)
    expect(snapshotCalls[1]?.[3]).toBe(checked)
  })

  it('passes undefined when no policy is provided, keeping snapshot defaults', async () => {
    const store = await tempStore()
    await withPlan(store)
    const command = createDeckCommand(store, { head: async () => null })
    snapshotCalls.length = 0

    const status = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    expect(snapshotCalls).toHaveLength(1)
    expect(snapshotCalls[0]?.[3]).toBeUndefined()
  })
})
