export type TravelSeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export interface TravelWallPhotoSource {
  id: number
  name: string
  city: string
  visited_on: string
  author: string
  note?: string
  photos?: Array<{
    id?: string
    dataUrl: string
    caption?: string
  }>
}

export interface TravelWallPlaceSummarySource {
  id: number
  city: string
  visited_on: string
  photo_count: number
  author: string
}

export interface TravelWallPhotoItem {
  id: string
  placeId: number
  placeName: string
  city: string
  visitedOn: string
  year: string
  month: string
  season: TravelSeasonKey
  author: string
  dataUrl: string
  caption: string
  noteExcerpt: string
  tags: string[]
  photoIndex: number
}

export interface TravelPhotoWallStats {
  totalPhotos: number
  placesWithPhotos: number
  totalCities: number
  years: string[]
  cities: string[]
  tags: Array<{ tag: string; count: number }>
  bySeason: Record<TravelSeasonKey, number>
  byAuthor: {
    tangwz: number
    lixq: number
  }
}

export interface TravelPhotoWallFilter {
  year?: string
  city?: string
  author?: string
  season?: 'all' | TravelSeasonKey
  tag?: string
  onlyFavorited?: boolean
  favoritedIds?: ReadonlySet<string> | readonly string[]
  hasCaption?: boolean
  query?: string
  sort?: 'newest' | 'oldest' | 'city' | 'place' | 'caption'
}

export interface TravelWallCityGroup {
  city: string
  count: number
  latestDate: string
  photos: TravelWallPhotoItem[]
}

export interface TravelPhotoCollection {
  id: string
  kind: 'favorites' | 'season' | 'city' | 'year'
  title: string
  subtitle: string
  coverDataUrl: string
  count: number
  cities: string[]
  dateRange: { start: string; end: string }
  photoIds: string[]
}

export interface TravelPhotoTimelineNode {
  periodKey: string
  periodLabel: string
  year: string
  season: TravelSeasonKey
  cities: string[]
  count: number
  photos: TravelWallPhotoItem[]
}

export const TRAVEL_SEASON_LABELS: Record<TravelSeasonKey, string> = {
  spring: '春日',
  summer: '盛夏',
  autumn: '金秋',
  winter: '暖冬',
}

export function inferPhotoSeason(dateStr: string): TravelSeasonKey {
  const m = /^\d{4}-(\d{2})/.exec((dateStr || '').trim())
  const monthNum = m ? Number(m[1]) : 1
  if (monthNum >= 3 && monthNum <= 5) return 'spring'
  if (monthNum >= 6 && monthNum <= 8) return 'summer'
  if (monthNum >= 9 && monthNum <= 11) return 'autumn'
  return 'winter'
}

export function extractPhotoHashtags(text: string): string[] {
  const tags: string[] = []
  const seen = new Set<string>()
  const raw = text || ''
  for (const match of raw.matchAll(/#([^\s#.,!?，。！？、；;：:]+)/g)) {
    const tag = (match[1] || '').trim()
    if (!tag) continue
    const lower = tag.toLowerCase()
    if (!seen.has(lower)) {
      seen.add(lower)
      tags.push(tag)
    }
  }
  return tags
}

export function makePhotoUniqueKey(item: Pick<TravelWallPhotoItem, 'placeId' | 'id'>): string {
  return `${item.placeId}:${item.id}`
}

export function extractTravelWallPhotos(places: TravelWallPhotoSource[]): TravelWallPhotoItem[] {
  const ordered = [...places].sort(
    (a, b) => b.visited_on.localeCompare(a.visited_on) || b.id - a.id,
  )
  const items: TravelWallPhotoItem[] = []

  for (const place of ordered) {
    const photos = place.photos ?? []
    const city = (place.city || '').trim() || '未知城市'
    const visitedOn = (place.visited_on || '').trim()
    const year = visitedOn.slice(0, 4) || '未知'
    const month = /^\d{4}-\d{2}/.test(visitedOn) ? visitedOn.slice(0, 7) : year
    const season = inferPhotoSeason(visitedOn)
    const noteText = (place.note || '').trim()
    const noteExcerpt = noteText.slice(0, 80)
    const author = place.author === 'lixq' ? 'lixq' : 'tangwz'
    const placeName = (place.name || '').trim() || '未命名足迹'

    let validIndex = 0
    for (let i = 0; i < photos.length; i += 1) {
      const photo = photos[i]
      const dataUrl = (photo?.dataUrl || '').trim()
      if (!dataUrl) continue

      const photoId = (photo?.id || '').trim() || `${place.id}-photo-${validIndex + 1}`
      const caption = (photo?.caption || '').trim()
      const tags = extractPhotoHashtags(`${placeName} ${caption} ${noteText}`)
      items.push({
        id: photoId,
        placeId: place.id,
        placeName,
        city,
        visitedOn,
        year,
        month,
        season,
        author,
        dataUrl,
        caption,
        noteExcerpt,
        tags,
        photoIndex: validIndex,
      })
      validIndex += 1
    }
  }

  return items
}

export function summarizeTravelPhotoWall(
  items: TravelWallPhotoItem[],
  summaries?: TravelWallPlaceSummarySource[],
): TravelPhotoWallStats {
  const loadedPlaceCounts = new Map<
    number,
    { count: number; city: string; year: string; season: TravelSeasonKey; author: string }
  >()
  const tagCountMap = new Map<string, { tag: string; count: number }>()
  const bySeason: Record<TravelSeasonKey, number> = {
    spring: 0,
    summer: 0,
    autumn: 0,
    winter: 0,
  }

  for (const item of items) {
    const existing = loadedPlaceCounts.get(item.placeId)
    if (existing) {
      existing.count += 1
    } else {
      loadedPlaceCounts.set(item.placeId, {
        count: 1,
        city: item.city,
        year: item.year,
        season: item.season ?? inferPhotoSeason(item.visitedOn),
        author: item.author,
      })
    }
    for (const t of item.tags ?? []) {
      const key = t.toLowerCase()
      const prev = tagCountMap.get(key)
      tagCountMap.set(key, { tag: prev?.tag ?? t, count: (prev?.count ?? 0) + 1 })
    }
  }

  const yearsSet = new Set<string>()
  const citiesSet = new Set<string>()
  let totalPhotos = 0
  let placesWithPhotos = 0
  let tangwzCount = 0
  let lixqCount = 0

  if (summaries && summaries.length > 0) {
    const seenPlaceIds = new Set<number>()
    for (const s of summaries) {
      seenPlaceIds.add(s.id)
      const loaded = loadedPlaceCounts.get(s.id)
      const count = loaded ? loaded.count : Math.max(0, Number(s.photo_count) || 0)
      if (count <= 0) continue

      placesWithPhotos += 1
      totalPhotos += count
      const city = (loaded?.city || s.city || '').trim()
      if (city) citiesSet.add(city)
      const year = (loaded?.year || (s.visited_on || '').slice(0, 4)).trim()
      if (/^\d{4}$/.test(year)) yearsSet.add(year)
      const season = loaded?.season ?? inferPhotoSeason(s.visited_on || '')
      bySeason[season] += count

      const who = (loaded?.author || s.author) === 'lixq' ? 'lixq' : 'tangwz'
      if (who === 'lixq') lixqCount += count
      else tangwzCount += count
    }

    for (const [placeId, info] of loadedPlaceCounts.entries()) {
      if (seenPlaceIds.has(placeId) || info.count <= 0) continue
      placesWithPhotos += 1
      totalPhotos += info.count
      if (info.city) citiesSet.add(info.city)
      if (/^\d{4}$/.test(info.year)) yearsSet.add(info.year)
      bySeason[info.season] += info.count
      if (info.author === 'lixq') lixqCount += info.count
      else tangwzCount += info.count
    }
  } else {
    totalPhotos = items.length
    placesWithPhotos = loadedPlaceCounts.size
    for (const item of items) {
      if (item.city) citiesSet.add(item.city)
      if (/^\d{4}$/.test(item.year)) yearsSet.add(item.year)
      const season = item.season ?? inferPhotoSeason(item.visitedOn)
      bySeason[season] += 1
      if (item.author === 'lixq') lixqCount += 1
      else tangwzCount += 1
    }
  }

  const tags = [...tagCountMap.values()].sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'),
  )

  return {
    totalPhotos,
    placesWithPhotos,
    totalCities: citiesSet.size,
    years: [...yearsSet].sort().reverse(),
    cities: [...citiesSet].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    tags,
    bySeason,
    byAuthor: {
      tangwz: tangwzCount,
      lixq: lixqCount,
    },
  }
}

export function filterTravelWallPhotos(
  items: TravelWallPhotoItem[],
  filter: TravelPhotoWallFilter,
): TravelWallPhotoItem[] {
  const yearFilter = (filter.year || '').trim()
  const cityFilter = (filter.city || '').trim()
  const authorFilter = (filter.author || '').trim()
  const seasonFilter = (filter.season || '').trim()
  const tagFilter = (filter.tag || '').trim().replace(/^#+/, '').toLowerCase()
  const queryFilter = (filter.query || '').trim().toLowerCase()
  const sortMode = filter.sort ?? 'newest'

  const favSet: ReadonlySet<string> | null = filter.onlyFavorited
    ? filter.favoritedIds instanceof Set
      ? filter.favoritedIds
      : new Set(filter.favoritedIds ?? [])
    : null

  const filtered = items.filter((item) => {
    if (yearFilter && yearFilter !== 'all' && item.year !== yearFilter) return false
    if (cityFilter && cityFilter !== 'all' && item.city !== cityFilter) return false
    if (authorFilter && authorFilter !== 'all' && item.author !== authorFilter) return false
    if (seasonFilter && seasonFilter !== 'all') {
      const itemSeason = item.season ?? inferPhotoSeason(item.visitedOn)
      if (itemSeason !== seasonFilter) return false
    }
    if (tagFilter && tagFilter !== 'all') {
      const itemTags = item.tags ?? extractPhotoHashtags(`${item.placeName} ${item.caption} ${item.noteExcerpt}`)
      if (!itemTags.some((t) => t.toLowerCase() === tagFilter)) return false
    }
    if (filter.hasCaption && !(item.caption || '').trim()) return false
    if (favSet) {
      const uKey = makePhotoUniqueKey(item)
      if (!favSet.has(uKey) && !favSet.has(item.id)) return false
    }
    if (queryFilter) {
      const tagsText = (item.tags ?? []).join(' ')
      const haystack = `${item.placeName} ${item.city} ${item.caption} ${item.noteExcerpt} ${item.visitedOn} ${tagsText}`.toLowerCase()
      if (!haystack.includes(queryFilter)) return false
    }
    return true
  })

  return filtered.sort((a, b) => {
    if (sortMode === 'oldest') {
      return (
        a.visitedOn.localeCompare(b.visitedOn) ||
        a.placeId - b.placeId ||
        a.photoIndex - b.photoIndex
      )
    }
    if (sortMode === 'city') {
      return (
        a.city.localeCompare(b.city, 'zh-CN') ||
        b.visitedOn.localeCompare(a.visitedOn) ||
        a.photoIndex - b.photoIndex
      )
    }
    if (sortMode === 'place') {
      return (
        a.placeName.localeCompare(b.placeName, 'zh-CN') ||
        b.visitedOn.localeCompare(a.visitedOn) ||
        a.photoIndex - b.photoIndex
      )
    }
    if (sortMode === 'caption') {
      const aHas = Boolean(a.caption.trim())
      const bHas = Boolean(b.caption.trim())
      if (aHas !== bHas) return aHas ? -1 : 1
      return (
        a.caption.localeCompare(b.caption, 'zh-CN') ||
        b.visitedOn.localeCompare(a.visitedOn) ||
        a.photoIndex - b.photoIndex
      )
    }
    return (
      b.visitedOn.localeCompare(a.visitedOn) ||
      b.placeId - a.placeId ||
      a.photoIndex - b.photoIndex
    )
  })
}

export function groupWallPhotosByCity(items: TravelWallPhotoItem[]): TravelWallCityGroup[] {
  const map = new Map<string, TravelWallCityGroup>()

  for (const item of items) {
    const key = item.city || '未知城市'
    const existing = map.get(key)
    if (!existing) {
      map.set(key, {
        city: key,
        count: 1,
        latestDate: item.visitedOn,
        photos: [item],
      })
    } else {
      existing.count += 1
      if (item.visitedOn > existing.latestDate) {
        existing.latestDate = item.visitedOn
      }
      existing.photos.push(item)
    }
  }

  return [...map.values()].sort(
    (a, b) =>
      b.count - a.count ||
      b.latestDate.localeCompare(a.latestDate) ||
      a.city.localeCompare(b.city, 'zh-CN'),
  )
}

export function computeTravelPhotoTimeline(
  items: readonly TravelWallPhotoItem[],
  order: 'desc' | 'asc' = 'desc',
): TravelPhotoTimelineNode[] {
  const map = new Map<string, TravelWallPhotoItem[]>()
  for (const item of items) {
    const key = item.month || item.visitedOn.slice(0, 7) || item.year || '未知'
    const list = map.get(key)
    if (list) list.push(item)
    else map.set(key, [item])
  }

  const nodes: TravelPhotoTimelineNode[] = []
  for (const [periodKey, group] of map.entries()) {
    const sorted = [...group].sort(
      (a, b) => b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex,
    )
    const first = sorted[0]!
    const year = first.year || periodKey.slice(0, 4)
    const season = first.season ?? inferPhotoSeason(first.visitedOn)
    const mMatch = /^(\d{4})-(\d{2})$/.exec(periodKey)
    const periodLabel = mMatch ? `${mMatch[1]} 年 ${Number(mMatch[2])} 月` : `${periodKey} 时期`
    const cities = [...new Set(sorted.map((p) => p.city).filter(Boolean))]
    nodes.push({
      periodKey,
      periodLabel,
      year,
      season,
      cities,
      count: sorted.length,
      photos: sorted,
    })
  }

  nodes.sort((a, b) =>
    order === 'asc'
      ? a.periodKey.localeCompare(b.periodKey)
      : b.periodKey.localeCompare(a.periodKey),
  )
  return nodes
}

export function buildTravelPhotoCollections(
  items: readonly TravelWallPhotoItem[],
  favoritedIds: ReadonlySet<string> | readonly string[] = [],
): TravelPhotoCollection[] {
  if (!items.length) return []
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds)
  const collections: TravelPhotoCollection[] = []

  const buildCollectionFromList = (
    id: string,
    kind: TravelPhotoCollection['kind'],
    title: string,
    list: TravelWallPhotoItem[],
  ): TravelPhotoCollection | null => {
    if (!list.length) return null
    const sorted = [...list].sort((a, b) => b.visitedOn.localeCompare(a.visitedOn))
    const cover = sorted.find((p) => Boolean(p.caption.trim())) ?? sorted[0]!
    const cities = [...new Set(sorted.map((p) => p.city).filter(Boolean))]
    const dates = sorted.map((p) => p.visitedOn).filter(Boolean).sort()
    const start = dates[0] ?? ''
    const end = dates[dates.length - 1] ?? start
    return {
      id,
      kind,
      title,
      subtitle: `${cities.slice(0, 3).join(' · ')} · ${list.length} 张`,
      coverDataUrl: cover.dataUrl,
      count: list.length,
      cities,
      dateRange: { start, end },
      photoIds: sorted.map((p) => makePhotoUniqueKey(p)),
    }
  }

  const favItems = items.filter((p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id))
  const favCol = buildCollectionFromList('col:favorites', 'favorites', '精选星标影集', favItems)
  if (favCol) collections.push(favCol)

  const byCity = groupWallPhotosByCity([...items])
  for (const cg of byCity.slice(0, 3)) {
    const col = buildCollectionFromList(`col:city:${cg.city}`, 'city', `${cg.city}漫游记`, cg.photos)
    if (col) collections.push(col)
  }

  for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
    const seasonItems = items.filter((p) => (p.season ?? inferPhotoSeason(p.visitedOn)) === season)
    if (seasonItems.length >= 2) {
      const col = buildCollectionFromList(
        `col:season:${season}`,
        'season',
        `${TRAVEL_SEASON_LABELS[season]}拾光`,
        seasonItems,
      )
      if (col) collections.push(col)
    }
  }

  return collections
}

