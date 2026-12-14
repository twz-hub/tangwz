import type { ItineraryItem, PlaceSummary, Trip } from './couple-travel.ts'

export type RouteAnimationMode = 'places' | 'itinerary'

export interface RouteAnimationStop {
  id: string
  label: string
  subLabel: string
  date: string
  x: number
  y: number
  progress: number
}

export interface RouteInterpolatedPoint {
  x: number
  y: number
  activeIndex: number
  currentStop: RouteAnimationStop | null
}

const SVG_WIDTH = 800
const SVG_HEIGHT = 220
const PAD_X = 72
const CENTER_Y = 112

function isPlaceSummary(item: PlaceSummary | ItineraryItem): item is PlaceSummary {
  return 'visited_on' in item && 'name' in item
}

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function computeStopCoords(index: number, count: number, seed: string): { x: number; y: number; progress: number } {
  if (count <= 1) {
    return { x: Math.round(SVG_WIDTH / 2), y: CENTER_Y, progress: 0 }
  }
  const progress = Number((index / (count - 1)).toFixed(4))
  const spanX = SVG_WIDTH - PAD_X * 2
  const x = Math.round(PAD_X + progress * spanX)
  const jitter = ((hashSeed(seed) % 3) - 1) * 8
  const rawY = CENTER_Y + Math.sin(index * 1.15 + 0.45) * 42 + jitter
  const y = Math.round(clamp(rawY, 48, SVG_HEIGHT - 48))
  return { x, y, progress }
}

/**
 * 从足迹列表 (`PlaceSummary[]`) 或行程每日安排 (`Trip['itinerary']`) 提取按日期升序排列的路线动画站点。
 */
export function buildRouteStopNodes(
  places: PlaceSummary[] | Trip['itinerary'],
  mode?: RouteAnimationMode,
): RouteAnimationStop[] {
  if (!Array.isArray(places) || places.length === 0) return []

  const first = places[0]
  const resolvedMode: RouteAnimationMode = mode ?? (first && isPlaceSummary(first) ? 'places' : 'itinerary')

  if (resolvedMode === 'places') {
    const placeList = (places as PlaceSummary[]).filter((item) => Boolean(item && isPlaceSummary(item)))
    const ordered = [...placeList].sort(
      (a, b) => (a.visited_on || '').localeCompare(b.visited_on || '') || a.id - b.id,
    )
    const count = ordered.length
    return ordered.map((place, index) => {
      const id = `place-${place.id}`
      const label = place.name.trim() || place.city.trim() || `第 ${index + 1} 站`
      const subParts: string[] = []
      if (place.city.trim()) subParts.push(place.city.trim())
      if (place.photo_count > 0) subParts.push(`${place.photo_count} 张照片`)
      else if (place.note.trim()) subParts.push(place.note.trim().slice(0, 36))
      const subLabel = subParts.join(' · ') || '足迹打卡'
      const coords = computeStopCoords(index, count, `${id}:${place.visited_on}`)
      return {
        id,
        label,
        subLabel,
        date: place.visited_on,
        x: coords.x,
        y: coords.y,
        progress: coords.progress,
      }
    })
  }

  const itineraryList = (places as ItineraryItem[]).filter((item) => Boolean(item && !isPlaceSummary(item)))
  const ordered = [...itineraryList].sort(
    (a, b) => (a.date || '').localeCompare(b.date || '') || String(a.id).localeCompare(String(b.id)),
  )
  const count = ordered.length
  return ordered.map((item, index) => {
    const id = String(item.id || `day-${index + 1}`)
    const rawContent = (item.content || '').trim()
    const firstLine = rawContent.split(/\r?\n/)[0]?.trim() || ''
    const label = firstLine ? firstLine.slice(0, 24) : `Day ${index + 1}`
    const subLabel = rawContent || `第 ${index + 1} 站行程安排`
    const coords = computeStopCoords(index, count, `${id}:${item.date}`)
    return {
      id,
      label,
      subLabel,
      date: item.date,
      x: coords.x,
      y: coords.y,
      progress: coords.progress,
    }
  })
}

/**
 * 从行程 `Trip` 提取路线站点（若无每日安排则回退为起止节点）。
 */
export function buildTripRouteStops(trip: Trip | null | undefined): RouteAnimationStop[] {
  if (!trip) return []
  if (Array.isArray(trip.itinerary) && trip.itinerary.length > 0) {
    return buildRouteStopNodes(trip.itinerary, 'itinerary')
  }
  const dest = trip.destination.trim() || trip.title.trim() || '目的地'
  if (trip.start_date && trip.end_date && trip.start_date !== trip.end_date) {
    const startCoords = computeStopCoords(0, 2, `trip-${trip.id}-start`)
    const endCoords = computeStopCoords(1, 2, `trip-${trip.id}-end`)
    return [
      {
        id: `trip-${trip.id}-start`,
        label: `出发 · ${dest}`,
        subLabel: trip.title,
        date: trip.start_date,
        ...startCoords,
      },
      {
        id: `trip-${trip.id}-end`,
        label: `返程 · ${dest}`,
        subLabel: trip.title,
        date: trip.end_date,
        ...endCoords,
      },
    ]
  }
  const singleCoords = computeStopCoords(0, 1, `trip-${trip.id}`)
  return [
    {
      id: `trip-${trip.id}-single`,
      label: dest,
      subLabel: trip.title,
      date: trip.start_date || trip.end_date || '',
      ...singleCoords,
    },
  ]
}

