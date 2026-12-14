import type { PlaceSummary, Trip } from './couple-travel.ts'
import { inferRegion } from './travel-map-aggregation.ts'

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export type FootprintAuthorFilter = 'all' | 'tangwz' | 'lixq'

export interface TravelFootprintStatsOptions {
  year?: string
  author?: FootprintAuthorFilter
}

export interface YearlyFootprintTrend {
  year: string
  tripCount: number
  placeCount: number
  cityCount: number
  photoCount: number
  totalDays: number
}

export interface SeasonalFootprintBreakdown {
  season: SeasonKey
  label: string
  tripCount: number
  placeCount: number
  total: number
  percentage: number
}

export interface TopFootprintCity {
  city: string
  region: string
  count: number
  tripCount: number
  placeCount: number
  photoCount: number
  latestDate: string
}

export interface AuthorFootprintMetric {
  trips: number
  places: number
  photos: number
}

export interface AuthorFootprintBreakdown {
  tangwz: AuthorFootprintMetric
  lixq: AuthorFootprintMetric
}

export interface FootprintEventMilestone {
  title: string
  city: string
  date: string
}

export interface LongestTripMilestone {
  title: string
  destination: string
  days: number
  startDate: string
}

export interface MostVisitedCityMilestone {
  city: string
  count: number
}

export interface TravelFootprintMilestones {
  firstFootprint: FootprintEventMilestone | null
  latestFootprint: FootprintEventMilestone | null
  longestTrip: LongestTripMilestone | null
  mostVisitedCity: MostVisitedCityMilestone | null
}

export interface TravelFootprintStats {
  totalTrips: number
  completedTrips: number
  planningTrips: number
  totalTripDays: number
  totalPlaces: number
  totalCities: number
  totalRegions: number
  totalPhotos: number
  yearlyTrend: YearlyFootprintTrend[]
  seasonalBreakdown: SeasonalFootprintBreakdown[]
  topCities: TopFootprintCity[]
  authorBreakdown: AuthorFootprintBreakdown
  milestones: TravelFootprintMilestones
  availableYears: string[]
}

const DAY_MS = 86_400_000
const MAX_TRIP_DAYS = 3650

const SEASON_ORDER: readonly { season: SeasonKey; label: string }[] = [
  { season: 'spring', label: '春季' },
  { season: 'summer', label: '夏季' },
  { season: 'autumn', label: '秋季' },
  { season: 'winter', label: '冬季' },
]

function parseIsoDateUtc(dateStr: string): { year: number; month: number; day: number; ms: number } | null {
  if (typeof dateStr !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day, ms }
}

function extractYearPrefix(dateStr: string): string | null {
  if (typeof dateStr !== 'string') return null
  const trimmed = dateStr.trim()
  const match = /^(\d{4})/.exec(trimmed)
  return match?.[1] ?? null
}

export function inferSeason(dateStr: string): SeasonKey | null {
  const parsed = parseIsoDateUtc(dateStr)
  if (!parsed) return null
  const m = parsed.month
  if (m >= 3 && m <= 5) return 'spring'
  if (m >= 6 && m <= 8) return 'summer'
  if (m >= 9 && m <= 11) return 'autumn'
  return 'winter'
}

export function computeTripDurationDays(startDate: string, endDate: string): number {
  const start = parseIsoDateUtc(startDate)
  const end = parseIsoDateUtc(endDate)
  if (!start || !end || end.ms < start.ms) return 1
  const diffDays = Math.round((end.ms - start.ms) / DAY_MS) + 1
  return Math.max(1, Math.min(MAX_TRIP_DAYS, diffDays))
}

