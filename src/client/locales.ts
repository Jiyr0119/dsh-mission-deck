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
    'status.active': 'In progress',
    'status.delivered': 'Delivered',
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
    'status.active': '进行中',
    'status.delivered': '已交付',
  },
}
