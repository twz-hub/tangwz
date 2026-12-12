import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'

export interface MonthlyHeatCell {
  month: number
  label: string
  tripCount: number
  placeCount: number
  total: number
  intensity: 0 | 1 | 2 | 3
}

export interface PeakMonthMetric {
  month: number
  label: string
  total: number
}

export interface RevisitedCityMetric {
  city: string
  count: number
  tripCount: number
  placeCount: number
}

export interface RevisitDensitySummary {
  revisitedCities: RevisitedCityMetric[]
  revisitedCitiesCount: number
  revisitRate: number
  topRevisitedCity: { city: string; count: number } | null
  avgFootprintsPerCity: number
}

export interface ExecutionReadinessSummary {
  completionRate: number
  planningTripsCount: number
  journalLinkedCount: number
  journalLinkedRate: number
}

export interface TravelFootprintV7Insights {
  monthlyDistribution: MonthlyHeatCell[]
  peakMonth: PeakMonthMetric | null
  revisitDensity: RevisitDensitySummary
  execution: ExecutionReadinessSummary
}

function extractMonthNumber(dateStr: string): number | null {
  if (typeof dateStr !== 'string') return null
  const m = /^\d{4}-(\d{2})/.exec(dateStr.trim())
  if (!m?.[1]) return null
  const num = Number(m[1])
  return Number.isFinite(num) && num >= 1 && num <= 12 ? num : null
}

function normalizeCity(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function buildTravelFootprintV7Insights(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV7Insights {
  // 1. 12-month distribution & peak month
  const monthTrips = new Array<number>(12).fill(0)
  const monthPlaces = new Array<number>(12).fill(0)

  for (const t of trips) {
    const m = extractMonthNumber(t.start_date)
    if (m !== null) monthTrips[m - 1] += 1
  }
  for (const p of places) {
    const m = extractMonthNumber(p.visited_on)
    if (m !== null) monthPlaces[m - 1] += 1
  }

  let maxMonthTotal = 0
  for (let i = 0; i < 12; i += 1) {
    const total = monthTrips[i]! + monthPlaces[i]!
    if (total > maxMonthTotal) maxMonthTotal = total
  }

  let peakMonth: PeakMonthMetric | null = null
  const monthlyDistribution: MonthlyHeatCell[] = []

  for (let i = 0; i < 12; i += 1) {
    const month = i + 1
    const label = `${month}月`
    const tripCount = monthTrips[i]!
    const placeCount = monthPlaces[i]!
    const total = tripCount + placeCount

    let intensity: 0 | 1 | 2 | 3 = 0
    if (total > 0 && maxMonthTotal > 0) {
      const ratio = total / maxMonthTotal
      if (ratio >= 0.75) intensity = 3
      else if (ratio >= 0.4) intensity = 2
      else intensity = 1
    }

    monthlyDistribution.push({
      month,
      label,
      tripCount,
      placeCount,
      total,
      intensity,
    })

    if (total > 0 && (!peakMonth || total > peakMonth.total)) {
      peakMonth = { month, label, total }
    }
  }

  // 2. Revisit & route density
  const cityMap = new Map<string, { tripCount: number; placeCount: number }>()

  const ensureCity = (raw: string | null | undefined) => {
    const city = normalizeCity(raw)
    if (!city) return null
    let entry = cityMap.get(city)
    if (!entry) {
      entry = { tripCount: 0, placeCount: 0 }
      cityMap.set(city, entry)
    }
    return entry
  }

  for (const t of trips) {
    const entry = ensureCity(t.destination)
    if (entry) entry.tripCount += 1
  }
  for (const p of places) {
    const entry = ensureCity(p.city)
    if (entry) entry.placeCount += 1
  }

  const revisitedCities: RevisitedCityMetric[] = []
  let totalCityFootprints = 0

  for (const [city, counts] of cityMap.entries()) {
    const count = counts.tripCount + counts.placeCount
    totalCityFootprints += count
    if (count >= 2) {
      revisitedCities.push({
        city,
        count,
        tripCount: counts.tripCount,
        placeCount: counts.placeCount,
      })
    }
  }

  revisitedCities.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    return a.city.localeCompare(b.city, 'zh-CN')
  })

  const uniqueCitiesCount = cityMap.size
  const revisitedCitiesCount = revisitedCities.length
  const revisitRate =
    uniqueCitiesCount > 0
      ? Math.round((revisitedCitiesCount / uniqueCitiesCount) * 100)
      : 0
  const topRevisitedCity = revisitedCities[0]
    ? { city: revisitedCities[0].city, count: revisitedCities[0].count }
    : null
  const avgFootprintsPerCity =
    uniqueCitiesCount > 0
      ? Math.round((totalCityFootprints / uniqueCitiesCount) * 10) / 10
      : 0

  // 3. Execution & journal readiness
  const totalTrips = trips.length
  const completedCount = trips.filter((t) => t.status === 'completed').length
  const planningTripsCount = Math.max(0, totalTrips - completedCount)
  const completionRate =
    stats.totalTrips > 0
      ? Math.round((stats.completedTrips / stats.totalTrips) * 100)
      : totalTrips > 0
        ? Math.round((completedCount / totalTrips) * 100)
        : 0

  const journalLinkedCount = trips.filter(
    (t) => t.journal_id !== null && t.journal_id !== undefined,
  ).length
  const journalLinkedRate =
    totalTrips > 0 ? Math.round((journalLinkedCount / totalTrips) * 100) : 0

  return {
    monthlyDistribution,
    peakMonth,
    revisitDensity: {
      revisitedCities,
      revisitedCitiesCount,
      revisitRate,
      topRevisitedCity,
      avgFootprintsPerCity,
    },
    execution: {
      completionRate,
      planningTripsCount,
      journalLinkedCount,
      journalLinkedRate,
    },
  }
}

export function formatFootprintV7Digest(
  insights: TravelFootprintV7Insights,
): string {
  const parts: string[] = []
  if (insights.peakMonth) {
    parts.push(
      `高频月份：${insights.peakMonth.label}（${insights.peakMonth.total} 次）`,
    )
  }
  parts.push(
    `重访率：${insights.revisitDensity.revisitRate}%（${insights.revisitDensity.revisitedCitiesCount} 城）`,
  )
  parts.push(`游记关联：${insights.execution.journalLinkedRate}%`)
  return parts.join(' · ')
}
