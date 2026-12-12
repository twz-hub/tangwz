import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export interface SeasonalFootprintCell {
  season: SeasonKey
  label: string
  months: readonly [number, number, number]
  tripCount: number
  placeCount: number
  total: number
  sharePercent: number
  intensity: 0 | 1 | 2 | 3
}

export interface PeakSeasonMetric {
  season: SeasonKey
  label: string
  total: number
}

export interface CompanionFootprintSummary {
  tangwzCount: number
  lixqCount: number
  otherCount: number
  totalAuthored: number
  balanceScore: number
  leadAuthor: 'tangwz' | 'lixq' | 'tie' | null
}

export interface LongestTripMetric {
  title: string
  destination: string
  days: number
}

export interface TopPhotoPlaceMetric {
  name: string
  city: string
  photoCount: number
}

export interface DurationAndMemorySummary {
  validDurationTrips: number
  totalTripDays: number
  avgTripDays: number
  longestTrip: LongestTripMetric | null
  totalPhotos: number
  placesWithPhotos: number
  avgPhotosPerPlace: number
  topPhotoPlace: TopPhotoPlaceMetric | null
}

export interface TravelFootprintV8Insights {
  seasonalDistribution: SeasonalFootprintCell[]
  peakSeason: PeakSeasonMetric | null
  companion: CompanionFootprintSummary
  durationAndMemory: DurationAndMemorySummary
}

const SEASONS: ReadonlyArray<{
  season: SeasonKey
  label: string
  months: readonly [number, number, number]
}> = [
  { season: 'spring', label: '春季', months: [3, 4, 5] },
  { season: 'summer', label: '夏季', months: [6, 7, 8] },
  { season: 'autumn', label: '秋季', months: [9, 10, 11] },
  { season: 'winter', label: '冬季', months: [12, 1, 2] },
]

