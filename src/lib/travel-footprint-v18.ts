import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildRouteLegClusters,
  buildSeasonalFootprintHeatmap,
  buildTravelFootprintV17Report,
  evaluateV17Milestones,
  exportTravelFootprintV17Markdown,
  formatTravelFootprintV17Summary,
  type HeatmapIntensity,
  type RouteLegCluster,
  type RouteLegPair,
  type SeasonalFootprintCell,
  type SeasonalFootprintHeatmap,
  type SeasonKey,
  type TravelFootprintV17Report,
  type V17MilestoneBadge,
} from './travel-footprint-v17.ts'

export {
  buildRouteLegClusters,
  buildSeasonalFootprintHeatmap,
  buildTravelFootprintV17Report,
  evaluateV17Milestones,
  exportTravelFootprintV17Markdown,
  formatTravelFootprintV17Summary,
  type HeatmapIntensity,
  type RouteLegCluster,
  type RouteLegPair,
  type SeasonalFootprintCell,
  type SeasonalFootprintHeatmap,
  type SeasonKey,
  type TravelFootprintV17Report,
  type V17MilestoneBadge,
}

export interface YearlyCadenceEntry {
  year: number
  tripCount: number
  placeCount: number
  totalDays: number
  photoCount: number
  uniqueCities: number
  uniqueProvinces: number
  avgDaysPerTrip: number
  yearOverYearTripDelta: number | null
}

export interface YearlyTravelCadence {
  years: YearlyCadenceEntry[]
  peakYear: number | null
  totalActiveYears: number
}

export interface CityAffinityEntry {
  city: string
  province: string
  tripCount: number
  placeCount: number
  totalDays: number
  photoCount: number
  affinityScore: number
  firstVisited: string | null
  lastVisited: string | null
}

export type TravelRhythmLabel = '高频短途' | '深度慢游' | '均衡探索' | '蓄势待发'

export interface TravelRhythmProfile {
  rhythmLabel: TravelRhythmLabel
  longestTripDays: number
  shortestTripDays: number
  avgDaysPerTrip: number
  photoPerTripAvg: number
  shortHopRate: number
}

export interface V18MilestoneBadge {
  id: string
  name: string
  description: string
  unlocked: boolean
  progress: number
}

export interface TravelFootprintV18Report {
  v17: TravelFootprintV17Report
  yearlyCadence: YearlyTravelCadence
  cityAffinities: CityAffinityEntry[]
  rhythmProfile: TravelRhythmProfile
  milestones: V18MilestoneBadge[]
}

export interface TravelFootprintV18ShareCard {
  title: string
  subtitle: string
  rhythmLabel: TravelRhythmLabel
  topCity: string | null
  peakYear: number | null
  unlockedBadgesCount: number
  totalBadgesCount: number
  highlights: string[]
}

const MS_PER_DAY = 86_400_000

function parseIsoDate(
  dateStr: string | null | undefined,
): { year: number; ms: number; iso: string } | null {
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
  return { year, ms, iso: `${match[1]}-${match[2]}-${match[3]}` }
}