export function buildTravelFootprintStats(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): TravelFootprintStats {
  const yearFilter = options?.year?.trim() ? options.year.trim() : 'all'
  const authorFilter: FootprintAuthorFilter = options?.author ?? 'all'

  // Collect all available years across the entire dataset (descending)
  const allYearsSet = new Set<string>()
  for (const trip of trips) {
    const y = extractYearPrefix(trip.start_date)
    if (y) allYearsSet.add(y)
  }
  for (const place of places) {
    const y = extractYearPrefix(place.visited_on)
    if (y) allYearsSet.add(y)
  }
  const availableYears = [...allYearsSet].sort((a, b) => b.localeCompare(a))

  // Filter by author first (used for yearlyTrend so multi-year comparison works even when a single year is selected)
  const authorTrips = authorFilter === 'all'
    ? trips
    : trips.filter((t) => t.author === authorFilter)
  const authorPlaces = authorFilter === 'all'
    ? places
    : places.filter((p) => p.author === authorFilter)

  // Build yearlyTrend from author-filtered data
  const yearlyMap = new Map<
    string,
    {
      tripCount: number
      placeCount: number
      cities: Set<string>
      photoCount: number
      totalDays: number
    }
  >()

  const ensureYearBucket = (year: string) => {
    let bucket = yearlyMap.get(year)
    if (!bucket) {
      bucket = {
        tripCount: 0,
        placeCount: 0,
        cities: new Set<string>(),
        photoCount: 0,
        totalDays: 0,
      }
      yearlyMap.set(year, bucket)
    }
    return bucket
  }

  for (const trip of authorTrips) {
    const y = extractYearPrefix(trip.start_date)
    if (!y) continue
    const bucket = ensureYearBucket(y)
    bucket.tripCount += 1
    bucket.totalDays += computeTripDurationDays(trip.start_date, trip.end_date)
    const dest = trip.destination.trim()
    if (dest) bucket.cities.add(dest)
  }

  for (const place of authorPlaces) {
    const y = extractYearPrefix(place.visited_on)
    if (!y) continue
    const bucket = ensureYearBucket(y)
    bucket.placeCount += 1
    bucket.photoCount += Math.max(0, place.photo_count || 0)
    const city = place.city.trim()
    if (city) bucket.cities.add(city)
  }

  const yearlyTrend: YearlyFootprintTrend[] = [...yearlyMap.entries()]
    .sort(([ya], [yb]) => ya.localeCompare(yb))
    .map(([year, bucket]) => ({
      year,
      tripCount: bucket.tripCount,
      placeCount: bucket.placeCount,
      cityCount: bucket.cities.size,
      photoCount: bucket.photoCount,
      totalDays: bucket.totalDays,
    }))

  // Filter by year + author for detailed metrics
  const filteredTrips = yearFilter === 'all'
    ? authorTrips
    : authorTrips.filter((t) => extractYearPrefix(t.start_date) === yearFilter)
  const filteredPlaces = yearFilter === 'all'
    ? authorPlaces
    : authorPlaces.filter((p) => extractYearPrefix(p.visited_on) === yearFilter)

  // Author breakdown (filtered by yearFilter if active, or matching current filtered dataset; if authorFilter is set, still compute from year-filtered or filtered items)
  // Note: computing authorBreakdown from filteredTrips & filteredPlaces reflects the active filter scope accurately,
  // while if author === 'all' both authors are populated for comparison.
  const authorBreakdown: AuthorFootprintBreakdown = {
    tangwz: { trips: 0, places: 0, photos: 0 },
    lixq: { trips: 0, places: 0, photos: 0 },
  }

  let completedTrips = 0
  let planningTrips = 0
  let totalTripDays = 0
  const citySet = new Set<string>()
  const regionSet = new Set<string>()

  const seasonCounts: Record<SeasonKey, { tripCount: number; placeCount: number }> = {
    spring: { tripCount: 0, placeCount: 0 },
    summer: { tripCount: 0, placeCount: 0 },
    autumn: { tripCount: 0, placeCount: 0 },
    winter: { tripCount: 0, placeCount: 0 },
  }

  const cityAggregator = new Map<
    string,
    {
      city: string
      region: string
      count: number
      tripCount: number
      placeCount: number
      photoCount: number
      latestDate: string
    }
  >()

  const upsertCity = (rawCity: string, kind: 'trip' | 'place', dateStr: string, photos: number) => {
    const clean = rawCity.trim()
    if (!clean) return
    citySet.add(clean)
    const region = inferRegion(clean)
    regionSet.add(region)

    const existing = cityAggregator.get(clean)
    const validDate = parseIsoDateUtc(dateStr) ? dateStr.trim() : ''
    if (!existing) {
      cityAggregator.set(clean, {
        city: clean,
        region,
        count: 1,
        tripCount: kind === 'trip' ? 1 : 0,
        placeCount: kind === 'place' ? 1 : 0,
        photoCount: photos,
        latestDate: validDate,
      })
    } else {
      existing.count += 1
      if (kind === 'trip') existing.tripCount += 1
      else existing.placeCount += 1
      existing.photoCount += photos
      if (validDate && (!existing.latestDate || validDate > existing.latestDate)) {
        existing.latestDate = validDate
      }
    }
  }

  const eventCandidates: FootprintEventMilestone[] = []
  let longestTrip: LongestTripMilestone | null = null

  for (const trip of filteredTrips) {
    if (trip.status === 'completed') completedTrips += 1
    else planningTrips += 1

    const days = computeTripDurationDays(trip.start_date, trip.end_date)
    totalTripDays += days

    if (trip.author === 'tangwz' || trip.author === 'lixq') {
      authorBreakdown[trip.author].trips += 1
    }

    const season = inferSeason(trip.start_date)
    if (season) {
      seasonCounts[season].tripCount += 1
    }

    upsertCity(trip.destination, 'trip', trip.start_date, 0)

    const dest = trip.destination.trim()
    const title = trip.title.trim() || dest || '未命名行程'
    if (parseIsoDateUtc(trip.start_date)) {
      eventCandidates.push({
        title,
        city: dest || '未知目的地',
        date: trip.start_date.trim(),
      })
    }

    const startTrimmed = trip.start_date.trim()
    if (
      !longestTrip
      || days > longestTrip.days
      || (days === longestTrip.days && startTrimmed > longestTrip.startDate)
    ) {
      longestTrip = {
        title,
        destination: dest || '未知目的地',
        days,
        startDate: startTrimmed,
      }
    }
  }

  let totalPhotos = 0
  for (const place of filteredPlaces) {
    const photos = Math.max(0, place.photo_count || 0)
    totalPhotos += photos

    if (place.author === 'tangwz' || place.author === 'lixq') {
      authorBreakdown[place.author].places += 1
      authorBreakdown[place.author].photos += photos
    }

    const season = inferSeason(place.visited_on)
    if (season) {
      seasonCounts[season].placeCount += 1
    }

    upsertCity(place.city, 'place', place.visited_on, photos)

    const city = place.city.trim()
    const title = place.name.trim() || city || '未命名足迹'
    if (parseIsoDateUtc(place.visited_on)) {
      eventCandidates.push({
        title,
        city: city || '未知城市',
        date: place.visited_on.trim(),
      })
    }
  }

  const totalSeasonalEvents = SEASON_ORDER.reduce(
    (sum, item) => sum + seasonCounts[item.season].tripCount + seasonCounts[item.season].placeCount,
    0,
  )

  const seasonalBreakdown: SeasonalFootprintBreakdown[] = SEASON_ORDER.map(({ season, label }) => {
    const { tripCount, placeCount } = seasonCounts[season]
    const total = tripCount + placeCount
    const percentage = totalSeasonalEvents > 0 ? Math.round((total / totalSeasonalEvents) * 100) : 0
    return {
      season,
      label,
      tripCount,
      placeCount,
      total,
      percentage,
    }
  })

  const topCities: TopFootprintCity[] = [...cityAggregator.values()].sort(
    (a, b) =>
      b.count - a.count
      || b.photoCount - a.photoCount
      || b.latestDate.localeCompare(a.latestDate)
      || a.city.localeCompare(b.city, 'zh-CN'),
  )

  let firstFootprint: FootprintEventMilestone | null = null
  let latestFootprint: FootprintEventMilestone | null = null
  if (eventCandidates.length > 0) {
    const sortedEvents = [...eventCandidates].sort((a, b) => a.date.localeCompare(b.date))
    const first = sortedEvents[0]
    const last = sortedEvents[sortedEvents.length - 1]
    if (first) firstFootprint = { ...first }
    if (last) latestFootprint = { ...last }
  }

  const topCityFirst = topCities[0]
  const mostVisitedCity: MostVisitedCityMilestone | null = topCityFirst
    ? { city: topCityFirst.city, count: topCityFirst.count }
    : null

  return {
    totalTrips: filteredTrips.length,
    completedTrips,
    planningTrips,
    totalTripDays,
    totalPlaces: filteredPlaces.length,
    totalCities: citySet.size,
    totalRegions: regionSet.size,
    totalPhotos,
    yearlyTrend,
    seasonalBreakdown,
    topCities,
    authorBreakdown,
    milestones: {
      firstFootprint,
      latestFootprint,
      longestTrip,
      mostVisitedCity,
    },
    availableYears,
  }
}

export function formatFootprintReportText(
  stats: TravelFootprintStats,
  coupleNames: [string, string] = ['Tangwz', 'Lixq'],
): string {
  const [name1, name2] = coupleNames
  const lines: string[] = [
    `🧭 旅行足迹统计报告 · ${name1} & ${name2}`,
    `📊 行程 ${stats.totalTrips} 次（已完成 ${stats.completedTrips} / 规划中 ${stats.planningTrips}）· 累计 ${stats.totalTripDays} 天`,
    `📍 点亮 ${stats.totalCities} 座城市 · 覆盖 ${stats.totalRegions} 个区域 · 记录 ${stats.totalPlaces} 处足迹 · ${stats.totalPhotos} 张照片`,
  ]

  if (stats.topCities.length > 0) {
    const topStr = stats.topCities
      .slice(0, 3)
      .map((c) => `${c.city}(${c.count}次)`)
      .join('、')
    lines.push(`🏆 常去城市：${topStr}`)
  }

  const activeSeasons = stats.seasonalBreakdown.filter((s) => s.total > 0)
  if (activeSeasons.length > 0) {
    const seasonStr = activeSeasons.map((s) => `${s.label}${s.total}次(${s.percentage}%)`).join(' · ')
    lines.push(`🍃 四季偏好：${seasonStr}`)
  }

  if (stats.milestones.firstFootprint || stats.milestones.longestTrip) {
    const parts: string[] = []
    if (stats.milestones.firstFootprint) {
      const f = stats.milestones.firstFootprint
      parts.push(`最早足迹「${f.title}」(${f.city} · ${f.date})`)
    }
    if (stats.milestones.longestTrip) {
      const l = stats.milestones.longestTrip
      parts.push(`最长旅程「${l.title}」(${l.days}天)`)
    }
    lines.push(`✨ 里程碑：${parts.join(' ｜ ')}`)
  }

  lines.push(
    `💑 贡献记录：${name1}（${stats.authorBreakdown.tangwz.trips}行程/${stats.authorBreakdown.tangwz.places}足迹）· ${name2}（${stats.authorBreakdown.lixq.trips}行程/${stats.authorBreakdown.lixq.places}足迹）`,
  )

  return lines.join('\n')
}

export interface MonthlyFootprintCell {
  month: number
  label: string
  tripCount: number
  placeCount: number
  photoCount: number
  totalEvents: number
  intensity: 0 | 1 | 2 | 3 | 4
}

