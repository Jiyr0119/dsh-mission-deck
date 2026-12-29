/**
 * Values and wire types shared by both halves. This module must stay dependency-free:
 * the client half is bundled for the browser, and the bundle-purity plugin rejects
 * platform imports other than the loader externals.
 */

/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
export const PACKAGE_NAME = '@jiyr0119/dsh-mission-deck'

/** Slash-command name (`/deck`), without the leading slash. */
export const COMMAND_NAME = 'deck'

/** Right-sidebar tab kind handed to `sidebarRight.openTab`. */
export const TAB_KIND = 'mission-deck'

/** Typert Remote namespace of the Host panel service. */
export const MISSION_NAMESPACE = 'jiyr0119MissionDeck'

/**
 * Journal schema version. v0.2 added close events and multi-mission payloads under the
 * same version because every new field is optional for a v0.1 reader; a v0.1 journal is
 * still a valid v0.2 journal.
 */
export const SCHEMA_VERSION = 1 as const

/** Longest accepted mission goal, in UTF-16 code units. */
export const GOAL_MAX = 2000

/** Most acceptance criteria one mission may freeze. */
export const ACCEPTANCE_MAX = 12

/** Longest accepted evidence reference (a command, path, sha or short phrase). */
export const EVIDENCE_REF_MAX = 400

/** Longest accepted free-text note attached to an evidence record. */
export const NOTE_MAX = 800

/** Longest accepted closing summary. */
export const SUMMARY_MAX = 800

/** Evidence kinds the Host accepts. `note` is a self-report and never counts as proof. */
export const EVIDENCE_KINDS = ['test', 'file', 'commit', 'review', 'note'] as const

/** How a mission was closed. `delivered` is only accepted when every criterion is covered. */
export const OUTCOMES = ['delivered', 'partial', 'abandoned'] as const

/** Tools whose result the chat card replaces. */
export const CARD_TOOL_NAMES = ['mission_start', 'mission_evidence', 'mission_status', 'mission_close', 'mission_plan', 'mission_review'] as const

/** One accepted evidence kind. */
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]

/** How a mission ended. */
export type MissionOutcome = (typeof OUTCOMES)[number]

/** One acceptance criterion as it appears on the card. */
export interface AcceptanceView {
  /** Stable 1-based index inside the mission. */
  readonly id: number
  /** Frozen text; the model cannot edit it after `mission_start`. */
  readonly text: string
  /** Whether at least one measured, non-stale evidence record covers it. */
  readonly covered: boolean
  /** References of every evidence record that claims this criterion. */
  readonly evidence: readonly string[]
  /** True when the only coverage is a self-report (`note`). */
  readonly selfOnly: boolean
  /** True when measured evidence exists but every piece of it is stale. */
  readonly expired: boolean
  /** True when measured evidence exists but lacks a verifiable fingerprint (or HEAD is unknown). */
  readonly unverifiable: boolean
}

/** One evidence record as it appears on the card. */
export interface EvidenceView {
  /** Stable id, `e-` prefixed. */
  readonly id: string
  /** What kind of proof this is. */
  readonly kind: EvidenceKind
  /** The command, path, sha or claim. */
  readonly ref: string
  /** Optional commit/file fingerprint this evidence was produced at. */
  readonly tip: string | null
  /** Optional note carried by a `note` record (or an explanation for any kind). */
  readonly note: string | null
  /** True for `note`: a claim by the model, not a measured result. */
  readonly self: boolean
  /** True when `tip` no longer matches the current HEAD. */
  readonly stale: boolean
  /** True for measured kinds with no verifiable commit tip (or unknown HEAD); never covers. */
  readonly unverifiable: boolean
  /** Acceptance ids this record claims to cover; omitted on snapshots written before v0.10. */
  readonly acceptance?: readonly number[]
  /** ISO-8601 time the record was written. */
  readonly at: string
}

/** One step of an optional plan. */
export interface PlanStepView {
  /** Stable id inside the plan (`s1`, `s2`, ...). */
  readonly id: string
  /** What this step produces. */
  readonly text: string
}

