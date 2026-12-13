import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildCityFootprintRanking,
  buildProvinceCoverage,
  buildTravelFootprintV15Report,
  buildYearlyTravelTimeline,
  evaluateFootprintBadges,
  type CityFootprintItem,
  type FootprintBadge,
  type ProvinceCoverageItem,
  type TravelFootprintV14Report,
  type TravelFootprintV15Report,
  type YearlyTravelSummary,
} from './travel-footprint-v15.ts'

export {
  buildCityFootprintRanking,
  buildProvinceCoverage,
  buildTravelFootprintV15Report,
  buildYearlyTravelTimeline,
  evaluateFootprintBadges,
  type CityFootprintItem,
  type FootprintBadge,
  type ProvinceCoverageItem,
  type TravelFootprintV14Report,
  type TravelFootprintV15Report,
  type YearlyTravelSummary,
}

export type DurationBucketKey = 'short' | 'medium' | 'long'

export interface DurationBucketSummary {
  key: DurationBucketKey
  label: string
  tripCount: number
  totalDays: number
  percentage: number
}

export interface FootprintDensityMetrics {
  provinceCoverageRate: number
  avgPlacesPerTrip: number
  avgPhotosPerTrip: number
  avgDaysPerTrip: number
  multiVisitCitiesCount: number
}

export interface TripGapRecord {
  fromTripId: number | string
  fromTitle: string
  toTripId: number | string
  toTitle: string
  gapDays: number
}

export interface TripContinuityReport {
  analyzedTripCount: number
  overlappingCount: number
  longestGapDays: number
  averageGapDays: number
  longestGapPair: TripGapRecord | null
  gaps: TripGapRecord[]
}

export interface TravelFootprintV16Report {
  v15: TravelFootprintV15Report
  durationBuckets: DurationBucketSummary[]
  density: FootprintDensityMetrics
  continuity: TripContinuityReport
}

const MS_PER_DAY = 86_400_000
const CHINA_PROVINCE_TOTAL = 34

