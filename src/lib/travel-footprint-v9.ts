import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildTravelFootprintV8Insights,
  type TravelFootprintV8Insights,
} from './travel-footprint-v8.ts'

export interface YearlyFootprintRow {
  year: number
  tripCount: number
  placeCount: number
  total: number
  totalTripDays: number
  totalPhotos: number
  distinctCities: number
}

export interface YearOverYearDelta {
  previousYear: number
  currentYear: number
  tripDelta: number
  placeDelta: number
  totalDelta: number
  photoDelta: number
  trend: 'up' | 'down' | 'flat'
}

export interface YearOverYearFootprint {
  years: YearlyFootprintRow[]
  latestDelta: YearOverYearDelta | null
}

export interface CityDensityCluster {
  city: string
  tripCount: number
  placeCount: number
  total: number
  totalPhotos: number
  sharePercent: number
  heatLevel: 0 | 1 | 2 | 3 | 4
}

export interface CityHeatmapSummary {
  cityCount: number
  topCluster: CityDensityCluster | null
  clusters: CityDensityCluster[]
}

export interface TripExecutionSummary {
  totalTrips: number
  completedTrips: number
  planningTrips: number
  completionRatePercent: number
  totalItineraryItems: number
  totalChecklistItems: number
  completedChecklistItems: number
  checklistCompletionPercent: number
  journalLinkedTrips: number
}

export interface TravelFootprintV9Report {
  v8: TravelFootprintV8Insights
  yearly: YearOverYearFootprint
  cityHeatmap: CityHeatmapSummary
  execution: TripExecutionSummary
}

function extractYearNumber(dateStr: string): number | null {
  if (typeof dateStr !== 'string') return null
  const m = /^(\d{4})-\d{2}/.exec(dateStr.trim())
  if (!m?.[1]) return null
  const num = Number(m[1])
  return Number.isFinite(num) && num >= 1900 && num <= 2100 ? num : null
}

function parseUtcDayMs(dateStr: string): number | null {
  if (typeof dateStr !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const ms = Date.UTC(year, month - 1, day)
  const d = new Date(ms)
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

function normalizeCityName(raw: string | null | undefined): string {
  return typeof raw === 'string' ? raw.trim() : ''
}

function safePhotoCount(raw: number | null | undefined): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.max(0, Math.floor(raw))
    : 0
}

export function buildTravelFootprintV9Report(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  stats?: TravelFootprintStats,
): TravelFootprintV9Report {
  const v8 = buildTravelFootprintV8Insights(trips, places, stats)

  // 1. Yearly comparison
  const yearMap = new Map<
    number,
    {
      tripCount: number
      placeCount: number
      totalTripDays: number
      totalPhotos: number
      cities: Set<string>
    }
  >()

  const getOrCreateYear = (year: number) => {
    let entry = yearMap.get(year)
    if (!entry) {
      entry = {
        tripCount: 0,
        placeCount: 0,
        totalTripDays: 0,
        totalPhotos: 0,
        cities: new Set<string>(),
      }
      yearMap.set(year, entry)
    }
    return entry
  }

  for (const t of trips) {
    const year = extractYearNumber(t.start_date)
    if (year === null) continue
    const entry = getOrCreateYear(year)
    entry.tripCount += 1

    const startMs = parseUtcDayMs(t.start_date)
    const endMs = parseUtcDayMs(t.end_date)
    if (startMs !== null && endMs !== null && endMs >= startMs) {
      entry.totalTripDays += Math.round((endMs - startMs) / 86_400_000) + 1
    }

    const city = normalizeCityName(t.destination)
    if (city) entry.cities.add(city)
  }

  for (const p of places) {
    const year = extractYearNumber(p.visited_on)
    if (year === null) continue
    const entry = getOrCreateYear(year)
    entry.placeCount += 1
    entry.totalPhotos += safePhotoCount(p.photo_count)

    const city = normalizeCityName(p.city)
    if (city) entry.cities.add(city)
  }

  const years: YearlyFootprintRow[] = [...yearMap.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, data]) => ({
      year,
      tripCount: data.tripCount,
      placeCount: data.placeCount,
      total: data.tripCount + data.placeCount,
      totalTripDays: data.totalTripDays,
      totalPhotos: data.totalPhotos,
      distinctCities: data.cities.size,
    }))

  let latestDelta: YearOverYearDelta | null = null
  if (years.length >= 2) {
    const prev = years[years.length - 2]!
    const curr = years[years.length - 1]!
    const totalDelta = curr.total - prev.total
    latestDelta = {
      previousYear: prev.year,
      currentYear: curr.year,
      tripDelta: curr.tripCount - prev.tripCount,
      placeDelta: curr.placeCount - prev.placeCount,
      totalDelta,
      photoDelta: curr.totalPhotos - prev.totalPhotos,
      trend: totalDelta > 0 ? 'up' : totalDelta < 0 ? 'down' : 'flat',
    }
  }

  // 2. City density & heatmap clustering
  const cityMap = new Map<
    string,
    { tripCount: number; placeCount: number; totalPhotos: number }
  >()

  const getOrCreateCity = (city: string) => {
    let entry = cityMap.get(city)
    if (!entry) {
      entry = { tripCount: 0, placeCount: 0, totalPhotos: 0 }
      cityMap.set(city, entry)
    }
    return entry
  }

  for (const t of trips) {
    const city = normalizeCityName(t.destination)
    if (!city) continue
    getOrCreateCity(city).tripCount += 1
  }

  for (const p of places) {
    const city = normalizeCityName(p.city)
    if (!city) continue
    const entry = getOrCreateCity(city)
    entry.placeCount += 1
    entry.totalPhotos += safePhotoCount(p.photo_count)
  }

  let totalCityFootprints = 0
  let maxCityTotal = 0
  for (const entry of cityMap.values()) {
    const total = entry.tripCount + entry.placeCount
    totalCityFootprints += total
    if (total > maxCityTotal) maxCityTotal = total
  }

  const clusters: CityDensityCluster[] = [...cityMap.entries()]
    .map(([city, entry]) => {
      const total = entry.tripCount + entry.placeCount
      const sharePercent =
        totalCityFootprints > 0
          ? Math.round((total / totalCityFootprints) * 100)
          : 0

      let heatLevel: 0 | 1 | 2 | 3 | 4 = 0
      if (total > 0 && maxCityTotal > 0) {
        const ratio = total / maxCityTotal
        if (ratio >= 0.85) heatLevel = 4
        else if (ratio >= 0.6) heatLevel = 3
        else if (ratio >= 0.3) heatLevel = 2
        else heatLevel = 1
      }

      return {
        city,
        tripCount: entry.tripCount,
        placeCount: entry.placeCount,
        total,
        totalPhotos: entry.totalPhotos,
        sharePercent,
        heatLevel,
      }
    })
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total
      if (b.totalPhotos !== a.totalPhotos) return b.totalPhotos - a.totalPhotos
      return a.city.localeCompare(b.city, 'zh-Hans-CN')
    })

  // 3. Trip execution & checklist readiness
  let completedTrips = 0
  let planningTrips = 0
  let totalItineraryItems = 0
  let totalChecklistItems = 0
  let completedChecklistItems = 0
  let journalLinkedTrips = 0

  for (const t of trips) {
    if (t.status === 'completed') completedTrips += 1
    else if (t.status === 'planning') planningTrips += 1

    if (Array.isArray(t.itinerary)) {
      totalItineraryItems += t.itinerary.length
    }
    if (Array.isArray(t.checklist)) {
      totalChecklistItems += t.checklist.length
      for (const item of t.checklist) {
        if (item && item.done) completedChecklistItems += 1
      }
    }
    if (typeof t.journal_id === 'number' && Number.isFinite(t.journal_id)) {
      journalLinkedTrips += 1
    }
  }

  const totalTrips = trips.length
  const completionRatePercent =
    totalTrips > 0 ? Math.round((completedTrips / totalTrips) * 100) : 0
  const checklistCompletionPercent =
    totalChecklistItems > 0
      ? Math.round((completedChecklistItems / totalChecklistItems) * 100)
      : 0

  return {
    v8,
    yearly: {
      years,
      latestDelta,
    },
    cityHeatmap: {
      cityCount: clusters.length,
      topCluster: clusters[0] ?? null,
      clusters,
    },
    execution: {
      totalTrips,
      completedTrips,
      planningTrips,
      completionRatePercent,
      totalItineraryItems,
      totalChecklistItems,
      completedChecklistItems,
      checklistCompletionPercent,
      journalLinkedTrips,
    },
  }
}

