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

export type GuestbookBadgeTierKey = 'legend' | 'regular' | 'featured' | 'newcomer'

export interface GuestbookAuthorBadgeItem {
  nickname: string
  tier: GuestbookBadgeTierKey
  badgeLabel: string
  messageCount: number
  replyCount: number
  reactionReceived: number
  score: number
}

export interface GuestbookThreadTreeAnalysis {
  rootId: number
  rootAuthor: string
  snippet: string
  totalReplies: number
  maxDepth: number
  uniqueRepliers: number
  heatScore: number
}

export interface GuestbookWeeklyTrendBucket {
  weekIndex: number
  label: string
  messageCount: number
  replyCount: number
  reactionCount: number
  engagementScore: number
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

export function computeAuthorHonorBadges(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  pinnedIds?: Iterable<number>,
  limit = 6,
): GuestbookAuthorBadgeItem[] {
  if (limit <= 0 || messages.length === 0) return []
  const pinnedSet = new Set(pinnedIds ?? [])
  const stats = new Map<
    string,
    { messageCount: number; replyCount: number; reactionReceived: number; hasPinned: boolean; latestAt: number }
  >()

  for (const msg of messages) {
    const nick = msg.nickname.trim() || '匿名'
    const rx = countMessageReactions(reactions, msg.id)
    const isReply = Boolean(msg.parent_id && msg.parent_id > 0)
    const isPin = pinnedSet.has(msg.id)
    const cur = stats.get(nick)
    if (!cur) {
      stats.set(nick, {
        messageCount: 1,
        replyCount: isReply ? 1 : 0,
        reactionReceived: rx,
        hasPinned: isPin,
        latestAt: msg.created_at,
      })
    } else {
      cur.messageCount += 1
      if (isReply) cur.replyCount += 1
      cur.reactionReceived += rx
      if (isPin) cur.hasPinned = true
      if (msg.created_at > cur.latestAt) cur.latestAt = msg.created_at
    }
  }

  return Array.from(stats.entries())
    .map(([nickname, s]) => {
      const score = s.messageCount * 10 + s.reactionReceived * 6 + s.replyCount * 5 + (s.hasPinned ? 20 : 0)
      let tier: GuestbookBadgeTierKey = 'newcomer'
      let badgeLabel = '🌱 新朋友'
      if (score >= 45 || (s.messageCount >= 3 && s.reactionReceived >= 4)) {
        tier = 'legend'
        badgeLabel = '👑 传奇常客'
      } else if (s.hasPinned || s.reactionReceived >= 5) {
        tier = 'featured'
        badgeLabel = '🌟 精选星友'
      } else if (s.messageCount >= 2 || s.replyCount >= 2 || score >= 22) {
        tier = 'regular'
        badgeLabel = '✨ 热心邻里'
      }
      return {
        nickname,
        tier,
        badgeLabel,
        messageCount: s.messageCount,
        replyCount: s.replyCount,
        reactionReceived: s.reactionReceived,
        score,
        latestAt: s.latestAt,
      }
    })
    .sort((a, b) => b.score - a.score || b.latestAt - a.latestAt)
    .slice(0, limit)
    .map(({ latestAt: _ignore, ...rest }) => rest)
}

export function analyzeDiscussionThreadTrees(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  limit = 5,
): GuestbookThreadTreeAnalysis[] {
  if (limit <= 0 || messages.length === 0) return []
  const byId = new Map<number, GuestbookMessageLike>()
  const childrenByParent = new Map<number, GuestbookMessageLike[]>()
  const roots: GuestbookMessageLike[] = []

  for (const m of messages) {
    byId.set(m.id, m)
  }
  for (const m of messages) {
    if (m.parent_id && m.parent_id > 0 && byId.has(m.parent_id)) {
      const list = childrenByParent.get(m.parent_id) ?? []
      list.push(m)
      childrenByParent.set(m.parent_id, list)
    } else {
      roots.push(m)
    }
  }

  const results: GuestbookThreadTreeAnalysis[] = []

  for (const root of roots) {
    let totalReplies = 0
    let maxDepth = 0
    const authors = new Set<string>()
    let reactionSum = countMessageReactions(reactions, root.id)

    const queue: Array<{ id: number; depth: number }> = [{ id: root.id, depth: 0 }]
    while (queue.length > 0) {
      const current = queue.shift()!
      const kids = childrenByParent.get(current.id) ?? []
      for (const kid of kids) {
        totalReplies += 1
        const nextDepth = current.depth + 1
        if (nextDepth > maxDepth) maxDepth = nextDepth
        authors.add(kid.nickname.trim() || '匿名')
        reactionSum += countMessageReactions(reactions, kid.id)
        queue.push({ id: kid.id, depth: nextDepth })
      }
    }

    if (totalReplies === 0 && reactionSum === 0) continue

    const heatScore = totalReplies * 12 + maxDepth * 8 + authors.size * 6 + reactionSum * 5
    results.push({
      rootId: root.id,
      rootAuthor: root.nickname.trim() || '匿名',
      snippet: root.content.replace(/\s+/g, ' ').trim().slice(0, 32),
      totalReplies,
      maxDepth,
      uniqueRepliers: authors.size,
      heatScore,
    })
  }

  return results
    .sort((a, b) => b.heatScore - a.heatScore || b.totalReplies - a.totalReplies || b.rootId - a.rootId)
    .slice(0, limit)
}

export function computeGuestbookWeeklyTrend(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  nowMs = Date.now(),
  weeks = 4,
): GuestbookWeeklyTrendBucket[] {
  const safeWeeks = Math.max(1, Math.min(12, Math.floor(weeks || 4)))
  const weekMs = 7 * DAY_MS
  const buckets: GuestbookWeeklyTrendBucket[] = Array.from({ length: safeWeeks }, (_, i) => {
    const revIdx = safeWeeks - 1 - i
    return {
      weekIndex: i + 1,
      label: revIdx === 0 ? '本周' : `${revIdx}周前`,
      messageCount: 0,
      replyCount: 0,
      reactionCount: 0,
      engagementScore: 0,
    }
  })

  for (const msg of messages) {
    const ageMs = Math.max(0, nowMs - msg.created_at)
    const weeksAgo = Math.floor(ageMs / weekMs)
    if (weeksAgo >= safeWeeks) continue
    const bucketIdx = safeWeeks - 1 - weeksAgo
    const b = buckets[bucketIdx]
    if (!b) continue
    b.messageCount += 1
    if (msg.parent_id && msg.parent_id > 0) b.replyCount += 1
    const rx = countMessageReactions(reactions, msg.id)
    b.reactionCount += rx
    b.engagementScore = b.messageCount * 5 + b.replyCount * 8 + b.reactionCount * 6
  }

  return buckets
}

export function exportGuestbookHotSnapshotJson(
  hotItems: readonly HotGuestbookItem<GuestbookMessageLike>[],
  pulse: GuestbookPulseSummary,
  threads: readonly GuestbookThreadTreeAnalysis[] = [],
  honorAuthors: readonly GuestbookAuthorBadgeItem[] = [],
  velocityWindow?: GuestbookVelocityWindow,
): string {
  return JSON.stringify(
    {
      version: 5,
      pulse,
      velocityWindow,
      hotTop: hotItems.map((it) => ({
        rank: it.rank,
        id: it.message.id,
        author: it.message.nickname,
        score: it.score,
        badge: it.badge,
        reactions: it.reactionCount,
        replies: it.replyCount,
      })),
      hotThreads: threads,
      honorAuthors,
    },
    null,
    2,
  )
}

export interface HotnessBreakdown {
  totalScore: number
  risingScore: number
  reactionScore: number
  replyBonus: number
  pinBonus: number
  lengthBonus: number
  recencyBonus: number
  summary: string
}

export function explainGuestbookHotness(
  message: GuestbookMessageLike,
  options: Omit<RankHotGuestbookOptions, 'limit'> = {},
): HotnessBreakdown {
  const scored = scoreGuestbookMessage(message, options)
  const nowMs = options.nowMs ?? Date.now()
  const ageDays = Math.max(0, (nowMs - message.created_at) / DAY_MS)
  const reactionScore = scored.reactionCount * 10
  const replyBonus = scored.replyCount * 8
  const pinBonus = scored.isPinned ? 25 : 0
  const lengthBonus = Math.min(12, Math.floor(message.content.trim().length / 20))
  const recencyBonus = Math.max(0, 8 - Math.floor(ageDays / 7))

  const parts: string[] = []
  if (reactionScore > 0) parts.push(`回应+${reactionScore}`)
  if (replyBonus > 0) parts.push(`回复+${replyBonus}`)
  if (pinBonus > 0) parts.push(`置顶+${pinBonus}`)
  if (lengthBonus > 0) parts.push(`篇幅+${lengthBonus}`)
  if (recencyBonus > 0) parts.push(`时效+${recencyBonus}`)

  return {
    totalScore: scored.score,
    risingScore: scored.risingScore,
    reactionScore,
    replyBonus,
    pinBonus,
    lengthBonus,
    recencyBonus,
    summary: parts.length > 0 ? `热度 ${scored.score}（${parts.join(' · ')}）` : `热度 ${scored.score}`,
  }
}

export interface GuestbookAuthorStreak {
  nickname: string
  currentStreakDays: number
  activeDays: number
  totalMessages: number
  streakLabel: string
}

export function computeAuthorStreaks(
  messages: readonly GuestbookMessageLike[],
  nowMs = Date.now(),
  limit = 10,
): GuestbookAuthorStreak[] {
  if (limit <= 0 || messages.length === 0) return []
  const todayKey = Math.floor(nowMs / DAY_MS)
  const byAuthor = new Map<string, { days: Set<number>; totalMessages: number }>()

  for (const msg of messages) {
    const nick = msg.nickname.trim() || '匿名'
    const dayKey = Math.floor(msg.created_at / DAY_MS)
    const cur = byAuthor.get(nick)
    if (!cur) {
      byAuthor.set(nick, { days: new Set([dayKey]), totalMessages: 1 })
    } else {
      cur.days.add(dayKey)
      cur.totalMessages += 1
    }
  }

  const results: GuestbookAuthorStreak[] = []
  for (const [nickname, data] of byAuthor.entries()) {
    let anchor = data.days.has(todayKey) ? todayKey : data.days.has(todayKey - 1) ? todayKey - 1 : -1
    let currentStreakDays = 0
    if (anchor >= 0) {
      while (data.days.has(anchor)) {
        currentStreakDays += 1
        anchor -= 1
      }
    }
    const streakLabel = currentStreakDays >= 2 ? `🔥${currentStreakDays}天连签` : '✨活跃'
    results.push({
      nickname,
      currentStreakDays,
      activeDays: data.days.size,
      totalMessages: data.totalMessages,
      streakLabel,
    })
  }

  return results
    .sort((a, b) => b.currentStreakDays - a.currentStreakDays || b.activeDays - a.activeDays || b.totalMessages - a.totalMessages)
    .slice(0, limit)
}

export interface GuestbookVelocityWindow {
  windowHours: number
  currentCount: number
  previousCount: number
  deltaPct: number
  trendLabel: string
}

export function computeGuestbookVelocityWindow(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  nowMs = Date.now(),
  windowHours = 24,
): GuestbookVelocityWindow {
  const safeHours = Math.max(1, Math.min(168, Math.floor(windowHours || 24)))
  const windowMs = safeHours * 3_600_000
  const curStart = nowMs - windowMs
  const prevStart = nowMs - windowMs * 2

  let currentCount = 0
  let previousCount = 0

  for (const msg of messages) {
    const weight = 1 + countMessageReactions(reactions, msg.id)
    if (msg.created_at >= curStart && msg.created_at <= nowMs) {
      currentCount += weight
    } else if (msg.created_at >= prevStart && msg.created_at < curStart) {
      previousCount += weight
    }
  }

  let deltaPct = 0
  if (previousCount > 0) {
    deltaPct = Math.round(((currentCount - previousCount) / previousCount) * 100)
  } else if (currentCount > 0) {
    deltaPct = 100
  }

  const trendLabel = deltaPct > 0 ? `📈 +${deltaPct}%` : deltaPct < 0 ? `📉 ${deltaPct}%` : '➖ 持平'
  return {
    windowHours: safeHours,
    currentCount,
    previousCount,
    deltaPct,
    trendLabel,
  }
}

export interface HotMomentumItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  rank: number
  momentumScore: number
  velocityPerHour: number
  recentReplies: number
  reactionCount: number
  momentumLabel: string
}

export interface RankHotMomentumOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  nowMs?: number
  windowHours?: number
  limit?: number
}

export function rankHotMomentum<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: RankHotMomentumOptions = {},
): HotMomentumItem<T>[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []
  const nowMs = options.nowMs ?? Date.now()
  const safeHours = Math.max(1, Math.min(168, Math.floor(options.windowHours ?? 48)))
  const windowMs = safeHours * 3_600_000

  const scored: Omit<HotMomentumItem<T>, 'rank'>[] = []
  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) continue
    const ageMs = Math.max(0, nowMs - msg.created_at)
    if (ageMs > windowMs) continue

    const ageHours = Math.max(1, ageMs / 3_600_000)
    const reactionCount = countMessageReactions(options.reactions, msg.id)
    const recentReplies = resolveReplyCount(options.repliesByParent, msg.id)
    const rawEngagement = reactionCount * 10 + recentReplies * 12 + 4
    const velocityPerHour = Math.round((rawEngagement / ageHours) * 10) / 10
    const decay = Math.max(0.25, 1 - ageMs / (windowMs * 1.2))
    const momentumScore = Math.round(rawEngagement * decay * 10) / 10
    const momentumLabel =
      momentumScore >= 40 ? '🚀 极速飙升' : momentumScore >= 15 ? '📈 稳步攀升' : '✨ 蓄势中'

    scored.push({
      message: msg,
      momentumScore,
      velocityPerHour,
      recentReplies,
      reactionCount,
      momentumLabel,
    })
  }

  return scored
    .sort(
      (a, b) =>
        b.momentumScore - a.momentumScore ||
        b.velocityPerHour - a.velocityPerHour ||
        b.message.created_at - a.message.created_at,
    )
    .slice(0, limit)
    .map((item, idx) => ({ ...item, rank: idx + 1 }))
}

export function applyAuthorDiversityCap<T extends GuestbookMessageLike>(
  items: readonly HotGuestbookItem<T>[],
  maxPerAuthor = 2,
  limit = items.length,
): HotGuestbookItem<T>[] {
  if (maxPerAuthor <= 0 || limit <= 0 || items.length === 0) return []
  const counts = new Map<string, number>()
  const result: HotGuestbookItem<T>[] = []

  for (const item of items) {
    const author = item.message.nickname.trim() || '匿名'
    const cur = counts.get(author) ?? 0
    if (cur >= maxPerAuthor) continue
    counts.set(author, cur + 1)
    result.push({ ...item, rank: result.length + 1 })
    if (result.length >= limit) break
  }

  return result
}

export interface GuestbookHotV6Options extends RankHotGuestbookOptions {
  maxPerAuthor?: number
  momentumLimit?: number
  windowHours?: number
}

export interface GuestbookHotV6Result<T extends GuestbookMessageLike = GuestbookMessage> {
  hotTop: HotGuestbookItem<T>[]
  momentumTop: HotMomentumItem<T>[]
  velocityWindow: GuestbookVelocityWindow
  pulse: GuestbookPulseSummary
  uniqueAuthors: number
  diversityRatioPct: number
}

