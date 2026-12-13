import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildTravelFootprintV12Report,
  type TravelFootprintV12Report,
} from './travel-footprint-v12.ts'

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export interface SeasonalBreakdown {
  season: SeasonKey
  label: string
  tripCount: number
  placeCount: number
  photoCount: number
  provinces: string[]
  cities: string[]
}

export interface TimelineCluster {
  id: string
  startDate: string
  endDate: string
  tripCount: number
  placeCount: number
  provinces: string[]
  cities: string[]
  densityScore: number
}

export interface TravelFootprintV13Report {
  v12: TravelFootprintV12Report
  seasonalBreakdown: SeasonalBreakdown[]
  timelineClusters: TimelineCluster[]
  favoriteSeason: SeasonKey | null
  clusterCount: number
}

const SEASON_LABELS: Record<SeasonKey, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
}

const SEASON_ORDER: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter']

function getSeasonFromDate(dateStr: string | null | undefined): SeasonKey | null {
  if (!dateStr || dateStr.length < 7) return null
  const match = /^\d{4}-(\d{2})/.exec(dateStr)
  if (!match) return null
  const month = Number(match[1])
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  if (month >= 9 && month <= 11) return 'autumn'
  if (month === 12 || month === 1 || month === 2) return 'winter'
  return null
}

function parseIsoDayMs(dateStr: string | null | undefined): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return null
  const ms = Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(ms) ? null : ms
}

export function buildSeasonalBreakdown(
  trips: Trip[],
  places: PlaceSummary[],
): SeasonalBreakdown[] {
  const map = new Map<
    SeasonKey,
    {
      tripCount: number
      placeCount: number
      photoCount: number
      provinces: Set<string>
      cities: Set<string>
    }
  >()

  for (const key of SEASON_ORDER) {
    map.set(key, {
      tripCount: 0,
      placeCount: 0,
      photoCount: 0,
      provinces: new Set(),
      cities: new Set(),
    })
  }

  for (const trip of trips) {
    const season = getSeasonFromDate(trip.start_date)
    if (!season) continue
    const bucket = map.get(season)!
    const t = trip as Trip & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    bucket.tripCount += 1
    bucket.photoCount += Array.isArray(t.photos) ? t.photos.length : (t.photo_count ?? 0)
    if (t.province) bucket.provinces.add(t.province)
    if (t.city) bucket.cities.add(t.city)
  }

  for (const place of places) {
    const season = getSeasonFromDate(place.visited_on)
    if (!season) continue
    const bucket = map.get(season)!
    const p = place as PlaceSummary & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    bucket.placeCount += 1
    bucket.photoCount += Array.isArray(p.photos) ? p.photos.length : (p.photo_count ?? 0)
    if (p.province) bucket.provinces.add(p.province)
    if (p.city) bucket.cities.add(p.city)
  }

  return SEASON_ORDER.map((season) => {
    const b = map.get(season)!
    return {
      season,
      label: SEASON_LABELS[season],
      tripCount: b.tripCount,
      placeCount: b.placeCount,
      photoCount: b.photoCount,
      provinces: [...b.provinces].sort(),
      cities: [...b.cities].sort(),
    }
  })
}

