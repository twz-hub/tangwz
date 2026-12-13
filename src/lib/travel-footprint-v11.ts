import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildTravelFootprintV10Report,
  type TravelFootprintV10Report,
} from './travel-footprint-v10.ts'

export type TravelSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export interface SeasonalFootprintBucket {
  season: TravelSeason
  label: string
  tripCount: number
  placeCount: number
  photoCount: number
  topCity: string | null
}

export interface CityRevisitCadence {
  city: string
  visitCount: number
  avgIntervalDays: number | null
  longestGapDays: number | null
  lastVisitedOn: string | null
}

export interface TravelFootprintV11Report {
  v10: TravelFootprintV10Report
  seasonalDistribution: SeasonalFootprintBucket[]
  revisitCadences: CityRevisitCadence[]
  peakSeason: TravelSeason | null
  repeatCityCount: number
}

const SEASON_LABELS: Record<TravelSeason, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
}

function getSeasonFromDate(dateStr: string | null | undefined): TravelSeason | null {
  if (!dateStr || dateStr.length < 7) return null
  const month = Number.parseInt(dateStr.slice(5, 7), 10)
  if (!Number.isFinite(month) || month < 1 || month > 12) return null
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  if (month >= 9 && month <= 11) return 'autumn'
  return 'winter'
}

function diffDays(a: string, b: string): number | null {
  const ta = Date.parse(a)
  const tb = Date.parse(b)
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null
  return Math.max(0, Math.round(Math.abs(tb - ta) / 86_400_000))
}

export function buildSeasonalFootprintDistribution(
  trips: Trip[],
  places: PlaceSummary[],
): SeasonalFootprintBucket[] {
  const seasons: TravelSeason[] = ['spring', 'summer', 'autumn', 'winter']
  const buckets = new Map<
    TravelSeason,
    {
      tripCount: number
      placeCount: number
      photoCount: number
      cityCounts: Map<string, number>
    }
  >()
  for (const s of seasons) {
    buckets.set(s, { tripCount: 0, placeCount: 0, photoCount: 0, cityCounts: new Map() })
  }

  for (const trip of trips) {
    const season = getSeasonFromDate(trip.start_date)
    if (!season) continue
    const b = buckets.get(season)!
    const t = trip as Trip & { city?: string; photos?: unknown[]; photo_count?: number }
    b.tripCount += 1
    b.photoCount += Array.isArray(t.photos) ? t.photos.length : (t.photo_count ?? 0)
    const city = t.city ?? t.destination
    if (city) {
      b.cityCounts.set(city, (b.cityCounts.get(city) ?? 0) + 1)
    }
  }

  for (const place of places) {
    const season = getSeasonFromDate(place.visited_on)
    if (!season) continue
    const b = buckets.get(season)!
    const p = place as PlaceSummary & { photos?: unknown[] }
    b.placeCount += 1
    b.photoCount += Array.isArray(p.photos) ? p.photos.length : (p.photo_count ?? 0)
    if (place.city) {
      b.cityCounts.set(place.city, (b.cityCounts.get(place.city) ?? 0) + 1)
    }
  }

  return seasons.map((season) => {
    const b = buckets.get(season)!
    let topCity: string | null = null
    let topCount = 0
    for (const [city, count] of b.cityCounts.entries()) {
      if (count > topCount || (count === topCount && topCity !== null && city < topCity)) {
        topCity = city
        topCount = count
      }
    }
    return {
      season,
      label: SEASON_LABELS[season],
      tripCount: b.tripCount,
      placeCount: b.placeCount,
      photoCount: b.photoCount,
      topCity,
    }
  })
}

export function buildCityRevisitCadences(
  trips: Trip[],
  places: PlaceSummary[],
): CityRevisitCadence[] {
  const cityDates = new Map<string, string[]>()

  for (const trip of trips) {
    const t = trip as Trip & { city?: string }
    const city = t.city ?? t.destination
    if (!city || !trip.start_date) continue
    const list = cityDates.get(city) ?? []
    list.push(trip.start_date)
    cityDates.set(city, list)
  }
  for (const place of places) {
    if (!place.city || !place.visited_on) continue
    const list = cityDates.get(place.city) ?? []
    list.push(place.visited_on)
    cityDates.set(place.city, list)
  }

  const result: CityRevisitCadence[] = []
  for (const [city, rawDates] of cityDates.entries()) {
    const dates = [...new Set(rawDates)].sort()
    const visitCount = dates.length
    const gaps: number[] = []
    for (let i = 1; i < dates.length; i += 1) {
      const gap = diffDays(dates[i - 1], dates[i])
      if (gap !== null) gaps.push(gap)
    }
    const avgIntervalDays =
      gaps.length > 0 ? Math.round(gaps.reduce((sum, g) => sum + g, 0) / gaps.length) : null
    const longestGapDays = gaps.length > 0 ? Math.max(...gaps) : null
    result.push({
      city,
      visitCount,
      avgIntervalDays,
      longestGapDays,
      lastVisitedOn: dates[dates.length - 1] ?? null,
    })
  }

  return result.sort((a, b) => b.visitCount - a.visitCount || a.city.localeCompare(b.city))
}

export function buildTravelFootprintV11Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV11Report {
  const v10 = buildTravelFootprintV10Report(trips, places, stats)
  const seasonalDistribution = buildSeasonalFootprintDistribution(trips, places)
  const revisitCadences = buildCityRevisitCadences(trips, places)

  let peakSeason: TravelSeason | null = null
  let peakTotal = 0
  for (const bucket of seasonalDistribution) {
    const total = bucket.tripCount + bucket.placeCount
    if (total > peakTotal) {
      peakTotal = total
      peakSeason = bucket.season
    }
  }

  return {
    v10,
    seasonalDistribution,
    revisitCadences,
    peakSeason,
    repeatCityCount: revisitCadences.filter((c) => c.visitCount > 1).length,
  }
}