export function buildGuestbookHotV6<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV6Options = {},
): GuestbookHotV6Result<T> {
  const limit = options.limit ?? 5
  const maxPerAuthor = options.maxPerAuthor ?? 2
  const momentumLimit = options.momentumLimit ?? 3
  const windowHours = options.windowHours ?? 48
  const nowMs = options.nowMs ?? Date.now()

  const rawRanked = rankHotGuestbookMessages(messages, {
    ...options,
    nowMs,
    limit: Math.max(limit * 3, 20),
  })
  const hotTop = applyAuthorDiversityCap(rawRanked, maxPerAuthor, limit)
  const momentumTop = rankHotMomentum(messages, {
    reactions: options.reactions,
    repliesByParent: options.repliesByParent,
    nowMs,
    windowHours,
    limit: momentumLimit,
  })
  const velocityWindow = computeGuestbookVelocityWindow(messages, options.reactions, nowMs, 24)
  const pulse = computeGuestbookPulse(messages, options.reactions, options.repliesByParent, nowMs)

  const uniqueAuthorSet = new Set(hotTop.map((it) => it.message.nickname.trim() || '匿名'))
  const uniqueAuthors = uniqueAuthorSet.size
  const diversityRatioPct = hotTop.length > 0 ? Math.round((uniqueAuthors / hotTop.length) * 100) : 0

  return {
    hotTop,
    momentumTop,
    velocityWindow,
    pulse,
    uniqueAuthors,
    diversityRatioPct,
  }
}

export interface HotResonanceItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  rank: number
  resonanceScore: number
  uniqueRepliers: number
  emojiVariety: number
  replyCount: number
  reactionCount: number
  resonanceLabel: string
}

export interface RankHotResonanceOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  limit?: number
}

function resolveRepliesList(
  repliesByParent: RankHotGuestbookOptions['repliesByParent'],
  messageId: number,
): readonly GuestbookMessageLike[] {
  if (!repliesByParent) return []
  if (typeof (repliesByParent as ReadonlyMap<number, readonly GuestbookMessageLike[]>).get === 'function') {
    return (repliesByParent as ReadonlyMap<number, readonly GuestbookMessageLike[]>).get(messageId) ?? []
  }
  return (repliesByParent as Readonly<Record<number, readonly GuestbookMessageLike[]>>)[messageId] ?? []
}

export function rankHotResonance<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: RankHotResonanceOptions = {},
): HotResonanceItem<T>[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []

  const scored: Omit<HotResonanceItem<T>, 'rank'>[] = []
  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) continue
    const replies = resolveRepliesList(options.repliesByParent, msg.id)
    const replyCount = replies.length
    const uniqueRepliers = new Set(
      replies.map((r) => r.nickname.trim() || '匿名'),
    ).size
    const reactionEntries = options.reactions?.[String(msg.id)]
    const emojiVariety = reactionEntries
      ? Object.values(reactionEntries).filter((v) => v && typeof v.count === 'number' && v.count > 0).length
      : 0
    const reactionCount = countMessageReactions(options.reactions, msg.id)
    const resonanceScore =
      Math.round((uniqueRepliers * 14 + replyCount * 6 + emojiVariety * 8 + reactionCount * 2) * 10) / 10

    if (resonanceScore <= 0) continue

    const resonanceLabel =
      resonanceScore >= 40 ? '🌊 强共鸣' : resonanceScore >= 16 ? '💫 有回响' : '🌱 初萌芽'

    scored.push({
      message: msg,
      resonanceScore,
      uniqueRepliers,
      emojiVariety,
      replyCount,
      reactionCount,
      resonanceLabel,
    })
  }

  return scored
    .sort(
      (a, b) =>
        b.resonanceScore - a.resonanceScore ||
        b.uniqueRepliers - a.uniqueRepliers ||
        b.message.created_at - a.message.created_at,
    )
    .slice(0, limit)
    .map((item, idx) => ({ ...item, rank: idx + 1 }))
}

export interface QuietGemItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  gemScore: number
  contentLength: number
  gemReason: string
}

export interface DiscoverQuietGemsOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  excludeIds?: Iterable<number>
  minLength?: number
  limit?: number
}

export function discoverQuietGems<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: DiscoverQuietGemsOptions = {},
): QuietGemItem<T>[] {
  const limit = options.limit ?? 3
  if (limit <= 0 || messages.length === 0) return []
  const minLength = Math.max(1, options.minLength ?? 16)
  const excluded = new Set(options.excludeIds ?? [])

  const gems: QuietGemItem<T>[] = []
  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) continue
    if (excluded.has(msg.id)) continue
    const cleanLen = msg.content.replace(/\s+/g, ' ').trim().length
    const reactionCount = countMessageReactions(options.reactions, msg.id)
    const replyCount = resolveReplyCount(options.repliesByParent, msg.id)
    if (cleanLen < minLength && reactionCount === 0 && replyCount === 0) continue

    const lengthBonus = Math.min(30, Math.floor(cleanLen / 4))
    const gemScore = lengthBonus + reactionCount * 5 + replyCount * 7
    const gemReason =
      replyCount > 0
        ? '💬 有深度对话'
        : reactionCount > 0
          ? '✨ 有人点赞共鸣'
          : '📝 走心长留言'

    gems.push({
      message: msg,
      gemScore,
      contentLength: cleanLen,
      gemReason,
    })
  }

  return gems
    .sort(
      (a, b) =>
        b.gemScore - a.gemScore ||
        b.contentLength - a.contentLength ||
        b.message.created_at - a.message.created_at,
    )
    .slice(0, limit)
}

export interface GuestbookHotV7Options extends GuestbookHotV6Options {
  resonanceLimit?: number
  quietGemLimit?: number
  minGemLength?: number
}

export interface GuestbookHotV7Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV6Result<T> {
  resonanceTop: HotResonanceItem<T>[]
  quietGems: QuietGemItem<T>[]
  avgResonanceScore: number
  communityHealthLabel: string
}

export function buildGuestbookHotV7<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV7Options = {},
): GuestbookHotV7Result<T> {
  const v6 = buildGuestbookHotV6(messages, options)
  const resonanceLimit = options.resonanceLimit ?? 3
  const quietGemLimit = options.quietGemLimit ?? 3

  const resonanceTop = rankHotResonance(messages, {
    reactions: options.reactions,
    repliesByParent: options.repliesByParent,
    limit: resonanceLimit,
  })

  const excludeIds = new Set(v6.hotTop.map((it) => it.message.id))
  const quietGems = discoverQuietGems(messages, {
    reactions: options.reactions,
    repliesByParent: options.repliesByParent,
    excludeIds,
    minLength: options.minGemLength ?? 16,
    limit: quietGemLimit,
  })

  const avgResonanceScore =
    resonanceTop.length > 0
      ? Math.round(
          (resonanceTop.reduce((sum, item) => sum + item.resonanceScore, 0) / resonanceTop.length) * 10,
        ) / 10
      : 0

  const healthScore = v6.pulse.interactionRatePct * 0.6 + v6.diversityRatioPct * 0.4
  const communityHealthLabel =
    messages.length === 0
      ? '🌙 静谧时刻'
      : healthScore >= 65
        ? '🔥 社区沸腾'
        : healthScore >= 35
          ? '✨ 互动活跃'
          : '🌿 温和交流'

  return {
    ...v6,
    resonanceTop,
    quietGems,
    avgResonanceScore,
    communityHealthLabel,
  }
}

export interface TopicClusterItem {
  topic: string
  messageCount: number
  reactionCount: number
  replyCount: number
  uniqueAuthors: number
  clusterScore: number
  heatLabel: string
  sampleMessageId: number
}

export interface ComputeTopicClustersOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  limit?: number
}

export function computeTopicClusters(
  messages: readonly GuestbookMessageLike[],
  options: ComputeTopicClustersOptions = {},
): TopicClusterItem[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []

  const clusters = new Map<
    string,
    {
      messageCount: number
      reactionCount: number
      replyCount: number
      authors: Set<string>
      bestMsgId: number
      bestMsgScore: number
    }
  >()

  for (const msg of messages) {
    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (!matches) continue
    const uniqueTokens = new Set(matches)
    const rx = countMessageReactions(options.reactions, msg.id)
    const rp = resolveReplyCount(options.repliesByParent, msg.id)
    const msgScore = rx * 10 + rp * 8 + 1
    const author = msg.nickname.trim() || '匿名'

    for (const topic of uniqueTokens) {
      const cur = clusters.get(topic)
      if (!cur) {
        clusters.set(topic, {
          messageCount: 1,
          reactionCount: rx,
          replyCount: rp,
          authors: new Set([author]),
          bestMsgId: msg.id,
          bestMsgScore: msgScore,
        })
      } else {
        cur.messageCount += 1
        cur.reactionCount += rx
        cur.replyCount += rp
        cur.authors.add(author)
        if (msgScore > cur.bestMsgScore) {
          cur.bestMsgScore = msgScore
          cur.bestMsgId = msg.id
        }
      }
    }
  }

  return Array.from(clusters.entries())
    .map(([topic, s]) => {
      const uniqueAuthors = s.authors.size
      const clusterScore = s.messageCount * 10 + s.reactionCount * 6 + s.replyCount * 8 + uniqueAuthors * 5
      const heatLabel =
        clusterScore >= 40 ? '🔥 热门焦点' : clusterScore >= 18 ? '💬 讨论升温' : '🌱 新兴话题'
      return {
        topic,
        messageCount: s.messageCount,
        reactionCount: s.reactionCount,
        replyCount: s.replyCount,
        uniqueAuthors,
        clusterScore,
        heatLabel,
        sampleMessageId: s.bestMsgId,
      }
    })
    .sort((a, b) => b.clusterScore - a.clusterScore || b.messageCount - a.messageCount || a.topic.localeCompare(b.topic, 'zh-CN'))
    .slice(0, limit)
}

export interface DecayHotItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  rank: number
  rawScore: number
  decayedScore: number
  decayFactor: number
  freshnessLabel: string
}

export interface ComputeDecayHotOptions {
  reactions?: ReactionSummaryLike
  pinnedIds?: Iterable<number>
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  nowMs?: number
  halfLifeHours?: number
  limit?: number
}

export function computeDecayAdjustedHotness<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeDecayHotOptions = {},
): DecayHotItem<T>[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []
  const nowMs = options.nowMs ?? Date.now()
  const halfLifeHours = Math.max(1, Math.min(336, options.halfLifeHours ?? 36))
  const pinnedSet = new Set(options.pinnedIds ?? [])

  const scored: Omit<DecayHotItem<T>, 'rank'>[] = []
  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) continue
    const ageHours = Math.max(0, (nowMs - msg.created_at) / 3_600_000)
    const rx = countMessageReactions(options.reactions, msg.id)
    const rp = resolveReplyCount(options.repliesByParent, msg.id)
    const lengthBonus = Math.min(12, Math.floor(msg.content.trim().length / 20))
    const pinBonus = pinnedSet.has(msg.id) ? 12 : 0
    const rawScore = rx * 10 + rp * 8 + lengthBonus + pinBonus
    const decayFactor = Math.round(Math.pow(0.5, ageHours / halfLifeHours) * 1000) / 1000
    const decayedScore = Math.round(rawScore * decayFactor * 10) / 10
    const freshnessLabel =
      ageHours <= 6 ? '⚡ 刚刚爆发' : ageHours <= 24 ? '🔥 当下热议' : '🕰️ 经典余温'

    scored.push({
      message: msg,
      rawScore,
      decayedScore,
      decayFactor,
      freshnessLabel,
    })
  }

  return scored
    .sort(
      (a, b) =>
        b.decayedScore - a.decayedScore ||
        b.rawScore - a.rawScore ||
        b.message.created_at - a.message.created_at,
    )
    .slice(0, limit)
    .map((item, idx) => ({ ...item, rank: idx + 1 }))
}

export interface GuestbookHotV8Options extends GuestbookHotV7Options {
  topicClusterLimit?: number
  decayLimit?: number
  halfLifeHours?: number
}

export interface GuestbookHotV8Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV7Result<T> {
  topicClusters: TopicClusterItem[]
  decayHotTop: DecayHotItem<T>[]
  dominantMoodLabel: string
}

export function buildGuestbookHotV8<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV8Options = {},
): GuestbookHotV8Result<T> {
  const v7 = buildGuestbookHotV7(messages, options)
  const topicClusters = computeTopicClusters(messages, {
    reactions: options.reactions,
    repliesByParent: options.repliesByParent,
    limit: options.topicClusterLimit ?? 4,
  })
  const decayHotTop = computeDecayAdjustedHotness(messages, {
    reactions: options.reactions,
    pinnedIds: options.pinnedIds,
    repliesByParent: options.repliesByParent,
    nowMs: options.nowMs,
    halfLifeHours: options.halfLifeHours ?? 36,
    limit: options.decayLimit ?? 4,
  })
  const dominantMoodLabel =
    topicClusters.length > 0
      ? `${topicClusters[0]!.topic} · ${topicClusters[0]!.heatLabel}`
      : v7.communityHealthLabel

  return {
    ...v7,
    topicClusters,
    decayHotTop,
    dominantMoodLabel,
  }
}

export interface RisingStarAuthorItem {
  nickname: string
  recentMessages: number
  recentEngagement: number
  totalMessages: number
  isNewcomer: boolean
  starScore: number
  starLabel: string
}

export interface ComputeRisingStarsOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  nowMs?: number
  windowDays?: number
  limit?: number
}

export function computeRisingStarAuthors(
  messages: readonly GuestbookMessageLike[],
  options: ComputeRisingStarsOptions = {},
): RisingStarAuthorItem[] {
  const limit = options.limit ?? 4
  if (limit <= 0 || messages.length === 0) return []
  const nowMs = options.nowMs ?? Date.now()
  const windowDays = Math.max(1, Math.min(30, Math.floor(options.windowDays ?? 7)))
  const cutoff = nowMs - windowDays * DAY_MS

  const byAuthor = new Map<
    string,
    {
      recentMessages: number
      recentEngagement: number
      totalMessages: number
      hasOlder: boolean
      latestAt: number
    }
  >()

  for (const msg of messages) {
    const nick = msg.nickname.trim() || '匿名'
    const rx = countMessageReactions(options.reactions, msg.id)
    const rp = resolveReplyCount(options.repliesByParent, msg.id)
    const engagement = 6 + rx * 5 + rp * 6
    const isRecent = msg.created_at >= cutoff && msg.created_at <= nowMs

    const cur = byAuthor.get(nick)
    if (!cur) {
      byAuthor.set(nick, {
        recentMessages: isRecent ? 1 : 0,
        recentEngagement: isRecent ? engagement : 0,
        totalMessages: 1,
        hasOlder: !isRecent,
        latestAt: msg.created_at,
      })
    } else {
      cur.totalMessages += 1
      if (isRecent) {
        cur.recentMessages += 1
        cur.recentEngagement += engagement
      } else {
        cur.hasOlder = true
      }
      if (msg.created_at > cur.latestAt) cur.latestAt = msg.created_at
    }
  }

  const results: Array<RisingStarAuthorItem & { latestAt: number }> = []
  for (const [nickname, s] of byAuthor.entries()) {
    if (s.recentMessages === 0) continue
    const isNewcomer = !s.hasOlder
    const newcomerBonus = isNewcomer ? 10 : 0
    const starScore = s.recentEngagement + s.recentMessages * 4 + newcomerBonus
    const starLabel = isNewcomer && starScore >= 24
      ? '🌟 新星崛起'
      : s.recentMessages >= 2 || starScore >= 22
        ? '🚀 近期活跃'
        : '💫 稳步升温'

    results.push({
      nickname,
      recentMessages: s.recentMessages,
      recentEngagement: s.recentEngagement,
      totalMessages: s.totalMessages,
      isNewcomer,
      starScore,
      starLabel,
      latestAt: s.latestAt,
    })
  }

  return results
    .sort((a, b) => b.starScore - a.starScore || b.recentMessages - a.recentMessages || b.latestAt - a.latestAt)
    .slice(0, limit)
    .map(({ latestAt: _ignore, ...rest }) => rest)
}

