import { extractStickerTokensV11 } from './guestbook-stickers-v11.ts'
import {
  COUPLE_SEASONAL_PACKS_V17,
  applyStickerCooldownAndDedupV17,
  buildTrendingStickerLeaderboardV17,
  detectStickerBurstV17,
  filterEntriesBySeasonalPackV17,
  getSeasonalCouplePackV17,
  recommendRelatedStickersV16,
  type SeasonalCouplePackV17,
  type StickerBurstEntryInputV17,
  type StickerBurstEventV17,
  type StickerBurstIntensityV17,
  type StickerCooldownDedupResultV17,
  type StickerReactionEventV17,
  type StickerReactionRejectionV17,
  type StickerSeasonV17,
  type TrendingBadgeV17,
  type TrendingStickerLeaderV17,
} from './guestbook-stickers-v17.ts'

export {
  COUPLE_SEASONAL_PACKS_V17,
  applyStickerCooldownAndDedupV17,
  buildTrendingStickerLeaderboardV17,
  detectStickerBurstV17,
  filterEntriesBySeasonalPackV17,
  getSeasonalCouplePackV17,
  recommendRelatedStickersV16,
  type SeasonalCouplePackV17,
  type StickerBurstEntryInputV17,
  type StickerBurstEventV17,
  type StickerBurstIntensityV17,
  type StickerCooldownDedupResultV17,
  type StickerReactionEventV17,
  type StickerReactionRejectionV17,
  type StickerSeasonV17,
  type TrendingBadgeV17,
  type TrendingStickerLeaderV17,
}

export type StickerMomentumTierV18 = 'surging' | 'active' | 'cooling'

export interface StickerMomentumEntryInputV18 {
  author?: string
  content: string
  createdAt: number | string
}

export interface StickerMomentumStatV18 {
  token: string
  rawCount: number
  decayedScore: number
  uniqueAuthors: number
  latestTimestamp: number
  momentumTier: StickerMomentumTierV18
}

export interface AuthorFavoriteStickerV18 {
  token: string
  count: number
  share: number
}

export interface AuthorStickerAffinityV18 {
  author: string
  totalStickers: number
  uniqueStickers: number
  diversityScore: number
  couplePackRatio: number
  favoriteTokens: AuthorFavoriteStickerV18[]
}

export interface PackCompletionStatusV18 {
  packId: string
  label: string
  season: StickerSeasonV17
  isCoupleExclusive: boolean
  collectedTokens: string[]
  missingTokens: string[]
  completionRatio: number
  isComplete: boolean
}

export interface StickerDigestReportV18 {
  totalEntries: number
  totalStickers: number
  uniqueStickers: number
  topMomentum: StickerMomentumStatV18[]
  activeBursts: StickerBurstEventV17[]
  completedPacks: string[]
}

function toTimestampMsV18(value: number | string): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeAuthorV18(author?: string): string {
  const trimmed = (author ?? '').trim()
  return trimmed.length > 0 ? trimmed : '匿名'
}

function classifyMomentumTier(decayedScore: number): StickerMomentumTierV18 {
  if (decayedScore >= 3) return 'surging'
  if (decayedScore >= 1) return 'active'
  return 'cooling'
}

export function computeStickerMomentumV18(
  entries: ReadonlyArray<StickerMomentumEntryInputV18>,
  options: { nowMs?: number; halfLifeMs?: number; limit?: number } = {},
): StickerMomentumStatV18[] {
  const halfLifeMs =
    typeof options.halfLifeMs === 'number' && options.halfLifeMs > 0
      ? options.halfLifeMs
      : 24 * 60 * 60 * 1000
  const limit = typeof options.limit === 'number' && options.limit > 0 ? Math.floor(options.limit) : Infinity

  let maxTimestamp = 0
  const parsedEntries: Array<{ author: string; tokens: string[]; time: number }> = []

  for (const entry of entries) {
    const time = toTimestampMsV18(entry.createdAt)
    if (time === null) continue
    if (time > maxTimestamp) maxTimestamp = time
    const tokens = extractStickerTokensV11(entry.content)
    if (tokens.length === 0) continue
    parsedEntries.push({
      author: normalizeAuthorV18(entry.author),
      tokens,
      time,
    })
  }

  const nowMs =
    typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : maxTimestamp

  const stats = new Map<
    string,
    { rawCount: number; decayedScore: number; authors: Set<string>; latestTimestamp: number }
  >()

  for (const item of parsedEntries) {
    const ageMs = Math.max(0, nowMs - item.time)
    const weight = Math.pow(0.5, ageMs / halfLifeMs)
    for (const token of item.tokens) {
      let current = stats.get(token)
      if (!current) {
        current = {
          rawCount: 0,
          decayedScore: 0,
          authors: new Set<string>(),
          latestTimestamp: item.time,
        }
        stats.set(token, current)
      }
      current.rawCount += 1
      current.decayedScore += weight
      current.authors.add(item.author)
      if (item.time > current.latestTimestamp) {
        current.latestTimestamp = item.time
      }
    }
  }

  const result: StickerMomentumStatV18[] = []
  for (const [token, data] of stats.entries()) {
    const roundedScore = Math.round(data.decayedScore * 1000) / 1000
    result.push({
      token,
      rawCount: data.rawCount,
      decayedScore: roundedScore,
      uniqueAuthors: data.authors.size,
      latestTimestamp: data.latestTimestamp,
      momentumTier: classifyMomentumTier(roundedScore),
    })
  }

  result.sort((a, b) => {
    if (b.decayedScore !== a.decayedScore) return b.decayedScore - a.decayedScore
    if (b.rawCount !== a.rawCount) return b.rawCount - a.rawCount
    return a.token.localeCompare(b.token)
  })

  return Number.isFinite(limit) ? result.slice(0, limit) : result
}

