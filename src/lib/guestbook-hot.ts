import type { GuestbookMessage } from '@/lib/api'

export type HotTimeRange = 'all' | '30d' | '7d'

export interface GuestbookReactionEntry {
  count: number
  reacted: boolean
}

export type GuestbookReactionMap = Record<string, Record<string, GuestbookReactionEntry>>

export interface HotGuestbookItem {
  message: GuestbookMessage
  rank: number
  score: number
  reactionCount: number
  replyCount: number
  isPinned: boolean
  badge: string
}

export interface RankHotGuestbookOptions {
  reactions?: GuestbookReactionMap
  pinnedIds?: Iterable<number>
  repliesByParent?: ReadonlyMap<number, readonly GuestbookMessage[]> | Readonly<Record<number, readonly GuestbookMessage[]>>
  timeRange?: HotTimeRange
  nowMs?: number
  limit?: number
}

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

const DAY_MS = 86_400_000

const STICKER_OR_TAG_RE = /(\[(?:抱抱|比心|加油|贴贴|打卡|干杯)\]|#[\p{L}\p{N}_-]{1,20})/gu

function resolveReplyCount(
  repliesByParent: RankHotGuestbookOptions['repliesByParent'],
  messageId: number,
): number {
  if (!repliesByParent) return 0
  if (repliesByParent && typeof (repliesByParent as ReadonlyMap<number, readonly GuestbookMessage[]>).get === 'function') {
    return (repliesByParent as ReadonlyMap<number, readonly GuestbookMessage[]>).get(messageId)?.length ?? 0
  }
  const mapRecord = repliesByParent as Readonly<Record<number, readonly GuestbookMessage[]>>
  return mapRecord[messageId]?.length ?? 0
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

export function countMessageReactions(reactions: GuestbookReactionMap | undefined, messageId: number): number {
  if (!reactions) return 0
  const entries = reactions[String(messageId)]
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
  message: GuestbookMessage,
  options: Omit<RankHotGuestbookOptions, 'limit'> = {},
): { score: number; reactionCount: number; replyCount: number; isPinned: boolean; badge: string } {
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

  return {
    score,
    reactionCount,
    replyCount,
    isPinned,
    badge: resolveHotBadge({ score, reactionCount, replyCount, isPinned }),
  }
}

export function rankHotGuestbookMessages(
  messages: readonly GuestbookMessage[],
  options: RankHotGuestbookOptions = {},
): HotGuestbookItem[] {
  const pinnedSet = options.pinnedIds && typeof (options.pinnedIds as Set<number>).has === 'function'
    ? (options.pinnedIds as Set<number>)
    : new Set(options.pinnedIds ?? [])
  const nowMs = options.nowMs ?? Date.now()
  const limit = options.limit ?? 5
  const timeRange = options.timeRange ?? 'all'

  if (limit <= 0 || messages.length === 0) return []

  const cutoffMs =
    timeRange === '7d'
      ? nowMs - 7 * DAY_MS
      : timeRange === '30d'
        ? nowMs - 30 * DAY_MS
        : null

  const candidates = cutoffMs === null
    ? messages
    : messages.filter((msg) => pinnedSet.has(msg.id) || msg.created_at >= cutoffMs)

  const scored = candidates.map((message) => {
    const { score, reactionCount, replyCount, isPinned, badge } = scoreGuestbookMessage(message, {
      reactions: options.reactions,
      pinnedIds: pinnedSet,
      repliesByParent: options.repliesByParent,
      timeRange,
      nowMs,
    })
    return { message, score, reactionCount, replyCount, isPinned, badge }
  })

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (b.reactionCount !== a.reactionCount) return b.reactionCount - a.reactionCount
    if (b.replyCount !== a.replyCount) return b.replyCount - a.replyCount
    if (b.message.created_at !== a.message.created_at) return b.message.created_at - a.message.created_at
    return b.message.id - a.message.id
  })

  return scored.slice(0, limit).map((item, index) => ({
    ...item,
    rank: index + 1,
  }))
}

export function rankActiveGuestbookAuthors(
  messages: readonly GuestbookMessage[],
  reactions?: GuestbookReactionMap,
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
  messages: readonly GuestbookMessage[],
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