export interface GuestbookInteractionBalance {
  rootCount: number
  replyCount: number
  reactionCount: number
  replyToRootRatio: number
  reactionToRootRatio: number
  balanceLabel: string
}

export function computeGuestbookInteractionBalance(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  repliesByParent?: RankHotGuestbookOptions['repliesByParent'],
): GuestbookInteractionBalance {
  if (messages.length === 0) {
    return {
      rootCount: 0,
      replyCount: 0,
      reactionCount: 0,
      replyToRootRatio: 0,
      reactionToRootRatio: 0,
      balanceLabel: '🌱 静待互动',
    }
  }

  const roots = messages.filter((m) => !m.parent_id || m.parent_id <= 0)
  const rootCount = roots.length > 0 ? roots.length : messages.length
  let replyCount = messages.filter((m) => Boolean(m.parent_id && m.parent_id > 0)).length
  if (replyCount === 0 && repliesByParent) {
    for (const r of roots) {
      replyCount += resolveReplyCount(repliesByParent, r.id)
    }
  }

  let reactionCount = 0
  for (const m of messages) {
    reactionCount += countMessageReactions(reactions, m.id)
  }

  const replyToRootRatio = Math.round((replyCount / rootCount) * 100) / 100
  const reactionToRootRatio = Math.round((reactionCount / rootCount) * 100) / 100

  let balanceLabel = '🌱 静待互动'
  if (replyCount > 0 || reactionCount > 0) {
    if (replyCount >= reactionCount * 1.2 && replyCount > 0) {
      balanceLabel = '💬 深度对话型'
    } else if (reactionCount >= replyCount * 1.5 && reactionCount > 0) {
      balanceLabel = '❤️ 表情共鸣型'
    } else {
      balanceLabel = '⚖️ 均衡互动型'
    }
  }

  return {
    rootCount,
    replyCount,
    reactionCount,
    replyToRootRatio,
    reactionToRootRatio,
    balanceLabel,
  }
}

export interface GuestbookHotV9Options extends GuestbookHotV8Options {
  risingStarLimit?: number
  risingStarWindowDays?: number
}

export interface GuestbookHotV9Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV8Result<T> {
  risingStars: RisingStarAuthorItem[]
  interactionBalance: GuestbookInteractionBalance
}

export function buildGuestbookHotV9<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV9Options = {},
): GuestbookHotV9Result<T> {
  const v8 = buildGuestbookHotV8(messages, options)
  const risingStars = computeRisingStarAuthors(messages, {
    reactions: options.reactions,
    repliesByParent: options.repliesByParent,
    nowMs: options.nowMs,
    windowDays: options.risingStarWindowDays ?? 7,
    limit: options.risingStarLimit ?? 4,
  })
  const interactionBalance = computeGuestbookInteractionBalance(
    messages,
    options.reactions,
    options.repliesByParent,
  )

  return {
    ...v8,
    risingStars,
    interactionBalance,
  }
}

export interface TopicMomentumItem {
  topic: string
  recentCount: number
  olderCount: number
  totalCount: number
  momentumScore: number
  trendLabel: string
}

export interface ComputeTopicMomentumOptions {
  reactions?: ReactionSummaryLike
  nowMs?: number
  windowDays?: number
  limit?: number
}

export function computeTopicMomentum(
  messages: readonly GuestbookMessageLike[],
  options: ComputeTopicMomentumOptions = {},
): TopicMomentumItem[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []
  const nowMs = options.nowMs ?? Date.now()
  const windowDays = Math.max(1, options.windowDays ?? 7)
  const cutoff = nowMs - windowDays * DAY_MS

  const byTopic = new Map<
    string,
    { recentCount: number; olderCount: number; reactionWeight: number }
  >()

  for (const msg of messages) {
    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (!matches || matches.length === 0) continue
    const uniqueTags = new Set(matches)
    const isRecent = msg.created_at >= cutoff && msg.created_at <= nowMs
    const rx = countMessageReactions(options.reactions, msg.id)

    for (const topic of uniqueTags) {
      const cur = byTopic.get(topic) ?? { recentCount: 0, olderCount: 0, reactionWeight: 0 }
      if (isRecent) {
        cur.recentCount += 1
      } else {
        cur.olderCount += 1
      }
      cur.reactionWeight += rx
      byTopic.set(topic, cur)
    }
  }

  const results: TopicMomentumItem[] = []
  for (const [topic, stat] of byTopic.entries()) {
    const totalCount = stat.recentCount + stat.olderCount
    const delta = stat.recentCount - stat.olderCount
    const momentumScore = stat.recentCount * 10 + Math.max(0, delta) * 6 + stat.reactionWeight * 2 + totalCount
    const trendLabel =
      stat.recentCount >= 2 && stat.recentCount > stat.olderCount
        ? '🚀 飙升'
        : stat.recentCount > 0 && stat.recentCount >= stat.olderCount
          ? '📈 升温'
          : '🔁 延续'

    results.push({
      topic,
      recentCount: stat.recentCount,
      olderCount: stat.olderCount,
      totalCount,
      momentumScore,
      trendLabel,
    })
  }

  return results
    .sort((a, b) => b.momentumScore - a.momentumScore || b.recentCount - a.recentCount || b.totalCount - a.totalCount)
    .slice(0, limit)
}

export interface AuthorReciprocityItem {
  nickname: string
  repliesGiven: number
  repliesReceived: number
  mutualPartners: number
  reciprocityScore: number
  reciprocityLabel: string
}

export interface ComputeAuthorReciprocityOptions {
  limit?: number
}

export function computeAuthorReciprocity(
  messages: readonly GuestbookMessageLike[],
  options: ComputeAuthorReciprocityOptions = {},
): AuthorReciprocityItem[] {
  const limit = options.limit ?? 4
  if (limit <= 0 || messages.length === 0) return []

  const authorById = new Map<number, string>()
  for (const msg of messages) {
    authorById.set(msg.id, msg.nickname.trim() || '匿名')
  }

  const stats = new Map<
    string,
    {
      repliesGiven: number
      repliesReceived: number
      givenTo: Set<string>
      receivedFrom: Set<string>
    }
  >()

  const ensure = (nick: string) => {
    let cur = stats.get(nick)
    if (!cur) {
      cur = { repliesGiven: 0, repliesReceived: 0, givenTo: new Set(), receivedFrom: new Set() }
      stats.set(nick, cur)
    }
    return cur
  }

  for (const msg of messages) {
    if (!msg.parent_id || msg.parent_id <= 0) continue
    const parentAuthor = authorById.get(msg.parent_id)
    if (!parentAuthor) continue
    const replyAuthor = msg.nickname.trim() || '匿名'
    if (replyAuthor === parentAuthor) continue

    const giver = ensure(replyAuthor)
    giver.repliesGiven += 1
    giver.givenTo.add(parentAuthor)

    const receiver = ensure(parentAuthor)
    receiver.repliesReceived += 1
    receiver.receivedFrom.add(replyAuthor)
  }

  const results: AuthorReciprocityItem[] = []
  for (const [nickname, s] of stats.entries()) {
    const total = s.repliesGiven + s.repliesReceived
    if (total === 0) continue
    let mutualPartners = 0
    for (const partner of s.givenTo) {
      if (s.receivedFrom.has(partner)) mutualPartners += 1
    }
    const reciprocityScore =
      mutualPartners * 15 + Math.min(s.repliesGiven, s.repliesReceived) * 8 + total * 2
    const reciprocityLabel =
      mutualPartners >= 1 && reciprocityScore >= 20
        ? '🤝 双向奔赴'
        : total >= 2
          ? '💬 积极互动'
          : '🌱 初次搭话'

    results.push({
      nickname,
      repliesGiven: s.repliesGiven,
      repliesReceived: s.repliesReceived,
      mutualPartners,
      reciprocityScore,
      reciprocityLabel,
    })
  }

  return results
    .sort(
      (a, b) =>
        b.reciprocityScore - a.reciprocityScore ||
        b.mutualPartners - a.mutualPartners ||
        b.repliesGiven + b.repliesReceived - (a.repliesGiven + a.repliesReceived),
    )
    .slice(0, limit)
}

export interface GuestbookHotV10Options extends GuestbookHotV9Options {
  topicMomentumLimit?: number
  topicMomentumWindowDays?: number
  reciprocityLimit?: number
}

export interface GuestbookHotV10Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV9Result<T> {
  topicMomentum: TopicMomentumItem[]
  authorReciprocity: AuthorReciprocityItem[]
}

export function buildGuestbookHotV10<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV10Options = {},
): GuestbookHotV10Result<T> {
  const v9 = buildGuestbookHotV9(messages, options)
  const topicMomentum = computeTopicMomentum(messages, {
    reactions: options.reactions,
    nowMs: options.nowMs,
    windowDays: options.topicMomentumWindowDays ?? 7,
    limit: options.topicMomentumLimit ?? 5,
  })
  const authorReciprocity = computeAuthorReciprocity(messages, {
    limit: options.reciprocityLimit ?? 4,
  })

  return {
    ...v9,
    topicMomentum,
    authorReciprocity,
  }
}

// ============================================================================
// Guestbook Hotlist v11: Interaction Density & Windvane Summary
// ============================================================================

export interface InteractionDensityDay {
  date: string
  posts: number
  replies: number
  reactions: number
  density: number
}

export interface InteractionDensityResult {
  windowDays: number
  totalPosts: number
  totalReplies: number
  totalReactions: number
  averageDensity: number
  densityLabel: '🔥 高密度热聊' | '💬 稳步互动' | '🌱 轻度冒泡'
  peakDay: InteractionDensityDay | null
  days: InteractionDensityDay[]
}

export function computeInteractionDensity<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: {
    reactions?: GuestbookReactionMap
    nowMs?: number
    windowDays?: number
  } = {},
): InteractionDensityResult {
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? 7))
  const nowMs = options.nowMs ?? Date.now()
  const dayMs = 86_400_000
  const todayStartMs = Math.floor(nowMs / dayMs) * dayMs
  const windowStartMs = todayStartMs - (windowDays - 1) * dayMs

  const buckets = new Map<string, { posts: number; replies: number; reactions: number }>()
  for (let i = 0; i < windowDays; i++) {
    const d = new Date(windowStartMs + i * dayMs).toISOString().slice(0, 10)
    buckets.set(d, { posts: 0, replies: 0, reactions: 0 })
  }

  let totalPosts = 0
  let totalReplies = 0
  let totalReactions = 0

  for (const msg of messages) {
    const ts = typeof msg.created_at === 'number' ? msg.created_at : (msg.created_at ? Date.parse(msg.created_at) : NaN)
    if (!Number.isFinite(ts) || ts < windowStartMs || ts > nowMs + dayMs) continue
    const dateKey = new Date(ts).toISOString().slice(0, 10)
    const bucket = buckets.get(dateKey)
    if (!bucket) continue

    const isReply = Boolean(msg.parent_id && msg.parent_id > 0)
    const reactCount = countMessageReactions(options.reactions, msg.id)
    if (isReply) {
      bucket.replies += 1
      totalReplies += 1
    } else {
      bucket.posts += 1
      totalPosts += 1
    }
    bucket.reactions += reactCount
    totalReactions += reactCount
  }

  const days: InteractionDensityDay[] = []
  let peakDay: InteractionDensityDay | null = null

  for (const [date, b] of buckets.entries()) {
    const interactions = b.replies + b.reactions
    const density =
      b.posts > 0
        ? Math.round((interactions / b.posts) * 100) / 100
        : interactions > 0
          ? interactions
          : 0
    const item: InteractionDensityDay = {
      date,
      posts: b.posts,
      replies: b.replies,
      reactions: b.reactions,
      density,
    }
    days.push(item)
    if (
      b.posts + interactions > 0 &&
      (!peakDay ||
        item.density > peakDay.density ||
        (item.density === peakDay.density &&
          item.replies + item.reactions > peakDay.replies + peakDay.reactions))
    ) {
      peakDay = item
    }
  }

  const totalInteractions = totalReplies + totalReactions
  const averageDensity =
    totalPosts > 0
      ? Math.round((totalInteractions / totalPosts) * 100) / 100
      : totalInteractions > 0
        ? totalInteractions
        : 0

  const densityLabel: InteractionDensityResult['densityLabel'] =
    averageDensity >= 2.5
      ? '🔥 高密度热聊'
      : averageDensity >= 1
        ? '💬 稳步互动'
        : '🌱 轻度冒泡'

  return {
    windowDays,
    totalPosts,
    totalReplies,
    totalReactions,
    averageDensity,
    densityLabel,
    peakDay,
    days,
  }
}

export interface HotlistWindvaneResult {
  tone: '🔥 沸腾讨论' | '✨ 话题聚焦' | '🌿 温和交流'
  leadTopic: string | null
  leadAuthor: string | null
  summaryText: string
}

export function computeHotlistWindvane<T extends GuestbookMessageLike>(
  v10: GuestbookHotV10Result<T>,
  density: InteractionDensityResult,
): HotlistWindvaneResult {
  const leadTopic = v10.topicMomentum?.[0]?.topic ?? null
  const leadAuthor =
    v10.authorReciprocity?.[0]?.nickname ?? null

  const tone: HotlistWindvaneResult['tone'] =
    density.averageDensity >= 2.5 || (v10.topicMomentum?.[0]?.momentumScore ?? 0) >= 20
      ? '🔥 沸腾讨论'
      : leadTopic || (v10.hotTop?.length ?? 0) >= 3
        ? '✨ 话题聚焦'
        : '🌿 温和交流'

  const parts: string[] = [tone]
  if (leadTopic) parts.push(`焦点 ${leadTopic}`)
  if (leadAuthor) parts.push(`活跃 @${leadAuthor}`)
  parts.push(`近${density.windowDays}天互动密度 ${density.averageDensity}`)

  return {
    tone,
    leadTopic,
    leadAuthor,
    summaryText: parts.join(' · '),
  }
}

export interface GuestbookHotV11Options extends GuestbookHotV10Options {
  densityWindowDays?: number
}

export interface GuestbookHotV11Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV10Result<T> {
  interactionDensity: InteractionDensityResult
  windvane: HotlistWindvaneResult
}

export function buildGuestbookHotV11<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV11Options = {},
): GuestbookHotV11Result<T> {
  const v10 = buildGuestbookHotV10(messages, options)
  const interactionDensity = computeInteractionDensity(messages, {
    reactions: options.reactions,
    nowMs: options.nowMs,
    windowDays: options.densityWindowDays ?? 7,
  })
  const windvane = computeHotlistWindvane(v10, interactionDensity)

  return {
    ...v10,
    interactionDensity,
    windvane,
  }
}

export interface RisingEntryVelocityItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  ageHours: number
  reactionCount: number
  replyCount: number
  velocityScore: number
  velocityLabel: '🚀 极速蹿升' | '📈 稳定升温' | '✨ 新鲜冒泡'
}

