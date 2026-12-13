import { GUESTBOOK_STICKERS_V2, type GuestbookStickerItem } from './guestbook-stickers.ts'
import { getStickerMetadata, type StickerSeasonTag } from './guestbook-stickers-v10.ts'
import { extractStickerTokensV11 } from './guestbook-stickers-v11.ts'
import {
  detectStickerCombosV13,
  rankStickerMessagesV13,
  filterStickersByPackV13,
  type StickerStreakV13,
  type StickerComboReportV13,
  type RankedStickerMessageV13,
  type StickerPackFilterResultV13,
} from './guestbook-stickers-v13.ts'

export {
  detectStickerCombosV13,
  rankStickerMessagesV13,
  filterStickersByPackV13,
  type StickerStreakV13,
  type StickerComboReportV13,
  type RankedStickerMessageV13,
  type StickerPackFilterResultV13,
}

export interface TrendingStickerStatV14 {
  token: string
  label: string
  season: StickerSeasonTag | 'unknown'
  totalCount: number
  messageCount: number
  maxStreak: number
}

export interface AuthorStickerSummaryV14 {
  author: string
  totalMessages: number
  messagesWithStickers: number
  totalStickers: number
  uniqueStickers: number
  maxStreak: number
  favoriteToken: string | null
  favoriteCount: number
}

export interface StickerPackFilterOptionsV14 {
  sortBy?: 'default' | 'label' | 'token'
  tokens?: ReadonlyArray<string>
}

export function detectStickerCombosV14(text: string): StickerComboReportV13 {
  return detectStickerCombosV13(text)
}

export function rankStickerMessagesV14<TId extends string | number>(
  entries: ReadonlyArray<{ id: TId; content: string }>,
  options: { limit?: number; season?: StickerSeasonTag } = {},
): RankedStickerMessageV13<TId>[] {
  return rankStickerMessagesV13(entries, options)
}

export function filterStickersByPackV14(
  season: StickerSeasonTag | 'all' = 'all',
  query = '',
  options: StickerPackFilterOptionsV14 = {},
): StickerPackFilterResultV13 {
  const base = filterStickersByPackV13(season, query)
  const tokenSet = options.tokens ? new Set(options.tokens) : null

  let items: Array<GuestbookStickerItem & { season: StickerSeasonTag | 'unknown' }> = tokenSet
    ? base.items.filter((item) => tokenSet.has(item.token))
    : [...base.items]

  if (options.sortBy === 'label') {
    items = items.sort((a, b) => a.label.localeCompare(b.label) || a.token.localeCompare(b.token))
  } else if (options.sortBy === 'token') {
    items = items.sort((a, b) => a.token.localeCompare(b.token))
  }

  return {
    season: base.season,
    total: items.length,
    items,
  }
}

export function summarizeTrendingStickersV14(
  entries: ReadonlyArray<{ content: string }>,
  options: { limit?: number; season?: StickerSeasonTag } = {},
): TrendingStickerStatV14[] {
  const stickerMap = new Map<string, GuestbookStickerItem>(
    GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
  )
  const stats = new Map<string, TrendingStickerStatV14>()

  for (const entry of entries) {
    const tokens = extractStickerTokensV11(entry.content)
    if (tokens.length === 0) {
      continue
    }

    const combos = detectStickerCombosV13(entry.content)
    const entryMaxStreakByToken = new Map<string, number>()
    for (const streak of combos.streaks) {
      const prev = entryMaxStreakByToken.get(streak.token) ?? 1
      if (streak.count > prev) {
        entryMaxStreakByToken.set(streak.token, streak.count)
      }
    }

    const seenInMessage = new Set<string>()
    for (const token of tokens) {
      const season = getStickerMetadata(token)?.season ?? 'unknown'
      if (options.season && season !== options.season) {
        continue
      }

      let current = stats.get(token)
      if (!current) {
        const meta = stickerMap.get(token)
        current = {
          token,
          label: meta?.label ?? token,
          season,
          totalCount: 0,
          messageCount: 0,
          maxStreak: 1,
        }
        stats.set(token, current)
      }

      current.totalCount += 1
      if (!seenInMessage.has(token)) {
        seenInMessage.add(token)
        current.messageCount += 1
      }

      const streakInMsg = entryMaxStreakByToken.get(token) ?? 1
      if (streakInMsg > current.maxStreak) {
        current.maxStreak = streakInMsg
      }
    }
  }

  const limit = Math.max(1, options.limit ?? stats.size)
  return Array.from(stats.values())
    .sort(
      (a, b) =>
        b.totalCount - a.totalCount ||
        b.messageCount - a.messageCount ||
        a.token.localeCompare(b.token),
    )
    .slice(0, limit)
}

export function summarizeAuthorStickersV14(
  entries: ReadonlyArray<{ author?: string | null; content: string }>,
  options: { limit?: number } = {},
): AuthorStickerSummaryV14[] {
  const byAuthor = new Map<
    string,
    {
      totalMessages: number
      messagesWithStickers: number
      totalStickers: number
      maxStreak: number
      tokenCounts: Map<string, number>
    }
  >()

  for (const entry of entries) {
    const author = entry.author?.trim() || '匿名'
    let record = byAuthor.get(author)
    if (!record) {
      record = {
        totalMessages: 0,
        messagesWithStickers: 0,
        totalStickers: 0,
        maxStreak: 0,
        tokenCounts: new Map<string, number>(),
      }
      byAuthor.set(author, record)
    }

    record.totalMessages += 1
    const tokens = extractStickerTokensV11(entry.content)
    if (tokens.length === 0) {
      continue
    }

    record.messagesWithStickers += 1
    record.totalStickers += tokens.length

    const combos = detectStickerCombosV13(entry.content)
    if (combos.maxStreak > record.maxStreak) {
      record.maxStreak = combos.maxStreak
    }

    for (const token of tokens) {
      record.tokenCounts.set(token, (record.tokenCounts.get(token) ?? 0) + 1)
    }
  }

  const summaries: AuthorStickerSummaryV14[] = Array.from(byAuthor.entries()).map(
    ([author, record]) => {
      let favoriteToken: string | null = null
      let favoriteCount = 0

      for (const [token, count] of record.tokenCounts.entries()) {
        if (
          count > favoriteCount ||
          (count === favoriteCount && favoriteToken !== null && token.localeCompare(favoriteToken) < 0)
        ) {
          favoriteToken = token
          favoriteCount = count
        }
      }

      return {
        author,
        totalMessages: record.totalMessages,
        messagesWithStickers: record.messagesWithStickers,
        totalStickers: record.totalStickers,
        uniqueStickers: record.tokenCounts.size,
        maxStreak: record.maxStreak,
        favoriteToken,
        favoriteCount,
      }
    },
  )

  const limit = Math.max(1, options.limit ?? summaries.length)
  return summaries
    .sort(
      (a, b) =>
        b.totalStickers - a.totalStickers ||
        b.messagesWithStickers - a.messagesWithStickers ||
        a.author.localeCompare(b.author),
    )
    .slice(0, limit)
}
