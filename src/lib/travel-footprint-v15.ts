import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildProvinceCoverage,
  buildTravelFootprintV14Report,
  evaluateFootprintBadges,
  type FootprintBadge,
  type ProvinceCoverageItem,
  type TravelFootprintV14Report,
} from './travel-footprint-v14.ts'

export {
  buildProvinceCoverage,
  evaluateFootprintBadges,
  type FootprintBadge,
  type ProvinceCoverageItem,
  type TravelFootprintV14Report,
}

export interface YearlyTravelSummary {
  year: string
  tripCount: number
  placeCount: number
  photoCount: number
  provinces: string[]
  cities: string[]
  mostActiveProvince: string | null
}

export interface CityFootprintItem {
  city: string
  province: string | null
  tripCount: number
  placeCount: number
  photoCount: number
  years: string[]
  activityScore: number
}

export interface TravelFootprintV15Report {
  v14: TravelFootprintV14Report
  yearlyTimeline: YearlyTravelSummary[]
  topCities: CityFootprintItem[]
  totalCities: number
  activeYearsCount: number
}

function extractYear(dateStr: string | null | undefined): string | null {
  if (!dateStr || dateStr.length < 4) return null
  const match = /^(\d{4})/.exec(dateStr)
  return match ? match[1] : null
}

function getPhotoCount(item: { photos?: unknown[]; photo_count?: number }): number {
  if (Array.isArray(item.photos)) return item.photos.length
  return typeof item.photo_count === 'number' && Number.isFinite(item.photo_count)
    ? Math.max(0, item.photo_count)
    : 0
}

export function buildYearlyTravelTimeline(
  trips: Trip[],
  places: PlaceSummary[],
): YearlyTravelSummary[] {
  const map = new Map<
    string,
    {
      tripCount: number
      placeCount: number
      photoCount: number
      provinces: Map<string, number>
      cities: Set<string>
    }
  >()

  const ensureYear = (year: string) => {
    let bucket = map.get(year)
    if (!bucket) {
      bucket = {
        tripCount: 0,
        placeCount: 0,
        photoCount: 0,
        provinces: new Map(),
        cities: new Set(),
      }
      map.set(year, bucket)
    }
    return bucket
  }

  for (const trip of trips) {
    const t = trip as Trip & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    const year = extractYear(t.start_date)
    if (!year) continue
    const bucket = ensureYear(year)
    bucket.tripCount += 1
    bucket.photoCount += getPhotoCount(t)
    if (t.province?.trim()) {
      const prov = t.province.trim()
      bucket.provinces.set(prov, (bucket.provinces.get(prov) ?? 0) + 2)
    }
    if (t.city?.trim()) bucket.cities.add(t.city.trim())
  }

  for (const place of places) {
    const p = place as PlaceSummary & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    const year = extractYear(p.visited_on)
    if (!year) continue
    const bucket = ensureYear(year)
    bucket.placeCount += 1
    bucket.photoCount += getPhotoCount(p)
    if (p.province?.trim()) {
      const prov = p.province.trim()
      bucket.provinces.set(prov, (bucket.provinces.get(prov) ?? 0) + 1)
    }
    if (p.city?.trim()) bucket.cities.add(p.city.trim())
  }

  const summaries: YearlyTravelSummary[] = []
  for (const [year, bucket] of map.entries()) {
    const sortedProvinces = [...bucket.provinces.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )
    summaries.push({
      year,
      tripCount: bucket.tripCount,
      placeCount: bucket.placeCount,
      photoCount: bucket.photoCount,
      provinces: sortedProvinces.map(([prov]) => prov),
      cities: [...bucket.cities].sort(),
      mostActiveProvince: sortedProvinces[0]?.[0] ?? null,
    })
  }

  return summaries.sort((a, b) => b.year.localeCompare(a.year))
}