/** Optional plan for an open mission. */
export interface PlanView {
  /** Incrementing plan number inside the mission. */
  readonly planId: number
  /** Steps in order. */
  readonly steps: readonly PlanStepView[]
  /** The part of the goal this plan serves, quoted from the user's words. */
  readonly basis: string
  /**
   * `recorded` is the only status v0.8 writes: a plan is a record, not a gate.
   * `pending` / `approved` / `rejected` are kept for reading old journals.
   */
  readonly status: 'pending' | 'approved' | 'rejected' | 'recorded'
}

/** Reviewer state shown on the card. */
export interface ReviewView {
  /** requested = waiting; passed = fresh pass; objected = fresh objection. */
  readonly status: 'requested' | 'passed' | 'objected'
  /** True when the verdict (or request) matches the current evidence digest. */
  readonly fresh: boolean
  /** Reviewer session id, when known. */
  readonly reviewer: string | null
  /** ISO-8601 time of the verdict or the request. */
  readonly at: string
  /** Objection reason, if any. */
  readonly reason: string | null
  /** Suggested fix, if any. */
  readonly fix: string | null
}

/** One past mission, as listed in the card's history footer. */
export interface MissionSummary {
  /** Mission id. */
  readonly id: string
  /** Frozen goal. */
  readonly goal: string
  /** Closed outcome, or null while open. */
  readonly outcome: MissionOutcome | null
  /** Whether the mission was closed. */
  readonly closed: boolean
  /** ISO-8601 creation time. */
  readonly createdAt: string
  /** ISO-8601 close time, or null. */
  readonly closedAt: string | null
  /** Criteria covered by fresh measured evidence. */
  readonly covered: number
  /** Total criteria. */
  readonly total: number
}

/** One mission as the Host returns it to a tool result and the card renders it. */
export interface MissionSnapshot {
  /** Journal schema version. */
  readonly v: typeof SCHEMA_VERSION
  /** True when this conversation has no mission at all. */
  readonly empty?: true
  /** Mission id, `m-` prefixed. */
  readonly id: string
  /** The user's own words, frozen at start. */
  readonly goal: string
  /** `delivered` once every criterion is covered by fresh measured evidence. */
  readonly status: 'active' | 'delivered'
  /** Whether the mission was closed (and therefore cannot take more evidence). */
  readonly closed: boolean
  /** How it ended; null while open. */
  readonly outcome: MissionOutcome | null
  /** Close summary, or null. */
  readonly summary: string | null
  /** ISO-8601 creation time. */
  readonly createdAt: string
  /** ISO-8601 time of the last journal entry. */
  readonly updatedAt: string
  /** Frozen acceptance criteria with their coverage. */
  readonly acceptance: readonly AcceptanceView[]
  /** Evidence records, oldest first. */
  readonly evidence: readonly EvidenceView[]
  /** Closed missions before this one, oldest first. */
  readonly history: readonly MissionSummary[]
  /**
   * True when `mission_close(delivered)` would succeed without further human action:
   * coverage is complete and the configured checks are satisfied. With `acceptance:
   * user` this is always false because the user still has to confirm at close time.
   */
  readonly canClose: boolean
  /** Acceptance ids still lacking fresh measured evidence. */
  readonly uncovered: readonly number[]
  /** Current plan, or null when none was submitted. */
  readonly plan: PlanView | null
  /** Who accepted a delivered close: user or auto; null while open. */
  readonly acceptedBy: 'user' | 'auto' | null
  /** Mission id this mission was resumed from, or null. */
  readonly resumedFrom: string | null
  /** Reviewer state, or null when no review was requested. */
  readonly review: ReviewView | null
  /**
   * Close checks in effect when this snapshot was produced. Additive in v0.10; absent
   * on older snapshots, where the UI falls back to the default policy. The sidebar's
   * next step uses it to know whether a review actually blocks closing.
   */
  readonly closePolicy?: ClosePolicy
  /** Counts shown in the card footer and used by tests. */
  readonly counts: {
    readonly evidence: number
    readonly measured: number
    readonly self: number
    readonly stale: number
    readonly unverifiable: number
  }
}

