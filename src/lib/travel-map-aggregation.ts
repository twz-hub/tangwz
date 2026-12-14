import type { PlaceSummary, Trip } from './couple-travel.ts'

export interface TravelMapRecord {
  id: number
  name: string
  destination: string
  date: string
  kind: 'trip' | 'place'
  photoCount: number
  status?: 'planning' | 'completed'
}

export interface DestinationCluster {
  id: string
  destination: string
  region: string
  count: number
  tripCount: number
  placeCount: number
  photoCount: number
  firstDate: string
  lastDate: string
  x: number
  y: number
  radius: number
  records: TravelMapRecord[]
}

export interface RegionGroup {
  region: string
  count: number
  tripCount: number
  placeCount: number
  destinations: string[]
  firstDate: string
  lastDate: string
  x: number
  y: number
}

export interface TravelMapAggregation {
  totalRecords: number
  totalDestinations: number
  totalRegions: number
  totalPhotos: number
  regions: RegionGroup[]
  clusters: DestinationCluster[]
}

export type TravelMapSeason = 'all' | 'spring' | 'summer' | 'autumn' | 'winter'

export interface TravelMapFilterOptions {
  region?: string
  year?: string
  season?: TravelMapSeason
  author?: 'all' | 'tangwz' | 'lixq'
  recordKind?: 'all' | 'trip' | 'place'
  query?: string
}

export interface TravelTrajectoryStop {
  step: number
  id: string
  destination: string
  region: string
  date: string
  kind: 'trip' | 'place'
  name: string
  x: number
  y: number
  legKm: number
  cumulativeKm: number
}

export interface TravelTrajectorySummary {
  stops: TravelTrajectoryStop[]
  totalDistanceKm: number
  farthestCity: string | null
  farthestKm: number
  regionsVisited: string[]
  spanDays: number
}

export interface RegionalCoverageItem {
  region: string
  visitedCities: number
  totalKnownCities: number
  coveragePct: number
  recordCount: number
  photoCount: number
  unlocked: boolean
}

export interface TravelMapCorridor {
  id: string
  from: string
  to: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  count: number
  distanceScore: number
  latestDate: string
}

export type TravelMapHeatTier = 'low' | 'medium' | 'high' | 'peak'

export interface TravelAuthorComparisonItem {
  author: 'tangwz' | 'lixq'
  label: string
  tripCount: number
  placeCount: number
  totalRecords: number
  uniqueCities: number
  totalPhotos: number
  regionsVisited: string[]
  estimatedKm: number
  topCity: string | null
}

export interface TravelAuthorComparison {
  tangwz: TravelAuthorComparisonItem
  lixq: TravelAuthorComparisonItem
  sharedCities: string[]
}

export interface TravelSeasonBreakdownItem {
  season: Exclude<TravelMapSeason, 'all'>
  label: string
  count: number
  tripCount: number
  placeCount: number
  pct: number
}

export interface TravelDensityInsight {
  avgRecordsPerCity: number
  repeatCities: number
  repeatRatePct: number
  busiestYear: string | null
  busiestYearCount: number
  peakSeason: string | null
}

