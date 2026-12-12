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

export const FAVORITE_STICKERS_STORAGE_KEY = 'tangwz:gb-fav-stickers-v3'
export const CUSTOM_KAOMOJI_STORAGE_KEY = 'tangwz:gb-custom-kaomoji-v3'

const STICKER_MAP_V2 = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

const VALID_CATEGORIES = new Set<StickerCategory>(['warm', 'celebrate', 'daily', 'kaomoji'])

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

export function sanitizeStickerTokenList(raw: unknown, maxCount = 14): string[] {
  const limit = Math.max(1, maxCount)
  let items: unknown[] = []
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) items = parsed
    } catch {
      items = []
    }
  } else if (Array.isArray(raw)) {
    items = raw
  }
  const seen = new Set<string>()
  const result: string[] = []
  for (const entry of items) {
    if (typeof entry !== 'string') continue
    const token = entry.trim()
    if (!STICKER_MAP_V2.has(token) || seen.has(token)) continue
    seen.add(token)
    result.push(token)
    if (result.length >= limit) break
  }
  return result
}

export function toggleFavoriteSticker(
  favorites: readonly string[],
  token: string,
  maxCount = 12,
): string[] {
  const limit = Math.max(1, maxCount)
  const clean = sanitizeStickerTokenList(favorites, limit)
  if (!STICKER_MAP_V2.has(token)) {
    return clean
  }
  if (clean.includes(token)) {
    return clean.filter((item) => item !== token)
  }
  return [...clean, token].slice(0, limit)
}

export interface StickerComboPack {
  id: string
  title: string
  mood: StickerCategory
  tokens: string[]
  kaomojiSuffix: string
  previewText: string
  description: string
}

export const GUESTBOOK_STICKER_COMBOS_V3: ReadonlyArray<StickerComboPack> = [
  {
    id: 'warm-trio',
    title: '暖心贴贴三连',
    mood: 'warm',
    tokens: ['[抱抱]', '[比心]', '[贴贴]'],
    kaomojiSuffix: '(｡･ω･｡)ﾉ♡',
    previewText: '🫂 🫶 ✨',
    description: '温柔抱抱加贴贴比心，适合表达满满爱意与问候',
  },
  {
    id: 'celebrate-cheers',
    title: '庆典撒花礼炮',
    mood: 'celebrate',
    tokens: ['[撒花]', '[干杯]', '[好运]'],
    kaomojiSuffix: '✿✿ヽ(°▽°)ノ✿',
    previewText: '🎉 🥂 🍀',
    description: '纪念日、喜讯与节日祝福的一键欢庆连发',
  },
  {
    id: 'daily-checkin',
    title: '元气打卡套餐',
    mood: 'daily',
    tokens: ['[打卡]', '[加油]', '[喝茶]'],
    kaomojiSuffix: '(•̀ᴗ•́)و',
    previewText: '📌 💪 🍵',
    description: '路过踩点、日常问安与元气充电组合',
  },
  {
    id: 'kaomoji-goodnight',
    title: '星夜好梦组合',
    mood: 'kaomoji',
    tokens: ['[害羞]', '[期待]', '[晚安]'],
    kaomojiSuffix: '(∪｡∪)｡｡｡zzz',
    previewText: '🌸 🌟 🌙',
    description: '深夜留言与温柔道晚安的星光收尾',
  },
]

export function buildStickerComboText(combo: StickerComboPack, includeKaomoji = true): string {
  const validTokens = (combo.tokens ?? []).filter((token) => STICKER_MAP_V2.has(token))
  const parts = [...validTokens]
  if (includeKaomoji && combo.kaomojiSuffix?.trim()) {
    parts.push(combo.kaomojiSuffix.trim())
  }
  return parts.join(' ').slice(0, 120).trim()
}

export const applyStickerCombo = buildStickerComboText

export interface CustomKaomojiItem {
  id: string
  label: string
  kaomoji: string
  category: StickerCategory
  createdAt: number
}

