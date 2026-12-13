import { getStickerMetadata, type StickerSeasonTag } from './guestbook-stickers-v10.ts'
import { extractStickerTokensV11 } from './guestbook-stickers-v11.ts'
import {
  detectStickerCombosV14,
  filterStickersByPackV14,
  rankStickerMessagesV14,
  summarizeAuthorStickersV14,
  summarizeTrendingStickersV14,
  type AuthorStickerSummaryV14,
  type RankedStickerMessageV13,
  type StickerComboReportV13,
  type StickerPackFilterOptionsV14,
  type StickerPackFilterResultV13,
  type StickerStreakV13,
  type TrendingStickerStatV14,
} from './guestbook-stickers-v14.ts'

export {
  detectStickerCombosV14,
  filterStickersByPackV14,
  rankStickerMessagesV14,
  summarizeAuthorStickersV14,
  summarizeTrendingStickersV14,
  type AuthorStickerSummaryV14,
  type RankedStickerMessageV13,
  type StickerComboReportV13,
  type StickerPackFilterOptionsV14,
  type StickerPackFilterResultV13,
  type StickerStreakV13,
  type TrendingStickerStatV14,
}

export interface StickerPairStatV15 {
  pair: [string, string]
  messageCount: number
}

export interface StickerSeasonStatV15 {
  season: StickerSeasonTag | 'unknown'
  totalCount: number
  uniqueTokens: number
  share: number
}

export interface StickerEngagementReportV15 {
  totalMessages: number
  messagesWithStickers: number
  stickerRate: number
  totalStickers: number
  avgStickersPerMessage: number
  topSeason: StickerSeasonTag | 'unknown' | null
}

export function analyzeStickerPairsV15(
  entries: ReadonlyArray<{ content: string }>,
  options: { limit?: number } = {},
): StickerPairStatV15[] {
  const pairCounts = new Map<string, { pair: [string, string]; count: number }>()

  for (const entry of entries) {
    const uniqueTokens = Array.from(new Set(extractStickerTokensV11(entry.content))).sort()
    if (uniqueTokens.length < 2) continue

    for (let i = 0; i < uniqueTokens.length; i++) {
      for (let j = i + 1; j < uniqueTokens.length; j++) {
        const a = uniqueTokens[i]
        const b = uniqueTokens[j]
        const key = `${a}\0${b}`
        const existing = pairCounts.get(key)
        if (existing) {
          existing.count += 1
        } else {
          pairCounts.set(key, { pair: [a, b], count: 1 })
        }
      }
    }
  }

  const sorted = Array.from(pairCounts.values())
    .map((item) => ({
      pair: item.pair,
      messageCount: item.count,
    }))
    .sort(
      (a, b) =>
        b.messageCount - a.messageCount ||
        a.pair[0].localeCompare(b.pair[0]) ||
        a.pair[1].localeCompare(b.pair[1]),
    )

  if (typeof options.limit === 'number' && options.limit >= 0) {
    return sorted.slice(0, options.limit)
  }
  return sorted
}

export function summarizeStickerSeasonsV15(
  entries: ReadonlyArray<{ content: string }>,
): StickerSeasonStatV15[] {
  const buckets = new Map<
    StickerSeasonTag | 'unknown',
    { totalCount: number; tokens: Set<string> }
  >()
  let grandTotal = 0

  for (const entry of entries) {
    const tokens = extractStickerTokensV11(entry.content)
    for (const token of tokens) {
      const season = getStickerMetadata(token)?.season ?? 'unknown'
      let bucket = buckets.get(season)
      if (!bucket) {
        bucket = { totalCount: 0, tokens: new Set() }
        buckets.set(season, bucket)
      }
      bucket.totalCount += 1
      bucket.tokens.add(token)
      grandTotal += 1
    }
  }

  if (grandTotal === 0) return []

  return Array.from(buckets.entries())
    .map(([season, bucket]) => ({
      season,
      totalCount: bucket.totalCount,
      uniqueTokens: bucket.tokens.size,
      share: Number(((bucket.totalCount / grandTotal) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.totalCount - a.totalCount || a.season.localeCompare(b.season))
}

export function computeStickerEngagementV15(
  entries: ReadonlyArray<{ content: string }>,
): StickerEngagementReportV15 {
  const totalMessages = entries.length
  if (totalMessages === 0) {
    return {
      totalMessages: 0,
      messagesWithStickers: 0,
      stickerRate: 0,
      totalStickers: 0,
      avgStickersPerMessage: 0,
      topSeason: null,
    }
  }

  let messagesWithStickers = 0
  let totalStickers = 0

  for (const entry of entries) {
    const tokens = extractStickerTokensV11(entry.content)
    if (tokens.length > 0) {
      messagesWithStickers += 1
      totalStickers += tokens.length
    }
  }

  const seasons = summarizeStickerSeasonsV15(entries)

  return {
    totalMessages,
    messagesWithStickers,
    stickerRate: Number((messagesWithStickers / totalMessages).toFixed(2)),
    totalStickers,
    avgStickersPerMessage: Number((totalStickers / totalMessages).toFixed(2)),
    topSeason: seasons[0]?.season ?? null,
  }
}