const CITY_COORDS: Record<string, { region: string; x: number; y: number }> = {
  北京: { region: '华北', x: 645, y: 175 },
  天津: { region: '华北', x: 668, y: 192 },
  青岛: { region: '华东', x: 702, y: 235 },
  济南: { region: '华东', x: 662, y: 238 },
  西安: { region: '西北', x: 525, y: 270 },
  成都: { region: '西南', x: 455, y: 328 },
  重庆: { region: '西南', x: 492, y: 338 },
  大理: { region: '西南', x: 395, y: 395 },
  丽江: { region: '西南', x: 388, y: 378 },
  昆明: { region: '西南', x: 418, y: 410 },
  拉萨: { region: '西南', x: 265, y: 338 },
  上海: { region: '华东', x: 728, y: 315 },
  杭州: { region: '华东', x: 708, y: 332 },
  苏州: { region: '华东', x: 714, y: 312 },
  南京: { region: '华东', x: 688, y: 302 },
  黄山: { region: '华东', x: 678, y: 342 },
  武汉: { region: '华中', x: 618, y: 322 },
  长沙: { region: '华中', x: 602, y: 365 },
  厦门: { region: '华南', x: 695, y: 418 },
  福州: { region: '华东', x: 708, y: 395 },
  广州: { region: '华南', x: 615, y: 438 },
  深圳: { region: '华南', x: 632, y: 448 },
  香港: { region: '华南', x: 638, y: 456 },
  澳门: { region: '华南', x: 622, y: 458 },
  海口: { region: '华南', x: 568, y: 492 },
  三亚: { region: '华南', x: 562, y: 515 },
  哈尔滨: { region: '东北', x: 760, y: 88 },
  长春: { region: '东北', x: 752, y: 118 },
  沈阳: { region: '东北', x: 732, y: 145 },
  大连: { region: '东北', x: 722, y: 185 },
  乌鲁木齐: { region: '西北', x: 225, y: 145 },
  兰州: { region: '西北', x: 445, y: 245 },
  东京: { region: '海外', x: 895, y: 265 },
  大阪: { region: '海外', x: 868, y: 282 },
  京都: { region: '海外', x: 874, y: 274 },
  首尔: { region: '海外', x: 815, y: 222 },
  济州岛: { region: '海外', x: 812, y: 258 },
  曼谷: { region: '海外', x: 472, y: 512 },
  新加坡: { region: '海外', x: 518, y: 535 },
  巴黎: { region: '海外', x: 115, y: 165 },
  伦敦: { region: '海外', x: 95, y: 140 },
}

const REGION_CENTERS: Record<string, { x: number; y: number }> = {
  华北: { x: 650, y: 185 },
  华东: { x: 705, y: 315 },
  华中: { x: 610, y: 342 },
  华南: { x: 615, y: 452 },
  西南: { x: 435, y: 365 },
  西北: { x: 410, y: 235 },
  东北: { x: 745, y: 128 },
  海外: { x: 865, y: 275 },
  其他: { x: 500, y: 290 },
}