/** Close checks in effect when a snapshot is rendered. */
export interface ClosePolicy {
  /** `user` asks the user to accept a delivered close (acceptance: user). */
  readonly acceptance: 'auto' | 'user'
  /** `required` requires a fresh pass verdict for delivered (review: required). */
  readonly review: 'off' | 'required'
}

/** Default policy: automatic acceptance, no reviewer requirement. */
export const DEFAULT_CLOSE_POLICY: ClosePolicy = { acceptance: 'auto', review: 'off' }

/**
 * Allocate a mission id.
 * @param at - millisecond clock used in the readable prefix.
 * @returns `m-<clock36>-<2 random chars>`.
 */
export function newMissionId(at: number = Date.now()): string {
  return `m-${at.toString(36)}-${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`
}

/** A snapshot of an empty conversation: no mission was ever started here. */
export function emptySnapshot(): MissionSnapshot {
  return {
    v: SCHEMA_VERSION,
    empty: true,
    id: '',
    goal: '',
    status: 'active',
    closed: false,
    outcome: null,
    summary: null,
    createdAt: '',
    updatedAt: '',
    acceptance: [],
    evidence: [],
    history: [],
    canClose: false,
    uncovered: [],
    plan: null,
    acceptedBy: null,
    resumedFrom: null,
    review: null,
    closePolicy: DEFAULT_CLOSE_POLICY,
    counts: { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 },
  }
}

/** The JSON string a tool returns; the card parses the same text. */
export function encodeSnapshot(snapshot: MissionSnapshot): string {
  return JSON.stringify(snapshot)
}

/**
 * Parse a snapshot a tool returned.
 * @param text - tool result text.
 * @returns the snapshot, or null when the text is not one.
 */
export function parseSnapshot(text: string): MissionSnapshot | null {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
    const record = value as Partial<MissionSnapshot>
    if (record.v !== SCHEMA_VERSION) return null
    if (!Array.isArray(record.acceptance) || !Array.isArray(record.evidence)) return null
    const counts = record.counts ?? { evidence: 0, measured: 0, self: 0, stale: 0, unverifiable: 0 }
    const acceptance = (record.acceptance as readonly Partial<AcceptanceView>[]).map((item) => ({
      id: typeof item?.id === 'number' ? item.id : 0,
      text: typeof item?.text === 'string' ? item.text : '',
      covered: item?.covered === true,
      evidence: Array.isArray(item?.evidence) ? item.evidence : [],
      selfOnly: item?.selfOnly === true,
      expired: item?.expired === true,
      unverifiable: item?.unverifiable === true,
    }))
    return {
      closed: false,
      outcome: null,
      summary: null,
      history: Array.isArray(record.history) ? record.history : [],
      ...record,
      canClose: record.canClose === true,
      uncovered: Array.isArray(record.uncovered) ? record.uncovered : acceptance.filter((item) => !item.covered).map((item) => item.id),
      plan: record.plan ?? null,
      acceptedBy: record.acceptedBy === 'user' || record.acceptedBy === 'auto' ? record.acceptedBy : null,
      resumedFrom: typeof record.resumedFrom === 'string' ? record.resumedFrom : null,
    review: record.review ?? null,
    closePolicy: record.closePolicy === undefined || record.closePolicy === null
      ? undefined
      : {
          acceptance: record.closePolicy.acceptance === 'user' ? 'user' : 'auto',
          review: record.closePolicy.review === 'required' ? 'required' : 'off',
        },
    counts: {
      evidence: typeof counts.evidence === 'number' ? counts.evidence : 0,
      measured: typeof counts.measured === 'number' ? counts.measured : 0,
      self: typeof counts.self === 'number' ? counts.self : 0,
      stale: typeof counts.stale === 'number' ? counts.stale : 0,
      unverifiable: typeof counts.unverifiable === 'number' ? counts.unverifiable : 0,
    },
      acceptance,
      evidence: (record.evidence as readonly Partial<EvidenceView>[]).map((item) => ({
        id: typeof item?.id === 'string' ? item.id : '',
        kind: (item?.kind ?? 'note') as EvidenceKind,
        ref: typeof item?.ref === 'string' ? item.ref : '',
        tip: typeof item?.tip === 'string' ? item.tip : null,
        note: typeof item?.note === 'string' ? item.note : null,
        self: item?.self === true,
        stale: item?.stale === true,
        unverifiable: item?.unverifiable === true,
        acceptance: Array.isArray(item?.acceptance)
          ? item.acceptance.filter((value): value is number => typeof value === 'number' && Number.isInteger(value))
          : [],
        at: typeof item?.at === 'string' ? item.at : '',
      })),
    } as MissionSnapshot
  } catch {
    return null
  }
}

