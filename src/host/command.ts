/**
 * `/deck` — the face of the mission card the user drives.
 *
 * Read-only subcommands: `status`, `list`, `export`, `plan`, `help`. Two subcommands
 * write, and only because a slash command is a user action: `approve` and `reject`
 * decide a pending plan when the plan gate is on. No tool can approve its own plan.
 *
 * The command deliberately cannot start a mission: starting is a tool call so the model
 * and the card stay on the same record.
 *
 * Working directory: every subcommand resolves the calling session's own directory
 * (`options.cwdOf(sessionId)`, falling back to `process.cwd()` only when the platform
 * cannot name one) and reads HEAD there. Stale detection therefore judges evidence
 * against the repository the session works in, never the Host process's directory.
 *
 * Concurrency: the journal is shared with the mission tools, so every subcommand runs
 * under the same in-process lock (`withLock(store.fileFor(sessionId))`). In particular
 * `approve`/`reject` hold it across read → replay → append, so a plan decision cannot
 * interleave with a concurrent `mission_plan` resubmission or a second `/deck approve`.
 *
 * @module @jiyr0119/dsh-mission-deck/host/command
 */
import { formatCard, formatMarkdown, newMissionId, outcomeLabel, type ClosePolicy } from '../shared'
import { replayAll, snapshotOf, type MissionState } from './mission'
import { headOf } from './tools'
import { findCard, readCards } from './archive'
import { withLock } from './lock'
import type { MissionStore } from './store'

/** The two outcomes a command handler may return. */
export interface CommandResult {
  readonly kind: 'success' | 'error'
  readonly text: string
}

/** The command definition the platform registers. */
export interface DeckCommand {
  readonly name: string
  readonly description: string
  readonly input: { readonly hint: string }
  handler(invocation: { readonly agent?: { readonly id?: string }, readonly rawInput: string }): Promise<CommandResult>
}

/** Injectable seams used by the Host wiring and by tests. */
export interface DeckCommandOptions {
  /** Working directory of the calling session; null falls back to `process.cwd()`. */
  readonly cwdOf?: (sessionId: string) => string | null
  /** Read the current HEAD of a working directory; defaults to git in that directory. */
  readonly head?: (cwd: string) => Promise<string | null>
  /** Close gates in effect when a snapshot is rendered; omitted keeps the default policy. */
  readonly policy?: () => ClosePolicy
}

/** One-line usage text. */
const USAGE = [
  '任务舱命令：',
  '  /deck status            查看当前会话的任务卡（验收、证据、stale、计划）',
  '  /deck list              列出本会话的任务（含已关闭）',
  '  /deck export            把任务卡导出为 Markdown',
  '  /deck plan              查看待批准 / 已批准的计划',
  '  /deck approve [planId]  批准待批准的计划（计划门禁开启时）',
  '  /deck reject [planId]   驳回待批准的计划',
  '  /deck cards             列出已归档的任务卡（跨会话）',
  '  /deck resume [<id>|last] 把一张已归档任务卡续接到本会话（目标与验收照搬，证据从头开始）',
  '  /deck help              显示这段说明',
  '',
  '开始任务不用命令：直接在对话里说你要交付什么，模型会调用 mission_start 冻结目标与验收标准；',
  '计划由模型调用 mission_plan 提交，门禁开启（gate: user）时由你用 approve/reject 决定。',
].join('\n')

/** Status label for a plan. */
function planStatusLabel(status: 'pending' | 'recorded' | 'approved' | 'rejected'): string {
  if (status === 'pending') return '待批准'
  if (status === 'approved') return '已批准'
  if (status === 'rejected') return '已驳回'
  return '已记录（门禁关闭）'
}

