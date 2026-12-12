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
