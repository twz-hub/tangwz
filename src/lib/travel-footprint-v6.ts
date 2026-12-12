import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export interface FootprintBadge {
  id: string
  title: string
  description: string
  unlocked: boolean
  progress: number
  current: number
  target: number
}

export interface FavoriteSeasonMetric {
  season: SeasonKey
  label: string
  count: number
}

export interface SeasonalCadenceSummary {
  favoriteSeason: FavoriteSeasonMetric | null
  activeSeasonsCount: number
  activeMonthsCount: number
  currentMonthlyStreak: number
}

export interface CompanionSynergySummary {
  sharedCitiesCount: number
  sharedCities: string[]
  tangwzUniqueCities: number
  lixqUniqueCities: number
  synergyRate: number
}

export interface TravelFootprintV6Insights {
  badges: FootprintBadge[]
  unlockedBadgeCount: number
  cadence: SeasonalCadenceSummary
  synergy: CompanionSynergySummary
}

const SEASON_LABELS: Record<SeasonKey, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
}

function extractMonthKey(dateStr: string): string | null {
  if (typeof dateStr !== 'string') return null
  const m = /^(\d{4}-\d{2})/.exec(dateStr.trim())
  return m?.[1] ?? null
}

function nextMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-')
  const y = Number(yStr)
  const m = Number(mStr)
  if (m === 12) return `${y + 1}-01`
  return `${y}-${String(m + 1).padStart(2, '0')}`
}

function resolveSeasonFromMonth(monthNum: number): SeasonKey {
  if (monthNum >= 3 && monthNum <= 5) return 'spring'
  if (monthNum >= 6 && monthNum <= 8) return 'summer'
  if (monthNum >= 9 && monthNum <= 11) return 'autumn'
  return 'winter'
}

function normalizeCity(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function buildBadge(
  id: string,
  title: string,
  description: string,
  current: number,
  target: number,
): FootprintBadge {
  const safeCurrent = Math.max(0, current)
  const safeTarget = Math.max(1, target)
  const unlocked = safeCurrent >= safeTarget
  const progress = Math.min(100, Math.round((safeCurrent / safeTarget) * 100))
  return {
    id,
    title,
    description,
    unlocked,
    progress,
    current: safeCurrent,
    target: safeTarget,
  }
}

export function buildTravelFootprintV6Insights(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV6Insights {
  // 1. Seasonal & monthly cadence
  const seasonCounts = new Map<SeasonKey, number>([
    ['spring', 0],
    ['summer', 0],
    ['autumn', 0],
    ['winter', 0],
  ])
  const monthSet = new Set<string>()

  const recordDate = (dateStr: string) => {
    const mk = extractMonthKey(dateStr)
    if (!mk) return
    monthSet.add(mk)
    const monthNum = Number(mk.slice(5, 7))
    if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12) {
      const season = resolveSeasonFromMonth(monthNum)
      seasonCounts.set(season, (seasonCounts.get(season) ?? 0) + 1)
    }
  }

  for (const t of trips) recordDate(t.start_date)
  for (const p of places) recordDate(p.visited_on)

  let favoriteSeason: FavoriteSeasonMetric | null = null
  let activeSeasonsCount = 0
  for (const [season, count] of seasonCounts.entries()) {
    if (count > 0) {
      activeSeasonsCount += 1
      if (!favoriteSeason || count > favoriteSeason.count) {
        favoriteSeason = {
          season,
          label: SEASON_LABELS[season],
          count,
        }
      }
    }
  }

  const sortedMonths = [...monthSet].sort()
  let currentMonthlyStreak = 0
  if (sortedMonths.length > 0) {
    currentMonthlyStreak = 1
    for (let i = sortedMonths.length - 1; i > 0; i -= 1) {
      if (nextMonthKey(sortedMonths[i - 1]!) === sortedMonths[i]) {
        currentMonthlyStreak += 1
      } else {
        break
      }
    }
  }

  // 2. Companion city co-occurrence & synergy
  const tangwzCities = new Set<string>()
  const lixqCities = new Set<string>()
  const allCities = new Set<string>()

  const recordCity = (author: string | undefined, rawCity: string | null | undefined) => {
    const city = normalizeCity(rawCity)
    if (!city) return
    allCities.add(city)
    if (author === 'tangwz') tangwzCities.add(city)
    else if (author === 'lixq') lixqCities.add(city)
  }

  for (const t of trips) recordCity(t.author, t.destination)
  for (const p of places) recordCity(p.author, p.city)

  const sharedCities: string[] = []
  for (const city of allCities) {
    if (tangwzCities.has(city) && lixqCities.has(city)) {
      sharedCities.push(city)
    }
  }
  sharedCities.sort((a, b) => a.localeCompare(b, 'zh-CN'))

  const tangwzUniqueCities = [...tangwzCities].filter((c) => !lixqCities.has(c)).length
  const lixqUniqueCities = [...lixqCities].filter((c) => !tangwzCities.has(c)).length
  const synergyRate = allCities.size > 0
    ? Math.round((sharedCities.length / allCities.size) * 100)
    : 0

  // 3. Milestone badges
  const richMemories = places.filter(
    (p) => typeof p.note === 'string' && p.note.trim().length > 0 && (p.photo_count ?? 0) > 0,
  ).length

  const badges: FootprintBadge[] = [
    buildBadge('first-trip', '初次启程', '完成第 1 次旅行记录', stats.totalTrips, 1),
    buildBadge('ten-cities', '十城漫游', '点亮 10 座不同城市', stats.totalCities, 10),
    buildBadge('all-seasons', '四季足迹', '在春夏秋冬四个季节均有足迹', activeSeasonsCount, 4),
    buildBadge('shared-cities', '双人共鸣', '两人共同打卡至少 3 座城市', sharedCities.length, 3),
    buildBadge('memory-keeper', '图文记忆官', '记录 5 处图文并茂的足迹', richMemories, 5),
    buildBadge('hundred-days', '百日同行', '累计旅行天数达到 100 天', stats.totalTripDays, 100),
  ]

  const unlockedBadgeCount = badges.filter((b) => b.unlocked).length

  return {
    badges,
    unlockedBadgeCount,
    cadence: {
      favoriteSeason,
      activeSeasonsCount,
      activeMonthsCount: sortedMonths.length,
      currentMonthlyStreak,
    },
    synergy: {
      sharedCitiesCount: sharedCities.length,
      sharedCities,
      tangwzUniqueCities,
      lixqUniqueCities,
      synergyRate,
    },
  }
}

export function formatFootprintV6Digest(
  insights: TravelFootprintV6Insights,
): string {
  const parts: string[] = [
    `徽章解锁：${insights.unlockedBadgeCount}/${insights.badges.length}`,
  ]
  if (insights.cadence.favoriteSeason) {
    parts.push(
      `偏爱季节：${insights.cadence.favoriteSeason.label}（${insights.cadence.favoriteSeason.count} 次）`,
    )
  }
  if (insights.synergy.sharedCitiesCount > 0) {
    parts.push(
      `共同城市：${insights.synergy.sharedCitiesCount} 座（共鸣度 ${insights.synergy.synergyRate}%）`,
    )
  }
  return parts.join(' · ')
}