export function sanitizeCustomKaomojiList(raw: unknown, maxCount = 12): CustomKaomojiItem[] {
  const limit = Math.max(1, maxCount)
  let items: unknown[] = []
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) items = parsed
    } catch {
      items = []
    }
  } else if (Array.isArray(raw)) {
    items = raw
  }
  const seenIds = new Set<string>()
  const seenKaomojis = new Set<string>()
  const result: CustomKaomojiItem[] = []

  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 16) : ''
    const kaomoji = typeof rec.kaomoji === 'string' ? rec.kaomoji.trim().slice(0, 36) : ''
    if (!label || !kaomoji) continue
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 40)
        : `kao-${result.length + 1}`
    if (seenIds.has(id) || seenKaomojis.has(kaomoji)) continue
    seenIds.add(id)
    seenKaomojis.add(kaomoji)
    const category: StickerCategory =
      typeof rec.category === 'string' && VALID_CATEGORIES.has(rec.category as StickerCategory)
        ? (rec.category as StickerCategory)
        : 'kaomoji'
    const createdAt =
      typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0
        ? Math.floor(rec.createdAt)
        : 0
    result.push({ id, label, kaomoji, category, createdAt })
    if (result.length >= limit) break
  }

  return result
}

export function upsertCustomKaomoji(
  list: readonly CustomKaomojiItem[],
  input: { id?: string; label: string; kaomoji: string; category?: StickerCategory },
  nowMs = Date.now(),
  maxCount = 12,
): CustomKaomojiItem[] {
  const limit = Math.max(1, maxCount)
  const clean = sanitizeCustomKaomojiList(list, limit)
  const label = (input.label ?? '').trim().slice(0, 16)
  const kaomoji = (input.kaomoji ?? '').trim().slice(0, 36)
  if (!label || !kaomoji) return clean

  const category: StickerCategory =
    input.category && VALID_CATEGORIES.has(input.category) ? input.category : 'kaomoji'
  const targetId = input.id?.trim()

  const existingIdx = clean.findIndex(
    (item) => (targetId && item.id === targetId) || item.kaomoji === kaomoji,
  )

  if (existingIdx >= 0) {
    const existing = clean[existingIdx]!
    const updated: CustomKaomojiItem = {
      ...existing,
      label,
      kaomoji,
      category,
    }
    const rest = clean.filter((_, idx) => idx !== existingIdx)
    return [updated, ...rest].slice(0, limit)
  }

  const nextItem: CustomKaomojiItem = {
    id: targetId || `kao-${Math.floor(nowMs)}-${clean.length + 1}`,
    label,
    kaomoji,
    category,
    createdAt: Math.floor(nowMs),
  }

  return [nextItem, ...clean].slice(0, limit)
}

export function removeCustomKaomoji(
  list: readonly CustomKaomojiItem[],
  id: string,
): CustomKaomojiItem[] {
  const clean = sanitizeCustomKaomojiList(list)
  const target = (id ?? '').trim()
  if (!target) return clean
  return clean.filter((item) => item.id !== target)
}

const DRAFT_KEYWORD_RULES: ReadonlyArray<{ pattern: RegExp; tokens: readonly string[] }> = [
  { pattern: /祝|贺|生日|久久|开心|纪念|喜|幸福|甜|99/i, tokens: ['[撒花]', '[干杯]', '[比心]', '[贴贴]'] },
  { pattern: /晚安|睡|夜|梦|月亮|休息|困/i, tokens: ['[晚安]', '[抱抱]', '[贴贴]', '[摸头]'] },
  { pattern: /打卡|路过|来玩|踩|茶|逛|到访|看看/i, tokens: ['[打卡]', '[喝茶]', '[收到]', '[期待]'] },
  { pattern: /加油|努力|冲|好运|顺利|棒|厉害|赞/i, tokens: ['[加油]', '[好运]', '[撒花]', '[干杯]'] },
  { pattern: /抱|想你|暖|贴|摸|安慰|心疼/i, tokens: ['[抱抱]', '[摸头]', '[贴贴]', '[比心]'] },
  { pattern: /害羞|期待|哇|好看|喜欢|可爱|星/i, tokens: ['[期待]', '[害羞]', '[比心]', '[撒花]'] },
]

const DEFAULT_RECOMMEND_TOKENS = ['[比心]', '[撒花]', '[打卡]', '[抱抱]', '[好运]', '[晚安]']