export interface TravelVelocityAndStreak {
  activeMonths: number
  longestMonthlyStreak: number
  currentMonthlyStreak: number
  averageDaysBetweenTrips: number | null
  tripsPerActiveYear: number
}

export interface CityRevisitEntry {
  city: string
  region: string
  totalVisits: number
  distinctYears: number
  firstDate: string
  latestDate: string
  spanDays: number
}

export interface CityRevisitSummary {
  revisitedCities: CityRevisitEntry[]
  oneTimeCitiesCount: number
  revisitRate: number
}

function filterByOptions(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): { filteredTrips: Trip[]; filteredPlaces: PlaceSummary[] } {
  const yearFilter = options?.year?.trim() ? options.year.trim() : 'all'
  const authorFilter: FootprintAuthorFilter = options?.author ?? 'all'

  const filteredTrips = trips.filter((t) => {
    if (authorFilter !== 'all' && t.author !== authorFilter) return false
    if (yearFilter !== 'all' && extractYearPrefix(t.start_date) !== yearFilter) return false
    return true
  })

  const filteredPlaces = places.filter((p) => {
    if (authorFilter !== 'all' && p.author !== authorFilter) return false
    if (yearFilter !== 'all' && extractYearPrefix(p.visited_on) !== yearFilter) return false
    return true
  })

  return { filteredTrips, filteredPlaces }
}

export function buildMonthlyFootprintGrid(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): MonthlyFootprintCell[] {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const buckets = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    label: `${idx + 1}月`,
    tripCount: 0,
    placeCount: 0,
    photoCount: 0,
    totalEvents: 0,
  }))

  for (const trip of filteredTrips) {
    const parsed = parseIsoDateUtc(trip.start_date)
    if (!parsed) continue
    const cell = buckets[parsed.month - 1]
    if (cell) {
      cell.tripCount += 1
      cell.totalEvents += 1
    }
  }

  for (const place of filteredPlaces) {
    const parsed = parseIsoDateUtc(place.visited_on)
    if (!parsed) continue
    const cell = buckets[parsed.month - 1]
    if (cell) {
      cell.placeCount += 1
      cell.photoCount += Math.max(0, place.photo_count || 0)
      cell.totalEvents += 1
    }
  }

  const maxEvents = buckets.reduce((max, b) => Math.max(max, b.totalEvents), 0)
  return buckets.map((b) => {
    let intensity: 0 | 1 | 2 | 3 | 4 = 0
    if (b.totalEvents > 0 && maxEvents > 0) {
      const ratio = b.totalEvents / maxEvents
      if (ratio >= 0.75) intensity = 4
      else if (ratio >= 0.5) intensity = 3
      else if (ratio >= 0.25) intensity = 2
      else intensity = 1
    }
    return {
      ...b,
      intensity,
    }
  })
}

export function computeTravelVelocityAndStreak(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): TravelVelocityAndStreak {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const monthIndices = new Set<number>()
  const activeYears = new Set<number>()
  const tripStartMs: number[] = []

  for (const trip of filteredTrips) {
    const parsed = parseIsoDateUtc(trip.start_date)
    if (!parsed) continue
    monthIndices.add(parsed.year * 12 + (parsed.month - 1))
    activeYears.add(parsed.year)
    tripStartMs.push(parsed.ms)
  }

  for (const place of filteredPlaces) {
    const parsed = parseIsoDateUtc(place.visited_on)
    if (!parsed) continue
    monthIndices.add(parsed.year * 12 + (parsed.month - 1))
    activeYears.add(parsed.year)
  }

  const sortedMonths = [...monthIndices].sort((a, b) => a - b)
  let longestMonthlyStreak = 0
  let currentRun = 0
  let prevMonth: number | null = null

  for (const m of sortedMonths) {
    if (prevMonth !== null && m === prevMonth + 1) {
      currentRun += 1
    } else {
      currentRun = 1
    }
    if (currentRun > longestMonthlyStreak) {
      longestMonthlyStreak = currentRun
    }
    prevMonth = m
  }

  const currentMonthlyStreak = sortedMonths.length > 0 ? currentRun : 0

  tripStartMs.sort((a, b) => a - b)
  let averageDaysBetweenTrips: number | null = null
  if (tripStartMs.length >= 2) {
    let totalGapDays = 0
    for (let i = 1; i < tripStartMs.length; i++) {
      totalGapDays += Math.round((tripStartMs[i]! - tripStartMs[i - 1]!) / DAY_MS)
    }
    averageDaysBetweenTrips = Math.round((totalGapDays / (tripStartMs.length - 1)) * 10) / 10
  }

  const tripsPerActiveYear =
    activeYears.size > 0 ? Math.round((filteredTrips.length / activeYears.size) * 10) / 10 : 0

  return {
    activeMonths: sortedMonths.length,
    longestMonthlyStreak,
    currentMonthlyStreak,
    averageDaysBetweenTrips,
    tripsPerActiveYear,
  }
}

export function analyzeCityRevisits(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): CityRevisitSummary {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const cityMap = new Map<
    string,
    {
      city: string
      region: string
      totalVisits: number
      years: Set<string>
      firstDate: string
      latestDate: string
    }
  >()

  const recordVisit = (rawCity: string, rawDate: string) => {
    const city = rawCity.trim()
    if (!city) return
    const parsed = parseIsoDateUtc(rawDate)
    const cleanDate = parsed ? rawDate.trim() : ''
    const year = parsed ? String(parsed.year) : ''

    let entry = cityMap.get(city)
    if (!entry) {
      entry = {
        city,
        region: inferRegion(city),
        totalVisits: 0,
        years: new Set<string>(),
        firstDate: cleanDate,
        latestDate: cleanDate,
      }
      cityMap.set(city, entry)
    }
    entry.totalVisits += 1
    if (year) entry.years.add(year)
    if (cleanDate) {
      if (!entry.firstDate || cleanDate < entry.firstDate) entry.firstDate = cleanDate
      if (!entry.latestDate || cleanDate > entry.latestDate) entry.latestDate = cleanDate
    }
  }

  for (const trip of filteredTrips) {
    recordVisit(trip.destination, trip.start_date)
  }
  for (const place of filteredPlaces) {
    recordVisit(place.city, place.visited_on)
  }

  const revisitedCities: CityRevisitEntry[] = []
  let oneTimeCitiesCount = 0

  for (const entry of cityMap.values()) {
    if (entry.totalVisits >= 2 || entry.years.size >= 2) {
      const firstParsed = parseIsoDateUtc(entry.firstDate)
      const latestParsed = parseIsoDateUtc(entry.latestDate)
      const spanDays =
        firstParsed && latestParsed && latestParsed.ms >= firstParsed.ms
          ? Math.round((latestParsed.ms - firstParsed.ms) / DAY_MS)
          : 0
      revisitedCities.push({
        city: entry.city,
        region: entry.region,
        totalVisits: entry.totalVisits,
        distinctYears: entry.years.size,
        firstDate: entry.firstDate,
        latestDate: entry.latestDate,
        spanDays,
      })
    } else {
      oneTimeCitiesCount += 1
    }
  }

  revisitedCities.sort(
    (a, b) =>
      b.totalVisits - a.totalVisits
      || b.distinctYears - a.distinctYears
      || b.spanDays - a.spanDays
      || a.city.localeCompare(b.city, 'zh-CN'),
  )

  const totalCities = cityMap.size
  const revisitRate = totalCities > 0 ? Math.round((revisitedCities.length / totalCities) * 100) : 0

  return {
    revisitedCities,
    oneTimeCitiesCount,
    revisitRate,
  }
}

export interface RegionalFootprintEntry {
  region: string
  tripCount: number
  placeCount: number
  cityCount: number
  photoCount: number
  totalEvents: number
  percentage: number
}

