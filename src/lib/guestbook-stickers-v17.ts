import { extractStickerTokensV11 } from './guestbook-stickers-v11.ts'
import {
  analyzeStickerPairsV15,
  buildStickerCooccurrenceMatrixV16,
  computeStickerEngagementV15,
  detectStickerCombosV14,
  filterStickersByPackV14,
  rankStickerMessagesV14,
  recommendRelatedStickersV16,
  summarizeAuthorStickersV14,
  summarizeStickerSeasonsV15,
  summarizeStickerStreakLeaderboardV16,
  summarizeTrendingStickersV14,
  type AuthorStickerSummaryV14,
  type RankedStickerMessageV13,
  type RecommendedStickerV16,
  type StickerComboReportV13,
  type StickerCooccurrenceEntryV16,
  type StickerCooccurrencePartnerV16,
  type StickerEngagementReportV15,
  type StickerPackFilterOptionsV14,
  type StickerPackFilterResultV13,
  type StickerPairStatV15,
  type StickerSeasonStatV15,
  type StickerStreakLeaderV16,
  type StickerStreakV13,
  type TrendingStickerStatV14,
} from './guestbook-stickers-v16.ts'

export {
  analyzeStickerPairsV15,
  buildStickerCooccurrenceMatrixV16,
  computeStickerEngagementV15,
  detectStickerCombosV14,
  filterStickersByPackV14,
  rankStickerMessagesV14,
  recommendRelatedStickersV16,
  summarizeAuthorStickersV14,
  summarizeStickerSeasonsV15,
  summarizeStickerStreakLeaderboardV16,
  summarizeTrendingStickersV14,
  type AuthorStickerSummaryV14,
  type RankedStickerMessageV13,
  type RecommendedStickerV16,
  type StickerComboReportV13,
  type StickerCooccurrenceEntryV16,
  type StickerCooccurrencePartnerV16,
  type StickerEngagementReportV15,
  type StickerPackFilterOptionsV14,
  type StickerPackFilterResultV13,
  type StickerPairStatV15,
  type StickerSeasonStatV15,
  type StickerStreakLeaderV16,
  type StickerStreakV13,
  type TrendingStickerStatV14,
}

export type StickerBurstIntensityV17 = 'mild' | 'hot' | 'super'

export interface StickerBurstEntryInputV17 {
  author?: string
  content: string
  createdAt: number | string
}

export interface StickerBurstEventV17 {
  token: string
  count: number
  uniqueAuthors: number
  startTime: number
  endTime: number
  durationMs: number
  intensity: StickerBurstIntensityV17
}

export type StickerSeasonV17 = 'spring' | 'summer' | 'autumn' | 'winter' | 'all-year'

export interface SeasonalCouplePackV17 {
  packId: string
  label: string
  season: StickerSeasonV17
  isCoupleExclusive: boolean
  tokens: readonly string[]
}

export interface StickerReactionEventV17 {
  author: string
  token: string
  timestamp: number
}

export interface StickerReactionRejectionV17 {
  event: StickerReactionEventV17
  reason: 'cooldown' | 'duplicate'
}

export interface StickerCooldownDedupResultV17 {
  accepted: StickerReactionEventV17[]
  rejected: StickerReactionRejectionV17[]
}

export type TrendingBadgeV17 = 'rising' | 'hot' | 'steady'

export interface TrendingStickerLeaderV17 {
  rank: number
  token: string
  totalCount: number
  uniqueAuthors: number
  score: number
  trendBadge: TrendingBadgeV17
}

