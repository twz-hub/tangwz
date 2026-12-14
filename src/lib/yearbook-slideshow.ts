export interface SlideshowEntry {
  id: string
  title: string
  date: string
  authorLabel?: string
  summary?: string
  images?: string[]
  source?: string
  sourceLabel?: string
  mood?: string
  location?: string
}

export type SlideshowSpeed = 'slow' | 'normal' | 'fast'
export type SlideshowEffect = 'fade' | 'slide' | 'kenburns'

export const SLIDESHOW_SPEED_MS: Record<SlideshowSpeed, number> = {
  slow: 6500,
  normal: 4200,
  fast: 2400,
}

export const SLIDESHOW_SPEED_LABELS: Record<SlideshowSpeed, string> = {
  slow: '慢速 6.5s',
  normal: '标准 4.2s',
  fast: '快速 2.4s',
}

export const SLIDESHOW_EFFECT_LABELS: Record<SlideshowEffect, string> = {
  fade: '柔和淡入',
  slide: '胶片滑动',
  kenburns: '电影慢推',
}

export interface SlideshowFilterOptions {
  onlyWithPhotos?: boolean
  month?: string
  author?: string
  query?: string
}

export interface SlideshowFrame {
  frameKey: string
  entryIndex: number
  photoIndex: number
  totalPhotosInEntry: number
  imageUrl: string
  entry: SlideshowEntry
  month: string
}

export interface SlideshowChapter {
  month: string
  label: string
  count: number
  firstIndex: number
}

export interface SlideshowProgress {
  current: number
  total: number
  percentage: number
}

export function extractSlideshowMonth(date: string): string {
  const trimmed = (date ?? '').trim()
  const match = /^(\d{4})-(\d{1,2})/.exec(trimmed)
  if (!match) return ''
  const year = match[1]!
  const monthNum = Number(match[2])
  if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) return ''
  return `${year}-${String(monthNum).padStart(2, '0')}`
}

export function formatSlideshowMonthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month.trim())
  if (!match) return month || '未分组'
  const m = Number(match[2])
  return m >= 1 && m <= 12 ? `${m}月` : month
}

export function filterSlideshowEntries(
  entries: readonly SlideshowEntry[],
  options?: SlideshowFilterOptions,
): SlideshowEntry[] {
  if (!options) return [...entries]
  const onlyWithPhotos = Boolean(options.onlyWithPhotos)
  const monthFilter = (options.month ?? '').trim()
  const authorFilter = (options.author ?? '').trim().toLowerCase()
  const queryFilter = (options.query ?? '').trim().toLowerCase()

  return entries.filter((entry) => {
    if (onlyWithPhotos) {
      const validPhotos = (entry.images ?? []).filter((src) => Boolean(src && src.trim()))
      if (validPhotos.length === 0) return false
    }
    if (monthFilter && monthFilter !== 'all') {
      const entryMonth = extractSlideshowMonth(entry.date)
      const normalizedFilter = /^\d{1,2}$/.test(monthFilter)
        ? monthFilter.padStart(2, '0')
        : monthFilter
      if (
        entryMonth !== normalizedFilter &&
        !entry.date.startsWith(normalizedFilter) &&
        entryMonth.slice(5, 7) !== normalizedFilter
      ) {
        return false
      }
    }
    if (authorFilter && authorFilter !== 'all') {
      const label = (entry.authorLabel ?? '').trim().toLowerCase()
      if (label !== authorFilter && !label.includes(authorFilter)) return false
    }
    if (queryFilter) {
      const haystack = [
        entry.title,
        entry.summary ?? '',
        entry.date,
        entry.authorLabel ?? '',
        entry.sourceLabel ?? '',
        entry.mood ?? '',
        entry.location ?? '',
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(queryFilter)) return false
    }
    return true
  })
}

export function flattenSlideshowFrames(
  entries: readonly SlideshowEntry[],
  expandMultiPhotos = true,
): SlideshowFrame[] {
  const frames: SlideshowFrame[] = []
  entries.forEach((entry, entryIndex) => {
    const validPhotos = (entry.images ?? []).filter((src) => Boolean(src && src.trim()))
    const month = extractSlideshowMonth(entry.date)
    if (validPhotos.length === 0) {
      frames.push({
        frameKey: `${entry.id}#0`,
        entryIndex,
        photoIndex: 0,
        totalPhotosInEntry: 0,
        imageUrl: '',
        entry,
        month,
      })
      return
    }
    if (!expandMultiPhotos) {
      frames.push({
        frameKey: `${entry.id}#0`,
        entryIndex,
        photoIndex: 0,
        totalPhotosInEntry: validPhotos.length,
        imageUrl: validPhotos[0]!,
        entry,
        month,
      })
      return
    }
    validPhotos.forEach((imageUrl, photoIndex) => {
      frames.push({
        frameKey: `${entry.id}#${photoIndex}`,
        entryIndex,
        photoIndex,
        totalPhotosInEntry: validPhotos.length,
        imageUrl,
        entry,
        month,
      })
    })
  })
  return frames
}

export function groupSlideshowChapters(
  entries: readonly SlideshowEntry[],
): SlideshowChapter[] {
  const map = new Map<string, SlideshowChapter>()
  entries.forEach((entry, idx) => {
    const month = extractSlideshowMonth(entry.date) || 'unknown'
    const existing = map.get(month)
    if (existing) {
      existing.count += 1
    } else {
      map.set(month, {
        month,
        label: month === 'unknown' ? '其他' : formatSlideshowMonthLabel(month),
        count: 1,
        firstIndex: idx,
      })
    }
  })
  return [...map.values()]
}

export function computeSlideshowProgress(
  currentIndex: number,
  total: number,
): SlideshowProgress {
  if (total <= 0 || !Number.isFinite(total)) {
    return { current: 0, total: 0, percentage: 0 }
  }
  const safeIndex = Math.max(0, Math.min(Math.trunc(currentIndex), total - 1))
  const current = safeIndex + 1
  const percentage = Math.round((current / total) * 100)
  return { current, total, percentage }
}
