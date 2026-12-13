import type { JournalPhoto } from './nest-journal.ts'

export interface TravelStorySource {
  id: number
  name: string
  city: string
  visited_on: string
  photos: JournalPhoto[]
}

export interface TravelStorySlide {
  id: string
  dataUrl: string
  caption: string
  placeName: string
  city: string
  visitedOn: string
  stationIndex: number
}

export function buildTravelStorySlides(places: TravelStorySource[]): TravelStorySlide[] {
  const ordered = [...places]
    .filter((place) => place.photos.some((photo) => Boolean(photo.dataUrl)))
    .sort((a, b) => a.visited_on.localeCompare(b.visited_on) || a.id - b.id)

  const slides: TravelStorySlide[] = []
  ordered.forEach((place, idx) => {
    const stationIndex = idx + 1
    for (const photo of place.photos) {
      if (!photo.dataUrl) continue
      slides.push({
        id: photo.id,
        dataUrl: photo.dataUrl,
        caption: photo.caption ?? '',
        placeName: place.name,
        city: place.city,
        visitedOn: place.visited_on,
        stationIndex,
      })
    }
  })

  return slides
}
