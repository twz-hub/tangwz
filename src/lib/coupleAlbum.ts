import type { CoupleMoment } from './api'

export interface AlbumPhoto {
  src: string
  momentId: number
  author: string
  content: string
  createdAt: number
}

export type AlbumAuthorFilter = 'all' | 'tangwz' | 'lixq'

export function collectAlbumPhotos(moments: readonly CoupleMoment[]): AlbumPhoto[] {
  const list: AlbumPhoto[] = []
  for (const moment of moments) {
    if (!moment.images?.length) continue
    for (const src of moment.images) {
      if (!src) continue
      list.push({
        src,
        momentId: moment.id,
        author: moment.author,
        content: moment.content,
        createdAt: moment.created_at,
      })
    }
  }
  return list
}

export function filterAlbumPhotos(
  photos: readonly AlbumPhoto[],
  authorFilter: AlbumAuthorFilter,
): AlbumPhoto[] {
  if (authorFilter === 'all') return [...photos]
  return photos.filter((photo) => photo.author.toLowerCase() === authorFilter)
}

export function formatAlbumDate(ts: number): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