export function recommendStickersForDraft(draftText: string, limit = 4): GuestbookStickerItem[] {
  const maxItems = Math.max(1, limit)
  const text = (draftText ?? '').trim()
  const matchedTokens: string[] = []
  const seen = new Set<string>()

  const pushToken = (token: string) => {
    if (seen.has(token) || !STICKER_MAP_V2.has(token)) return
    seen.add(token)
    matchedTokens.push(token)
  }

  if (text) {
    for (const item of GUESTBOOK_STICKERS_V2) {
      if (text.includes(item.key) || text.includes(item.label)) {
        pushToken(item.token)
      }
    }
    for (const rule of DRAFT_KEYWORD_RULES) {
      if (rule.pattern.test(text)) {
        for (const token of rule.tokens) pushToken(token)
      }
    }
  }

  for (const fallback of DEFAULT_RECOMMEND_TOKENS) {
    if (matchedTokens.length >= maxItems) break
    pushToken(fallback)
  }

  for (const item of GUESTBOOK_STICKERS_V2) {
    if (matchedTokens.length >= maxItems) break
    pushToken(item.token)
  }

  return matchedTokens
    .slice(0, maxItems)
    .map((token) => STICKER_MAP_V2.get(token))
    .filter((item): item is GuestbookStickerItem => Boolean(item))
}

const CATEGORY_LABELS: Record<StickerCategory, string> = {
  warm: '暖心互动',
  celebrate: '庆祝祝福',
  daily: '日常打卡',
  kaomoji: '颜文字',
}

export function computeStickerMoodMatrix(
  messages: ReadonlyArray<{ content: string; nickname?: string }>,
  reactions?: Record<string, Record<string, { count: number; reacted: boolean }>>,
): {
  byCategory: Record<StickerCategory, number>
  dominantCategory: StickerCategory | null
  stickerDensityPct: number
  activeStickerAuthors: number
  markdownSummary: string
} {
  const byCategory: Record<StickerCategory, number> = {
    warm: 0,
    celebrate: 0,
    daily: 0,
    kaomoji: 0,
  }

  let messagesWithStickers = 0
  const authorSet = new Set<string>()

  for (const msg of messages) {
    if (!msg?.content) continue
    const parts = parseGuestbookStickers(msg.content)
    let hasSticker = false
    for (const part of parts) {
      if (part.type === 'sticker') {
        hasSticker = true
        byCategory[part.sticker.category] += 1
      }
    }
    if (hasSticker) {
      messagesWithStickers += 1
      const author = (msg.nickname ?? '').trim() || '匿名'
      authorSet.add(author)
    }
  }

  const categories: StickerCategory[] = ['warm', 'celebrate', 'daily', 'kaomoji']
  let dominantCategory: StickerCategory | null = null
  let maxCount = 0
  for (const cat of categories) {
    if (byCategory[cat] > maxCount) {
      maxCount = byCategory[cat]
      dominantCategory = cat
    }
  }

  const totalMessages = messages.length
  const stickerDensityPct =
    totalMessages > 0 ? Math.round((messagesWithStickers / totalMessages) * 100) : 0
  const activeStickerAuthors = authorSet.size

  const usage = summarizeStickerUsage(messages, reactions)
  const dominantLabel = dominantCategory ? CATEGORY_LABELS[dominantCategory] : '暂无'
  const topTokensText =
    usage.topStickers
      .slice(0, 3)
      .map((s) => `${s.icon}${s.key}(${s.count})`)
      .join('、') || '暂无'

  const markdownSummary = [
    `# 留言表情情绪矩阵简报`,
    `- 主导氛围：${dominantLabel}（总表情 ${usage.totalStickers} 次，覆盖率 ${stickerDensityPct}%，活跃访客 ${activeStickerAuthors} 人）`,
    `- 分类分布：暖心 ${byCategory.warm} · 庆祝 ${byCategory.celebrate} · 日常 ${byCategory.daily} · 颜文字 ${byCategory.kaomoji}`,
    `- 热门表情：${topTokensText}`,
  ].join('\n')

  return {
    byCategory,
    dominantCategory,
    stickerDensityPct,
    activeStickerAuthors,
    markdownSummary,
  }
}