/** Render one plan as text. */
function formatPlan(state: MissionState): string {
  const plan = state.plan
  if (plan === null) return '这个任务还没有提交计划。让模型调用 mission_plan 提交。'
  const lines = [`计划 #${plan.planId} · ${planStatusLabel(plan.status)}`, `依据  ${plan.basis}`, '']
  for (const step of plan.steps) lines.push(`  ${step.id}. ${step.text}`)
  if (plan.status === 'pending') lines.push('', `用 /deck approve ${plan.planId} 批准，或 /deck reject ${plan.planId} 驳回。`)
  return lines.join('\n')
}

/** The open mission, or undefined. */
function openOf(states: readonly MissionState[]): MissionState | undefined {
  return [...states].reverse().find((state) => !state.closed)
}

/**
 * Build the `/deck` command.
 * @param store - journal the command reads (and, for approve/reject, appends to).
 * @param options - session-directory, HEAD and close-policy seams; every field is optional.
 * @returns the command definition.
 */
export function createDeckCommand(store: MissionStore, options: DeckCommandOptions = {}): DeckCommand {
  return {
    name: 'deck',
    description: 'Show this conversation\'s mission card; approve or reject a pending plan',
    input: { hint: 'status | list | export | plan | approve [planId] | reject [planId] | cards | resume [id|last] | help' },
    async handler(invocation): Promise<CommandResult> {
      const sessionId = invocation.agent?.id
      if (typeof sessionId !== 'string' || sessionId === '') {
        return { kind: 'error', text: '任务舱需要会话上下文：请在对话里使用 /deck status。' }
      }
      const request = invocation.rawInput.trim()
      if (request === '' || request === 'help') return { kind: 'success', text: USAGE }

      // One lock per session journal for the whole subcommand. The tools lock the same
      // key, so approve/reject keep read → replay → append atomic with respect to any
      // concurrent mission_plan/mission_status write.
      return withLock(store.fileFor(sessionId), async (): Promise<CommandResult> => {
        // The calling session's own directory; the Host process cwd is only the fallback.
        const cwd = options.cwdOf?.(sessionId) ?? process.cwd()
        const headAt = (): Promise<string | null> => (options.head ?? headOf)(cwd)
        const policy = (): ClosePolicy | undefined => options.policy?.()

        if (request === 'status' || request === 'export' || request === 'list') {
          const { events } = await store.read(sessionId)
          const states = replayAll(events)
          if (states.length === 0) return { kind: 'success', text: '这个会话还没有任务。' }
          const head = await headAt()
          // `list` renders one snapshot per mission itself; status/export share one.
          if (request === 'list') return { kind: 'success', text: formatList(states, head, policy()) }
          const snapshot = snapshotOf(states, head, new Date().toISOString(), policy())
          if (request === 'export') return { kind: 'success', text: formatMarkdown(snapshot) }
          return { kind: 'success', text: formatCard(snapshot) }
        }

        if (request === 'cards') {
          const cards = await readCards(store)
          if (cards.length === 0) return { kind: 'success', text: '还没有归档的任务卡。任务关闭后会自动归档到 cards/index.json。' }
          const lines = ['已归档的任务卡（新 → 旧）：']
          for (const card of cards.slice(0, 20)) {
            const state = card.outcome === 'delivered' ? '已交付' : card.outcome === 'partial' ? '部分交付' : card.outcome === 'abandoned' ? '已放弃' : (card.outcome ?? '关闭')
            lines.push(`  ${card.id}  ${state}  ${card.covered}/${card.total}  ${card.goal}`)
          }
          return { kind: 'success', text: lines.join('\n') }
        }

        if (request === 'resume' || request.startsWith('resume ')) {
          const { events } = await store.read(sessionId)
          const open = openOf(replayAll(events))
          if (open !== undefined) {
            return { kind: 'error', text: `当前会话还有进行中的任务 ${open.id}；先关闭它再续接。` }
          }
          const ref = request.slice('resume'.length).trim() || 'last'
          // `last` prefers a card archived from this same session directory.
          const card = await findCard(store, ref, cwd)
          if (card === null) {
            return { kind: 'error', text: `没有找到任务卡「${ref}」。用 /deck cards 查看已归档的任务。` }
          }
          const id = newMissionId()
          await store.append(sessionId, {
            v: 1,
            at: new Date().toISOString(),
            kind: 'mission/started',
            missionId: id,
            goal: card.goal,
            acceptance: card.acceptance,
            resumedFrom: card.id,
          })
          return {
            kind: 'success',
            text: `已从 ${card.id} 续接为 ${id}。\n目标：${card.goal}\n验收 ${card.acceptance.length} 条已冻结；证据从零开始（旧证据不随卡迁移）。模型调用 mission_status 会看到这张新卡。`,
          }
        }

        if (request === 'plan' || request.startsWith('plan ')) {
          const { events } = await store.read(sessionId)
          const open = openOf(replayAll(events))
          if (open === undefined) return { kind: 'error', text: '没有进行中的任务。' }
          return { kind: 'success', text: formatPlan(open) }
        }

        if (request === 'approve' || request.startsWith('approve ') || request === 'reject' || request.startsWith('reject ')) {
          const { events } = await store.read(sessionId)
          const states = replayAll(events)
          const open = openOf(states)
          if (open === undefined) return { kind: 'error', text: '没有进行中的任务。' }
          if (open.plan === null) {
            return { kind: 'error', text: '这个任务还没有提交计划。让模型先调用 mission_plan 提交，再用 /deck approve 批准。' }
          }
          const parts = request.split(/\s+/u)
          const action = parts[0]
          const requested = parts[1]
          if (requested !== undefined) {
            const planId = Number.parseInt(requested, 10)
            if (!Number.isInteger(planId) || planId !== open.plan.planId) {
              return { kind: 'error', text: `当前计划是 #${open.plan.planId}；用 /deck ${action} ${open.plan.planId}。` }
            }
          }

          if (action === 'approve') {
            if (open.plan.status === 'approved') return { kind: 'success', text: `计划 #${open.plan.planId} 已经批准。` }
            if (open.plan.status === 'recorded') {
              return { kind: 'error', text: '计划门禁未开启（gate: off），计划只作记录，无需批准。' }
            }
            if (open.plan.status === 'rejected') {
              return { kind: 'error', text: `计划 #${open.plan.planId} 已被驳回，等待模型用 mission_plan 重新提交。` }
            }
            await store.append(sessionId, {
              v: 1,
              at: new Date().toISOString(),
              kind: 'mission/plan-approved',
              missionId: open.id,
              planId: open.plan.planId,
            })
            return { kind: 'success', text: `已批准计划 #${open.plan.planId}（${open.plan.steps.length} 步）。模型下次调用 mission_status 会看到「已批准」，可以继续记录证据。` }
          }

          if (open.plan.status !== 'pending') {
            return { kind: 'error', text: `计划 #${open.plan.planId} 当前是「${planStatusLabel(open.plan.status)}」，只有待批准的计划才能驳回。` }
          }
          await store.append(sessionId, {
            v: 1,
            at: new Date().toISOString(),
            kind: 'mission/plan-rejected',
            missionId: open.id,
            planId: open.plan.planId,
          })
          return { kind: 'success', text: `已驳回计划 #${open.plan.planId}。模型可以用 mission_plan 提交下一版。` }
        }

        return {
          kind: 'error',
          text: `未知子命令：${request}。\n\n${USAGE}`,
        }
      })
    },
  }
}

/** Compact one-line-per-mission list, with coverage computed against the same HEAD. */
function formatList(states: readonly MissionState[], head: string | null, policy?: ClosePolicy): string {
  const lines: string[] = ['本会话的任务（旧 → 新）：']
  for (const state of states) {
    const snapshot = snapshotOf([state], head, new Date().toISOString(), policy)
    const covered = snapshot.acceptance.filter((item) => item.covered).length
    lines.push(`  ${state.id}  ${outcomeLabel(snapshot)}  ${covered}/${state.acceptance.length}  ${state.goal}`)
  }
  return lines.join('\n')
}