/** Human label for one outcome or open state. */
/** Human label for the card state, shared by the text card, the list and tests. */
export function outcomeLabel(snapshot: MissionSnapshot): string {
  if (!snapshot.closed) return snapshot.status === 'delivered' ? '待确认交付' : '进行中'
  return snapshot.outcome === 'delivered' ? '已交付' : snapshot.outcome === 'partial' ? '部分交付' : '已放弃'
}

/** Text card used by `/deck status` and by hosts without the client card. */
export function formatCard(snapshot: MissionSnapshot): string {
  if (snapshot.empty === true) return '这个会话还没有任务。直接说要交付什么，模型会调用 mission_start 开一个。'
  const lines: string[] = []
  lines.push(`任务 ${snapshot.id}`)
  lines.push(`状态  ${outcomeLabel(snapshot)}${snapshot.closed && snapshot.summary !== null ? ` — ${snapshot.summary}` : ''}`)
  lines.push(`目标  ${snapshot.goal}`)
  if (snapshot.resumedFrom !== null) {
    lines.push(`续接  来自 ${snapshot.resumedFrom}`)
  }
  if (snapshot.plan !== null) {
    // `pending` / `approved` / `rejected` only come from pre-v0.8 journals; new plans are
    // always `recorded` and approval belongs to DSH plan-mode, not `/deck`.
    const planLabel = snapshot.plan.status === 'approved' ? '已批准（旧日志）' : snapshot.plan.status === 'rejected' ? '已驳回（旧日志）' : snapshot.plan.status === 'pending' ? '待批准（旧日志）' : '已记录'
    lines.push(`计划  #${snapshot.plan.planId} · ${planLabel} · ${snapshot.plan.steps.length} 步`)
  }
  if (snapshot.closed && snapshot.acceptedBy !== null) {
    lines.push(`接受  ${snapshot.acceptedBy === 'user' ? '用户确认' : '自动'}`)
  }
  if (snapshot.review !== null) {
    const reviewLabel = snapshot.review.status === 'requested' ? '待复核' : snapshot.review.status === 'passed' ? '复核通过' : '复核有异议'
    lines.push(`复核  ${reviewLabel}${snapshot.review.fresh ? '' : '（已过期，需重新复核）'}${snapshot.review.reason === null ? '' : ` — ${snapshot.review.reason}`}`)
  }
  lines.push('')
  lines.push(`验收  ${snapshot.acceptance.filter((item) => item.covered).length}/${snapshot.acceptance.length}`)
  for (const item of snapshot.acceptance) {
    const mark = item.covered ? '✓' : item.expired ? '!' : item.selfOnly ? '~' : item.unverifiable ? '?' : '○'
    const tail = item.covered
      ? item.evidence.join(', ')
      : item.expired
        ? '证据已过期（stale）'
        : item.selfOnly
          ? '自述，无实测'
          : item.unverifiable
            ? '未绑定指纹（不可验证）'
            : '无证据'
    lines.push(`  ${mark} ${item.text}  [${tail}]`)
  }
  if (snapshot.evidence.length > 0) {
    lines.push('')
    lines.push(`证据  ${snapshot.counts.evidence}（实测 ${snapshot.counts.measured} / 自述 ${snapshot.counts.self} / stale ${snapshot.counts.stale} / 不可验证 ${snapshot.counts.unverifiable}）`)
    for (const record of snapshot.evidence) {
      // A measured record with no fingerprint cannot be bound to HEAD; legacy
      // snapshots that predate `unverifiable` are still flagged by an empty tip.
      // Priority: stale > unverifiable > self-report > measured.
      const unverifiable = record.unverifiable || (!record.self && record.tip === null)
      const flag = record.stale ? ' [stale]' : unverifiable ? ' [不可验证]' : record.self ? ' [自述]' : ''
      const tip = record.tip === null ? '' : ` @${record.tip}`
      lines.push(`  ${record.kind}  ${record.ref}${tip}${flag}`)
    }
  }
  if (snapshot.history.length > 0) {
    lines.push('')
    lines.push(`历史  ${snapshot.history.length} 个已关闭任务`)
    for (const item of snapshot.history) {
      const outcome = item.outcome ?? 'unknown'
      lines.push(`  ${item.id}  ${outcome}  ${item.covered}/${item.total}  ${item.goal}`)
    }
  }
  return lines.join('\n')
}

