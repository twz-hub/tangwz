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
export const CUSTOM_COMBOS_STORAGE_KEY = 'tangwz:gb-custom-combos-v4'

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

// ============================================================================
// v4: Pinning, Burst, Custom Combos, Keyboard Shortcuts & Workshop Pack I/O
// ============================================================================

export type StickerBurstCount = 1 | 2 | 3

export function pinFavoriteSticker(
  favorites: readonly string[],
  token: string,
  maxCount = 12,
): string[] {
  const limit = Math.max(1, maxCount)
  const clean = sanitizeStickerTokenList(favorites, limit)
  if (!STICKER_MAP_V2.has(token)) return clean
  return [token, ...clean.filter((item) => item !== token)].slice(0, limit)
}

export function buildStickerBurstText(
  token: string,
  repeat: StickerBurstCount = 1,
  kaomojiSuffix?: string,
): string {
  if (!STICKER_MAP_V2.has(token)) return ''
  const count = repeat === 2 || repeat === 3 ? repeat : 1
  const parts: string[] = Array.from({ length: count }, () => token)
  const suffix = (kaomojiSuffix ?? '').trim()
  if (suffix) parts.push(suffix)
  return parts.join(' ').slice(0, 120).trim()
}

export interface CustomStickerCombo {
  id: string
  title: string
  tokens: string[]
  kaomojiSuffix: string
  createdAt: number
}

export function sanitizeCustomComboList(raw: unknown, maxCount = 8): CustomStickerCombo[] {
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
  const result: CustomStickerCombo[] = []

  for (const entry of items) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 20) : ''
    const tokens = sanitizeStickerTokenList(rec.tokens, 4)
    if (!title || tokens.length === 0) continue
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 40)
        : `combo-${result.length + 1}`
    if (seenIds.has(id)) continue
    seenIds.add(id)
    const kaomojiSuffix =
      typeof rec.kaomojiSuffix === 'string' ? rec.kaomojiSuffix.trim().slice(0, 36) : ''
    const createdAt =
      typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0
        ? Math.floor(rec.createdAt)
        : 0
    result.push({ id, title, tokens, kaomojiSuffix, createdAt })
    if (result.length >= limit) break
  }

  return result
}

export function upsertCustomCombo(
  list: readonly CustomStickerCombo[],
  input: { id?: string; title: string; tokens: readonly string[]; kaomojiSuffix?: string },
  nowMs = Date.now(),
  maxCount = 8,
): CustomStickerCombo[] {
  const limit = Math.max(1, maxCount)
  const clean = sanitizeCustomComboList(list, limit)
  const title = (input.title ?? '').trim().slice(0, 20)
  const tokens = sanitizeStickerTokenList(input.tokens, 4)
  if (!title || tokens.length === 0) return clean

  const kaomojiSuffix = (input.kaomojiSuffix ?? '').trim().slice(0, 36)
  const targetId = input.id?.trim()
  const existingIdx = targetId ? clean.findIndex((item) => item.id === targetId) : -1

  if (existingIdx >= 0) {
    const updated: CustomStickerCombo = {
      ...clean[existingIdx]!,
      title,
      tokens,
      kaomojiSuffix,
    }
    const rest = clean.filter((_, idx) => idx !== existingIdx)
    return [updated, ...rest].slice(0, limit)
  }

  const nextItem: CustomStickerCombo = {
    id: targetId || `combo-${Math.floor(nowMs)}-${clean.length + 1}`,
    title,
    tokens,
    kaomojiSuffix,
    createdAt: Math.floor(nowMs),
  }
  return [nextItem, ...clean].slice(0, limit)
}

export function removeCustomCombo(
  list: readonly CustomStickerCombo[],
  id: string,
): CustomStickerCombo[] {
  const clean = sanitizeCustomComboList(list)
  const target = (id ?? '').trim()
  if (!target) return clean
  return clean.filter((item) => item.id !== target)
}

export function resolveStickerShortcutIndex(key: string, totalItems: number): number | null {
  if (totalItems <= 0) return null
  if (!/^[1-9]$/.test(key)) return null
  const idx = Number(key) - 1
  return idx < totalItems ? idx : null
}

export interface StickerWorkshopPackV4 {
  version: 4
  favorites: string[]
  customKaomojis: CustomKaomojiItem[]
  customCombos: CustomStickerCombo[]
}

export function exportStickerWorkshopPack(input: {
  favorites: readonly string[]
  customKaomojis: readonly CustomKaomojiItem[]
  customCombos: readonly CustomStickerCombo[]
}): string {
  const payload: StickerWorkshopPackV4 = {
    version: 4,
    favorites: sanitizeStickerTokenList(input.favorites),
    customKaomojis: sanitizeCustomKaomojiList(input.customKaomojis),
    customCombos: sanitizeCustomComboList(input.customCombos),
  }
  return JSON.stringify(payload)
}

export function importStickerWorkshopPack(
  rawJson: string,
  current: {
    favorites: readonly string[]
    customKaomojis: readonly CustomKaomojiItem[]
    customCombos: readonly CustomStickerCombo[]
  },
): {
  ok: boolean
  favorites: string[]
  customKaomojis: CustomKaomojiItem[]
  customCombos: CustomStickerCombo[]
} {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        favorites: sanitizeStickerTokenList(current.favorites),
        customKaomojis: sanitizeCustomKaomojiList(current.customKaomojis),
        customCombos: sanitizeCustomComboList(current.customCombos),
      }
    }
    const incomingFavs = sanitizeStickerTokenList(parsed.favorites)
    const mergedFavs = sanitizeStickerTokenList([...incomingFavs, ...current.favorites])

    const incomingKaos = sanitizeCustomKaomojiList(parsed.customKaomojis)
    let mergedKaos = sanitizeCustomKaomojiList(current.customKaomojis)
    for (const item of incomingKaos) {
      mergedKaos = upsertCustomKaomoji(mergedKaos, item, item.createdAt || Date.now())
    }

    const incomingCombos = sanitizeCustomComboList(parsed.customCombos)
    let mergedCombos = sanitizeCustomComboList(current.customCombos)
    for (const combo of incomingCombos) {
      mergedCombos = upsertCustomCombo(mergedCombos, combo, combo.createdAt || Date.now())
    }

    return {
      ok: true,
      favorites: mergedFavs,
      customKaomojis: mergedKaos,
      customCombos: mergedCombos,
    }
  } catch {
    return {
      ok: false,
      favorites: sanitizeStickerTokenList(current.favorites),
      customKaomojis: sanitizeCustomKaomojiList(current.customKaomojis),
      customCombos: sanitizeCustomComboList(current.customCombos),
    }
  }
}