export function toggleFavoritePhotoId(
  current: readonly string[],
  photoKey: string,
): string[] {
  const clean = photoKey.trim()
  if (!clean) return [...current]
  const exists = current.includes(clean)
  if (exists) return current.filter((k) => k !== clean)
  return [clean, ...current]
}

export function formatTravelPhotoWallMarkdown(
  items: readonly TravelWallPhotoItem[],
  options: {
    title?: string
    authorName?: (author: string) => string
    favoritedIds?: ReadonlySet<string> | readonly string[]
  } = {},
): string {
  const heading = (options.title || '旅行相册画廊索引').trim()
  const resolveAuthor = options.authorName ?? ((who: string) => (who === 'lixq' ? 'Lixq' : 'Tangwz'))
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const stats = summarizeTravelPhotoWall([...items])
  const lines: string[] = [
    `# ${heading}`,
    '',
    `- **收录照片**：${stats.totalPhotos} 张（足迹 ${stats.placesWithPhotos} 处 · 城市 ${stats.totalCities} 座）`,
    `- **年份跨度**：${stats.years.length ? stats.years.join('、') : '暂无'}`,
  ]
  if (favSet.size > 0) {
    lines.push(`- **星标珍藏**：${favSet.size} 张`)
  }
  lines.push('')

  const timeline = computeTravelPhotoTimeline(items, 'desc')
  for (const node of timeline) {
    lines.push(`## ${node.periodLabel}（${TRAVEL_SEASON_LABELS[node.season]} · ${node.count} 张）`)
    for (const p of node.photos) {
      const starred = favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id) ? ' ★' : ''
      const cap = p.caption || p.noteExcerpt || '无注释'
      const tagStr = p.tags?.length ? ` \`${p.tags.map((t) => `#${t}`).join(' ')}\`` : ''
      lines.push(
        `- **${p.visitedOn}** [${p.city} · ${p.placeName}] ${cap} — *${resolveAuthor(p.author)}*${starred}${tagStr}`,
      )
    }
    lines.push('')
  }

  return lines.join('\n').trim()
}

export interface TravelPhotoStorySlide {
  index: number
  total: number
  photo: TravelWallPhotoItem
  title: string
  subtitle: string
  caption: string
  isFavorited: boolean
}

export function buildTravelPhotoStorySequence(
  items: readonly TravelWallPhotoItem[],
  options: {
    order?: 'chronological' | 'reverse' | 'highlights'
    limit?: number
    favoritedIds?: ReadonlySet<string> | readonly string[]
  } = {},
): TravelPhotoStorySlide[] {
  if (!items.length) return []
  const order = options.order ?? 'chronological'
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const isFav = (p: TravelWallPhotoItem) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id)

  const sorted = [...items].sort((a, b) => {
    if (order === 'highlights') {
      const aFav = isFav(a) ? 1 : 0
      const bFav = isFav(b) ? 1 : 0
      if (aFav !== bFav) return bFav - aFav
      const aCap = a.caption.trim() ? 1 : 0
      const bCap = b.caption.trim() ? 1 : 0
      if (aCap !== bCap) return bCap - aCap
      return b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex
    }
    if (order === 'reverse') {
      return b.visitedOn.localeCompare(a.visitedOn) || b.placeId - a.placeId || a.photoIndex - b.photoIndex
    }
    return a.visitedOn.localeCompare(b.visitedOn) || a.placeId - b.placeId || a.photoIndex - b.photoIndex
  })

  const maxCount = options.limit && options.limit > 0 ? Math.min(options.limit, sorted.length) : sorted.length
  const sliced = sorted.slice(0, maxCount)
  const total = sliced.length

  return sliced.map((photo, index) => ({
    index,
    total,
    photo,
    title: `${photo.city} · ${photo.placeName}`,
    subtitle: `${photo.visitedOn} · ${TRAVEL_SEASON_LABELS[photo.season ?? inferPhotoSeason(photo.visitedOn)]}`,
    caption: photo.caption || photo.noteExcerpt || '旅途瞬间',
    isFavorited: isFav(photo),
  }))
}

export interface TravelPhotoJourneyLeg {
  fromCity: string
  toCity: string
  startDate: string
  endDate: string
  photoCount: number
  placeCount: number
}

export interface TravelPhotoJourneySummary {
  visitedCities: string[]
  legs: TravelPhotoJourneyLeg[]
  totalTransitions: number
  dateSpan: { start: string; end: string }
  longestStayCity: string | null
}

export function summarizeTravelPhotoJourneys(
  items: readonly TravelWallPhotoItem[],
): TravelPhotoJourneySummary {
  if (!items.length) {
    return {
      visitedCities: [],
      legs: [],
      totalTransitions: 0,
      dateSpan: { start: '', end: '' },
      longestStayCity: null,
    }
  }

  const chronological = [...items].sort(
    (a, b) => a.visitedOn.localeCompare(b.visitedOn) || a.placeId - b.placeId || a.photoIndex - b.photoIndex,
  )

  const visitedCities: string[] = []
  const cityCounts = new Map<string, number>()
  const legs: TravelPhotoJourneyLeg[] = []

  let prevCity = ''
  let prevDate = ''
  let prevPlaceIds = new Set<number>()
  let prevPhotoCount = 0

  for (const item of chronological) {
    const city = item.city || '未知城市'
    cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1)

    if (!visitedCities.includes(city)) {
      visitedCities.push(city)
    }

    if (!prevCity) {
      prevCity = city
      prevDate = item.visitedOn
      prevPlaceIds = new Set([item.placeId])
      prevPhotoCount = 1
      continue
    }

    if (city === prevCity) {
      prevPlaceIds.add(item.placeId)
      prevPhotoCount += 1
      prevDate = item.visitedOn || prevDate
    } else {
      legs.push({
        fromCity: prevCity,
        toCity: city,
        startDate: prevDate,
        endDate: item.visitedOn,
        photoCount: prevPhotoCount,
        placeCount: prevPlaceIds.size,
      })
      prevCity = city
      prevDate = item.visitedOn
      prevPlaceIds = new Set([item.placeId])
      prevPhotoCount = 1
    }
  }

  let longestStayCity: string | null = null
  let maxPhotos = -1
  for (const [city, count] of cityCounts.entries()) {
    if (count > maxPhotos) {
      maxPhotos = count
      longestStayCity = city
    }
  }

  const start = chronological[0]?.visitedOn ?? ''
  const end = chronological[chronological.length - 1]?.visitedOn ?? start

  return {
    visitedCities,
    legs,
    totalTransitions: legs.length,
    dateSpan: { start, end },
    longestStayCity,
  }
}

export function applyBatchCaptionAndTags(
  items: readonly TravelWallPhotoItem[],
  targetKeys: ReadonlySet<string> | readonly string[],
  options: {
    captionPrefix?: string
    captionSuffix?: string
    addTags?: readonly string[]
  } = {},
): TravelWallPhotoItem[] {
  const keySet = targetKeys instanceof Set ? targetKeys : new Set(targetKeys)
  const prefix = (options.captionPrefix || '').trim()
  const suffix = (options.captionSuffix || '').trim()
  const cleanNewTags = (options.addTags ?? [])
    .map((t) => t.trim().replace(/^#+/, ''))
    .filter(Boolean)

  return items.map((item) => {
    const uKey = makePhotoUniqueKey(item)
    if (!keySet.has(uKey) && !keySet.has(item.id)) return item

    let nextCaption = item.caption
    if (prefix) {
      nextCaption = nextCaption ? `${prefix} ${nextCaption}` : prefix
    }
    if (suffix) {
      nextCaption = nextCaption ? `${nextCaption} ${suffix}` : suffix
    }

    const mergedTags = [...(item.tags ?? [])]
    const seen = new Set(mergedTags.map((t) => t.toLowerCase()))
    for (const tag of cleanNewTags) {
      const lower = tag.toLowerCase()
      if (!seen.has(lower)) {
        seen.add(lower)
        mergedTags.push(tag)
      }
    }

    return {
      ...item,
      caption: nextCaption,
      tags: mergedTags,
    }
  })
}

export interface TravelPhotoStoryChapter {
  id: string
  title: string
  summary: string
  dateRange: { start: string; end: string }
  cities: string[]
  season: TravelSeasonKey
  coverDataUrl: string
  photoCount: number
  tags: string[]
  photos: TravelWallPhotoItem[]
}

export function buildTravelPhotoStoryChapters(
  items: readonly TravelWallPhotoItem[],
  options: {
    groupBy?: 'city-month' | 'day'
    favoritedIds?: ReadonlySet<string> | readonly string[]
  } = {},
): TravelPhotoStoryChapter[] {
  if (!items.length) return []
  const groupBy = options.groupBy ?? 'city-month'
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const groups = new Map<string, TravelWallPhotoItem[]>()
  for (const item of items) {
    const key =
      groupBy === 'day'
        ? `${item.visitedOn || '未知日期'}::${item.city || '未知城市'}`
        : `${item.month || item.year || '未知'}::${item.city || '未知城市'}`
    const list = groups.get(key)
    if (list) list.push(item)
    else groups.set(key, [item])
  }

  const chapters: TravelPhotoStoryChapter[] = []
  for (const [key, list] of groups.entries()) {
    const sorted = [...list].sort(
      (a, b) => b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex,
    )
    const first = sorted[0]!
    const cover =
      sorted.find((p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id)) ??
      sorted.find((p) => Boolean(p.caption.trim())) ??
      first
    const dates = sorted.map((p) => p.visitedOn).filter(Boolean).sort()
    const start = dates[0] ?? ''
    const end = dates[dates.length - 1] ?? start
    const cities = [...new Set(sorted.map((p) => p.city).filter(Boolean))]
    const tags = [...new Set(sorted.flatMap((p) => p.tags ?? []))].slice(0, 5)
    const placeNames = [...new Set(sorted.map((p) => p.placeName).filter(Boolean))]
    const season = first.season ?? inferPhotoSeason(first.visitedOn)
    const title =
      groupBy === 'day'
        ? `${first.visitedOn} · ${first.city}`
        : `${first.city} · ${TRAVEL_SEASON_LABELS[season]}章节`
    const summary = `走过 ${placeNames.slice(0, 3).join('、')}${placeNames.length > 3 ? ` 等 ${placeNames.length} 处` : ''}，收录 ${sorted.length} 张瞬间`

    chapters.push({
      id: `chapter:${key}`,
      title,
      summary,
      dateRange: { start, end },
      cities,
      season,
      coverDataUrl: cover.dataUrl,
      photoCount: sorted.length,
      tags,
      photos: sorted,
    })
  }

  return chapters.sort((a, b) => b.dateRange.end.localeCompare(a.dateRange.end))
}

export type TravelPhotoCollageSpan = 'hero' | 'wide' | 'tall' | 'normal'

export interface TravelPhotoCollageCell {
  photo: TravelWallPhotoItem
  span: TravelPhotoCollageSpan
  order: number
}

export function computeTravelPhotoCollageLayout(
  items: readonly TravelWallPhotoItem[],
  favoritedIds: ReadonlySet<string> | readonly string[] = [],
): TravelPhotoCollageCell[] {
  if (!items.length) return []
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds)

  return items.map((photo, index) => {
    const isFav = favSet.has(makePhotoUniqueKey(photo)) || favSet.has(photo.id)
    let span: TravelPhotoCollageSpan = 'normal'
    if (index === 0 || (isFav && index % 5 === 0)) {
      span = 'hero'
    } else if (photo.caption.trim().length >= 16 && index % 4 === 2) {
      span = 'wide'
    } else if (index % 6 === 3) {
      span = 'tall'
    }
    return { photo, span, order: index }
  })
}

export interface TravelPhotoMetadataSummary {
  total: number
  captionedCount: number
  taggedCount: number
  favoritedCount: number
  captionRate: number
  uniquePlaces: number
  dateSpan: { start: string; end: string }
}

export function summarizeTravelPhotoMetadata(
  items: readonly TravelWallPhotoItem[],
  favoritedIds: ReadonlySet<string> | readonly string[] = [],
): TravelPhotoMetadataSummary {
  if (!items.length) {
    return {
      total: 0,
      captionedCount: 0,
      taggedCount: 0,
      favoritedCount: 0,
      captionRate: 0,
      uniquePlaces: 0,
      dateSpan: { start: '', end: '' },
    }
  }
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds)
  let captionedCount = 0
  let taggedCount = 0
  let favoritedCount = 0
  const placeIds = new Set<number>()
  const dates: string[] = []

  for (const item of items) {
    if (item.caption.trim()) captionedCount += 1
    if ((item.tags?.length ?? 0) > 0) taggedCount += 1
    if (favSet.has(makePhotoUniqueKey(item)) || favSet.has(item.id)) favoritedCount += 1
    placeIds.add(item.placeId)
    if (item.visitedOn) dates.push(item.visitedOn)
  }

  dates.sort()
  return {
    total: items.length,
    captionedCount,
    taggedCount,
    favoritedCount,
    captionRate: Math.round((captionedCount / items.length) * 100),
    uniquePlaces: placeIds.size,
    dateSpan: {
      start: dates[0] ?? '',
      end: dates[dates.length - 1] ?? '',
    },
  }
}

