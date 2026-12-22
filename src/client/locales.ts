/**
 * Card dictionaries. Kept in the bundle so the card renders before the locale service
 * answers (and on a host without one).
 */

/** Locale ids this plugin ships. */
export const LOCALE_IDS = ['en', 'zh'] as const

/** One dictionary: key -> sentence. */
export type Dictionary = Record<string, string>

/** All dictionaries, keyed by locale id. */
export const DICTS: Record<(typeof LOCALE_IDS)[number], Dictionary> = {
  en: {
    'card.running': 'reading the mission card…',
    'card.empty': 'No mission in this conversation yet.',
    'card.frozen': 'goal frozen',
    'card.acceptance': 'Acceptance',
    'card.evidence': 'Evidence',
    'card.measured': 'measured',
    'card.self': 'self-report',
    'card.stale': 'stale',
    'card.noEvidence': 'no evidence',
    'card.expired': 'evidence expired (stale)',
    'status.ready': 'Ready to close',
    'status.active': 'In progress',
    'status.delivered': 'Delivered',
    'status.partial': 'Partially delivered',
    'tab.title': 'Missions',
    'panel.title': 'Mission card',
    'panel.readonly': 'read-only',
    'panel.refresh': 'Refresh',
    'panel.loading': 'reading the card…',
    'panel.empty': 'No mission in this conversation yet. Say what you want delivered and the model will open a card.',
    'panel.error': 'Could not read the card',
    'panel.noSession': 'No conversation selected.',
    'panel.hint': 'The card is read from the Host journal for this conversation; /deck status prints the same card in chat, /deck export writes Markdown.',
    'panel.staleRead': 'last refresh failed; showing the previous card',
    'status.abandoned': 'Abandoned',
  },
  zh: {
    'card.running': '正在读取任务卡…',
    'card.empty': '这个会话还没有任务。',
    'card.frozen': '目标已冻结',
    'card.acceptance': '验收',
    'card.evidence': '证据',
    'card.measured': '实测',
    'card.self': '自述',
    'card.stale': 'stale',
    'card.noEvidence': '无证据',
    'card.expired': '证据已过期',
    'status.ready': '待确认交付',
    'status.active': '进行中',
    'status.delivered': '已交付',
    'status.partial': '部分交付',
    'tab.title': '任务',
    'panel.title': '任务卡',
    'panel.readonly': '只读账本',
    'panel.refresh': '刷新',
    'panel.loading': '正在读取任务卡…',
    'panel.empty': '这个会话还没有任务。在对话里说你要交付什么，模型会开一张卡。',
    'panel.error': '读取任务卡失败',
    'panel.noSession': '未选中会话。',
    'panel.hint': '卡片由 Host 从本会话的任务日志读出；/deck status 在聊天里打印同一张卡，/deck export 导出 Markdown。',
    'panel.staleRead': '最近一次刷新失败，显示的是上一张卡',
    'status.abandoned': '已放弃',
  },
}