/**
 * Markdown export of one mission card, suitable for a PR body or a handoff note.
 * @param snapshot - the card snapshot.
 * @returns a self-contained Markdown document.
 */
export function formatMarkdown(snapshot: MissionSnapshot): string {
  if (snapshot.empty === true) return '# 任务卡\n\n这个会话还没有任务。\n'
  const out: string[] = []
  out.push(`# 任务 ${snapshot.id}`)
  out.push('')
  out.push(`**状态**：${outcomeLabel(snapshot)}`)
  out.push('')
  out.push(`**目标**：${snapshot.goal}`)
  if (snapshot.resumedFrom !== null) out.push(`**续接自**：${snapshot.resumedFrom}`)
  if (snapshot.plan !== null) out.push(`**计划**：#${snapshot.plan.planId}（${snapshot.plan.status}，${snapshot.plan.steps.length} 步）`)
  if (snapshot.closed && snapshot.acceptedBy !== null) out.push(`**接受**：${snapshot.acceptedBy === 'user' ? '用户确认' : '自动'}`)
  if (snapshot.review !== null) out.push(`**复核**：${snapshot.review.status}${snapshot.review.fresh ? '' : '（stale）'}${snapshot.review.reason === null ? '' : ` — ${snapshot.review.reason}`}`)
  out.push('')
  out.push('## 验收')
  out.push('')
  out.push('| 验收 | 覆盖 | 证据 |')
  out.push('| --- | --- | --- |')
  for (const item of snapshot.acceptance) {
    const mark = item.covered ? '✅' : item.expired ? '🟠 已过期' : item.selfOnly ? '🟡 自述' : item.unverifiable ? '❓ 不可验证' : '⬜'
    out.push(`| ${item.text.replace(/\|/gu, '\\|')} | ${mark} | ${item.evidence.join(', ').replace(/\|/gu, '\\|')} |`)
  }
  if (snapshot.evidence.length > 0) {
    out.push('')
    out.push('## 证据')
    out.push('')
    out.push('| 类型 | 引用 | 指纹 | 状态 |')
    out.push('| --- | --- | --- | --- |')
    for (const record of snapshot.evidence) {
      const unverifiable = record.unverifiable || (!record.self && record.tip === null)
      const state = record.stale ? 'stale' : unverifiable ? '不可验证' : record.self ? '自述' : '实测'
      out.push(`| ${record.kind} | ${record.ref.replace(/\|/gu, '\\|')} | ${record.tip ?? ''} | ${state} |`)
    }
  }
  if (snapshot.summary !== null) {
    out.push('')
    out.push('## 结论')
    out.push('')
    out.push(snapshot.summary)
  }
  if (snapshot.history.length > 0) {
    out.push('')
    out.push('## 历史')
    out.push('')
    for (const item of snapshot.history) {
      out.push(`- ${item.id} · ${item.outcome ?? 'open'} · ${item.covered}/${item.total} · ${item.goal}`)
    }
  }
  out.push('')
  return out.join('\n')
}

/** One member of a swarm board, as the panel shows it. */
export interface SwarmMemberView {
  /** Board name. */
  readonly name: string
  /** worker | verifier | monitor | auditor. */
  readonly role: string
  /** running | waiting | killed. */
  readonly state: string
}

/** Read-only view of a running or closed swarm for this conversation. */
export interface SwarmView {
  /** Swarm title. */
  readonly title: string
  /** Whether the swarm was stopped. */
  readonly closed: boolean
  /** work | survey, when recorded. */
  readonly mode: string | null
  /** Members in board order. */
  readonly members: readonly SwarmMemberView[]
  /** Number of posts kept on the board. */
  readonly postCount: number
  /** Latest post excerpt, or null. */
  readonly latest: { readonly from: string; readonly text: string; readonly at: string } | null
}

