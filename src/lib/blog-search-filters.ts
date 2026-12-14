import { parseBlogCollectionTag } from './blog-collections-minimal.ts'

export const matchLabels = { phrase: '完整词句', all: '包含全部词', any: '包含任一词', advanced: '全部词与组合条件' }
export const scopeLabels = { all: '所有字段', title: '标题', summary: '摘要', tags: '标签', author: '作者' }
export const orderLabels = { loaded: '原列表顺序', newest: '最新优先', oldest: '最早优先', title: '按标题', relevance: '相关度优先' }
export type SearchScope = keyof typeof scopeLabels
export interface SearchClause { value: string; field: SearchScope; excluded: boolean }
export interface BlogFilters {
  q: string
  tag: string
  collection: string
  saved: boolean
  match: keyof typeof matchLabels
  in: SearchScope
  sort: keyof typeof orderLabels
  where: SearchClause[]
}
export interface SearchPreset extends BlogFilters { name: string; default?: true }
export const presetKey = 'tangwz:blog-search-presets'
export const presetLimit = 5
export const searchKey = (text: string) => text.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ')

// Only compute on opening the options panel. A repeated word in one title gets one vote.
export const titleSampleLimit = 200
const commonWords = new Set(['the', 'and', 'for', 'with', 'this', 'from', 'that', 'are', 'to', 'in', 'of', 'on',
  '一个', '我们', '可以', '什么', '怎么', '自己', '这些', '这个', '就是', '还是', '以及', '没有'])

export function popularTitleWords(posts: readonly { slug: string; title: string }[]) {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : null
  const counts = new Map<string, { word: string; count: number }>()
  const slugs = new Set<string>()
  for (const { slug, title } of posts.slice(0, titleSampleLimit)) {
    if (!slug || slugs.has(slug) || typeof title !== 'string') continue
    slugs.add(slug)
    const seen = new Set<string>()
    const words = segmenter
      ? Array.from(segmenter.segment(title)).filter(part => part.isWordLike).map(part => part.segment)
      : title.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
    for (const word of words) {
      const key = searchKey(word)
      if (!/^.{2,24}$/u.test(key) || !/\p{L}/u.test(key) || seen.has(key) || commonWords.has(key)) continue
      seen.add(key)
      const existing = counts.get(key)
      if (existing) existing.count++
      else counts.set(key, { word, count: 1 })
    }
  }
  return [...counts.values()].filter(item => item.count > 1).sort((a, b) => b.count - a.count).slice(0, 8)
}

/** A preview must include even the less obvious parts of a saved search. */
export function describeFilters(filters: BlogFilters): string {
  return [filters.saved ? '本机收藏' : '已加载文章', filters.q && `关键词「${filters.q}」`,
    matchLabels[filters.match], scopeLabels[filters.in], orderLabels[filters.sort],
    filters.tag && `标签「${filters.tag}」`, filters.collection,
    ...filters.where.map(row => `${row.excluded ? '排除' : '包含'}${scopeLabels[row.field]}「${row.value}」`),
  ].filter(Boolean).join(' · ')
}

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value)
}

/** Only keep filter data, never other URL keys, date drilldowns or local result data. */
export function readPresets(raw: string | null, decode: (value: string) => SearchClause[]): SearchPreset[] {
  if (!raw || raw.length > 16_000) return []
  const rows: unknown = JSON.parse(raw)
  if (!Array.isArray(rows)) return []
  if (rows.filter(item => item && typeof item === 'object' && (item as { default?: unknown }).default === true).length > 1) return []
  const result: SearchPreset[] = []
  for (const item of rows.slice(0, presetLimit)) {
    if (!item || !text(item.name, 32) || !item.name.trim() || !text(item.q, 80) || !text(item.tag, 120)
      || !text(item.collection, 160) || (item.collection && !parseBlogCollectionTag(item.collection))
      || typeof item.saved !== 'boolean' || typeof item.match !== 'string' || !Object.hasOwn(matchLabels, item.match)
      || typeof item.in !== 'string' || !Object.hasOwn(scopeLabels, item.in)
      || typeof item.sort !== 'string' || !Object.hasOwn(orderLabels, item.sort) || !Array.isArray(item.where)
      || (item.default !== undefined && typeof item.default !== 'boolean')) continue
    const name = item.name.trim().normalize('NFC')
    const where = decode(JSON.stringify(item.where))
    if (where.length !== item.where.length || result.some(other => searchKey(other.name) === searchKey(name))) continue
    const { q, tag, collection, saved, match, in: scope, sort } = item
    if (item.default === true && result.some(row => row.default)) continue
    result.push({ name, q, tag, collection, saved, match, in: scope, sort, where, ...(item.default === true ? { default: true as const } : {}) })
  }
  return result
}

/** Share only the allowlisted filters; never include the local preset name or local data. */
export function blogSearchPresetShareUrl(filters: BlogFilters, origin: string): string {
  try {
    const base = new URL(origin)
    if ((base.protocol !== 'https:' && base.protocol !== 'http:') || base.origin !== origin
      || !filters || typeof filters !== 'object' || !text(filters.q, 80) || !text(filters.tag, 120)
      || !text(filters.collection, 160) || (filters.collection && !parseBlogCollectionTag(filters.collection))
      || typeof filters.saved !== 'boolean' || typeof filters.match !== 'string' || !Object.hasOwn(matchLabels, filters.match)
      || typeof filters.in !== 'string' || !Object.hasOwn(scopeLabels, filters.in)
      || typeof filters.sort !== 'string' || !Object.hasOwn(orderLabels, filters.sort)
      || !Array.isArray(filters.where) || filters.where.length > 8) return ''
    const where: SearchClause[] = []
    for (const row of filters.where) {
      if (!row || !text(row.value, 80) || !row.value.trim() || typeof row.field !== 'string'
        || !Object.hasOwn(scopeLabels, row.field) || typeof row.excluded !== 'boolean') return ''
      where.push({ value: row.value, field: row.field, excluded: row.excluded })
    }
    const clauses = JSON.stringify(where)
    if (clauses.length > 1200) return ''
    const url = new URL('/blog', base.origin)
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.tag) params.set('tag', filters.tag)
    if (filters.saved) params.set('saved', '1')
    if (filters.collection) params.set('collection', filters.collection)
    if (filters.match !== 'phrase') params.set('match', filters.match)
    if (filters.in !== 'all') params.set('in', filters.in)
    if (filters.sort !== 'loaded') params.set('sort', filters.sort)
    if (where.length) params.set('where', clauses)
    url.search = params.toString()
    return url.href.length <= 6_000 ? url.href : ''
  } catch { return '' }
}
