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
  author: string
  dataUrl: string
  caption: string
  noteExcerpt: string
  photoIndex: number
}

export interface TravelPhotoWallStats {
  totalPhotos: number
  placesWithPhotos: number
  totalCities: number
  years: string[]
  cities: string[]
  byAuthor: {
    tangwz: number
    lixq: number
  }
}

export interface TravelPhotoWallFilter {
  year?: string
  city?: string
  author?: string
  query?: string
  sort?: 'newest' | 'oldest' | 'city'
}

export interface TravelWallCityGroup {
  city: string
  count: number
  latestDate: string
  photos: TravelWallPhotoItem[]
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
    const noteExcerpt = (place.note || '').trim().slice(0, 80)
    const author = place.author === 'lixq' ? 'lixq' : 'tangwz'

    let validIndex = 0
    for (let i = 0; i < photos.length; i += 1) {
      const photo = photos[i]
      const dataUrl = (photo?.dataUrl || '').trim()
      if (!dataUrl) continue

      const photoId = (photo?.id || '').trim() || `${place.id}-photo-${validIndex + 1}`
      items.push({
        id: photoId,
        placeId: place.id,
        placeName: (place.name || '').trim() || '未命名足迹',
        city,
        visitedOn,
        year,
        author,
        dataUrl,
        caption: (photo?.caption || '').trim(),
        noteExcerpt,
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
  const loadedPlaceCounts = new Map<number, { count: number; city: string; year: string; author: string }>()
  for (const item of items) {
    const existing = loadedPlaceCounts.get(item.placeId)
    if (existing) {
      existing.count += 1
    } else {
      loadedPlaceCounts.set(item.placeId, {
        count: 1,
        city: item.city,
        year: item.year,
        author: item.author,
      })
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
      if (info.author === 'lixq') lixqCount += info.count
      else tangwzCount += info.count
    }
  } else {
    totalPhotos = items.length
    placesWithPhotos = loadedPlaceCounts.size
    for (const item of items) {
      if (item.city) citiesSet.add(item.city)
      if (/^\d{4}$/.test(item.year)) yearsSet.add(item.year)
      if (item.author === 'lixq') lixqCount += 1
      else tangwzCount += 1
    }
  }

  return {
    totalPhotos,
    placesWithPhotos,
    totalCities: citiesSet.size,
    years: [...yearsSet].sort().reverse(),
    cities: [...citiesSet].sort((a, b) => a.localeCompare(b, 'zh-CN')),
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
  const queryFilter = (filter.query || '').trim().toLowerCase()
  const sortMode = filter.sort ?? 'newest'

  const filtered = items.filter((item) => {
    if (yearFilter && yearFilter !== 'all' && item.year !== yearFilter) return false
    if (cityFilter && cityFilter !== 'all' && item.city !== cityFilter) return false
    if (authorFilter && authorFilter !== 'all' && item.author !== authorFilter) return false
    if (queryFilter) {
      const haystack = `${item.placeName} ${item.city} ${item.caption} ${item.noteExcerpt} ${item.visitedOn}`.toLowerCase()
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