function hashString(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function inferRegion(destination: string): string {
  const clean = destination.trim()
  if (!clean) return '其他'
  for (const [city, info] of Object.entries(CITY_COORDS)) {
    if (clean.includes(city)) return info.region
  }
  if (/日本|韩国|泰国|新加坡|马来西亚|法国|英国|美国|欧洲|澳洲|新西兰|海外/.test(clean)) return '海外'
  if (/北京|天津|河北|山西|内蒙古/.test(clean)) return '华北'
  if (/上海|江苏|浙江|安徽|福建|江西|山东|台湾/.test(clean)) return '华东'
  if (/河南|湖北|湖南/.test(clean)) return '华中'
  if (/广东|广西|海南|香港|澳门/.test(clean)) return '华南'
  if (/四川|重庆|贵州|云南|西藏/.test(clean)) return '西南'
  if (/陕西|甘肃|青海|宁夏|新疆/.test(clean)) return '西北'
  if (/辽宁|吉林|黑龙江/.test(clean)) return '东北'
  return '其他'
}

export function resolveMapPoint(destination: string, region: string): { x: number; y: number } {
  const clean = destination.trim()
  for (const [city, info] of Object.entries(CITY_COORDS)) {
    if (clean.includes(city)) return { x: info.x, y: info.y }
  }
  const base = REGION_CENTERS[region] ?? REGION_CENTERS['其他']
  const hash = hashString(clean || region)
  const dx = ((hash % 61) - 30)
  const dy = (((hash >>> 8) % 45) - 22)
  return {
    x: Math.max(48, Math.min(952, base.x + dx)),
    y: Math.max(48, Math.min(525, base.y + dy)),
  }
}

export function aggregateTravelMap(trips: Trip[], places: PlaceSummary[]): TravelMapAggregation {
  const records: TravelMapRecord[] = []
  for (const trip of trips) {
    const dest = trip.destination.trim()
    if (!dest) continue
    records.push({
      id: trip.id,
      name: trip.title,
      destination: dest,
      date: trip.start_date,
      kind: 'trip',
      photoCount: 0,
      status: trip.status,
    })
  }
  for (const place of places) {
    const dest = place.city.trim()
    if (!dest) continue
    records.push({
      id: place.id,
      name: place.name,
      destination: dest,
      date: place.visited_on,
      kind: 'place',
      photoCount: place.photo_count ?? 0,
    })
  }

  const clusterMap = new Map<string, DestinationCluster>()
  for (const rec of records) {
    const key = rec.destination.toLowerCase()
    const existing = clusterMap.get(key)
    if (!existing) {
      const region = inferRegion(rec.destination)
      const pt = resolveMapPoint(rec.destination, region)
      clusterMap.set(key, {
        id: key,
        destination: rec.destination,
        region,
        count: 1,
        tripCount: rec.kind === 'trip' ? 1 : 0,
        placeCount: rec.kind === 'place' ? 1 : 0,
        photoCount: rec.photoCount,
        firstDate: rec.date,
        lastDate: rec.date,
        x: pt.x,
        y: pt.y,
        radius: 13,
        records: [rec],
      })
    } else {
      existing.count += 1
      if (rec.kind === 'trip') existing.tripCount += 1
      else existing.placeCount += 1
      existing.photoCount += rec.photoCount
      if (rec.date && (!existing.firstDate || rec.date < existing.firstDate)) existing.firstDate = rec.date
      if (rec.date && (!existing.lastDate || rec.date > existing.lastDate)) existing.lastDate = rec.date
      existing.radius = Math.min(26, 10 + existing.count * 3)
      existing.records.push(rec)
    }
  }

  const clusters = [...clusterMap.values()].sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))

  const regionMap = new Map<string, RegionGroup>()
  for (const cluster of clusters) {
    const existing = regionMap.get(cluster.region)
    if (!existing) {
      const center = REGION_CENTERS[cluster.region] ?? REGION_CENTERS['其他']
      regionMap.set(cluster.region, {
        region: cluster.region,
        count: cluster.count,
        tripCount: cluster.tripCount,
        placeCount: cluster.placeCount,
        destinations: [cluster.destination],
        firstDate: cluster.firstDate,
        lastDate: cluster.lastDate,
        x: center.x,
        y: center.y,
      })
    } else {
      existing.count += cluster.count
      existing.tripCount += cluster.tripCount
      existing.placeCount += cluster.placeCount
      existing.destinations.push(cluster.destination)
      if (cluster.firstDate && (!existing.firstDate || cluster.firstDate < existing.firstDate)) existing.firstDate = cluster.firstDate
      if (cluster.lastDate && (!existing.lastDate || cluster.lastDate > existing.lastDate)) existing.lastDate = cluster.lastDate
    }
  }

  const regions = [...regionMap.values()].sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))
  const totalPhotos = clusters.reduce((sum, item) => sum + item.photoCount, 0)

  return {
    totalRecords: records.length,
    totalDestinations: clusters.length,
    totalRegions: regions.length,
    totalPhotos,
    regions,
    clusters,
  }
}

export function computeClusterHeatTier(count: number, maxCount: number): TravelMapHeatTier {
  if (count <= 0 || maxCount <= 0) return 'low'
  const ratio = count / maxCount
  if (ratio >= 0.8 && count >= 3) return 'peak'
  if (ratio >= 0.5 || count >= 2) return 'high'
  if (ratio >= 0.25) return 'medium'
  return 'low'
}

