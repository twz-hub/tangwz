import type { PostSummary } from './api'

export interface HomeActivityMoment {
  id: number
  author: string
  content: string
  created_at: number
}

export interface HomeActivityItem {
  kind: 'post' | 'moment'
  /** Stable, source-qualified identifier: `post:${slug}` or `moment:${id}`. */
  key: string
  author: 'tangwz' | 'lixq'
  createdAt: number
  title: string
  text: string
  /** The excerpt is fallback copy. Moments also use the excerpt as their title. */
  placeholder: boolean
  href: string
}

export interface HomeActivityWallFilter {
  kind: 'all' | 'posts' | 'moments'
  author: 'all' | 'tangwz' | 'lixq'
  /** Local publication month (`YYYY-MM`) within the bounded loaded items. */
  month?: string
  /** Exact local publication day, intersected with all other controls. */
  day?: string
  /** Literal search within displayed titles/excerpts only, never the full source payload. */
  query?: string
}

export const HOME_ACTIVITY_POST_LIMIT = 3
export const HOME_ACTIVITY_MOMENT_LIMIT = 2

/** Export only the already-filtered public preview fields; never include source payloads. */
export function serializeHomeActivityExport(items: readonly HomeActivityItem[]): string {
  return JSON.stringify(items.map(({ kind, author, createdAt, title, text, href }) => ({
    kind, author, createdAt: new Date(createdAt).toISOString(), title, text, href,
  })), null, 2)
}

const TITLE_LIMIT = 120
const TEXT_LIMIT = 280
const SLUG_LIMIT = 200

function isAuthor(value: unknown): value is HomeActivityItem['author'] {
  return value === 'tangwz' || value === 'lixq'
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
    && value >= 0 && Number.isFinite(new Date(value).getTime())
}

function cleanText(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/[\t-\r\u0085​⁠﻿]+/g, ' ').replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\ud800-\udfff؜‎‏‪-‮⁦-⁩­]/gu, '').replace(/ {2,}/g, ' ').trim()
  if (!trimmed) return null
  const chars: string[] = []
  for (const char of trimmed) {
    if (chars.length === limit) return `${chars.join('')}…`
    chars.push(char)
  }
  return chars.join('')
}

function validSlug(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > SLUG_LIMIT
    || value === '.' || value === '..' || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) return false
  try {
    encodeURIComponent(value)
    return true
  } catch {
    return false
  }
}

/** Normalize only the already-loaded first three posts and first two moments. */
export function buildHomeActivityWall(
  posts: readonly PostSummary[],
  moments: readonly HomeActivityMoment[],
): HomeActivityItem[] {
  const output: Array<{ item: HomeActivityItem; sourceOrder: number }> = []
  const seen = new Set<string>()
  let sourceOrder = 0

  if (Array.isArray(posts)) {
    for (const candidate of posts.slice(0, HOME_ACTIVITY_POST_LIMIT) as readonly unknown[]) {
      const order = sourceOrder++
      if (!candidate || typeof candidate !== 'object') continue
      const post = candidate as Partial<PostSummary>
      if (!validSlug(post.slug) || !isAuthor(post.author) || !isTimestamp(post.created_at)) continue
      const title = cleanText(post.title, TITLE_LIMIT)
      const summary = cleanText(post.summary, TEXT_LIMIT)
      if (!title) continue
      const key = `post:${post.slug}`
      if (seen.has(key)) continue
      seen.add(key)
      output.push({
        sourceOrder: order,
        item: {
          kind: 'post', key, author: post.author, createdAt: post.created_at,
          title, text: summary ?? '本文暂无摘要。', placeholder: summary === null,
          href: `/blog/${encodeURIComponent(post.slug)}`,
        },
      })
    }
  }

  if (Array.isArray(moments)) {
    for (const candidate of moments.slice(0, HOME_ACTIVITY_MOMENT_LIMIT) as readonly unknown[]) {
      const order = sourceOrder++
      if (!candidate || typeof candidate !== 'object') continue
      const moment = candidate as Partial<HomeActivityMoment>
      if (!Number.isSafeInteger(moment.id) || (moment.id as number) <= 0
        || !isAuthor(moment.author) || !isTimestamp(moment.created_at)) continue
      const content = cleanText(moment.content, TEXT_LIMIT)
      const text = content ?? '这条公开动态没有文字；首页不展示照片。'
      const key = `moment:${moment.id}`
      if (seen.has(key)) continue
      seen.add(key)
      output.push({
        sourceOrder: order,
        item: {
          kind: 'moment', key, author: moment.author, createdAt: moment.created_at,
          title: text, text, placeholder: content === null, href: '/love',
        },
      })
    }
  }

  return output
    .sort((a, b) => b.item.createdAt - a.item.createdAt || a.sourceOrder - b.sourceOrder)
    .map(({ item }) => item)
}

