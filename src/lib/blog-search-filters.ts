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
export const presetShareLimit = 6_000
// A canonical link is ASCII, with no quotes or backslashes to escape in the file.
export const presetFileLimit = presetLimit * presetShareLimit + 128
const presetFileFormat = 'tangwz-blog-search-presets'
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
export function readPresets(raw: string | null, decode: (value: string) => SearchClause[], requireComplete = false): SearchPreset[] {
  if (raw === null) return []
  let rows: unknown
  try { rows = raw && raw.length <= 16_000 ? JSON.parse(raw) : null }
  catch {
    if (requireComplete) throw new Error('invalid snapshot')
    return []
  }
  if (!Array.isArray(rows) || rows.filter(item => item?.default === true).length > 1) {
    if (requireComplete) throw new Error('invalid snapshot')
    return []
  }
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
    if (!text(name, 32) || where.length !== item.where.length || result.some(other => searchKey(other.name) === searchKey(name))) continue
    const { q, tag, collection, saved, match, in: scope, sort } = item
    if (item.default === true && result.some(row => row.default)) continue
    result.push({ name, q, tag, collection, saved, match, in: scope, sort, where, ...(item.default === true ? { default: true as const } : {}) })
  }
  // A partial read is useful for display but must never become the basis for a merge.
  if (requireComplete && result.length !== rows.length) throw new Error('partial snapshot')
  return result
}

function shareableFilters(filters: BlogFilters): BlogFilters | null {
  if (!filters || typeof filters !== 'object' || !text(filters.q, 80) || !text(filters.tag, 120)
    || !text(filters.collection, 160) || (filters.collection && !parseBlogCollectionTag(filters.collection))
    || typeof filters.saved !== 'boolean' || typeof filters.match !== 'string' || !Object.hasOwn(matchLabels, filters.match)
    || typeof filters.in !== 'string' || !Object.hasOwn(scopeLabels, filters.in)
    || typeof filters.sort !== 'string' || !Object.hasOwn(orderLabels, filters.sort)
    || !Array.isArray(filters.where) || filters.where.length > 8) return null
  const where: SearchClause[] = []
  for (const row of filters.where) {
    if (!row || !text(row.value, 80) || !row.value.trim() || typeof row.field !== 'string'
      || !Object.hasOwn(scopeLabels, row.field) || typeof row.excluded !== 'boolean') return null
    where.push({ value: row.value, field: row.field, excluded: row.excluded })
  }
  const { q, tag, collection, saved, match, in: scope, sort } = filters
  return JSON.stringify(where).length <= 1200 ? { q, tag, collection, saved, match, in: scope, sort, where } : null
}

/** Share only the allowlisted filters; never include the local preset name or local data. */
export function blogSearchPresetShareUrl(input: BlogFilters, origin: string): string {
  try {
    const base = new URL(origin)
    const filters = shareableFilters(input)
    if ((base.protocol !== 'https:' && base.protocol !== 'http:') || base.origin !== origin || !filters) return ''
    const url = new URL('/blog', base.origin)
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.tag) params.set('tag', filters.tag)
    if (filters.saved) params.set('saved', '1')
    if (filters.collection) params.set('collection', filters.collection)
    if (filters.match !== 'phrase') params.set('match', filters.match)
    if (filters.in !== 'all') params.set('in', filters.in)
    if (filters.sort !== 'loaded') params.set('sort', filters.sort)
    if (filters.where.length) params.set('where', JSON.stringify(filters.where))
    url.search = params.toString()
    return url.href.length <= presetShareLimit ? url.href : ''
  } catch { return '' }
}

