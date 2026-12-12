export type StickerCategory = 'warm' | 'celebrate' | 'daily' | 'kaomoji'

export interface GuestbookStickerItem {
  key: string
  token: string
  icon: string
  kaomoji: string
  category: StickerCategory
  label: string
}

export const STICKER_CATEGORIES: ReadonlyArray<{ id: StickerCategory | 'all'; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'warm', label: '暖心互动' },
  { id: 'celebrate', label: '庆祝祝福' },
  { id: 'daily', label: '日常打卡' },
  { id: 'kaomoji', label: '颜文字' },
]

export const GUESTBOOK_STICKERS_V2: ReadonlyArray<GuestbookStickerItem> = [
  { key: '抱抱', token: '[抱抱]', icon: '🫂', kaomoji: '(つ´ω`)つ', category: 'warm', label: '温暖拥抱' },
  { key: '比心', token: '[比心]', icon: '🫶', kaomoji: '(｡･ω･｡)ﾉ♡', category: 'warm', label: '双手比心' },
  { key: '贴贴', token: '[贴贴]', icon: '✨', kaomoji: '(˘³˘)♥', category: 'warm', label: '亲昵贴贴' },
  { key: '摸头', token: '[摸头]', icon: '🐾', kaomoji: '( ´･･)ﾉ(._.`)', category: 'warm', label: '温柔摸头' },
  { key: '加油', token: '[加油]', icon: '💪', kaomoji: '٩(ˊᗜˋ*)و', category: 'celebrate', label: '元气加油' },
  { key: '干杯', token: '[干杯]', icon: '🥂', kaomoji: '( ^_^)／▼', category: 'celebrate', label: '举杯同庆' },
  { key: '撒花', token: '[撒花]', icon: '🎉', kaomoji: '✿✿ヽ(°▽°)ノ✿', category: 'celebrate', label: '欢呼撒花' },
  { key: '好运', token: '[好运]', icon: '🍀', kaomoji: '(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧', category: 'celebrate', label: '好运降临' },
  { key: '打卡', token: '[打卡]', icon: '📌', kaomoji: '(•̀ᴗ•́)و', category: 'daily', label: '到此一游' },
  { key: '收到', token: '[收到]', icon: '👌', kaomoji: '(｀･ω･´)ゞ', category: 'daily', label: '收到明白' },
  { key: '喝茶', token: '[喝茶]', icon: '🍵', kaomoji: '( ´_ゝ`)旦~', category: 'daily', label: '悠闲喝茶' },
  { key: '晚安', token: '[晚安]', icon: '🌙', kaomoji: '(∪｡∪)｡｡｡zzz', category: 'daily', label: '好梦晚安' },
  { key: '害羞', token: '[害羞]', icon: '🌸', kaomoji: '(*/ω＼*)', category: 'kaomoji', label: '捂脸害羞' },
  { key: '期待', token: '[期待]', icon: '🌟', kaomoji: '(✧ω✧)', category: 'kaomoji', label: '星星眼期待' },
]

export const REACTION_PALETTE_V2 = ['❤️', '👍', '🎉', '🤗', '✨', '🔥', '🍀', '🌙'] as const

const STICKER_MAP_V2 = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const STICKER_SPLIT_RE = new RegExp(
  `(${GUESTBOOK_STICKERS_V2.map((s) => escapeRegex(s.token)).join('|')})`,
  'g',
)

export type MessageContentPart =
  | { type: 'text'; value: string }
  | { type: 'sticker'; sticker: GuestbookStickerItem }

export function parseGuestbookStickers(text: string): MessageContentPart[] {
  if (!text) return []
  const parts: MessageContentPart[] = []
  for (const segment of text.split(STICKER_SPLIT_RE)) {
    if (!segment) continue
    const sticker = STICKER_MAP_V2.get(segment)
    if (sticker) {
      parts.push({ type: 'sticker', sticker })
    } else {
      parts.push({ type: 'text', value: segment })
    }
  }
  return parts
}

export function filterStickersByCategory(
  category: StickerCategory | 'all',
  query?: string,
): GuestbookStickerItem[] {
  const q = (query ?? '').trim().toLowerCase()
  return GUESTBOOK_STICKERS_V2.filter((item) => {
    if (category !== 'all' && item.category !== category) return false
    if (!q) return true
    return (
      item.key.toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.kaomoji.toLowerCase().includes(q) ||
      item.token.toLowerCase().includes(q)
    )
  })
}

export function recordRecentSticker(
  recentTokens: readonly string[],
  token: string,
  maxCount = 6,
): string[] {
  const limit = Math.max(1, maxCount)
  const validExisting = recentTokens.filter((t) => STICKER_MAP_V2.has(t))
  if (!STICKER_MAP_V2.has(token)) {
    return Array.from(new Set(validExisting)).slice(0, limit)
  }
  const deduped = [token, ...validExisting.filter((t) => t !== token)]
  return deduped.slice(0, limit)
}

export interface StickerUsageStat {
  token: string
  key: string
  icon: string
  count: number
}

export function summarizeStickerUsage(
  messages: ReadonlyArray<{ content: string }>,
  reactions?: Record<string, Record<string, { count: number; reacted: boolean }>>,
): {
  totalStickers: number
  topStickers: StickerUsageStat[]
  totalReactions: number
  topReactionEmoji: string | null
} {
  const countsByToken = new Map<string, number>()
  let totalStickers = 0

  for (const msg of messages) {
    if (!msg.content) continue
    const parts = parseGuestbookStickers(msg.content)
    for (const part of parts) {
      if (part.type === 'sticker') {
        totalStickers += 1
        countsByToken.set(part.sticker.token, (countsByToken.get(part.sticker.token) ?? 0) + 1)
      }
    }
  }

  const topStickers: StickerUsageStat[] = []
  for (const item of GUESTBOOK_STICKERS_V2) {
    const count = countsByToken.get(item.token) ?? 0
    if (count > 0) {
      topStickers.push({
        token: item.token,
        key: item.key,
        icon: item.icon,
        count,
      })
    }
  }
  topStickers.sort((a, b) => b.count - a.count)

  let totalReactions = 0
  const emojiTotals = new Map<string, number>()
  if (reactions) {
    for (const msgReactions of Object.values(reactions)) {
      if (!msgReactions || typeof msgReactions !== 'object') continue
      for (const [emoji, entry] of Object.entries(msgReactions)) {
        const count = typeof entry?.count === 'number' && entry.count > 0 ? entry.count : 0
        if (count > 0) {
          totalReactions += count
          emojiTotals.set(emoji, (emojiTotals.get(emoji) ?? 0) + count)
        }
      }
    }
  }

  let topReactionEmoji: string | null = null
  let maxEmojiCount = 0
  for (const [emoji, count] of emojiTotals.entries()) {
    if (count > maxEmojiCount) {
      maxEmojiCount = count
      topReactionEmoji = emoji
    }
  }

  return {
    totalStickers,
    topStickers,
    totalReactions,
    topReactionEmoji,
  }
}