function parseIsoDateMs(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

function getTripDurationDays(trip: Trip): number {
  const startMs = parseIsoDateMs(trip.start_date)
  if (startMs === null) return 1
  const endMs = parseIsoDateMs(trip.end_date)
  if (endMs === null || endMs < startMs) return 1
  return Math.floor((endMs - startMs) / MS_PER_DAY) + 1
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

export function buildDurationBuckets(trips: Trip[]): DurationBucketSummary[] {
  const buckets: Record<
    DurationBucketKey,
    { label: string; tripCount: number; totalDays: number }
  > = {
    short: { label: '1-2天', tripCount: 0, totalDays: 0 },
    medium: { label: '3-5天', tripCount: 0, totalDays: 0 },
    long: { label: '6天及以上', tripCount: 0, totalDays: 0 },
  }

  for (const trip of trips) {
    const days = getTripDurationDays(trip)
    const key: DurationBucketKey =
      days <= 2 ? 'short' : days <= 5 ? 'medium' : 'long'
    buckets[key].tripCount += 1
    buckets[key].totalDays += days
  }

  const totalTrips = trips.length
  return (['short', 'medium', 'long'] as DurationBucketKey[]).map((key) => {
    const b = buckets[key]
    return {
      key,
      label: b.label,
      tripCount: b.tripCount,
      totalDays: b.totalDays,
      percentage: totalTrips > 0 ? roundTo((b.tripCount / totalTrips) * 100, 1) : 0,
    }
  })
}

export function buildFootprintDensityMetrics(
  trips: Trip[],
  places: PlaceSummary[],
  v15: TravelFootprintV15Report,
  stats: TravelFootprintStats,
): FootprintDensityMetrics {
  const tripCount = trips.length
  const coveredProvinces = v15.v14.provinceCoverage.length
  const provinceCoverageRate = roundTo(
    Math.min(1, coveredProvinces / CHINA_PROVINCE_TOTAL),
    4,
  )

  const totalDaysFromTrips = trips.reduce(
    (sum, trip) => sum + getTripDurationDays(trip),
    0,
  )
  const effectiveDays =
    typeof stats.totalTripDays === 'number' && stats.totalTripDays > 0
      ? stats.totalTripDays
      : totalDaysFromTrips

  const allCities = buildCityFootprintRanking(trips, places)
  const multiVisitCitiesCount = allCities.filter((c) => c.tripCount >= 2).length

  return {
    provinceCoverageRate,
    avgPlacesPerTrip: tripCount > 0 ? roundTo(places.length / tripCount, 2) : 0,
    avgPhotosPerTrip:
      tripCount > 0 ? roundTo((stats.totalPhotos ?? 0) / tripCount, 2) : 0,
    avgDaysPerTrip: tripCount > 0 ? roundTo(effectiveDays / tripCount, 2) : 0,
    multiVisitCitiesCount,
  }
}

export function detectTripContinuity(trips: Trip[]): TripContinuityReport {
  const normalized = trips
    .map((trip) => {
      const startMs = parseIsoDateMs(trip.start_date)
      if (startMs === null) return null
      const rawEndMs = parseIsoDateMs(trip.end_date)
      const endMs = rawEndMs !== null && rawEndMs >= startMs ? rawEndMs : startMs
      return {
        id: trip.id,
        title: trip.title || `行程 #${trip.id}`,
        startMs,
        endMs,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)

  if (normalized.length <= 1) {
    return {
      analyzedTripCount: normalized.length,
      overlappingCount: 0,
      longestGapDays: 0,
      averageGapDays: 0,
      longestGapPair: null,
      gaps: [],
    }
  }

  const gaps: TripGapRecord[] = []
  let overlappingCount = 0
  let longestGapPair: TripGapRecord | null = null
  let totalNonNegativeGapDays = 0
  let nonNegativeCount = 0

  for (let i = 1; i < normalized.length; i += 1) {
    const prev = normalized[i - 1]
    const curr = normalized[i]
    const gapDays = Math.floor((curr.startMs - prev.endMs) / MS_PER_DAY)
    const record: TripGapRecord = {
      fromTripId: prev.id,
      fromTitle: prev.title,
      toTripId: curr.id,
      toTitle: curr.title,
      gapDays,
    }
    gaps.push(record)

    if (gapDays < 0) {
      overlappingCount += 1
    } else {
      totalNonNegativeGapDays += gapDays
      nonNegativeCount += 1
      if (!longestGapPair || gapDays > longestGapPair.gapDays) {
        longestGapPair = record
      }
    }
  }

  return {
    analyzedTripCount: normalized.length,
    overlappingCount,
    longestGapDays: longestGapPair ? longestGapPair.gapDays : 0,
    averageGapDays:
      nonNegativeCount > 0 ? roundTo(totalNonNegativeGapDays / nonNegativeCount, 1) : 0,
    longestGapPair,
    gaps,
  }
}

export function buildTravelFootprintV16Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV16Report {
  const v15 = buildTravelFootprintV15Report(trips, places, stats)
  const durationBuckets = buildDurationBuckets(trips)
  const density = buildFootprintDensityMetrics(trips, places, v15, stats)
  const continuity = detectTripContinuity(trips)

  return {
    v15,
    durationBuckets,
    density,
    continuity,
  }
}

export function formatTravelFootprintV16Summary(
  report: TravelFootprintV16Report,
): string {
  const coveragePct = roundTo(report.density.provinceCoverageRate * 100, 1)
  const parts = [
    `全国省级覆盖率 ${coveragePct}%（${report.v15.v14.provinceCoverage.length}/34）`,
    `重游城市 ${report.density.multiVisitCitiesCount} 座`,
    `平均每次旅行 ${report.density.avgDaysPerTrip} 天、${report.density.avgPlacesPerTrip} 个地点`,
  ]
  if (report.continuity.longestGapPair) {
    parts.push(`最长间隔 ${report.continuity.longestGapDays} 天`)
  }
  return parts.join('，') + '。'
}

export function exportTravelFootprintV16Markdown(
  report: TravelFootprintV16Report,
): string {
  const lines: string[] = [
    '# 旅行足迹报告 (v16)',
    '',
    formatTravelFootprintV16Summary(report),
    '',
    '## 停留时长分布',
  ]

  for (const bucket of report.durationBuckets) {
    lines.push(
      `- **${bucket.label}**：${bucket.tripCount} 次（${bucket.percentage}%），累计 ${bucket.totalDays} 天`,
    )
  }

  lines.push('', '## 行程连续性')
  if (report.continuity.analyzedTripCount <= 1) {
    lines.push('- 行程数量不足，暂无间隔统计')
  } else {
    lines.push(
      `- 已分析 ${report.continuity.analyzedTripCount} 次行程，平均间隔 ${report.continuity.averageGapDays} 天，重叠 ${report.continuity.overlappingCount} 次`,
    )
    if (report.continuity.longestGapPair) {
      const p = report.continuity.longestGapPair
      lines.push(
        `- 最长间隔：${p.fromTitle} → ${p.toTitle}（${p.gapDays} 天）`,
      )
    }
  }

  return lines.join('\n')
}