export function computeRisingEntryVelocity<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: {
    reactions?: ReactionSummaryLike
    repliesByParent?: RankHotGuestbookOptions['repliesByParent']
    nowMs?: number
    windowHours?: number
    limit?: number
  } = {},
): RisingEntryVelocityItem<T>[] {
  const windowHours = Math.max(1, Math.floor(options.windowHours ?? 72))
  const limit = Math.max(1, Math.floor(options.limit ?? 5))
  const nowMs = options.nowMs ?? Date.now()
  const windowMs = windowHours * 3_600_000

  const replyCounts = new Map<number, number>()
  if (!options.repliesByParent) {
    for (const msg of messages) {
      if (msg.parent_id && msg.parent_id > 0) {
        replyCounts.set(msg.parent_id, (replyCounts.get(msg.parent_id) ?? 0) + 1)
      }
    }
  }

  const items: RisingEntryVelocityItem<T>[] = []
  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) continue
    const ts = typeof msg.created_at === 'number' ? msg.created_at : (msg.created_at ? Date.parse(msg.created_at) : NaN)
    if (!Number.isFinite(ts) || ts > nowMs || nowMs - ts > windowMs) continue

    const ageHours = Math.max(1, Math.round(((nowMs - ts) / 3_600_000) * 10) / 10)
    const reactionCount = countMessageReactions(options.reactions, msg.id)
    const replyCount = options.repliesByParent
      ? resolveReplyCount(options.repliesByParent, msg.id)
      : (replyCounts.get(msg.id) ?? 0)
    const rawEngagement = reactionCount * 2 + replyCount * 3 + 1
    const velocityScore = Math.round((rawEngagement / Math.pow(ageHours + 2, 0.7)) * 100) / 100
    const velocityLabel: RisingEntryVelocityItem<T>['velocityLabel'] =
      velocityScore >= 2.5
        ? '🚀 极速蹿升'
        : velocityScore >= 1
          ? '📈 稳定升温'
          : '✨ 新鲜冒泡'

    items.push({
      message: msg,
      ageHours,
      reactionCount,
      replyCount,
      velocityScore,
      velocityLabel,
    })
  }

  items.sort((a, b) => {
    if (b.velocityScore !== a.velocityScore) return b.velocityScore - a.velocityScore
    if (a.ageHours !== b.ageHours) return a.ageHours - b.ageHours
    return b.message.id - a.message.id
  })

  return items.slice(0, limit)
}

export interface AuthorHeatBreakdownItem {
  nickname: string
  postCount: number
  replyCount: number
  reactionReceived: number
  topTopics: string[]
  heatScore: number
  heatSharePct: number
}

export function computeAuthorHeatBreakdown<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: {
    reactions?: ReactionSummaryLike
    limit?: number
  } = {},
): AuthorHeatBreakdownItem[] {
  const limit = Math.max(1, Math.floor(options.limit ?? 5))
  const byAuthor = new Map<
    string,
    { postCount: number; replyCount: number; reactionReceived: number; topics: Map<string, number> }
  >()

  for (const msg of messages) {
    const nickname = (msg.nickname || '匿名').trim() || '匿名'
    let entry = byAuthor.get(nickname)
    if (!entry) {
      entry = { postCount: 0, replyCount: 0, reactionReceived: 0, topics: new Map() }
      byAuthor.set(nickname, entry)
    }
    if (msg.parent_id && msg.parent_id > 0) {
      entry.replyCount += 1
    } else {
      entry.postCount += 1
    }
    entry.reactionReceived += countMessageReactions(options.reactions, msg.id)

    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (matches) {
      for (const tag of matches) {
        entry.topics.set(tag, (entry.topics.get(tag) ?? 0) + 1)
      }
    }
  }

  const rawList = Array.from(byAuthor.entries()).map(([nickname, data]) => {
    const heatScore =
      Math.round((data.postCount * 2 + data.replyCount * 2.5 + data.reactionReceived * 1.5) * 100) / 100
    const topTopics = Array.from(data.topics.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 2)
      .map(([t]) => t)
    return {
      nickname,
      postCount: data.postCount,
      replyCount: data.replyCount,
      reactionReceived: data.reactionReceived,
      topTopics,
      heatScore,
    }
  })

  const totalHeat = rawList.reduce((sum, item) => sum + item.heatScore, 0)

  rawList.sort((a, b) => {
    if (b.heatScore !== a.heatScore) return b.heatScore - a.heatScore
    if (b.postCount !== a.postCount) return b.postCount - a.postCount
    return a.nickname.localeCompare(b.nickname)
  })

  return rawList.slice(0, limit).map((item) => ({
    ...item,
    heatSharePct: totalHeat > 0 ? Math.round((item.heatScore / totalHeat) * 1000) / 10 : 0,
  }))
}

export interface GuestbookHotV12Options extends GuestbookHotV11Options {
  risingWindowHours?: number
  risingLimit?: number
  authorHeatLimit?: number
}

export interface GuestbookHotV12Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV11Result<T> {
  risingEntries: RisingEntryVelocityItem<T>[]
  authorHeatBreakdown: AuthorHeatBreakdownItem[]
  v12Summary: {
    risingCount: number
    topVelocityAuthor: string | null
    topHeatAuthor: string | null
  }
}

export function buildGuestbookHotV12<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV12Options = {},
): GuestbookHotV12Result<T> {
  const v11 = buildGuestbookHotV11(messages, options)
  const risingEntries = computeRisingEntryVelocity(messages, {
    reactions: options.reactions,
    repliesByParent: options.repliesByParent,
    nowMs: options.nowMs,
    windowHours: options.risingWindowHours ?? 72,
    limit: options.risingLimit ?? 5,
  })
  const authorHeatBreakdown = computeAuthorHeatBreakdown(messages, {
    reactions: options.reactions,
    limit: options.authorHeatLimit ?? 5,
  })

  return {
    ...v11,
    risingEntries,
    authorHeatBreakdown,
    v12Summary: {
      risingCount: risingEntries.length,
      topVelocityAuthor: risingEntries[0] ? (risingEntries[0].message.nickname || '匿名') : null,
      topHeatAuthor: authorHeatBreakdown[0]?.nickname ?? null,
    },
  }
}

export interface TopicMomentumStreakItem {
  topic: string
  activeDays: number
  consecutiveDays: number
  totalMentions: number
  uniqueAuthors: number
  streakLabel: '🔥 连续霸榜' | '⚡ 持续升温' | '💬 近期活跃'
}

export function computeTopicMomentumStreak<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: {
    nowMs?: number
    windowDays?: number
    limit?: number
  } = {},
): TopicMomentumStreakItem[] {
  const nowMs = options.nowMs ?? Date.now()
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? 14))
  const limit = Math.max(1, Math.floor(options.limit ?? 5))
  const dayMs = 86_400_000
  const todayIndex = Math.floor(nowMs / dayMs)
  const minDayIndex = todayIndex - windowDays + 1

  const byTopic = new Map<
    string,
    { days: Set<number>; authors: Set<string>; totalMentions: number }
  >()

  for (const msg of messages) {
    const ts =
      typeof msg.created_at === 'number'
        ? msg.created_at
        : msg.created_at
          ? Date.parse(msg.created_at)
          : NaN
    if (!Number.isFinite(ts) || ts > nowMs) continue
    const dayIdx = Math.floor(ts / dayMs)
    if (dayIdx < minDayIndex) continue

    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (!matches || matches.length === 0) continue

    const author = (msg.nickname || '匿名').trim() || '匿名'
    for (const rawTag of matches) {
      let entry = byTopic.get(rawTag)
      if (!entry) {
        entry = { days: new Set(), authors: new Set(), totalMentions: 0 }
        byTopic.set(rawTag, entry)
      }
      entry.days.add(dayIdx)
      entry.authors.add(author)
      entry.totalMentions += 1
    }
  }

  const items: TopicMomentumStreakItem[] = []
  for (const [topic, data] of byTopic.entries()) {
    let consecutiveDays = 0
    let cursor = data.days.has(todayIndex) ? todayIndex : todayIndex - 1
    while (data.days.has(cursor)) {
      consecutiveDays += 1
      cursor -= 1
    }

    const activeDays = data.days.size
    const streakLabel: TopicMomentumStreakItem['streakLabel'] =
      consecutiveDays >= 3
        ? '🔥 连续霸榜'
        : consecutiveDays >= 2 || activeDays >= 3
          ? '⚡ 持续升温'
          : '💬 近期活跃'

    items.push({
      topic,
      activeDays,
      consecutiveDays,
      totalMentions: data.totalMentions,
      uniqueAuthors: data.authors.size,
      streakLabel,
    })
  }

  items.sort((a, b) => {
    if (b.consecutiveDays !== a.consecutiveDays) return b.consecutiveDays - a.consecutiveDays
    if (b.totalMentions !== a.totalMentions) return b.totalMentions - a.totalMentions
    if (b.uniqueAuthors !== a.uniqueAuthors) return b.uniqueAuthors - a.uniqueAuthors
    return a.topic.localeCompare(b.topic)
  })

  return items.slice(0, limit)
}

export interface GuestbookV13Digest {
  totalMessages: number
  topLevelCount: number
  replyCount: number
  uniqueAuthors: number
  topTopic: string | null
  hottestHourLabel: string
  digestText: string
}

export function computeGuestbookV13Digest<T extends GuestbookMessageLike>(
  messages: readonly T[],
): GuestbookV13Digest {
  if (messages.length === 0) {
    return {
      totalMessages: 0,
      topLevelCount: 0,
      replyCount: 0,
      uniqueAuthors: 0,
      topTopic: null,
      hottestHourLabel: '暂无',
      digestText: '暂无留言动态',
    }
  }

  let topLevelCount = 0
  let replyCount = 0
  const authors = new Set<string>()
  const topicCounts = new Map<string, number>()
  const hourCounts = new Array<number>(24).fill(0)

  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) {
      replyCount += 1
    } else {
      topLevelCount += 1
    }
    authors.add((msg.nickname || '匿名').trim() || '匿名')

    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (matches) {
      for (const tag of matches) {
        topicCounts.set(tag, (topicCounts.get(tag) ?? 0) + 1)
      }
    }

    const ts =
      typeof msg.created_at === 'number'
        ? msg.created_at
        : msg.created_at
          ? Date.parse(msg.created_at)
          : NaN
    if (Number.isFinite(ts)) {
      const hour = new Date(ts).getUTCHours()
      hourCounts[hour] += 1
    }
  }

  let topTopic: string | null = null
  let topTopicCount = 0
  for (const [topic, count] of topicCounts.entries()) {
    if (count > topTopicCount || (count === topTopicCount && topTopic && topic < topTopic)) {
      topTopic = topic
      topTopicCount = count
    }
  }

  let bestHour = 0
  let bestHourCount = -1
  for (let h = 0; h < 24; h += 1) {
    if (hourCounts[h] > bestHourCount) {
      bestHourCount = hourCounts[h]
      bestHour = h
    }
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  const hottestHourLabel =
    bestHourCount > 0 ? `${pad(bestHour)}:00-${pad((bestHour + 1) % 24)}:00` : '暂无'

  const topicPart = topTopic ? `，热门话题 ${topTopic}` : ''
  const digestText = `共 ${messages.length} 条留言（${topLevelCount} 主贴 / ${replyCount} 回复），${authors.size} 位访客参与${topicPart}`

  return {
    totalMessages: messages.length,
    topLevelCount,
    replyCount,
    uniqueAuthors: authors.size,
    topTopic,
    hottestHourLabel,
    digestText,
  }
}

export interface GuestbookHotV13Options extends GuestbookHotV12Options {
  topicStreakWindowDays?: number
  topicStreakLimit?: number
}

export interface GuestbookHotV13Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV12Result<T> {
  topicStreaks: TopicMomentumStreakItem[]
  v13Digest: GuestbookV13Digest
  v13Summary: {
    activeTopicCount: number
    topStreakTopic: string | null
    digestText: string
  }
}

export function buildGuestbookHotV13<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV13Options = {},
): GuestbookHotV13Result<T> {
  const v12 = buildGuestbookHotV12(messages, options)
  const topicStreaks = computeTopicMomentumStreak(messages, {
    nowMs: options.nowMs,
    windowDays: options.topicStreakWindowDays ?? 14,
    limit: options.topicStreakLimit ?? 5,
  })
  const v13Digest = computeGuestbookV13Digest(messages)

  return {
    ...v12,
    topicStreaks,
    v13Digest,
    v13Summary: {
      activeTopicCount: topicStreaks.length,
      topStreakTopic: topicStreaks[0]?.topic ?? null,
      digestText: v13Digest.digestText,
    },
  }
}

export interface GuestbookAuthorEngagementItem {
  nickname: string
  messageCount: number
  replyCount: number
  reactionsReceived: number
  repliesReceived: number
  engagementScore: number
  tierLabel: '🌟 互动之星' | '💬 热心访客' | '🌱 新晋留言'
}

export interface ComputeAuthorEngagementOptions {
  reactions?: ReactionSummaryLike
  limit?: number
}

export function computeAuthorEngagementLeaderboard<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeAuthorEngagementOptions = {},
): GuestbookAuthorEngagementItem[] {
  if (messages.length === 0) return []

  const reactions = options.reactions ?? {}
  const limit = Math.max(1, options.limit ?? 5)

  const replyCountByParent = new Map<number, number>()
  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) {
      replyCountByParent.set(msg.parent_id, (replyCountByParent.get(msg.parent_id) ?? 0) + 1)
    }
  }

  const byAuthor = new Map<
    string,
    {
      messageCount: number
      replyCount: number
      reactionsReceived: number
      repliesReceived: number
    }
  >()

  for (const msg of messages) {
    const nickname = (msg.nickname || '匿名').trim() || '匿名'
    let entry = byAuthor.get(nickname)
    if (!entry) {
      entry = {
        messageCount: 0,
        replyCount: 0,
        reactionsReceived: 0,
        repliesReceived: 0,
      }
      byAuthor.set(nickname, entry)
    }

    if (msg.parent_id && msg.parent_id > 0) {
      entry.replyCount += 1
    } else {
      entry.messageCount += 1
      entry.repliesReceived += replyCountByParent.get(msg.id) ?? 0
    }

    const msgReactions = reactions[String(msg.id)]
    if (msgReactions) {
      for (const r of Object.values(msgReactions)) {
        entry.reactionsReceived += Math.max(0, r?.count ?? 0)
      }
    }
  }

  const items: GuestbookAuthorEngagementItem[] = []
  for (const [nickname, data] of byAuthor.entries()) {
    const engagementScore = Math.round(
      (data.messageCount * 3 +
        data.replyCount * 2 +
        data.reactionsReceived * 2 +
        data.repliesReceived * 2.5) *
        10,
    ) / 10

    const tierLabel: GuestbookAuthorEngagementItem['tierLabel'] =
      engagementScore >= 15
        ? '🌟 互动之星'
        : engagementScore >= 5
          ? '💬 热心访客'
          : '🌱 新晋留言'

    items.push({
      nickname,
      messageCount: data.messageCount,
      replyCount: data.replyCount,
      reactionsReceived: data.reactionsReceived,
      repliesReceived: data.repliesReceived,
      engagementScore,
      tierLabel,
    })
  }

  items.sort((a, b) => {
    if (b.engagementScore !== a.engagementScore) return b.engagementScore - a.engagementScore
    if (b.reactionsReceived !== a.reactionsReceived) return b.reactionsReceived - a.reactionsReceived
    if (b.messageCount !== a.messageCount) return b.messageCount - a.messageCount
    return a.nickname.localeCompare(b.nickname)
  })

  return items.slice(0, limit)
}

