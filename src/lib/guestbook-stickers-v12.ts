import { GUESTBOOK_STICKERS_V2, type GuestbookStickerItem } from './guestbook-stickers.ts'
import { getStickerMetadata, type StickerSeasonTag } from './guestbook-stickers-v10.ts'
import {
  extractStickerTokensV11,
  summarizeStickerCombosV11,
  suggestStickersForTextV11,
} from './guestbook-stickers-v11.ts'

export type StickerMessageSegmentV12 =
  | { type: 'text'; value: string }
  | { type: 'sticker'; token: string; sticker: GuestbookStickerItem }

export interface StickerSeasonBreakdownV12 {
  season: StickerSeasonTag | 'unknown'
  count: number
  tokens: string[]
}

export interface StickerMoodMatchV12 {
  sticker: GuestbookStickerItem
  reason: 'keyword' | 'season' | 'popular'
  score: number
}

const TOKEN_SPLIT_REGEX = /(\[[^\[\]\s]{1,8}\])/g
const STICKER_BY_TOKEN = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

export function parseStickerSegmentsV12(text: string): StickerMessageSegmentV12[] {
  if (!text) return []
  const parts = text.split(TOKEN_SPLIT_REGEX)
  const segments: StickerMessageSegmentV12[] = []

  for (const part of parts) {
    if (!part) continue
    const sticker = STICKER_BY_TOKEN.get(part)
    if (sticker) {
      segments.push({ type: 'sticker', token: part, sticker })
      continue
    }
    const last = segments[segments.length - 1]
    if (last && last.type === 'text') {
      last.value += part
    } else {
      segments.push({ type: 'text', value: part })
    }
  }

  return segments
}

export function analyzeStickerSeasonsV12(
  messages: ReadonlyArray<string>,
): StickerSeasonBreakdownV12[] {
  const counts = new Map<StickerSeasonTag | 'unknown', { count: number; tokens: Set<string> }>()

  for (const msg of messages) {
    const tokens = extractStickerTokensV11(msg)
    for (const token of tokens) {
      const season: StickerSeasonTag | 'unknown' = getStickerMetadata(token)?.season ?? 'unknown'
      const entry = counts.get(season) ?? { count: 0, tokens: new Set<string>() }
      entry.count += 1
      entry.tokens.add(token)
      counts.set(season, entry)
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .map(([season, entry]) => ({
      season,
      count: entry.count,
      tokens: [...entry.tokens].sort((a, b) => a.localeCompare(b)),
    }))
}

export function recommendStickersWithHistoryV12(
  text: string,
  recentMessages: ReadonlyArray<string>,
  options: { season?: StickerSeasonTag; limit?: number } = {},
): StickerMoodMatchV12[] {
  const limit = Math.max(1, options.limit ?? 4)
  const baseSuggestions = suggestStickersForTextV11(text, {
    season: options.season,
    limit: GUESTBOOK_STICKERS_V2.length,
  })
  const history = summarizeStickerCombosV11(recentMessages, GUESTBOOK_STICKERS_V2.length)
  const historyCounts = new Map(history.topStickers.map((item) => [item.token, item.count]))

  const ranked: StickerMoodMatchV12[] = baseSuggestions.map((item) => {
    const usageCount = historyCounts.get(item.sticker.token) ?? 0
    const historyBoost = Math.min(4, usageCount)
    const meta = getStickerMetadata(item.sticker.token)
    const reason: StickerMoodMatchV12['reason'] = item.matchedKeyword
      ? 'keyword'
      : options.season && meta?.season === options.season
        ? 'season'
        : 'popular'

    return {
      sticker: item.sticker,
      reason,
      score: item.score + historyBoost,
    }
  })

  return ranked
    .sort((a, b) => b.score - a.score || a.sticker.token.localeCompare(b.sticker.token))
    .slice(0, limit)
}