export interface RegionalDistributionSummary {
  regions: RegionalFootprintEntry[]
  topRegion: string | null
  totalRegions: number
}

export function analyzeRegionalDistribution(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): RegionalDistributionSummary {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const regionMap = new Map<
    string,
    {
      region: string
      tripCount: number
      placeCount: number
      cities: Set<string>
      photoCount: number
      totalEvents: number
    }
  >()

  const ensureRegion = (rawCity: string) => {
    const cleanCity = rawCity.trim()
    if (!cleanCity) return null
    const region = inferRegion(cleanCity)
    let bucket = regionMap.get(region)
    if (!bucket) {
      bucket = {
        region,
        tripCount: 0,
        placeCount: 0,
        cities: new Set<string>(),
        photoCount: 0,
        totalEvents: 0,
      }
      regionMap.set(region, bucket)
    }
    bucket.cities.add(cleanCity)
    return bucket
  }

  for (const trip of filteredTrips) {
    const bucket = ensureRegion(trip.destination)
    if (!bucket) continue
    bucket.tripCount += 1
    bucket.totalEvents += 1
  }

  for (const place of filteredPlaces) {
    const bucket = ensureRegion(place.city)
    if (!bucket) continue
    bucket.placeCount += 1
    bucket.photoCount += Math.max(0, place.photo_count || 0)
    bucket.totalEvents += 1
  }

  const totalEventsAll = [...regionMap.values()].reduce((sum, b) => sum + b.totalEvents, 0)

  const regions: RegionalFootprintEntry[] = [...regionMap.values()]
    .map((b) => ({
      region: b.region,
      tripCount: b.tripCount,
      placeCount: b.placeCount,
      cityCount: b.cities.size,
      photoCount: b.photoCount,
      totalEvents: b.totalEvents,
      percentage: totalEventsAll > 0 ? Math.round((b.totalEvents / totalEventsAll) * 100) : 0,
    }))
    .sort(
      (a, b) =>
        b.totalEvents - a.totalEvents
        || b.photoCount - a.photoCount
        || b.cityCount - a.cityCount
        || a.region.localeCompare(b.region, 'zh-CN'),
    )

  return {
    regions,
    topRegion: regions[0]?.region ?? null,
    totalRegions: regions.length,
  }
}

export interface YearlyFootprintDelta {
  year: string
  previousYear: string | null
  tripDelta: number
  placeDelta: number
  cityDelta: number
  photoDelta: number
  daysDelta: number
  tripGrowthPct: number | null
}

export function compareYearlyFootprintDeltas(
  yearlyTrend: readonly YearlyFootprintTrend[],
): YearlyFootprintDelta[] {
  if (yearlyTrend.length === 0) return []
  const sorted = [...yearlyTrend].sort((a, b) => a.year.localeCompare(b.year))
  return sorted.map((current, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : undefined
    if (!prev) {
      return {
        year: current.year,
        previousYear: null,
        tripDelta: 0,
        placeDelta: 0,
        cityDelta: 0,
        photoDelta: 0,
        daysDelta: 0,
        tripGrowthPct: null,
      }
    }
    const tripDelta = current.tripCount - prev.tripCount
    const tripGrowthPct =
      prev.tripCount > 0 ? Math.round((tripDelta / prev.tripCount) * 100) : null
    return {
      year: current.year,
      previousYear: prev.year,
      tripDelta,
      placeDelta: current.placeCount - prev.placeCount,
      cityDelta: current.cityCount - prev.cityCount,
      photoDelta: current.photoCount - prev.photoCount,
      daysDelta: current.totalDays - prev.totalDays,
      tripGrowthPct,
    }
  })
}

export interface AuthorShareMetric {
  trips: number
  places: number
  photos: number
  totalEvents: number
  eventSharePct: number
}

export interface AuthorFootprintBalance {
  tangwz: AuthorShareMetric
  lixq: AuthorShareMetric
  totalCombinedEvents: number
  dominantAuthor: 'tangwz' | 'lixq' | 'balanced' | null
  jointCitiesCount: number
}

export function analyzeAuthorFootprintBalance(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): AuthorFootprintBalance {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const counts = {
    tangwz: { trips: 0, places: 0, photos: 0, cities: new Set<string>() },
    lixq: { trips: 0, places: 0, photos: 0, cities: new Set<string>() },
  }

  for (const trip of filteredTrips) {
    if (trip.author === 'tangwz' || trip.author === 'lixq') {
      counts[trip.author].trips += 1
      const dest = trip.destination.trim()
      if (dest) counts[trip.author].cities.add(dest)
    }
  }

  for (const place of filteredPlaces) {
    if (place.author === 'tangwz' || place.author === 'lixq') {
      counts[place.author].places += 1
      counts[place.author].photos += Math.max(0, place.photo_count || 0)
      const city = place.city.trim()
      if (city) counts[place.author].cities.add(city)
    }
  }

  const tangwzEvents = counts.tangwz.trips + counts.tangwz.places
  const lixqEvents = counts.lixq.trips + counts.lixq.places
  const totalCombinedEvents = tangwzEvents + lixqEvents

  let jointCitiesCount = 0
  for (const city of counts.tangwz.cities) {
    if (counts.lixq.cities.has(city)) jointCitiesCount += 1
  }

  let dominantAuthor: 'tangwz' | 'lixq' | 'balanced' | null = null
  if (totalCombinedEvents > 0) {
    if (tangwzEvents > lixqEvents) dominantAuthor = 'tangwz'
    else if (lixqEvents > tangwzEvents) dominantAuthor = 'lixq'
    else dominantAuthor = 'balanced'
  }

  return {
    tangwz: {
      trips: counts.tangwz.trips,
      places: counts.tangwz.places,
      photos: counts.tangwz.photos,
      totalEvents: tangwzEvents,
      eventSharePct:
        totalCombinedEvents > 0 ? Math.round((tangwzEvents / totalCombinedEvents) * 100) : 0,
    },
    lixq: {
      trips: counts.lixq.trips,
      places: counts.lixq.places,
      photos: counts.lixq.photos,
      totalEvents: lixqEvents,
      eventSharePct:
        totalCombinedEvents > 0 ? Math.round((lixqEvents / totalCombinedEvents) * 100) : 0,
    },
    totalCombinedEvents,
    dominantAuthor,
    jointCitiesCount,
  }
}

export interface SeasonalTravelRhythm {
  dominantSeason: SeasonKey | null
  quietestSeason: SeasonKey | null
  weekendDepartureRate: number
  averageTripDays: number
  seasonDiversityCount: number
  breakdown: SeasonalFootprintBreakdown[]
}