export interface GuestbookV14Highlights {
  topEngagedAuthor: string | null
  mostDiscussedSnippet: string | null
  avgRepliesPerThread: number
  engagementRatePct: number
  highlightText: string
}

export function computeGuestbookV14Highlights<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: { reactions?: ReactionSummaryLike } = {},
): GuestbookV14Highlights {
  if (messages.length === 0) {
    return {
      topEngagedAuthor: null,
      mostDiscussedSnippet: null,
      avgRepliesPerThread: 0,
      engagementRatePct: 0,
      highlightText: '暂无互动亮点',
    }
  }

  const reactions = options.reactions ?? {}
  const replyCountByParent = new Map<number, number>()
  const topLevelMessages: T[] = []

  for (const msg of messages) {
    if (msg.parent_id && msg.parent_id > 0) {
      replyCountByParent.set(msg.parent_id, (replyCountByParent.get(msg.parent_id) ?? 0) + 1)
    } else {
      topLevelMessages.push(msg)
    }
  }

  let totalRepliesOnTopLevel = 0
  let engagedThreads = 0
  let bestThread: T | null = null
  let bestThreadScore = -1

  for (const msg of topLevelMessages) {
    const replies = replyCountByParent.get(msg.id) ?? 0
    totalRepliesOnTopLevel += replies

    let reactionTotal = 0
    const msgReactions = reactions[String(msg.id)]
    if (msgReactions) {
      for (const r of Object.values(msgReactions)) {
        reactionTotal += Math.max(0, r?.count ?? 0)
      }
    }

    if (replies > 0 || reactionTotal > 0) {
      engagedThreads += 1
    }

    const threadScore = replies * 2 + reactionTotal
    if (threadScore > bestThreadScore) {
      bestThreadScore = threadScore
      bestThread = msg
    }
  }

  const avgRepliesPerThread =
    topLevelMessages.length > 0
      ? Math.round((totalRepliesOnTopLevel / topLevelMessages.length) * 100) / 100
      : 0

  const engagementRatePct =
    topLevelMessages.length > 0
      ? Math.round((engagedThreads / topLevelMessages.length) * 1000) / 10
      : 0

  const leaderboard = computeAuthorEngagementLeaderboard(messages, { reactions, limit: 1 })
  const topEngagedAuthor = leaderboard[0]?.nickname ?? null

  const rawSnippet = bestThread?.content?.replace(/\s+/g, ' ').trim() ?? ''
  const mostDiscussedSnippet = rawSnippet
    ? rawSnippet.length > 32
      ? `${rawSnippet.slice(0, 32)}…`
      : rawSnippet
    : null

  const authorPart = topEngagedAuthor ? `互动之星：${topEngagedAuthor}，` : ''
  const highlightText = `${authorPart}线程均回复 ${avgRepliesPerThread.toFixed(2)} 条，互动率 ${engagementRatePct.toFixed(1)}%`

  return {
    topEngagedAuthor,
    mostDiscussedSnippet,
    avgRepliesPerThread,
    engagementRatePct,
    highlightText,
  }
}

export interface GuestbookHotV14Options extends GuestbookHotV13Options {
  authorEngagementLimit?: number
}

export interface GuestbookHotV14Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV13Result<T> {
  authorEngagement: GuestbookAuthorEngagementItem[]
  v14Highlights: GuestbookV14Highlights
  v14Summary: {
    engagedAuthorCount: number
    topEngagedAuthor: string | null
    highlightText: string
  }
}

export function buildGuestbookHotV14<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV14Options = {},
): GuestbookHotV14Result<T> {
  const v13 = buildGuestbookHotV13(messages, options)
  const authorEngagement = computeAuthorEngagementLeaderboard(messages, {
    reactions: options.reactions,
    limit: options.authorEngagementLimit ?? 5,
  })
  const v14Highlights = computeGuestbookV14Highlights(messages, {
    reactions: options.reactions,
  })

  return {
    ...v13,
    authorEngagement,
    v14Highlights,
    v14Summary: {
      engagedAuthorCount: authorEngagement.length,
      topEngagedAuthor: v14Highlights.topEngagedAuthor,
      highlightText: v14Highlights.highlightText,
    },
  }
}

export interface GuestbookReplyChainMomentumItem {
  rootId: number
  nickname: string
  snippet: string
  directReplies: number
  totalReplies: number
  maxDepth: number
  uniqueParticipants: number
  reactionCount: number
  recentActivityCount: number
  momentumScore: number
  momentumLabel: '🔥 高能讨论' | '💬 持续升温' | '🌱 刚刚起步'
}

export interface ComputeReplyChainMomentumOptions {
  reactions?: ReactionSummaryLike
  nowMs?: number
  recentWindowHours?: number
  limit?: number
}

export function computeReplyChainMomentum<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeReplyChainMomentumOptions = {},
): GuestbookReplyChainMomentumItem[] {
  if (messages.length === 0) return []

  const reactions = options.reactions ?? {}
  const nowMs = options.nowMs ?? Date.now()
  const recentWindowMs = Math.max(1, options.recentWindowHours ?? 24) * 3_600_000
  const recentCutoff = nowMs - recentWindowMs
  const limit = Math.max(1, options.limit ?? 5)

  const byId = new Map<number, T>()
  const childrenByParent = new Map<number, T[]>()
  const roots: T[] = []

  for (const msg of messages) {
    byId.set(msg.id, msg)
    if (msg.parent_id && msg.parent_id > 0) {
      const list = childrenByParent.get(msg.parent_id)
      if (list) list.push(msg)
      else childrenByParent.set(msg.parent_id, [msg])
    } else {
      roots.push(msg)
    }
  }

  const items: GuestbookReplyChainMomentumItem[] = []

  for (const root of roots) {
    const directReplies = childrenByParent.get(root.id)?.length ?? 0
    let totalReplies = 0
    let maxDepth = 0
    const participants = new Set<string>()
    participants.add((root.nickname || '匿名').trim() || '匿名')

    let reactionCount = countMessageReactions(reactions, root.id)
    let recentActivityCount = root.created_at >= recentCutoff ? 1 : 0

    const stack: { node: T; depth: number }[] = (childrenByParent.get(root.id) ?? []).map((child) => ({
      node: child,
      depth: 1,
    }))
    const visited = new Set<number>([root.id])

    while (stack.length > 0) {
      const current = stack.pop()!
      if (visited.has(current.node.id)) continue
      visited.add(current.node.id)

      totalReplies += 1
      if (current.depth > maxDepth) maxDepth = current.depth
      participants.add((current.node.nickname || '匿名').trim() || '匿名')
      reactionCount += countMessageReactions(reactions, current.node.id)
      if (current.node.created_at >= recentCutoff) {
        recentActivityCount += 1
      }

      const nextChildren = childrenByParent.get(current.node.id)
      if (nextChildren) {
        for (const child of nextChildren) {
          if (!visited.has(child.id)) {
            stack.push({ node: child, depth: current.depth + 1 })
          }
        }
      }
    }

    const uniqueParticipants = participants.size
    const momentumScore =
      Math.round(
        (totalReplies * 2.5 +
          maxDepth * 3 +
          uniqueParticipants * 2 +
          reactionCount * 1.5 +
          recentActivityCount * 2) *
          10,
      ) / 10

    const momentumLabel: GuestbookReplyChainMomentumItem['momentumLabel'] =
      momentumScore >= 20
        ? '🔥 高能讨论'
        : momentumScore >= 8
          ? '💬 持续升温'
          : '🌱 刚刚起步'

    const rawSnippet = root.content?.replace(/\s+/g, ' ').trim() ?? ''
    const snippet = rawSnippet.length > 32 ? `${rawSnippet.slice(0, 32)}…` : rawSnippet

    items.push({
      rootId: root.id,
      nickname: (root.nickname || '匿名').trim() || '匿名',
      snippet,
      directReplies,
      totalReplies,
      maxDepth,
      uniqueParticipants,
      reactionCount,
      recentActivityCount,
      momentumScore,
      momentumLabel,
    })
  }

  items.sort((a, b) => {
    if (b.momentumScore !== a.momentumScore) return b.momentumScore - a.momentumScore
    if (b.totalReplies !== a.totalReplies) return b.totalReplies - a.totalReplies
    if (b.reactionCount !== a.reactionCount) return b.reactionCount - a.reactionCount
    return a.rootId - b.rootId
  })

  return items.slice(0, limit)
}

export interface GuestbookWindowComparison {
  windowHours: number
  currentCount: number
  previousCount: number
  countDelta: number
  countChangePct: number | null
  currentReplies: number
  previousReplies: number
  currentReactions: number
  previousReactions: number
  trend: 'up' | 'down' | 'flat'
  comparisonText: string
}

export interface ComputeWindowComparisonOptions {
  reactions?: ReactionSummaryLike
  nowMs?: number
  windowHours?: number
}

export function computeGuestbookWindowComparison<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeWindowComparisonOptions = {},
): GuestbookWindowComparison {
  const reactions = options.reactions ?? {}
  const nowMs = options.nowMs ?? Date.now()
  const windowHours = Math.max(1, options.windowHours ?? 24 * 7)
  const windowMs = windowHours * 3_600_000
  const currentStart = nowMs - windowMs
  const previousStart = currentStart - windowMs

  let currentCount = 0
  let previousCount = 0
  let currentReplies = 0
  let previousReplies = 0
  let currentReactions = 0
  let previousReactions = 0

  for (const msg of messages) {
    const isReply = Boolean(msg.parent_id && msg.parent_id > 0)
    const msgReactions = countMessageReactions(reactions, msg.id)

    if (msg.created_at >= currentStart && msg.created_at <= nowMs) {
      currentCount += 1
      if (isReply) currentReplies += 1
      currentReactions += msgReactions
    } else if (msg.created_at >= previousStart && msg.created_at < currentStart) {
      previousCount += 1
      if (isReply) previousReplies += 1
      previousReactions += msgReactions
    }
  }

  const countDelta = currentCount - previousCount
  const countChangePct =
    previousCount === 0
      ? currentCount === 0
        ? 0
        : null
      : Math.round((countDelta / previousCount) * 1000) / 10

  const trend: GuestbookWindowComparison['trend'] =
    countDelta > 0 ? 'up' : countDelta < 0 ? 'down' : 'flat'

  const windowLabel =
    windowHours % 24 === 0 ? `${windowHours / 24} 天` : `${windowHours} 小时`

  let comparisonText = `近 ${windowLabel}暂无留言`
  if (currentCount > 0 || previousCount > 0) {
    const changePart =
      countChangePct === null
        ? '（上周期无留言）'
        : `（较前周期 ${countChangePct >= 0 ? '+' : ''}${countChangePct.toFixed(1)}%）`
    comparisonText = `近 ${windowLabel}共 ${currentCount} 条留言${changePart}，回复 ${currentReplies} 条，互动 ${currentReactions} 次`
  }

  return {
    windowHours,
    currentCount,
    previousCount,
    countDelta,
    countChangePct,
    currentReplies,
    previousReplies,
    currentReactions,
    previousReactions,
    trend,
    comparisonText,
  }
}

export interface GuestbookHotV15Options extends GuestbookHotV14Options {
  replyChainLimit?: number
  recentWindowHours?: number
  comparisonWindowHours?: number
}

export interface GuestbookHotV15Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV14Result<T> {
  replyChainMomentum: GuestbookReplyChainMomentumItem[]
  windowComparison: GuestbookWindowComparison
  v15Summary: {
    activeChainCount: number
    hottestChainRootId: number | null
    trend: 'up' | 'down' | 'flat'
    comparisonText: string
  }
}

export function buildGuestbookHotV15<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV15Options = {},
): GuestbookHotV15Result<T> {
  const v14 = buildGuestbookHotV14(messages, options)
  const replyChainMomentum = computeReplyChainMomentum(messages, {
    reactions: options.reactions,
    nowMs: options.nowMs,
    recentWindowHours: options.recentWindowHours,
    limit: options.replyChainLimit ?? 5,
  })
  const windowComparison = computeGuestbookWindowComparison(messages, {
    reactions: options.reactions,
    nowMs: options.nowMs,
    windowHours: options.comparisonWindowHours,
  })

  return {
    ...v14,
    replyChainMomentum,
    windowComparison,
    v15Summary: {
      activeChainCount: replyChainMomentum.length,
      hottestChainRootId: replyChainMomentum[0]?.rootId ?? null,
      trend: windowComparison.trend,
      comparisonText: windowComparison.comparisonText,
    },
  }
}

export type GuestbookRankChangeStatus = 'new' | 'up' | 'down' | 'same' | 'dropped'

export interface GuestbookRankDiffEntry {
  messageId: number
  nickname: string
  currentRank: number | null
  previousRank: number | null
  rankDelta: number | null
  currentScore: number | null
  previousScore: number | null
  status: GuestbookRankChangeStatus
}

export interface GuestbookHotlistRankDiff {
  entries: GuestbookRankDiffEntry[]
  newCount: number
  upCount: number
  downCount: number
  sameCount: number
  droppedCount: number
  topRiserId: number | null
}

export interface ComputeHotlistRankDiffOptions {
  includeDropped?: boolean
  limit?: number
}

export function computeHotlistRankDiff<T extends GuestbookMessageLike>(
  currentList: readonly Pick<HotGuestbookItem<T>, 'message' | 'rank' | 'score'>[],
  previousList: readonly Pick<HotGuestbookItem<T>, 'message' | 'rank' | 'score'>[],
  options: ComputeHotlistRankDiffOptions = {},
): GuestbookHotlistRankDiff {
  const includeDropped = options.includeDropped ?? true
  const prevById = new Map<number, Pick<HotGuestbookItem<T>, 'message' | 'rank' | 'score'>>()
  for (const item of previousList) {
    prevById.set(item.message.id, item)
  }

  const currentIds = new Set<number>()
  const entries: GuestbookRankDiffEntry[] = []

  let newCount = 0
  let upCount = 0
  let downCount = 0
  let sameCount = 0
  let droppedCount = 0
  let topRiserId: number | null = null
  let bestRiseDelta = 0

  for (const item of currentList) {
    const id = item.message.id
    currentIds.add(id)
    const prev = prevById.get(id)
    if (!prev) {
      newCount += 1
      entries.push({
        messageId: id,
        nickname: item.message.nickname,
        currentRank: item.rank,
        previousRank: null,
        rankDelta: null,
        currentScore: item.score,
        previousScore: null,
        status: 'new',
      })
      continue
    }

    const rankDelta = prev.rank - item.rank
    let status: GuestbookRankChangeStatus = 'same'
    if (rankDelta > 0) {
      status = 'up'
      upCount += 1
      if (rankDelta > bestRiseDelta) {
        bestRiseDelta = rankDelta
        topRiserId = id
      }
    } else if (rankDelta < 0) {
      status = 'down'
      downCount += 1
    } else {
      sameCount += 1
    }

    entries.push({
      messageId: id,
      nickname: item.message.nickname,
      currentRank: item.rank,
      previousRank: prev.rank,
      rankDelta,
      currentScore: item.score,
      previousScore: prev.score,
      status,
    })
  }

  for (const prev of previousList) {
    if (!currentIds.has(prev.message.id)) {
      droppedCount += 1
      if (includeDropped) {
        entries.push({
          messageId: prev.message.id,
          nickname: prev.message.nickname,
          currentRank: null,
          previousRank: prev.rank,
          rankDelta: null,
          currentScore: null,
          previousScore: prev.score,
          status: 'dropped',
        })
      }
    }
  }

  const limitedEntries =
    typeof options.limit === 'number' && options.limit >= 0
      ? entries.slice(0, options.limit)
      : entries

  return {
    entries: limitedEntries,
    newCount,
    upCount,
    downCount,
    sameCount,
    droppedCount,
    topRiserId,
  }
}