export interface TravelPhotoExportManifest {
  version: 5
  exportedAt: string
  count: number
  cities: string[]
  dateSpan: { start: string; end: string }
  items: Array<{
    key: string
    placeId: number
    placeName: string
    city: string
    visitedOn: string
    author: string
    caption: string
    tags: string[]
    dataUrl?: string
  }>
}

export function buildTravelPhotoExportManifest(
  items: readonly TravelWallPhotoItem[],
  options: {
    includeDataUrls?: boolean
    exportedAt?: string
  } = {},
): TravelPhotoExportManifest {
  const includeDataUrls = options.includeDataUrls ?? false
  const cities = [...new Set(items.map((p) => p.city).filter(Boolean))]
  const dates = items.map((p) => p.visitedOn).filter(Boolean).sort()

  return {
    version: 5,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    count: items.length,
    cities,
    dateSpan: {
      start: dates[0] ?? '',
      end: dates[dates.length - 1] ?? '',
    },
    items: items.map((p) => ({
      key: makePhotoUniqueKey(p),
      placeId: p.placeId,
      placeName: p.placeName,
      city: p.city,
      visitedOn: p.visitedOn,
      author: p.author,
      caption: p.caption,
      tags: [...(p.tags ?? [])],
      ...(includeDataUrls ? { dataUrl: p.dataUrl } : {}),
    })),
  }
}

export type TravelPhotoCaptionTemplateId = 'minimal' | 'journal' | 'postcard' | 'poetic'

export interface TravelPhotoCaptionTemplate {
  id: TravelPhotoCaptionTemplateId
  label: string
  description: string
}

export const TRAVEL_PHOTO_CAPTION_TEMPLATES: readonly TravelPhotoCaptionTemplate[] = [
  { id: 'minimal', label: '极简', description: '地点 · 日期 · 原图说' },
  { id: 'journal', label: '手账', description: '季节手账体记录' },
  { id: 'postcard', label: '明信片', description: '寄自某城的问候' },
  { id: 'poetic', label: '诗意', description: '短句与标签留白' },
]

export function applyTravelPhotoCaptionTemplate(
  photo: TravelWallPhotoItem,
  templateId: TravelPhotoCaptionTemplateId = 'journal',
  authorName?: (author: string) => string,
): string {
  const resolveAuthor = authorName ?? ((who: string) => (who === 'lixq' ? 'Lixq' : 'Tangwz'))
  const seasonLabel = TRAVEL_SEASON_LABELS[photo.season ?? inferPhotoSeason(photo.visitedOn)]
  const body = (photo.caption || photo.noteExcerpt || '把这一刻留在相册里').trim()
  const tagLine = photo.tags?.length ? ` ${photo.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}` : ''

  if (templateId === 'minimal') {
    return `${photo.city} · ${photo.placeName}（${photo.visitedOn}）— ${body}`
  }
  if (templateId === 'postcard') {
    return `寄自${photo.city}的${seasonLabel}明信片：${photo.visitedOn} 在「${photo.placeName}」，${body} —— ${resolveAuthor(photo.author)}${tagLine}`
  }
  if (templateId === 'poetic') {
    return `「${body}」\n—— ${photo.visitedOn} · ${photo.city} · ${photo.placeName}${tagLine}`
  }
  return `[${photo.visitedOn} · ${seasonLabel}] ${photo.city} · ${photo.placeName}：${body}（${resolveAuthor(photo.author)}）${tagLine}`
}

export interface TravelPhotoShareBundle {
  version: 6
  title: string
  summaryLine: string
  itemCount: number
  cities: string[]
  markdown: string
  manifest: TravelPhotoExportManifest
}

export function buildTravelPhotoShareBundle(
  items: readonly TravelWallPhotoItem[],
  options: {
    title?: string
    authorName?: (author: string) => string
    favoritedIds?: ReadonlySet<string> | readonly string[]
    exportedAt?: string
  } = {},
): TravelPhotoShareBundle {
  const title = (options.title || '我们的旅行相册精选').trim()
  const stats = summarizeTravelPhotoWall([...items])
  const summaryLine = `共 ${items.length} 张照片 · ${stats.totalCities} 座城市 · ${stats.placesWithPhotos} 处足迹`
  const markdown = formatTravelPhotoWallMarkdown(items, {
    title,
    authorName: options.authorName,
    favoritedIds: options.favoritedIds,
  })
  const manifest = buildTravelPhotoExportManifest(items, {
    exportedAt: options.exportedAt,
  })

  return {
    version: 6,
    title,
    summaryLine,
    itemCount: items.length,
    cities: stats.cities,
    markdown,
    manifest,
  }
}

export interface TravelPhotoCluster {
  id: string
  city: string
  startDate: string
  endDate: string
  photoCount: number
  placeCount: number
  coverDataUrl: string
  tags: string[]
  photos: TravelWallPhotoItem[]
}

function parseIsoDayMs(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((dateStr || '').trim())
  if (!m) return null
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

export function clusterTravelPhotosByProximity(
  items: readonly TravelWallPhotoItem[],
  options: {
    maxGapDays?: number
    favoritedIds?: ReadonlySet<string> | readonly string[]
  } = {},
): TravelPhotoCluster[] {
  if (!items.length) return []
  const maxGapDays = Math.max(0, options.maxGapDays ?? 3)
  const maxGapMs = maxGapDays * 86_400_000
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const sorted = [...items].sort(
    (a, b) =>
      a.city.localeCompare(b.city, 'zh-CN') ||
      a.visitedOn.localeCompare(b.visitedOn) ||
      a.placeId - b.placeId ||
      a.photoIndex - b.photoIndex,
  )

  const rawGroups: TravelWallPhotoItem[][] = []
  let currentGroup: TravelWallPhotoItem[] = []
  let prevCity = ''
  let prevMs: number | null = null

  for (const item of sorted) {
    const city = item.city || '未知城市'
    const curMs = parseIsoDayMs(item.visitedOn)

    if (!currentGroup.length) {
      currentGroup = [item]
      prevCity = city
      prevMs = curMs
      continue
    }

    const sameCity = city === prevCity
    const withinGap =
      curMs !== null && prevMs !== null
        ? Math.abs(curMs - prevMs) <= maxGapMs
        : item.visitedOn === currentGroup[currentGroup.length - 1]!.visitedOn

    if (sameCity && withinGap) {
      currentGroup.push(item)
      if (curMs !== null) prevMs = curMs
    } else {
      rawGroups.push(currentGroup)
      currentGroup = [item]
      prevCity = city
      prevMs = curMs
    }
  }
  if (currentGroup.length) rawGroups.push(currentGroup)

  const clusters: TravelPhotoCluster[] = rawGroups.map((group, idx) => {
    const ordered = [...group].sort(
      (a, b) => b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex,
    )
    const first = ordered[0]!
    const cover =
      ordered.find((p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id)) ??
      ordered.find((p) => Boolean(p.caption.trim())) ??
      first
    const dates = ordered.map((p) => p.visitedOn).filter(Boolean).sort()
    const startDate = dates[0] ?? ''
    const endDate = dates[dates.length - 1] ?? startDate
    const placeIds = new Set(ordered.map((p) => p.placeId))
    const tags = [...new Set(ordered.flatMap((p) => p.tags ?? []))].slice(0, 6)

    return {
      id: `cluster:${first.city}:${startDate || idx}`,
      city: first.city,
      startDate,
      endDate,
      photoCount: ordered.length,
      placeCount: placeIds.size,
      coverDataUrl: cover.dataUrl,
      tags,
      photos: ordered,
    }
  })

  return clusters.sort(
    (a, b) =>
      b.endDate.localeCompare(a.endDate) ||
      b.photoCount - a.photoCount ||
      a.city.localeCompare(b.city, 'zh-CN'),
  )
}

export function applyBatchTagsToPhotos(
  items: readonly TravelWallPhotoItem[],
  targetKeys: ReadonlySet<string> | readonly string[],
  options: {
    addTags?: readonly string[]
    removeTags?: readonly string[]
  } = {},
): TravelWallPhotoItem[] {
  const keySet = targetKeys instanceof Set ? targetKeys : new Set(targetKeys)
  const toAdd = (options.addTags ?? [])
    .map((t) => t.trim().replace(/^#+/, ''))
    .filter(Boolean)
  const toRemove = new Set(
    (options.removeTags ?? [])
      .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
      .filter(Boolean),
  )

  return items.map((item) => {
    const uKey = makePhotoUniqueKey(item)
    if (!keySet.has(uKey) && !keySet.has(item.id)) return item

    const nextTags = (item.tags ?? []).filter((t) => !toRemove.has(t.toLowerCase()))
    const seen = new Set(nextTags.map((t) => t.toLowerCase()))
    for (const tag of toAdd) {
      const lower = tag.toLowerCase()
      if (!seen.has(lower)) {
        seen.add(lower)
        nextTags.push(tag)
      }
    }

    return {
      ...item,
      tags: nextTags,
    }
  })
}

export interface TravelPhotoComparisonResult {
  photos: TravelWallPhotoItem[]
  cities: string[]
  sharedTags: string[]
  dayGap: number | null
  sameCity: boolean
  samePlace: boolean
  favoritedCount: number
}

export function buildTravelPhotoComparison(
  items: readonly TravelWallPhotoItem[],
  targetKeys: ReadonlySet<string> | readonly string[],
  options: {
    maxItems?: number
    favoritedIds?: ReadonlySet<string> | readonly string[]
  } = {},
): TravelPhotoComparisonResult {
  const maxItems = Math.max(2, options.maxItems ?? 4)
  const keySet = targetKeys instanceof Set ? targetKeys : new Set(targetKeys)
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const matched = items
    .filter((p) => keySet.has(makePhotoUniqueKey(p)) || keySet.has(p.id))
    .slice(0, maxItems)

  if (!matched.length) {
    return {
      photos: [],
      cities: [],
      sharedTags: [],
      dayGap: null,
      sameCity: false,
      samePlace: false,
      favoritedCount: 0,
    }
  }

  const cities = [...new Set(matched.map((p) => p.city).filter(Boolean))]
  const placeIds = new Set(matched.map((p) => p.placeId))
  const favoritedCount = matched.filter(
    (p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id),
  ).length

  let sharedTags: string[] = []
  if (matched.length >= 2) {
    const firstTags = matched[0]!.tags ?? []
    sharedTags = firstTags.filter((tag) => {
      const lower = tag.toLowerCase()
      return matched.slice(1).every((other) =>
        (other.tags ?? []).some((t) => t.toLowerCase() === lower),
      )
    })
  }

  const dayMsList = matched
    .map((p) => parseIsoDayMs(p.visitedOn))
    .filter((ms): ms is number => ms !== null)
  const dayGap =
    dayMsList.length >= 2
      ? Math.round((Math.max(...dayMsList) - Math.min(...dayMsList)) / 86_400_000)
      : null

  return {
    photos: matched,
    cities,
    sharedTags,
    dayGap,
    sameCity: cities.length === 1,
    samePlace: placeIds.size === 1,
    favoritedCount,
  }
}

export type TravelSlideshowIntervalMs = 2500 | 4000 | 6000

export const TRAVEL_SLIDESHOW_INTERVALS: ReadonlyArray<{
  ms: TravelSlideshowIntervalMs
  label: string
}> = [
  { ms: 2500, label: '2.5s' },
  { ms: 4000, label: '4s' },
  { ms: 6000, label: '6s' },
]

export interface TravelSlideshowProgress {
  current: number
  total: number
  percent: number
}

export function buildTravelSlideshowDeck(
  items: readonly TravelWallPhotoItem[],
  options: {
    shuffle?: boolean
    onlyFavorited?: boolean
    favoritedIds?: ReadonlySet<string> | readonly string[]
  } = {},
): TravelWallPhotoItem[] {
  let pool = [...items]
  if (options.onlyFavorited) {
    const favSet =
      options.favoritedIds instanceof Set
        ? options.favoritedIds
        : new Set(options.favoritedIds ?? [])
    pool = pool.filter(
      (p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id),
    )
  }
  if (options.shuffle && pool.length > 1) {
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = pool[i]!
      pool[i] = pool[j]!
      pool[j] = tmp
    }
  }
  return pool
}

export function computeSlideshowProgress(
  index: number,
  total: number,
): TravelSlideshowProgress {
  if (total <= 0) {
    return { current: 0, total: 0, percent: 0 }
  }
  const safeIndex = ((index % total) + total) % total
  const current = safeIndex + 1
  return {
    current,
    total,
    percent: Math.round((current / total) * 100),
  }
}

export interface TravelAlbumHighlightSummary {
  totalPhotos: number
  cityCount: number
  placeCount: number
  favoritedCount: number
  topCity: string | null
  topTags: string[]
  dateRange: { start: string; end: string } | null
}

export function buildTravelAlbumHighlights(
  items: readonly TravelWallPhotoItem[],
  favoritedIds?: ReadonlySet<string> | readonly string[],
): TravelAlbumHighlightSummary {
  const favSet =
    favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds ?? [])
  const cityCounts = new Map<string, number>()
  const placeIds = new Set<number>()
  const tagCounts = new Map<string, number>()
  const dates: string[] = []
  let favoritedCount = 0

  for (const item of items) {
    if (item.city) {
      cityCounts.set(item.city, (cityCounts.get(item.city) ?? 0) + 1)
    }
    if (item.placeId) {
      placeIds.add(item.placeId)
    }
    if (favSet.has(makePhotoUniqueKey(item)) || favSet.has(item.id)) {
      favoritedCount += 1
    }
    for (const tag of item.tags ?? []) {
      const clean = tag.trim()
      if (clean) {
        tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1)
      }
    }
    if (item.visitedOn) {
      dates.push(item.visitedOn)
    }
  }

  let topCity: string | null = null
  let topCityCount = 0
  for (const [city, count] of cityCounts.entries()) {
    if (count > topCityCount) {
      topCity = city
      topCityCount = count
    }
  }

  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([tag]) => tag)

  dates.sort()
  const dateRange =
    dates.length > 0
      ? { start: dates[0]!, end: dates[dates.length - 1]! }
      : null

  return {
    totalPhotos: items.length,
    cityCount: cityCounts.size,
    placeCount: placeIds.size,
    favoritedCount,
    topCity,
    topTags,
    dateRange,
  }
}

