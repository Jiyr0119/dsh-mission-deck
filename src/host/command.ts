/**
 * `/deck` — the face of the mission card the user drives.
 *
 * Read-only subcommands: `status`, `list`, `export`, `plan`, `cards`, `help`. One
 * subcommand writes, and only because a slash command is a user action: `resume`
 * re-attaches an archived card (goal, acceptance and plan) to this conversation with
 * evidence starting empty. Plans are records, not gates: there is nothing to approve.
 *
 * The command deliberately cannot start a mission: starting is a tool call so the model
 * and the card stay on the same record.
 *
 * Working directory: every subcommand resolves the calling session's own directory
 * (`await options.cwdOf(sessionId, agent)`, falling back to `process.cwd()` only when
 * the platform cannot name one) and reads HEAD there. Stale detection therefore judges
 * evidence against the repository the session works in, never the Host process's directory.
 *
 * Concurrency: the journal is shared with the mission tools, so every subcommand runs
 * under the same in-process lock (`withLock(store.fileFor(sessionId))`). In particular
 * `resume` holds it across read → find card → append, so two concurrent resumes cannot
 * both open a mission in one conversation.
 *
 * @module @jiyr0119/dsh-mission-deck/host/command
 */
import { ACCEPTANCE_MAX, formatCard, formatMarkdown, newMissionId, type ClosePolicy, type MissionSummary } from '../shared'
import { replayAll, snapshotOf, summaryOf, type MissionState } from './mission'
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
  readonly cwdOf?: (sessionId: string, agent?: unknown) => string | null | Promise<string | null>
  /** Read the current HEAD of a working directory; defaults to git in that directory. */
  readonly head?: (cwd: string) => Promise<string | null>
  /** Close checks in effect when a snapshot is rendered; omitted keeps the default policy. */
  readonly policy?: () => ClosePolicy
  /** Most acceptance criteria this profile allows; defaults to `ACCEPTANCE_MAX`. */
  readonly maxAcceptance?: () => number
}

/** One-line usage text. */
const USAGE = [
  '任务舱命令：',
  '  /deck status            查看当前会话的任务卡（验收、证据、stale、计划）',
  '  /deck list              列出本会话的任务（含已关闭）',
  '  /deck export            把任务卡导出为 Markdown',
  '  /deck plan              查看当前任务的计划',
  '  /deck cards             列出已归档的任务卡（跨会话）',
  '  /deck resume [<id>|last] 把一张已归档任务卡续接到本会话（目标、验收与计划照搬，证据从头开始）',
  '  /deck help              显示这段说明',
  '',
  '开始任务不用命令：直接在对话里说你要交付什么，模型会调用 mission_start 冻结目标与验收标准；',
  '计划由模型调用 mission_plan 提交并记录，用 /deck plan 查看。',
].join('\n')

/** Status label for a plan. */
function planStatusLabel(status: 'pending' | 'recorded' | 'approved' | 'rejected'): string {
  if (status === 'pending') return '待批准（旧日志）'
  if (status === 'approved') return '已批准（旧日志）'
  if (status === 'rejected') return '已驳回（旧日志）'
  return '已记录'
}

/** Render one plan as text. */
function formatPlan(state: MissionState): string {
  const plan = state.plan
  if (plan === null) return '这个任务还没有提交计划。让模型调用 mission_plan 提交。'
  const lines = [`计划 #${plan.planId} · ${planStatusLabel(plan.status)}`, `依据  ${plan.basis}`, '']
  for (const step of plan.steps) lines.push(`  ${step.id}. ${step.text}`)
  return lines.join('\n')
}

/** The open mission, or undefined. */
function openOf(states: readonly MissionState[]): MissionState | undefined {
  return [...states].reverse().find((state) => !state.closed)
}

/**
 * Build the `/deck` command.
 * @param store - journal the command reads (and, for resume, appends to).
 * @param options - session-directory, HEAD and close-check seams; every field is optional.
 * @returns the command definition.
 */