function extractMonthNumber(dateStr: string): number | null {
  if (typeof dateStr !== 'string') return null
  const m = /^\d{4}-(\d{2})/.exec(dateStr.trim())
  if (!m?.[1]) return null
  const num = Number(m[1])
  return Number.isFinite(num) && num >= 1 && num <= 12 ? num : null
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

function seasonIndexForMonth(month: number): number {
  if (month >= 3 && month <= 5) return 0
  if (month >= 6 && month <= 8) return 1
  if (month >= 9 && month <= 11) return 2
  return 3
}

export function buildTravelFootprintV8Insights(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  _stats?: TravelFootprintStats,
): TravelFootprintV8Insights {
  // 1. Seasonal distribution
  const seasonTrips = [0, 0, 0, 0]
  const seasonPlaces = [0, 0, 0, 0]

  for (const t of trips) {
    const m = extractMonthNumber(t.start_date)
    if (m !== null) {
      seasonTrips[seasonIndexForMonth(m)] += 1
    }
  }
  for (const p of places) {
    const m = extractMonthNumber(p.visited_on)
    if (m !== null) {
      seasonPlaces[seasonIndexForMonth(m)] += 1
    }
  }

  let totalDatedFootprints = 0
  let maxSeasonTotal = 0
  for (let i = 0; i < 4; i += 1) {
    const total = seasonTrips[i]! + seasonPlaces[i]!
    totalDatedFootprints += total
    if (total > maxSeasonTotal) maxSeasonTotal = total
  }

  let peakSeason: PeakSeasonMetric | null = null
  const seasonalDistribution: SeasonalFootprintCell[] = SEASONS.map((def, i) => {
    const tripCount = seasonTrips[i]!
    const placeCount = seasonPlaces[i]!
    const total = tripCount + placeCount
    const sharePercent =
      totalDatedFootprints > 0
        ? Math.round((total / totalDatedFootprints) * 100)
        : 0

    let intensity: 0 | 1 | 2 | 3 = 0
    if (total > 0 && maxSeasonTotal > 0) {
      const ratio = total / maxSeasonTotal
      if (ratio >= 0.75) intensity = 3
      else if (ratio >= 0.4) intensity = 2
      else intensity = 1
    }

    if (total > 0 && (!peakSeason || total > peakSeason.total)) {
      peakSeason = { season: def.season, label: def.label, total }
    }

    return {
      season: def.season,
      label: def.label,
      months: def.months,
      tripCount,
      placeCount,
      total,
      sharePercent,
      intensity,
    }
  })

  // 2. Companion / author footprint balance
  let tangwzCount = 0
  let lixqCount = 0
  let otherCount = 0

  const countAuthor = (raw: string | null | undefined) => {
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
    if (normalized === 'tangwz') tangwzCount += 1
    else if (normalized === 'lixq') lixqCount += 1
    else if (normalized.length > 0) otherCount += 1
  }

  for (const t of trips) countAuthor(t.author)
  for (const p of places) countAuthor(p.author)

  const coupleTotal = tangwzCount + lixqCount
  const totalAuthored = coupleTotal + otherCount
  const balanceScore =
    coupleTotal > 0
      ? Math.round((1 - Math.abs(tangwzCount - lixqCount) / coupleTotal) * 100)
      : 0

  let leadAuthor: 'tangwz' | 'lixq' | 'tie' | null = null
  if (coupleTotal > 0) {
    if (tangwzCount > lixqCount) leadAuthor = 'tangwz'
    else if (lixqCount > tangwzCount) leadAuthor = 'lixq'
    else leadAuthor = 'tie'
  }

  // 3. Trip duration & photo memory density
  let validDurationTrips = 0
  let totalTripDays = 0
  let longestTrip: LongestTripMetric | null = null

  for (const t of trips) {
    const startMs = parseUtcDayMs(t.start_date)
    const endMs = parseUtcDayMs(t.end_date)
    if (startMs !== null && endMs !== null && endMs >= startMs) {
      const days = Math.round((endMs - startMs) / 86_400_000) + 1
      validDurationTrips += 1
      totalTripDays += days
      if (!longestTrip || days > longestTrip.days) {
        longestTrip = {
          title: t.title,
          destination: t.destination,
          days,
        }
      }
    }
  }

  const avgTripDays =
    validDurationTrips > 0
      ? Math.round((totalTripDays / validDurationTrips) * 10) / 10
      : 0

  let totalPhotos = 0
  let placesWithPhotos = 0
  let topPhotoPlace: TopPhotoPlaceMetric | null = null

  for (const p of places) {
    const count =
      typeof p.photo_count === 'number' && Number.isFinite(p.photo_count)
        ? Math.max(0, Math.floor(p.photo_count))
        : 0
    totalPhotos += count
    if (count > 0) {
      placesWithPhotos += 1
      if (!topPhotoPlace || count > topPhotoPlace.photoCount) {
        topPhotoPlace = {
          name: p.name,
          city: p.city,
          photoCount: count,
        }
      }
    }
  }

  const avgPhotosPerPlace =
    places.length > 0
      ? Math.round((totalPhotos / places.length) * 10) / 10
      : 0

  return {
    seasonalDistribution,
    peakSeason,
    companion: {
      tangwzCount,
      lixqCount,
      otherCount,
      totalAuthored,
      balanceScore,
      leadAuthor,
    },
    durationAndMemory: {
      validDurationTrips,
      totalTripDays,
      avgTripDays,
      longestTrip,
      totalPhotos,
      placesWithPhotos,
      avgPhotosPerPlace,
      topPhotoPlace,
    },
  }
}

export function formatFootprintV8Digest(
  insights: TravelFootprintV8Insights,
): string {
  const parts: string[] = []
  if (insights.peakSeason) {
    parts.push(
      `最爱季节：${insights.peakSeason.label}（${insights.peakSeason.total} 次）`,
    )
  }
  parts.push(`共同足迹均衡度：${insights.companion.balanceScore}%`)
  if (insights.durationAndMemory.validDurationTrips > 0) {
    parts.push(`平均行程：${insights.durationAndMemory.avgTripDays} 天`)
  }
  return parts.join(' · ')
}