export function filterTravelMapAggregation(
  trips: Trip[],
  places: PlaceSummary[],
  options: TravelMapFilterOptions = {},
): TravelMapAggregation {
  const year = (options.year ?? 'all').trim()
  const season = options.season ?? 'all'
  const author = options.author ?? 'all'
  const recordKind = options.recordKind ?? 'all'
  const query = (options.query ?? '').trim().toLowerCase()
  const regionFilter = (options.region ?? 'all').trim()

  const filteredTrips =
    recordKind === 'place'
      ? []
      : trips.filter((t) => {
          const dest = t.destination.trim()
          if (!dest) return false
          if (year !== 'all' && year !== '' && !t.start_date.startsWith(year)) return false
          if (season !== 'all' && inferTravelSeason(t.start_date) !== season) return false
          if (author !== 'all' && t.author !== author) return false
          if (query) {
            const reg = inferRegion(dest).toLowerCase()
            if (
              !dest.toLowerCase().includes(query) &&
              !t.title.toLowerCase().includes(query) &&
              !reg.includes(query)
            ) {
              return false
            }
          }
          return true
        })

  const filteredPlaces =
    recordKind === 'trip'
      ? []
      : places.filter((p) => {
          const dest = p.city.trim()
          if (!dest) return false
          if (year !== 'all' && year !== '' && !p.visited_on.startsWith(year)) return false
          if (season !== 'all' && inferTravelSeason(p.visited_on) !== season) return false
          if (author !== 'all' && p.author !== author) return false
          if (query) {
            const reg = inferRegion(dest).toLowerCase()
            if (
              !dest.toLowerCase().includes(query) &&
              !p.name.toLowerCase().includes(query) &&
              !reg.includes(query)
            ) {
              return false
            }
          }
          return true
        })

  const base = aggregateTravelMap(filteredTrips, filteredPlaces)
  if (!regionFilter || regionFilter === 'all') {
    return base
  }

  const clusters = base.clusters.filter((c) => c.region === regionFilter)
  const totalRecords = clusters.reduce((sum, c) => sum + c.count, 0)
  const totalPhotos = clusters.reduce((sum, c) => sum + c.photoCount, 0)

  return {
    totalRecords,
    totalDestinations: clusters.length,
    totalRegions: base.regions.length,
    totalPhotos,
    regions: base.regions,
    clusters,
  }
}

export function inferTravelSeason(date: string): Exclude<TravelMapSeason, 'all'> | 'unknown' {
  const m = Number((date ?? '').trim().slice(5, 7))
  if (!Number.isInteger(m) || m < 1 || m > 12) return 'unknown'
  if (m >= 3 && m <= 5) return 'spring'
  if (m >= 6 && m <= 8) return 'summer'
  if (m >= 9 && m <= 11) return 'autumn'
  return 'winter'
}

export function estimateMapDistanceKm(x1: number, y1: number, x2: number, y2: number): number {
  return Math.round(Math.hypot(x2 - x1, y2 - y1) * 4.2)
}

export function buildTravelTrajectory(
  trips: Trip[],
  places: PlaceSummary[],
  originCity = '北京',
): TravelTrajectorySummary {
  const raw: Array<{
    id: string
    destination: string
    region: string
    date: string
    kind: 'trip' | 'place'
    name: string
    x: number
    y: number
  }> = []

  for (const t of trips) {
    const dest = (t.destination ?? '').trim()
    const date = (t.start_date ?? '').trim()
    if (!dest || !date) continue
    const region = inferRegion(dest)
    const pt = resolveMapPoint(dest, region)
    raw.push({
      id: `trip:${t.id}`,
      destination: dest,
      region,
      date,
      kind: 'trip',
      name: t.title,
      x: pt.x,
      y: pt.y,
    })
  }

  for (const p of places) {
    const dest = (p.city ?? '').trim()
    const date = (p.visited_on ?? '').trim()
    if (!dest || !date) continue
    const region = inferRegion(dest)
    const pt = resolveMapPoint(dest, region)
    raw.push({
      id: `place:${p.id}`,
      destination: dest,
      region,
      date,
      kind: 'place',
      name: p.name,
      x: pt.x,
      y: pt.y,
    })
  }

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.destination.localeCompare(b.destination))

  if (raw.length === 0) {
    return {
      stops: [],
      totalDistanceKm: 0,
      farthestCity: null,
      farthestKm: 0,
      regionsVisited: [],
      spanDays: 0,
    }
  }

  const originPt = resolveMapPoint(originCity, inferRegion(originCity))
  const stops: TravelTrajectoryStop[] = []
  let cumulativeKm = 0
  let farthestCity: string | null = null
  let farthestKm = -1
  const regionSet = new Set<string>()

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i]
    const prev = i > 0 ? raw[i - 1] : null
    const legKm = prev ? estimateMapDistanceKm(prev.x, prev.y, item.x, item.y) : 0
    cumulativeKm += legKm
    regionSet.add(item.region)

    const distFromOrigin = estimateMapDistanceKm(originPt.x, originPt.y, item.x, item.y)
    if (distFromOrigin > farthestKm) {
      farthestKm = distFromOrigin
      farthestCity = item.destination
    }

    stops.push({
      step: i + 1,
      id: item.id,
      destination: item.destination,
      region: item.region,
      date: item.date,
      kind: item.kind,
      name: item.name,
      x: item.x,
      y: item.y,
      legKm,
      cumulativeKm,
    })
  }

  const firstMs = Date.parse(`${raw[0].date}T00:00:00Z`)
  const lastMs = Date.parse(`${raw[raw.length - 1].date}T00:00:00Z`)
  const spanDays =
    Number.isFinite(firstMs) && Number.isFinite(lastMs) && lastMs >= firstMs
      ? Math.round((lastMs - firstMs) / 86_400_000) + 1
      : 1

  return {
    stops,
    totalDistanceKm: cumulativeKm,
    farthestCity,
    farthestKm: Math.max(0, farthestKm),
    regionsVisited: [...regionSet],
    spanDays,
  }
}