export function buildAuthorStickerAffinityV18(
  author: string,
  entries: ReadonlyArray<{ author?: string; content: string }>,
  options: { topN?: number } = {},
): AuthorStickerAffinityV18 {
  const targetAuthor = normalizeAuthorV18(author)
  const topN = typeof options.topN === 'number' && options.topN > 0 ? Math.floor(options.topN) : 5

  const coupleTokens = new Set<string>()
  for (const pack of COUPLE_SEASONAL_PACKS_V17) {
    if (pack.isCoupleExclusive) {
      for (const token of pack.tokens) coupleTokens.add(token)
    }
  }

  const counts = new Map<string, number>()
  let totalStickers = 0
  let coupleCount = 0

  for (const entry of entries) {
    if (normalizeAuthorV18(entry.author) !== targetAuthor) continue
    const tokens = extractStickerTokensV11(entry.content)
    for (const token of tokens) {
      totalStickers += 1
      if (coupleTokens.has(token)) coupleCount += 1
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }

  const favoriteTokens: AuthorFavoriteStickerV18[] = Array.from(counts.entries())
    .map(([token, count]) => ({
      token,
      count,
      share: totalStickers > 0 ? Math.round((count / totalStickers) * 1000) / 1000 : 0,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count
      return a.token.localeCompare(b.token)
    })
    .slice(0, topN)

  return {
    author: targetAuthor,
    totalStickers,
    uniqueStickers: counts.size,
    diversityScore: totalStickers > 0 ? Math.round((counts.size / totalStickers) * 1000) / 1000 : 0,
    couplePackRatio: totalStickers > 0 ? Math.round((coupleCount / totalStickers) * 1000) / 1000 : 0,
    favoriteTokens,
  }
}

export function evaluatePackCompletionV18(
  entries: ReadonlyArray<{ author?: string; content: string }>,
  options: { author?: string } = {},
): PackCompletionStatusV18[] {
  const filterAuthor = options.author !== undefined ? normalizeAuthorV18(options.author) : null
  const seenTokens = new Set<string>()

  for (const entry of entries) {
    if (filterAuthor !== null && normalizeAuthorV18(entry.author) !== filterAuthor) continue
    for (const token of extractStickerTokensV11(entry.content)) {
      seenTokens.add(token)
    }
  }

  const statuses: PackCompletionStatusV18[] = COUPLE_SEASONAL_PACKS_V17.map((pack) => {
    const collectedTokens: string[] = []
    const missingTokens: string[] = []
    for (const token of pack.tokens) {
      if (seenTokens.has(token)) {
        collectedTokens.push(token)
      } else {
        missingTokens.push(token)
      }
    }
    const total = pack.tokens.length
    const completionRatio = total > 0 ? Math.round((collectedTokens.length / total) * 1000) / 1000 : 0
    return {
      packId: pack.packId,
      label: pack.label,
      season: pack.season,
      isCoupleExclusive: pack.isCoupleExclusive,
      collectedTokens,
      missingTokens,
      completionRatio,
      isComplete: missingTokens.length === 0 && total > 0,
    }
  })

  statuses.sort((a, b) => {
    if (b.completionRatio !== a.completionRatio) return b.completionRatio - a.completionRatio
    if (a.isCoupleExclusive !== b.isCoupleExclusive) return a.isCoupleExclusive ? -1 : 1
    return a.packId.localeCompare(b.packId)
  })

  return statuses
}

export function buildStickerDigestV18(
  entries: ReadonlyArray<StickerMomentumEntryInputV18>,
  options: { nowMs?: number; halfLifeMs?: number; burstWindowMs?: number; burstMinCount?: number } = {},
): StickerDigestReportV18 {
  let totalStickers = 0
  const uniqueSet = new Set<string>()

  for (const entry of entries) {
    const tokens = extractStickerTokensV11(entry.content)
    totalStickers += tokens.length
    for (const token of tokens) uniqueSet.add(token)
  }

  const topMomentum = computeStickerMomentumV18(entries, {
    nowMs: options.nowMs,
    halfLifeMs: options.halfLifeMs,
    limit: 5,
  })

  const activeBursts = detectStickerBurstV17(entries, {
    windowMs: options.burstWindowMs,
    minCount: options.burstMinCount,
  })

  const completedPacks = evaluatePackCompletionV18(entries)
    .filter((pack) => pack.isComplete)
    .map((pack) => pack.packId)

  return {
    totalEntries: entries.length,
    totalStickers,
    uniqueStickers: uniqueSet.size,
    topMomentum,
    activeBursts,
    completedPacks,
  }
}