export const COUPLE_SEASONAL_PACKS_V17: readonly SeasonalCouplePackV17[] = [
  {
    packId: 'couple-daily',
    label: '情侣日常',
    season: 'all-year',
    isCoupleExclusive: true,
    tokens: ['[比心]', '[抱抱]', '[亲亲]', '[贴贴]'],
  },
  {
    packId: 'couple-anniversary',
    label: '纪念日限定',
    season: 'all-year',
    isCoupleExclusive: true,
    tokens: ['[玫瑰]', '[礼花]', '[比心]', '[干杯]'],
  },
  {
    packId: 'spring-bloom',
    label: '春日花开',
    season: 'spring',
    isCoupleExclusive: false,
    tokens: ['[樱花]', '[春风]', '[加油]'],
  },
  {
    packId: 'summer-breeze',
    label: '夏日清凉',
    season: 'summer',
    isCoupleExclusive: false,
    tokens: ['[西瓜]', '[冰饮]', '[太阳]'],
  },
  {
    packId: 'autumn-maple',
    label: '秋日枫叶',
    season: 'autumn',
    isCoupleExclusive: false,
    tokens: ['[枫叶]', '[奶茶]', '[晚安]'],
  },
  {
    packId: 'winter-warmth',
    label: '冬日暖阳',
    season: 'winter',
    isCoupleExclusive: false,
    tokens: ['[雪花]', '[围巾]', '[抱抱]'],
  },
] as const

function toTimestampMs(value: number | string): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeAuthor(author?: string): string {
  const trimmed = (author ?? '').trim()
  return trimmed.length > 0 ? trimmed : '匿名'
}

function classifyBurstIntensity(count: number): StickerBurstIntensityV17 {
  if (count >= 6) return 'super'
  if (count >= 4) return 'hot'
  return 'mild'
}

export function detectStickerBurstV17(
  entries: ReadonlyArray<StickerBurstEntryInputV17>,
  options: { windowMs?: number; minCount?: number } = {},
): StickerBurstEventV17[] {
  const windowMs = typeof options.windowMs === 'number' && options.windowMs > 0 ? options.windowMs : 60_000
  const minCount = typeof options.minCount === 'number' && options.minCount >= 2 ? options.minCount : 3

  const eventsByToken = new Map<string, Array<{ time: number; author: string }>>()

  for (const entry of entries) {
    const time = toTimestampMs(entry.createdAt)
    if (time === null) continue
    const author = normalizeAuthor(entry.author)
    const tokens = extractStickerTokensV11(entry.content)
    for (const token of tokens) {
      let list = eventsByToken.get(token)
      if (!list) {
        list = []
        eventsByToken.set(token, list)
      }
      list.push({ time, author })
    }
  }

  const bursts: StickerBurstEventV17[] = []

  for (const [token, list] of eventsByToken.entries()) {
    list.sort((a, b) => a.time - b.time)
    let left = 0
    let bestStart = 0
    let bestEnd = -1
    let bestCount = 0

    for (let right = 0; right < list.length; right++) {
      while (list[right].time - list[left].time > windowMs) {
        left++
      }
      const count = right - left + 1
      if (count > bestCount) {
        bestCount = count
        bestStart = left
        bestEnd = right
      }
    }

    if (bestCount >= minCount && bestEnd >= bestStart) {
      const slice = list.slice(bestStart, bestEnd + 1)
      const uniqueAuthors = new Set(slice.map((item) => item.author)).size
      const startTime = slice[0].time
      const endTime = slice[slice.length - 1].time
      bursts.push({
        token,
        count: bestCount,
        uniqueAuthors,
        startTime,
        endTime,
        durationMs: endTime - startTime,
        intensity: classifyBurstIntensity(bestCount),
      })
    }
  }

  return bursts.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    if (b.uniqueAuthors !== a.uniqueAuthors) return b.uniqueAuthors - a.uniqueAuthors
    if (a.startTime !== b.startTime) return a.startTime - b.startTime
    return a.token.localeCompare(b.token)
  })
}

export function getSeasonalCouplePackV17(packId: string): SeasonalCouplePackV17 | null {
  return COUPLE_SEASONAL_PACKS_V17.find((pack) => pack.packId === packId) ?? null
}

