import {
  GUESTBOOK_STICKERS_V2,
  type GuestbookStickerItem,
  parseGuestbookStickers,
} from './guestbook-stickers.ts'
import {
  evaluateStickerChain,
  type StickerChainResult,
} from './guestbook-stickers-v7.ts'

export const FAVORITE_STICKERS_STORAGE_KEY_V8 = 'tangwz:gb-favorite-stickers-v8'

const STICKER_BY_TOKEN = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

const FALLBACK_POPULAR_TOKENS = [
  '[抱抱]',
  '[比心]',
  '[加油]',
  '[干杯]',
  '[喝茶]',
  '[晚安]',
  '[打卡]',
  '[撒花]',
] as const

export function toggleFavoriteSticker(
  favorites: readonly string[],
  token: string,
  maxFavorites = 12,
): string[] {
  if (!STICKER_BY_TOKEN.has(token)) {
    return [...favorites]
  }
  const exists = favorites.includes(token)
  if (exists) {
    return favorites.filter((t) => t !== token)
  }
  const cap = Math.max(1, maxFavorites)
  return [token, ...favorites.filter((t) => t !== token)].slice(0, cap)
}

export function getPersonalizedStickerTray(
  favorites: readonly string[],
  recentTokens: readonly string[],
  limit = 8,
): GuestbookStickerItem[] {
  const cap = Math.max(1, limit)
  const seen = new Set<string>()
  const result: GuestbookStickerItem[] = []

  const pushToken = (token: string) => {
    if (result.length >= cap || seen.has(token)) return
    const item = STICKER_BY_TOKEN.get(token)
    if (!item) return
    seen.add(token)
    result.push(item)
  }

  for (const token of favorites) pushToken(token)
  for (const token of recentTokens) pushToken(token)
  for (const token of FALLBACK_POPULAR_TOKENS) pushToken(token)

  return result
}

export type SeasonalWindow =
  | 'holiday'
  | 'weekend'
  | 'morning'
  | 'afternoon'
  | 'evening'
  | 'night'

export interface SeasonalStickerResult {
  window: SeasonalWindow
  label: string
  stickers: GuestbookStickerItem[]
}

const SEASONAL_TOKENS: Record<SeasonalWindow, { label: string; tokens: readonly string[] }> = {
  holiday: {
    label: '节日限定',
    tokens: ['[干杯]', '[撒花]', '[好运]', '[比心]'],
  },
  weekend: {
    label: '周末时光',
    tokens: ['[喝茶]', '[摸头]', '[贴贴]', '[抱抱]'],
  },
  morning: {
    label: '早安元气',
    tokens: ['[打卡]', '[加油]', '[好运]', '[期待]'],
  },
  afternoon: {
    label: '午后悠闲',
    tokens: ['[喝茶]', '[收到]', '[摸头]', '[比心]'],
  },
  evening: {
    label: '傍晚温柔',
    tokens: ['[抱抱]', '[贴贴]', '[害羞]', '[比心]'],
  },
  night: {
    label: '深夜好梦',
    tokens: ['[晚安]', '[喝茶]', '[抱抱]', '[摸头]'],
  },
}

function isHolidayDate(date: Date): boolean {
  const month = date.getMonth() + 1
  const day = date.getDate()
  return (
    (month === 1 && day === 1) ||
    (month === 2 && day === 14) ||
    (month === 5 && day === 20) ||
    (month === 12 && day === 25)
  )
}

export function getActiveSeasonalStickers(
  date: Date = new Date(),
  limit = 4,
): SeasonalStickerResult {
  const cap = Math.max(1, limit)
  let window: SeasonalWindow

  if (isHolidayDate(date)) {
    window = 'holiday'
  } else {
    const dayOfWeek = date.getDay()
    const hour = date.getHours()
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      window = 'weekend'
    } else if (hour >= 5 && hour < 12) {
      window = 'morning'
    } else if (hour >= 12 && hour < 18) {
      window = 'afternoon'
    } else if (hour >= 18 && hour < 22) {
      window = 'evening'
    } else {
      window = 'night'
    }
  }

  const preset = SEASONAL_TOKENS[window]
  const stickers: GuestbookStickerItem[] = []
  for (const token of preset.tokens) {
    if (stickers.length >= cap) break
    const item = STICKER_BY_TOKEN.get(token)
    if (item) stickers.push(item)
  }

  return {
    window,
    label: preset.label,
    stickers,
  }
}

export interface StickerLeaderboardEntry {
  sticker: GuestbookStickerItem
  count: number
  share: number
}

export function computeStickerLeaderboard(
  messages: ReadonlyArray<{ content?: string | null }>,
  limit = 5,
): StickerLeaderboardEntry[] {
  const cap = Math.max(1, limit)
  const counts = new Map<string, number>()
  let total = 0

  for (const msg of messages) {
    if (!msg.content) continue
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker') {
        total += 1
        counts.set(part.sticker.token, (counts.get(part.sticker.token) ?? 0) + 1)
      }
    }
  }

  if (total === 0) return []

  const entries: StickerLeaderboardEntry[] = []
  for (const [token, count] of counts.entries()) {
    const sticker = STICKER_BY_TOKEN.get(token)
    if (!sticker) continue
    entries.push({
      sticker,
      count,
      share: Number((count / total).toFixed(4)),
    })
  }

  entries.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    return a.sticker.token.localeCompare(b.sticker.token)
  })

  return entries.slice(0, cap)
}

export interface StickerSynergyReport {
  chain: StickerChainResult
  uniqueCount: number
  totalCount: number
  synergyScore: number
}

export function evaluateStickerSynergy(text: string): StickerSynergyReport {
  const parts = parseGuestbookStickers(text)
  const tokens = parts
    .filter((p): p is { type: 'sticker'; sticker: GuestbookStickerItem } => p.type === 'sticker')
    .map((p) => p.sticker.token)

  const chain = evaluateStickerChain(text)
  const totalCount = tokens.length
  const uniqueCount = new Set(tokens).size
  const synergyScore =
    totalCount * 10 + uniqueCount * 5 + (chain.matched ? chain.multiplier * 15 : 0)

  return {
    chain,
    uniqueCount,
    totalCount,
    synergyScore,
  }
}
