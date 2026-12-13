import { GUESTBOOK_STICKERS_V2, type GuestbookStickerItem } from './guestbook-stickers.ts'
import { getStickerMetadata, type StickerSeasonTag } from './guestbook-stickers-v10.ts'
import { extractStickerTokensV11 } from './guestbook-stickers-v11.ts'
import { parseStickerSegmentsV12 } from './guestbook-stickers-v12.ts'

export interface StickerStreakV13 {
  token: string
  count: number
  sticker: GuestbookStickerItem
}

export interface StickerComboReportV13 {
  totalCount: number
  uniqueCount: number
  maxStreak: number
  streaks: StickerStreakV13[]
}

export interface RankedStickerMessageV13<TId extends string | number = string | number> {
  id: TId
  score: number
  totalStickers: number
  uniqueStickers: number
  maxStreak: number
  seasonMatches: number
}

export interface StickerPackFilterResultV13 {
  season: StickerSeasonTag | 'all'
  total: number
  items: Array<GuestbookStickerItem & { season: StickerSeasonTag | 'unknown' }>
}

export function detectStickerCombosV13(text: string): StickerComboReportV13 {
  const segments = parseStickerSegmentsV12(text)
  const streaks: StickerStreakV13[] = []
  const uniqueTokens = new Set<string>()
  let totalCount = 0
  let current: StickerStreakV13 | null = null

  for (const seg of segments) {
    if (seg.type !== 'sticker') {
      if (current && current.count >= 2) {
        streaks.push(current)
      }
      current = null
      continue
    }

    totalCount += 1
    uniqueTokens.add(seg.token)

    if (current && current.token === seg.token) {
      current.count += 1
    } else {
      if (current && current.count >= 2) {
        streaks.push(current)
      }
      current = { token: seg.token, count: 1, sticker: seg.sticker }
    }
  }

  if (current && current.count >= 2) {
    streaks.push(current)
  }

  const maxStreak = streaks.reduce((max, item) => Math.max(max, item.count), totalCount > 0 ? 1 : 0)

  return {
    totalCount,
    uniqueCount: uniqueTokens.size,
    maxStreak,
    streaks,
  }
}

export function rankStickerMessagesV13<TId extends string | number>(
  entries: ReadonlyArray<{ id: TId; content: string }>,
  options: { limit?: number; season?: StickerSeasonTag } = {},
): RankedStickerMessageV13<TId>[] {
  const limit = Math.max(1, options.limit ?? entries.length)

  const ranked: RankedStickerMessageV13<TId>[] = entries
    .map((entry) => {
      const combos = detectStickerCombosV13(entry.content)
      const tokens = extractStickerTokensV11(entry.content)
      const seasonMatches = options.season
        ? tokens.filter((token) => getStickerMetadata(token)?.season === options.season).length
        : 0

      const streakBonus = combos.maxStreak >= 2 ? (combos.maxStreak - 1) * 2 : 0
      const score =
        combos.totalCount * 2 + combos.uniqueCount * 3 + streakBonus + seasonMatches * 2

      return {
        id: entry.id,
        score,
        totalStickers: combos.totalCount,
        uniqueStickers: combos.uniqueCount,
        maxStreak: combos.maxStreak,
        seasonMatches,
      }
    })
    .filter((item) => item.totalStickers > 0)

  return ranked
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.totalStickers - a.totalStickers ||
        String(a.id).localeCompare(String(b.id)),
    )
    .slice(0, limit)
}

export function filterStickersByPackV13(
  season: StickerSeasonTag | 'all' = 'all',
  query = '',
): StickerPackFilterResultV13 {
  const normalizedQuery = query.trim().toLowerCase()

  const items = GUESTBOOK_STICKERS_V2.map((item) => ({
    ...item,
    season: getStickerMetadata(item.token)?.season ?? ('unknown' as const),
  })).filter((item) => {
    if (season !== 'all' && item.season !== season) {
      return false
    }
    if (!normalizedQuery) {
      return true
    }
    return (
      item.token.toLowerCase().includes(normalizedQuery) ||
      item.label.toLowerCase().includes(normalizedQuery)
    )
  })

  return {
    season,
    total: items.length,
    items,
  }
}