export function buildTimelineClusters(
  trips: Trip[],
  places: PlaceSummary[],
  gapDays = 14,
): TimelineCluster[] {
  interface EventItem {
    kind: 'trip' | 'place'
    startDate: string
    endDate: string
    startMs: number
    endMs: number
    province?: string
    city?: string
  }

  const events: EventItem[] = []

  for (const trip of trips) {
    const startMs = parseIsoDayMs(trip.start_date)
    if (startMs === null) continue
    const endDate = trip.end_date && parseIsoDayMs(trip.end_date) !== null
      ? trip.end_date.slice(0, 10)
      : trip.start_date!.slice(0, 10)
    const endMs = parseIsoDayMs(endDate) ?? startMs
    const t = trip as Trip & { province?: string; city?: string }
    events.push({
      kind: 'trip',
      startDate: trip.start_date!.slice(0, 10),
      endDate: endMs >= startMs ? endDate : trip.start_date!.slice(0, 10),
      startMs,
      endMs: Math.max(startMs, endMs),
      province: t.province,
      city: t.city,
    })
  }

  for (const place of places) {
    const ms = parseIsoDayMs(place.visited_on)
    if (ms === null) continue
    const d = place.visited_on!.slice(0, 10)
    const p = place as PlaceSummary & { province?: string; city?: string }
    events.push({
      kind: 'place',
      startDate: d,
      endDate: d,
      startMs: ms,
      endMs: ms,
      province: p.province,
      city: p.city,
    })
  }

  if (events.length === 0) return []

  events.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)

  const maxGapMs = Math.max(0, gapDays) * 86_400_000
  const clusters: TimelineCluster[] = []

  let current = {
    startDate: events[0].startDate,
    endDate: events[0].endDate,
    endMs: events[0].endMs,
    tripCount: events[0].kind === 'trip' ? 1 : 0,
    placeCount: events[0].kind === 'place' ? 1 : 0,
    provinces: new Set<string>(events[0].province ? [events[0].province] : []),
    cities: new Set<string>(events[0].city ? [events[0].city] : []),
  }

  const flush = (index: number) => {
    const spanDays = Math.max(
      1,
      Math.round((parseIsoDayMs(current.endDate)! - parseIsoDayMs(current.startDate)!) / 86_400_000) + 1,
    )
    const activity = current.tripCount * 2 + current.placeCount
    clusters.push({
      id: `cluster-${index}`,
      startDate: current.startDate,
      endDate: current.endDate,
      tripCount: current.tripCount,
      placeCount: current.placeCount,
      provinces: [...current.provinces].sort(),
      cities: [...current.cities].sort(),
      densityScore: Number((activity / spanDays).toFixed(2)),
    })
  }

  for (let i = 1; i < events.length; i++) {
    const ev = events[i]
    if (ev.startMs - current.endMs <= maxGapMs) {
      if (ev.endMs > current.endMs) {
        current.endMs = ev.endMs
        current.endDate = ev.endDate
      }
      if (ev.kind === 'trip') current.tripCount += 1
      else current.placeCount += 1
      if (ev.province) current.provinces.add(ev.province)
      if (ev.city) current.cities.add(ev.city)
    } else {
      flush(clusters.length + 1)
      current = {
        startDate: ev.startDate,
        endDate: ev.endDate,
        endMs: ev.endMs,
        tripCount: ev.kind === 'trip' ? 1 : 0,
        placeCount: ev.kind === 'place' ? 1 : 0,
        provinces: new Set<string>(ev.province ? [ev.province] : []),
        cities: new Set<string>(ev.city ? [ev.city] : []),
      }
    }
  }
  flush(clusters.length + 1)

  return clusters
}

export function formatTravelFootprintV13Summary(
  report: TravelFootprintV13Report,
): string {
  const parts: string[] = []
  const fav = report.favoriteSeason ? SEASON_LABELS[report.favoriteSeason] : '暂无'
  parts.push(`共 ${report.clusterCount} 个出行时段`)
  parts.push(`最常出行季节：${fav}`)
  if (report.v12.mostActiveMonth) {
    parts.push(`最活跃月份：${report.v12.mostActiveMonth}`)
  }
  parts.push(`已解锁里程碑：${report.v12.achievedMilestoneCount} 项`)
  return parts.join(' · ')
}

export function buildTravelFootprintV13Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
  options: { gapDays?: number } = {},
): TravelFootprintV13Report {
  const v12 = buildTravelFootprintV12Report(trips, places, stats)
  const seasonalBreakdown = buildSeasonalBreakdown(trips, places)
  const timelineClusters = buildTimelineClusters(trips, places, options.gapDays ?? 14)

  let favoriteSeason: SeasonKey | null = null
  let bestScore = 0
  for (const item of seasonalBreakdown) {
    const score = item.tripCount * 2 + item.placeCount
    if (score > bestScore) {
      bestScore = score
      favoriteSeason = item.season
    }
  }

  return {
    v12,
    seasonalBreakdown,
    timelineClusters,
    favoriteSeason,
    clusterCount: timelineClusters.length,
  }
}
