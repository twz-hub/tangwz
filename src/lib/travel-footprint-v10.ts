import type { PlaceSummary, Trip } from './couple-travel.ts'
import type { TravelFootprintStats } from './travel-footprint-stats.ts'
import {
  buildTravelFootprintV9Report,
  type TravelFootprintV9Report,
} from './travel-footprint-v9.ts'

export interface FootprintReplayFrame {
  index: number
  date: string
  kind: 'trip' | 'place'
  id: number
  title: string
  city: string
  photoCount: number
  cumulativeTrips: number
  cumulativePlaces: number
  cumulativeCities: number
  cumulativePhotos: number
}

export interface FootprintTimelineReplay {
  totalFrames: number
  startDate: string | null
  endDate: string | null
  frames: FootprintReplayFrame[]
}

export interface MultiTripRouteCluster {
  city: string
  tripIds: number[]
  placeIds: number[]
  visitCount: number
  totalDays: number
  totalPhotos: number
  firstVisitedOn: string | null
  lastVisitedOn: string | null
  isRepeatDestination: boolean
}

export interface FootprintMilestoneBadge {
  id: string
  title: string
  description: string
  target: number
  progress: number
  unlocked: boolean
  unlockedAt: string | null
}

export interface TravelFootprintV10Report {
  v9: TravelFootprintV9Report
  replay: FootprintTimelineReplay
  routeClusters: MultiTripRouteCluster[]
  milestones: FootprintMilestoneBadge[]
  unlockedMilestoneCount: number
}

function normalizeCity(raw: string | null | undefined): string {
  return typeof raw === 'string' ? raw.trim() : ''
}

function normalizeDate(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : ''
}

function safePhotos(raw: number | null | undefined): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.max(0, Math.floor(raw))
    : 0
}

function parseUtcDayMs(dateStr: string): number | null {
  const clean = normalizeDate(dateStr)
  if (!clean) return null
  const [y, m, d] = clean.split('-').map(Number)
  const ms = Date.UTC(y!, m! - 1, d!)
  const dt = new Date(ms)
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m! - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null
  }
  return ms
}

export function buildFootprintTimelineReplay(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
): FootprintTimelineReplay {
  interface RawEvent {
    date: string
    kind: 'trip' | 'place'
    id: number
    title: string
    city: string
    photoCount: number
  }

  const events: RawEvent[] = []

  for (const t of trips) {
    const date = normalizeDate(t.start_date)
    if (!date) continue
    events.push({
      date,
      kind: 'trip',
      id: t.id,
      title: t.title.trim() || normalizeCity(t.destination) || `Trip #${t.id}`,
      city: normalizeCity(t.destination),
      photoCount: 0,
    })
  }

  for (const p of places) {
    const date = normalizeDate(p.visited_on)
    if (!date) continue
    events.push({
      date,
      kind: 'place',
      id: p.id,
      title: p.name.trim() || normalizeCity(p.city) || `Place #${p.id}`,
      city: normalizeCity(p.city),
      photoCount: safePhotos(p.photo_count),
    })
  }

  events.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date)
    if (cmp !== 0) return cmp
    if (a.kind !== b.kind) return a.kind === 'trip' ? -1 : 1
    return a.id - b.id
  })

  const seenCities = new Set<string>()
  let cumulativeTrips = 0
  let cumulativePlaces = 0
  let cumulativePhotos = 0

  const frames: FootprintReplayFrame[] = events.map((ev, index) => {
    if (ev.kind === 'trip') cumulativeTrips += 1
    else cumulativePlaces += 1
    cumulativePhotos += ev.photoCount
    if (ev.city) seenCities.add(ev.city)

    return {
      index,
      date: ev.date,
      kind: ev.kind,
      id: ev.id,
      title: ev.title,
      city: ev.city,
      photoCount: ev.photoCount,
      cumulativeTrips,
      cumulativePlaces,
      cumulativeCities: seenCities.size,
      cumulativePhotos,
    }
  })

  return {
    totalFrames: frames.length,
    startDate: frames[0]?.date ?? null,
    endDate: frames[frames.length - 1]?.date ?? null,
    frames,
  }
}

export function buildMultiTripRouteClusters(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
): MultiTripRouteCluster[] {
  const clusterMap = new Map<
    string,
    {
      tripIds: number[]
      placeIds: number[]
      totalDays: number
      totalPhotos: number
      dates: string[]
    }
  >()

  const getOrCreate = (city: string) => {
    let entry = clusterMap.get(city)
    if (!entry) {
      entry = {
        tripIds: [],
        placeIds: [],
        totalDays: 0,
        totalPhotos: 0,
        dates: [],
      }
      clusterMap.set(city, entry)
    }
    return entry
  }

  for (const t of trips) {
    const city = normalizeCity(t.destination)
    if (!city) continue
    const entry = getOrCreate(city)
    entry.tripIds.push(t.id)
    const startMs = parseUtcDayMs(t.start_date)
    const endMs = parseUtcDayMs(t.end_date)
    if (startMs !== null && endMs !== null && endMs >= startMs) {
      entry.totalDays += Math.round((endMs - startMs) / 86_400_000) + 1
    }
    const d = normalizeDate(t.start_date)
    if (d) entry.dates.push(d)
  }

  for (const p of places) {
    const city = normalizeCity(p.city)
    if (!city) continue
    const entry = getOrCreate(city)
    entry.placeIds.push(p.id)
    entry.totalPhotos += safePhotos(p.photo_count)
    const d = normalizeDate(p.visited_on)
    if (d) entry.dates.push(d)
  }

  return [...clusterMap.entries()]
    .map(([city, data]) => {
      const sortedDates = [...data.dates].sort((a, b) => a.localeCompare(b))
      const visitCount = data.tripIds.length + data.placeIds.length
      return {
        city,
        tripIds: [...data.tripIds].sort((a, b) => a - b),
        placeIds: [...data.placeIds].sort((a, b) => a - b),
        visitCount,
        totalDays: data.totalDays,
        totalPhotos: data.totalPhotos,
        firstVisitedOn: sortedDates[0] ?? null,
        lastVisitedOn: sortedDates[sortedDates.length - 1] ?? null,
        isRepeatDestination: data.tripIds.length >= 2 || visitCount >= 3,
      }
    })
    .sort((a, b) => {
      if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount
      if (b.totalPhotos !== a.totalPhotos) return b.totalPhotos - a.totalPhotos
      return a.city.localeCompare(b.city)
    })
}

