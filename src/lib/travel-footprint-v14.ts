import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildTravelFootprintV13Report,
  type TravelFootprintV13Report,
} from './travel-footprint-v13.ts'

export interface ProvinceCoverageItem {
  province: string
  tripCount: number
  placeCount: number
  photoCount: number
  cities: string[]
  years: string[]
  activityScore: number
  coverageShare: number
}

export interface FootprintBadge {
  id: string
  title: string
  description: string
  unlocked: boolean
  current: number
  target: number
  progress: number
}

export interface TravelFootprintV14Report {
  v13: TravelFootprintV13Report
  provinceCoverage: ProvinceCoverageItem[]
  topProvince: string | null
  badges: FootprintBadge[]
  unlockedBadgeCount: number
  totalBadgeCount: number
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

export function buildProvinceCoverage(
  trips: Trip[],
  places: PlaceSummary[],
): ProvinceCoverageItem[] {
  const map = new Map<
    string,
    {
      tripCount: number
      placeCount: number
      photoCount: number
      cities: Set<string>
      years: Set<string>
    }
  >()

  const ensureBucket = (province: string) => {
    let bucket = map.get(province)
    if (!bucket) {
      bucket = {
        tripCount: 0,
        placeCount: 0,
        photoCount: 0,
        cities: new Set(),
        years: new Set(),
      }
      map.set(province, bucket)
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
    const province = t.province?.trim()
    if (!province) continue
    const bucket = ensureBucket(province)
    bucket.tripCount += 1
    bucket.photoCount += getPhotoCount(t)
    if (t.city?.trim()) bucket.cities.add(t.city.trim())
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
    const province = p.province?.trim()
    if (!province) continue
    const bucket = ensureBucket(province)
    bucket.placeCount += 1
    bucket.photoCount += getPhotoCount(p)
    if (p.city?.trim()) bucket.cities.add(p.city.trim())
    const year = extractYear(p.visited_on)
    if (year) bucket.years.add(year)
  }

  if (map.size === 0) return []

  let totalActivity = 0
  const rawItems: Array<{
    province: string
    tripCount: number
    placeCount: number
    photoCount: number
    cities: string[]
    years: string[]
    activityScore: number
  }> = []

  for (const [province, bucket] of map.entries()) {
    const activityScore = bucket.tripCount * 2 + bucket.placeCount
    totalActivity += activityScore
    rawItems.push({
      province,
      tripCount: bucket.tripCount,
      placeCount: bucket.placeCount,
      photoCount: bucket.photoCount,
      cities: [...bucket.cities].sort(),
      years: [...bucket.years].sort(),
      activityScore,
    })
  }

  rawItems.sort(
    (a, b) =>
      b.activityScore - a.activityScore ||
      b.photoCount - a.photoCount ||
      a.province.localeCompare(b.province),
  )

  return rawItems.map((item) => ({
    ...item,
    coverageShare:
      totalActivity > 0
        ? Number(((item.activityScore / totalActivity) * 100).toFixed(1))
        : 0,
  }))
}

export function evaluateFootprintBadges(
  v13: TravelFootprintV13Report,
  provinceCoverage: ProvinceCoverageItem[],
  stats: TravelFootprintStats,
): FootprintBadge[] {
  const activeSeasons = v13.seasonalBreakdown.filter(
    (s) => s.tripCount > 0 || s.placeCount > 0,
  ).length
  const totalPhotos = Math.max(
    stats.totalPhotos ?? 0,
    v13.seasonalBreakdown.reduce((sum, s) => sum + s.photoCount, 0),
  )
  const totalTrips = Math.max(
    stats.totalTrips ?? 0,
    v13.seasonalBreakdown.reduce((sum, s) => sum + s.tripCount, 0),
  )
  const provinceCount = provinceCoverage.length

  const makeBadge = (
    id: string,
    title: string,
    description: string,
    current: number,
    target: number,
  ): FootprintBadge => {
    const clamped = Math.max(0, current)
    return {
      id,
      title,
      description,
      unlocked: clamped >= target,
      current: clamped,
      target,
      progress: target > 0 ? Number(Math.min(1, clamped / target).toFixed(2)) : 1,
    }
  }

  return [
    makeBadge(
      'steady-traveler',
      '步履不停',
      '累计完成至少 3 次旅行',
      totalTrips,
      3,
    ),
    makeBadge(
      'multi-province',
      '跨省足迹',
      '足迹覆盖至少 2 个省份或直辖市',
      provinceCount,
      2,
    ),
    makeBadge(
      'all-seasons',
      '四季同行',
      '在春夏秋冬四个季节都有出行记录',
      activeSeasons,
      4,
    ),
    makeBadge(
      'photo-collector',
      '光影记忆',
      '累计记录至少 5 张旅行照片',
      totalPhotos,
      5,
    ),
    makeBadge(
      'cluster-explorer',
      '时段探索者',
      '形成至少 3 个独立出行时段',
      v13.clusterCount,
      3,
    ),
  ]
}

export function formatTravelFootprintV14Summary(
  report: TravelFootprintV14Report,
): string {
  const parts: string[] = []
  parts.push(`共 ${report.v13.clusterCount} 个出行时段`)
  if (report.topProvince) {
    parts.push(`最常前往：${report.topProvince}`)
  }
  parts.push(`徽章解锁：${report.unlockedBadgeCount}/${report.totalBadgeCount}`)
  parts.push(`覆盖省份：${report.provinceCoverage.length} 个`)
  return parts.join(' · ')
}

export function exportTravelFootprintV14Markdown(
  report: TravelFootprintV14Report,
): string {
  const lines: string[] = []
  lines.push('# 旅行足迹报告 (v14)')
  lines.push('')
  lines.push(`> ${formatTravelFootprintV14Summary(report)}`)
  lines.push('')

  lines.push('## 省份覆盖')
  if (report.provinceCoverage.length === 0) {
    lines.push('- 暂无省份记录')
  } else {
    for (const item of report.provinceCoverage) {
      lines.push(
        `- ${item.province}：${item.tripCount} 次行程，${item.placeCount} 个地点，${item.photoCount} 张照片（占比 ${item.coverageShare}%）`,
      )
    }
  }
  lines.push('')

  lines.push('## 足迹徽章')
  for (const badge of report.badges) {
    const mark = badge.unlocked ? '[x]' : '[ ]'
    lines.push(
      `- ${mark} **${badge.title}**（${badge.current}/${badge.target}）— ${badge.description}`,
    )
  }

  return lines.join('\n')
}

export function buildTravelFootprintV14Report(
  trips: Trip[],
  places: PlaceSummary[],
  stats: TravelFootprintStats,
  options: { gapDays?: number } = {},
): TravelFootprintV14Report {
  const v13 = buildTravelFootprintV13Report(trips, places, stats, options)
  const provinceCoverage = buildProvinceCoverage(trips, places)
  const topProvince = provinceCoverage.length > 0 ? provinceCoverage[0].province : null
  const badges = evaluateFootprintBadges(v13, provinceCoverage, stats)
  const unlockedBadgeCount = badges.filter((b) => b.unlocked).length

  return {
    v13,
    provinceCoverage,
    topProvince,
    badges,
    unlockedBadgeCount,
    totalBadgeCount: badges.length,
  }
}