const MAIN_REGIONS = ['华北', '华东', '华中', '华南', '西南', '西北', '东北', '海外'] as const

export function computeRegionalCoverage(agg: TravelMapAggregation): {
  items: RegionalCoverageItem[]
  unlockedRegions: number
  totalRegionsPool: number
  overallCoveragePct: number
  topRegion: string | null
} {
  const knownByRegion = new Map<string, number>()
  for (const reg of MAIN_REGIONS) knownByRegion.set(reg, 0)
  for (const info of Object.values(CITY_COORDS)) {
    knownByRegion.set(info.region, (knownByRegion.get(info.region) ?? 0) + 1)
  }

  const items: RegionalCoverageItem[] = MAIN_REGIONS.map((region) => {
    const regClusters = agg.clusters.filter((c) => c.region === region)
    const visitedCities = regClusters.length
    const totalKnownCities = Math.max(1, knownByRegion.get(region) ?? 1)
    const recordCount = regClusters.reduce((s, c) => s + c.count, 0)
    const photoCount = regClusters.reduce((s, c) => s + c.photoCount, 0)
    const coveragePct = Math.min(100, Math.round((visitedCities / totalKnownCities) * 100))
    return {
      region,
      visitedCities,
      totalKnownCities,
      coveragePct,
      recordCount,
      photoCount,
      unlocked: visitedCities > 0,
    }
  })

  const unlockedRegions = items.filter((i) => i.unlocked).length
  const totalRegionsPool = MAIN_REGIONS.length
  const overallCoveragePct = Math.round((unlockedRegions / totalRegionsPool) * 100)
  const topItem = [...items]
    .filter((i) => i.recordCount > 0)
    .sort((a, b) => b.recordCount - a.recordCount || b.visitedCities - a.visitedCities)[0]

  return {
    items,
    unlockedRegions,
    totalRegionsPool,
    overallCoveragePct,
    topRegion: topItem ? topItem.region : null,
  }
}

export function exportTravelMapGeoJson(
  agg: TravelMapAggregation,
  corridors: TravelMapCorridor[] = [],
): string {
  const features: Array<Record<string, unknown>> = []
  for (const c of agg.clusters) {
    const lon = Number((70 + (c.x / 1000) * 70).toFixed(4))
    const lat = Number((55 - (c.y / 560) * 45).toFixed(4))
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [lon, lat],
      },
      properties: {
        kind: 'cluster',
        id: c.id,
        destination: c.destination,
        region: c.region,
        count: c.count,
        tripCount: c.tripCount,
        placeCount: c.placeCount,
        photoCount: c.photoCount,
        firstDate: c.firstDate,
        lastDate: c.lastDate,
        svgX: c.x,
        svgY: c.y,
      },
    })
  }

  for (const cor of corridors) {
    const lon1 = Number((70 + (cor.fromX / 1000) * 70).toFixed(4))
    const lat1 = Number((55 - (cor.fromY / 560) * 45).toFixed(4))
    const lon2 = Number((70 + (cor.toX / 1000) * 70).toFixed(4))
    const lat2 = Number((55 - (cor.toY / 560) * 45).toFixed(4))
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [lon1, lat1],
          [lon2, lat2],
        ],
      },
      properties: {
        kind: 'corridor',
        id: cor.id,
        from: cor.from,
        to: cor.to,
        count: cor.count,
        distanceScore: cor.distanceScore,
        latestDate: cor.latestDate,
      },
    })
  }

  return JSON.stringify(
    {
      type: 'FeatureCollection',
      features,
    },
    null,
    2,
  )
}