export function formatFootprintV9Digest(
  report: TravelFootprintV9Report,
): string {
  const parts: string[] = []
  parts.push(`覆盖 ${report.cityHeatmap.cityCount} 座城市`)
  if (report.cityHeatmap.topCluster) {
    parts.push(
      `最热目的地：${report.cityHeatmap.topCluster.city}（${report.cityHeatmap.topCluster.total} 次）`,
    )
  }
  if (report.execution.totalTrips > 0) {
    parts.push(`行程完成率：${report.execution.completionRatePercent}%`)
  }
  if (report.yearly.latestDelta) {
    const d = report.yearly.latestDelta
    const sign = d.totalDelta > 0 ? '+' : ''
    parts.push(`${d.currentYear} 较 ${d.previousYear}：${sign}${d.totalDelta} 次`)
  }
  return parts.join(' · ')
}

export function exportFootprintV9Markdown(
  report: TravelFootprintV9Report,
): string {
  const lines: string[] = [
    '# 旅行足迹报告（九期）',
    '',
    `- 覆盖城市：${report.cityHeatmap.cityCount} 座`,
    `- 行程总数：${report.execution.totalTrips}（已完成 ${report.execution.completedTrips}，规划中 ${report.execution.planningTrips}，完成率 ${report.execution.completionRatePercent}%）`,
    `- 共同足迹均衡度：${report.v8.companion.balanceScore}%`,
  ]

  if (report.cityHeatmap.topCluster) {
    lines.push(
      `- 最热目的地：${report.cityHeatmap.topCluster.city}（${report.cityHeatmap.topCluster.total} 次，占比 ${report.cityHeatmap.topCluster.sharePercent}%）`,
    )
  }

  if (report.yearly.years.length > 0) {
    lines.push('', '## 年度足迹', '')
    for (const y of report.yearly.years) {
      lines.push(
        `- ${y.year} 年：${y.tripCount} 次行程，${y.placeCount} 个地点，${y.totalTripDays} 天，${y.totalPhotos} 张照片`,
      )
    }
  }

  return lines.join('\n')
}
