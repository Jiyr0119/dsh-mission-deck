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

// Wrap the real projection so the policy-threading tests can inspect the fourth argument
// without changing any behaviour.
vi.mock('../src/host/mission', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/host/mission')>()
  return {
    ...actual,
    snapshotOf: (...args: unknown[]) => {
      snapshotCalls.push(args)
      return actual.snapshotOf(...(args as Parameters<typeof actual.snapshotOf>))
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

/** A session with one open mission and a pending plan #1 on the given journal. */
async function withPendingPlan(store: MissionStore): Promise<void> {
  await store.append('s1', { v: 1, at: '2026-12-22T00:00:00.000Z', kind: 'mission/started', missionId: 'm-1', goal: '把搜索延迟降到 200ms 内', acceptance: ['one'] })
  await store.append('s1', { v: 1, at: '2026-12-22T00:00:01.000Z', kind: 'mission/plan', missionId: 'm-1', planId: 1, steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }], basis: '搜索延迟', recorded: false })
}

/** Look up one tool by name, failing loudly when the set changed. */
function toolNamed(tools: readonly MissionTool[], name: string): MissionTool {
  const found = tools.find((candidate) => candidate.name === name)
  if (found === undefined) throw new Error(`missing tool ${name}`)
  return found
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
  it('serializes concurrent /deck approve calls so only one approval event is written', async () => {
    const store = new SlowReadStore(await tempDir('mission-deck-command-lock-'))
    await withPendingPlan(store)
    const command = createDeckCommand(store)

    const [first, second] = await Promise.all([
      command.handler({ agent: { id: 's1' }, rawInput: 'approve' }),
      command.handler({ agent: { id: 's1' }, rawInput: 'approve' }),
    ])
    expect(first.kind).toBe('success')
    expect(second.kind).toBe('success')
    const texts = [first.text, second.text]
    // One call performs the transition; the other observes the approved plan.
    expect(texts.filter((text) => text.includes('已批准计划 #1'))).toHaveLength(1)
    expect(texts.filter((text) => text.includes('已经批准'))).toHaveLength(1)

    const { events } = await store.read('s1')
    const approvals = events.filter((event) => event.kind === 'mission/plan-approved')
    expect(approvals).toHaveLength(1)
    expect(approvals[0]).toMatchObject({ missionId: 'm-1', planId: 1 })
  })

  it('serializes /deck approve against a concurrent mission_plan resubmission', async () => {
    const store = new SlowReadStore(await tempDir('mission-deck-command-lock-'))
    await withPendingPlan(store)
    const tools = createTools(store, {}, { head: async () => null, verifyTip: async (tip) => tip })
    const planTool = toolNamed(tools, 'mission_plan')
    const command = createDeckCommand(store)

    const approval = command.handler({ agent: { id: 's1' }, rawInput: 'approve' })
    const resubmission = planTool.execute(
      { steps: [{ id: 's1', text: '换方案' }], basis: '搜索延迟' },
      { agent: { id: 's1' } },
    )
    const [approved, resubmitted] = await Promise.allSettled([approval, resubmission])

    expect(approved.status).toBe('fulfilled')
    if (approved.status === 'fulfilled') {
      expect(approved.value.kind).toBe('success')
      expect(approved.value.text).toContain('已批准计划 #1')
    }
    // The lock makes the order deterministic: approval lands first, so the locked plan
    // cannot be replaced and no second plan event reaches the journal.
    expect(resubmitted.status).toBe('rejected')
    if (resubmitted.status === 'rejected') {
      expect(String(resubmitted.reason)).toMatch(/PLAN_LOCKED/u)
    }

    const { events } = await store.read('s1')
    expect(events.filter((event) => event.kind === 'mission/plan')).toHaveLength(1)
    const approvals = events.filter((event) => event.kind === 'mission/plan-approved')
    expect(approvals).toHaveLength(1)
    expect(approvals[0]).toMatchObject({ planId: 1 })
    expect(events.at(-1)?.kind).toBe('mission/plan-approved')

    const shown = await command.handler({ agent: { id: 's1' }, rawInput: 'plan' })
    expect(shown.text).toContain('计划 #1')
    expect(shown.text).toContain('已批准')
  })
})

describe('/deck close policy', () => {
  it('passes the live close policy as the fourth snapshot argument', async () => {
    const store = await tempStore()
    await withPendingPlan(store)
    const gated = { gate: 'user' as const, acceptance: 'user' as const, review: 'required' as const }
    let builds = 0
    const command = createDeckCommand(store, {
      head: async () => null,
      policy: () => {
        builds += 1
        return gated
      },
    })
    snapshotCalls.length = 0

    const status = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    expect(builds).toBe(1)
    expect(snapshotCalls).toHaveLength(1)
    expect(snapshotCalls[0]?.[3]).toBe(gated)

    const list = await command.handler({ agent: { id: 's1' }, rawInput: 'list' })
    expect(list.kind).toBe('success')
    expect(builds).toBe(2)
    expect(snapshotCalls).toHaveLength(2)
    expect(snapshotCalls[1]?.[3]).toBe(gated)

    const exported = await command.handler({ agent: { id: 's1' }, rawInput: 'export' })
    expect(exported.kind).toBe('success')
    expect(builds).toBe(3)
    expect(snapshotCalls).toHaveLength(3)
    expect(snapshotCalls[2]?.[3]).toBe(gated)
  })

  it('passes undefined when no policy is provided, keeping snapshot defaults', async () => {
    const store = await tempStore()
    await withPendingPlan(store)
    const command = createDeckCommand(store, { head: async () => null })
    snapshotCalls.length = 0

    const status = await command.handler({ agent: { id: 's1' }, rawInput: 'status' })
    expect(status.kind).toBe('success')
    expect(snapshotCalls).toHaveLength(1)
    expect(snapshotCalls[0]?.[3]).toBeUndefined()
  })
})
