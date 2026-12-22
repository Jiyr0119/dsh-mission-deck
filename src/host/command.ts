/**
 * `/deck` — the read-only face of the mission card.
 *
 * The command deliberately cannot start a mission. A slash command runs on the UI side
 * and never reaches the model, so a mission created here would leave the model unaware
 * of the goal it is expected to satisfy. Starting is a tool call (`mission_start`), which
 * keeps the model and the card on the same record. The command answers one question:
 * "what did we promise, and what proves it?"
 *
 * @module @jiyr0119/dsh-mission-deck/host/command
 */
import { formatCard, formatMarkdown } from '../shared'
import { replayAll, snapshotOf } from './mission'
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

/** One-line usage text. */
const USAGE = [
  '任务舱命令：',
  '  /deck status   查看当前会话的任务卡（验收、证据、stale）',
  '  /deck list     列出本会话的历史任务（含已关闭）',
  '  /deck export   把任务卡导出为 Markdown',
  '  /deck help     显示这段说明',
  '',
  '开始任务不用命令：直接在对话里说你要交付什么，模型会调用 mission_start 冻结目标与验收标准。',
].join('\n')

/**
 * Build the `/deck` command.
 * @param store - journal the command reads.
 * @returns the command definition.
 */
export function createDeckCommand(store: MissionStore): DeckCommand {
  return {
    name: 'deck',
    description: 'Show this conversation\'s mission card: frozen acceptance criteria and the evidence behind them',
    input: { hint: 'status | list | export | help' },
    async handler(invocation): Promise<CommandResult> {
      const sessionId = invocation.agent?.id
      if (typeof sessionId !== 'string' || sessionId === '') {
        return { kind: 'error', text: '任务舱需要会话上下文：请在对话里使用 /deck status。' }
      }
      const request = invocation.rawInput.trim()
      if (request === '' || request === 'help') return { kind: 'success', text: USAGE }
      if (request === 'status' || request === 'export' || request === 'list') {
        const { events } = await store.read(sessionId)
        const states = replayAll(events)
        if (states.length === 0) return { kind: 'success', text: '这个会话还没有任务。' }
        const snapshot = snapshotOf(states, null, new Date().toISOString())
        if (request === 'export') return { kind: 'success', text: formatMarkdown(snapshot) }
        if (request === 'list') return { kind: 'success', text: formatList(states) }
        return { kind: 'success', text: formatCard(snapshot) }
      }
      return {
        kind: 'error',
        text: `未知子命令：${request}。\n\n${USAGE}`,
      }
    },
  }
}

/** Compact one-line-per-mission list. */
function formatList(states: readonly { id: string, goal: string, closed: boolean, outcome: string | null, acceptance: readonly string[], evidence: readonly { acceptance: readonly number[], kind: string }[] }[]): string {
  const lines: string[] = ['本会话的任务（旧 → 新）：']
  for (const state of states) {
    const covered = state.acceptance.map((_, index) => index + 1)
      .filter((id) => state.evidence.some((record) => record.kind !== 'note' && record.acceptance.includes(id)))
      .length
    const label = state.closed ? (state.outcome ?? 'closed') : '进行中'
    lines.push(`  ${state.id}  ${label}  ${covered}/${state.acceptance.length}  ${state.goal}`)
  }
  return lines.join('\n')
}