// --- Guestbook Stickers v5 ---

export const STICKER_USAGE_LEDGER_STORAGE_KEY = 'tangwz:gb-sticker-usage-v5'

export type StickerDayPeriod = 'morning' | 'afternoon' | 'night'

export interface SeasonalStickerSpotlight {
  period: StickerDayPeriod
  badge: string
  reason: string
  tokens: string[]
  stickers: GuestbookStickerItem[]
}

export function getSeasonalStickerSpotlight(now: Date | number = Date.now()): SeasonalStickerSpotlight {
  const date = typeof now === 'number' ? new Date(now) : now
  const hour = Number.isNaN(date.getTime()) ? 12 : date.getHours()

  let period: StickerDayPeriod = 'afternoon'
  let badge = '午后元气'
  let reason = '适合打招呼与分享日常'
  let tokens: string[] = ['[比心]', '[收到]', '[期待]']

  if (hour >= 5 && hour < 11) {
    period = 'morning'
    badge = '早安打卡'
    reason = '清晨开启元气满满的一天'
    tokens = ['[加油]', '[喝茶]', '[打卡]']
  } else if (hour >= 18 || hour < 5) {
    period = 'night'
    badge = '夜色温柔'
    reason = '夜晚适合暖心抱抱与晚安'
    tokens = ['[晚安]', '[抱抱]', '[贴贴]']
  }

  const stickers = tokens
    .map((t) => STICKER_MAP_V2.get(t))
    .filter((item): item is GuestbookStickerItem => Boolean(item))

  return { period, badge, reason, tokens, stickers }
}

export type StickerUsageLedger = Record<string, number>

export function formatStickerDateKey(now: Date | number = Date.now()): string {
  const date = typeof now === 'number' ? new Date(now) : now
  if (Number.isNaN(date.getTime())) return '1970-01-01'
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function sanitizeStickerUsageLedger(raw: unknown, maxDays = 60): StickerUsageLedger {
  const limit = Math.max(1, maxDays)
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return {}
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}

  const entries: Array<[string, number]> = []
  for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue
    entries.push([key, Math.floor(val)])
  }

  entries.sort((a, b) => b[0].localeCompare(a[0]))
  const result: StickerUsageLedger = {}
  for (const [k, v] of entries.slice(0, limit)) {
    result[k] = v
  }
  return result
}

export function recordStickerUsageDay(
  ledger: StickerUsageLedger,
  now: Date | number = Date.now(),
  delta = 1,
): StickerUsageLedger {
  const clean = sanitizeStickerUsageLedger(ledger)
  const key = formatStickerDateKey(now)
  const inc = Math.max(1, Math.floor(delta))
  return sanitizeStickerUsageLedger({
    ...clean,
    [key]: (clean[key] ?? 0) + inc,
  })
}

function prevDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(y!, (m ?? 1) - 1, d ?? 1)
  dt.setDate(dt.getDate() - 1)
  return formatStickerDateKey(dt)
}

export interface StickerStreakStats {
  currentStreak: number
  longestStreak: number
  totalDays: number
  totalCount: number
  todayCount: number
  milestoneLabel: string
}

export function computeStickerStreakStats(
  ledger: StickerUsageLedger,
  todayKey = formatStickerDateKey(),
): StickerStreakStats {
  const clean = sanitizeStickerUsageLedger(ledger)
  const keys = Object.keys(clean).sort()
  const totalDays = keys.length
  const totalCount = keys.reduce((acc, k) => acc + (clean[k] ?? 0), 0)
  const todayCount = clean[todayKey] ?? 0

  let currentStreak = 0
  let cursor = clean[todayKey] ? todayKey : prevDateKey(todayKey)
  while (clean[cursor]) {
    currentStreak += 1
    cursor = prevDateKey(cursor)
  }

  let longestStreak = 0
  let run = 0
  let prevKey = ''
  for (const k of keys) {
    if (prevKey && prevDateKey(k) === prevKey) {
      run += 1
    } else {
      run = 1
    }
    if (run > longestStreak) longestStreak = run
    prevKey = k
  }

  let milestoneLabel = '初来乍到'
  if (currentStreak >= 7) {
    milestoneLabel = `表情达人 ${currentStreak} 天`
  } else if (currentStreak >= 3) {
    milestoneLabel = `连签 ${currentStreak} 天`
  } else if (totalCount >= 10) {
    milestoneLabel = `累计 ${totalCount} 次`
  }

  return {
    currentStreak,
    longestStreak,
    totalDays,
    totalCount,
    todayCount,
    milestoneLabel,
  }
}

export function buildStickerEchoChain(
  messages: ReadonlyArray<{ content: string }>,
  maxTokens = 3,
): string {
  const limit = Math.max(1, Math.min(4, maxTokens))
  const counts = new Map<string, number>()

  for (const msg of messages) {
    const parts = parseGuestbookStickers(msg.content ?? '')
    for (const part of parts) {
      if (part.type === 'sticker') {
        counts.set(part.sticker.token, (counts.get(part.sticker.token) ?? 0) + 1)
      }
    }
  }

  if (counts.size === 0) return ''

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const topToken = sorted[0]![0]
  const topSticker = STICKER_MAP_V2.get(topToken)
  const repeated = Array.from({ length: Math.min(limit, 2) }, () => topToken).join(' ')
  return topSticker ? `${repeated} ${topSticker.kaomoji}` : repeated
}

