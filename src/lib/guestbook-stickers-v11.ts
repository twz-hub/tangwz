import { GUESTBOOK_STICKERS_V2, type GuestbookStickerItem } from './guestbook-stickers.ts'
import { getStickerMetadata, type StickerSeasonTag } from './guestbook-stickers-v10.ts'

export interface StickerUsageStatV11 {
  token: string
  count: number
  label: string
}

export interface StickerComboSummaryV11 {
  totalStickers: number
  uniqueStickers: number
  topStickers: StickerUsageStatV11[]
}

export interface StickerSuggestionV11 {
  sticker: GuestbookStickerItem
  matchedKeyword: string | null
  score: number
}

const TOKEN_REGEX = /\[[^\[\]\s]{1,8}\]/g

export function extractStickerTokensV11(text: string): string[] {
  if (!text) return []
  const matches = text.match(TOKEN_REGEX)
  if (!matches) return []
  const valid = new Set(GUESTBOOK_STICKERS_V2.map((s) => s.token))
  return matches.filter((t) => valid.has(t))
}

export function summarizeStickerCombosV11(
  messages: ReadonlyArray<string>,
  topLimit = 5,
): StickerComboSummaryV11 {
  const counts = new Map<string, number>()
  let totalStickers = 0

  for (const msg of messages) {
    const tokens = extractStickerTokensV11(msg)
    for (const token of tokens) {
      totalStickers += 1
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }

  const labelByToken = new Map(GUESTBOOK_STICKERS_V2.map((s) => [s.token, s.label]))
  const topStickers = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(1, topLimit))
    .map(([token, count]) => ({
      token,
      count,
      label: labelByToken.get(token) ?? token,
    }))

  return {
    totalStickers,
    uniqueStickers: counts.size,
    topStickers,
  }
}

export function suggestStickersForTextV11(
  text: string,
  options: { season?: StickerSeasonTag; limit?: number } = {},
): StickerSuggestionV11[] {
  const limit = Math.max(1, options.limit ?? 4)
  const lower = text.trim().toLowerCase()
  const scored: StickerSuggestionV11[] = []

  for (const sticker of GUESTBOOK_STICKERS_V2) {
    const meta = getStickerMetadata(sticker.token)
    let score = 0
    let matchedKeyword: string | null = null

    if (lower && meta) {
      for (const kw of meta.keywords) {
        if (lower.includes(kw.toLowerCase())) {
          score += 10
          matchedKeyword = kw
          break
        }
      }
      if (lower.includes(sticker.label.toLowerCase())) {
        score += 8
        matchedKeyword ??= sticker.label
      }
    }

    if (options.season && meta?.season === options.season) {
      score += 3
    }
    if (meta?.animated) {
      score += 1
    }

    scored.push({ sticker, matchedKeyword, score })
  }

  return scored
    .sort((a, b) => b.score - a.score || a.sticker.token.localeCompare(b.sticker.token))
    .slice(0, limit)
}
