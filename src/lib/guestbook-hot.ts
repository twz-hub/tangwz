import type { GuestbookMessage } from '@/lib/api'

export type HotTimeRange = 'all' | '30d' | '7d'
export type HotSortDimension = 'comprehensive' | 'reactions' | 'replies' | 'rising'

export interface GuestbookReactionEntry {
  count: number
  reacted: boolean
}

export type GuestbookReactionMap = Record<string, Record<string, GuestbookReactionEntry>>
export type ReactionSummaryLike = GuestbookReactionMap

export interface GuestbookMessageLike {
  id: number
  nickname: string
  content: string
  created_at: number
  parent_id?: number | null
}

export interface HotGuestbookItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  rank: number
  score: number
  risingScore: number
  reactionCount: number
  replyCount: number
  isPinned: boolean
  badge: string
  topEmojis: { emoji: string; count: number }[]
}

export interface RankHotGuestbookOptions {
  reactions?: ReactionSummaryLike
  pinnedIds?: Iterable<number>
  repliesByParent?: ReadonlyMap<number, readonly GuestbookMessageLike[]> | Readonly<Record<number, readonly GuestbookMessageLike[]>>
  timeRange?: HotTimeRange
  dimension?: HotSortDimension
  badgeFilter?: string
  nowMs?: number
  limit?: number
}

export type RankHotOptions = RankHotGuestbookOptions

export interface ActiveGuestbookAuthor {
  nickname: string
  messageCount: number
  reactionReceived: number
  score: number
}

export interface HotGuestbookTopic {
  topic: string
  count: number
}

export interface EmojiLeaderboardItem {
  emoji: string
  count: number
  messageCount: number
  sharePct: number
}

export interface GuestbookPulseSummary {
  totalMessages: number
  totalReactions: number
  totalReplies: number
  interactionRatePct: number
  peakPeriodLabel: string
  avgScore: number
}

const DAY_MS = 86_400_000

