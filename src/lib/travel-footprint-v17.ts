import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildDurationBuckets,
  buildFootprintDensityMetrics,
  buildTravelFootprintV16Report,
  detectTripContinuity,
  type DurationBucketKey,
  type DurationBucketSummary,
  type FootprintDensityMetrics,
  type TravelFootprintV16Report,
  type TripContinuityReport,
  type TripGapRecord,
} from './travel-footprint-v16.ts'

export {
  buildDurationBuckets,
  buildFootprintDensityMetrics,
  buildTravelFootprintV16Report,
  detectTripContinuity,
  type DurationBucketKey,
  type DurationBucketSummary,
  type FootprintDensityMetrics,
  type TravelFootprintV16Report,
  type TripContinuityReport,
  type TripGapRecord,
}

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'
export type HeatmapIntensity = 'none' | 'low' | 'medium' | 'high'

export interface SeasonalFootprintCell {
  season: SeasonKey
  label: string
  monthsLabel: string
  tripCount: number
  placeCount: number
  totalDays: number
  photoCount: number
  percentage: number
  intensity: HeatmapIntensity
}

export interface SeasonalFootprintHeatmap {
  cells: SeasonalFootprintCell[]
  peakSeason: SeasonKey | null
  activeSeasonsCount: number
}

export interface RouteLegPair {
  fromTripId: number | string
  toTripId: number | string
  gapDays: number
}

export interface RouteLegCluster {
  fromCity: string
  toCity: string
  legCount: number
  avgGapDays: number
  pairs: RouteLegPair[]
}

export interface V17MilestoneBadge {
  id: string
  name: string
  description: string
  unlocked: boolean
  progress: number
}

export interface TravelFootprintV17Report {
  v16: TravelFootprintV16Report
  seasonalHeatmap: SeasonalFootprintHeatmap
  routeLegs: RouteLegCluster[]
  milestones: V17MilestoneBadge[]
}

const MS_PER_DAY = 86_400_000

const SEASON_META: Array<{ key: SeasonKey; label: string; monthsLabel: string }> = [
  { key: 'spring', label: '春季', monthsLabel: '3-5月' },
  { key: 'summer', label: '夏季', monthsLabel: '6-8月' },
  { key: 'autumn', label: '秋季', monthsLabel: '9-11月' },
  { key: 'winter', label: '冬季', monthsLabel: '12-2月' },
]

function parseIsoDateParts(
  dateStr: string | null | undefined,
): { ms: number; month: number } | null {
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
  return { ms, month }
}

function getSeasonFromMonth(month: number): SeasonKey {
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  if (month >= 9 && month <= 11) return 'autumn'
  return 'winter'
}

