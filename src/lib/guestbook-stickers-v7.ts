import {
  GUESTBOOK_STICKERS_V2,
  type GuestbookStickerItem,
  type StickerCategory,
  parseGuestbookStickers,
} from './guestbook-stickers.ts'

export const CUSTOM_PACKS_STORAGE_KEY_V7 = 'tangwz:gb-custom-packs-v7'

const STICKER_BY_TOKEN = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

export type StickerMood = 'warm' | 'cheer' | 'chill' | 'celebrate' | 'shy'

export interface StickerMoodPreset {
  mood: StickerMood
  label: string
  tokens: readonly string[]
  keywords: readonly string[]
}

export const STICKER_MOOD_PRESETS_V7: ReadonlyArray<StickerMoodPreset> = [
  {
    mood: 'warm',
    label: '暖心陪伴',
    tokens: ['[抱抱]', '[比心]', '[贴贴]', '[摸头]'],
    keywords: ['抱', '想你', '爱你', '暖', '辛苦', '安慰', '贴贴', '比心'],
  },
  {
    mood: 'cheer',
    label: '元气打气',
    tokens: ['[加油]', '[好运]', '[打卡]', '[期待]'],
    keywords: ['加油', '冲', '考试', '面试', '上岸', '努力', '一定行', '好运'],
  },
  {
    mood: 'chill',
    label: '悠闲晚安',
    tokens: ['[喝茶]', '[晚安]', '[收到]', '[摸头]'],
    keywords: ['晚安', '睡', '困', '喝茶', '休息', '摸鱼', '周末', '慢'],
  },
  {
    mood: 'celebrate',
    label: '欢呼庆祝',
    tokens: ['[干杯]', '[撒花]', '[好运]', '[比心]'],
    keywords: ['恭喜', '生日', '快乐', '干杯', '撒花', '庆祝', '纪念', '棒'],
  },
  {
    mood: 'shy',
    label: '软萌害羞',
    tokens: ['[害羞]', '[贴贴]', '[期待]', '[比心]'],
    keywords: ['害羞', '脸红', '不好意思', '可爱', '偷偷', '喜欢'],
  },
]

export function detectMoodFromText(text: string): StickerMood | null {
  const normalized = text.trim().toLowerCase()
  if (!normalized) return null

  let bestMood: StickerMood | null = null
  let bestScore = 0

  for (const preset of STICKER_MOOD_PRESETS_V7) {
    let score = 0
    for (const kw of preset.keywords) {
      if (normalized.includes(kw.toLowerCase())) {
        score += 1
      }
    }
    if (score > bestScore) {
      bestScore = score
      bestMood = preset.mood
    }
  }

  return bestMood
}

export function recommendStickersByMood(
  mood: StickerMood | null,
  limit = 4,
): GuestbookStickerItem[] {
  const cap = Math.max(1, limit)
  const preset = STICKER_MOOD_PRESETS_V7.find((p) => p.mood === mood)
  const tokens = preset ? preset.tokens : ['[抱抱]', '[比心]', '[加油]', '[打卡]']

  const result: GuestbookStickerItem[] = []
  for (const token of tokens) {
    if (result.length >= cap) break
    const item = STICKER_BY_TOKEN.get(token)
    if (item) result.push(item)
  }
  return result
}

export interface StickerPackPreset {
  id: string
  name: string
  description: string
  tokens: string[]
  isBuiltin: boolean
}

export const BUILTIN_STICKER_PACKS_V7: ReadonlyArray<StickerPackPreset> = [
  {
    id: 'pack-morning',
    name: '早安元气包',
    description: '开启元气满满的一天',
    tokens: ['[打卡]', '[加油]', '[好运]', '[期待]'],
    isBuiltin: true,
  },
  {
    id: 'pack-night',
    name: '睡前晚安包',
    description: '温柔道声晚安与好梦',
    tokens: ['[喝茶]', '[晚安]', '[抱抱]', '[摸头]'],
    isBuiltin: true,
  },
  {
    id: 'pack-party',
    name: '节日祝福包',
    description: '纪念日与开心时刻必备',
    tokens: ['[干杯]', '[撒花]', '[比心]', '[好运]'],
    isBuiltin: true,
  },
]