export function formatTravelMapMarkdownReport(
  agg: TravelMapAggregation,
  corridors: TravelMapCorridor[] = [],
  trajectory?: TravelTrajectorySummary,
): string {
  const coverage = computeRegionalCoverage(agg)
  const lines: string[] = [
    '# 旅行地图三期 · 足迹与轨迹报告',
    '',
    `- **打卡目的地**：${agg.totalDestinations} 城`,
    `- **跨越区域**：${agg.totalRegions} 个（已解锁 ${coverage.unlockedRegions}/${coverage.totalRegionsPool} 大区，覆盖率 ${coverage.overallCoveragePct}%）`,
    `- **累计记录**：${agg.totalRecords} 条（含照片 ${agg.totalPhotos} 张）`,
  ]

  if (trajectory && trajectory.stops.length > 0) {
    lines.push(
      `- **累计轨迹里程**：约 ${trajectory.totalDistanceKm} km（跨度 ${trajectory.spanDays} 天，最远抵达 ${trajectory.farthestCity ?? '未知'} ${trajectory.farthestKm} km）`,
    )
  }

  lines.push('', '## 区域覆盖度')
  for (const item of coverage.items) {
    const status = item.unlocked ? '已点亮' : '待探索'
    lines.push(
      `- **${item.region}**（${status}）：${item.visitedCities}/${item.totalKnownCities} 城（${item.coveragePct}%），${item.recordCount} 条记录`,
    )
  }

  if (agg.clusters.length > 0) {
    lines.push('', '## 热门目的地')
    for (const c of agg.clusters.slice(0, 8)) {
      lines.push(
        `- **${c.destination}**（${c.region}）：${c.count} 次（行程 ${c.tripCount} / 足迹 ${c.placeCount}，照片 ${c.photoCount} 张，${c.firstDate} ~ ${c.lastDate}）`,
      )
    }
  }

  if (corridors.length > 0) {
    lines.push('', '## 城际走廊')
    for (const cor of corridors.slice(0, 6)) {
      lines.push(`- **${cor.from} ↔ ${cor.to}**：${cor.count} 次往返/串联（最近：${cor.latestDate}）`)
    }
  }

  if (trajectory && trajectory.stops.length > 0) {
    lines.push('', '## 时序轨迹回放')
    for (const stop of trajectory.stops) {
      lines.push(
        `${stop.step}. **${stop.date} · ${stop.destination}**（${stop.name}）— 单段 ${stop.legKm} km / 累计 ${stop.cumulativeKm} km`,
      )
    }
  }

  return lines.join('\n')
}