export function evaluateFootprintMilestones(
  replay: FootprintTimelineReplay,
  v9: TravelFootprintV9Report,
): FootprintMilestoneBadge[] {
  const findUnlockDate = (
    predicate: (frame: FootprintReplayFrame) => boolean,
  ): string | null => {
    const hit = replay.frames.find(predicate)
    return hit ? hit.date : null
  }

  const totalTrips = v9.execution.totalTrips
  const cityCount = v9.cityHeatmap.cityCount
  const totalPlaces = replay.frames.filter((f) => f.kind === 'place').length
  const totalPhotos = v9.yearly.years.reduce((sum, y) => sum + y.totalPhotos, 0)
  const journalLinked = v9.execution.journalLinkedTrips

  const specs: Array<{
    id: string
    title: string
    description: string
    target: number
    progress: number
    unlockedAt: string | null
  }> = [
    {
      id: 'first-trip',
      title: '启程纪念',
      description: '记录第 1 次旅行行程',
      target: 1,
      progress: totalTrips,
      unlockedAt: findUnlockDate((f) => f.cumulativeTrips >= 1),
    },
    {
      id: 'five-cities',
      title: '城市漫游者',
      description: '足迹覆盖至少 5 座城市',
      target: 5,
      progress: cityCount,
      unlockedAt: findUnlockDate((f) => f.cumulativeCities >= 5),
    },
    {
      id: 'ten-places',
      title: '打卡达人',
      description: '累计打卡 10 个地点',
      target: 10,
      progress: totalPlaces,
      unlockedAt: findUnlockDate((f) => f.cumulativePlaces >= 10),
    },
    {
      id: 'fifty-photos',
      title: '光影档案',
      description: '累计保存 50 张旅途照片',
      target: 50,
      progress: totalPhotos,
      unlockedAt: findUnlockDate((f) => f.cumulativePhotos >= 50),
    },
    {
      id: 'journal-keeper',
      title: '游记同行',
      description: '至少 1 次行程关联游记',
      target: 1,
      progress: journalLinked,
      unlockedAt: journalLinked >= 1 ? (replay.startDate ?? null) : null,
    },
  ]

  return specs.map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description,
    target: s.target,
    progress: Math.min(s.progress, s.target),
    unlocked: s.progress >= s.target,
    unlockedAt: s.progress >= s.target ? s.unlockedAt : null,
  }))
}

export function buildTravelFootprintV10Report(
  trips: readonly Trip[],
  places: readonly PlaceSummary[],
  stats?: TravelFootprintStats,
): TravelFootprintV10Report {
  const v9 = buildTravelFootprintV9Report(trips, places, stats)
  const replay = buildFootprintTimelineReplay(trips, places)
  const routeClusters = buildMultiTripRouteClusters(trips, places)
  const milestones = evaluateFootprintMilestones(replay, v9)
  const unlockedMilestoneCount = milestones.filter((m) => m.unlocked).length

  return {
    v9,
    replay,
    routeClusters,
    milestones,
    unlockedMilestoneCount,
  }
}

export function formatFootprintV10Digest(
  report: TravelFootprintV10Report,
): string {
  const parts: string[] = [
    `时间线 ${report.replay.totalFrames} 帧`,
    `路线聚类 ${report.routeClusters.length} 座城市`,
    `徽章 ${report.unlockedMilestoneCount}/${report.milestones.length}`,
  ]
  const top = report.routeClusters[0]
  if (top) {
    parts.push(`高频目的地：${top.city}（${top.visitCount} 次）`)
  }
  return parts.join(' · ')
}

export function exportFootprintV10Markdown(
  report: TravelFootprintV10Report,
): string {
  const lines: string[] = [
    '# 旅行足迹报告（十期）',
    '',
    `- 时间线帧数：${report.replay.totalFrames}`,
    `- 覆盖城市聚类：${report.routeClusters.length} 座`,
    `- 已解锁徽章：${report.unlockedMilestoneCount}/${report.milestones.length}`,
    '',
    '## 里程碑徽章',
  ]

  for (const m of report.milestones) {
    const status = m.unlocked ? `已解锁（${m.unlockedAt ?? '已达成'}）` : `进行中 ${m.progress}/${m.target}`
    lines.push(`- ${m.title}：${status} — ${m.description}`)
  }

  return lines.join('\n')
}