export function filterEntriesBySeasonalPackV17<T extends { content: string }>(
  entries: ReadonlyArray<T>,
  options: { packId?: string; season?: StickerSeasonV17; coupleOnly?: boolean } = {},
): Array<{ entry: T; matchedTokens: string[]; packIds: string[] }> {
  const targetPacks = COUPLE_SEASONAL_PACKS_V17.filter((pack) => {
    if (options.packId && pack.packId !== options.packId) return false
    if (options.season && pack.season !== options.season) return false
    if (options.coupleOnly && !pack.isCoupleExclusive) return false
    return true
  })

  if (targetPacks.length === 0) return []

  const results: Array<{ entry: T; matchedTokens: string[]; packIds: string[] }> = []

  for (const entry of entries) {
    const tokens = extractStickerTokensV11(entry.content)
    if (tokens.length === 0) continue

    const matchedTokenSet = new Set<string>()
    const matchedPackIds: string[] = []

    for (const pack of targetPacks) {
      const packTokens = tokens.filter((token) => pack.tokens.includes(token))
      if (packTokens.length > 0) {
        matchedPackIds.push(pack.packId)
        for (const t of packTokens) matchedTokenSet.add(t)
      }
    }

    if (matchedPackIds.length > 0) {
      results.push({
        entry,
        matchedTokens: Array.from(matchedTokenSet),
        packIds: matchedPackIds,
      })
    }
  }

  return results
}

export function applyStickerCooldownAndDedupV17(
  events: ReadonlyArray<StickerReactionEventV17>,
  options: { cooldownMs?: number; dedupWindowMs?: number } = {},
): StickerCooldownDedupResultV17 {
  const cooldownMs = typeof options.cooldownMs === 'number' && options.cooldownMs >= 0 ? options.cooldownMs : 5_000
  const dedupWindowMs =
    typeof options.dedupWindowMs === 'number' && options.dedupWindowMs >= 0 ? options.dedupWindowMs : 30_000

  const sorted = [...events].sort((a, b) => a.timestamp - b.timestamp)
  const lastAuthorTime = new Map<string, number>()
  const lastAuthorTokenTime = new Map<string, number>()

  const accepted: StickerReactionEventV17[] = []
  const rejected: StickerReactionRejectionV17[] = []

  for (const event of sorted) {
    const author = normalizeAuthor(event.author)
    const pairKey = `${author}::${event.token}`

    const prevTokenTime = lastAuthorTokenTime.get(pairKey)
    if (prevTokenTime !== undefined && event.timestamp - prevTokenTime < dedupWindowMs) {
      rejected.push({ event, reason: 'duplicate' })
      continue
    }

    const prevAuthorTime = lastAuthorTime.get(author)
    if (prevAuthorTime !== undefined && event.timestamp - prevAuthorTime < cooldownMs) {
      rejected.push({ event, reason: 'cooldown' })
      continue
    }

    lastAuthorTime.set(author, event.timestamp)
    lastAuthorTokenTime.set(pairKey, event.timestamp)
    accepted.push(event)
  }

  return { accepted, rejected }
}

export function buildTrendingStickerLeaderboardV17(
  entries: ReadonlyArray<{ author?: string; content: string }>,
  options: { limit?: number } = {},
): TrendingStickerLeaderV17[] {
  const limit = typeof options.limit === 'number' && options.limit >= 0 ? options.limit : 10
  if (limit === 0) return []

  const coupleTokens = new Set<string>()
  for (const pack of COUPLE_SEASONAL_PACKS_V17) {
    if (pack.isCoupleExclusive) {
      for (const token of pack.tokens) coupleTokens.add(token)
    }
  }

  const stats = new Map<string, { totalCount: number; authors: Set<string> }>()

  for (const entry of entries) {
    const author = normalizeAuthor(entry.author)
    const tokens = extractStickerTokensV11(entry.content)
    for (const token of tokens) {
      let item = stats.get(token)
      if (!item) {
        item = { totalCount: 0, authors: new Set() }
        stats.set(token, item)
      }
      item.totalCount++
      item.authors.add(author)
    }
  }

  const ranked = Array.from(stats.entries())
    .map(([token, data]) => {
      const uniqueAuthors = data.authors.size
      const coupleBonus = coupleTokens.has(token) ? 2 : 0
      const score = data.totalCount * 2 + uniqueAuthors * 3 + coupleBonus
      const trendBadge: TrendingBadgeV17 =
        data.totalCount >= 5 && uniqueAuthors >= 2 ? 'hot' : uniqueAuthors >= 2 ? 'rising' : 'steady'
      return {
        token,
        totalCount: data.totalCount,
        uniqueAuthors,
        score,
        trendBadge,
      }
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount
      return a.token.localeCompare(b.token)
    })
    .slice(0, limit)
    .map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }))

  return ranked
}