export function formatTravelAlbumMarkdown(
  items: readonly TravelWallPhotoItem[],
  options: {
    title?: string
    favoritedIds?: ReadonlySet<string> | readonly string[]
    maxItems?: number
  } = {},
): string {
  const title = options.title?.trim() || '旅行相册手记'
  const summary = buildTravelAlbumHighlights(items, options.favoritedIds)
  const lines: string[] = [`# ${title}`, '']

  const stats: string[] = [
    `共 ${summary.totalPhotos} 张照片`,
    `${summary.cityCount} 座城市`,
    `${summary.placeCount} 个足迹`,
  ]
  if (summary.favoritedCount > 0) {
    stats.push(`${summary.favoritedCount} 张精选`)
  }
  if (summary.dateRange) {
    stats.push(
      summary.dateRange.start === summary.dateRange.end
        ? summary.dateRange.start
        : `${summary.dateRange.start} ~ ${summary.dateRange.end}`,
    )
  }
  lines.push(`> ${stats.join(' · ')}`)
  if (summary.topTags.length > 0) {
    lines.push(`> 热门标签：${summary.topTags.map((t) => `#${t}`).join(' ')}`)
  }
  lines.push('')

  const limit = Math.max(1, options.maxItems ?? 12)
  for (const item of items.slice(0, limit)) {
    const meta = [item.city, item.placeName, item.visitedOn]
      .filter(Boolean)
      .join(' · ')
    const caption = item.caption?.trim()
    lines.push(caption ? `- **${meta}**：${caption}` : `- **${meta}**`)
  }
  if (items.length > limit) {
    lines.push(`- …以及其余 ${items.length - limit} 张照片`)
  }

  return lines.join('\n')
}

export interface TravelPhotoCaptionAudit {
  total: number
  captionedCount: number
  uncaptionedCount: number
  coveragePercent: number
  taggedCount: number
  untaggedCount: number
  uncaptionedPhotoIds: string[]
  duplicateCaptions: Array<{
    caption: string
    count: number
    photoIds: string[]
  }>
}

export function auditTravelPhotoWallCaptions(
  items: readonly TravelWallPhotoItem[],
): TravelPhotoCaptionAudit {
  const total = items.length
  let captionedCount = 0
  let taggedCount = 0
  const uncaptionedPhotoIds: string[] = []
  const captionGroups = new Map<string, string[]>()

  for (const item of items) {
    const caption = (item.caption ?? '').trim()
    if (caption) {
      captionedCount += 1
      const list = captionGroups.get(caption) ?? []
      list.push(item.id)
      captionGroups.set(caption, list)
    } else {
      uncaptionedPhotoIds.push(item.id)
    }
    if ((item.tags ?? []).some((t) => t.trim().length > 0)) {
      taggedCount += 1
    }
  }

  const duplicateCaptions: TravelPhotoCaptionAudit['duplicateCaptions'] = []
  for (const [caption, photoIds] of captionGroups.entries()) {
    if (photoIds.length > 1) {
      duplicateCaptions.push({
        caption,
        count: photoIds.length,
        photoIds,
      })
    }
  }
  duplicateCaptions.sort((a, b) => b.count - a.count || a.caption.localeCompare(b.caption))

  const uncaptionedCount = total - captionedCount
  const coveragePercent = total > 0 ? Math.round((captionedCount / total) * 100) : 0

  return {
    total,
    captionedCount,
    uncaptionedCount,
    coveragePercent,
    taggedCount,
    untaggedCount: total - taggedCount,
    uncaptionedPhotoIds,
    duplicateCaptions,
  }
}

export interface TravelAlbumSeasonalDigestEntry {
  key: string
  year: string
  season: TravelSeasonKey
  seasonLabel: string
  count: number
  cities: string[]
  coverDataUrl: string
  sampleCaptions: string[]
  favoritedCount: number
}

const SEASON_ORDER: Record<TravelSeasonKey, number> = {
  spring: 1,
  summer: 2,
  autumn: 3,
  winter: 4,
}

export function buildTravelAlbumSeasonalDigest(
  items: readonly TravelWallPhotoItem[],
  favoritedIds?: ReadonlySet<string> | readonly string[],
): TravelAlbumSeasonalDigestEntry[] {
  const favSet =
    favoritedIds instanceof Set
      ? favoritedIds
      : new Set(Array.isArray(favoritedIds) ? favoritedIds : [])

  const buckets = new Map<
    string,
    {
      year: string
      season: TravelSeasonKey
      items: TravelWallPhotoItem[]
    }
  >()

  for (const item of items) {
    const year = item.year || '未知年份'
    const season = item.season
    const key = `${year}-${season}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { year, season, items: [] }
      buckets.set(key, bucket)
    }
    bucket.items.push(item)
  }

  const entries: TravelAlbumSeasonalDigestEntry[] = []
  for (const [key, bucket] of buckets.entries()) {
    const citiesSet = new Set<string>()
    const captionsSet = new Set<string>()
    let favoritedCount = 0

    for (const item of bucket.items) {
      if (item.city) citiesSet.add(item.city)
      const cap = (item.caption ?? '').trim()
      if (cap && captionsSet.size < 3) captionsSet.add(cap)
      if (favSet.has(item.id) || favSet.has(makePhotoUniqueKey(item))) {
        favoritedCount += 1
      }
    }

    entries.push({
      key,
      year: bucket.year,
      season: bucket.season,
      seasonLabel: TRAVEL_SEASON_LABELS[bucket.season],
      count: bucket.items.length,
      cities: [...citiesSet],
      coverDataUrl: bucket.items[0]?.dataUrl ?? '',
      sampleCaptions: [...captionsSet],
      favoritedCount,
    })
  }

  entries.sort((a, b) => {
    const yearDiff = b.year.localeCompare(a.year)
    if (yearDiff !== 0) return yearDiff
    return SEASON_ORDER[b.season] - SEASON_ORDER[a.season]
  })

  return entries
}

export function applyBatchCaptionPrefix(
  items: readonly TravelWallPhotoItem[],
  targetIds: ReadonlySet<string> | readonly string[],
  prefix: string,
  options: { onlyEmpty?: boolean } = {},
): TravelWallPhotoItem[] {
  const cleanPrefix = prefix.trim()
  if (!cleanPrefix) return [...items]

  const targetSet =
    targetIds instanceof Set ? targetIds : new Set(targetIds)

  return items.map((item) => {
    if (!targetSet.has(item.id) && !targetSet.has(makePhotoUniqueKey(item))) {
      return item
    }
    const existing = (item.caption ?? '').trim()
    if (options.onlyEmpty && existing.length > 0) {
      return item
    }
    if (existing.startsWith(cleanPrefix)) {
      return item
    }
    const nextCaption = existing ? `${cleanPrefix} ${existing}` : cleanPrefix
    return {
      ...item,
      caption: nextCaption,
    }
  })
}

export interface TravelCityPassport {
  city: string
  visitCount: number
  photoCount: number
  favoritedCount: number
  firstVisit: string
  lastVisit: string
  seasons: TravelSeasonKey[]
  coverDataUrl: string
  topTags: string[]
}

export function buildTravelCityPassports(
  items: readonly TravelWallPhotoItem[],
  favoritedIds: ReadonlySet<string> | readonly string[] = [],
): TravelCityPassport[] {
  if (!items.length) return []
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds)

  const byCity = new Map<string, TravelWallPhotoItem[]>()
  for (const item of items) {
    const city = (item.city || '').trim() || '未知城市'
    const list = byCity.get(city)
    if (list) list.push(item)
    else byCity.set(city, [item])
  }

  const passports: TravelCityPassport[] = []
  for (const [city, list] of byCity.entries()) {
    const sorted = [...list].sort(
      (a, b) => b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex,
    )
    const placeIds = new Set(sorted.map((p) => p.placeId))
    const dates = sorted.map((p) => p.visitedOn).filter(Boolean).sort()
    const seasonsSet = new Set<TravelSeasonKey>()
    const tagCount = new Map<string, { tag: string; count: number }>()
    let favoritedCount = 0

    for (const p of sorted) {
      if (favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id)) {
        favoritedCount += 1
      }
      seasonsSet.add(p.season ?? inferPhotoSeason(p.visitedOn))
      for (const t of p.tags ?? []) {
        const lower = t.toLowerCase()
        const prev = tagCount.get(lower)
        tagCount.set(lower, { tag: prev?.tag ?? t, count: (prev?.count ?? 0) + 1 })
      }
    }

    const cover = sorted.find((p) => Boolean(p.caption.trim())) ?? sorted[0]!
    const topTags = [...tagCount.values()]
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'))
      .slice(0, 3)
      .map((t) => t.tag)

    passports.push({
      city,
      visitCount: placeIds.size,
      photoCount: sorted.length,
      favoritedCount,
      firstVisit: dates[0] ?? '',
      lastVisit: dates[dates.length - 1] ?? '',
      seasons: [...seasonsSet],
      coverDataUrl: cover.dataUrl,
      topTags,
    })
  }

  return passports.sort(
    (a, b) =>
      b.photoCount - a.photoCount ||
      b.lastVisit.localeCompare(a.lastVisit) ||
      a.city.localeCompare(b.city, 'zh-CN'),
  )
}

export interface TravelMemoryFlashback {
  yearsAgo: number
  year: string
  label: string
  matchMode: 'exact-day' | 'same-month'
  cities: string[]
  photos: TravelWallPhotoItem[]
}

export function buildTravelMemoryFlashbacks(
  items: readonly TravelWallPhotoItem[],
  referenceDate: string = new Date().toISOString().slice(0, 10),
): TravelMemoryFlashback[] {
  if (!items.length) return []
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(referenceDate.trim())
  if (!m) return []
  const refYear = Number(m[1])
  const refMonth = m[2]!
  const refDay = m[3]!

  const byYear = new Map<number, { exact: TravelWallPhotoItem[]; month: TravelWallPhotoItem[] }>()
  for (const item of items) {
    const pm = /^(\d{4})-(\d{2})-(\d{2})/.exec((item.visitedOn || '').trim())
    if (!pm) continue
    const pYear = Number(pm[1])
    if (pYear >= refYear) continue
    if (pm[2] !== refMonth) continue

    const bucket = byYear.get(pYear) ?? { exact: [], month: [] }
    if (pm[3] === refDay) bucket.exact.push(item)
    bucket.month.push(item)
    byYear.set(pYear, bucket)
  }

  const flashbacks: TravelMemoryFlashback[] = []
  for (const [yearNum, bucket] of [...byYear.entries()].sort((a, b) => b[0] - a[0])) {
    const yearsAgo = refYear - yearNum
    const useExact = bucket.exact.length > 0
    const photos = [...(useExact ? bucket.exact : bucket.month)].sort(
      (a, b) => b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex,
    )
    const cities = [...new Set(photos.map((p) => p.city).filter(Boolean))]
    flashbacks.push({
      yearsAgo,
      year: String(yearNum),
      label: useExact ? `${yearsAgo} 年前今日` : `${yearsAgo} 年前同月`,
      matchMode: useExact ? 'exact-day' : 'same-month',
      cities,
      photos,
    })
  }

  return flashbacks
}

export type TravelPhotoQuickPreset = 'all' | 'favorited' | 'uncaptioned' | 'captioned'

export function filterTravelPhotosByQuickPreset(
  items: readonly TravelWallPhotoItem[],
  preset: TravelPhotoQuickPreset,
  favoritedIds: ReadonlySet<string> | readonly string[] = [],
): TravelWallPhotoItem[] {
  if (preset === 'all') return [...items]
  if (preset === 'uncaptioned') {
    return items.filter((p) => !(p.caption || '').trim())
  }
  if (preset === 'captioned') {
    return items.filter((p) => Boolean((p.caption || '').trim()))
  }
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds)
  return items.filter((p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id))
}

export interface TravelPhotoTimelineCluster {
  monthKey: string
  monthLabel: string
  cities: string[]
  photoCount: number
  captionedCount: number
  coverDataUrl: string
  photos: TravelWallPhotoItem[]
}

export function groupTravelPhotosByMonth(
  items: readonly TravelWallPhotoItem[],
): TravelPhotoTimelineCluster[] {
  if (!items.length) return []
  const byMonth = new Map<string, TravelWallPhotoItem[]>()
  for (const item of items) {
    const key = /^\d{4}-\d{2}/.test((item.visitedOn || '').trim())
      ? item.visitedOn.trim().slice(0, 7)
      : (item.month || item.year || '未知')
    const list = byMonth.get(key)
    if (list) list.push(item)
    else byMonth.set(key, [item])
  }

  const clusters: TravelPhotoTimelineCluster[] = []
  for (const [monthKey, list] of byMonth.entries()) {
    const sorted = [...list].sort(
      (a, b) => b.visitedOn.localeCompare(a.visitedOn) || a.photoIndex - b.photoIndex,
    )
    const m = /^(\d{4})-(\d{2})$/.exec(monthKey)
    const monthLabel = m ? `${m[1]} 年 ${m[2]} 月` : monthKey
    const cities = [...new Set(sorted.map((p) => p.city).filter(Boolean))]
    const captionedCount = sorted.filter((p) => Boolean((p.caption || '').trim())).length
    const cover = sorted.find((p) => Boolean((p.caption || '').trim())) ?? sorted[0]!
    clusters.push({
      monthKey,
      monthLabel,
      cities,
      photoCount: sorted.length,
      captionedCount,
      coverDataUrl: cover.dataUrl,
      photos: sorted,
    })
  }

  return clusters.sort((a, b) => b.monthKey.localeCompare(a.monthKey))
}

export function selectSmartAlbumCover(
  items: readonly TravelWallPhotoItem[],
  favoritedIds: ReadonlySet<string> | readonly string[] = [],
): TravelWallPhotoItem | null {
  if (!items.length) return null
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds)

  let best: TravelWallPhotoItem | null = null
  let bestScore = -1

  for (const item of items) {
    const isFav = favSet.has(makePhotoUniqueKey(item)) || favSet.has(item.id)
    const hasCaption = Boolean((item.caption || '').trim())
    const hasTags = (item.tags?.length ?? 0) > 0
    const score = (isFav ? 4 : 0) + (hasCaption ? 2 : 0) + (hasTags ? 1 : 0)

    if (
      !best ||
      score > bestScore ||
      (score === bestScore &&
        (item.visitedOn.localeCompare(best.visitedOn) > 0 ||
          (item.visitedOn === best.visitedOn && item.photoIndex < best.photoIndex)))
    ) {
      best = item
      bestScore = score
    }
  }

  return best
}

export interface TravelPhotoTagSummary {
  tag: string
  count: number
  cities: string[]
  latestDate: string
}

export function summarizeTravelPhotoTagCloud(
  items: readonly TravelWallPhotoItem[],
  limit = 12,
): TravelPhotoTagSummary[] {
  if (!items.length || limit <= 0) return []
  const map = new Map<
    string,
    { tag: string; count: number; cities: Set<string>; latestDate: string }
  >()

  for (const item of items) {
    for (const rawTag of item.tags ?? []) {
      const tag = rawTag.trim()
      if (!tag) continue
      const lower = tag.toLowerCase()
      const prev = map.get(lower)
      if (!prev) {
        map.set(lower, {
          tag,
          count: 1,
          cities: new Set(item.city ? [item.city] : []),
          latestDate: item.visitedOn || '',
        })
      } else {
        prev.count += 1
        if (item.city) prev.cities.add(item.city)
        if ((item.visitedOn || '').localeCompare(prev.latestDate) > 0) {
          prev.latestDate = item.visitedOn || ''
        }
      }
    }
  }

  return [...map.values()]
    .map((entry) => ({
      tag: entry.tag,
      count: entry.count,
      cities: [...entry.cities],
      latestDate: entry.latestDate,
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.latestDate.localeCompare(a.latestDate) ||
        a.tag.localeCompare(b.tag, 'zh-CN'),
    )
    .slice(0, limit)
}

export interface TravelPhotoActivityMonth {
  month: string
  monthKey: string
  label: string
  count: number
  cities: string[]
  level: 0 | 1 | 2 | 3
}

export interface TravelPhotoActivityCalendar {
  year: string
  availableYears: string[]
  maxCount: number
  months: TravelPhotoActivityMonth[]
}

export function buildTravelPhotoActivityCalendar(
  items: readonly TravelWallPhotoItem[],
  targetYear?: string,
): TravelPhotoActivityCalendar {
  const yearsSet = new Set<string>()
  for (const item of items) {
    if (item.year && /^\d{4}$/.test(item.year)) {
      yearsSet.add(item.year)
    }
  }
  const availableYears = [...yearsSet].sort((a, b) => b.localeCompare(a))
  const year =
    targetYear && availableYears.includes(targetYear)
      ? targetYear
      : availableYears[0] ?? String(new Date().getFullYear())

  const monthBuckets = Array.from({ length: 12 }, (_, idx) => {
    const month = String(idx + 1).padStart(2, '0')
    return {
      month,
      monthKey: `${year}-${month}`,
      label: `${idx + 1}月`,
      count: 0,
      cities: new Set<string>(),
    }
  })

  for (const item of items) {
    if (item.year !== year) continue
    const monthPart = item.month.includes('-') ? item.month.split('-')[1] : item.month
    const mIdx = Number(monthPart) - 1
    if (mIdx >= 0 && mIdx < 12) {
      monthBuckets[mIdx].count += 1
      if (item.city) monthBuckets[mIdx].cities.add(item.city)
    }
  }

  const maxCount = monthBuckets.reduce((max, b) => (b.count > max ? b.count : max), 0)

  const months: TravelPhotoActivityMonth[] = monthBuckets.map((b) => {
    let level: 0 | 1 | 2 | 3 = 0
    if (b.count > 0 && maxCount > 0) {
      const ratio = b.count / maxCount
      if (ratio >= 0.67) level = 3
      else if (ratio >= 0.34) level = 2
      else level = 1
    }
    return {
      month: b.month,
      monthKey: b.monthKey,
      label: b.label,
      count: b.count,
      cities: [...b.cities],
      level,
    }
  })

  return {
    year,
    availableYears,
    maxCount,
    months,
  }
}

export interface TravelPhotoInsights {
  totalCount: number
  captionedCount: number
  uncaptionedCount: number
  captionRate: number
  favoritedCount: number
  topCity: string
  topSeason: TravelSeasonKey | null
  byAuthor: {
    tangwz: { count: number; captioned: number }
    lixq: { count: number; captioned: number }
  }
}

export function summarizeTravelPhotoInsights(
  items: readonly TravelWallPhotoItem[],
  favoritedIds?: ReadonlySet<string> | readonly string[],
): TravelPhotoInsights {
  const favSet = favoritedIds instanceof Set ? favoritedIds : new Set(favoritedIds ?? [])
  const cityCounts = new Map<string, number>()
  const seasonCounts = new Map<TravelSeasonKey, number>()
  let captionedCount = 0
  let favoritedCount = 0
  const byAuthor = {
    tangwz: { count: 0, captioned: 0 },
    lixq: { count: 0, captioned: 0 },
  }

  for (const item of items) {
    const hasCaption = Boolean((item.caption || '').trim())
    if (hasCaption) captionedCount += 1
    if (favSet.has(makePhotoUniqueKey(item)) || favSet.has(item.id)) {
      favoritedCount += 1
    }
    if (item.city) {
      cityCounts.set(item.city, (cityCounts.get(item.city) ?? 0) + 1)
    }
    seasonCounts.set(item.season, (seasonCounts.get(item.season) ?? 0) + 1)

    const authorKey = item.author === 'lixq' ? 'lixq' : 'tangwz'
    byAuthor[authorKey].count += 1
    if (hasCaption) byAuthor[authorKey].captioned += 1
  }

  const totalCount = items.length
  const uncaptionedCount = totalCount - captionedCount
  const captionRate = totalCount > 0 ? Math.round((captionedCount / totalCount) * 100) : 0

  let topCity = ''
  let topCityCount = 0
  for (const [city, count] of cityCounts.entries()) {
    if (count > topCityCount) {
      topCity = city
      topCityCount = count
    }
  }

  let topSeason: TravelSeasonKey | null = null
  let topSeasonCount = 0
  for (const [season, count] of seasonCounts.entries()) {
    if (count > topSeasonCount) {
      topSeason = season
      topSeasonCount = count
    }
  }

  return {
    totalCount,
    captionedCount,
    uncaptionedCount,
    captionRate,
    favoritedCount,
    topCity,
    topSeason,
    byAuthor,
  }
}

export function pickRandomTravelPhoto(
  items: readonly TravelWallPhotoItem[],
  excludeKey?: string,
  rng: () => number = Math.random,
): { photo: TravelWallPhotoItem; index: number } | null {
  if (!items.length) return null
  if (items.length === 1) {
    return { photo: items[0], index: 0 }
  }
  const candidates = excludeKey
    ? items
        .map((photo, index) => ({ photo, index }))
        .filter((entry) => makePhotoUniqueKey(entry.photo) !== excludeKey && entry.photo.id !== excludeKey)
    : items.map((photo, index) => ({ photo, index }))

  const pool = candidates.length > 0 ? candidates : items.map((photo, index) => ({ photo, index }))
  const pickIdx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))
  return pool[pickIdx]
}

export interface TravelPhotoMilestone {
  id: string
  title: string
  achieved: boolean
  current: number
  target: number
}

export function buildTravelPhotoMilestones(
  items: readonly TravelWallPhotoItem[],
): TravelPhotoMilestone[] {
  const totalPhotos = items.length
  const cities = new Set<string>()
  const seasons = new Set<TravelSeasonKey>()
  let captionedCount = 0

  for (const item of items) {
    if (item.city) cities.add(item.city)
    seasons.add(item.season)
    if ((item.caption || '').trim()) captionedCount += 1
  }

  const defs: Array<{ id: string; title: string; current: number; target: number }> = [
    { id: 'first-shot', title: '初次定格', current: totalPhotos, target: 1 },
    { id: 'ten-shots', title: '十张记忆', current: totalPhotos, target: 10 },
    { id: 'five-cities', title: '五城足迹', current: cities.size, target: 5 },
    { id: 'four-seasons', title: '四季集齐', current: seasons.size, target: 4 },
    { id: 'story-teller', title: '故事记录', current: captionedCount, target: 10 },
  ]

  return defs.map((d) => ({
    id: d.id,
    title: d.title,
    achieved: d.current >= d.target,
    current: Math.min(d.current, d.target),
    target: d.target,
  }))
}

export function findOnThisDayTravelPhotos(
  items: readonly TravelWallPhotoItem[],
  referenceDate?: string,
): TravelWallPhotoItem[] {
  let targetMonthDay = ''
  if (referenceDate) {
    const m = /^\d{4}-(\d{2}-\d{2})/.exec(referenceDate.trim())
    if (m) targetMonthDay = m[1]
  } else {
    const now = new Date()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    const dd = String(now.getDate()).padStart(2, '0')
    targetMonthDay = `${mm}-${dd}`
  }

  if (!targetMonthDay) return []

  return items
    .filter((item) => {
      const m = /^\d{4}-(\d{2}-\d{2})/.exec((item.visitedOn || '').trim())
      return Boolean(m && m[1] === targetMonthDay)
    })
    .slice()
    .sort((a, b) => b.visitedOn.localeCompare(a.visitedOn))
}

export interface TravelSeasonSummaryItem {
  season: TravelSeasonKey
  label: string
  count: number
  cityCount: number
}

const SEASON_META: Array<{ season: TravelSeasonKey; label: string }> = [
  { season: 'spring', label: '春' },
  { season: 'summer', label: '夏' },
  { season: 'autumn', label: '秋' },
  { season: 'winter', label: '冬' },
]

export function buildTravelSeasonSummary(
  items: readonly TravelWallPhotoItem[],
): TravelSeasonSummaryItem[] {
  const counts = new Map<TravelSeasonKey, number>()
  const cities = new Map<TravelSeasonKey, Set<string>>()

  for (const meta of SEASON_META) {
    counts.set(meta.season, 0)
    cities.set(meta.season, new Set<string>())
  }

  for (const item of items) {
    const key = item.season
    if (!counts.has(key)) continue
    counts.set(key, (counts.get(key) ?? 0) + 1)
    if (item.city) {
      cities.get(key)?.add(item.city)
    }
  }

  return SEASON_META.map((meta) => ({
    season: meta.season,
    label: meta.label,
    count: counts.get(meta.season) ?? 0,
    cityCount: cities.get(meta.season)?.size ?? 0,
  }))
}

export interface TravelCouplePhotoBalance {
  tangwz: number
  lixq: number
  other: number
  total: number
  leader: 'tangwz' | 'lixq' | 'tie' | 'none'
}

export function buildTravelCouplePhotoBalance(
  items: readonly TravelWallPhotoItem[],
): TravelCouplePhotoBalance {
  let tangwz = 0
  let lixq = 0
  let other = 0

  for (const item of items) {
    const author = (item.author || '').trim().toLowerCase()
    if (author === 'tangwz') {
      tangwz += 1
    } else if (author === 'lixq') {
      lixq += 1
    } else {
      other += 1
    }
  }

  const total = items.length
  let leader: TravelCouplePhotoBalance['leader'] = 'none'
  if (tangwz > 0 || lixq > 0) {
    if (tangwz > lixq) leader = 'tangwz'
    else if (lixq > tangwz) leader = 'lixq'
    else leader = 'tie'
  }

  return { tangwz, lixq, other, total, leader }
}

export interface TravelAlbumYearSummary {
  year: string
  count: number
  cityCount: number
  cities: string[]
  captionedCount: number
  coverDataUrl: string
}

export function buildTravelYearSummary(
  items: readonly TravelWallPhotoItem[],
): TravelAlbumYearSummary[] {
  const groups = new Map<
    string,
    {
      count: number
      cities: Set<string>
      captionedCount: number
      coverDataUrl: string
    }
  >()

  for (const item of items) {
    const year = (item.year || '').trim() || '未知'
    let entry = groups.get(year)
    if (!entry) {
      entry = {
        count: 0,
        cities: new Set<string>(),
        captionedCount: 0,
        coverDataUrl: item.dataUrl,
      }
      groups.set(year, entry)
    }
    entry.count += 1
    if (item.city) entry.cities.add(item.city)
    if ((item.caption || '').trim()) entry.captionedCount += 1
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => {
      if (a === '未知') return 1
      if (b === '未知') return -1
      return b.localeCompare(a)
    })
    .map(([year, entry]) => ({
      year,
      count: entry.count,
      cityCount: entry.cities.size,
      cities: Array.from(entry.cities),
      captionedCount: entry.captionedCount,
      coverDataUrl: entry.coverDataUrl,
    }))
}

export interface TravelCaptionCoverage {
  total: number
  captioned: number
  uncaptioned: number
  coverageRate: number
}

export function buildTravelCaptionCoverage(
  items: readonly TravelWallPhotoItem[],
): TravelCaptionCoverage {
  const total = items.length
  if (total === 0) {
    return { total: 0, captioned: 0, uncaptioned: 0, coverageRate: 0 }
  }
  let captioned = 0
  for (const item of items) {
    if ((item.caption || '').trim()) {
      captioned += 1
    }
  }
  const uncaptioned = total - captioned
  const coverageRate = Math.round((captioned / total) * 100)
  return { total, captioned, uncaptioned, coverageRate }
}

export function filterTravelPhotosByKeyword(
  items: readonly TravelWallPhotoItem[],
  keyword: string,
): TravelWallPhotoItem[] {
  const q = (keyword || '').trim().toLowerCase()
  if (!q) return [...items]
  return items.filter((item) => {
    if (item.placeName.toLowerCase().includes(q)) return true
    if (item.city.toLowerCase().includes(q)) return true
    if (item.caption.toLowerCase().includes(q)) return true
    if (item.noteExcerpt.toLowerCase().includes(q)) return true
    return item.tags.some((t) => t.toLowerCase().includes(q))
  })
}

export interface TravelCityComparison {
  city: string
  photoCount: number
  placeCount: number
  captionedCount: number
  tangwzCount: number
  lixqCount: number
  latestDate: string
  coverDataUrl: string
}

export function buildTravelCityComparison(
  items: readonly TravelWallPhotoItem[],
  limit?: number,
): TravelCityComparison[] {
  const map = new Map<
    string,
    {
      photoCount: number
      placeIds: Set<number>
      captionedCount: number
      tangwzCount: number
      lixqCount: number
      latestDate: string
      coverDataUrl: string
    }
  >()

  for (const item of items) {
    const city = (item.city || '').trim() || '未知城市'
    let entry = map.get(city)
    if (!entry) {
      entry = {
        photoCount: 0,
        placeIds: new Set<number>(),
        captionedCount: 0,
        tangwzCount: 0,
        lixqCount: 0,
        latestDate: item.visitedOn || '',
        coverDataUrl: item.dataUrl,
      }
      map.set(city, entry)
    }
    entry.photoCount += 1
    entry.placeIds.add(item.placeId)
    if ((item.caption || '').trim()) entry.captionedCount += 1
    const author = (item.author || '').trim().toLowerCase()
    if (author === 'tangwz') entry.tangwzCount += 1
    else if (author === 'lixq') entry.lixqCount += 1
    if ((item.visitedOn || '').localeCompare(entry.latestDate) > 0) {
      entry.latestDate = item.visitedOn
      entry.coverDataUrl = item.dataUrl
    }
  }

  const sorted = Array.from(map.entries())
    .map(([city, entry]) => ({
      city,
      photoCount: entry.photoCount,
      placeCount: entry.placeIds.size,
      captionedCount: entry.captionedCount,
      tangwzCount: entry.tangwzCount,
      lixqCount: entry.lixqCount,
      latestDate: entry.latestDate,
      coverDataUrl: entry.coverDataUrl,
    }))
    .sort(
      (a, b) =>
        b.photoCount - a.photoCount ||
        b.latestDate.localeCompare(a.latestDate) ||
        a.city.localeCompare(b.city),
    )

  if (typeof limit === 'number' && limit > 0) {
    return sorted.slice(0, Math.floor(limit))
  }
  return sorted
}

export interface TravelStorylineStop {
  placeId: number
  placeName: string
  city: string
  visitedOn: string
  season: TravelSeasonKey
  photoCount: number
  leadPhotoDataUrl: string
  leadCaption: string
}

export interface TravelStorylineArc {
  totalPhotos: number
  totalCities: number
  dateRange: { start: string; end: string }
  stops: TravelStorylineStop[]
}

export function buildTravelStorylineArc(
  items: readonly TravelWallPhotoItem[],
  maxStops?: number,
): TravelStorylineArc {
  if (items.length === 0) {
    return {
      totalPhotos: 0,
      totalCities: 0,
      dateRange: { start: '', end: '' },
      stops: [],
    }
  }

  const placeMap = new Map<number, TravelStorylineStop>()
  const cities = new Set<string>()
  let minDate = ''
  let maxDate = ''

  for (const item of items) {
    if (item.city) cities.add(item.city)
    if (item.visitedOn) {
      if (!minDate || item.visitedOn.localeCompare(minDate) < 0) minDate = item.visitedOn
      if (!maxDate || item.visitedOn.localeCompare(maxDate) > 0) maxDate = item.visitedOn
    }

    let stop = placeMap.get(item.placeId)
    if (!stop) {
      stop = {
        placeId: item.placeId,
        placeName: item.placeName,
        city: item.city,
        visitedOn: item.visitedOn,
        season: item.season,
        photoCount: 0,
        leadPhotoDataUrl: item.dataUrl,
        leadCaption: item.caption,
      }
      placeMap.set(item.placeId, stop)
    }
    stop.photoCount += 1
    if (!stop.leadCaption && item.caption) {
      stop.leadCaption = item.caption
      stop.leadPhotoDataUrl = item.dataUrl
    }
  }

  const orderedStops = Array.from(placeMap.values()).sort(
    (a, b) => a.visitedOn.localeCompare(b.visitedOn) || a.placeId - b.placeId,
  )

  const stops =
    typeof maxStops === 'number' && maxStops > 0
      ? orderedStops.slice(0, Math.floor(maxStops))
      : orderedStops

  return {
    totalPhotos: items.length,
    totalCities: cities.size,
    dateRange: { start: minDate, end: maxDate },
    stops,
  }
}

export function formatTravelAlbumComparisonMarkdown(
  items: readonly TravelWallPhotoItem[],
  title = '旅行相册城市对比与故事线',
): string {
  const cities = buildTravelCityComparison(items)
  const arc = buildTravelStorylineArc(items)
  const lines: string[] = [`# ${title}`, '']

  if (items.length === 0) {
    lines.push('暂无照片记录。')
    return lines.join('\n')
  }

  lines.push(
    `- 总照片：${arc.totalPhotos} 张 · 覆盖城市：${arc.totalCities} 座 · 时间跨度：${arc.dateRange.start || '未知'} ~ ${arc.dateRange.end || '未知'}`,
    '',
    '## 城市对比',
  )

  for (const c of cities) {
    lines.push(
      `- **${c.city}**：${c.photoCount} 张（${c.placeCount} 处足迹，配文 ${c.captionedCount} 张，Tangwz ${c.tangwzCount} / Lixq ${c.lixqCount}）`,
    )
  }

  lines.push('', '## 故事线')
  for (const s of arc.stops) {
    const captionSuffix = s.leadCaption ? ` — “${s.leadCaption}”` : ''
    lines.push(`- ${s.visitedOn || '未知日期'} · ${s.city} · ${s.placeName}（${s.photoCount} 张）${captionSuffix}`)
  }

  return lines.join('\n')
}

export interface TravelSeasonBreakdownEntry {
  season: TravelSeasonKey
  photoCount: number
  placeCount: number
  captionedCount: number
  leadPhotoDataUrl: string
  leadCity: string
}

export function buildTravelSeasonBreakdown(
  items: readonly TravelWallPhotoItem[],
): TravelSeasonBreakdownEntry[] {
  if (items.length === 0) return []

  const map = new Map<
    TravelSeasonKey,
    {
      photoCount: number
      placeIds: Set<number>
      captionedCount: number
      leadPhotoDataUrl: string
      leadCity: string
      latestDate: string
    }
  >()

  for (const item of items) {
    let entry = map.get(item.season)
    if (!entry) {
      entry = {
        photoCount: 0,
        placeIds: new Set<number>(),
        captionedCount: 0,
        leadPhotoDataUrl: item.dataUrl,
        leadCity: item.city,
        latestDate: item.visitedOn || '',
      }
      map.set(item.season, entry)
    }
    entry.photoCount += 1
    entry.placeIds.add(item.placeId)
    if ((item.caption || '').trim()) entry.captionedCount += 1
    if ((item.visitedOn || '').localeCompare(entry.latestDate) > 0) {
      entry.latestDate = item.visitedOn
      entry.leadPhotoDataUrl = item.dataUrl
      entry.leadCity = item.city
    }
  }

  return Array.from(map.entries())
    .map(([season, entry]) => ({
      season,
      photoCount: entry.photoCount,
      placeCount: entry.placeIds.size,
      captionedCount: entry.captionedCount,
      leadPhotoDataUrl: entry.leadPhotoDataUrl,
      leadCity: entry.leadCity,
    }))
    .sort((a, b) => b.photoCount - a.photoCount || a.season.localeCompare(b.season))
}

export type TravelCollageSpan = 'hero' | 'wide' | 'square'

export interface TravelCollageSlot {
  index: number
  placeId: number
  placeName: string
  city: string
  visitedOn: string
  dataUrl: string
  caption: string
  span: TravelCollageSpan
}

export interface TravelCollagePlan {
  totalCandidates: number
  selectedCount: number
  uniqueCities: number
  slots: TravelCollageSlot[]
}

export function buildTravelCollagePlan(
  items: readonly TravelWallPhotoItem[],
  options?: { maxSlots?: number; preferCaptioned?: boolean },
): TravelCollagePlan {
  const maxSlots =
    typeof options?.maxSlots === 'number' && options.maxSlots > 0
      ? Math.floor(options.maxSlots)
      : 6
  const preferCaptioned = options?.preferCaptioned ?? true

  if (items.length === 0) {
    return { totalCandidates: 0, selectedCount: 0, uniqueCities: 0, slots: [] }
  }

  const ranked = [...items].sort((a, b) => {
    if (preferCaptioned) {
      const aCap = (a.caption || '').trim().length > 0 ? 1 : 0
      const bCap = (b.caption || '').trim().length > 0 ? 1 : 0
      if (bCap !== aCap) return bCap - aCap
    }
    return (b.visitedOn || '').localeCompare(a.visitedOn || '') || a.placeId - b.placeId
  })

  const picked: TravelWallPhotoItem[] = []
  const seenPlaces = new Set<number>()

  for (const item of ranked) {
    if (picked.length >= maxSlots) break
    if (!seenPlaces.has(item.placeId)) {
      seenPlaces.add(item.placeId)
      picked.push(item)
    }
  }

  if (picked.length < maxSlots) {
    const pickedSet = new Set(picked)
    for (const item of ranked) {
      if (picked.length >= maxSlots) break
      if (!pickedSet.has(item)) {
        picked.push(item)
      }
    }
  }

  const cities = new Set(picked.map((p) => p.city).filter(Boolean))
  const slots: TravelCollageSlot[] = picked.map((item, idx) => ({
    index: idx,
    placeId: item.placeId,
    placeName: item.placeName,
    city: item.city,
    visitedOn: item.visitedOn,
    dataUrl: item.dataUrl,
    caption: item.caption,
    span: idx === 0 ? 'hero' : idx % 3 === 0 ? 'wide' : 'square',
  }))

  return {
    totalCandidates: items.length,
    selectedCount: slots.length,
    uniqueCities: cities.size,
    slots,
  }
}

export interface TravelAlbumCurationStats {
  totalPhotos: number
  captionedCount: number
  captionCoveragePercent: number
  tangwzCount: number
  lixqCount: number
  topCity: string | null
  readinessLabel: string
}

export function buildTravelAlbumCurationStats(
  items: readonly TravelWallPhotoItem[],
): TravelAlbumCurationStats {
  const totalPhotos = items.length
  if (totalPhotos === 0) {
    return {
      totalPhotos: 0,
      captionedCount: 0,
      captionCoveragePercent: 0,
      tangwzCount: 0,
      lixqCount: 0,
      topCity: null,
      readinessLabel: '暂无照片',
    }
  }

  let captionedCount = 0
  let tangwzCount = 0
  let lixqCount = 0

  for (const item of items) {
    if ((item.caption || '').trim()) captionedCount += 1
    const author = (item.author || '').trim().toLowerCase()
    if (author === 'tangwz') tangwzCount += 1
    else if (author === 'lixq') lixqCount += 1
  }

  const captionCoveragePercent = Math.round((captionedCount / totalPhotos) * 100)
  const cities = buildTravelCityComparison(items, 1)
  const topCity = cities[0]?.city ?? null
  const readinessLabel =
    captionCoveragePercent >= 80
      ? '配文完善 · 可直接成册'
      : captionCoveragePercent >= 40
        ? '已具雏形 · 可补充配文'
        : '待补充照片配文'

  return {
    totalPhotos,
    captionedCount,
    captionCoveragePercent,
    tangwzCount,
    lixqCount,
    topCity,
    readinessLabel,
  }
}

export interface TravelMasonryColumn {
  columnIndex: number
  estimatedWeight: number
  items: TravelWallPhotoItem[]
}

export interface TravelMasonryLayout {
  columnCount: number
  totalItems: number
  columns: TravelMasonryColumn[]
}

export function buildTravelMasonryColumns(
  items: readonly TravelWallPhotoItem[],
  options: {
    columnCount?: number
  } = {},
): TravelMasonryLayout {
  const rawCount = Math.floor(options.columnCount ?? 3)
  const columnCount = Math.max(1, Math.min(6, Number.isFinite(rawCount) ? rawCount : 3))

  const columns: TravelMasonryColumn[] = Array.from({ length: columnCount }, (_, idx) => ({
    columnIndex: idx,
    estimatedWeight: 0,
    items: [],
  }))

  for (const item of items) {
    let target = columns[0]!
    for (let i = 1; i < columns.length; i += 1) {
      if (columns[i]!.estimatedWeight < target.estimatedWeight) {
        target = columns[i]!
      }
    }
    const captionLen = (item.caption || '').trim().length
    const tagCount = item.tags?.length ?? 0
    const weight = 10 + (captionLen > 0 ? Math.min(6, Math.ceil(captionLen / 16)) : 0) + Math.min(3, tagCount)
    target.items.push(item)
    target.estimatedWeight += weight
  }

  return {
    columnCount,
    totalItems: items.length,
    columns,
  }
}

export interface TravelHighlightSelection {
  photo: TravelWallPhotoItem
  score: number
  reasons: string[]
}

export function selectTravelWallHighlights(
  items: readonly TravelWallPhotoItem[],
  options: {
    limit?: number
    favoritedIds?: ReadonlySet<string> | readonly string[]
    preferCityDiversity?: boolean
  } = {},
): TravelHighlightSelection[] {
  if (!items.length) return []
  const limit = Math.max(1, Math.floor(options.limit ?? 6))
  const preferCityDiversity = options.preferCityDiversity ?? true
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const scored = items.map((photo) => {
    let score = 0
    const reasons: string[] = []
    const uKey = makePhotoUniqueKey(photo)

    if (favSet.has(uKey) || favSet.has(photo.id)) {
      score += 50
      reasons.push('星标珍藏')
    }
    if ((photo.caption || '').trim()) {
      score += 20
      reasons.push('含照片配文')
    }
    if ((photo.tags?.length ?? 0) > 0) {
      score += Math.min(15, photo.tags.length * 5)
      reasons.push('含主题标签')
    }
    if ((photo.noteExcerpt || '').trim()) {
      score += 5
      reasons.push('含足迹随记')
    }

    return { photo, score, reasons }
  })

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (b.photo.visitedOn || '').localeCompare(a.photo.visitedOn || '') ||
      a.photo.placeId - b.photo.placeId ||
      a.photo.photoIndex - b.photo.photoIndex,
  )

  if (!preferCityDiversity) {
    return scored.slice(0, limit)
  }

  const picked: TravelHighlightSelection[] = []
  const usedKeys = new Set<string>()
  const seenCities = new Set<string>()

  for (const entry of scored) {
    if (picked.length >= limit) break
    const city = entry.photo.city || '未知城市'
    if (!seenCities.has(city)) {
      seenCities.add(city)
      usedKeys.add(makePhotoUniqueKey(entry.photo))
      picked.push(entry)
    }
  }

  for (const entry of scored) {
    if (picked.length >= limit) break
    const key = makePhotoUniqueKey(entry.photo)
    if (!usedKeys.has(key)) {
      usedKeys.add(key)
      picked.push(entry)
    }
  }

  return picked
}

export interface TravelAlbumExportEntry {
  order: number
  filename: string
  photoKey: string
  placeName: string
  city: string
  visitedOn: string
  author: string
  caption: string
  tags: string[]
  dataUrl: string
}

export interface TravelAlbumExportManifest {
  title: string
  totalPhotos: number
  cities: string[]
  dateRange: { start: string; end: string }
  entries: TravelAlbumExportEntry[]
}

function sanitizeExportSegment(raw: string, fallback: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return cleaned || fallback
}

export function buildTravelAlbumExportManifest(
  items: readonly TravelWallPhotoItem[],
  options: {
    title?: string
    order?: 'chronological' | 'reverse'
  } = {},
): TravelAlbumExportManifest {
  const title = (options.title || '旅行相册导出清单').trim()
  if (!items.length) {
    return {
      title,
      totalPhotos: 0,
      cities: [],
      dateRange: { start: '', end: '' },
      entries: [],
    }
  }

  const orderMode = options.order ?? 'chronological'
  const sorted = [...items].sort((a, b) =>
    orderMode === 'reverse'
      ? (b.visitedOn || '').localeCompare(a.visitedOn || '') ||
        b.placeId - a.placeId ||
        a.photoIndex - b.photoIndex
      : (a.visitedOn || '').localeCompare(b.visitedOn || '') ||
        a.placeId - b.placeId ||
        a.photoIndex - b.photoIndex,
  )

  const dates = sorted.map((p) => p.visitedOn).filter(Boolean).sort()
  const start = dates[0] ?? ''
  const end = dates[dates.length - 1] ?? start
  const cities = [...new Set(sorted.map((p) => p.city).filter(Boolean))]

  const entries: TravelAlbumExportEntry[] = sorted.map((item, idx) => {
    const num = String(idx + 1).padStart(3, '0')
    const dateSeg = sanitizeExportSegment(item.visitedOn, 'undated')
    const citySeg = sanitizeExportSegment(item.city, 'city')
    const placeSeg = sanitizeExportSegment(item.placeName, 'place')
    const extMatch = /^data:image\/([a-zA-Z0-9+.-]+);/i.exec(item.dataUrl || '')
    const ext = extMatch?.[1]?.toLowerCase() === 'jpeg' ? 'jpg' : extMatch?.[1]?.toLowerCase() || 'png'
    return {
      order: idx + 1,
      filename: `${num}-${dateSeg}-${citySeg}-${placeSeg}.${ext}`,
      photoKey: makePhotoUniqueKey(item),
      placeName: item.placeName,
      city: item.city,
      visitedOn: item.visitedOn,
      author: item.author,
      caption: item.caption,
      tags: [...(item.tags ?? [])],
      dataUrl: item.dataUrl,
    }
  })

  return {
    title,
    totalPhotos: entries.length,
    cities,
    dateRange: { start, end },
    entries,
  }
}

export type TravelPhotoAuditIssueKind =
  | 'missing-caption'
  | 'short-caption'
  | 'missing-tags'
  | 'missing-date'
  | 'duplicate-data-url'

export interface TravelPhotoAuditItem {
  photoKey: string
  placeId: number
  placeName: string
  city: string
  visitedOn: string
  issues: TravelPhotoAuditIssueKind[]
  score: number
}

export interface TravelPhotoCompletenessAudit {
  totalPhotos: number
  completeCount: number
  completenessPercent: number
  missingCaptionCount: number
  missingTagsCount: number
  duplicateDataUrlCount: number
  itemsNeedingAttention: TravelPhotoAuditItem[]
}

/**
 * 审计旅行照片墙的元数据完整度（图说、标签、日期与重复图片），
 * 便于在整理相册时快速定位待补充或待去重的照片。
 */
export function auditTravelPhotoCompleteness(
  items: readonly TravelWallPhotoItem[],
  options: {
    minCaptionLength?: number
  } = {},
): TravelPhotoCompletenessAudit {
  if (!items.length) {
    return {
      totalPhotos: 0,
      completeCount: 0,
      completenessPercent: 0,
      missingCaptionCount: 0,
      missingTagsCount: 0,
      duplicateDataUrlCount: 0,
      itemsNeedingAttention: [],
    }
  }

  const minCaptionLength = Math.max(1, options.minCaptionLength ?? 4)
  const dataUrlCounts = new Map<string, number>()
  for (const item of items) {
    const url = (item.dataUrl || '').trim()
    if (url) {
      dataUrlCounts.set(url, (dataUrlCounts.get(url) ?? 0) + 1)
    }
  }

  let completeCount = 0
  let missingCaptionCount = 0
  let missingTagsCount = 0
  let duplicateDataUrlCount = 0
  const itemsNeedingAttention: TravelPhotoAuditItem[] = []

  for (const item of items) {
    const issues: TravelPhotoAuditIssueKind[] = []
    const caption = (item.caption || '').trim()
    const tags = item.tags ?? []
    const visitedOn = (item.visitedOn || '').trim()
    const url = (item.dataUrl || '').trim()

    if (!caption) {
      issues.push('missing-caption')
      missingCaptionCount += 1
    } else if (caption.length < minCaptionLength) {
      issues.push('short-caption')
    }

    if (tags.length === 0) {
      issues.push('missing-tags')
      missingTagsCount += 1
    }

    if (!visitedOn) {
      issues.push('missing-date')
    }

    if (url && (dataUrlCounts.get(url) ?? 0) > 1) {
      issues.push('duplicate-data-url')
      duplicateDataUrlCount += 1
    }

    if (issues.length === 0) {
      completeCount += 1
    } else {
      const score = Math.max(0, 100 - issues.length * 25)
      itemsNeedingAttention.push({
        photoKey: makePhotoUniqueKey(item),
        placeId: item.placeId,
        placeName: item.placeName,
        city: item.city,
        visitedOn: item.visitedOn,
        issues,
        score,
      })
    }
  }

  itemsNeedingAttention.sort(
    (a, b) =>
      a.score - b.score ||
      b.issues.length - a.issues.length ||
      (b.visitedOn || '').localeCompare(a.visitedOn || ''),
  )

  return {
    totalPhotos: items.length,
    completeCount,
    completenessPercent: Math.round((completeCount / items.length) * 100),
    missingCaptionCount,
    missingTagsCount,
    duplicateDataUrlCount,
    itemsNeedingAttention,
  }
}

export interface TravelPhotoBurstGroup {
  id: string
  placeId: number
  placeName: string
  city: string
  visitedOn: string
  count: number
  representative: TravelWallPhotoItem
  photos: TravelWallPhotoItem[]
}

/**
 * 将同一足迹、同一天拍摄的照片聚合成连拍/同游分组，
 * 并为每组挑选一张最具代表性的照片（优先星标、有图说、有标签）。
 */
export function groupTravelPhotoBursts(
  items: readonly TravelWallPhotoItem[],
  options: {
    favoritedIds?: ReadonlySet<string> | readonly string[]
    minGroupSize?: number
  } = {},
): TravelPhotoBurstGroup[] {
  if (!items.length) return []

  const minGroupSize = Math.max(1, options.minGroupSize ?? 1)
  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])

  const buckets = new Map<string, TravelWallPhotoItem[]>()
  for (const item of items) {
    const key = `${item.placeId}::${item.visitedOn || 'undated'}`
    const list = buckets.get(key)
    if (list) {
      list.push(item)
    } else {
      buckets.set(key, [item])
    }
  }

  const groups: TravelPhotoBurstGroup[] = []
  for (const [key, groupPhotos] of buckets.entries()) {
    if (groupPhotos.length < minGroupSize) continue
    const ordered = [...groupPhotos].sort((a, b) => a.photoIndex - b.photoIndex)
    const representative =
      ordered.find((p) => favSet.has(makePhotoUniqueKey(p)) || favSet.has(p.id)) ??
      ordered.find((p) => Boolean(p.caption.trim())) ??
      ordered.find((p) => (p.tags?.length ?? 0) > 0) ??
      ordered[0]!

    groups.push({
      id: `burst:${key}`,
      placeId: representative.placeId,
      placeName: representative.placeName,
      city: representative.city,
      visitedOn: representative.visitedOn,
      count: ordered.length,
      representative,
      photos: ordered,
    })
  }

  return groups.sort(
    (a, b) =>
      (b.visitedOn || '').localeCompare(a.visitedOn || '') ||
      b.count - a.count ||
      a.placeId - b.placeId,
  )
}