const STICKER_OR_TAG_RE = /(\[(?:抱抱|比心|加油|贴贴|打卡|干杯|摸头|撒花|好运|收到|喝茶|晚安|害羞|期待)\]|#[\p{L}\p{N}_-]{1,20})/gu

function resolveReplyCount(
  repliesByParent: RankHotGuestbookOptions['repliesByParent'],
  messageId: number,
): number {
  if (!repliesByParent) return 0
  if (typeof (repliesByParent as ReadonlyMap<number, readonly GuestbookMessageLike[]>).get === 'function') {
    return (repliesByParent as ReadonlyMap<number, readonly GuestbookMessageLike[]>).get(messageId)?.length ?? 0
  }
  return (repliesByParent as Readonly<Record<number, readonly GuestbookMessageLike[]>>)[messageId]?.length ?? 0
}

function resolveHotBadge(params: {
  score: number
  reactionCount: number
  replyCount: number
  isPinned: boolean
}): string {
  const { score, reactionCount, replyCount, isPinned } = params
  if (score >= 50 || (reactionCount >= 3 && replyCount >= 2)) return '🔥 沸腾'
  if (replyCount >= 2 || reactionCount >= 2 || score >= 28) return '✨ 热议'
  if (isPinned) return '📌 置顶精选'
  return '💬 活跃'
}

export function extractTopMessageEmojis(
  reactions: ReactionSummaryLike | undefined,
  messageId: number,
  limit = 3,
): { emoji: string; count: number }[] {
  const entries = reactions?.[String(messageId)]
  if (!entries || limit <= 0) return []
  return Object.entries(entries)
    .filter(([, v]) => v && typeof v.count === 'number' && v.count > 0)
    .map(([emoji, v]) => ({ emoji, count: v.count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
}

export function countMessageReactions(reactions: ReactionSummaryLike | undefined, messageId: number): number {
  const entries = reactions?.[String(messageId)]
  if (!entries) return 0
  let total = 0
  for (const entry of Object.values(entries)) {
    if (entry && typeof entry.count === 'number' && entry.count > 0) {
      total += entry.count
    }
  }
  return total
}

export function scoreGuestbookMessage(
  message: GuestbookMessageLike,
  options: Omit<RankHotGuestbookOptions, 'limit'> = {},
): {
  score: number
  risingScore: number
  reactionCount: number
  replyCount: number
  isPinned: boolean
  badge: string
  topEmojis: { emoji: string; count: number }[]
} {
  const reactions = options.reactions
  const pinnedSet = options.pinnedIds && typeof (options.pinnedIds as Set<number>).has === 'function'
    ? (options.pinnedIds as Set<number>)
    : new Set(options.pinnedIds ?? [])
  const nowMs = options.nowMs ?? Date.now()

  const reactionCount = countMessageReactions(reactions, message.id)
  const replyCount = resolveReplyCount(options.repliesByParent, message.id)
  const isPinned = pinnedSet.has(message.id)
  const contentLength = message.content.trim().length
  const ageDays = Math.max(0, (nowMs - message.created_at) / DAY_MS)

  const reactionScore = reactionCount * 10
  const replyBonus = replyCount * 8
  const pinBonus = isPinned ? 25 : 0
  const lengthBonus = Math.min(12, Math.floor(contentLength / 20))
  const recencyBonus = Math.max(0, 8 - Math.floor(ageDays / 7))
  const score = reactionScore + replyBonus + pinBonus + lengthBonus + recencyBonus

  const engagement = reactionScore + replyBonus + lengthBonus
  const freshWindowBoost = ageDays <= 14 ? Math.round((14 - ageDays) * 2.5) : 0
  const velocity = Math.round((engagement * 4 + 12) / Math.pow(ageDays + 1.5, 0.85))
  const risingScore = velocity + freshWindowBoost + (isPinned ? 6 : 0)

  return {
    score,
    risingScore,
    reactionCount,
    replyCount,
    isPinned,
    badge: resolveHotBadge({ score, reactionCount, replyCount, isPinned }),
    topEmojis: extractTopMessageEmojis(reactions, message.id, 3),
  }
}

export function rankHotGuestbookMessages<T extends GuestbookMessageLike = GuestbookMessage>(
  messages: readonly T[],
  options: RankHotGuestbookOptions = {},
): HotGuestbookItem<T>[] {
  const pinnedSet = options.pinnedIds && typeof (options.pinnedIds as Set<number>).has === 'function'
    ? (options.pinnedIds as Set<number>)
    : new Set(options.pinnedIds ?? [])
  const nowMs = options.nowMs ?? Date.now()
  const limit = options.limit ?? 5
  const timeRange = options.timeRange ?? 'all'
  const dim = options.dimension ?? 'comprehensive'
  const badgeFilter = options.badgeFilter?.trim() || ''
  if (limit <= 0 || !messages.length) return []
  const cutoff = timeRange === '7d' ? nowMs - 7 * DAY_MS : timeRange === '30d' ? nowMs - 30 * DAY_MS : null
  const scored = (cutoff === null ? messages : messages.filter((m) => pinnedSet.has(m.id) || m.created_at >= cutoff))
    .map((message) => ({
      message,
      ...scoreGuestbookMessage(message, {
        reactions: options.reactions,
        pinnedIds: pinnedSet,
        repliesByParent: options.repliesByParent,
        timeRange,
        nowMs,
      }),
    }))
  const filtered = badgeFilter && badgeFilter !== 'all'
    ? scored.filter((x) => x.badge === badgeFilter || x.badge.includes(badgeFilter))
    : scored
  filtered.sort((a, b) => {
    const primary = dim === 'reactions'
      ? b.reactionCount - a.reactionCount
      : dim === 'replies'
        ? b.replyCount - a.replyCount
        : dim === 'rising'
          ? b.risingScore - a.risingScore
          : b.score - a.score
    return (
      primary ||
      b.score - a.score ||
      b.reactionCount - a.reactionCount ||
      b.replyCount - a.replyCount ||
      b.message.created_at - a.message.created_at ||
      b.message.id - a.message.id
    )
  })
  return filtered.slice(0, limit).map((item, i) => ({ ...item, rank: i + 1 }))
}

export function rankActiveGuestbookAuthors(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  limit = 5,
): ActiveGuestbookAuthor[] {
  if (limit <= 0 || messages.length === 0) return []

  const map = new Map<string, { messageCount: number; reactionReceived: number; latestAt: number }>()

  for (const msg of messages) {
    const nickname = msg.nickname.trim() || '匿名'
    const rx = countMessageReactions(reactions, msg.id)
    const cur = map.get(nickname)
    if (!cur) {
      map.set(nickname, {
        messageCount: 1,
        reactionReceived: rx,
        latestAt: msg.created_at,
      })
    } else {
      cur.messageCount += 1
      cur.reactionReceived += rx
      if (msg.created_at > cur.latestAt) cur.latestAt = msg.created_at
    }
  }

  return Array.from(map.entries())
    .map(([nickname, stats]) => ({
      nickname,
      messageCount: stats.messageCount,
      reactionReceived: stats.reactionReceived,
      score: stats.messageCount * 10 + stats.reactionReceived * 6,
      latestAt: stats.latestAt,
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (b.reactionReceived !== a.reactionReceived) return b.reactionReceived - a.reactionReceived
      if (b.messageCount !== a.messageCount) return b.messageCount - a.messageCount
      return b.latestAt - a.latestAt
    })
    .slice(0, limit)
    .map(({ nickname, messageCount, reactionReceived, score }) => ({
      nickname,
      messageCount,
      reactionReceived,
      score,
    }))
}

export function extractHotGuestbookTopics(
  messages: readonly GuestbookMessageLike[],
  limit = 6,
): HotGuestbookTopic[] {
  if (limit <= 0 || messages.length === 0) return []

  const counts = new Map<string, number>()
  for (const msg of messages) {
    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (!matches) continue
    const uniqueInMsg = new Set(matches)
    for (const token of uniqueInMsg) {
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }

  return Array.from(counts.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic, 'zh-CN'))
    .slice(0, limit)
}

export function summarizeReactionLeaderboard(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  limit = 6,
): EmojiLeaderboardItem[] {
  if (limit <= 0 || !reactions || messages.length === 0) return []

  const emojiMap = new Map<string, { count: number; messageCount: number }>()
  let grandTotal = 0

  for (const msg of messages) {
    const entries = reactions[String(msg.id)]
    if (!entries) continue
    for (const [emoji, entry] of Object.entries(entries)) {
      const c = entry && typeof entry.count === 'number' && entry.count > 0 ? entry.count : 0
      if (c <= 0) continue
      grandTotal += c
      const cur = emojiMap.get(emoji)
      if (!cur) {
        emojiMap.set(emoji, { count: c, messageCount: 1 })
      } else {
        cur.count += c
        cur.messageCount += 1
      }
    }
  }

  if (grandTotal <= 0) return []

  return Array.from(emojiMap.entries())
    .map(([emoji, stats]) => ({
      emoji,
      count: stats.count,
      messageCount: stats.messageCount,
      sharePct: Math.round((stats.count / grandTotal) * 100),
    }))
    .sort((a, b) => b.count - a.count || b.messageCount - a.messageCount)
    .slice(0, limit)
}

const PERIOD_BUCKETS: ReadonlyArray<{ label: string; match: (h: number) => boolean }> = [
  { label: '深夜 (22:00-02:00)', match: (h) => h >= 22 || h < 2 },
  { label: '凌晨 (02:00-06:00)', match: (h) => h >= 2 && h < 6 },
  { label: '清晨 (06:00-10:00)', match: (h) => h >= 6 && h < 10 },
  { label: '午间 (10:00-14:00)', match: (h) => h >= 10 && h < 14 },
  { label: '午后 (14:00-18:00)', match: (h) => h >= 14 && h < 18 },
  { label: '晚间 (18:00-22:00)', match: (h) => h >= 18 && h < 22 },
]

export function computeGuestbookPulse(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  repliesByParent?: RankHotGuestbookOptions['repliesByParent'],
  nowMs?: number,
): GuestbookPulseSummary {
  if (messages.length === 0) {
    return {
      totalMessages: 0,
      totalReactions: 0,
      totalReplies: 0,
      interactionRatePct: 0,
      peakPeriodLabel: '晚间 (18:00-22:00)',
      avgScore: 0,
    }
  }

  const now = nowMs ?? Date.now()
  const rootMessages = messages.filter((m) => !m.parent_id || m.parent_id <= 0)
  const effectiveRoots = rootMessages.length > 0 ? rootMessages : messages

  let totalReactions = 0
  let totalReplies = 0
  let interactedRoots = 0
  let scoreSum = 0

  const periodCounts = new Array<number>(PERIOD_BUCKETS.length).fill(0)

  for (const msg of messages) {
    totalReactions += countMessageReactions(reactions, msg.id)
    if (msg.parent_id && msg.parent_id > 0) {
      totalReplies += 1
    }
    const hour = new Date(msg.created_at).getHours()
    const idx = PERIOD_BUCKETS.findIndex((b) => b.match(hour))
    if (idx >= 0) periodCounts[idx] = (periodCounts[idx] ?? 0) + 1
  }

  for (const root of effectiveRoots) {
    const s = scoreGuestbookMessage(root, { reactions, repliesByParent, nowMs: now })
    scoreSum += s.score
    if (!repliesByParent && s.replyCount === 0) {
      const childCount = messages.filter((m) => m.parent_id === root.id).length
      if (s.reactionCount > 0 || childCount > 0) interactedRoots += 1
    } else if (s.reactionCount > 0 || s.replyCount > 0) {
      interactedRoots += 1
    }
  }

  if (repliesByParent && totalReplies === 0) {
    for (const root of effectiveRoots) {
      totalReplies += resolveReplyCount(repliesByParent, root.id)
    }
  }

  let bestIdx = 5
  let bestCount = -1
  for (let i = 0; i < periodCounts.length; i++) {
    if ((periodCounts[i] ?? 0) > bestCount) {
      bestCount = periodCounts[i] ?? 0
      bestIdx = i
    }
  }

  return {
    totalMessages: messages.length,
    totalReactions,
    totalReplies,
    interactionRatePct: Math.round((interactedRoots / effectiveRoots.length) * 100),
    peakPeriodLabel: PERIOD_BUCKETS[bestIdx]?.label ?? '晚间 (18:00-22:00)',
    avgScore: Math.round(scoreSum / effectiveRoots.length),
  }
}

export function formatGuestbookHotReport(
  hotItems: readonly HotGuestbookItem<GuestbookMessageLike>[],
  pulse: GuestbookPulseSummary,
  topics: readonly HotGuestbookTopic[] = [],
): string {
  const lines: string[] = [
    `📊 留言板热榜速报 · 共 ${pulse.totalMessages} 条留言（互动率 ${pulse.interactionRatePct}% · 累计 ${pulse.totalReactions} 次回应 / ${pulse.totalReplies} 条回复 · 活跃时段 ${pulse.peakPeriodLabel}）`,
  ]
  if (topics.length > 0) {
    lines.push(`🏷️ 热门话题：${topics.slice(0, 5).map((t) => `${t.topic}(×${t.count})`).join(' · ')}`)
  }
  for (const item of hotItems.slice(0, 5)) {
    const nick = item.message.nickname.trim() || '匿名'
    const text = item.message.content.replace(/\s+/g, ' ').trim().slice(0, 38)
    lines.push(`#${item.rank} [${item.badge}] @${nick}：「${text}」（热度 ${item.score}）`)
  }
  return lines.join('\n')
}