function searchText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').replace(/[\s\u0085]+/gu, ' ').trim()
}

function monthKey(timestamp: number): string | null {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime())
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    : null
}

/** Local day keys share the month control's timezone, including extended years. */
export function homeActivityWallDay(timestamp: number): string | null {
  const month = monthKey(timestamp)
  return month === null ? null : `${month}-${String(new Date(timestamp).getDate()).padStart(2, '0')}`
}

function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4,}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/u.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(0)
  date.setFullYear(year!, month! - 1, day!)
  date.setHours(12, 0, 0, 0)
  return homeActivityWallDay(date.getTime()) === value
}

/** Distinct local publication months represented by the already-loaded items. */
export function homeActivityWallMonths(items: readonly HomeActivityItem[]): string[] {
  return Array.isArray(items)
    ? [...new Set(items.map(item => monthKey(item.createdAt)).filter((month): month is string => month !== null))].sort((a, b) => Number(b.replace('-', '')) - Number(a.replace('-', '')))
    : []
}

/** Apply local controls to normalized display items without mutating or fetching sources. */
export function filterHomeActivityWall(
  items: readonly HomeActivityItem[],
  filter: HomeActivityWallFilter,
): HomeActivityItem[] {
  if (!Array.isArray(items)) return []
  const validKind = filter?.kind === 'all' || filter?.kind === 'posts' || filter?.kind === 'moments'
  const validAuthor = filter?.author === 'all' || filter?.author === 'tangwz' || filter?.author === 'lixq'
  if (!validKind || !validAuthor || (filter.query !== undefined && typeof filter.query !== 'string')
    || (filter.month !== undefined && (typeof filter.month !== 'string' || !/^\d{4,}-(0[1-9]|1[0-2])$/u.test(filter.month)))) return []
  if (/[\ud800-\udfff]/u.test(filter.query ?? '')) return []
  if (filter.day !== undefined && !validDay(filter.day)) return []
  const query = searchText(filter.query ?? '')
  return items.filter(item => (filter.kind === 'all' || item.kind === (filter.kind === 'posts' ? 'post' : 'moment'))
    && (filter.author === 'all' || item.author === filter.author)
    && (filter.month === undefined || monthKey(item.createdAt) === filter.month)
    && (filter.day === undefined || homeActivityWallDay(item.createdAt) === filter.day)
    && (!query || (item.kind === 'post' && searchText(item.title).includes(query))
      || (!item.placeholder && searchText(item.text).includes(query))))
}

/** Replacement counts: retain every constraint except the facet being explored.
 * Call only with buildHomeActivityWall's bounded, identity-deduplicated display items.
 * Equal excerpts across different public identities are not evidence of duplicate records.
 */
export function homeActivityWallFacets(items: readonly HomeActivityItem[], filter: HomeActivityWallFilter) {
  const count = (replacement: Partial<HomeActivityWallFilter>) => filterHomeActivityWall(items, { ...filter, ...replacement }).length
  const days = new Map<string, { value: string; count: number; posts: number; moments: number; timestamp: number }>()
  for (const item of filterHomeActivityWall(items, { ...filter, day: undefined })) {
    const value = homeActivityWallDay(item.createdAt)
    if (value === null) continue
    let day = days.get(value)
    if (!day) {
      day = { value, count: 0, posts: 0, moments: 0, timestamp: item.createdAt }
      days.set(value, day)
    }
    day.count += 1
    day[item.kind === 'post' ? 'posts' : 'moments'] += 1
  }
  return {
    kinds: { all: count({ kind: 'all' }), posts: count({ kind: 'posts' }), moments: count({ kind: 'moments' }) },
    authors: { all: count({ author: 'all' }), tangwz: count({ author: 'tangwz' }), lixq: count({ author: 'lixq' }) },
    days: [...days.values()].sort((a, b) => b.timestamp - a.timestamp).map(({ timestamp: _timestamp, ...day }) => day),
  }
}