export interface TravelAlbumCoverCandidate {
  photo: TravelWallPhotoItem
  score: number
  reasons: string[]
}

/**
 * 为旅行相册智能挑选最佳封面照片，综合考量星标珍藏、图说完整度、
 * 标签丰富度以及可选的偏好季节/城市。
 */
export function selectTravelAlbumCover(
  items: readonly TravelWallPhotoItem[],
  options: {
    favoritedIds?: ReadonlySet<string> | readonly string[]
    preferredSeason?: TravelSeasonKey
    preferredCity?: string
  } = {},
): TravelAlbumCoverCandidate | null {
  if (!items.length) return null

  const favSet =
    options.favoritedIds instanceof Set
      ? options.favoritedIds
      : new Set(options.favoritedIds ?? [])
  const preferredCity = (options.preferredCity || '').trim()

  let best: TravelAlbumCoverCandidate | null = null

  for (const photo of items) {
    let score = 0
    const reasons: string[] = []

    if (favSet.has(makePhotoUniqueKey(photo)) || favSet.has(photo.id)) {
      score += 40
      reasons.push('星标珍藏')
    }

    const captionLen = (photo.caption || '').trim().length
    if (captionLen >= 8) {
      score += 25
      reasons.push('完整图说')
    } else if (captionLen > 0) {
      score += 12
      reasons.push('附有图说')
    }

    if ((photo.tags?.length ?? 0) >= 2) {
      score += 15
      reasons.push('标签丰富')
    } else if ((photo.tags?.length ?? 0) === 1) {
      score += 8
    }

    if (options.preferredSeason && photo.season === options.preferredSeason) {
      score += 12
      reasons.push('契合季节')
    }

    if (preferredCity && photo.city === preferredCity) {
      score += 12
      reasons.push('契合城市')
    }

    if ((photo.dataUrl || '').trim()) {
      score += 5
    }

    if (
      !best ||
      score > best.score ||
      (score === best.score &&
        (photo.visitedOn || '').localeCompare(best.photo.visitedOn || '') > 0)
    ) {
      best = { photo, score, reasons }
    }
  }

  return best
}

