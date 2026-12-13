import {
  GUESTBOOK_STICKERS_V2,
  type GuestbookStickerItem,
} from './guestbook-stickers.ts'
import {
  getStickerPacks,
  type StickerPackId,
} from './guestbook-stickers-v9.ts'

export const FAVORITE_STICKERS_STORAGE_KEY_V10 = 'tangwz:gb-favorite-stickers-v10'

const STICKER_BY_TOKEN = new Map<string, GuestbookStickerItem>(
  GUESTBOOK_STICKERS_V2.map((item) => [item.token, item]),
)

export type StickerSeasonTag =
  | 'all'
  | 'spring'
  | 'summer'
  | 'autumn'
  | 'winter'
  | 'anniversary'

export type StickerMotionType = 'pulse' | 'bounce' | 'sparkle' | 'float'

export interface StickerMetadataV10 {
  token: string
  animated: boolean
  motion: StickerMotionType
  season: StickerSeasonTag
  keywords: readonly string[]
}

const STICKER_METADATA_TABLE: Readonly<Record<string, Omit<StickerMetadataV10, 'token'>>> = {
  '[抱抱]': { animated: true, motion: 'pulse', season: 'winter', keywords: ['温暖', '安慰', '拥抱'] },
  '[比心]': { animated: true, motion: 'sparkle', season: 'anniversary', keywords: ['喜欢', '爱', '心动'] },
  '[贴贴]': { animated: true, motion: 'bounce', season: 'all', keywords: ['亲密', '撒娇', '陪伴'] },
  '[摸头]': { animated: false, motion: 'float', season: 'autumn', keywords: ['宠溺', '鼓励', '温柔'] },
  '[害羞]': { animated: true, motion: 'pulse', season: 'spring', keywords: ['脸红', '心动', '可爱'] },
  '[加油]': { animated: true, motion: 'bounce', season: 'all', keywords: ['打气', '努力', '冲'] },
  '[期待]': { animated: true, motion: 'sparkle', season: 'spring', keywords: ['盼望', '约定', '开心'] },
  '[好运]': { animated: true, motion: 'sparkle', season: 'all', keywords: ['锦鲤', '顺利', '祝福'] },
  '[收到]': { animated: false, motion: 'float', season: 'all', keywords: ['确认', '明白', '回复'] },
  '[喝茶]': { animated: false, motion: 'float', season: 'autumn', keywords: ['悠闲', '慢生活', '下午茶'] },
  '[打卡]': { animated: false, motion: 'bounce', season: 'all', keywords: ['记录', '日常', '坚持'] },
  '[晚安]': { animated: true, motion: 'float', season: 'winter', keywords: ['好梦', '睡前', '夜'] },
  '[干杯]': { animated: true, motion: 'bounce', season: 'summer', keywords: ['庆祝', '快乐', '聚会'] },
  '[撒花]': { animated: true, motion: 'sparkle', season: 'anniversary', keywords: ['欢呼', '纪念', '喜庆'] },
}

export function getStickerMetadata(token: string): StickerMetadataV10 | null {
  if (!STICKER_BY_TOKEN.has(token)) return null
  const meta = STICKER_METADATA_TABLE[token]
  if (!meta) {
    return {
      token,
      animated: false,
      motion: 'float',
      season: 'all',
      keywords: [],
    }
  }
  return {
    token,
    ...meta,
  }
}

export function filterStickersBySeason(season: StickerSeasonTag): GuestbookStickerItem[] {
  if (season === 'all') {
    return [...GUESTBOOK_STICKERS_V2]
  }
  return GUESTBOOK_STICKERS_V2.filter((item) => {
    const meta = getStickerMetadata(item.token)
    return meta?.season === season || meta?.season === 'all'
  })
}

export type StickerBundleId = 'cozy-couple' | 'festival-cheer' | 'daily-ritual'

export interface StickerBundle {
  id: StickerBundleId
  label: string
  description: string
  packIds: readonly StickerPackId[]
  stickers: GuestbookStickerItem[]
}

