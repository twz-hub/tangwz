import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildTravelFootprintV11Report,
  type TravelFootprintV11Report,
} from './travel-footprint-v11.ts'

export type HeatmapIntensity = 0 | 1 | 2 | 3 | 4

export interface MonthlyActivityCell {
  month: string // YYYY-MM
  tripCount: number
  placeCount: number
  photoCount: number
  intensity: HeatmapIntensity
}

export interface RegionClusterSummary {
  province: string
  cities: string[]
  cityCount: number
  tripCount: number
  placeCount: number
  photoCount: number
  firstVisitedOn: string | null
  lastVisitedOn: string | null
}

export interface TravelMilestone {
  id: string
  title: string
  description: string
  achieved: boolean
  achievedAt: string | null
}

export interface TravelFootprintV12Report {
  v11: TravelFootprintV11Report
  monthlyHeatmap: MonthlyActivityCell[]
  regionClusters: RegionClusterSummary[]
  milestones: TravelMilestone[]
  mostActiveMonth: string | null
  achievedMilestoneCount: number
}

function getMonthKey(dateStr: string | null | undefined): string | null {
  if (!dateStr || dateStr.length < 7) return null
  const prefix = dateStr.slice(0, 7)
  return /^\d{4}-\d{2}$/.test(prefix) ? prefix : null
}

function computeIntensity(score: number, maxScore: number): HeatmapIntensity {
  if (score <= 0 || maxScore <= 0) return 0
  const ratio = score / maxScore
  if (ratio >= 0.75) return 4
  if (ratio >= 0.5) return 3
  if (ratio >= 0.25) return 2
  return 1
}

export function buildMonthlyActivityHeatmap(
  trips: Trip[],
  places: PlaceSummary[],
): MonthlyActivityCell[] {
  const buckets = new Map<
    string,
    { tripCount: number; placeCount: number; photoCount: number }
  >()

  const ensureBucket = (month: string) => {
    let b = buckets.get(month)
    if (!b) {
      b = { tripCount: 0, placeCount: 0, photoCount: 0 }
      buckets.set(month, b)
    }
    return b
  }

  for (const trip of trips) {
    const month = getMonthKey(trip.start_date)
    if (!month) continue
    const b = ensureBucket(month)
    const t = trip as Trip & { photos?: unknown[]; photo_count?: number }
    b.tripCount += 1
    b.photoCount += Array.isArray(t.photos) ? t.photos.length : (t.photo_count ?? 0)
  }

  for (const place of places) {
    const month = getMonthKey(place.visited_on)
    if (!month) continue
    const b = ensureBucket(month)
    const p = place as PlaceSummary & { photos?: unknown[] }
    b.placeCount += 1
    b.photoCount += Array.isArray(p.photos) ? p.photos.length : (p.photo_count ?? 0)
  }

  let maxScore = 0
  for (const b of buckets.values()) {
    const score = b.tripCount * 2 + b.placeCount
    if (score > maxScore) maxScore = score
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, b]) => ({
      month,
      tripCount: b.tripCount,
      placeCount: b.placeCount,
      photoCount: b.photoCount,
      intensity: computeIntensity(b.tripCount * 2 + b.placeCount, maxScore),
    }))
}