export function buildTravelMapCorridors(trips: Trip[], places: PlaceSummary[]): TravelMapCorridor[] {
  const dated: Array<{ destination: string; date: string }> = []
  for (const t of trips) {
    const dest = t.destination.trim()
    const date = (t.start_date ?? '').trim()
    if (dest && date) dated.push({ destination: dest, date })
  }
  for (const p of places) {
    const dest = p.city.trim()
    const date = (p.visited_on ?? '').trim()
    if (dest && date) dated.push({ destination: dest, date })
  }

  dated.sort((a, b) => a.date.localeCompare(b.date) || a.destination.localeCompare(b.destination))

  const corridorMap = new Map<string, TravelMapCorridor>()
  for (let i = 1; i < dated.length; i += 1) {
    const prev = dated[i - 1]
    const curr = dated[i]
    if (prev.destination.toLowerCase() === curr.destination.toLowerCase()) continue

    const [from, to] =
      prev.destination.localeCompare(curr.destination) <= 0
        ? [prev.destination, curr.destination]
        : [curr.destination, prev.destination]
    const id = `${from.toLowerCase()}->${to.toLowerCase()}`
    const existing = corridorMap.get(id)
    const latestDate = curr.date >= prev.date ? curr.date : prev.date
    if (!existing) {
      const fromPt = resolveMapPoint(from, inferRegion(from))
      const toPt = resolveMapPoint(to, inferRegion(to))
      const distanceScore = Math.round(Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y))
      corridorMap.set(id, {
        id,
        from,
        to,
        fromX: fromPt.x,
        fromY: fromPt.y,
        toX: toPt.x,
        toY: toPt.y,
        count: 1,
        distanceScore,
        latestDate,
      })
    } else {
      existing.count += 1
      if (latestDate > existing.latestDate) existing.latestDate = latestDate
    }
  }

  return [...corridorMap.values()].sort(
    (a, b) => b.count - a.count || b.latestDate.localeCompare(a.latestDate) || b.distanceScore - a.distanceScore,
  )
}

export function extractTravelMapYears(trips: Trip[], places: PlaceSummary[]): string[] {
  const years = new Set<string>()
  for (const t of trips) {
    const y = (t.start_date ?? '').trim().slice(0, 4)
    if (/^\d{4}$/.test(y)) years.add(y)
  }
  for (const p of places) {
    const y = (p.visited_on ?? '').trim().slice(0, 4)
    if (/^\d{4}$/.test(y)) years.add(y)
  }
  return [...years].sort((a, b) => b.localeCompare(a))
}

export function buildTravelMapSummaryText(
  agg: TravelMapAggregation,
  corridors: TravelMapCorridor[] = [],
): string {
  if (agg.totalRecords === 0) {
    return '暂无匹配的旅行足迹记录。'
  }
  const topCities = agg.clusters
    .slice(0, 3)
    .map((c) => `${c.destination}(${c.count}次)`)
    .join('、')
  const corridorPart =
    corridors.length > 0
      ? `；主要路线走廊：${corridors
          .slice(0, 2)
          .map((c) => `${c.from}↔${c.to}(${c.count}次)`)
          .join('、')}`
      : ''
  return `旅行足迹地图摘要：共打卡 ${agg.totalDestinations} 个目的地、跨越 ${agg.totalRegions} 个区域，累计 ${agg.totalRecords} 条记录（含 ${agg.totalPhotos} 张照片）。热门目的地：${topCities}${corridorPart}。`
}

const SEASON_LABELS: Record<Exclude<TravelMapSeason, 'all'>, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
}

export function computeAuthorComparison(trips: Trip[], places: PlaceSummary[]): TravelAuthorComparison {
  const buildFor = (author: 'tangwz' | 'lixq', label: string): TravelAuthorComparisonItem => {
    const aTrips = trips.filter((t) => t.author === author)
    const aPlaces = places.filter((p) => p.author === author)
    const agg = aggregateTravelMap(aTrips, aPlaces)
    const traj = buildTravelTrajectory(aTrips, aPlaces)
    return {
      author,
      label,
      tripCount: aTrips.length,
      placeCount: aPlaces.length,
      totalRecords: agg.totalRecords,
      uniqueCities: agg.totalDestinations,
      totalPhotos: agg.totalPhotos,
      regionsVisited: traj.regionsVisited,
      estimatedKm: traj.totalDistanceKm,
      topCity: agg.clusters[0]?.destination ?? null,
    }
  }

  const tangwz = buildFor('tangwz', 'Tangwz')
  const lixq = buildFor('lixq', 'Lixq')

  const tCities = new Set(
    [...trips.filter((t) => t.author === 'tangwz').map((t) => t.destination.trim()),
     ...places.filter((p) => p.author === 'tangwz').map((p) => p.city.trim())].filter(Boolean),
  )
  const lCities = new Set(
    [...trips.filter((t) => t.author === 'lixq').map((t) => t.destination.trim()),
     ...places.filter((p) => p.author === 'lixq').map((p) => p.city.trim())].filter(Boolean),
  )
  const sharedCities = [...tCities].filter((c) => lCities.has(c)).sort((a, b) => a.localeCompare(b))

  return { tangwz, lixq, sharedCities }
}