export function buildCityFootprintRanking(
  trips: Trip[],
  places: PlaceSummary[],
  limit?: number,
): CityFootprintItem[] {
  const map = new Map<
    string,
    {
      city: string
      province: string | null
      tripCount: number
      placeCount: number
      photoCount: number
      years: Set<string>
    }
  >()

  const ensureCity = (city: string, province?: string) => {
    const key = city.trim()
    let bucket = map.get(key)
    if (!bucket) {
      bucket = {
        city: key,
        province: province?.trim() || null,
        tripCount: 0,
        placeCount: 0,
        photoCount: 0,
        years: new Set(),
      }
      map.set(key, bucket)
    } else if (!bucket.province && province?.trim()) {
      bucket.province = province.trim()
    }
    return bucket
  }

  for (const trip of trips) {
    const t = trip as Trip & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    const city = t.city?.trim()
    if (!city) continue
    const bucket = ensureCity(city, t.province)
    bucket.tripCount += 1
    bucket.photoCount += getPhotoCount(t)
    const year = extractYear(t.start_date)
    if (year) bucket.years.add(year)
  }

  for (const place of places) {
    const p = place as PlaceSummary & {
      province?: string
      city?: string
      photos?: unknown[]
      photo_count?: number
    }
    const city = p.city?.trim()
    if (!city) continue
    const bucket = ensureCity(city, p.province)
    bucket.placeCount += 1
    bucket.photoCount += getPhotoCount(p)
    const year = extractYear(p.visited_on)
    if (year) bucket.years.add(year)
  }

  const ranked: CityFootprintItem[] = [...map.values()]
    .map((bucket) => ({
      city: bucket.city,
      province: bucket.province,
      tripCount: bucket.tripCount,
      placeCount: bucket.placeCount,
      photoCount: bucket.photoCount,
      years: [...bucket.years].sort(),
      activityScore: bucket.tripCount * 2 + bucket.placeCount,
    }))
    .sort(
      (a, b) =>
        b.activityScore - a.activityScore ||
        b.photoCount - a.photoCount ||
        a.city.localeCompare(b.city),
    )

  if (typeof limit === 'number' && limit >= 0) {
    return ranked.slice(0, limit)
  }
  return ranked
}

export function buildTravelFootprintV15Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
): TravelFootprintV15Report {
  const v14 = buildTravelFootprintV14Report(trips, places, stats)
  const yearlyTimeline = buildYearlyTravelTimeline(trips, places)
  const allCities = buildCityFootprintRanking(trips, places)

  return {
    v14,
    yearlyTimeline,
    topCities: allCities.slice(0, 10),
    totalCities: allCities.length,
    activeYearsCount: yearlyTimeline.length,
  }
}

export function formatTravelFootprintV15Summary(
  report: TravelFootprintV15Report,
): string {
  const topCity = report.topCities[0]
  const latestYear = report.yearlyTimeline[0]
  const parts = [
    `累计足迹覆盖 ${report.v14.provinceCoverage.length} 个省份、${report.totalCities} 座城市`,
    `跨越 ${report.activeYearsCount} 个年份`,
    `已解锁 ${report.v14.unlockedBadgeCount}/${report.v14.totalBadgeCount} 枚徽章`,
  ]
  if (topCity) {
    parts.push(`最常到访城市：${topCity.city}（活跃度 ${topCity.activityScore}）`)
  }
  if (latestYear) {
    parts.push(`最近活跃年份：${latestYear.year}（${latestYear.tripCount} 次旅行）`)
  }
  return parts.join('，') + '。'
}

export function exportTravelFootprintV15Markdown(
  report: TravelFootprintV15Report,
): string {
  const lines: string[] = [
    '# 旅行足迹报告 (v15)',
    '',
    formatTravelFootprintV15Summary(report),
    '',
    '## 年度足迹时间线',
  ]

  if (report.yearlyTimeline.length === 0) {
    lines.push('- 暂无年度记录')
  } else {
    for (const item of report.yearlyTimeline) {
      lines.push(
        `- **${item.year}**：${item.tripCount} 次旅行，${item.placeCount} 个地点，${item.photoCount} 张照片（最活跃省份：${item.mostActiveProvince ?? '未知'}）`,
      )
    }
  }

  lines.push('', '## 热门城市排行')
  if (report.topCities.length === 0) {
    lines.push('- 暂无城市记录')
  } else {
    for (const city of report.topCities) {
      const prov = city.province ? ` · ${city.province}` : ''
      lines.push(
        `- **${city.city}**${prov}：${city.tripCount} 次旅行 / ${city.placeCount} 个地点 / 活跃度 ${city.activityScore}`,
      )
    }
  }

  return lines.join('\n')
}