export interface StickerWorkshopPackV5 {
  version: 5
  favorites: string[]
  customKaomojis: CustomKaomojiItem[]
  customCombos: CustomStickerCombo[]
  usageLedger: StickerUsageLedger
}

export function exportStickerWorkshopPackV5(input: {
  favorites: readonly string[]
  customKaomojis: readonly CustomKaomojiItem[]
  customCombos: readonly CustomStickerCombo[]
  usageLedger?: StickerUsageLedger
}): string {
  const payload: StickerWorkshopPackV5 = {
    version: 5,
    favorites: sanitizeStickerTokenList(input.favorites),
    customKaomojis: sanitizeCustomKaomojiList(input.customKaomojis),
    customCombos: sanitizeCustomComboList(input.customCombos),
    usageLedger: sanitizeStickerUsageLedger(input.usageLedger ?? {}),
  }
  return JSON.stringify(payload)
}

export function importStickerWorkshopPackV5(
  rawJson: string,
  current: {
    favorites: readonly string[]
    customKaomojis: readonly CustomKaomojiItem[]
    customCombos: readonly CustomStickerCombo[]
    usageLedger?: StickerUsageLedger
  },
): {
  ok: boolean
  favorites: string[]
  customKaomojis: CustomKaomojiItem[]
  customCombos: CustomStickerCombo[]
  usageLedger: StickerUsageLedger
} {
  const base = importStickerWorkshopPack(rawJson, current)
  const currentLedger = sanitizeStickerUsageLedger(current.usageLedger ?? {})
  if (!base.ok) {
    return { ...base, usageLedger: currentLedger }
  }
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>
    const incomingLedger = sanitizeStickerUsageLedger(parsed.usageLedger)
    const merged: StickerUsageLedger = { ...currentLedger }
    for (const [k, v] of Object.entries(incomingLedger)) {
      merged[k] = Math.max(merged[k] ?? 0, v)
    }
    return {
      ...base,
      usageLedger: sanitizeStickerUsageLedger(merged),
    }
  } catch {
    return { ...base, usageLedger: currentLedger }
  }
}

// ============================================================================
// Guestbook Stickers v6
// ============================================================================

export const PINNED_STICKERS_STORAGE_KEY = 'tangwz:gb-pinned-stickers-v6'

export function togglePinnedSticker(
  pinnedTokens: readonly string[],
  token: string,
  maxPinned = 4,
): string[] {
  const limit = Math.max(1, Math.floor(maxPinned))
  const validExisting: string[] = []
  const seen = new Set<string>()
  for (const t of pinnedTokens) {
    if (STICKER_MAP_V2.has(t) && !seen.has(t)) {
      seen.add(t)
      validExisting.push(t)
    }
  }

  if (!STICKER_MAP_V2.has(token)) {
    return validExisting.slice(0, limit)
  }

  if (seen.has(token)) {
    return validExisting.filter((t) => t !== token).slice(0, limit)
  }

  return [token, ...validExisting].slice(0, limit)
}

export function mergeStickerTrayOrder(
  pinnedTokens: readonly string[],
  favoriteTokens: readonly string[],
  recentTokens: readonly string[],
): GuestbookStickerItem[] {
  const ordered: GuestbookStickerItem[] = []
  const seen = new Set<string>()

  const pushToken = (token: string) => {
    if (seen.has(token)) return
    const item = STICKER_MAP_V2.get(token)
    if (!item) return
    seen.add(token)
    ordered.push(item)
  }

  for (const t of pinnedTokens) pushToken(t)
  for (const t of favoriteTokens) pushToken(t)
  for (const t of recentTokens) pushToken(t)
  for (const item of GUESTBOOK_STICKERS_V2) pushToken(item.token)

  return ordered
}

export function buildStickerComboReaction(
  tokens: readonly string[],
  maxLength = 4,
): { tokens: string[]; text: string; icons: string } {
  const limit = Math.max(1, Math.floor(maxLength))
  const picked: GuestbookStickerItem[] = []
  for (const t of tokens) {
    const item = STICKER_MAP_V2.get(t)
    if (!item) continue
    picked.push(item)
    if (picked.length >= limit) break
  }

  return {
    tokens: picked.map((s) => s.token),
    text: picked.map((s) => s.token).join(' '),
    icons: picked.map((s) => s.icon).join(''),
  }
}

export interface ReactionCooldownResult {
  allowed: boolean
  remainingMs: number
  nextAllowedAt: number
}

export function checkReactionCooldown(
  lastReactionAtMs: number | null | undefined,
  nowMs = Date.now(),
  cooldownMs = 1500,
): ReactionCooldownResult {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()
  const safeCooldown = Math.max(0, Number.isFinite(cooldownMs) ? cooldownMs : 0)
  if (
    lastReactionAtMs == null ||
    !Number.isFinite(lastReactionAtMs) ||
    lastReactionAtMs < 0 ||
    safeCooldown === 0
  ) {
    return {
      allowed: true,
      remainingMs: 0,
      nextAllowedAt: safeNow,
    }
  }

  const elapsed = safeNow - lastReactionAtMs
  if (elapsed >= safeCooldown) {
    return {
      allowed: true,
      remainingMs: 0,
      nextAllowedAt: safeNow,
    }
  }

  const remainingMs = Math.max(0, Math.ceil(safeCooldown - elapsed))
  return {
    allowed: false,
    remainingMs,
    nextAllowedAt: lastReactionAtMs + safeCooldown,
  }
}

export interface TrendingStickerItem {
  token: string
  sticker: GuestbookStickerItem
  count: number
  share: number
}

