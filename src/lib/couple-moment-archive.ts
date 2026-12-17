import type { CoupleMoment } from './api'

export type MomentArchiveOrder = 'newest' | 'oldest'
export type MomentArchiveAuthor = 'all' | 'tangwz' | 'lixq'

export interface MomentArchiveControls {
  query: string
  month: string
  from: string
  to: string
  order: MomentArchiveOrder
}

export interface MomentArchiveFilters extends MomentArchiveControls {
  author: MomentArchiveAuthor
  photosOnly: boolean
}

export interface MomentArchiveMonth {
  key: string
  label: string
  count: number
}

export interface MomentArchiveProjection {
  visible: CoupleMoment[]
  months: MomentArchiveMonth[]
  loadedCount: number
  undatedCount: number
  firstDay: string
  lastDay: string
  error: string
}

/** A page-local view of already loaded public moments, never a request or cache. */
export function emptyMomentArchiveControls(): MomentArchiveControls {
  return { query: '', month: '', from: '', to: '', order: 'newest' }
}

export function hasMomentArchiveControls(controls: MomentArchiveControls): boolean {
  return Boolean(controls.query.trim() || controls.month || controls.from || controls.to
    || controls.order !== 'newest')
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

/** Use local calendar fields: a 23/25-hour DST day is still one selectable day. */
export function momentArchiveDay(timestamp: number): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return ''
  const date = new Date(timestamp)
  const year = date.getFullYear()
  if (!Number.isFinite(year) || year < 1 || year > 9999) return ''
  return `${pad(year, 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number)
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(0, 0, 0, 0)
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
}

function validMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && !value.startsWith('0000-')
}

export function momentArchiveRangeError(controls: MomentArchiveControls): string {
  if (controls.from && !validDay(controls.from)) return '开始日期无效，请重新选择。'
  if (controls.to && !validDay(controls.to)) return '结束日期无效，请重新选择。'
  if (controls.from && controls.to && controls.from > controls.to) {
    return '开始日期不能晚于结束日期；请调整日期或清除区间。'
  }
  if (controls.month && !validMonth(controls.month)) return '月份无效，请重新选择。'
  return ''
}

function searchText(value: string): string {
  return value.normalize('NFKC').toLowerCase()
}

function searchTerms(query: string): string[] {
  // Match literal terms, not regexes. Bound pasted input as well as native input.
  const bounded = Array.from(query.normalize('NFKC')).slice(0, 120).join('')
  return [...new Set(searchText(bounded).trim().split(/\s+/u).filter(Boolean))]
}

export function momentHasArchivePhoto(moment: CoupleMoment): boolean {
  return Array.isArray(moment.images)
    && moment.images.some(image => typeof image === 'string' && image.trim().length > 0)
}

export function momentArchiveMonthLabel(key: string): string {
  if (!validMonth(key)) return '无效月份'
  return `${Number(key.slice(0, 4))} 年 ${Number(key.slice(5))} 月`
}

/**
 * Month choices use all other active conditions, ignoring only the chosen month.
 * Thus switching month never clears a query, author, photo or date restriction.
 * Unknown dates stay browseable without a date/month restriction and sort last.
 */
interface MomentArchiveEntry {
  moment: CoupleMoment
  index: number
  day: string
  time: number
  searchable: string
}

function compareMoments(a: MomentArchiveEntry, b: MomentArchiveEntry, order: MomentArchiveOrder): number {
  const aDated = Number.isFinite(a.time)
  const bDated = Number.isFinite(b.time)
  if (aDated !== bDated) return aDated ? -1 : 1
  if (!aDated) return a.index - b.index
  const delta = a.time - b.time
  return (order === 'oldest' ? delta : -delta) || a.index - b.index
}

export function projectMomentArchive(
  moments: readonly CoupleMoment[],
  filters: MomentArchiveFilters,
): MomentArchiveProjection {
  const entries: MomentArchiveEntry[] = moments.map((moment, index) => {
    const day = momentArchiveDay(moment.created_at)
    return {
      moment,
      index,
      day,
      time: day ? moment.created_at : Number.NaN,
      searchable: searchText(typeof moment.content === 'string' ? moment.content : ''),
    }
  })
  const days = entries.map(entry => entry.day).filter(day => day.length > 0).sort()
  const result: MomentArchiveProjection = {
    visible: [],
    months: [],
    loadedCount: entries.length,
    undatedCount: entries.length - days.length,
    firstDay: days[0] ?? '',
    lastDay: days[days.length - 1] ?? '',
    error: momentArchiveRangeError(filters),
  }
  // Invalid controls must not silently become an unfiltered/full result set.
  if (result.error) return result
  const terms = searchTerms(filters.query)
  const eligible = entries.filter(({ moment, day, searchable }) => {
    const author = typeof moment.author === 'string' ? moment.author : ''
    if (filters.author !== 'all' && author.toLowerCase() !== filters.author) return false
    if (filters.photosOnly && !momentHasArchivePhoto(moment)) return false
    if (filters.from && (!day || day < filters.from)) return false
    if (filters.to && (!day || day > filters.to)) return false
    if (terms.length && !terms.every(term => searchable.includes(term))) return false
    return true
  })
  const counts = new Map<string, number>()
  for (const { day } of eligible) {
    if (!day) continue
    const key = day.slice(0, 7)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  result.months = [...counts].sort(([a], [b]) => b.localeCompare(a)).map(([key, count]) => ({
    key,
    label: momentArchiveMonthLabel(key),
    count,
  }))
  const selected = eligible.filter(({ day }) => !filters.month || day.startsWith(`${filters.month}-`))
  selected.sort((a, b) => compareMoments(a, b, filters.order))
  result.visible = selected.map(entry => entry.moment)
  return result
}