export interface TravelPhotoDuplicateGroup {
  reason: 'identical-data-url' | 'same-day-city-caption'
  key: string
  representative: TravelWallPhotoItem
  duplicates: TravelWallPhotoItem[]
  count: number
}

export interface TravelPhotoDuplicateReport {
  groups: TravelPhotoDuplicateGroup[]
  totalDuplicates: number
  uniqueCount: number
}

export function detectNearDuplicateTravelPhotos(
  items: readonly TravelWallPhotoItem[],
  options: {
    checkDataUrl?: boolean
    checkSameDayCaption?: boolean
  } = {},
): TravelPhotoDuplicateReport {
  if (!items.length) {
    return { groups: [], totalDuplicates: 0, uniqueCount: 0 }
  }

  const checkDataUrl = options.checkDataUrl ?? true
  const checkSameDayCaption = options.checkSameDayCaption ?? true
  const groups: TravelPhotoDuplicateGroup[] = []
  const accountedKeys = new Set<string>()

  if (checkDataUrl) {
    const byUrl = new Map<string, TravelWallPhotoItem[]>()
    for (const item of items) {
      const url = (item.dataUrl || '').trim()
      if (!url) continue
      const list = byUrl.get(url)
      if (list) list.push(item)
      else byUrl.set(url, [item])
    }
    for (const [url, list] of byUrl.entries()) {
      if (list.length < 2) continue
      const [representative, ...duplicates] = list
      for (const d of duplicates) accountedKeys.add(makePhotoUniqueKey(d))
      groups.push({
        reason: 'identical-data-url',
        key: url.slice(0, 48),
        representative: representative!,
        duplicates,
        count: list.length,
      })
    }
  }

  if (checkSameDayCaption) {
    const byMeta = new Map<string, TravelWallPhotoItem[]>()
    for (const item of items) {
      if (accountedKeys.has(makePhotoUniqueKey(item))) continue
      const cap = (item.caption || '').trim().toLowerCase()
      if (!cap || !item.visitedOn) continue
      const key = `${item.visitedOn}::${(item.city || '').trim()}::${cap}`
      const list = byMeta.get(key)
      if (list) list.push(item)
      else byMeta.set(key, [item])
    }
    for (const [key, list] of byMeta.entries()) {
      if (list.length < 2) continue
      const [representative, ...duplicates] = list
      for (const d of duplicates) accountedKeys.add(makePhotoUniqueKey(d))
      groups.push({
        reason: 'same-day-city-caption',
        key,
        representative: representative!,
        duplicates,
        count: list.length,
      })
    }
  }

  return {
    groups,
    totalDuplicates: accountedKeys.size,
    uniqueCount: items.length - accountedKeys.size,
  }
}