export function computeTrendingStickers(
  messages: ReadonlyArray<{ content?: string | null }>,
  topN = 5,
): TrendingStickerItem[] {
  const limit = Math.max(1, Math.floor(topN))
  const counts = new Map<string, number>()
  let total = 0

  for (const msg of messages) {
    const content = typeof msg?.content === 'string' ? msg.content : ''
    if (!content) continue
    for (const part of parseGuestbookStickers(content)) {
      if (part.type === 'sticker') {
        counts.set(part.sticker.token, (counts.get(part.sticker.token) ?? 0) + 1)
        total += 1
      }
    }
  }

  if (total === 0) return []

  const items: TrendingStickerItem[] = []
  for (const [token, count] of counts.entries()) {
    const sticker = STICKER_MAP_V2.get(token)
    if (!sticker) continue
    items.push({
      token,
      sticker,
      count,
      share: Number((count / total).toFixed(4)),
    })
  }

  items.sort((a, b) => b.count - a.count)
  return items.slice(0, limit)
}

export type StickerAriaContext = 'picker' | 'message' | 'reaction'

export function formatStickerAriaLabel(
  stickerOrToken: GuestbookStickerItem | string,
  context: StickerAriaContext = 'message',
): string {
  const item =
    typeof stickerOrToken === 'string' ? STICKER_MAP_V2.get(stickerOrToken) : stickerOrToken

  if (!item) {
    const raw = typeof stickerOrToken === 'string' ? stickerOrToken.trim() : ''
    return raw ? `表情 ${raw}` : '表情'
  }

  if (context === 'picker') {
    return `插入表情 ${item.label} ${item.token}`
  }
  if (context === 'reaction') {
    return `回应表情 ${item.label} ${item.token}`
  }
  return `${item.label} ${item.token}`
}

export interface StickerBurstRun {
  token: string
  sticker: GuestbookStickerItem
  count: number
  startIndex: number
}

export interface StickerBurstDetection {
  hasBurst: boolean
  bursts: StickerBurstRun[]
  totalBurstStickers: number
}

export function detectStickerBurst(
  text: string,
  minRunLength = 2,
): StickerBurstDetection {
  const threshold = Math.max(2, Math.floor(minRunLength))
  if (!text) {
    return { hasBurst: false, bursts: [], totalBurstStickers: 0 }
  }

  const parts = parseGuestbookStickers(text)
  const bursts: StickerBurstRun[] = []
  let currentToken: string | null = null
  let currentSticker: GuestbookStickerItem | null = null
  let currentCount = 0
  let currentStart = 0
  let stickerIdx = 0

  const flush = () => {
    if (currentToken && currentSticker && currentCount >= threshold) {
      bursts.push({
        token: currentToken,
        sticker: currentSticker,
        count: currentCount,
        startIndex: currentStart,
      })
    }
    currentToken = null
    currentSticker = null
    currentCount = 0
  }

  for (const part of parts) {
    if (part.type === 'text') {
      if (part.value.trim().length > 0) {
        flush()
      }
      continue
    }
    if (part.sticker.token === currentToken) {
      currentCount += 1
    } else {
      flush()
      currentToken = part.sticker.token
      currentSticker = part.sticker
      currentCount = 1
      currentStart = stickerIdx
    }
    stickerIdx += 1
  }
  flush()

  const totalBurstStickers = bursts.reduce((sum, b) => sum + b.count, 0)
  return {
    hasBurst: bursts.length > 0,
    bursts,
    totalBurstStickers,
  }
}

export interface AuthorStickerAffinity {
  author: string
  totalStickers: number
  dominantCategory: StickerCategory | null
  topStickers: StickerUsageStat[]
}

export function computeAuthorStickerAffinity(
  messages: ReadonlyArray<{ nickname?: string | null; content?: string | null }>,
  authorName: string,
  topN = 3,
): AuthorStickerAffinity {
  const target = (authorName ?? '').trim().toLowerCase()
  const limit = Math.max(1, Math.floor(topN))
  const counts = new Map<string, number>()
  const catCounts: Record<StickerCategory, number> = {
    warm: 0,
    celebrate: 0,
    daily: 0,
    kaomoji: 0,
  }
  let totalStickers = 0

  for (const msg of messages) {
    const nick = (msg?.nickname ?? '').trim().toLowerCase()
    if (!target || nick !== target) continue
    const content = typeof msg?.content === 'string' ? msg.content : ''
    if (!content) continue
    for (const part of parseGuestbookStickers(content)) {
      if (part.type === 'sticker') {
        totalStickers += 1
        counts.set(part.sticker.token, (counts.get(part.sticker.token) ?? 0) + 1)
        catCounts[part.sticker.category] += 1
      }
    }
  }

  let dominantCategory: StickerCategory | null = null
  let maxCat = 0
  for (const cat of ['warm', 'celebrate', 'daily', 'kaomoji'] as const) {
    if (catCounts[cat] > maxCat) {
      maxCat = catCounts[cat]
      dominantCategory = cat
    }
  }

  const topStickers: StickerUsageStat[] = []
  for (const [token, count] of counts.entries()) {
    const item = STICKER_MAP_V2.get(token)
    if (!item) continue
    topStickers.push({ token, key: item.key, icon: item.icon, count })
  }
  topStickers.sort((a, b) => b.count - a.count)

  return {
    author: (authorName ?? '').trim(),
    totalStickers,
    dominantCategory,
    topStickers: topStickers.slice(0, limit),
  }
}

export function computeTrendingStickerWindow(
  messages: ReadonlyArray<{ content?: string | null; createdAt?: number | null }>,
  options: { nowMs?: number; windowMs?: number; topN?: number } = {},
): TrendingStickerItem[] {
  const nowMs = Number.isFinite(options.nowMs) ? (options.nowMs as number) : Date.now()
  const windowMs = Math.max(1000, options.windowMs ?? 24 * 60 * 60 * 1000)
  const cutoff = nowMs - windowMs
  const filtered = messages.filter((m) => {
    if (typeof m?.createdAt !== 'number' || !Number.isFinite(m.createdAt)) return false
    return m.createdAt >= cutoff && m.createdAt <= nowMs
  })
  return computeTrendingStickers(filtered, options.topN ?? 5)
}