export function analyzeSeasonalTravelRhythm(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): SeasonalTravelRhythm {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const seasonCounts: Record<SeasonKey, { tripCount: number; placeCount: number }> = {
    spring: { tripCount: 0, placeCount: 0 },
    summer: { tripCount: 0, placeCount: 0 },
    autumn: { tripCount: 0, placeCount: 0 },
    winter: { tripCount: 0, placeCount: 0 },
  }

  let validTripDates = 0
  let weekendDepartures = 0
  let totalDays = 0

  for (const trip of filteredTrips) {
    totalDays += computeTripDurationDays(trip.start_date, trip.end_date)
    const parsed = parseIsoDateUtc(trip.start_date)
    if (parsed) {
      validTripDates += 1
      const dayOfWeek = new Date(parsed.ms).getUTCDay()
      if (dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6) {
        weekendDepartures += 1
      }
    }
    const season = inferSeason(trip.start_date)
    if (season) seasonCounts[season].tripCount += 1
  }

  for (const place of filteredPlaces) {
    const season = inferSeason(place.visited_on)
    if (season) seasonCounts[season].placeCount += 1
  }

  const totalEvents = SEASON_ORDER.reduce(
    (sum, item) => sum + seasonCounts[item.season].tripCount + seasonCounts[item.season].placeCount,
    0,
  )

  const breakdown: SeasonalFootprintBreakdown[] = SEASON_ORDER.map(({ season, label }) => {
    const { tripCount, placeCount } = seasonCounts[season]
    const total = tripCount + placeCount
    return {
      season,
      label,
      tripCount,
      placeCount,
      total,
      percentage: totalEvents > 0 ? Math.round((total / totalEvents) * 100) : 0,
    }
  })

  let dominantSeason: SeasonKey | null = null
  let quietestSeason: SeasonKey | null = null
  if (totalEvents > 0) {
    let maxEntry = breakdown[0]!
    let minEntry = breakdown[0]!
    for (const entry of breakdown) {
      if (entry.total > maxEntry.total) maxEntry = entry
      if (entry.total < minEntry.total) minEntry = entry
    }
    dominantSeason = maxEntry.season
    quietestSeason = minEntry.season
  }

  const seasonDiversityCount = breakdown.filter((b) => b.total > 0).length
  const weekendDepartureRate =
    validTripDates > 0 ? Math.round((weekendDepartures / validTripDates) * 100) : 0
  const averageTripDays =
    filteredTrips.length > 0 ? Math.round((totalDays / filteredTrips.length) * 10) / 10 : 0

  return {
    dominantSeason,
    quietestSeason,
    weekendDepartureRate,
    averageTripDays,
    seasonDiversityCount,
    breakdown,
  }
}

export interface CityTransitionEdge {
  from: string
  to: string
  count: number
  latestDate: string
}

export interface CityTransitionSummary {
  orderedRoute: string[]
  transitions: CityTransitionEdge[]
  uniqueCityCount: number
  totalTransitions: number
}

export function buildCityTransitionSummary(
  trips: readonly Trip[],
  options?: TravelFootprintStatsOptions,
): CityTransitionSummary {
  const { filteredTrips } = filterByOptions(trips, [], options)
  const datedTrips = filteredTrips
    .map((trip) => ({
      city: trip.destination.trim(),
      date: trip.start_date.trim(),
      parsed: parseIsoDateUtc(trip.start_date),
      id: trip.id,
    }))
    .filter((item) => item.city.length > 0 && item.parsed !== null)
    .sort((a, b) => a.parsed!.ms - b.parsed!.ms || a.id - b.id)

  const orderedRoute: string[] = []
  const uniqueCities = new Set<string>()
  const edgeMap = new Map<string, CityTransitionEdge>()
  let totalTransitions = 0

  for (const item of datedTrips) {
    uniqueCities.add(item.city)
    const prevCity = orderedRoute[orderedRoute.length - 1]
    if (prevCity !== item.city) {
      orderedRoute.push(item.city)
      if (prevCity) {
        totalTransitions += 1
        const key = `${prevCity}->${item.city}`
        const existing = edgeMap.get(key)
        if (!existing) {
          edgeMap.set(key, {
            from: prevCity,
            to: item.city,
            count: 1,
            latestDate: item.date,
          })
        } else {
          existing.count += 1
          if (item.date > existing.latestDate) existing.latestDate = item.date
        }
      }
    }
  }

  const transitions = [...edgeMap.values()].sort(
    (a, b) =>
      b.count - a.count
      || b.latestDate.localeCompare(a.latestDate)
      || a.from.localeCompare(b.from, 'zh-CN')
      || a.to.localeCompare(b.to, 'zh-CN'),
  )

  return {
    orderedRoute,
    transitions,
    uniqueCityCount: uniqueCities.size,
    totalTransitions,
  }
}

export interface FootprintBadgeProgress {
  id: string
  title: string
  description: string
  current: number
  target: number
  progressPct: number
  unlocked: boolean
}

export function evaluateFootprintBadgeProgress(
  stats: TravelFootprintStats,
): FootprintBadgeProgress[] {
  const specs: Array<{
    id: string
    title: string
    description: string
    current: number
    target: number
  }> = [
    {
      id: 'first_trip',
      title: '初次出发',
      description: '完成或规划第 1 次旅行',
      current: stats.totalTrips,
      target: 1,
    },
    {
      id: 'city_explorer_5',
      title: '五城漫游',
      description: '累计点亮 5 座城市',
      current: stats.totalCities,
      target: 5,
    },
    {
      id: 'city_explorer_10',
      title: '十城足迹',
      description: '累计点亮 10 座城市',
      current: stats.totalCities,
      target: 10,
    },
    {
      id: 'region_hopper_3',
      title: '跨区旅人',
      description: '足迹覆盖 3 个不同区域',
      current: stats.totalRegions,
      target: 3,
    },
    {
      id: 'photo_collector_50',
      title: '光影收藏家',
      description: '累计记录 50 张旅途照片',
      current: stats.totalPhotos,
      target: 50,
    },
    {
      id: 'trip_days_30',
      title: '月度远行',
      description: '累计旅行天数达到 30 天',
      current: stats.totalTripDays,
      target: 30,
    },
  ]

  return specs.map((spec) => {
    const safeCurrent = Math.max(0, spec.current)
    const progressPct = Math.min(100, Math.round((safeCurrent / spec.target) * 100))
    return {
      ...spec,
      current: safeCurrent,
      progressPct,
      unlocked: safeCurrent >= spec.target,
    }
  })
}

export interface QuarterlyFootprintDensity {
  quarter: string
  year: string
  q: 1 | 2 | 3 | 4
  tripCount: number
  placeCount: number
  cityCount: number
  photoCount: number
  totalDays: number
  totalEvents: number
}

export interface FootprintQuarterlyDensitySummary {
  quarters: QuarterlyFootprintDensity[]
  peakQuarter: string | null
  totalQuarters: number
}

export function computeFootprintDensityByQuarter(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): FootprintQuarterlyDensitySummary {
  const yearFilter = options?.year?.trim() ? options.year.trim() : 'all'
  const authorFilter: FootprintAuthorFilter = options?.author ?? 'all'

  const filteredTrips = trips.filter((t) => {
    if (authorFilter !== 'all' && t.author !== authorFilter) return false
    if (yearFilter !== 'all' && extractYearPrefix(t.start_date) !== yearFilter) return false
    return true
  })
  const filteredPlaces = places.filter((p) => {
    if (authorFilter !== 'all' && p.author !== authorFilter) return false
    if (yearFilter !== 'all' && extractYearPrefix(p.visited_on) !== yearFilter) return false
    return true
  })

  const bucketMap = new Map<
    string,
    {
      year: string
      q: 1 | 2 | 3 | 4
      tripCount: number
      placeCount: number
      cities: Set<string>
      photoCount: number
      totalDays: number
    }
  >()

  const ensureBucket = (yearNum: number, monthNum: number) => {
    const q = (Math.floor((monthNum - 1) / 3) + 1) as 1 | 2 | 3 | 4
    const year = String(yearNum)
    const key = `${year}-Q${q}`
    let bucket = bucketMap.get(key)
    if (!bucket) {
      bucket = {
        year,
        q,
        tripCount: 0,
        placeCount: 0,
        cities: new Set<string>(),
        photoCount: 0,
        totalDays: 0,
      }
      bucketMap.set(key, bucket)
    }
    return bucket
  }

  for (const trip of filteredTrips) {
    const parsed = parseIsoDateUtc(trip.start_date)
    if (!parsed) continue
    const bucket = ensureBucket(parsed.year, parsed.month)
    bucket.tripCount += 1
    bucket.totalDays += computeTripDurationDays(trip.start_date, trip.end_date)
    const city = (trip.destination || '').trim()
    if (city) bucket.cities.add(city)
  }

  for (const place of filteredPlaces) {
    const parsed = parseIsoDateUtc(place.visited_on)
    if (!parsed) continue
    const bucket = ensureBucket(parsed.year, parsed.month)
    bucket.placeCount += 1
    const photos = typeof place.photo_count === 'number' && place.photo_count > 0 ? place.photo_count : 0
    bucket.photoCount += photos
    const city = (place.city || '').trim()
    if (city) bucket.cities.add(city)
  }

  const quarters: QuarterlyFootprintDensity[] = [...bucketMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([quarter, b]) => ({
      quarter,
      year: b.year,
      q: b.q,
      tripCount: b.tripCount,
      placeCount: b.placeCount,
      cityCount: b.cities.size,
      photoCount: b.photoCount,
      totalDays: b.totalDays,
      totalEvents: b.tripCount + b.placeCount,
    }))

  let peakQuarter: string | null = null
  let maxEvents = -1
  for (const item of quarters) {
    if (item.totalEvents > maxEvents) {
      maxEvents = item.totalEvents
      peakQuarter = item.quarter
    }
  }

  return {
    quarters,
    peakQuarter,
    totalQuarters: quarters.length,
  }
}