function getTripDurationDays(trip: Trip): number {
  const start = parseIsoDate(trip.start_date)
  if (!start) return 1
  const end = parseIsoDate(trip.end_date)
  if (!end || end.ms < start.ms) return 1
  return Math.floor((end.ms - start.ms) / MS_PER_DAY) + 1
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function getPhotoCount(item: { photos?: unknown[] }): number {
  return Array.isArray(item.photos) ? item.photos.length : 0
}

export function buildYearlyTravelCadence(
  trips: Trip[],
  places: PlaceSummary[],
): YearlyTravelCadence {
  const yearMap = new Map<
    number,
    {
      tripCount: number
      placeCount: number
      totalDays: number
      photoCount: number
      cities: Set<string>
      provinces: Set<string>
    }
  >()

  const ensureYear = (year: number) => {
    let entry = yearMap.get(year)
    if (!entry) {
      entry = {
        tripCount: 0,
        placeCount: 0,
        totalDays: 0,
        photoCount: 0,
        cities: new Set(),
        provinces: new Set(),
      }
      yearMap.set(year, entry)
    }
    return entry
  }

  for (const trip of trips) {
    const start = parseIsoDate(trip.start_date)
    if (!start) continue
    const entry = ensureYear(start.year)
    entry.tripCount += 1
    entry.totalDays += getTripDurationDays(trip)
    entry.photoCount += getPhotoCount(trip as { photos?: unknown[] })
    const city = ((trip as { city?: string }).city ?? '').trim()
    const province = ((trip as { province?: string }).province ?? '').trim()
    if (city) entry.cities.add(city)
    if (province) entry.provinces.add(province)
  }

  for (const place of places) {
    const visited = parseIsoDate(place.visited_on)
    if (!visited) continue
    const entry = ensureYear(visited.year)
    entry.placeCount += 1
    entry.photoCount += getPhotoCount(place as { photos?: unknown[] })
    const city = ((place as { city?: string }).city ?? '').trim()
    const province = ((place as { province?: string }).province ?? '').trim()
    if (city) entry.cities.add(city)
    if (province) entry.provinces.add(province)
  }

  const sortedYears = Array.from(yearMap.keys()).sort((a, b) => a - b)
  const years: YearlyCadenceEntry[] = sortedYears.map((year, idx) => {
    const item = yearMap.get(year)!
    const prevTrips = idx > 0 ? yearMap.get(sortedYears[idx - 1])!.tripCount : null
    return {
      year,
      tripCount: item.tripCount,
      placeCount: item.placeCount,
      totalDays: item.totalDays,
      photoCount: item.photoCount,
      uniqueCities: item.cities.size,
      uniqueProvinces: item.provinces.size,
      avgDaysPerTrip:
        item.tripCount > 0 ? roundTo(item.totalDays / item.tripCount, 1) : 0,
      yearOverYearTripDelta:
        prevTrips !== null ? item.tripCount - prevTrips : null,
    }
  })

  let peakYear: number | null = null
  let bestTrips = 0
  let bestDays = -1
  for (const entry of years) {
    if (
      entry.tripCount > bestTrips ||
      (entry.tripCount > 0 &&
        entry.tripCount === bestTrips &&
        entry.totalDays > bestDays)
    ) {
      bestTrips = entry.tripCount
      bestDays = entry.totalDays
      peakYear = entry.year
    }
  }

  return {
    years,
    peakYear,
    totalActiveYears: years.filter((y) => y.tripCount > 0).length,
  }
}

export function buildCityAffinityRanking(
  trips: Trip[],
  places: PlaceSummary[],
): CityAffinityEntry[] {
  const cityMap = new Map<
    string,
    {
      city: string
      province: string
      tripCount: number
      placeCount: number
      totalDays: number
      photoCount: number
      firstVisited: string | null
      lastVisited: string | null
    }
  >()

  const updateDates = (
    entry: { firstVisited: string | null; lastVisited: string | null },
    iso: string | null,
  ) => {
    if (!iso) return
    if (!entry.firstVisited || iso < entry.firstVisited) {
      entry.firstVisited = iso
    }
    if (!entry.lastVisited || iso > entry.lastVisited) {
      entry.lastVisited = iso
    }
  }

  const ensureCity = (city: string, province: string) => {
    let entry = cityMap.get(city)
    if (!entry) {
      entry = {
        city,
        province,
        tripCount: 0,
        placeCount: 0,
        totalDays: 0,
        photoCount: 0,
        firstVisited: null,
        lastVisited: null,
      }
      cityMap.set(city, entry)
    } else if (!entry.province && province) {
      entry.province = province
    }
    return entry
  }

  for (const trip of trips) {
    const city = ((trip as { city?: string }).city ?? '').trim()
    if (!city) continue
    const province = ((trip as { province?: string }).province ?? '').trim()
    const entry = ensureCity(city, province)
    entry.tripCount += 1
    entry.totalDays += getTripDurationDays(trip)
    entry.photoCount += getPhotoCount(trip as { photos?: unknown[] })
    const start = parseIsoDate(trip.start_date)
    updateDates(entry, start?.iso ?? null)
  }

  for (const place of places) {
    const city = ((place as { city?: string }).city ?? '').trim()
    if (!city) continue
    const province = ((place as { province?: string }).province ?? '').trim()
    const entry = ensureCity(city, province)
    entry.placeCount += 1
    entry.photoCount += getPhotoCount(place as { photos?: unknown[] })
    const visited = parseIsoDate(place.visited_on)
    updateDates(entry, visited?.iso ?? null)
  }

  return Array.from(cityMap.values())
    .map((entry) => ({
      ...entry,
      affinityScore: roundTo(
        entry.tripCount * 3 + entry.totalDays + entry.placeCount * 1.5,
        1,
      ),
    }))
    .sort(
      (a, b) =>
        b.affinityScore - a.affinityScore ||
        b.tripCount - a.tripCount ||
        a.city.localeCompare(b.city),
    )
}

export function evaluateTravelRhythmProfile(
  trips: Trip[],
  stats: TravelFootprintStats,
): TravelRhythmProfile {
  if (trips.length === 0) {
    return {
      rhythmLabel: '蓄势待发',
      longestTripDays: 0,
      shortestTripDays: 0,
      avgDaysPerTrip: 0,
      photoPerTripAvg: 0,
      shortHopRate: 0,
    }
  }

  const durations = trips.map((t) => getTripDurationDays(t))
  const longestTripDays = Math.max(...durations)
  const shortestTripDays = Math.min(...durations)
  const totalDays = durations.reduce((sum, d) => sum + d, 0)
  const avgDaysPerTrip = roundTo(totalDays / trips.length, 1)
  const shortHopCount = durations.filter((d) => d <= 3).length
  const shortHopRate = roundTo(shortHopCount / trips.length, 2)
  const photoPerTripAvg = roundTo(stats.totalPhotos / trips.length, 1)

  let rhythmLabel: TravelRhythmLabel = '均衡探索'
  if (avgDaysPerTrip >= 4.5) {
    rhythmLabel = '深度慢游'
  } else if (shortHopRate >= 0.65 && trips.length >= 3) {
    rhythmLabel = '高频短途'
  }

  return {
    rhythmLabel,
    longestTripDays,
    shortestTripDays,
    avgDaysPerTrip,
    photoPerTripAvg,
    shortHopRate,
  }
}

export function evaluateV18Milestones(
  yearlyCadence: YearlyTravelCadence,
  cityAffinities: CityAffinityEntry[],
  rhythmProfile: TravelRhythmProfile,
  stats: TravelFootprintStats,
): V18MilestoneBadge[] {
  const maxCityVisits = cityAffinities.reduce(
    (max, item) => Math.max(max, item.tripCount),
    0,
  )

  return [
    {
      id: 'multi-year-companions',
      name: '岁岁相伴',
      description: '跨越至少 2 个不同年份仍有共同出行记录',
      unlocked: yearlyCadence.totalActiveYears >= 2,
      progress: roundTo(Math.min(1, yearlyCadence.totalActiveYears / 2), 2),
    },
    {
      id: 'city-revisit-lover',
      name: '故地重游',
      description: '至少有 1 座城市累计到访不少于 2 次',
      unlocked: maxCityVisits >= 2,
      progress: roundTo(Math.min(1, maxCityVisits / 2), 2),
    },
    {
      id: 'photo-storyteller',
      name: '光影捕手',
      description: '累计旅行照片达到 20 张',
      unlocked: stats.totalPhotos >= 20,
      progress: roundTo(Math.min(1, stats.totalPhotos / 20), 2),
    },
    {
      id: 'rhythm-master',
      name: '行旅有度',
      description: '累计行程不少于 5 次且平均每次停留不少于 3 天',
      unlocked: stats.totalTrips >= 5 && rhythmProfile.avgDaysPerTrip >= 3,
      progress: roundTo(
        Math.min(
          1,
          (Math.min(stats.totalTrips / 5, 1) +
            Math.min(rhythmProfile.avgDaysPerTrip / 3, 1)) /
            2,
        ),
        2,
      ),
    },
  ]
}

export function buildTravelFootprintV18Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV18Report {
  const v17 = buildTravelFootprintV17Report(trips, places, stats)
  const yearlyCadence = buildYearlyTravelCadence(trips, places)
  const cityAffinities = buildCityAffinityRanking(trips, places)
  const rhythmProfile = evaluateTravelRhythmProfile(trips, stats)
  const milestones = evaluateV18Milestones(
    yearlyCadence,
    cityAffinities,
    rhythmProfile,
    stats,
  )

  return {
    v17,
    yearlyCadence,
    cityAffinities,
    rhythmProfile,
    milestones,
  }
}

export function formatTravelFootprintV18Summary(
  report: TravelFootprintV18Report,
): string {
  const unlockedCount = report.milestones.filter((m) => m.unlocked).length
  const topCity = report.cityAffinities[0]
  const parts = [
    `行旅节奏：${report.rhythmProfile.rhythmLabel}（均 ${report.rhythmProfile.avgDaysPerTrip} 天/次）`,
    `跨越 ${report.yearlyCadence.totalActiveYears} 个年份`,
    `已解锁 ${unlockedCount}/${report.milestones.length} 项 v18 里程碑`,
  ]
  if (topCity) {
    parts.push(`偏爱城市 ${topCity.city}（${topCity.tripCount} 次）`)
  }
  return parts.join('，') + '。'
}

export function buildTravelFootprintV18ShareCard(
  report: TravelFootprintV18Report,
): TravelFootprintV18ShareCard {
  const topCity = report.cityAffinities[0]?.city ?? null
  const unlockedBadgesCount = report.milestones.filter((m) => m.unlocked).length
  const highlights: string[] = [
    `节奏画像：${report.rhythmProfile.rhythmLabel}`,
    `最长单次行程：${report.rhythmProfile.longestTripDays} 天`,
    `活跃年份：${report.yearlyCadence.totalActiveYears} 年`,
  ]
  if (topCity) {
    highlights.push(`最常前往：${topCity}`)
  }

  return {
    title: '双人旅行足迹档案 (v18)',
    subtitle: formatTravelFootprintV18Summary(report),
    rhythmLabel: report.rhythmProfile.rhythmLabel,
    topCity,
    peakYear: report.yearlyCadence.peakYear,
    unlockedBadgesCount,
    totalBadgesCount: report.milestones.length,
    highlights,
  }
}

export function exportTravelFootprintV18Markdown(
  report: TravelFootprintV18Report,
): string {
  const lines: string[] = [
    '# 旅行足迹报告 (v18)',
    '',
    formatTravelFootprintV18Summary(report),
    '',
    '## 年度出行节奏',
  ]

  if (report.yearlyCadence.years.length === 0) {
    lines.push('- 暂无年度出行记录')
  } else {
    for (const y of report.yearlyCadence.years) {
      const delta =
        y.yearOverYearTripDelta === null
          ? '首年'
          : y.yearOverYearTripDelta >= 0
            ? `同比 +${y.yearOverYearTripDelta}`
            : `同比 ${y.yearOverYearTripDelta}`
      lines.push(
        `- **${y.year} 年**：${y.tripCount} 次行程（${delta}），${y.totalDays} 天，${y.uniqueCities} 座城市`,
      )
    }
  }

  lines.push('', '## 城市偏爱榜')
  if (report.cityAffinities.length === 0) {
    lines.push('- 暂无城市足迹记录')
  } else {
    for (const city of report.cityAffinities.slice(0, 5)) {
      lines.push(
        `- **${city.city}**：${city.tripCount} 次行程，${city.totalDays} 天，偏爱分 ${city.affinityScore}`,
      )
    }
  }

  lines.push('', '## v18 里程碑')
  for (const badge of report.milestones) {
    const status = badge.unlocked
      ? '已解锁'
      : `进行中 ${Math.round(badge.progress * 100)}%`
    lines.push(`- **${badge.name}**（${status}）：${badge.description}`)
  }

  return lines.join('\n')
}