export interface StickerRateLimitResult {
  allowed: boolean
  remaining: number
  resetInMs: number
}

export function checkAuthorStickerRateLimit(
  timestampsMs: readonly number[],
  nowMs = Date.now(),
  options: { windowMs?: number; maxInWindow?: number } = {},
): StickerRateLimitResult {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()
  const windowMs = Math.max(1000, options.windowMs ?? 60_000)
  const maxInWindow = Math.max(1, Math.floor(options.maxInWindow ?? 5))
  const cutoff = safeNow - windowMs

  const active = timestampsMs
    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= safeNow)
    .sort((a, b) => a - b)

  if (active.length < maxInWindow) {
    return {
      allowed: true,
      remaining: maxInWindow - active.length,
      resetInMs: 0,
    }
  }

  const oldestInWindow = active[active.length - maxInWindow]!
  const resetInMs = Math.max(0, Math.ceil(oldestInWindow + windowMs - safeNow))
  return {
    allowed: false,
    remaining: 0,
    resetInMs,
  }
}

export interface StickerCoOccurrencePair {
  pair: [string, string]
  keys: [string, string]
  count: number
}

export function analyzeStickerCoOccurrence(
  messages: ReadonlyArray<{ content?: string | null }>,
  options: { topN?: number; minCount?: number } = {},
): StickerCoOccurrencePair[] {
  const topN = Math.max(1, Math.floor(options.topN ?? 5))
  const minCount = Math.max(1, Math.floor(options.minCount ?? 1))
  const pairCounts = new Map<string, number>()

  for (const msg of messages) {
    const content = msg?.content
    if (!content) continue
    const uniqueTokens = Array.from(
      new Set(
        parseGuestbookStickers(content)
          .filter((part): part is { type: 'sticker'; sticker: GuestbookStickerItem } => part.type === 'sticker')
          .map((part) => part.sticker.token),
      ),
    ).sort()

    for (let i = 0; i < uniqueTokens.length; i += 1) {
      for (let j = i + 1; j < uniqueTokens.length; j += 1) {
        const key = `${uniqueTokens[i]}|${uniqueTokens[j]}`
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1)
      }
    }
  }

  const results: StickerCoOccurrencePair[] = []
  for (const [compoundKey, count] of pairCounts.entries()) {
    if (count < minCount) continue
    const [a, b] = compoundKey.split('|') as [string, string]
    const stickerA = STICKER_MAP_V2.get(a)
    const stickerB = STICKER_MAP_V2.get(b)
    if (!stickerA || !stickerB) continue
    results.push({
      pair: [a, b],
      keys: [stickerA.key, stickerB.key],
      count,
    })
  }

  results.sort((x, y) => {
    if (y.count !== x.count) return y.count - x.count
    if (x.pair[0] !== y.pair[0]) return x.pair[0].localeCompare(y.pair[0])
    return x.pair[1].localeCompare(y.pair[1])
  })

  return results.slice(0, topN)
}

export interface StickerDiversityReport {
  totalStickers: number
  uniqueStickers: number
  activeCategories: number
  diversityScore: number
  byCategory: Record<StickerCategory, number>
}

export function computeStickerDiversityScore(
  messages: ReadonlyArray<{ content?: string | null }>,
): StickerDiversityReport {
  const byCategory: Record<StickerCategory, number> = {
    warm: 0,
    celebrate: 0,
    daily: 0,
    kaomoji: 0,
  }
  const uniqueTokens = new Set<string>()
  let totalStickers = 0

  for (const msg of messages) {
    const content = msg?.content
    if (!content) continue
    for (const part of parseGuestbookStickers(content)) {
      if (part.type === 'sticker') {
        totalStickers += 1
        uniqueTokens.add(part.sticker.token)
        byCategory[part.sticker.category] += 1
      }
    }
  }

  const counts = Object.values(byCategory).filter((c) => c > 0)
  const activeCategories = counts.length

  let diversityScore = 0
  if (totalStickers > 0 && activeCategories > 1) {
    let entropy = 0
    for (const count of counts) {
      const p = count / totalStickers
      entropy -= p * Math.log(p)
    }
    diversityScore = Math.min(100, Math.max(0, Math.round((entropy / Math.log(4)) * 100)))
  }

  return {
    totalStickers,
    uniqueStickers: uniqueTokens.size,
    activeCategories,
    diversityScore,
    byCategory,
  }
}

export function suggestReplyStickersForMessage(
  messageContent: string,
  options: { limit?: number; excludeUsed?: boolean } = {},
): GuestbookStickerItem[] {
  const limit = Math.max(1, Math.floor(options.limit ?? 3))
  const excludeUsed = options.excludeUsed ?? true
  const usedTokens = new Set(
    parseGuestbookStickers(messageContent ?? '')
      .filter((part): part is { type: 'sticker'; sticker: GuestbookStickerItem } => part.type === 'sticker')
      .map((part) => part.sticker.token),
  )

  const candidates = recommendStickersForDraft(messageContent ?? '', limit + usedTokens.size + 4)
  if (!excludeUsed || usedTokens.size === 0) {
    return candidates.slice(0, limit)
  }

  const fresh = candidates.filter((item) => !usedTokens.has(item.token))
  if (fresh.length >= limit) {
    return fresh.slice(0, limit)
  }

  const fallback = GUESTBOOK_STICKERS_V2.filter(
    (item) => !usedTokens.has(item.token) && !fresh.some((f) => f.token === item.token),
  )
  return [...fresh, ...fallback].slice(0, limit)
}

export interface StickerCategoryCompletion {
  total: number
  unlocked: number
  completionPct: number
  missingTokens: string[]
}