/** One Tower mission as the panel shows it. */
export interface TowerMissionView {
  /** Mission id. */
  readonly id: string
  /** Mission title. */
  readonly title: string
  /** build | survey | artifact. */
  readonly kind: string
  /** planned | active | completed | blocked | paused | merged | abandoned. */
  readonly status: string
  /** Tasks not finished. */
  readonly openTasks: number
  /** Total tasks. */
  readonly totalTasks: number
  /** Latest review summary for this mission, or null. */
  readonly review: { readonly status: string; readonly verdict: string | null; readonly round: number } | null
}

/** Read-only view of the dsh-tower state in this repository. */
export interface TowerView {
  /** Missions, most recently updated first. */
  readonly missions: readonly TowerMissionView[]
}

/** One subagent session under the current conversation, as listed from the parent catalog. */
export interface SubagentView {
  /** Durable child session id (stable across activations). */
  readonly id: string
  /** Creation label / task title; falls back to the catalog name or id. */
  readonly label: string
  /** `one-shot`, `continuable`, or another provider mode. */
  readonly mode: string
  /** Whether the catalog listing observed a resident child session right now. */
  readonly activity: 'running' | 'inactive'
  /** Edge distance from the calling conversation; direct children are 1. */
  readonly depth: number
  /** Direct parent session id. */
  readonly parentId: string
  /** Slash-separated name path from the root, when recorded. */
  readonly path: string | null
}

/** Context budget for the conversation. */
export interface ContextBudgetView {
  /** Tokens currently counted as used. */
  readonly used: number
  /** Model context window. */
  readonly window: number
  /** Rounded percentage, 0-100. */
  readonly pct: number
}

/** Everything the panel shows beside the mission card. */
export interface TeamView {
  /** Wire version. */
  readonly v: 1
  /** ISO-8601 read time. */
  readonly readAt: string
  /** Swarm board for this conversation, or null when absent. */
  readonly swarm: SwarmView | null
  /** Tower state for this repository, or null when absent. */
  readonly tower: TowerView | null
  /** Context budget, or null when unavailable. */
  readonly context: ContextBudgetView | null
  /** Child subagent sessions for this conversation, or null when unavailable. */
  readonly subagents: readonly SubagentView[] | null
}

/** An empty team view: no adapter found anything. */
export function emptyTeamView(): TeamView {
  return { v: 1, readAt: '', swarm: null, tower: null, context: null, subagents: null }
}

/**
 * Parse a team snapshot the Host returned.
 * @param text - JSON text.
 * @returns the view, or null when it is not one.
 */
export function parseTeamView(text: string): TeamView | null {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
    const record = value as Partial<TeamView>
    if (record.v !== 1) return null
    const subagents = Array.isArray(record.subagents)
      ? record.subagents.flatMap((item): SubagentView[] => {
        if (typeof item !== 'object' || item === null) return []
        const entry = item as Partial<SubagentView>
        if (typeof entry.id !== 'string' || entry.id === '')
          return []
        if (entry.activity !== 'running' && entry.activity !== 'inactive')
          return []
        return [{
          id: entry.id,
          label: typeof entry.label === 'string' && entry.label.trim() !== '' ? entry.label : entry.id,
          mode: typeof entry.mode === 'string' ? entry.mode : 'unknown',
          activity: entry.activity,
          depth: typeof entry.depth === 'number' && Number.isFinite(entry.depth) ? Math.max(1, Math.floor(entry.depth)) : 1,
          parentId: typeof entry.parentId === 'string' ? entry.parentId : '',
          path: typeof entry.path === 'string' && entry.path !== '' ? entry.path : null,
        }]
      })
      : null
    return {
      v: 1,
      readAt: typeof record.readAt === 'string' ? record.readAt : '',
      swarm: record.swarm ?? null,
      tower: record.tower ?? null,
      context: record.context ?? null,
      subagents,
    }
  } catch {
    return null
  }
}