export function buildRegionClusters(
  trips: Trip[],
  places: PlaceSummary[],
): RegionClusterSummary[] {
  const regions = new Map<
    string,
    {
      cities: Set<string>
      tripCount: number
      placeCount: number
      photoCount: number
      dates: string[]
    }
  >()

  const ensureRegion = (province: string) => {
    let r = regions.get(province)
    if (!r) {
      r = {
        cities: new Set(),
        tripCount: 0,
        placeCount: 0,
        photoCount: 0,
        dates: [],
      }
      regions.set(province, r)
    }
    return r
  }

  for (const trip of trips) {
    const t = trip as Trip & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    const province = t.province?.trim() || '未知地区'
    const r = ensureRegion(province)
    r.tripCount += 1
    r.photoCount += Array.isArray(t.photos) ? t.photos.length : (t.photo_count ?? 0)
    const city = t.city ?? t.destination
    if (city) r.cities.add(city)
    if (trip.start_date) r.dates.push(trip.start_date)
  }

  for (const place of places) {
    const p = place as PlaceSummary & { province?: string; photos?: unknown[] }
    const province = p.province?.trim() || '未知地区'
    const r = ensureRegion(province)
    r.placeCount += 1
    r.photoCount += Array.isArray(p.photos) ? p.photos.length : (p.photo_count ?? 0)
    if (place.city) r.cities.add(place.city)
    if (place.visited_on) r.dates.push(place.visited_on)
  }

  const result: RegionClusterSummary[] = []
  for (const [province, r] of regions.entries()) {
    const sortedDates = [...new Set(r.dates)].sort()
    const cities = [...r.cities].sort((a, b) => a.localeCompare(b))
    result.push({
      province,
      cities,
      cityCount: cities.length,
      tripCount: r.tripCount,
      placeCount: r.placeCount,
      photoCount: r.photoCount,
      firstVisitedOn: sortedDates[0] ?? null,
      lastVisitedOn: sortedDates[sortedDates.length - 1] ?? null,
    })
  }

  return result.sort(
    (a, b) =>
      b.tripCount + b.placeCount - (a.tripCount + a.placeCount) ||
      a.province.localeCompare(b.province),
  )
}

export function buildTravelMilestones(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
  repeatCityCount: number,
): TravelMilestone[] {
  const tripDates = trips
    .map((t) => t.start_date)
    .filter((d): d is string => Boolean(d))
    .sort()
  const placeDates = places
    .map((p) => p.visited_on)
    .filter((d): d is string => Boolean(d))
    .sort()

  const firstTripDate = tripDates[0] ?? null
  const fifthTripDate = tripDates[4] ?? null
  const tenthPlaceDate = placeDates[9] ?? null

  return [
    {
      id: 'first-trip',
      title: '初次启程',
      description: '完成第 1 次旅行记录',
      achieved: stats.totalTrips >= 1,
      achievedAt: stats.totalTrips >= 1 ? firstTripDate : null,
    },
    {
      id: 'five-trips',
      title: '五次同行',
      description: '累计完成 5 次旅行',
      achieved: stats.totalTrips >= 5,
      achievedAt: stats.totalTrips >= 5 ? fifthTripDate : null,
    },
    {
      id: 'ten-places',
      title: '十处足迹',
      description: '累计打卡 10 个地点',
      achieved: stats.totalPlaces >= 10,
      achievedAt: stats.totalPlaces >= 10 ? tenthPlaceDate : null,
    },
    {
      id: 'multi-province',
      title: '跨省漫游',
      description: '足迹跨越至少 2 个省份',
      achieved: buildRegionClusters(trips, places).length >= 2,
      achievedAt: null,
    },
    {
      id: 'repeat-city',
      title: '故地重游',
      description: '至少重访 1 座城市',
      achieved: repeatCityCount >= 1,
      achievedAt: null,
    },
    {
      id: 'hundred-photos',
      title: '百张记忆',
      description: '累计珍藏 100 张旅行照片',
      achieved: stats.totalPhotos >= 100,
      achievedAt: null,
    },
  ]
}

export function buildTravelFootprintV12Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV12Report {
  const v11 = buildTravelFootprintV11Report(trips, places, stats)
  const monthlyHeatmap = buildMonthlyActivityHeatmap(trips, places)
  const regionClusters = buildRegionClusters(trips, places)
  const milestones = buildTravelMilestones(trips, places, stats, v11.repeatCityCount)

  let mostActiveMonth: string | null = null
  let maxActivity = 0
  for (const cell of monthlyHeatmap) {
    const activity = cell.tripCount + cell.placeCount
    if (activity > maxActivity) {
      maxActivity = activity
      mostActiveMonth = cell.month
    }
  }

  return {
    v11,
    monthlyHeatmap,
    regionClusters,
    milestones,
    mostActiveMonth,
    achievedMilestoneCount: milestones.filter((m) => m.achieved).length,
  }
}