export interface StickerPackCompletionReport {
  totalStickersInCatalog: number
  unlockedCount: number
  completionPct: number
  isAllUnlocked: boolean
  byCategory: Record<StickerCategory, StickerCategoryCompletion>
}

export function computeStickerPackCompletion(
  usedTokensOrMessages: ReadonlyArray<string | { content?: string | null }>,
): StickerPackCompletionReport {
  const unlockedSet = new Set<string>()
  for (const entry of usedTokensOrMessages) {
    if (typeof entry === 'string') {
      const trimmed = entry.trim()
      if (STICKER_MAP_V2.has(trimmed)) unlockedSet.add(trimmed)
      continue
    }
    const content = entry?.content
    if (!content) continue
    for (const part of parseGuestbookStickers(content)) {
      if (part.type === 'sticker') {
        unlockedSet.add(part.sticker.token)
      }
    }
  }

  const byCategory: Record<StickerCategory, StickerCategoryCompletion> = {
    warm: { total: 0, unlocked: 0, completionPct: 0, missingTokens: [] },
    celebrate: { total: 0, unlocked: 0, completionPct: 0, missingTokens: [] },
    daily: { total: 0, unlocked: 0, completionPct: 0, missingTokens: [] },
    kaomoji: { total: 0, unlocked: 0, completionPct: 0, missingTokens: [] },
  }

  for (const item of GUESTBOOK_STICKERS_V2) {
    const bucket = byCategory[item.category]
    bucket.total += 1
    if (unlockedSet.has(item.token)) {
      bucket.unlocked += 1
    } else {
      bucket.missingTokens.push(item.token)
    }
  }

  for (const cat of ['warm', 'celebrate', 'daily', 'kaomoji'] as const) {
    const bucket = byCategory[cat]
    bucket.completionPct = bucket.total > 0 ? Math.round((bucket.unlocked / bucket.total) * 100) : 0
  }

  const totalStickersInCatalog = GUESTBOOK_STICKERS_V2.length
  const unlockedCount = unlockedSet.size
  const completionPct =
    totalStickersInCatalog > 0 ? Math.round((unlockedCount / totalStickersInCatalog) * 100) : 0

  return {
    totalStickersInCatalog,
    unlockedCount,
    completionPct,
    isAllUnlocked: totalStickersInCatalog > 0 && unlockedCount === totalStickersInCatalog,
    byCategory,
  }
}

export type StickerSpamRiskLevel = 'normal' | 'elevated' | 'high'

export interface StickerSpamScoreReport {
  totalStickers: number
  uniqueStickers: number
  maxBurstLength: number
  textLength: number
  spamScore: number
  riskLevel: StickerSpamRiskLevel
  reasons: string[]
}

export function analyzeStickerSpamScore(
  content: string,
  options: { maxStickersPerMessage?: number; maxBurstLength?: number } = {},
): StickerSpamScoreReport {
  const maxStickers = Math.max(1, Math.floor(options.maxStickersPerMessage ?? 6))
  const maxBurst = Math.max(2, Math.floor(options.maxBurstLength ?? 3))
  const parts = parseGuestbookStickers(content ?? '')

  let totalStickers = 0
  let textLength = 0
  const uniqueTokens = new Set<string>()
  let currentBurstToken = ''
  let currentBurstLen = 0
  let maxBurstLength = 0

  for (const part of parts) {
    if (part.type === 'sticker') {
      totalStickers += 1
      uniqueTokens.add(part.sticker.token)
      if (part.sticker.token === currentBurstToken) {
        currentBurstLen += 1
      } else {
        currentBurstToken = part.sticker.token
        currentBurstLen = 1
      }
      if (currentBurstLen > maxBurstLength) {
        maxBurstLength = currentBurstLen
      }
    } else {
      textLength += part.value.replace(/\s+/g, '').length
      if (part.value.trim().length > 0) {
        currentBurstToken = ''
        currentBurstLen = 0
      }
    }
  }

  let spamScore = 0
  const reasons: string[] = []

  if (totalStickers > maxStickers) {
    spamScore += Math.min(50, (totalStickers - maxStickers) * 15 + 20)
    reasons.push('excessive-stickers')
  }
  if (maxBurstLength >= maxBurst) {
    spamScore += Math.min(40, (maxBurstLength - maxBurst + 1) * 15 + 15)
    reasons.push('burst-repeat')
  }
  if (totalStickers >= 3 && textLength === 0) {
    spamScore += 20
    reasons.push('sticker-only-flood')
  }

  spamScore = Math.min(100, Math.max(0, spamScore))
  const riskLevel: StickerSpamRiskLevel =
    spamScore >= 60 ? 'high' : spamScore >= 30 ? 'elevated' : 'normal'

  return {
    totalStickers,
    uniqueStickers: uniqueTokens.size,
    maxBurstLength,
    textLength,
    spamScore,
    riskLevel,
    reasons,
  }
}

export interface ThreadStickerMoodBalance {
  totalStickers: number
  byCategory: Record<StickerCategory, number>
  dominantCategory: StickerCategory | null
  underrepresentedCategories: StickerCategory[]
  recommendedCategory: StickerCategory
  balanceRatio: number
}