/** Parse, never visit. A malformed constraint must not turn into a broader search. */
export function readSharedSearchPreset(link: string, origin: string): BlogFilters | null {
  if (!text(link, presetShareLimit) || link.includes('#')
    || (link !== `${origin}/blog` && !link.startsWith(`${origin}/blog?`))) return null
  try {
    const url = new URL(link)
    if (url.origin !== origin || url.pathname !== '/blog' || url.username || url.password) return null
    // URLSearchParams silently replaces malformed UTF-8. Reject it before extracting values.
    decodeURIComponent(url.search)
    const params = url.searchParams
    const keys = new Set(['q', 'tag', 'collection', 'saved', 'match', 'in', 'sort', 'where'])
    for (const key of params.keys()) if (!keys.delete(key)) return null
    if (params.has('saved') && params.get('saved') !== '1') return null
    const clauses = params.get('where') ?? '[]'
    if (clauses.length > 1200) return null
    const filters: BlogFilters = {
      q: params.get('q') ?? '', tag: params.get('tag') ?? '', collection: params.get('collection') ?? '',
      saved: params.has('saved'), match: (params.get('match') ?? 'phrase') as BlogFilters['match'],
      in: (params.get('in') ?? 'all') as SearchScope, sort: (params.get('sort') ?? 'loaded') as BlogFilters['sort'],
      where: JSON.parse(clauses),
    }
    // Reuse the outbound enum, text, clause and encoded-length checks. Refuse extra
    // clause fields rather than importing a projection different from what was sent.
    if (!blogSearchPresetShareUrl(filters, origin) || filters.where.some(row => Object.keys(row).length !== 3)) return null
    filters.collection = filters.collection.trim()
    for (const row of filters.where) row.value = row.value.trim()
    return filters
  } catch { return null }
}

/** A file is a bounded set of the same public links, not a dump of localStorage. */
export function encodePresetFile(presets: readonly BlogFilters[], origin: string): string {
  if (!presets.length || presets.length > presetLimit) return ''
  const links = presets.map(preset => blogSearchPresetShareUrl(preset, origin))
  return links.every(Boolean) ? JSON.stringify({ format: presetFileFormat, version: 1, links }) : ''
}

export function decodePresetFile(raw: string, origin: string): BlogFilters[] {
  if (raw.length > presetFileLimit) throw new Error('size')
  const file = JSON.parse(raw)
  if (file?.format !== presetFileFormat || file.version !== 1 || Object.keys(file).length !== 3
    || !Array.isArray(file.links) || !file.links.length || file.links.length > presetLimit) throw new Error('format')
  return file.links.map((link: string) => {
    const filters = readSharedSearchPreset(link, origin)
    if (!filters) throw new Error('link')
    return filters
  })
}

export interface PresetImportDraft {
  filters: BlogFilters
  name: string
  include: boolean
  replace: boolean
}

/** Resolve names against the original snapshot, never against another incoming row. */
export function planPresetImport(current: readonly SearchPreset[], drafts: readonly PresetImportDraft[]) {
  const local = new Map(current.map(row => [searchKey(row.name), row]))
  const names = new Set<string>()
  const next = [...current]
  let added = 0
  let replaced = 0
  const rows = drafts.map(draft => {
    const name = draft.name.trim().normalize('NFC')
    const key = searchKey(name)
    const target = local.get(key)
    let error = ''
    if (draft.include) {
      const filters = shareableFilters(draft.filters)
      if (!filters) error = '筛选条件无效，请重新导入。'
      else if (!name || !text(name, 32)) error = '请填写 1–32 字的本机名称。'
      else if (names.has(key)) error = '多项导入使用同一名称，请改名或取消勾选。'
      else if (target && !draft.replace) error = '本机已有同名方案，请改名另存或明确选择替换。'
      else if (!target && draft.replace) error = '没有可替换的方案，请重新核对。'
      else if (target) {
        // Preserve the local spelling, position and default. The sender controls none of them.
        next[current.indexOf(target)] = { ...filters, name: target.name, ...(target.default ? { default: true as const } : {}) }
        replaced++
      } else {
        next.push({ ...filters, name })
        added++
      }
      names.add(key)
    }
    return { draft, name, target, error }
  })
  const overBy = Math.max(0, next.length - presetLimit)
  const canApply = drafts.length <= presetLimit && added + replaced > 0 && !overBy && !rows.some(row => row.error)
  return { rows, added, replaced, overBy, canApply, presets: canApply ? next : [...current] }
}