export type GuestbookAuthorMomentumTier = 'supernova' | 'rising' | 'steady' | 'quiet'

export interface GuestbookAuthorMomentumItem {
  nickname: string
  totalMessages: number
  recentMessages: number
  replyCount: number
  reactionReceived: number
  momentumScore: number
  tier: GuestbookAuthorMomentumTier
  tierLabel: string
}

export interface ComputeAuthorMomentumOptions {
  reactions?: ReactionSummaryLike
  nowMs?: number
  recentWindowHours?: number
  limit?: number
}

function resolveAuthorMomentumTier(
  momentumScore: number,
  recentMessages: number,
): { tier: GuestbookAuthorMomentumTier; tierLabel: string } {
  if (momentumScore >= 20 || (recentMessages >= 3 && momentumScore >= 14)) {
    return { tier: 'supernova', tierLabel: '🌟 超级新星' }
  }
  if (momentumScore >= 10 || recentMessages >= 2) {
    return { tier: 'rising', tierLabel: '🚀 势头正猛' }
  }
  if (momentumScore >= 4) {
    return { tier: 'steady', tierLabel: '🌿 稳定活跃' }
  }
  return { tier: 'quiet', tierLabel: '💤 偶尔冒泡' }
}

export function computeAuthorMomentum<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeAuthorMomentumOptions = {},
): GuestbookAuthorMomentumItem[] {
  if (messages.length === 0) return []

  const reactions = options.reactions ?? {}
  const nowMs = options.nowMs ?? Date.now()
  const recentWindowHours = Math.max(1, options.recentWindowHours ?? 24 * 7)
  const recentStart = nowMs - recentWindowHours * 3_600_000
  const limit = Math.max(0, options.limit ?? 10)
  if (limit === 0) return []

  const byAuthor = new Map<
    string,
    {
      totalMessages: number
      recentMessages: number
      replyCount: number
      reactionReceived: number
    }
  >()

  for (const msg of messages) {
    const nickname = (msg.nickname || '').trim() || '匿名'
    const current = byAuthor.get(nickname) ?? {
      totalMessages: 0,
      recentMessages: 0,
      replyCount: 0,
      reactionReceived: 0,
    }
    current.totalMessages += 1
    if (msg.created_at >= recentStart && msg.created_at <= nowMs) {
      current.recentMessages += 1
    }
    if (msg.parent_id && msg.parent_id > 0) {
      current.replyCount += 1
    }
    current.reactionReceived += countMessageReactions(reactions, msg.id)
    byAuthor.set(nickname, current)
  }

  const items: GuestbookAuthorMomentumItem[] = []
  for (const [nickname, stats] of byAuthor.entries()) {
    const rawScore =
      stats.recentMessages * 3 +
      stats.totalMessages * 1 +
      stats.replyCount * 1.5 +
      stats.reactionReceived * 2
    const momentumScore = Math.round(rawScore * 100) / 100
    const { tier, tierLabel } = resolveAuthorMomentumTier(momentumScore, stats.recentMessages)
    items.push({
      nickname,
      totalMessages: stats.totalMessages,
      recentMessages: stats.recentMessages,
      replyCount: stats.replyCount,
      reactionReceived: stats.reactionReceived,
      momentumScore,
      tier,
      tierLabel,
    })
  }

  items.sort((a, b) => {
    if (b.momentumScore !== a.momentumScore) return b.momentumScore - a.momentumScore
    if (b.recentMessages !== a.recentMessages) return b.recentMessages - a.recentMessages
    if (b.reactionReceived !== a.reactionReceived) return b.reactionReceived - a.reactionReceived
    return a.nickname.localeCompare(b.nickname)
  })

  return items.slice(0, limit)
}

export interface GuestbookHotV16Options<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV15Options {
  authorMomentumLimit?: number
  previousHotList?: readonly Pick<HotGuestbookItem<T>, 'message' | 'rank' | 'score'>[]
  includeDroppedInDiff?: boolean
}

export interface GuestbookHotV16Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV15Result<T> {
  authorMomentum: GuestbookAuthorMomentumItem[]
  rankDiff: GuestbookHotlistRankDiff
  v16Summary: {
    topMomentumAuthor: string | null
    risingAuthorCount: number
    newHotEntries: number
    topRiserId: number | null
  }
}

export function buildGuestbookHotV16<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV16Options<T> = {},
): GuestbookHotV16Result<T> {
  const v15 = buildGuestbookHotV15(messages, options)
  const authorMomentum = computeAuthorMomentum(messages, {
    reactions: options.reactions,
    nowMs: options.nowMs,
    recentWindowHours: options.recentWindowHours,
    limit: options.authorMomentumLimit ?? 10,
  })
  const rankDiff = computeHotlistRankDiff(v15.hotTop, options.previousHotList ?? [], {
    includeDropped: options.includeDroppedInDiff ?? true,
  })

  const risingAuthorCount = authorMomentum.filter(
    (a) => a.tier === 'supernova' || a.tier === 'rising',
  ).length

  return {
    ...v15,
    authorMomentum,
    rankDiff,
    v16Summary: {
      topMomentumAuthor: authorMomentum[0]?.nickname ?? null,
      risingAuthorCount,
      newHotEntries: rankDiff.newCount,
      topRiserId: rankDiff.topRiserId,
    },
  }
}

export type GuestbookPulseTrend = 'accelerating' | 'steady' | 'cooling' | 'idle'

export interface GuestbookEngagementPulseBucket {
  bucketIndex: number
  startMs: number
  endMs: number
  messageCount: number
  replyCount: number
  reactionCount: number
  pulseScore: number
}

export interface ComputeEngagementPulseOptions {
  reactions?: ReactionSummaryLike
  nowMs?: number
  windowHours?: number
  bucketHours?: number
}

export interface GuestbookEngagementPulse {
  buckets: GuestbookEngagementPulseBucket[]
  peakBucket: GuestbookEngagementPulseBucket | null
  totalMessages: number
  totalReplies: number
  totalReactions: number
  averagePulseScore: number
  trend: GuestbookPulseTrend
}

export function computeEngagementPulse<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeEngagementPulseOptions = {},
): GuestbookEngagementPulse {
  const nowMs = options.nowMs ?? Date.now()
  const windowHours = Math.max(1, options.windowHours ?? 24)
  const bucketHours = Math.max(1, Math.min(windowHours, options.bucketHours ?? 6))
  const bucketCount = Math.max(1, Math.ceil(windowHours / bucketHours))
  const windowStart = nowMs - windowHours * 3_600_000
  const bucketMs = bucketHours * 3_600_000
  const reactions = options.reactions ?? {}

  const buckets: GuestbookEngagementPulseBucket[] = Array.from(
    { length: bucketCount },
    (_, idx) => {
      const startMs = windowStart + idx * bucketMs
      const endMs = Math.min(nowMs, startMs + bucketMs)
      return {
        bucketIndex: idx,
        startMs,
        endMs,
        messageCount: 0,
        replyCount: 0,
        reactionCount: 0,
        pulseScore: 0,
      }
    },
  )

  let totalMessages = 0
  let totalReplies = 0
  let totalReactions = 0

  for (const msg of messages) {
    if (msg.created_at < windowStart || msg.created_at > nowMs) continue
    const rawIdx = Math.floor((msg.created_at - windowStart) / bucketMs)
    const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx))
    const bucket = buckets[idx]
    const reactionCount = countMessageReactions(reactions, msg.id)
    const isReply = Boolean(msg.parent_id && msg.parent_id > 0)

    bucket.messageCount += 1
    if (isReply) bucket.replyCount += 1
    bucket.reactionCount += reactionCount

    totalMessages += 1
    if (isReply) totalReplies += 1
    totalReactions += reactionCount
  }

  let peakBucket: GuestbookEngagementPulseBucket | null = null
  let totalPulse = 0

  for (const bucket of buckets) {
    bucket.pulseScore =
      Math.round((bucket.messageCount * 2 + bucket.replyCount * 1.5 + bucket.reactionCount * 1) * 100) /
      100
    totalPulse += bucket.pulseScore
    if (
      bucket.pulseScore > 0 &&
      (!peakBucket || bucket.pulseScore > peakBucket.pulseScore)
    ) {
      peakBucket = bucket
    }
  }

  const averagePulseScore = Math.round((totalPulse / bucketCount) * 100) / 100

  let trend: GuestbookPulseTrend = 'idle'
  if (totalPulse > 0) {
    const mid = Math.floor(bucketCount / 2)
    if (mid === 0) {
      trend = 'steady'
    } else {
      const earlyAvg =
        buckets.slice(0, mid).reduce((sum, b) => sum + b.pulseScore, 0) / mid
      const lateAvg =
        buckets.slice(mid).reduce((sum, b) => sum + b.pulseScore, 0) / (bucketCount - mid)
      if (lateAvg > earlyAvg * 1.2 + 0.5) {
        trend = 'accelerating'
      } else if (earlyAvg > lateAvg * 1.2 + 0.5) {
        trend = 'cooling'
      } else {
        trend = 'steady'
      }
    }
  }

  return {
    buckets,
    peakBucket,
    totalMessages,
    totalReplies,
    totalReactions,
    averagePulseScore,
    trend,
  }
}

export interface GuestbookConversationBridgeItem {
  fromAuthor: string
  toAuthor: string
  replyCount: number
  latestAt: number
}

export interface ComputeConversationBridgesOptions {
  limit?: number
  includeSelfReplies?: boolean
}

export function computeConversationBridges<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeConversationBridgesOptions = {},
): GuestbookConversationBridgeItem[] {
  if (messages.length === 0) return []
  const limit = Math.max(0, options.limit ?? 10)
  if (limit === 0) return []

  const includeSelfReplies = options.includeSelfReplies ?? false
  const byId = new Map<number, T>()
  for (const msg of messages) {
    byId.set(msg.id, msg)
  }

  const pairs = new Map<string, GuestbookConversationBridgeItem>()
  for (const msg of messages) {
    if (!msg.parent_id || msg.parent_id <= 0) continue
    const parent = byId.get(msg.parent_id)
    if (!parent) continue

    const fromAuthor = (msg.nickname || '').trim() || '匿名'
    const toAuthor = (parent.nickname || '').trim() || '匿名'
    if (!includeSelfReplies && fromAuthor === toAuthor) continue

    const key = `${fromAuthor}\u0000${toAuthor}`
    const existing = pairs.get(key)
    if (existing) {
      existing.replyCount += 1
      if (msg.created_at > existing.latestAt) {
        existing.latestAt = msg.created_at
      }
    } else {
      pairs.set(key, {
        fromAuthor,
        toAuthor,
        replyCount: 1,
        latestAt: msg.created_at,
      })
    }
  }

  const items = Array.from(pairs.values())
  items.sort((a, b) => {
    if (b.replyCount !== a.replyCount) return b.replyCount - a.replyCount
    if (b.latestAt !== a.latestAt) return b.latestAt - a.latestAt
    const fromCmp = a.fromAuthor.localeCompare(b.fromAuthor)
    if (fromCmp !== 0) return fromCmp
    return a.toAuthor.localeCompare(b.toAuthor)
  })

  return items.slice(0, limit)
}

export interface GuestbookHotV17Options<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV16Options<T> {
  pulseWindowHours?: number
  pulseBucketHours?: number
  bridgeLimit?: number
  includeSelfReplies?: boolean
}

export interface GuestbookHotV17Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV16Result<T> {
  engagementPulse: GuestbookEngagementPulse
  conversationBridges: GuestbookConversationBridgeItem[]
  v17Summary: {
    pulseTrend: GuestbookPulseTrend
    peakPulseScore: number
    bridgeCount: number
    topBridgePair: string | null
  }
}

export function buildGuestbookHotV17<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV17Options<T> = {},
): GuestbookHotV17Result<T> {
  const v16 = buildGuestbookHotV16(messages, options)
  const engagementPulse = computeEngagementPulse(messages, {
    reactions: options.reactions,
    nowMs: options.nowMs,
    windowHours: options.pulseWindowHours,
    bucketHours: options.pulseBucketHours,
  })
  const conversationBridges = computeConversationBridges(messages, {
    limit: options.bridgeLimit ?? 10,
    includeSelfReplies: options.includeSelfReplies,
  })

  const topBridge = conversationBridges[0]
  return {
    ...v16,
    engagementPulse,
    conversationBridges,
    v17Summary: {
      pulseTrend: engagementPulse.trend,
      peakPulseScore: engagementPulse.peakBucket?.pulseScore ?? 0,
      bridgeCount: conversationBridges.length,
      topBridgePair: topBridge ? `${topBridge.fromAuthor} -> ${topBridge.toAuthor}` : null,
    },
  }
}

export interface GuestbookReplyLatencyStats {
  replyCount: number
  averageLatencyMs: number
  medianLatencyMs: number
  fastestLatencyMs: number | null
  slowestLatencyMs: number | null
  withinOneHourCount: number
  withinOneHourRate: number
}

export interface ComputeReplyLatencyOptions {
  nowMs?: number
  windowHours?: number
}

export function computeReplyLatencyStats<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: ComputeReplyLatencyOptions = {},
): GuestbookReplyLatencyStats {
  if (messages.length === 0) {
    return {
      replyCount: 0,
      averageLatencyMs: 0,
      medianLatencyMs: 0,
      fastestLatencyMs: null,
      slowestLatencyMs: null,
      withinOneHourCount: 0,
      withinOneHourRate: 0,
    }
  }

  const nowMs = options.nowMs ?? Date.now()
  const windowStart =
    options.windowHours !== undefined && options.windowHours > 0
      ? nowMs - options.windowHours * 3_600_000
      : null

  const byId = new Map<number, T>()
  for (const msg of messages) {
    byId.set(msg.id, msg)
  }

  const latencies: number[] = []
  let withinOneHourCount = 0

  for (const msg of messages) {
    if (!msg.parent_id || msg.parent_id <= 0) continue
    if (windowStart !== null && (msg.created_at < windowStart || msg.created_at > nowMs)) {
      continue
    }
    const parent = byId.get(msg.parent_id)
    if (!parent) continue
    const latency = msg.created_at - parent.created_at
    if (latency < 0) continue
    latencies.push(latency)
    if (latency <= 3_600_000) {
      withinOneHourCount += 1
    }
  }

  if (latencies.length === 0) {
    return {
      replyCount: 0,
      averageLatencyMs: 0,
      medianLatencyMs: 0,
      fastestLatencyMs: null,
      slowestLatencyMs: null,
      withinOneHourCount: 0,
      withinOneHourRate: 0,
    }
  }

  latencies.sort((a, b) => a - b)
  const replyCount = latencies.length
  const total = latencies.reduce((sum, v) => sum + v, 0)
  const averageLatencyMs = Math.round(total / replyCount)
  const mid = Math.floor(replyCount / 2)
  const medianLatencyMs =
    replyCount % 2 === 1
      ? latencies[mid]
      : Math.round((latencies[mid - 1] + latencies[mid]) / 2)

  return {
    replyCount,
    averageLatencyMs,
    medianLatencyMs,
    fastestLatencyMs: latencies[0],
    slowestLatencyMs: latencies[replyCount - 1],
    withinOneHourCount,
    withinOneHourRate: Math.round((withinOneHourCount / replyCount) * 10_000) / 10_000,
  }
}

