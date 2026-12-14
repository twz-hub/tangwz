export type FeaturedSelectReason = 'pinned' | 'hot' | 'warm' | 'recent'
export type FeaturedFilterTab = 'all' | 'pinned' | 'hot' | 'warm'
export type GuestbookHighlightTheme = 'all' | 'blessing' | 'tech' | 'design' | 'daily'
export type FeaturedSortMode = 'score' | 'newest' | 'reactions'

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
  theme: Exclude<GuestbookHighlightTheme, 'all'>
  themeLabel: string
}

export interface FeaturedGuestbookSummary {
  totalMessages: number
  uniqueAuthors: number
  featuredCount: number
  pinnedCount: number
  totalReactions: number
  items: FeaturedGuestbookItem[]
}

export interface GuestbookFriendRollEntry {
  nickname: string
  initial: string
  messageCount: number
  reactionCount: number
  latestAt: number
}

const UNSAFE_FEATURE_PATTERN =
  /https?:\/\/|www\.|(?:加微|微信群|QQ群|代购|刷单|兼职日结|免费领|傻逼|操你|妈的|去死|垃圾站|<script)/i

const WARM_KEYWORDS = ['喜欢', '祝福', '久久', '幸福', '加油', '好看', '温暖', '浪漫', '棒', '宝藏', '开心', '贴贴', '比心', '抱抱', '干杯']
const BLESSING_KEYWORDS = ['祝福', '久久', '幸福', '百年好合', '甜蜜', '纪念日', '快乐', '早生贵子', '长长久久', '浪漫']
const TECH_KEYWORDS = ['代码', '性能', '部署', '架构', 'Cloudflare', 'Worker', 'Vue', 'Three', '开源', '技术', '速度', '接口', '博客']
const DESIGN_KEYWORDS = ['设计', '审美', '好看', '玻璃', '壁纸', '动画', '配色', '细节', '精致', '丝滑', 'UI', '视觉']

const THEME_LABELS: Record<Exclude<GuestbookHighlightTheme, 'all'>, string> = {
  blessing: '真挚祝福',
  tech: '技术交流',
  design: '设计夸夸',
  daily: '日常打卡',
}

export function classifyMessageTheme(content: string): Exclude<GuestbookHighlightTheme, 'all'> {
  const text = content || ''
  if (BLESSING_KEYWORDS.some((kw) => text.includes(kw))) return 'blessing'
  if (TECH_KEYWORDS.some((kw) => text.toLowerCase().includes(kw.toLowerCase()))) return 'tech'
  if (DESIGN_KEYWORDS.some((kw) => text.toLowerCase().includes(kw.toLowerCase()))) return 'design'
  return 'daily'
}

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
    theme?: GuestbookHighlightTheme
    query?: string
    sort?: FeaturedSortMode
    limit?: number
  } = {},
): FeaturedGuestbookSummary {
  const pinnedSet = new Set(options.pinnedIds ?? [])
  const moderationMap = options.moderationMap ?? {}
  const filter = options.filter ?? 'all'
  const themeFilter = options.theme ?? 'all'
  const query = (options.query ?? '').trim().toLowerCase()
  const sortMode = options.sort ?? 'score'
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
    const theme = classifyMessageTheme(text)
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
      theme,
      themeLabel: THEME_LABELS[theme],
    })
  }

  const filtered = candidates.filter((item) => {
    if (filter === 'pinned' && !item.isPinned) return false
    if (filter === 'hot' && !(item.reason === 'hot' || item.reactionCount + item.replyCount > 0)) return false
    if (filter === 'warm' && item.reason !== 'warm') return false
    if (themeFilter !== 'all' && item.theme !== themeFilter) return false
    if (query) {
      const hay = `${item.nickname} ${item.content} ${item.themeLabel}`.toLowerCase()
      if (!hay.includes(query)) return false
    }
    return true
  })

  if (sortMode === 'newest') {
    filtered.sort((a, b) => b.created_at - a.created_at || b.score - a.score)
  } else if (sortMode === 'reactions') {
    filtered.sort(
      (a, b) =>
        b.reactionCount + b.replyCount - (a.reactionCount + a.replyCount) ||
        b.score - a.score ||
        b.created_at - a.created_at,
    )
  } else {
    filtered.sort((a, b) => b.score - a.score || b.created_at - a.created_at)
  }

  return {
    totalMessages: messages.length,
    uniqueAuthors: authors.size,
    featuredCount: filtered.length,
    pinnedCount,
    totalReactions,
    items: filtered.slice(0, Math.max(1, limit)),
  }
}

export function buildGuestbookFriendRoll(
  messages: readonly GuestbookFeaturedInput[],
  reactions?: Record<string, Record<string, { count: number; reacted?: boolean }>>,
  limit = 8,
): GuestbookFriendRollEntry[] {
  const map = new Map<string, GuestbookFriendRollEntry>()

  for (const msg of messages) {
    const text = (msg.content ?? '').trim()
    if (!text || UNSAFE_FEATURE_PATTERN.test(`${msg.nickname} ${text}`)) continue
    const nick = msg.nickname.trim() || '匿名'
    const rx = sumReactions(msg.id, reactions)
    const existing = map.get(nick)
    if (existing) {
      existing.messageCount += 1
      existing.reactionCount += rx
      if (msg.created_at > existing.latestAt) existing.latestAt = msg.created_at
    } else {
      map.set(nick, {
        nickname: nick,
        initial: getInitial(nick),
        messageCount: 1,
        reactionCount: rx,
        latestAt: msg.created_at,
      })
    }
  }

  return Array.from(map.values())
    .sort(
      (a, b) =>
        b.messageCount * 3 + b.reactionCount * 2 - (a.messageCount * 3 + a.reactionCount * 2) ||
        b.latestAt - a.latestAt,
    )
    .slice(0, Math.max(1, limit))
}

export function pickSpotlightGuestbookItem(
  items: readonly FeaturedGuestbookItem[],
  seed = 0,
): FeaturedGuestbookItem | null {
  if (!items.length) return null
  const idx = Math.abs(Math.trunc(seed)) % items.length
  return items[idx] ?? items[0] ?? null
}

export function formatFeaturedGuestbookMarkdown(summary: FeaturedGuestbookSummary): string {
  const lines = [
    '# 留言板精选回响',
    '',
    `> 共收录 ${summary.totalMessages} 条留言 · ${summary.uniqueAuthors} 位访客 · ${summary.totalReactions} 次暖心互动`,
    '',
  ]
  if (!summary.items.length) {
    lines.push('_暂无符合筛选的精选留言_')
    return lines.join('\n')
  }
  for (const item of summary.items) {
    lines.push(
      `- **${item.nickname}**（${item.dateLabel} · ${item.themeLabel} · ${item.reasonLabel}）：「${item.content}」`,
    )
  }
  return lines.join('\n')
}
