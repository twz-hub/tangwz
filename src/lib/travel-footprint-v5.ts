import type { PlaceSummary, Trip } from './couple-travel.ts'
import { computeTripDurationDays, type TravelFootprintStats } from './travel-footprint-stats.ts'

export type ExplorationTier = '初探旅途' | '渐入佳境' | '山河漫游' | '万里同行'

export interface BusiestMonthMetric {
  month: string
  count: number
}

export interface TravelPaceMetrics {
  avgTripDays: number
  avgGapDays: number | null
  longestMonthlyStreak: number
  busiestMonth: BusiestMonthMetric | null
}

export interface MemoryDensityMetrics {
  photoPerPlace: number
  richMemoryPlaces: number
  memoryRichnessRate: number
}

export interface YearOverYearDelta {
  latestYear: string
  previousYear: string
  tripsDelta: number
  placesDelta: number
  citiesDelta: number
  daysDelta: number
}

export interface TravelFootprintV5Insights {
  pace: TravelPaceMetrics
  explorationTier: ExplorationTier
  memoryDensity: MemoryDensityMetrics
  yearOverYear: YearOverYearDelta | null
}

const DAY_MS = 86_400_000

function parseIsoDayMs(dateStr: string): number | null {
  if (typeof dateStr !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const ms = Date.UTC(y, mo - 1, d)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null
  }
  return ms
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

export function resolveExplorationTier(totalCities: number, totalRegions: number): ExplorationTier {
  const score = totalCities + totalRegions * 2
  if (score >= 28 || totalCities >= 15) return '万里同行'
  if (score >= 14 || totalCities >= 8) return '山河漫游'
  if (score >= 5 || totalCities >= 3) return '渐入佳境'
  return '初探旅途'
}

export function buildTravelFootprintV5Insights(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV5Insights {
  // 1. Travel Pace
  const tripDurations = trips
    .map((t) => computeTripDurationDays(t.start_date, t.end_date))
    .filter((d) => d > 0)
  const avgTripDays = tripDurations.length > 0
    ? Math.round((tripDurations.reduce((a, b) => a + b, 0) / tripDurations.length) * 10) / 10
    : 0

  const datedStarts = trips
    .map((t) => parseIsoDayMs(t.start_date))
    .filter((ms): ms is number => ms !== null)
    .sort((a, b) => a - b)

  let avgGapDays: number | null = null
  if (datedStarts.length >= 2) {
    let gapSum = 0
    for (let i = 1; i < datedStarts.length; i += 1) {
      gapSum += Math.round((datedStarts[i]! - datedStarts[i - 1]!) / DAY_MS)
    }
    avgGapDays = Math.round((gapSum / (datedStarts.length - 1)) * 10) / 10
  }

  // Monthly activity across trips and places
  const monthCounts = new Map<string, number>()
  for (const t of trips) {
    const mk = extractMonthKey(t.start_date)
    if (mk) monthCounts.set(mk, (monthCounts.get(mk) ?? 0) + 1)
  }
  for (const p of places) {
    const mk = extractMonthKey(p.visited_on)
    if (mk) monthCounts.set(mk, (monthCounts.get(mk) ?? 0) + 1)
  }

  let busiestMonth: BusiestMonthMetric | null = null
  for (const [month, count] of monthCounts.entries()) {
    if (!busiestMonth || count > busiestMonth.count || (count === busiestMonth.count && month > busiestMonth.month)) {
      busiestMonth = { month, count }
    }
  }

  const sortedMonths = [...monthCounts.keys()].sort()
  let longestMonthlyStreak = 0
  let currentStreak = 0
  let prevMonth: string | null = null
  for (const mk of sortedMonths) {
    if (prevMonth && nextMonthKey(prevMonth) === mk) {
      currentStreak += 1
    } else {
      currentStreak = 1
    }
    if (currentStreak > longestMonthlyStreak) {
      longestMonthlyStreak = currentStreak
    }
    prevMonth = mk
  }

  // 2. Exploration Tier
  const explorationTier = resolveExplorationTier(stats.totalCities, stats.totalRegions)

  // 3. Memory Density
  const totalPlaces = places.length
  const totalPhotos = places.reduce((sum, p) => sum + (Number.isFinite(p.photo_count) ? Math.max(0, p.photo_count) : 0), 0)
  const photoPerPlace = totalPlaces > 0 ? Math.round((totalPhotos / totalPlaces) * 10) / 10 : 0
  const richMemoryPlaces = places.filter(
    (p) => typeof p.note === 'string' && p.note.trim().length > 0 && (p.photo_count ?? 0) > 0,
  ).length
  const memoryRichnessRate = totalPlaces > 0 ? Math.round((richMemoryPlaces / totalPlaces) * 100) : 0

  // 4. Year-over-Year Delta
  let yearOverYear: YearOverYearDelta | null = null
  if (stats.yearlyTrend.length >= 2) {
    const sortedYears = [...stats.yearlyTrend].sort((a, b) => a.year.localeCompare(b.year))
    const latest = sortedYears[sortedYears.length - 1]!
    const prev = sortedYears[sortedYears.length - 2]!
    yearOverYear = {
      latestYear: latest.year,
      previousYear: prev.year,
      tripsDelta: latest.tripCount - prev.tripCount,
      placesDelta: latest.placeCount - prev.placeCount,
      citiesDelta: latest.cityCount - prev.cityCount,
      daysDelta: latest.totalDays - prev.totalDays,
    }
  }

  return {
    pace: {
      avgTripDays,
      avgGapDays,
      longestMonthlyStreak,
      busiestMonth,
    },
    explorationTier,
    memoryDensity: {
      photoPerPlace,
      richMemoryPlaces,
      memoryRichnessRate,
    },
    yearOverYear,
  }
}

export function formatFootprintV5Summary(insights: TravelFootprintV5Insights): string {
  const parts: string[] = [`探索段位：${insights.explorationTier}`]
  if (insights.pace.avgTripDays > 0) {
    parts.push(`平均每次 ${insights.pace.avgTripDays} 天`)
  }
  if (insights.pace.busiestMonth) {
    parts.push(`最活跃月份 ${insights.pace.busiestMonth.month}（${insights.pace.busiestMonth.count} 次记录）`)
  }
  if (insights.memoryDensity.richMemoryPlaces > 0) {
    parts.push(`图文丰富足迹 ${insights.memoryDensity.richMemoryPlaces} 处（${insights.memoryDensity.memoryRichnessRate}%）`)
  }
  return parts.join(' · ')
}
