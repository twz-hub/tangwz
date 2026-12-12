export type FeaturedSelectReason = 'pinned' | 'hot' | 'warm' | 'recent'
export type FeaturedFilterTab = 'all' | 'pinned' | 'hot' | 'warm'

export interface GuestbookFeaturedInput {
  id: number
  nickname: string
  content: string
  created_at: number
  parent_id?: number | null
}

export interface FeaturedGuestbookItem {
  id: number
  nickname: string
  initial: string
  content: string
  created_at: number
  dateLabel: string
  score: number
  reactionCount: number
  replyCount: number
  isPinned: boolean
  reason: FeaturedSelectReason
  reasonLabel: string
}

export interface FeaturedGuestbookSummary {
  totalMessages: number
  uniqueAuthors: number
  featuredCount: number
  pinnedCount: number
  totalReactions: number
  items: FeaturedGuestbookItem[]
}

const UNSAFE_FEATURE_PATTERN =
  /https?:\/\/|www\.|(?:加微|微信群|QQ群|代购|刷单|兼职日结|免费领|傻逼|操你|妈的|去死|垃圾站|<script)/i

const WARM_KEYWORDS = ['喜欢', '祝福', '久久', '幸福', '加油', '好看', '温暖', '浪漫', '棒', '宝藏', '开心', '贴贴', '比心', '抱抱', '干杯']

function formatDateLabel(ts: number): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '近期'
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getInitial(name: string): string {
  const clean = name.trim() || '匿名'
  return Array.from(clean)[0]?.toUpperCase() ?? '匿'
}

function sumReactions(
  msgId: number,
  reactions?: Record<string, Record<string, { count: number; reacted?: boolean }>>,
): number {
  if (!reactions) return 0
  const map = reactions[String(msgId)]
  if (!map || typeof map !== 'object') return 0
  return Object.values(map).reduce((sum, entry) => sum + (typeof entry?.count === 'number' && entry.count > 0 ? entry.count : 0), 0)
}

export function selectFeaturedGuestbook(
  messages: readonly GuestbookFeaturedInput[],
  options: {
    pinnedIds?: readonly number[]
    reactions?: Record<string, Record<string, { count: number; reacted?: boolean }>>
    moderationMap?: Record<string, 'approved' | 'pending' | 'hidden'>
    filter?: FeaturedFilterTab
    limit?: number
  } = {},
): FeaturedGuestbookSummary {
  const pinnedSet = new Set(options.pinnedIds ?? [])
  const moderationMap = options.moderationMap ?? {}
  const filter = options.filter ?? 'all'
  const limit = options.limit ?? 6

  const replyCounts = new Map<number, number>()
  const authors = new Set<string>()
  let totalReactions = 0

  for (const m of messages) {
    const nick = m.nickname.trim() || '匿名'
    authors.add(nick)
    totalReactions += sumReactions(m.id, options.reactions)
    if (typeof m.parent_id === 'number' && m.parent_id > 0) {
      replyCounts.set(m.parent_id, (replyCounts.get(m.parent_id) ?? 0) + 1)
    }
  }

  const candidates: FeaturedGuestbookItem[] = []
  let pinnedCount = 0

  for (const msg of messages) {
    // Only feature top-level messages that are not hidden/pending or spammy
    if (typeof msg.parent_id === 'number' && msg.parent_id > 0) continue
    const modStatus = moderationMap[String(msg.id)]
    if (modStatus === 'hidden' || modStatus === 'pending') continue
    const text = msg.content.trim()
    if (!text || UNSAFE_FEATURE_PATTERN.test(`${msg.nickname} ${text}`)) continue

    const isPinned = pinnedSet.has(msg.id)
    if (isPinned) pinnedCount += 1

    const reactionCount = sumReactions(msg.id, options.reactions)
    const replyCount = replyCounts.get(msg.id) ?? 0
    const hasWarmWord = WARM_KEYWORDS.some((kw) => text.includes(kw))
    const lengthBonus = text.length >= 12 && text.length <= 180 ? 8 : text.length >= 5 ? 3 : 0

    const score =
      (isPinned ? 100 : 0) +
      reactionCount * 12 +
      replyCount * 10 +
      (hasWarmWord ? 15 : 0) +
      lengthBonus

    let reason: FeaturedSelectReason = 'recent'
    let reasonLabel = '近期留声'
    if (isPinned) {
      reason = 'pinned'
      reasonLabel = '站长置顶'
    } else if (reactionCount + replyCount >= 2) {
      reason = 'hot'
      reasonLabel = '高赞互动'
    } else if (hasWarmWord || text.length >= 16) {
      reason = 'warm'
      reasonLabel = '暖心寄语'
    }

    const nickname = msg.nickname.trim() || '匿名'
    candidates.push({
      id: msg.id,
      nickname,
      initial: getInitial(nickname),
      content: text,
      created_at: msg.created_at,
      dateLabel: formatDateLabel(msg.created_at),
      score,
      reactionCount,
      replyCount,
      isPinned,
      reason,
      reasonLabel,
    })
  }

  const filtered = candidates.filter((item) => {
    if (filter === 'pinned') return item.isPinned
    if (filter === 'hot') return item.reason === 'hot' || item.reactionCount + item.replyCount > 0
    if (filter === 'warm') return item.reason === 'warm'
    return true
  })

  filtered.sort((a, b) => b.score - a.score || b.created_at - a.created_at)

  return {
    totalMessages: messages.length,
    uniqueAuthors: authors.size,
    featuredCount: filtered.length,
    pinnedCount,
    totalReactions,
    items: filtered.slice(0, Math.max(1, limit)),
  }
}