function getTripDurationDays(trip: Trip): number {
  const start = parseIsoDateParts(trip.start_date)
  if (!start) return 1
  const end = parseIsoDateParts(trip.end_date)
  if (!end || end.ms < start.ms) return 1
  return Math.floor((end.ms - start.ms) / MS_PER_DAY) + 1
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function resolveIntensity(tripCount: number, maxTripCount: number): HeatmapIntensity {
  if (tripCount <= 0 || maxTripCount <= 0) return 'none'
  const ratio = tripCount / maxTripCount
  if (ratio >= 0.75) return 'high'
  if (ratio >= 0.4) return 'medium'
  return 'low'
}

export function buildSeasonalFootprintHeatmap(
  trips: Trip[],
  places: PlaceSummary[],
): SeasonalFootprintHeatmap {
  const acc: Record<
    SeasonKey,
    { tripCount: number; placeCount: number; totalDays: number; photoCount: number }
  > = {
    spring: { tripCount: 0, placeCount: 0, totalDays: 0, photoCount: 0 },
    summer: { tripCount: 0, placeCount: 0, totalDays: 0, photoCount: 0 },
    autumn: { tripCount: 0, placeCount: 0, totalDays: 0, photoCount: 0 },
    winter: { tripCount: 0, placeCount: 0, totalDays: 0, photoCount: 0 },
  }

  let datedTripCount = 0
  for (const trip of trips) {
    const start = parseIsoDateParts(trip.start_date)
    if (!start) continue
    datedTripCount += 1
    const season = getSeasonFromMonth(start.month)
    acc[season].tripCount += 1
    acc[season].totalDays += getTripDurationDays(trip)
    const tripPhotos = (trip as { photos?: unknown[] }).photos
    acc[season].photoCount += Array.isArray(tripPhotos) ? tripPhotos.length : 0
  }

  for (const place of places) {
    const visited = parseIsoDateParts(place.visited_on)
    if (!visited) continue
    const season = getSeasonFromMonth(visited.month)
    acc[season].placeCount += 1
    const placePhotos = (place as { photos?: unknown[] }).photos
    acc[season].photoCount += Array.isArray(placePhotos) ? placePhotos.length : 0
  }

  const maxTripCount = Math.max(
    ...SEASON_META.map((m) => acc[m.key].tripCount),
    0,
  )

  const cells: SeasonalFootprintCell[] = SEASON_META.map((meta) => {
    const item = acc[meta.key]
    return {
      season: meta.key,
      label: meta.label,
      monthsLabel: meta.monthsLabel,
      tripCount: item.tripCount,
      placeCount: item.placeCount,
      totalDays: item.totalDays,
      photoCount: item.photoCount,
      percentage:
        datedTripCount > 0 ? roundTo((item.tripCount / datedTripCount) * 100, 1) : 0,
      intensity: resolveIntensity(item.tripCount, maxTripCount),
    }
  })

  let peakSeason: SeasonKey | null = null
  let bestTrips = 0
  let bestDays = -1
  for (const cell of cells) {
    if (
      cell.tripCount > bestTrips ||
      (cell.tripCount > 0 && cell.tripCount === bestTrips && cell.totalDays > bestDays)
    ) {
      bestTrips = cell.tripCount
      bestDays = cell.totalDays
      peakSeason = cell.season
    }
  }

  const activeSeasonsCount = cells.filter((c) => c.tripCount > 0).length

  return {
    cells,
    peakSeason,
    activeSeasonsCount,
  }
}

export function buildRouteLegClusters(trips: Trip[]): RouteLegCluster[] {
  const dated = trips
    .map((trip) => {
      const start = parseIsoDateParts(trip.start_date)
      if (!start) return null
      const end = parseIsoDateParts(trip.end_date)
      const endMs = end && end.ms >= start.ms ? end.ms : start.ms
      const city = ((trip as { city?: string }).city ?? '').trim()
      return {
        id: trip.id,
        city,
        startMs: start.ms,
        endMs,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.startMs - b.startMs || String(a.id).localeCompare(String(b.id)))

  const map = new Map<
    string,
    { fromCity: string; toCity: string; pairs: RouteLegPair[] }
  >()

  for (let i = 1; i < dated.length; i += 1) {
    const prev = dated[i - 1]
    const curr = dated[i]
    if (!prev.city || !curr.city || prev.city === curr.city) continue

    const key = `${prev.city}=>${curr.city}`
    const gapDays = Math.floor((curr.startMs - prev.endMs) / MS_PER_DAY) - 1
    const existing = map.get(key)
    const pair: RouteLegPair = {
      fromTripId: prev.id,
      toTripId: curr.id,
      gapDays,
    }
    if (existing) {
      existing.pairs.push(pair)
    } else {
      map.set(key, {
        fromCity: prev.city,
        toCity: curr.city,
        pairs: [pair],
      })
    }
  }

  return Array.from(map.values())
    .map((entry) => {
      const totalGap = entry.pairs.reduce((sum, p) => sum + p.gapDays, 0)
      return {
        fromCity: entry.fromCity,
        toCity: entry.toCity,
        legCount: entry.pairs.length,
        avgGapDays: roundTo(totalGap / entry.pairs.length, 1),
        pairs: entry.pairs,
      }
    })
    .sort(
      (a, b) =>
        b.legCount - a.legCount ||
        a.fromCity.localeCompare(b.fromCity) ||
        a.toCity.localeCompare(b.toCity),
    )
}

export function evaluateV17Milestones(
  v16: TravelFootprintV16Report,
  seasonalHeatmap: SeasonalFootprintHeatmap,
  routeLegs: RouteLegCluster[],
  stats: TravelFootprintStats,
): V17MilestoneBadge[] {
  const totalTrips = stats.totalTrips
  const avgDays = v16.density.avgDaysPerTrip
  const provinceRate = v16.density.provinceCoverageRate

  return [
    {
      id: 'all-seasons-traveler',
      name: '四季旅人',
      description: '在春、夏、秋、冬四个季节均有出行记录',
      unlocked: seasonalHeatmap.activeSeasonsCount >= 4,
      progress: roundTo(Math.min(1, seasonalHeatmap.activeSeasonsCount / 4), 2),
    },
    {
      id: 'cross-city-explorer',
      name: '双城穿梭',
      description: '累计完成至少 3 条不同城市间的跨城路线',
      unlocked: routeLegs.length >= 3,
      progress: roundTo(Math.min(1, routeLegs.length / 3), 2),
    },
    {
      id: 'deep-immersion',
      name: '深度漫游',
      description: '累计至少 3 次行程且平均每次停留不少于 4 天',
      unlocked: totalTrips >= 3 && avgDays >= 4,
      progress: roundTo(
        Math.min(1, (Math.min(totalTrips / 3, 1) + Math.min(avgDays / 4, 1)) / 2),
        2,
      ),
    },
    {
      id: 'province-pioneer',
      name: '山河半壁',
      description: '全国省级行政区覆盖率达到 50%',
      unlocked: provinceRate >= 0.5,
      progress: roundTo(Math.min(1, provinceRate / 0.5), 2),
    },
  ]
}

export function buildTravelFootprintV17Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV17Report {
  const v16 = buildTravelFootprintV16Report(trips, places, stats)
  const seasonalHeatmap = buildSeasonalFootprintHeatmap(trips, places)
  const routeLegs = buildRouteLegClusters(trips)
  const milestones = evaluateV17Milestones(v16, seasonalHeatmap, routeLegs, stats)

  return {
    v16,
    seasonalHeatmap,
    routeLegs,
    milestones,
  }
}

export function formatTravelFootprintV17Summary(
  report: TravelFootprintV17Report,
): string {
  const peakCell = report.seasonalHeatmap.cells.find(
    (c) => c.season === report.seasonalHeatmap.peakSeason,
  )
  const unlockedCount = report.milestones.filter((m) => m.unlocked).length
  const parts = [
    `已解锁 ${unlockedCount}/${report.milestones.length} 项进阶里程碑`,
    `跨城路线 ${report.routeLegs.length} 条`,
  ]
  if (peakCell) {
    parts.push(`最爱在${peakCell.label}出发（${peakCell.tripCount} 次）`)
  }
  return parts.join('，') + '。'
}

export function exportTravelFootprintV17Markdown(
  report: TravelFootprintV17Report,
): string {
  const lines: string[] = [
    '# 旅行足迹报告 (v17)',
    '',
    formatTravelFootprintV17Summary(report),
    '',
    '## 季节热力分布',
  ]

  for (const cell of report.seasonalHeatmap.cells) {
    lines.push(
      `- **${cell.label}（${cell.monthsLabel}）**：${cell.tripCount} 次行程（${cell.percentage}%），${cell.totalDays} 天，${cell.placeCount} 个地点 [${cell.intensity}]`,
    )
  }

  lines.push('', '## 跨城路线聚类')
  if (report.routeLegs.length === 0) {
    lines.push('- 暂无跨城路线记录')
  } else {
    for (const leg of report.routeLegs) {
      lines.push(
        `- ${leg.fromCity} → ${leg.toCity}：${leg.legCount} 次（平均间隔 ${leg.avgGapDays} 天）`,
      )
    }
  }

  lines.push('', '## 进阶里程碑')
  for (const badge of report.milestones) {
    const status = badge.unlocked ? '已解锁' : `进行中 ${Math.round(badge.progress * 100)}%`
    lines.push(`- **${badge.name}**（${status}）：${badge.description}`)
  }

  return lines.join('\n')
}