export interface GuestbookThreadDepthBucket {
  depth: number
  count: number
}

export interface GuestbookThreadDepthDistribution {
  maxDepth: number
  averageDepth: number
  rootCount: number
  nestedReplyCount: number
  byDepth: GuestbookThreadDepthBucket[]
}

export function computeThreadDepthDistribution<T extends GuestbookMessageLike>(
  messages: readonly T[],
): GuestbookThreadDepthDistribution {
  if (messages.length === 0) {
    return {
      maxDepth: 0,
      averageDepth: 0,
      rootCount: 0,
      nestedReplyCount: 0,
      byDepth: [],
    }
  }

  const byId = new Map<number, T>()
  for (const msg of messages) {
    byId.set(msg.id, msg)
  }

  const depthCache = new Map<number, number>()
  const getDepth = (id: number): number => {
    const cached = depthCache.get(id)
    if (cached !== undefined) return cached

    const visited = new Set<number>()
    const chain: number[] = []
    let currId: number | undefined = id
    let baseDepth = 0

    while (currId !== undefined) {
      const cachedCurr = depthCache.get(currId)
      if (cachedCurr !== undefined) {
        baseDepth = cachedCurr
        break
      }
      if (visited.has(currId)) {
        baseDepth = 0
        break
      }
      visited.add(currId)
      const currMsg = byId.get(currId)
      if (!currMsg) {
        baseDepth = 0
        break
      }
      chain.push(currId)
      if (!currMsg.parent_id || currMsg.parent_id <= 0 || !byId.has(currMsg.parent_id)) {
        baseDepth = 0
        break
      }
      currId = currMsg.parent_id
    }

    for (let i = chain.length - 1; i >= 0; i -= 1) {
      baseDepth += 1
      depthCache.set(chain[i], baseDepth)
    }

    return depthCache.get(id) ?? 1
  }

  const counts = new Map<number, number>()
  let maxDepth = 0
  let totalDepth = 0
  let rootCount = 0
  let nestedReplyCount = 0

  for (const msg of messages) {
    const depth = getDepth(msg.id)
    counts.set(depth, (counts.get(depth) ?? 0) + 1)
    if (depth > maxDepth) maxDepth = depth
    totalDepth += depth
    if (depth === 1) rootCount += 1
    else nestedReplyCount += 1
  }

  const byDepth = Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([depth, count]) => ({ depth, count }))

  return {
    maxDepth,
    averageDepth: Math.round((totalDepth / messages.length) * 100) / 100,
    rootCount,
    nestedReplyCount,
    byDepth,
  }
}

export interface GuestbookHotV18Options<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV17Options<T> {
  latencyWindowHours?: number
}

export interface GuestbookHotV18Result<T extends GuestbookMessageLike = GuestbookMessage>
  extends GuestbookHotV17Result<T> {
  replyLatency: GuestbookReplyLatencyStats
  threadDepth: GuestbookThreadDepthDistribution
  v18Summary: {
    replyCount: number
    medianReplyLatencyMs: number
    withinOneHourRate: number
    maxThreadDepth: number
  }
}

export function buildGuestbookHotV18<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: GuestbookHotV18Options<T> = {},
): GuestbookHotV18Result<T> {
  const v17 = buildGuestbookHotV17(messages, options)
  const replyLatency = computeReplyLatencyStats(messages, {
    nowMs: options.nowMs,
    windowHours: options.latencyWindowHours,
  })
  const threadDepth = computeThreadDepthDistribution(messages)

  return {
    ...v17,
    replyLatency,
    threadDepth,
    v18Summary: {
      replyCount: replyLatency.replyCount,
      medianReplyLatencyMs: replyLatency.medianLatencyMs,
      withinOneHourRate: replyLatency.withinOneHourRate,
      maxThreadDepth: threadDepth.maxDepth,
    },
  }
}

export type GuestbookMomentumLabel = 'surging' | 'rising' | 'steady'

export interface GuestbookRisingHighlight<T extends GuestbookMessageLike = GuestbookMessage> {
  rank: number
  message: T
  reactionCount: number
  replyCount: number
  ageHours: number
  velocityPerHour: number
  momentumScore: number
  momentumLabel: GuestbookMomentumLabel
}

export interface BuildGuestbookRisingHighlightsOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: ReadonlyMap<number, readonly GuestbookMessageLike[]> | Readonly<Record<number, readonly GuestbookMessageLike[]>>
  pinnedIds?: Iterable<number>
  nowMs?: number
  windowHours?: number
  limit?: number
  includeReplies?: boolean
}

export function buildGuestbookRisingHighlights<T extends GuestbookMessageLike>(
  messages: readonly T[],
  options: BuildGuestbookRisingHighlightsOptions = {},
): GuestbookRisingHighlight<T>[] {
  if (!messages.length) return []

  const nowMs = options.nowMs ?? Date.now()
  const windowHours = options.windowHours ?? 72
  const limit = Math.max(1, options.limit ?? 5)
  const includeReplies = options.includeReplies ?? false
  const pinnedSet = new Set<number>(options.pinnedIds ?? [])

  const replyCountByParent = new Map<number, number>()
  if (options.repliesByParent) {
    if (options.repliesByParent instanceof Map) {
      for (const [parentId, list] of options.repliesByParent.entries()) {
        replyCountByParent.set(parentId, list.length)
      }
    } else {
      for (const [parentId, list] of Object.entries(options.repliesByParent)) {
        const numericId = Number(parentId)
        if (Number.isFinite(numericId)) {
          replyCountByParent.set(numericId, list.length)
        }
      }
    }
  } else {
    for (const msg of messages) {
      if (msg.parent_id != null) {
        replyCountByParent.set(msg.parent_id, (replyCountByParent.get(msg.parent_id) ?? 0) + 1)
      }
    }
  }

  const candidates: Omit<GuestbookRisingHighlight<T>, 'rank'>[] = []

  for (const msg of messages) {
    if (!includeReplies && msg.parent_id != null) continue

    const rawAgeHours = Math.max(0, (nowMs - msg.created_at) / 3_600_000)
    if (Number.isFinite(windowHours) && windowHours > 0 && rawAgeHours > windowHours) {
      continue
    }

    const ageHours = Math.round(Math.max(1, rawAgeHours) * 100) / 100
    const reactionCount = countMessageReactions(options.reactions, msg.id)
    const replyCount = replyCountByParent.get(msg.id) ?? 0
    const engagementPoints = reactionCount * 2 + replyCount * 3 + (pinnedSet.has(msg.id) ? 5 : 0)

    const velocityPerHour = Math.round((engagementPoints / ageHours) * 100) / 100
    const momentumScore = Math.round(((engagementPoints * 10) / Math.pow(ageHours + 2, 0.8)) * 100) / 100
    const momentumLabel: GuestbookMomentumLabel =
      velocityPerHour >= 1.5 ? 'surging' : velocityPerHour >= 0.4 ? 'rising' : 'steady'

    candidates.push({
      message: msg,
      reactionCount,
      replyCount,
      ageHours,
      velocityPerHour,
      momentumScore,
      momentumLabel,
    })
  }

  candidates.sort((a, b) => {
    if (b.momentumScore !== a.momentumScore) return b.momentumScore - a.momentumScore
    if (b.velocityPerHour !== a.velocityPerHour) return b.velocityPerHour - a.velocityPerHour
    if (b.message.created_at !== a.message.created_at) return b.message.created_at - a.message.created_at
    return a.message.id - b.message.id
  })

  return candidates.slice(0, limit).map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }))
}

export function diversifyHotGuestbookList<T extends GuestbookMessageLike = GuestbookMessage>(
  items: readonly HotGuestbookItem<T>[],
  maxPerAuthor = 2,
  limit = items.length,
): HotGuestbookItem<T>[] {
  const cap = Math.max(1, Math.floor(maxPerAuthor))
  const maxItems = Math.max(0, Math.floor(limit))
  if (maxItems === 0 || items.length === 0) return []

  const authorCounts = new Map<string, number>()
  const result: HotGuestbookItem<T>[] = []

  for (const item of items) {
    if (result.length >= maxItems) break
    const authorKey = item.message.nickname.trim().toLowerCase() || String(item.message.id)
    const count = authorCounts.get(authorKey) ?? 0
    if (count >= cap) continue
    authorCounts.set(authorKey, count + 1)
    result.push({
      ...item,
      rank: result.length + 1,
    })
  }

  return result
}

export interface GuestbookTopicHeatItem {
  topic: string
  messageCount: number
  totalEngagement: number
  avgEngagement: number
}

export function aggregateGuestbookTopicHeat(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  repliesByParent?: RankHotGuestbookOptions['repliesByParent'],
  limit = 8,
): GuestbookTopicHeatItem[] {
  if (limit <= 0 || messages.length === 0) return []

  const topicStats = new Map<string, { messageCount: number; totalEngagement: number }>()

  for (const msg of messages) {
    const matches = msg.content.match(STICKER_OR_TAG_RE)
    if (!matches || matches.length === 0) continue

    const uniqueTopics = new Set(matches.map((t) => t.trim()).filter(Boolean))
    const engagement = countMessageReactions(reactions, msg.id) + resolveReplyCount(repliesByParent, msg.id)

    for (const topic of uniqueTopics) {
      const prev = topicStats.get(topic) ?? { messageCount: 0, totalEngagement: 0 }
      topicStats.set(topic, {
        messageCount: prev.messageCount + 1,
        totalEngagement: prev.totalEngagement + engagement,
      })
    }
  }

  return Array.from(topicStats.entries())
    .map(([topic, stat]) => ({
      topic,
      messageCount: stat.messageCount,
      totalEngagement: stat.totalEngagement,
      avgEngagement: Math.round((stat.totalEngagement / stat.messageCount) * 100) / 100,
    }))
    .sort((a, b) => b.totalEngagement - a.totalEngagement || b.messageCount - a.messageCount || a.topic.localeCompare(b.topic))
    .slice(0, limit)
}

export interface EngagementVelocityResult {
  messageId: number
  engagementTotal: number
  ageHours: number
  decayFactor: number
  velocityScore: number
  tier: 'surging' | 'steady' | 'cooling'
}

export function scoreEngagementVelocity(
  message: GuestbookMessageLike,
  options: {
    reactions?: ReactionSummaryLike
    repliesByParent?: RankHotGuestbookOptions['repliesByParent']
    nowMs?: number
    halfLifeHours?: number
  } = {},
): EngagementVelocityResult {
  const nowMs = options.nowMs ?? Date.now()
  const halfLifeHours = Math.max(1, options.halfLifeHours ?? 48)
  const ageHours = Math.max(0, Math.round(((nowMs - message.created_at) / 3_600_000) * 10) / 10)
  const reactionCount = countMessageReactions(options.reactions, message.id)
  const replyCount = resolveReplyCount(options.repliesByParent, message.id)
  const engagementTotal = reactionCount * 2 + replyCount * 3

  const decayFactor = Math.round(Math.pow(0.5, ageHours / halfLifeHours) * 1000) / 1000
  const velocityScore = Math.round((engagementTotal + 1) * decayFactor * 100) / 100

  const tier: EngagementVelocityResult['tier'] =
    velocityScore >= 8 ? 'surging' : velocityScore >= 2.5 ? 'steady' : 'cooling'

  return {
    messageId: message.id,
    engagementTotal,
    ageHours,
    decayFactor,
    velocityScore,
    tier,
  }
}

export interface ThreadMomentumItem {
  rootId: number
  rootAuthor: string
  replyCount: number
  uniqueRepliers: number
  reactionCount: number
  momentumScore: number
  momentumLabel: string
}

export function rankThreadMomentum(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  nowMs = Date.now(),
  limit = 5,
): ThreadMomentumItem[] {
  if (limit <= 0 || messages.length === 0) return []

  const roots = messages.filter((m) => !m.parent_id || m.parent_id <= 0)
  const repliesByRoot = new Map<number, GuestbookMessageLike[]>()
  for (const m of messages) {
    if (m.parent_id && m.parent_id > 0) {
      const list = repliesByRoot.get(m.parent_id) ?? []
      list.push(m)
      repliesByRoot.set(m.parent_id, list)
    }
  }

  const items: ThreadMomentumItem[] = []
  for (const root of roots) {
    const replies = repliesByRoot.get(root.id) ?? []
    const uniqueRepliers = new Set(replies.map((r) => r.nickname.trim() || '匿名')).size
    let reactionCount = countMessageReactions(reactions, root.id)
    let latestAt = root.created_at
    for (const r of replies) {
      reactionCount += countMessageReactions(reactions, r.id)
      if (r.created_at > latestAt) latestAt = r.created_at
    }

    const ageDays = Math.max(0, (nowMs - latestAt) / DAY_MS)
    const recencyFactor = Math.max(0.2, 1 - ageDays / 30)
    const rawScore = replies.length * 10 + uniqueRepliers * 6 + reactionCount * 4
    const momentumScore = Math.round(rawScore * recencyFactor * 10) / 10
    const momentumLabel =
      momentumScore >= 25 ? '🔥 高能讨论' : momentumScore >= 10 ? '✨ 持续升温' : '💬 轻度互动'

    items.push({
      rootId: root.id,
      rootAuthor: root.nickname.trim() || '匿名',
      replyCount: replies.length,
      uniqueRepliers,
      reactionCount,
      momentumScore,
      momentumLabel,
    })
  }

  return items
    .sort((a, b) => b.momentumScore - a.momentumScore || b.replyCount - a.replyCount || b.rootId - a.rootId)
    .slice(0, limit)
}

export interface GuestbookDiversityEntropy {
  totalMessages: number
  uniqueAuthors: number
  entropy: number
  normalizedEntropy: number
  dominantAuthor: string | null
  dominantSharePct: number
  diversityLabel: '🌈 多元共鸣' | '✨ 均衡互动' | '🎯 少数主导' | '🫧 暂无数据'
}

export function computeAuthorDiversityEntropy(
  messages: readonly GuestbookMessageLike[],
): GuestbookDiversityEntropy {
  if (messages.length === 0) {
    return {
      totalMessages: 0,
      uniqueAuthors: 0,
      entropy: 0,
      normalizedEntropy: 0,
      dominantAuthor: null,
      dominantSharePct: 0,
      diversityLabel: '🫧 暂无数据',
    }
  }

  const counts = new Map<string, number>()
  for (const msg of messages) {
    const nick = msg.nickname.trim() || '匿名'
    counts.set(nick, (counts.get(nick) ?? 0) + 1)
  }

  const total = messages.length
  const uniqueAuthors = counts.size
  let entropy = 0
  let dominantAuthor: string | null = null
  let maxCount = 0

  for (const [nick, count] of counts.entries()) {
    const p = count / total
    if (p > 0) entropy -= p * Math.log2(p)
    if (count > maxCount) {
      maxCount = count
      dominantAuthor = nick
    }
  }

  const maxEntropy = uniqueAuthors > 1 ? Math.log2(uniqueAuthors) : 0
  const normalizedEntropy = maxEntropy > 0 ? Math.round((entropy / maxEntropy) * 1000) / 1000 : 0
  const roundedEntropy = Math.round(entropy * 1000) / 1000
  const dominantSharePct = Math.round((maxCount / total) * 100)

  const diversityLabel: GuestbookDiversityEntropy['diversityLabel'] =
    uniqueAuthors >= 3 && normalizedEntropy >= 0.8
      ? '🌈 多元共鸣'
      : normalizedEntropy >= 0.5
        ? '✨ 均衡互动'
        : '🎯 少数主导'

  return {
    totalMessages: total,
    uniqueAuthors,
    entropy: roundedEntropy,
    normalizedEntropy,
    dominantAuthor,
    dominantSharePct,
    diversityLabel,
  }
}