export interface FootprintGapPeriod {
  startDate: string
  endDate: string
  gapDays: number
  fromLabel: string
  toLabel: string
}

export interface FootprintGapSummary {
  gaps: FootprintGapPeriod[]
  longestGap: FootprintGapPeriod | null
  averageGapDays: number | null
}

export function summarizeFootprintGapPeriods(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  minGapDays = 30,
): FootprintGapSummary {
  const threshold = Math.max(1, Math.floor(minGapDays))
  const events: Array<{ date: string; ms: number; label: string }> = []

  for (const trip of trips) {
    const parsed = parseIsoDateUtc(trip.start_date)
    if (!parsed) continue
    const label = (trip.destination || trip.title || '旅行').trim()
    events.push({ date: trip.start_date.trim(), ms: parsed.ms, label })
  }

  for (const place of places) {
    const parsed = parseIsoDateUtc(place.visited_on)
    if (!parsed) continue
    const label = (place.city || place.name || '足迹').trim()
    events.push({ date: place.visited_on.trim(), ms: parsed.ms, label })
  }

  events.sort((a, b) => a.ms - b.ms)

  const gaps: FootprintGapPeriod[] = []
  for (let i = 1; i < events.length; i += 1) {
    const prev = events[i - 1]
    const curr = events[i]
    const gapDays = Math.round((curr.ms - prev.ms) / DAY_MS)
    if (gapDays >= threshold) {
      gaps.push({
        startDate: prev.date,
        endDate: curr.date,
        gapDays,
        fromLabel: prev.label,
        toLabel: curr.label,
      })
    }
  }

  let longestGap: FootprintGapPeriod | null = null
  let totalGapDays = 0
  for (const g of gaps) {
    totalGapDays += g.gapDays
    if (!longestGap || g.gapDays > longestGap.gapDays) {
      longestGap = g
    }
  }

  return {
    gaps,
    longestGap,
    averageGapDays: gaps.length > 0 ? Math.round(totalGapDays / gaps.length) : null,
  }
}

export interface FootprintHighlightEntry {
  kind: 'trip' | 'place'
  date: string
  title: string
  city: string
  region: string
  author: string
  photoCount: number
  days: number
}

export interface FootprintHighlightTimelineOptions extends TravelFootprintStatsOptions {
  limit?: number
}

export function buildFootprintHighlightTimeline(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: FootprintHighlightTimelineOptions,
): FootprintHighlightEntry[] {
  const yearFilter = options?.year?.trim() ? options.year.trim() : 'all'
  const authorFilter: FootprintAuthorFilter = options?.author ?? 'all'
  const entries: Array<FootprintHighlightEntry & { ms: number }> = []

  for (const trip of trips) {
    if (authorFilter !== 'all' && trip.author !== authorFilter) continue
    if (yearFilter !== 'all' && extractYearPrefix(trip.start_date) !== yearFilter) continue
    const parsed = parseIsoDateUtc(trip.start_date)
    if (!parsed) continue
    const city = (trip.destination || '').trim()
    entries.push({
      kind: 'trip',
      date: trip.start_date.trim(),
      title: (trip.title || city || '未命名行程').trim(),
      city,
      region: city ? inferRegion(city) : '未知区域',
      author: trip.author,
      photoCount: 0,
      days: computeTripDurationDays(trip.start_date, trip.end_date),
      ms: parsed.ms,
    })
  }

  for (const place of places) {
    if (authorFilter !== 'all' && place.author !== authorFilter) continue
    if (yearFilter !== 'all' && extractYearPrefix(place.visited_on) !== yearFilter) continue
    const parsed = parseIsoDateUtc(place.visited_on)
    if (!parsed) continue
    const city = (place.city || '').trim()
    const photos = typeof place.photo_count === 'number' && place.photo_count > 0 ? place.photo_count : 0
    entries.push({
      kind: 'place',
      date: place.visited_on.trim(),
      title: (place.name || city || '未命名足迹').trim(),
      city,
      region: city ? inferRegion(city) : '未知区域',
      author: place.author,
      photoCount: photos,
      days: 1,
      ms: parsed.ms,
    })
  }

  entries.sort((a, b) => a.ms - b.ms || (a.kind === 'trip' ? -1 : 1))
  const mapped = entries.map(({ ms: _ms, ...rest }) => rest)
  if (options?.limit && options.limit > 0) {
    return mapped.slice(0, Math.floor(options.limit))
  }
  return mapped
}

export type TripDurationTierKey = 'weekend' | 'short' | 'medium' | 'long'

export interface TripDurationTierBucket {
  tier: TripDurationTierKey
  label: string
  count: number
  percentage: number
  totalDays: number
}

export interface TripDurationTiersSummary {
  totalTrips: number
  averageDays: number
  dominantTier: TripDurationTierKey | null
  tiers: TripDurationTierBucket[]
}

export function computeTripDurationTiers(
  trips: readonly Trip[],
  options?: TravelFootprintStatsOptions,
): TripDurationTiersSummary {
  const { filteredTrips } = filterByOptions(trips, [], options)
  const buckets: Record<TripDurationTierKey, { label: string; count: number; totalDays: number }> = {
    weekend: { label: '短途周末 (1-3天)', count: 0, totalDays: 0 },
    short: { label: '小长假 (4-7天)', count: 0, totalDays: 0 },
    medium: { label: '中长途 (8-14天)', count: 0, totalDays: 0 },
    long: { label: '深度远行 (15天+)', count: 0, totalDays: 0 },
  }

  let totalDaysAll = 0
  for (const trip of filteredTrips) {
    const days = computeTripDurationDays(trip.start_date, trip.end_date)
    totalDaysAll += days
    const key: TripDurationTierKey =
      days <= 3 ? 'weekend' : days <= 7 ? 'short' : days <= 14 ? 'medium' : 'long'
    buckets[key].count += 1
    buckets[key].totalDays += days
  }

  const totalTrips = filteredTrips.length
  const order: TripDurationTierKey[] = ['weekend', 'short', 'medium', 'long']
  const tiers: TripDurationTierBucket[] = order.map((tier) => ({
    tier,
    label: buckets[tier].label,
    count: buckets[tier].count,
    percentage: totalTrips > 0 ? Math.round((buckets[tier].count / totalTrips) * 100) : 0,
    totalDays: buckets[tier].totalDays,
  }))

  let dominantTier: TripDurationTierKey | null = null
  let maxCount = 0
  for (const item of tiers) {
    if (item.count > maxCount) {
      maxCount = item.count
      dominantTier = item.tier
    }
  }

  return {
    totalTrips,
    averageDays: totalTrips > 0 ? Math.round((totalDaysAll / totalTrips) * 10) / 10 : 0,
    dominantTier,
    tiers,
  }
}