export function createCustomStickerPack(
  existing: readonly StickerPackPreset[],
  name: string,
  tokens: readonly string[],
  description = '',
  maxPacks = 8,
): StickerPackPreset[] {
  const cleanName = name.trim().slice(0, 24)
  if (!cleanName) return [...existing]

  const validTokens: string[] = []
  const seen = new Set<string>()
  for (const token of tokens) {
    if (!STICKER_BY_TOKEN.has(token) || seen.has(token)) continue
    seen.add(token)
    validTokens.push(token)
  }

  if (validTokens.length === 0) return [...existing]

  const nextPack: StickerPackPreset = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    description: description.trim().slice(0, 60),
    tokens: validTokens,
    isBuiltin: false,
  }

  const cap = Math.max(1, maxPacks)
  return [nextPack, ...existing.filter((p) => !p.isBuiltin)].slice(0, cap)
}

export function resolveStickerPackItems(pack: StickerPackPreset): GuestbookStickerItem[] {
  const items: GuestbookStickerItem[] = []
  for (const token of pack.tokens) {
    const item = STICKER_BY_TOKEN.get(token)
    if (item) items.push(item)
  }
  return items
}

export interface StickerChainResult {
  matched: boolean
  title: string
  badge: string
  multiplier: number
  matchedTokens: string[]
}

export interface StickerChainRule {
  id: string
  title: string
  badge: string
  requiredTokens: readonly string[]
}

export const STICKER_CHAIN_RULES_V7: ReadonlyArray<StickerChainRule> = [
  {
    id: 'double-warm',
    title: '双倍暖心',
    badge: '💞',
    requiredTokens: ['[抱抱]', '[比心]'],
  },
  {
    id: 'party-time',
    title: '狂欢派对',
    badge: '🥳',
    requiredTokens: ['[干杯]', '[撒花]'],
  },
  {
    id: 'cozy-night',
    title: '夜色温柔',
    badge: '🌌',
    requiredTokens: ['[喝茶]', '[晚安]'],
  },
]

export function evaluateStickerChain(text: string): StickerChainResult {
  const parts = parseGuestbookStickers(text)
  const tokens = parts
    .filter((p): p is { type: 'sticker'; sticker: GuestbookStickerItem } => p.type === 'sticker')
    .map((p) => p.sticker.token)

  if (tokens.length === 0) {
    return { matched: false, title: '', badge: '', multiplier: 1, matchedTokens: [] }
  }

  const tokenSet = new Set(tokens)
  for (const rule of STICKER_CHAIN_RULES_V7) {
    if (rule.requiredTokens.every((t) => tokenSet.has(t))) {
      return {
        matched: true,
        title: rule.title,
        badge: rule.badge,
        multiplier: rule.requiredTokens.length,
        matchedTokens: [...rule.requiredTokens],
      }
    }
  }

  // Check for 3+ identical sticker repeat combo
  const counts = new Map<string, number>()
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  for (const [token, count] of counts.entries()) {
    if (count >= 3) {
      return {
        matched: true,
        title: `超级连击 ×${count}`,
        badge: '⚡',
        multiplier: count,
        matchedTokens: [token],
      }
    }
  }

  return { matched: false, title: '', badge: '', multiplier: 1, matchedTokens: [] }
}

export interface StickerUsageReport {
  totalStickers: number
  uniqueStickers: number
  topCategory: StickerCategory | null
  diversityScore: number
  categoryCounts: Record<StickerCategory, number>
}

export function computeStickerUsageStats(
  messages: ReadonlyArray<{ content?: string | null }>,
): StickerUsageReport {
  const categoryCounts: Record<StickerCategory, number> = {
    warm: 0,
    celebrate: 0,
    daily: 0,
    kaomoji: 0,
  }
  const unique = new Set<string>()
  let totalStickers = 0

  for (const msg of messages) {
    if (!msg.content) continue
    for (const part of parseGuestbookStickers(msg.content)) {
      if (part.type === 'sticker') {
        totalStickers += 1
        unique.add(part.sticker.token)
        categoryCounts[part.sticker.category] += 1
      }
    }
  }

  let topCategory: StickerCategory | null = null
  let maxCatCount = 0
  for (const [cat, count] of Object.entries(categoryCounts) as Array<[StickerCategory, number]>) {
    if (count > maxCatCount) {
      maxCatCount = count
      topCategory = cat
    }
  }

  const diversityScore =
    GUESTBOOK_STICKERS_V2.length > 0
      ? Number((unique.size / GUESTBOOK_STICKERS_V2.length).toFixed(4))
      : 0

  return {
    totalStickers,
    uniqueStickers: unique.size,
    topCategory,
    diversityScore,
    categoryCounts,
  }
}