export type SpamDampenReason = 'burst_flood' | 'duplicate_content' | 'ultra_short'

export interface GuestbookSpamDampenEntry {
  messageId: number
  dampenFactor: number
  reasons: SpamDampenReason[]
}

export interface SpamDampenOptions {
  burstWindowMs?: number
  burstMaxCount?: number
  minContentLength?: number
}

export function detectGuestbookSpamDampening(
  messages: readonly GuestbookMessageLike[],
  options: SpamDampenOptions = {},
): Map<number, GuestbookSpamDampenEntry> {
  const result = new Map<number, GuestbookSpamDampenEntry>()
  if (messages.length === 0) return result

  const burstWindowMs = Math.max(60_000, options.burstWindowMs ?? 10 * 60_000)
  const burstMaxCount = Math.max(2, options.burstMaxCount ?? 3)
  const minContentLength = Math.max(1, options.minContentLength ?? 4)

  const byAuthor = new Map<string, GuestbookMessageLike[]>()
  const contentCounts = new Map<string, number>()

  for (const msg of messages) {
    const nick = msg.nickname.trim() || '匿名'
    const list = byAuthor.get(nick) ?? []
    list.push(msg)
    byAuthor.set(nick, list)

    const norm = msg.content.replace(/\s+/g, ' ').trim().toLowerCase()
    if (norm.length > 0) {
      contentCounts.set(norm, (contentCounts.get(norm) ?? 0) + 1)
    }
  }

  const burstIds = new Set<number>()
  for (const list of byAuthor.values()) {
    if (list.length < burstMaxCount) continue
    const sorted = [...list].sort((a, b) => a.created_at - b.created_at)
    let left = 0
    for (let right = 0; right < sorted.length; right++) {
      while (sorted[right]!.created_at - sorted[left]!.created_at > burstWindowMs) {
        left += 1
      }
      if (right - left + 1 >= burstMaxCount) {
        for (let k = left; k <= right; k++) {
          burstIds.add(sorted[k]!.id)
        }
      }
    }
  }

  for (const msg of messages) {
    const reasons: SpamDampenReason[] = []
    let factor = 1

    if (burstIds.has(msg.id)) {
      reasons.push('burst_flood')
      factor *= 0.55
    }
    const norm = msg.content.replace(/\s+/g, ' ').trim().toLowerCase()
    if (norm.length > 0 && (contentCounts.get(norm) ?? 0) >= 2) {
      reasons.push('duplicate_content')
      factor *= 0.6
    }
    if (msg.content.trim().length < minContentLength) {
      reasons.push('ultra_short')
      factor *= 0.75
    }

    const dampenFactor = Math.max(0.2, Math.round(factor * 100) / 100)
    result.set(msg.id, { messageId: msg.id, dampenFactor, reasons })
  }

  return result
}

export interface SpamDampenedHotItem<T extends GuestbookMessageLike = GuestbookMessage> extends HotGuestbookItem<T> {
  rawScore: number
  dampenFactor: number
  dampenReasons: SpamDampenReason[]
}

export function rankSpamDampenedHotMessages<T extends GuestbookMessageLike = GuestbookMessage>(
  messages: readonly T[],
  options: RankHotGuestbookOptions & SpamDampenOptions = {},
): SpamDampenedHotItem<T>[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []

  const dampenMap = detectGuestbookSpamDampening(messages, options)
  const baseRanked = rankHotGuestbookMessages(messages, { ...options, limit: messages.length })

  const adjusted = baseRanked.map((item) => {
    const entry = dampenMap.get(item.message.id)
    const dampenFactor = entry?.dampenFactor ?? 1
    const rawScore = item.score
    const score = Math.round(rawScore * dampenFactor)
    return {
      ...item,
      rawScore,
      score,
      dampenFactor,
      dampenReasons: entry?.reasons ?? [],
    }
  })

  adjusted.sort(
    (a, b) =>
      b.score - a.score ||
      b.reactionCount - a.reactionCount ||
      b.replyCount - a.replyCount ||
      b.message.created_at - a.message.created_at ||
      b.message.id - a.message.id,
  )

  return adjusted.slice(0, limit).map((item, idx) => ({ ...item, rank: idx + 1 }))
}

export type BreakoutTier = 'breakout' | 'accelerating' | 'steady'

export interface BreakoutDetectionOptions {
  reactions?: ReactionSummaryLike
  repliesByParent?: RankHotGuestbookOptions['repliesByParent']
  nowMs?: number
  recentWindowHours?: number
  minEngagement?: number
  limit?: number
}

export interface BreakoutGuestbookItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  rank: number
  engagementTotal: number
  recentVelocity: number
  baselineVelocity: number
  breakoutRatio: number
  momentumScore: number
  tier: BreakoutTier
  isBreakout: boolean
}

export function detectBreakoutGuestbookMessages<T extends GuestbookMessageLike = GuestbookMessage>(
  messages: readonly T[],
  options: BreakoutDetectionOptions = {},
): BreakoutGuestbookItem<T>[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []

  const nowMs = options.nowMs ?? Date.now()
  const recentWindowHours = Math.max(1, options.recentWindowHours ?? 12)
  const minEngagement = Math.max(1, options.minEngagement ?? 2)
  const hourMs = 3_600_000

  const scored: Omit<BreakoutGuestbookItem<T>, 'rank'>[] = []

  for (const message of messages) {
    if (message.parent_id && message.parent_id > 0) continue

    const reactionCount = countMessageReactions(options.reactions, message.id)
    const replyCount = resolveReplyCount(options.repliesByParent, message.id)
    const engagementTotal = reactionCount * 2 + replyCount * 3
    if (engagementTotal < minEngagement) continue

    const ageHours = Math.max(1, (nowMs - message.created_at) / hourMs)
    const effectiveRecentHours = Math.min(ageHours, recentWindowHours)
    const recentVelocity = Math.round((engagementTotal / effectiveRecentHours) * 100) / 100
    const baselineVelocity = Math.round((engagementTotal / Math.max(ageHours, recentWindowHours * 2)) * 100) / 100
    const breakoutRatio = baselineVelocity > 0
      ? Math.round((recentVelocity / baselineVelocity) * 100) / 100
      : 1

    const recencyBoost = ageHours <= recentWindowHours ? 1.5 : ageHours <= recentWindowHours * 3 ? 1.15 : 0.85
    const momentumScore = Math.round(recentVelocity * breakoutRatio * recencyBoost * 10) / 10

    const tier: BreakoutTier =
      breakoutRatio >= 2 && recentVelocity >= 0.5
        ? 'breakout'
        : breakoutRatio >= 1.35 || recentVelocity >= 0.35
          ? 'accelerating'
          : 'steady'

    scored.push({
      message,
      engagementTotal,
      recentVelocity,
      baselineVelocity,
      breakoutRatio,
      momentumScore,
      tier,
      isBreakout: tier === 'breakout',
    })
  }

  scored.sort(
    (a, b) =>
      b.momentumScore - a.momentumScore ||
      b.breakoutRatio - a.breakoutRatio ||
      b.engagementTotal - a.engagementTotal ||
      b.message.created_at - a.message.created_at ||
      b.message.id - a.message.id,
  )

  return scored.slice(0, limit).map((item, idx) => ({ ...item, rank: idx + 1 }))
}

export interface CuratedDigestOptions {
  reactions?: Record<string, Record<string, { count?: number; reacted?: boolean }>>
  repliesByParent?: Map<number, readonly GuestbookMessageLike[]>
  nowMs?: number
  halfLifeHours?: number
  maxPerAuthor?: number
  minScore?: number
  limit?: number
}

export interface CuratedGuestbookDigestItem<T extends GuestbookMessageLike = GuestbookMessage> {
  message: T
  rank: number
  score: number
  reactionCount: number
  replyCount: number
  ageHours: number
  highlightReason: 'pinned' | 'high_engagement' | 'fresh_discussion'
}

export function buildCuratedGuestbookDigest<T extends GuestbookMessageLike = GuestbookMessage>(
  messages: readonly T[],
  options: CuratedDigestOptions = {},
): CuratedGuestbookDigestItem<T>[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []

  const nowMs = options.nowMs ?? Date.now()
  const halfLifeHours = Math.max(1, options.halfLifeHours ?? 24)
  const maxPerAuthor = Math.max(1, options.maxPerAuthor ?? 2)
  const minScore = options.minScore ?? 0
  const hourMs = 3_600_000

  const candidates: Omit<CuratedGuestbookDigestItem<T>, 'rank'>[] = []

  for (const message of messages) {
    if (message.parent_id && message.parent_id > 0) continue

    const reactionCount = countMessageReactions(
      options.reactions as GuestbookReactionMap | undefined,
      message.id,
    )
    const replyCount = resolveReplyCount(options.repliesByParent, message.id)
    const ageHours = Math.max(0, Math.round(((nowMs - message.created_at) / hourMs) * 10) / 10)
    const decay = Math.pow(0.5, ageHours / halfLifeHours)
    const isPinned = Boolean((message as { is_pinned?: boolean }).is_pinned)
    const pinBonus = isPinned ? 6 : 0
    const contentBonus = Math.min(3, Math.floor((message.content?.trim().length ?? 0) / 40))
    const rawEngagement = reactionCount * 2 + replyCount * 3 + pinBonus + contentBonus
    const score = Math.round(rawEngagement * decay * 100) / 100

    if (score < minScore) continue

    const highlightReason: CuratedGuestbookDigestItem<T>['highlightReason'] = isPinned
      ? 'pinned'
      : replyCount >= 2 || reactionCount >= 4
        ? 'high_engagement'
        : 'fresh_discussion'

    candidates.push({
      message,
      score,
      reactionCount,
      replyCount,
      ageHours,
      highlightReason,
    })
  }

  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.replyCount - a.replyCount ||
      b.reactionCount - a.reactionCount ||
      b.message.created_at - a.message.created_at ||
      b.message.id - a.message.id,
  )

  const selected: CuratedGuestbookDigestItem<T>[] = []
  const authorCounts = new Map<string, number>()

  for (const item of candidates) {
    if (selected.length >= limit) break
    const authorKey = (item.message.nickname || 'anonymous').trim().toLowerCase()
    const count = authorCounts.get(authorKey) ?? 0
    if (count >= maxPerAuthor) continue
    authorCounts.set(authorKey, count + 1)
    selected.push({ ...item, rank: selected.length + 1 })
  }

  return selected
}

export interface AuthorRisingStarItem {
  nickname: string
  recentMessages: number
  recentReactions: number
  historicalMessages: number
  risingScore: number
  growthRatio: number
  tier: 'breakout' | 'rising' | 'steady'
}

export function scoreAuthorRisingStars(
  messages: readonly GuestbookMessageLike[],
  reactions?: ReactionSummaryLike,
  options: {
    nowMs?: number
    recentDays?: number
    minMessages?: number
    limit?: number
  } = {},
): AuthorRisingStarItem[] {
  const limit = options.limit ?? 5
  if (limit <= 0 || messages.length === 0) return []

  const nowMs = options.nowMs ?? Date.now()
  const recentDays = Math.max(1, Math.floor(options.recentDays ?? 14))
  const minMessages = Math.max(1, Math.floor(options.minMessages ?? 1))
  const cutoffMs = nowMs - recentDays * DAY_MS

  const byAuthor = new Map<
    string,
    { recentMessages: number; recentReactions: number; historicalMessages: number; historicalReactions: number }
  >()

  for (const msg of messages) {
    const nick = msg.nickname.trim() || '匿名'
    const rx = countMessageReactions(reactions, msg.id)
    const isRecent = msg.created_at >= cutoffMs
    const cur = byAuthor.get(nick) ?? {
      recentMessages: 0,
      recentReactions: 0,
      historicalMessages: 0,
      historicalReactions: 0,
    }
    if (isRecent) {
      cur.recentMessages += 1
      cur.recentReactions += rx
    } else {
      cur.historicalMessages += 1
      cur.historicalReactions += rx
    }
    byAuthor.set(nick, cur)
  }

  const results: AuthorRisingStarItem[] = []
  for (const [nickname, stats] of byAuthor.entries()) {
    const totalMsgs = stats.recentMessages + stats.historicalMessages
    if (totalMsgs < minMessages || stats.recentMessages === 0) continue

    const recentEngagement = stats.recentMessages * 5 + stats.recentReactions * 8
    const historicalEngagement = stats.historicalMessages * 5 + stats.historicalReactions * 8
    const growthRatio =
      historicalEngagement > 0
        ? Math.round((recentEngagement / historicalEngagement) * 100) / 100
        : recentEngagement > 0
          ? 2
          : 0

    const risingScore = Math.round(recentEngagement * (1 + Math.min(2, growthRatio) * 0.5))
    const tier: AuthorRisingStarItem['tier'] =
      growthRatio >= 1.5 && risingScore >= 20 ? 'breakout' : risingScore >= 12 ? 'rising' : 'steady'

    results.push({
      nickname,
      recentMessages: stats.recentMessages,
      recentReactions: stats.recentReactions,
      historicalMessages: stats.historicalMessages,
      risingScore,
      growthRatio,
      tier,
    })
  }

  return results
    .sort((a, b) => b.risingScore - a.risingScore || b.recentReactions - a.recentReactions || b.recentMessages - a.recentMessages)
    .slice(0, limit)
}

export interface DecayLeaderboardItem<T extends GuestbookMessageLike = GuestbookMessage> {
  rank: number
  message: T
  rawEngagement: number
  decayFactor: number
  decayedScore: number
  ageHours: number
  reactionCount: number
  replyCount: number
}

export function computeEngagementDecayLeaderboard<T extends GuestbookMessageLike = GuestbookMessage>(
  messages: readonly T[],
  options: {
    reactions?: ReactionSummaryLike
    repliesByParent?: RankHotGuestbookOptions['repliesByParent']
    nowMs?: number
    halfLifeHours?: number
    limit?: number
  } = {},
): DecayLeaderboardItem<T>[] {
  const limit = options.limit ?? 10
  if (limit <= 0 || messages.length === 0) return []

  const nowMs = options.nowMs ?? Date.now()
  const halfLifeHours = Math.max(1, options.halfLifeHours ?? 48)
  const hourMs = 3_600_000

  const items: Omit<DecayLeaderboardItem<T>, 'rank'>[] = []

  for (const message of messages) {
    if (message.parent_id && message.parent_id > 0) continue
    const reactionCount = countMessageReactions(options.reactions, message.id)
    const replyCount = resolveReplyCount(options.repliesByParent, message.id)
    const rawEngagement = reactionCount * 3 + replyCount * 4 + 1
    const ageHours = Math.max(0, Math.round(((nowMs - message.created_at) / hourMs) * 10) / 10)
    const decayFactor = Math.round(Math.pow(0.5, ageHours / halfLifeHours) * 1000) / 1000
    const decayedScore = Math.round(rawEngagement * decayFactor * 100) / 100

    items.push({
      message,
      rawEngagement,
      decayFactor,
      decayedScore,
      ageHours,
      reactionCount,
      replyCount,
    })
  }

  return items
    .sort((a, b) => b.decayedScore - a.decayedScore || b.rawEngagement - a.rawEngagement || b.message.id - a.message.id)
    .slice(0, limit)
    .map((item, idx) => ({ ...item, rank: idx + 1 }))
}