/**
 * 生成平滑三次贝塞尔曲线 SVG path `d` 字符串。
 */
export function buildRouteSvgPath(stops: RouteAnimationStop[]): string {
  if (!Array.isArray(stops) || stops.length === 0) return ''
  if (stops.length === 1) {
    const only = stops[0]
    const leftX = Math.max(40, only.x - 160)
    const rightX = Math.min(SVG_WIDTH - 40, only.x + 160)
    const ctrlY = Math.max(36, only.y - 36)
    return `M ${leftX} ${only.y} C ${only.x - 60} ${ctrlY}, ${only.x + 60} ${ctrlY}, ${rightX} ${only.y}`
  }

  let d = `M ${stops[0].x} ${stops[0].y}`
  for (let i = 1; i < stops.length; i += 1) {
    const prev = stops[i - 1]
    const curr = stops[i]
    const midX = Number(((prev.x + curr.x) / 2).toFixed(1))
    d += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`
  }
  return d
}

function evalCubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t
  return (
    inv * inv * inv * p0
    + 3 * inv * inv * t * p1
    + 3 * inv * t * t * p2
    + t * t * t * p3
  )
}

/**
 * 根据归一化进度 `progress` (0..1) 插值计算当前运动点坐标与当前激活站点索引。
 */
export function interpolateRoutePoint(
  stops: RouteAnimationStop[],
  progress: number,
): RouteInterpolatedPoint {
  if (!Array.isArray(stops) || stops.length === 0) {
    return { x: SVG_WIDTH / 2, y: CENTER_Y, activeIndex: -1, currentStop: null }
  }

  const safeProgress = clamp(progress, 0, 1)
  if (stops.length === 1) {
    const only = stops[0]
    return { x: only.x, y: only.y, activeIndex: 0, currentStop: only }
  }

  const segmentCount = stops.length - 1
  const scaled = safeProgress * segmentCount
  const segIndex = Math.min(segmentCount - 1, Math.max(0, Math.floor(scaled)))
  const localT = clamp(scaled - segIndex, 0, 1)

  const prev = stops[segIndex]
  const curr = stops[segIndex + 1]
  const midX = (prev.x + curr.x) / 2

  const x = Number(evalCubicBezier(prev.x, midX, midX, curr.x, localT).toFixed(2))
  const y = Number(evalCubicBezier(prev.y, prev.y, curr.y, curr.y, localT).toFixed(2))
  const activeIndex = Math.min(stops.length - 1, Math.max(0, Math.round(scaled)))

  return {
    x,
    y,
    activeIndex,
    currentStop: stops[activeIndex] ?? null,
  }
}

export interface RouteStoryCard {
  index: number
  title: string
  date: string
  highlight: string
  photoCount: number
  budgetSummary: string
  progressPct: number
}

export function getStopProgressPct(index: number, total: number): number {
  if (total <= 1) return 0
  const clamped = Math.min(total - 1, Math.max(0, index))
  return Number(((clamped / (total - 1)) * 100).toFixed(2))
}

export function buildRouteStoryCards(
  stops: RouteAnimationStop[],
  places: Array<{ name?: string; city?: string; visited_at?: string; date?: string; notes?: string; photo_count?: number; photos?: unknown[] }>,
  trip?: { destination?: string; budget?: number | string | null; start_date?: string } | null,
): RouteStoryCard[] {
  const total = stops.length
  return stops.map((stop, index) => {
    const matchedPlace = places.find((p) => {
      const label = (p.city || p.name || '').trim()
      return label && (label === stop.label || stop.label.includes(label))
    })
    const photoCount = typeof matchedPlace?.photo_count === 'number'
      ? matchedPlace.photo_count
      : Array.isArray(matchedPlace?.photos)
        ? matchedPlace.photos.length
        : 0
    const budgetRaw = trip?.budget
    const budgetSummary = budgetRaw != null && String(budgetRaw).trim() !== ''
      ? `预算 ¥${budgetRaw}`
      : '预算待补充'
    return {
      index,
      title: stop.label,
      date: stop.date || matchedPlace?.visited_at || matchedPlace?.date || trip?.start_date || '待定日期',
      highlight: matchedPlace?.notes || `${stop.label} 足迹故事`,
      photoCount,
      budgetSummary,
      progressPct: getStopProgressPct(index, total),
    }
  })
}