export interface RegionClusterDensityEntry {
  region: string
  cityCount: number
  totalEvents: number
  eventsPerCity: number
  topCity: string | null
}

export function buildCityClusterDensity(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): RegionClusterDensityEntry[] {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const regionMap = new Map<string, Map<string, number>>()

  const record = (rawCity: string) => {
    const city = rawCity.trim()
    if (!city) return
    const region = inferRegion(city)
    let cityCounts = regionMap.get(region)
    if (!cityCounts) {
      cityCounts = new Map<string, number>()
      regionMap.set(region, cityCounts)
    }
    cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1)
  }

  for (const trip of filteredTrips) record(trip.destination)
  for (const place of filteredPlaces) record(place.city)

  const result: RegionClusterDensityEntry[] = []
  for (const [region, cityCounts] of regionMap.entries()) {
    let totalEvents = 0
    let topCity: string | null = null
    let topCount = 0
    for (const [city, count] of cityCounts.entries()) {
      totalEvents += count
      if (count > topCount || (count === topCount && topCity && city.localeCompare(topCity, 'zh-CN') < 0)) {
        topCount = count
        topCity = city
      }
    }
    const cityCount = cityCounts.size
    result.push({
      region,
      cityCount,
      totalEvents,
      eventsPerCity: cityCount > 0 ? Math.round((totalEvents / cityCount) * 100) / 100 : 0,
      topCity,
    })
  }

  return result.sort(
    (a, b) =>
      b.eventsPerCity - a.eventsPerCity
      || b.totalEvents - a.totalEvents
      || a.region.localeCompare(b.region, 'zh-CN'),
  )
}

export interface YearlySeasonCountEntry {
  year: string
  spring: number
  summer: number
  autumn: number
  winter: number
  total: number
  dominantSeason: SeasonKey | null
}

export interface MultiYearSeasonalComparison {
  years: YearlySeasonCountEntry[]
  peakYearSeason: { year: string; season: SeasonKey; total: number } | null
}

export function compareSeasonalTrendsByYear(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: Omit<TravelFootprintStatsOptions, 'year'>,
): MultiYearSeasonalComparison {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, {
    author: options?.author,
  })

  const yearMap = new Map<string, Record<SeasonKey, number>>()

  const record = (dateStr: string) => {
    const parsed = parseIsoDateUtc(dateStr)
    const season = inferSeason(dateStr)
    if (!parsed || !season) return
    const year = String(parsed.year)
    let counts = yearMap.get(year)
    if (!counts) {
      counts = { spring: 0, summer: 0, autumn: 0, winter: 0 }
      yearMap.set(year, counts)
    }
    counts[season] += 1
  }

  for (const trip of filteredTrips) record(trip.start_date)
  for (const place of filteredPlaces) record(place.visited_on)

  let peakYearSeason: { year: string; season: SeasonKey; total: number } | null = null

  const years: YearlySeasonCountEntry[] = [...yearMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, counts]) => {
      const total = counts.spring + counts.summer + counts.autumn + counts.winter
      let dominantSeason: SeasonKey | null = null
      let maxCount = 0
      for (const { season } of SEASON_ORDER) {
        const count = counts[season]
        if (count > maxCount) {
          maxCount = count
          dominantSeason = season
        }
        if (
          count > 0
          && (!peakYearSeason || count > peakYearSeason.total)
        ) {
          peakYearSeason = { year, season, total: count }
        }
      }
      return {
        year,
        spring: counts.spring,
        summer: counts.summer,
        autumn: counts.autumn,
        winter: counts.winter,
        total,
        dominantSeason,
      }
    })

  return {
    years,
    peakYearSeason,
  }
}

export interface TravelAnniversaryEntry {
  kind: 'trip' | 'place'
  title: string
  city: string
  originalDate: string
  yearsAgo: number
  daysOffset: number
}

export interface TravelAnniversarySummary {
  referenceDate: string
  windowDays: number
  anniversaries: TravelAnniversaryEntry[]
}

export function detectTravelAnniversaries(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  referenceDate: string,
  windowDays = 14,
  options?: TravelFootprintStatsOptions,
): TravelAnniversarySummary {
  const ref = parseIsoDateUtc(referenceDate)
  const clampedWindow = Math.max(0, Math.min(90, Math.floor(windowDays)))
  if (!ref) {
    return {
      referenceDate: referenceDate.trim(),
      windowDays: clampedWindow,
      anniversaries: [],
    }
  }

  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const anniversaries: TravelAnniversaryEntry[] = []

  const checkEvent = (kind: 'trip' | 'place', title: string, city: string, rawDate: string) => {
    const parsed = parseIsoDateUtc(rawDate)
    if (!parsed) return
    const yearsAgo = ref.year - parsed.year
    if (yearsAgo < 1) return

    // Compute anniversary date in reference year (handle Feb 29 -> Feb 28 in non-leap years)
    let annivMs = Date.UTC(ref.year, parsed.month - 1, parsed.day)
    const check = new Date(annivMs)
    if (check.getUTCMonth() !== parsed.month - 1) {
      annivMs = Date.UTC(ref.year, parsed.month - 1, 28)
    }

    const daysOffset = Math.round((annivMs - ref.ms) / DAY_MS)
    if (Math.abs(daysOffset) <= clampedWindow) {
      anniversaries.push({
        kind,
        title: title.trim() || city.trim() || '未命名足迹',
        city: city.trim() || '未知城市',
        originalDate: rawDate.trim(),
        yearsAgo,
        daysOffset,
      })
    }
  }

  for (const trip of filteredTrips) {
    checkEvent('trip', trip.title, trip.destination, trip.start_date)
  }
  for (const place of filteredPlaces) {
    checkEvent('place', place.name, place.city, place.visited_on)
  }

  anniversaries.sort(
    (a, b) =>
      Math.abs(a.daysOffset) - Math.abs(b.daysOffset)
      || b.yearsAgo - a.yearsAgo
      || a.originalDate.localeCompare(b.originalDate),
  )

  return {
    referenceDate: referenceDate.trim(),
    windowDays: clampedWindow,
    anniversaries,
  }
}

export interface FootprintConsistencyIndex {
  score: number
  grade: 'S' | 'A' | 'B' | 'C' | 'D'
  activeMonths: number
  spanMonths: number
  activeMonthRatio: number
  seasonalCoverageCount: number
}

export function computeFootprintConsistencyIndex(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  options?: TravelFootprintStatsOptions,
): FootprintConsistencyIndex {
  const { filteredTrips, filteredPlaces } = filterByOptions(trips, places, options)
  const monthIndices = new Set<number>()
  const seasons = new Set<SeasonKey>()

  const record = (dateStr: string) => {
    const parsed = parseIsoDateUtc(dateStr)
    if (!parsed) return
    monthIndices.add(parsed.year * 12 + (parsed.month - 1))
    const season = inferSeason(dateStr)
    if (season) seasons.add(season)
  }

  for (const trip of filteredTrips) record(trip.start_date)
  for (const place of filteredPlaces) record(place.visited_on)

  if (monthIndices.size === 0) {
    return {
      score: 0,
      grade: 'D',
      activeMonths: 0,
      spanMonths: 0,
      activeMonthRatio: 0,
      seasonalCoverageCount: 0,
    }
  }

  const sortedMonths = [...monthIndices].sort((a, b) => a - b)
  const minMonth = sortedMonths[0]!
  const maxMonth = sortedMonths[sortedMonths.length - 1]!
  const spanMonths = Math.max(1, maxMonth - minMonth + 1)
  const activeMonths = sortedMonths.length
  const activeMonthRatio = Math.round((activeMonths / spanMonths) * 1000) / 1000
  const seasonalCoverageCount = seasons.size

  const revisits = analyzeCityRevisits(filteredTrips, filteredPlaces)
  const revisitComponent = (revisits.revisitRate / 100) * 20
  const monthComponent = activeMonthRatio * 50
  const seasonComponent = (seasonalCoverageCount / 4) * 30

  const score = Math.min(100, Math.max(0, Math.round(monthComponent + seasonComponent + revisitComponent)))
  const grade: FootprintConsistencyIndex['grade'] =
    score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 50 ? 'B' : score >= 30 ? 'C' : 'D'

  return {
    score,
    grade,
    activeMonths,
    spanMonths,
    activeMonthRatio,
    seasonalCoverageCount,
  }
}


