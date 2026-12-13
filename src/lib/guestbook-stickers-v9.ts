import {
  GUESTBOOK_STICKERS_V2,
  type GuestbookStickerItem,
  parseGuestbookStickers,
} from './guestbook-stickers.ts'

export const RECENT_STICKERS_STORAGE_KEY_V9 = 'tangwz:gb-recent-stickers-v9'

const STICKER_BY_TOKEN = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

export type StickerPackId = 'warmth' | 'cheer' | 'daily' | 'celebrate'

export interface StickerPack {
  id: StickerPackId
  label: string
  description: string
  stickers: GuestbookStickerItem[]
}

const PACK_DEFINITIONS: ReadonlyArray<{
  id: StickerPackId
  label: string
  description: string
  tokens: readonly string[]
}> = [
  {
    id: 'warmth',
    label: '温柔贴贴',
    description: '抱抱、比心与日常暖心互动',
    tokens: ['[抱抱]', '[比心]', '[贴贴]', '[摸头]', '[害羞]'],
  },
  {
    id: 'cheer',
    label: '元气应援',
    description: '加油打气与期待祝福',
    tokens: ['[加油]', '[期待]', '[好运]', '[收到]'],
  },
  {
    id: 'daily',
    label: '生活日常',
    description: '喝茶打卡与晚安问候',
    tokens: ['[喝茶]', '[打卡]', '[晚安]'],
  },
  {
    id: 'celebrate',
    label: '欢聚庆祝',
    description: '干杯撒花与喜庆时刻',
    tokens: ['[干杯]', '[撒花]'],
  },
]

export function getStickerPacks(): StickerPack[] {
  const assigned = new Set<string>()
  const packs: StickerPack[] = PACK_DEFINITIONS.map((def) => {
    const stickers: GuestbookStickerItem[] = []
    for (const token of def.tokens) {
      const item = STICKER_BY_TOKEN.get(token)
      if (item && !assigned.has(token)) {
        assigned.add(token)
        stickers.push(item)
      }
    }
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      stickers,
    }
  })

  // Any uncategorized stickers from GUESTBOOK_STICKERS_V2 fall back to 'daily'
  const dailyPack = packs.find((p) => p.id === 'daily')
  if (dailyPack) {
    for (const item of GUESTBOOK_STICKERS_V2) {
      if (!assigned.has(item.token)) {
        assigned.add(item.token)
        dailyPack.stickers.push(item)
      }
    }
  }

  return packs
}

export function getStickerPackById(packId: StickerPackId): StickerPack | undefined {
  return getStickerPacks().find((pack) => pack.id === packId)
}

export function recordRecentSticker(
  recentTokens: readonly string[],
  token: string,
  maxRecent = 16,
): string[] {
  if (!STICKER_BY_TOKEN.has(token)) {
    return [...recentTokens]
  }
  const cap = Math.max(1, maxRecent)
  return [token, ...recentTokens.filter((t) => t !== token)].slice(0, cap)
}

export interface StickerReactionSummary {
  totalStickers: number
  uniqueStickers: number
  topSticker: GuestbookStickerItem | null
  counts: Record<string, number>
}

export function summarizeStickerReactions(
  messages: ReadonlyArray<{ content?: string | null }>,
): StickerReactionSummary {
  const counts: Record<string, number> = {}
  let totalStickers = 0

  for (const msg of messages) {
    if (!msg.content) continue
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker') {
        const token = part.sticker.token
        counts[token] = (counts[token] ?? 0) + 1
        totalStickers += 1
      }
    }
  }

  const tokens = Object.keys(counts)
  if (tokens.length === 0) {
    return {
      totalStickers: 0,
      uniqueStickers: 0,
      topSticker: null,
      counts: {},
    }
  }

  tokens.sort((a, b) => {
    const diff = (counts[b] ?? 0) - (counts[a] ?? 0)
    return diff !== 0 ? diff : a.localeCompare(b)
  })

  const topToken = tokens[0]
  return {
    totalStickers,
    uniqueStickers: tokens.length,
    topSticker: topToken ? (STICKER_BY_TOKEN.get(topToken) ?? null) : null,
    counts,
  }
}

export function dedupeConsecutiveStickers(text: string, maxConsecutive = 2): string {
  const cap = Math.max(1, maxConsecutive)
  const parts = parseGuestbookStickers(text)
  if (parts.length === 0) return text

  let result = ''
  let lastToken: string | null = null
  let runLength = 0

  for (const part of parts) {
    if (part.type === 'text') {
      result += part.value
      if (part.value.trim().length > 0) {
        lastToken = null
        runLength = 0
      }
    } else {
      const token = part.sticker.token
      if (token === lastToken) {
        runLength += 1
      } else {
        lastToken = token
        runLength = 1
      }
      if (runLength <= cap) {
        result += token
      }
    }
  }

  return result
}

export interface StickerModerationOptions {
  maxStickers?: number
  maxSameSticker?: number
}

export interface StickerModerationResult {
  allowed: boolean
  stickerCount: number
  uniqueCount: number
  reason: 'ok' | 'too_many_stickers' | 'excessive_repetition'
}

export function moderateStickerMessage(
  text: string,
  options: StickerModerationOptions = {},
): StickerModerationResult {
  const maxStickers = Math.max(1, options.maxStickers ?? 8)
  const maxSameSticker = Math.max(1, options.maxSameSticker ?? 4)

  const counts = new Map<string, number>()
  let stickerCount = 0

  for (const part of parseGuestbookStickers(text)) {
    if (part.type === 'sticker') {
      stickerCount += 1
      const token = part.sticker.token
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }

  const uniqueCount = counts.size
  if (stickerCount > maxStickers) {
    return {
      allowed: false,
      stickerCount,
      uniqueCount,
      reason: 'too_many_stickers',
    }
  }

  for (const count of counts.values()) {
    if (count > maxSameSticker) {
      return {
        allowed: false,
        stickerCount,
        uniqueCount,
        reason: 'excessive_repetition',
      }
    }
  }

  return {
    allowed: true,
    stickerCount,
    uniqueCount,
    reason: 'ok',
  }
}