export interface TravelMasonryRowSlot {
  photo: TravelWallPhotoItem
  aspectRatio: number
  widthPercent: number
}

export interface TravelMasonryRow {
  rowIndex: number
  items: TravelMasonryRowSlot[]
  totalAspectRatio: number
}

export function balanceTravelMasonryRows(
  items: readonly TravelWallPhotoItem[],
  options: {
    targetRowAspectRatio?: number
    maxItemsPerRow?: number
    getAspectRatio?: (item: TravelWallPhotoItem) => number
  } = {},
): TravelMasonryRow[] {
  if (!items.length) return []
  const targetRatio = Math.max(1.2, options.targetRowAspectRatio ?? 3.6)
  const maxPerRow = Math.max(1, Math.floor(options.maxItemsPerRow ?? 3))
  const getRatio =
    options.getAspectRatio ??
    ((item: TravelWallPhotoItem) => (item.caption.trim().length > 12 ? 1.25 : 1.35))

  const rows: TravelMasonryRow[] = []
  let current: Array<{ photo: TravelWallPhotoItem; aspectRatio: number }> = []
  let currentRatioSum = 0

  const flushRow = () => {
    if (!current.length) return
    const totalAspectRatio = Number(currentRatioSum.toFixed(3))
    const slots: TravelMasonryRowSlot[] = current.map((entry, idx) => {
      const rawPct = (entry.aspectRatio / currentRatioSum) * 100
      const widthPercent =
        idx === current.length - 1
          ? Number(
              (
                100 -
                current
                  .slice(0, -1)
                  .reduce((acc, e) => acc + Number(((e.aspectRatio / currentRatioSum) * 100).toFixed(2)), 0)
              ).toFixed(2),
            )
          : Number(rawPct.toFixed(2))
      return {
        photo: entry.photo,
        aspectRatio: entry.aspectRatio,
        widthPercent,
      }
    })
    rows.push({
      rowIndex: rows.length,
      items: slots,
      totalAspectRatio,
    })
    current = []
    currentRatioSum = 0
  }

  for (const item of items) {
    const ratio = Math.max(0.4, Math.min(3.5, getRatio(item)))
    current.push({ photo: item, aspectRatio: ratio })
    currentRatioSum += ratio
    if (current.length >= maxPerRow || currentRatioSum >= targetRatio) {
      flushRow()
    }
  }
  flushRow()

  return rows
}

export interface TravelPhotoChapterTransition {
  gapDays: number
  cityChanged: boolean
  summary: string
}

export interface TravelPhotoChapterGroup {
  chapterId: string
  title: string
  startDate: string
  endDate: string
  cities: string[]
  photoCount: number
  photos: TravelWallPhotoItem[]
  transitionFromPrevious: TravelPhotoChapterTransition | null
}