export function computeSeasonBreakdown(trips: Trip[], places: PlaceSummary[]): TravelSeasonBreakdownItem[] {
  const counts: Record<Exclude<TravelMapSeason, 'all'>, { tripCount: number; placeCount: number }> = {
    spring: { tripCount: 0, placeCount: 0 },
    summer: { tripCount: 0, placeCount: 0 },
    autumn: { tripCount: 0, placeCount: 0 },
    winter: { tripCount: 0, placeCount: 0 },
  }

  for (const t of trips) {
    const s = inferTravelSeason(t.start_date)
    if (s !== 'unknown') counts[s].tripCount += 1
  }
  for (const p of places) {
    const s = inferTravelSeason(p.visited_on)
    if (s !== 'unknown') counts[s].placeCount += 1
  }

  const total = Object.values(counts).reduce((sum, item) => sum + item.tripCount + item.placeCount, 0)
  const order: Array<Exclude<TravelMapSeason, 'all'>> = ['spring', 'summer', 'autumn', 'winter']
  return order.map((season) => {
    const { tripCount, placeCount } = counts[season]
    const count = tripCount + placeCount
    return {
      season,
      label: SEASON_LABELS[season],
      count,
      tripCount,
      placeCount,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
    }
  })
}

export function computeTravelDensityInsights(
  trips: Trip[],
  places: PlaceSummary[],
  agg: TravelMapAggregation,
): TravelDensityInsight {
  const avgRecordsPerCity =
    agg.totalDestinations > 0 ? Number((agg.totalRecords / agg.totalDestinations).toFixed(1)) : 0
  const repeatCities = agg.clusters.filter((c) => c.count >= 2).length
  const repeatRatePct =
    agg.totalDestinations > 0 ? Math.round((repeatCities / agg.totalDestinations) * 100) : 0

  const yearCounts = new Map<string, number>()
  for (const t of trips) {
    const y = (t.start_date ?? '').trim().slice(0, 4)
    if (/^\d{4}$/.test(y)) yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1)
  }
  for (const p of places) {
    const y = (p.visited_on ?? '').trim().slice(0, 4)
    if (/^\d{4}$/.test(y)) yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1)
  }

  let busiestYear: string | null = null
  let busiestYearCount = 0
  for (const [y, cnt] of yearCounts.entries()) {
    if (cnt > busiestYearCount || (cnt === busiestYearCount && busiestYear !== null && y > busiestYear)) {
      busiestYear = y
      busiestYearCount = cnt
    }
  }

  const seasons = computeSeasonBreakdown(trips, places)
  const topSeason = [...seasons].sort((a, b) => b.count - a.count)[0]
  const peakSeason = topSeason && topSeason.count > 0 ? topSeason.label : null

  return {
    avgRecordsPerCity,
    repeatCities,
    repeatRatePct,
    busiestYear,
    busiestYearCount,
    peakSeason,
  }
}

export function formatTravelMapJsonBundle(
  agg: TravelMapAggregation,
  corridors: TravelMapCorridor[],
  trajectory: TravelTrajectorySummary,
  density: TravelDensityInsight,
  authorComparison: TravelAuthorComparison,
): string {
  return JSON.stringify(
    {
      version: 'v4',
      summary: {
        totalDestinations: agg.totalDestinations,
        totalRegions: agg.totalRegions,
        totalRecords: agg.totalRecords,
        totalPhotos: agg.totalPhotos,
        totalDistanceKm: trajectory.totalDistanceKm,
        spanDays: trajectory.spanDays,
      },
      density,
      authorComparison,
      corridors: corridors.slice(0, 12),
      clusters: agg.clusters.map((c) => ({
        destination: c.destination,
        region: c.region,
        count: c.count,
        tripCount: c.tripCount,
        placeCount: c.placeCount,
        photoCount: c.photoCount,
        firstDate: c.firstDate,
        lastDate: c.lastDate,
      })),
    },
    null,
    2,
  )
}