// --- Consolidated from travel-footprint-v5.ts, v6.ts, v7.ts ---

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

export interface FootprintBadge {
  id: string
  title: string
  description: string
  unlocked: boolean
  progress: number
  current: number
  target: number
}

export interface FavoriteSeasonMetric {
  season: SeasonKey
  label: string
  count: number
}

export interface SeasonalCadenceSummary {
  favoriteSeason: FavoriteSeasonMetric | null
  activeSeasonsCount: number
  activeMonthsCount: number
  currentMonthlyStreak: number
}

export interface CompanionSynergySummary {
  sharedCitiesCount: number
  sharedCities: string[]
  tangwzUniqueCities: number
  lixqUniqueCities: number
  synergyRate: number
}

export interface TravelFootprintV6Insights {
  badges: FootprintBadge[]
  unlockedBadgeCount: number
  cadence: SeasonalCadenceSummary
  synergy: CompanionSynergySummary
}

const SEASON_LABELS: Record<SeasonKey, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
}

function resolveSeasonFromMonth(monthNum: number): SeasonKey {
  if (monthNum >= 3 && monthNum <= 5) return 'spring'
  if (monthNum >= 6 && monthNum <= 8) return 'summer'
  if (monthNum >= 9 && monthNum <= 11) return 'autumn'
  return 'winter'
}

function normalizeCity(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function buildBadge(
  id: string,
  title: string,
  description: string,
  current: number,
  target: number,
): FootprintBadge {
  const safeCurrent = Math.max(0, current)
  const safeTarget = Math.max(1, target)
  const unlocked = safeCurrent >= safeTarget
  const progress = Math.min(100, Math.round((safeCurrent / safeTarget) * 100))
  return {
    id,
    title,
    description,
    unlocked,
    progress,
    current: safeCurrent,
    target: safeTarget,
  }
}

export function buildTravelFootprintV6Insights(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV6Insights {
  // 1. Seasonal & monthly cadence
  const seasonCounts = new Map<SeasonKey, number>([
    ['spring', 0],
    ['summer', 0],
    ['autumn', 0],
    ['winter', 0],
  ])
  const monthSet = new Set<string>()

  const recordDate = (dateStr: string) => {
    const mk = extractMonthKey(dateStr)
    if (!mk) return
    monthSet.add(mk)
    const monthNum = Number(mk.slice(5, 7))
    if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12) {
      const season = resolveSeasonFromMonth(monthNum)
      seasonCounts.set(season, (seasonCounts.get(season) ?? 0) + 1)
    }
  }

  for (const t of trips) recordDate(t.start_date)
  for (const p of places) recordDate(p.visited_on)

  let favoriteSeason: FavoriteSeasonMetric | null = null
  let activeSeasonsCount = 0
  for (const [season, count] of seasonCounts.entries()) {
    if (count > 0) {
      activeSeasonsCount += 1
      if (!favoriteSeason || count > favoriteSeason.count) {
        favoriteSeason = {
          season,
          label: SEASON_LABELS[season],
          count,
        }
      }
    }
  }

  const sortedMonths = [...monthSet].sort()
  let currentMonthlyStreak = 0
  if (sortedMonths.length > 0) {
    currentMonthlyStreak = 1
    for (let i = sortedMonths.length - 1; i > 0; i -= 1) {
      if (nextMonthKey(sortedMonths[i - 1]!) === sortedMonths[i]) {
        currentMonthlyStreak += 1
      } else {
        break
      }
    }
  }

  // 2. Companion city co-occurrence & synergy
  const tangwzCities = new Set<string>()
  const lixqCities = new Set<string>()
  const allCities = new Set<string>()

  const recordCity = (author: string | undefined, rawCity: string | null | undefined) => {
    const city = normalizeCity(rawCity)
    if (!city) return
    allCities.add(city)
    if (author === 'tangwz') tangwzCities.add(city)
    else if (author === 'lixq') lixqCities.add(city)
  }

  for (const t of trips) recordCity(t.author, t.destination)
  for (const p of places) recordCity(p.author, p.city)

  const sharedCities: string[] = []
  for (const city of allCities) {
    if (tangwzCities.has(city) && lixqCities.has(city)) {
      sharedCities.push(city)
    }
  }
  sharedCities.sort((a, b) => a.localeCompare(b, 'zh-CN'))

  const tangwzUniqueCities = [...tangwzCities].filter((c) => !lixqCities.has(c)).length
  const lixqUniqueCities = [...lixqCities].filter((c) => !tangwzCities.has(c)).length
  const synergyRate = allCities.size > 0
    ? Math.round((sharedCities.length / allCities.size) * 100)
    : 0

  // 3. Milestone badges
  const richMemories = places.filter(
    (p) => typeof p.note === 'string' && p.note.trim().length > 0 && (p.photo_count ?? 0) > 0,
  ).length

  const badges: FootprintBadge[] = [
    buildBadge('first-trip', '初次启程', '完成第 1 次旅行记录', stats.totalTrips, 1),
    buildBadge('ten-cities', '十城漫游', '点亮 10 座不同城市', stats.totalCities, 10),
    buildBadge('all-seasons', '四季足迹', '在春夏秋冬四个季节均有足迹', activeSeasonsCount, 4),
    buildBadge('shared-cities', '双人共鸣', '两人共同打卡至少 3 座城市', sharedCities.length, 3),
    buildBadge('memory-keeper', '图文记忆官', '记录 5 处图文并茂的足迹', richMemories, 5),
    buildBadge('hundred-days', '百日同行', '累计旅行天数达到 100 天', stats.totalTripDays, 100),
  ]

  const unlockedBadgeCount = badges.filter((b) => b.unlocked).length

  return {
    badges,
    unlockedBadgeCount,
    cadence: {
      favoriteSeason,
      activeSeasonsCount,
      activeMonthsCount: sortedMonths.length,
      currentMonthlyStreak,
    },
    synergy: {
      sharedCitiesCount: sharedCities.length,
      sharedCities,
      tangwzUniqueCities,
      lixqUniqueCities,
      synergyRate,
    },
  }
}

export function formatFootprintV6Digest(
  insights: TravelFootprintV6Insights,
): string {
  const parts: string[] = [
    `徽章解锁：${insights.unlockedBadgeCount}/${insights.badges.length}`,
  ]
  if (insights.cadence.favoriteSeason) {
    parts.push(
      `偏爱季节：${insights.cadence.favoriteSeason.label}（${insights.cadence.favoriteSeason.count} 次）`,
    )
  }
  if (insights.synergy.sharedCitiesCount > 0) {
    parts.push(
      `共同城市：${insights.synergy.sharedCitiesCount} 座（共鸣度 ${insights.synergy.synergyRate}%）`,
    )
  }
  return parts.join(' · ')
}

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