export function computeThreadStickerMoodBalance(
  messages: ReadonlyArray<{ content?: string | null }>,
): ThreadStickerMoodBalance {
  const categories: StickerCategory[] = ['warm', 'celebrate', 'daily', 'kaomoji']
  const byCategory: Record<StickerCategory, number> = {
    warm: 0,
    celebrate: 0,
    daily: 0,
    kaomoji: 0,
  }

  let totalStickers = 0
  for (const msg of messages) {
    if (!msg?.content) continue
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker') {
        totalStickers += 1
        byCategory[part.sticker.category] += 1
      }
    }
  }

  let dominantCategory: StickerCategory | null = null
  let maxCount = 0
  let minCount = Infinity
  for (const cat of categories) {
    const count = byCategory[cat]
    if (count > maxCount) {
      maxCount = count
      dominantCategory = cat
    }
    if (count < minCount) {
      minCount = count
    }
  }

  const underrepresentedCategories = categories.filter((cat) => byCategory[cat] === minCount)
  const recommendedCategory = underrepresentedCategories[0] ?? 'warm'

  let balanceRatio = 0
  if (totalStickers > 0) {
    const activeCounts = categories.map((cat) => byCategory[cat]).filter((c) => c > 0)
    if (activeCounts.length > 1) {
      let entropy = 0
      for (const c of activeCounts) {
        const p = c / totalStickers
        entropy -= p * Math.log(p)
      }
      balanceRatio = Number((entropy / Math.log(categories.length)).toFixed(4))
    }
  }

  return {
    totalStickers,
    byCategory,
    dominantCategory,
    underrepresentedCategories,
    recommendedCategory,
    balanceRatio,
  }
}

export interface StickerTimelineBucket {
  bucketStartMs: number
  messageCount: number
  totalStickers: number
  topToken: string | null
}

function toTimestampMs(createdAt: unknown): number | null {
  if (typeof createdAt === 'number' && Number.isFinite(createdAt)) {
    return createdAt
  }
  if (typeof createdAt === 'string' && createdAt.trim()) {
    const ms = Date.parse(createdAt.trim())
    return Number.isFinite(ms) ? ms : null
  }
  return null
}

export function buildStickerUsageTimeline(
  messages: ReadonlyArray<{ content?: string | null; createdAt?: number | string | null }>,
  bucketMs = 86_400_000,
): StickerTimelineBucket[] {
  const safeBucketMs = Math.max(60_000, Math.floor(bucketMs))
  const buckets = new Map<
    number,
    { messageCount: number; totalStickers: number; tokenCounts: Map<string, number> }
  >()

  for (const msg of messages) {
    if (!msg?.content) continue
    const ts = toTimestampMs(msg.createdAt)
    if (ts === null) continue

    const parts = parseGuestbookStickers(msg.content).filter(
      (p): p is { type: 'sticker'; sticker: GuestbookStickerItem } => p.type === 'sticker',
    )
    if (parts.length === 0) continue

    const bucketStartMs = Math.floor(ts / safeBucketMs) * safeBucketMs
    let bucket = buckets.get(bucketStartMs)
    if (!bucket) {
      bucket = { messageCount: 0, totalStickers: 0, tokenCounts: new Map<string, number>() }
      buckets.set(bucketStartMs, bucket)
    }
    bucket.messageCount += 1
    bucket.totalStickers += parts.length
    for (const part of parts) {
      bucket.tokenCounts.set(
        part.sticker.token,
        (bucket.tokenCounts.get(part.sticker.token) ?? 0) + 1,
      )
    }
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bucketStartMs, data]) => {
      let topToken: string | null = null
      let maxCount = 0
      for (const [token, count] of data.tokenCounts.entries()) {
        if (count > maxCount) {
          maxCount = count
          topToken = token
        }
      }
      return {
        bucketStartMs,
        messageCount: data.messageCount,
        totalStickers: data.totalStickers,
        topToken,
      }
    })
}

export interface StickerEchoChamberResult {
  isEchoChamber: boolean
  totalStickers: number
  dominantToken: string | null
  dominantTokenShare: number
  dominantCategory: StickerCategory | null
  dominantCategoryShare: number
}

export function detectStickerEchoChamber(
  messages: ReadonlyArray<{ content?: string | null }>,
  thresholdShare = 0.6,
): StickerEchoChamberResult {
  const threshold = Math.min(1, Math.max(0.1, thresholdShare))
  const tokenCounts = new Map<string, number>()
  const categoryCounts = new Map<StickerCategory, number>()
  let totalStickers = 0

  for (const msg of messages) {
    if (!msg?.content) continue
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker') {
        totalStickers += 1
        tokenCounts.set(part.sticker.token, (tokenCounts.get(part.sticker.token) ?? 0) + 1)
        categoryCounts.set(
          part.sticker.category,
          (categoryCounts.get(part.sticker.category) ?? 0) + 1,
        )
      }
    }
  }

  if (totalStickers === 0) {
    return {
      isEchoChamber: false,
      totalStickers: 0,
      dominantToken: null,
      dominantTokenShare: 0,
      dominantCategory: null,
      dominantCategoryShare: 0,
    }
  }

  let dominantToken: string | null = null
  let maxTokenCount = 0
  for (const [token, count] of tokenCounts.entries()) {
    if (count > maxTokenCount) {
      maxTokenCount = count
      dominantToken = token
    }
  }

  let dominantCategory: StickerCategory | null = null
  let maxCategoryCount = 0
  for (const [category, count] of categoryCounts.entries()) {
    if (count > maxCategoryCount) {
      maxCategoryCount = count
      dominantCategory = category
    }
  }

  const dominantTokenShare = Number((maxTokenCount / totalStickers).toFixed(4))
  const dominantCategoryShare = Number((maxCategoryCount / totalStickers).toFixed(4))

  return {
    isEchoChamber: dominantTokenShare >= threshold || dominantCategoryShare >= threshold,
    totalStickers,
    dominantToken,
    dominantTokenShare,
    dominantCategory,
    dominantCategoryShare,
  }
}

export interface RankedStickerCombo {
  tokens: string[]
  label: string
  count: number
}

