import { extractStickerTokensV11 } from './guestbook-stickers-v11.ts'
import {
  analyzeStickerPairsV15,
  computeStickerEngagementV15,
  detectStickerCombosV14,
  filterStickersByPackV14,
  rankStickerMessagesV14,
  summarizeAuthorStickersV14,
  summarizeStickerSeasonsV15,
  summarizeTrendingStickersV14,
  type AuthorStickerSummaryV14,
  type RankedStickerMessageV13,
  type StickerComboReportV13,
  type StickerEngagementReportV15,
  type StickerPackFilterOptionsV14,
  type StickerPackFilterResultV13,
  type StickerPairStatV15,
  type StickerSeasonStatV15,
  type StickerStreakV13,
  type TrendingStickerStatV14,
} from './guestbook-stickers-v15.ts'

export {
  analyzeStickerPairsV15,
  computeStickerEngagementV15,
  detectStickerCombosV14,
  filterStickersByPackV14,
  rankStickerMessagesV14,
  summarizeAuthorStickersV14,
  summarizeStickerSeasonsV15,
  summarizeTrendingStickersV14,
  type AuthorStickerSummaryV14,
  type RankedStickerMessageV13,
  type StickerComboReportV13,
  type StickerEngagementReportV15,
  type StickerPackFilterOptionsV14,
  type StickerPackFilterResultV13,
  type StickerPairStatV15,
  type StickerSeasonStatV15,
  type StickerStreakV13,
  type TrendingStickerStatV14,
}

export interface RecommendedStickerV16 {
  token: string
  coOccurrenceCount: number
  score: number
  reason: 'co-occurrence' | 'popular-fallback'
}

export interface StickerCooccurrencePartnerV16 {
  token: string
  count: number
  affinity: number
}

export interface StickerCooccurrenceEntryV16 {
  token: string
  messageCount: number
  partners: StickerCooccurrencePartnerV16[]
}

export interface StickerStreakLeaderV16 {
  author: string
  maxStreak: number
  streakToken: string | null
  totalStickers: number
  messageCount: number
}

export function recommendRelatedStickersV16(
  seedToken: string,
  entries: ReadonlyArray<{ content: string }>,
  options: { limit?: number; includePopularFallback?: boolean } = {},
): RecommendedStickerV16[] {
  const limit = typeof options.limit === 'number' && options.limit >= 0 ? options.limit : 5
  if (limit === 0 || !seedToken) return []

  const pairs = analyzeStickerPairsV15(entries)
  const recommendations: RecommendedStickerV16[] = []
  const seen = new Set<string>([seedToken])

  for (const item of pairs) {
    const [a, b] = item.pair
    if (a !== seedToken && b !== seedToken) continue
    const partner = a === seedToken ? b : a
    if (seen.has(partner)) continue
    seen.add(partner)
    recommendations.push({
      token: partner,
      coOccurrenceCount: item.messageCount,
      score: item.messageCount * 10,
      reason: 'co-occurrence',
    })
  }

  if (options.includePopularFallback !== false && recommendations.length < limit) {
    const trending = summarizeTrendingStickersV14(entries)
    for (const stat of trending) {
      if (seen.has(stat.token)) continue
      seen.add(stat.token)
      recommendations.push({
        token: stat.token,
        coOccurrenceCount: 0,
        score: stat.totalCount,
        reason: 'popular-fallback',
      })
      if (recommendations.length >= limit) break
    }
  }

  return recommendations.slice(0, limit)
}

export function buildStickerCooccurrenceMatrixV16(
  entries: ReadonlyArray<{ content: string }>,
  options: { partnerLimit?: number } = {},
): StickerCooccurrenceEntryV16[] {
  const tokenMessageCounts = new Map<string, number>()
  const partnerCounts = new Map<string, Map<string, number>>()

  for (const entry of entries) {
    const uniqueTokens = Array.from(new Set(extractStickerTokensV11(entry.content)))
    for (const token of uniqueTokens) {
      tokenMessageCounts.set(token, (tokenMessageCounts.get(token) ?? 0) + 1)
    }
    if (uniqueTokens.length < 2) continue

    for (let i = 0; i < uniqueTokens.length; i++) {
      for (let j = i + 1; j < uniqueTokens.length; j++) {
        const a = uniqueTokens[i]
        const b = uniqueTokens[j]
        let mapA = partnerCounts.get(a)
        if (!mapA) {
          mapA = new Map()
          partnerCounts.set(a, mapA)
        }
        mapA.set(b, (mapA.get(b) ?? 0) + 1)

        let mapB = partnerCounts.get(b)
        if (!mapB) {
          mapB = new Map()
          partnerCounts.set(b, mapB)
        }
        mapB.set(a, (mapB.get(a) ?? 0) + 1)
      }
    }
  }

  const partnerLimit =
    typeof options.partnerLimit === 'number' && options.partnerLimit >= 0
      ? options.partnerLimit
      : undefined

  return Array.from(tokenMessageCounts.entries())
    .map(([token, messageCount]) => {
      const rawPartners = partnerCounts.get(token) ?? new Map<string, number>()
      const partners = Array.from(rawPartners.entries())
        .map(([partnerToken, count]) => ({
          token: partnerToken,
          count,
          affinity: Number((count / messageCount).toFixed(4)),
        }))
        .sort((a, b) => b.count - a.count || a.token.localeCompare(b.token))

      return {
        token,
        messageCount,
        partners: partnerLimit !== undefined ? partners.slice(0, partnerLimit) : partners,
      }
    })
    .sort((a, b) => b.messageCount - a.messageCount || a.token.localeCompare(b.token))
}

export function summarizeStickerStreakLeaderboardV16(
  entries: ReadonlyArray<{ author?: string; content: string }>,
  options: { limit?: number } = {},
): StickerStreakLeaderV16[] {
  const byAuthor = new Map<
    string,
    { maxStreak: number; streakToken: string | null; totalStickers: number; messageCount: number }
  >()

  for (const entry of entries) {
    const author = entry.author?.trim() || '匿名'
    const combo = detectStickerCombosV14(entry.content)
    const current = byAuthor.get(author) ?? {
      maxStreak: 0,
      streakToken: null,
      totalStickers: 0,
      messageCount: 0,
    }

    current.messageCount += 1
    current.totalStickers += combo.totalCount

    const topStreak = combo.streaks[0]
    if (topStreak && topStreak.count > current.maxStreak) {
      current.maxStreak = topStreak.count
      current.streakToken = topStreak.token
    }

    byAuthor.set(author, current)
  }

  const sorted = Array.from(byAuthor.entries())
    .map(([author, stats]) => ({
      author,
      ...stats,
    }))
    .sort(
      (a, b) =>
        b.maxStreak - a.maxStreak ||
        b.totalStickers - a.totalStickers ||
        a.author.localeCompare(b.author),
    )

  if (typeof options.limit === 'number' && options.limit >= 0) {
    return sorted.slice(0, options.limit)
  }
  return sorted
}