export function createDeckCommand(store: MissionStore, options: DeckCommandOptions = {}): DeckCommand {
  return {
    name: 'deck',
    description: 'Show this conversation\'s mission card; list, export, plan, cards or resume',
    input: { hint: 'status | list | export | plan | cards | resume [id|last] | help' },
    async handler(invocation): Promise<CommandResult> {
      const sessionId = invocation.agent?.id
      if (typeof sessionId !== 'string' || sessionId === '') {
        return { kind: 'error', text: '任务舱需要会话上下文：请在对话里使用 /deck status。' }
      }
      const request = invocation.rawInput.trim()
      if (request === '' || request === 'help') return { kind: 'success', text: USAGE }

      // One lock per session journal for the whole subcommand. The tools lock the same
      // key, so resume keeps read → find card → append atomic with respect to any
      // concurrent mission_start or second /deck resume.
      return withLock(store.fileFor(sessionId), async (): Promise<CommandResult> => {
        // The calling session's own directory; the Host process cwd is only the fallback.
        const cwd = (await options.cwdOf?.(sessionId, invocation.agent)) ?? process.cwd()
        const headAt = (): Promise<string | null> => (options.head ?? headOf)(cwd)
        const policy = (): ClosePolicy | undefined => options.policy?.()

        if (request === 'status' || request === 'export' || request === 'list') {
          const { events } = await store.read(sessionId)
          const states = replayAll(events)
          if (states.length === 0) return { kind: 'success', text: '这个会话还没有任务。' }
          const head = await headAt()
          // `list` reads one summary per mission (closed rows keep close-time coverage);
          // status/export share one snapshot.
          if (request === 'list') return { kind: 'success', text: formatList(states, head) }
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
          if (card.acceptance.length === 0) {
            return { kind: 'error', text: `归档卡 ${card.id} 没有验收标准，无法续接；请用 mission_start 重新开任务并冻结验收。` }
          }
          const limit = options.maxAcceptance?.() ?? ACCEPTANCE_MAX
          if (card.acceptance.length > limit) {
            return { kind: 'error', text: `归档卡 ${card.id} 有 ${card.acceptance.length} 条验收，当前 profile 最多允许 ${limit} 条；调高 maxAcceptance 后再续接。` }
          }
          const id = newMissionId()
          const plan = card.plan ?? null
          await store.append(sessionId, {
            v: 1,
            at: new Date().toISOString(),
            kind: 'mission/started',
            missionId: id,
            goal: card.goal,
            acceptance: card.acceptance,
            resumedFrom: card.id,
          })
          // Resume carries the plan too: one recorded event right after the start, so the
          // new card opens with the same steps and basis while evidence stays empty.
          if (plan !== null && plan.steps.length > 0) {
            await store.append(sessionId, {
              v: 1,
              at: new Date().toISOString(),
              kind: 'mission/plan',
              missionId: id,
              planId: 1,
              steps: plan.steps,
              basis: plan.basis,
              recorded: true,
            })
          }
          const planNote = plan !== null && plan.steps.length > 0 ? `\n计划 ${plan.steps.length} 步已带入（/deck plan 查看）。` : ''
          return {
            kind: 'success',
            text: `已从 ${card.id} 续接为 ${id}。\n目标：${card.goal}\n验收 ${card.acceptance.length} 条已冻结；证据从零开始（旧证据不随卡迁移）。${planNote}模型调用 mission_status 会看到这张新卡。`,
          }
        }

        if (request === 'plan' || request.startsWith('plan ')) {
          const { events } = await store.read(sessionId)
          const open = openOf(replayAll(events))
          if (open === undefined) return { kind: 'error', text: '没有进行中的任务。' }
          return { kind: 'success', text: formatPlan(open) }
        }

        return {
          kind: 'error',
          text: `未知子命令：${request}。\n\n${USAGE}`,
        }
      })
    },
  }
}

/** Outcome label for one list row, from the summary fields only. */
function summaryLabel(summary: MissionSummary): string {
  if (!summary.closed) return summary.covered === summary.total ? '待确认交付' : '进行中'
  return summary.outcome === 'delivered' ? '已交付' : summary.outcome === 'partial' ? '部分交付' : '已放弃'
}

/**
 * Compact one-line-per-mission list. Every row comes from `summaryOf`: a closed mission
 * reports the coverage frozen at close time (old journals without frozen counts fall
 * back to the current calculation inside `summaryOf`), while an open one is judged
 * against the same HEAD.
 */
function formatList(states: readonly MissionState[], head: string | null): string {
  const lines: string[] = ['本会话的任务（旧 → 新）：']
  for (const state of states) {
    const summary = summaryOf(state, head)
    lines.push(`  ${summary.id}  ${summaryLabel(summary)}  ${summary.covered}/${summary.total}  ${summary.goal}`)
  }
  return lines.join('\n')
}