export function rankStickerCombosForThread(
  messages: ReadonlyArray<{ content?: string | null }>,
  topN = 5,
): RankedStickerCombo[] {
  const limit = Math.max(1, Math.floor(topN))
  const comboMap = new Map<string, { tokens: string[]; count: number }>()

  for (const msg of messages) {
    if (!msg?.content) continue
    const uniqueTokens = Array.from(
      new Set(
        parseGuestbookStickers(msg.content)
          .filter((p): p is { type: 'sticker'; sticker: GuestbookStickerItem } => p.type === 'sticker')
          .map((p) => p.sticker.token),
      ),
    ).sort((a, b) => a.localeCompare(b))

    if (uniqueTokens.length < 2) continue
    const comboTokens = uniqueTokens.slice(0, 3)
    const label = comboTokens.join(' + ')
    const existing = comboMap.get(label)
    if (existing) {
      existing.count += 1
    } else {
      comboMap.set(label, { tokens: comboTokens, count: 1 })
    }
  }

  return [...comboMap.entries()]
    .map(([label, data]) => ({
      tokens: data.tokens,
      label,
      count: data.count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

export interface TrendingStickerScore {
  token: string
  key: string
  icon: string
  count: number
  score: number
  lastUsedAt: number
}

export function rankStickersByRecencyAndFrequency(
  messages: ReadonlyArray<{ content?: string | null; createdAt?: number | string | null }>,
  options: { nowMs?: number; halfLifeMs?: number; topN?: number } = {},
): TrendingStickerScore[] {
  const nowMs = options.nowMs ?? Date.now()
  const halfLifeMs = Math.max(60_000, options.halfLifeMs ?? 7 * 24 * 3_600_000)
  const limit = Math.max(1, Math.floor(options.topN ?? 6))

  const stats = new Map<string, { item: GuestbookStickerItem; count: number; score: number; lastUsedAt: number }>()

  for (const msg of messages) {
    if (!msg?.content) continue
    let ts = nowMs
    if (typeof msg.createdAt === 'number' && Number.isFinite(msg.createdAt)) {
      ts = msg.createdAt
    } else if (typeof msg.createdAt === 'string' && msg.createdAt.trim()) {
      const parsed = Date.parse(msg.createdAt)
      if (Number.isFinite(parsed)) ts = parsed
    }

    const ageMs = Math.max(0, nowMs - ts)
    const weight = Math.pow(0.5, ageMs / halfLifeMs)

    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type !== 'sticker') continue
      const existing = stats.get(part.sticker.token)
      if (existing) {
        existing.count += 1
        existing.score += weight
        if (ts > existing.lastUsedAt) existing.lastUsedAt = ts
      } else {
        stats.set(part.sticker.token, {
          item: part.sticker,
          count: 1,
          score: weight,
          lastUsedAt: ts,
        })
      }
    }
  }

  return [...stats.values()]
    .map((entry) => ({
      token: entry.item.token,
      key: entry.item.key,
      icon: entry.item.icon,
      count: entry.count,
      score: Math.round(entry.score * 1000) / 1000,
      lastUsedAt: entry.lastUsedAt,
    }))
    .sort((a, b) => b.score - a.score || b.count - a.count || b.lastUsedAt - a.lastUsedAt)
    .slice(0, limit)
}

export interface StickerPackAvailability {
  id: string
  title: string
  mood: StickerCategory
  totalTokens: number
  unlockedTokens: string[]
  missingTokens: string[]
  isReady: boolean
  readinessPct: number
}

export function computeStickerPackAvailability(
  unlockedTokens: readonly string[],
): StickerPackAvailability[] {
  const unlockedSet = new Set(unlockedTokens.map((t) => t.trim()).filter((t) => STICKER_MAP_V2.has(t)))

  return GUESTBOOK_STICKER_COMBOS_V3.map((pack) => {
    const unlocked: string[] = []
    const missing: string[] = []
    for (const token of pack.tokens) {
      if (unlockedSet.has(token)) unlocked.push(token)
      else missing.push(token)
    }
    const totalTokens = pack.tokens.length
    return {
      id: pack.id,
      title: pack.title,
      mood: pack.mood,
      totalTokens,
      unlockedTokens: unlocked,
      missingTokens: missing,
      isReady: missing.length === 0 && totalTokens > 0,
      readinessPct: totalTokens > 0 ? Math.round((unlocked.length / totalTokens) * 100) : 0,
    }
  })
}

export interface StickerHourlySummary {
  hourlyCounts: number[]
  peakHour: number | null
  peakCount: number
  totalStickers: number
  activeHours: number
}

export function summarizeStickerUsageByHour(
  messages: ReadonlyArray<{ content?: string | null; createdAt?: number | null }>,
): StickerHourlySummary {
  const hourlyCounts = Array.from({ length: 24 }, () => 0)
  let totalStickers = 0

  for (const msg of messages) {
    if (!msg?.content || typeof msg.createdAt !== 'number' || !Number.isFinite(msg.createdAt)) {
      continue
    }
    const dt = new Date(msg.createdAt)
    if (Number.isNaN(dt.getTime())) continue
    const hour = dt.getHours()
    let countInMsg = 0
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker') countInMsg += 1
    }
    if (countInMsg > 0) {
      hourlyCounts[hour]! += countInMsg
      totalStickers += countInMsg
    }
  }

  let peakHour: number | null = null
  let peakCount = 0
  let activeHours = 0
  for (let h = 0; h < 24; h += 1) {
    const c = hourlyCounts[h]!
    if (c > 0) activeHours += 1
    if (c > peakCount) {
      peakCount = c
      peakHour = h
    }
  }

  return {
    hourlyCounts,
    peakHour,
    peakCount,
    totalStickers,
    activeHours,
  }
}

export interface StickerCategoryMatch<T extends { content?: string | null }> {
  message: T
  matchedTokens: string[]
}

export function filterMessagesByStickerCategory<T extends { content?: string | null }>(
  messages: readonly T[],
  category: StickerCategory,
): StickerCategoryMatch<T>[] {
  const results: StickerCategoryMatch<T>[] = []
  for (const msg of messages) {
    if (!msg?.content) continue
    const matchedTokens: string[] = []
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker' && part.sticker.category === category) {
        matchedTokens.push(part.sticker.token)
      }
    }
    if (matchedTokens.length > 0) {
      results.push({ message: msg, matchedTokens })
    }
  }
  return results
}