export function groupTravelPhotoChapters(
  items: readonly TravelWallPhotoItem[],
  options: {
    gapDays?: number
    groupBy?: 'month' | 'gap'
  } = {},
): TravelPhotoChapterGroup[] {
  if (!items.length) return []
  const gapDays = Math.max(1, Math.floor(options.gapDays ?? 7))
  const groupBy = options.groupBy ?? 'gap'

  const dated: Array<{ item: TravelWallPhotoItem; ms: number }> = []
  const undated: TravelWallPhotoItem[] = []

  for (const item of items) {
    const ms = parseIsoDayMs(item.visitedOn)
    if (ms === null) undated.push(item)
    else dated.push({ item, ms })
  }

  dated.sort((a, b) => a.ms - b.ms)

  const buckets: Array<{ photos: TravelWallPhotoItem[]; startMs: number | null; endMs: number | null }> = []
  for (const entry of dated) {
    const prev = buckets[buckets.length - 1]
    if (!prev) {
      buckets.push({ photos: [entry.item], startMs: entry.ms, endMs: entry.ms })
      continue
    }
    const prevDate = prev.photos[prev.photos.length - 1]!.visitedOn
    const shouldSplit =
      groupBy === 'month'
        ? prevDate.slice(0, 7) !== entry.item.visitedOn.slice(0, 7)
        : (entry.ms - (prev.endMs ?? entry.ms)) / 86_400_000 > gapDays
    if (shouldSplit) {
      buckets.push({ photos: [entry.item], startMs: entry.ms, endMs: entry.ms })
    } else {
      prev.photos.push(entry.item)
      prev.endMs = entry.ms
    }
  }

  if (undated.length) {
    buckets.push({ photos: undated, startMs: null, endMs: null })
  }

  const chapters: TravelPhotoChapterGroup[] = []
  for (let i = 0; i < buckets.length; i += 1) {
    const bucket = buckets[i]!
    const cities = Array.from(
      new Set(bucket.photos.map((p) => (p.city || '').trim()).filter(Boolean)),
    )
    const startDate = bucket.startMs !== null ? bucket.photos[0]!.visitedOn : ''
    const endDate = bucket.endMs !== null ? bucket.photos[bucket.photos.length - 1]!.visitedOn : ''
    const title =
      bucket.startMs === null
        ? '未标注日期'
        : startDate === endDate
          ? `${startDate}${cities[0] ? ` · ${cities[0]}` : ''}`
          : `${startDate} ~ ${endDate}`

    let transitionFromPrevious: TravelPhotoChapterTransition | null = null
    if (i > 0) {
      const prevBucket = buckets[i - 1]!
      const prevCities = chapters[i - 1]!.cities
      const gap =
        bucket.startMs !== null && prevBucket.endMs !== null
          ? Math.max(0, Math.round((bucket.startMs - prevBucket.endMs) / 86_400_000))
          : 0
      const cityChanged =
        cities.length > 0 && prevCities.length > 0 && cities[0] !== prevCities[prevCities.length - 1]
      const summary =
        bucket.startMs === null
          ? '以下照片未标注拍摄日期'
          : cityChanged
            ? `间隔 ${gap} 天，前往 ${cities[0]}`
            : `间隔 ${gap} 天`
      transitionFromPrevious = { gapDays: gap, cityChanged, summary }
    }

    chapters.push({
      chapterId: bucket.startMs === null ? 'undated' : `chapter-${i + 1}`,
      title,
      startDate,
      endDate,
      cities,
      photoCount: bucket.photos.length,
      photos: bucket.photos,
      transitionFromPrevious,
    })
  }

  return chapters
}

export type TravelPhotoOrientation = 'landscape' | 'portrait' | 'square'

export interface TravelPhotoAspectDistribution {
  total: number
  landscapeCount: number
  portraitCount: number
  squareCount: number
  landscapePercent: number
  portraitPercent: number
  squarePercent: number
  averageAspectRatio: number
  dominantOrientation: TravelPhotoOrientation
  recommendedLayout: '2-column-landscape' | '3-column-portrait' | 'mixed-masonry'
  recommendationReason: string
}

export function analyzeTravelPhotoAspectDistribution(
  items: readonly TravelWallPhotoItem[],
  options: {
    getDimensions?: (item: TravelWallPhotoItem) => { width?: number; height?: number } | null | undefined
  } = {},
): TravelPhotoAspectDistribution {
  if (!items.length) {
    return {
      total: 0,
      landscapeCount: 0,
      portraitCount: 0,
      squareCount: 0,
      landscapePercent: 0,
      portraitPercent: 0,
      squarePercent: 0,
      averageAspectRatio: 0,
      dominantOrientation: 'landscape',
      recommendedLayout: 'mixed-masonry',
      recommendationReason: '暂无照片，建议先添加旅行照片。',
    }
  }

  let landscapeCount = 0
  let portraitCount = 0
  let squareCount = 0
  let ratioSum = 0

  for (const item of items) {
    const dims = options.getDimensions?.(item)
    const w = dims?.width && dims.width > 0 ? dims.width : 4
    const h = dims?.height && dims.height > 0 ? dims.height : 3
    const ratio = w / h
    ratioSum += ratio
    if (ratio >= 1.15) landscapeCount += 1
    else if (ratio <= 0.85) portraitCount += 1
    else squareCount += 1
  }

  const total = items.length
  const landscapePercent = Math.round((landscapeCount / total) * 100)
  const portraitPercent = Math.round((portraitCount / total) * 100)
  const squarePercent = Math.max(0, 100 - landscapePercent - portraitPercent)
  const averageAspectRatio = Number((ratioSum / total).toFixed(2))

  const dominantOrientation: TravelPhotoOrientation =
    landscapeCount >= portraitCount && landscapeCount >= squareCount
      ? 'landscape'
      : portraitCount >= squareCount
        ? 'portrait'
        : 'square'

  let recommendedLayout: TravelPhotoAspectDistribution['recommendedLayout'] = 'mixed-masonry'
  let recommendationReason = '横竖构图较为均衡，适合自适应瀑布流排版。'
  if (landscapePercent >= 65) {
    recommendedLayout = '2-column-landscape'
    recommendationReason = '横屏照片占比超过 65%，适合双栏宽幅排版。'
  } else if (portraitPercent >= 65) {
    recommendedLayout = '3-column-portrait'
    recommendationReason = '竖屏照片占比超过 65%，适合三栏紧凑排版。'
  }

  return {
    total,
    landscapeCount,
    portraitCount,
    squareCount,
    landscapePercent,
    portraitPercent,
    squarePercent,
    averageAspectRatio,
    dominantOrientation,
    recommendedLayout,
    recommendationReason,
  }
}

export interface TravelPhotoWallShareDigest {
  title: string
  totalPhotos: number
  cityCount: number
  dateRange: string
  highlights: Array<{
    photoKey: string
    city: string
    visitedOn: string
    caption: string
  }>
  shareText: string
}

export function buildTravelPhotoWallShareDigest(
  items: readonly TravelWallPhotoItem[],
  options: {
    title?: string
    maxHighlights?: number
    favoritedIds?: readonly string[]
  } = {},
): TravelPhotoWallShareDigest {
  const title = (options.title ?? '旅行照片墙').trim() || '旅行照片墙'
  const maxHighlights = Math.max(1, Math.floor(options.maxHighlights ?? 3))
  if (!items.length) {
    return {
      title,
      totalPhotos: 0,
      cityCount: 0,
      dateRange: '—',
      highlights: [],
      shareText: `${title}：暂无照片`,
    }
  }

  const favSet = new Set(options.favoritedIds ?? [])
  const cities = new Set(items.map((i) => (i.city || '').trim()).filter(Boolean))
  const dates = items
    .map((i) => (i.visitedOn || '').trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
  const dateRange =
    dates.length === 0
      ? '—'
      : dates[0] === dates[dates.length - 1]
        ? dates[0]!
        : `${dates[0]} ~ ${dates[dates.length - 1]}`

  const ranked = [...items].sort((a, b) => {
    const aFav = favSet.has(makePhotoUniqueKey(a)) ? 1 : 0
    const bFav = favSet.has(makePhotoUniqueKey(b)) ? 1 : 0
    if (aFav !== bFav) return bFav - aFav
    const aCap = (a.caption || '').trim().length
    const bCap = (b.caption || '').trim().length
    return bCap - aCap
  })

  const highlights = ranked.slice(0, maxHighlights).map((item) => ({
    photoKey: makePhotoUniqueKey(item),
    city: (item.city || '').trim() || '未知城市',
    visitedOn: (item.visitedOn || '').trim() || '未标注日期',
    caption: (item.caption || '').trim() || '旅行瞬间',
  }))

  const lines = [
    `${title}（${dateRange}）`,
    `共 ${items.length} 张照片 · ${cities.size} 座城市`,
    ...highlights.map((h, idx) => `${idx + 1}. [${h.city} · ${h.visitedOn}] ${h.caption}`),
  ]

  return {
    title,
    totalPhotos: items.length,
    cityCount: cities.size,
    dateRange,
    highlights,
    shareText: lines.join('\n'),
  }
}

export interface TravelPhotoLocationCluster {
  city: string
  placeCount: number
  photoCount: number
  dateRange: { start: string; end: string }
  authors: {
    tangwz: number
    lixq: number
    other: number
  }
  captionedCount: number
  topTags: string[]
}

export interface TravelPhotoLocationClusterReport {
  clusters: TravelPhotoLocationCluster[]
  multiVisitCities: string[]
  soloPlaces: string[]
  totalClusters: number
}

export function buildTravelPhotoLocationClusters(
  items: readonly TravelWallPhotoItem[],
  options: { minClusterSize?: number } = {},
): TravelPhotoLocationClusterReport {
  const minClusterSize = Math.max(1, Math.floor(options.minClusterSize ?? 1))
  if (items.length === 0) {
    return {
      clusters: [],
      multiVisitCities: [],
      soloPlaces: [],
      totalClusters: 0,
    }
  }

  const cityMap = new Map<string, TravelWallPhotoItem[]>()
  const placeCountMap = new Map<string, number>()

  for (const item of items) {
    const city = (item.city || '').trim() || '未知城市'
    const list = cityMap.get(city) ?? []
    list.push(item)
    cityMap.set(city, list)

    const placeKey = `${city}::${(item.placeName || '').trim() || `#${item.placeId}`}`
    placeCountMap.set(placeKey, (placeCountMap.get(placeKey) ?? 0) + 1)
  }

  const soloPlaces: string[] = []
  for (const [placeKey, count] of placeCountMap.entries()) {
    if (count === 1) soloPlaces.push(placeKey.split('::')[1] || placeKey)
  }
  soloPlaces.sort((a, b) => a.localeCompare(b, 'zh-CN'))

  const clusters: TravelPhotoLocationCluster[] = []
  const multiVisitCities: string[] = []

  for (const [city, group] of cityMap.entries()) {
    const places = new Set(group.map((g) => `${g.placeId}:${(g.placeName || '').trim()}`))
    const dates = group
      .map((g) => (g.visitedOn || '').trim())
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
    const uniqueDates = new Set(dates)

    if (places.size >= 2 || uniqueDates.size >= 2) {
      multiVisitCities.push(city)
    }

    if (group.length < minClusterSize) continue

    const authors = { tangwz: 0, lixq: 0, other: 0 }
    let captionedCount = 0
    const tagCounts = new Map<string, number>()

    for (const item of group) {
      const author = (item.author || '').trim().toLowerCase()
      if (author === 'tangwz') authors.tangwz += 1
      else if (author === 'lixq') authors.lixq += 1
      else authors.other += 1

      if ((item.caption || '').trim().length > 0) captionedCount += 1

      for (const tag of item.tags ?? []) {
        const t = tag.trim()
        if (t) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)
      }
    }

    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
      .slice(0, 3)
      .map(([tag]) => tag)

    clusters.push({
      city,
      placeCount: places.size,
      photoCount: group.length,
      dateRange: {
        start: dates[0] ?? '',
        end: dates[dates.length - 1] ?? '',
      },
      authors,
      captionedCount,
      topTags,
    })
  }

  clusters.sort((a, b) => b.photoCount - a.photoCount || a.city.localeCompare(b.city, 'zh-CN'))
  multiVisitCities.sort((a, b) => a.localeCompare(b, 'zh-CN'))

  return {
    clusters,
    multiVisitCities,
    soloPlaces,
    totalClusters: clusters.length,
  }
}

export interface TravelPhotoBatchSelectionPlan {
  selectedItems: TravelWallPhotoItem[]
  unmatchedIds: string[]
  exceedsLimit: boolean
  maxExportCount: number
  cities: string[]
  dateRange: { start: string; end: string }
  summary: string
}

export function buildTravelPhotoBatchSelectionPlan(
  items: readonly TravelWallPhotoItem[],
  selectedIds: ReadonlySet<string> | readonly string[],
  options: { maxExportCount?: number } = {},
): TravelPhotoBatchSelectionPlan {
  const maxExportCount = Math.max(1, Math.floor(options.maxExportCount ?? 50))
  const idList = Array.isArray(selectedIds) ? selectedIds : [...selectedIds]
  const wanted = new Set(idList.map((id) => String(id).trim()).filter(Boolean))

  const selectedItems: TravelWallPhotoItem[] = []
  const matchedKeys = new Set<string>()

  for (const item of items) {
    const uniqueKey = makePhotoUniqueKey(item)
    if (wanted.has(item.id) || wanted.has(uniqueKey)) {
      if (!matchedKeys.has(uniqueKey)) {
        matchedKeys.add(uniqueKey)
        selectedItems.push(item)
      }
      wanted.delete(item.id)
      wanted.delete(uniqueKey)
    }
  }

  const unmatchedIds = [...wanted].sort()
  const exceedsLimit = selectedItems.length > maxExportCount
  const cities = [...new Set(selectedItems.map((i) => (i.city || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN'),
  )
  const dates = selectedItems
    .map((i) => (i.visitedOn || '').trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()

  const dateRange = {
    start: dates[0] ?? '',
    end: dates[dates.length - 1] ?? '',
  }

  const summary =
    selectedItems.length === 0
      ? '未选中可导出的照片'
      : exceedsLimit
        ? `已选 ${selectedItems.length} 张照片（超出单批上限 ${maxExportCount} 张）`
        : `已选 ${selectedItems.length} 张照片 · 覆盖 ${cities.length} 座城市`

  return {
    selectedItems,
    unmatchedIds,
    exceedsLimit,
    maxExportCount,
    cities,
    dateRange,
    summary,
  }
}