const BUNDLE_DEFINITIONS: ReadonlyArray<{
  id: StickerBundleId
  label: string
  description: string
  packIds: readonly StickerPackId[]
}> = [
  {
    id: 'cozy-couple',
    label: '心动双人组',
    description: '温柔贴贴与生活日常合集',
    packIds: ['warmth', 'daily'],
  },
  {
    id: 'festival-cheer',
    label: '欢庆应援组',
    description: '元气应援与欢聚庆祝合集',
    packIds: ['cheer', 'celebrate'],
  },
  {
    id: 'daily-ritual',
    label: '每日仪式感',
    description: '打卡、晚安与互相打气',
    packIds: ['daily', 'cheer'],
  },
]

export function getStickerBundles(): StickerBundle[] {
  const packsById = new Map(getStickerPacks().map((pack) => [pack.id, pack]))
  return BUNDLE_DEFINITIONS.map((def) => {
    const seen = new Set<string>()
    const stickers: GuestbookStickerItem[] = []
    for (const packId of def.packIds) {
      const pack = packsById.get(packId)
      if (!pack) continue
      for (const sticker of pack.stickers) {
        if (!seen.has(sticker.token)) {
          seen.add(sticker.token)
          stickers.push(sticker)
        }
      }
    }
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      packIds: def.packIds,
      stickers,
    }
  })
}

export function getStickerBundleById(bundleId: StickerBundleId): StickerBundle | undefined {
  return getStickerBundles().find((bundle) => bundle.id === bundleId)
}

export function toggleFavoriteSticker(
  favoriteTokens: readonly string[],
  token: string,
  maxFavorites = 12,
): string[] {
  if (!STICKER_BY_TOKEN.has(token)) {
    return [...favoriteTokens]
  }
  if (favoriteTokens.includes(token)) {
    return favoriteTokens.filter((t) => t !== token)
  }
  const cap = Math.max(1, maxFavorites)
  return [token, ...favoriteTokens].slice(0, cap)
}

export interface RankedStickerItem {
  sticker: GuestbookStickerItem
  score: number
  isFavorite: boolean
  isRecent: boolean
  metadata: StickerMetadataV10
}

export function rankStickersForPicker(options: {
  recentTokens?: readonly string[]
  favoriteTokens?: readonly string[]
  usageCounts?: Readonly<Record<string, number>>
  season?: StickerSeasonTag
  limit?: number
} = {}): RankedStickerItem[] {
  const recentTokens = options.recentTokens ?? []
  const favoriteSet = new Set(options.favoriteTokens ?? [])
  const usageCounts = options.usageCounts ?? {}
  const season = options.season ?? 'all'

  const recentRank = new Map<string, number>()
  recentTokens.forEach((token, idx) => {
    if (!recentRank.has(token)) {
      recentRank.set(token, idx)
    }
  })

  const ranked: RankedStickerItem[] = GUESTBOOK_STICKERS_V2.map((sticker) => {
    const metadata = getStickerMetadata(sticker.token) ?? {
      token: sticker.token,
      animated: false,
      motion: 'float' as const,
      season: 'all' as const,
      keywords: [],
    }
    const isFavorite = favoriteSet.has(sticker.token)
    const rIdx = recentRank.get(sticker.token)
    const isRecent = rIdx !== undefined
    const usage = Math.max(0, usageCounts[sticker.token] ?? 0)

    let score = 0
    if (isFavorite) score += 100
    if (rIdx !== undefined) score += Math.max(10, 50 - rIdx * 5)
    score += Math.min(40, usage * 4)
    if (season !== 'all' && metadata.season === season) score += 25
    if (metadata.animated) score += 2

    return {
      sticker,
      score,
      isFavorite,
      isRecent,
      metadata,
    }
  })

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.sticker.token.localeCompare(b.sticker.token)
  })

  if (options.limit !== undefined && options.limit > 0) {
    return ranked.slice(0, options.limit)
  }
  return ranked
}
