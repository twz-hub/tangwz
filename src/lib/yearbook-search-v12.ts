import type { YearbookSearchable } from './yearbook.ts'
import type { YearbookSearchOptionsV10, YearbookSearchResultV10 } from './yearbook-search-v10.ts'
import {
  groupYearbookResultsByPeriodV11,
  searchYearbookEntriesV11,
  type ParsedYearbookQueryV11,
  type YearbookPeriodGroupV11,
} from './yearbook-search-v11.ts'

export interface ParsedYearbookQueryV12 extends ParsedYearbookQueryV11 {
  excludedTerms: string[]
  excludedTags: string[]
  excludedAuthors: string[]
  excludedLocations: string[]
}

export interface YearbookFacetItemV12 {
  value: string
  count: number
}

export interface YearbookFacetsV12 {
  authors: YearbookFacetItemV12[]
  locations: YearbookFacetItemV12[]
  tags: YearbookFacetItemV12[]
  periods: YearbookFacetItemV12[]
}

export interface YearbookHighlightedResultV12<T extends YearbookSearchable> {
  result: YearbookSearchResultV10<T>
  snippet: string
}

export interface YearbookSearchOptionsV12 extends YearbookSearchOptionsV10 {
  highlightOpen?: string
  highlightClose?: string
  snippetMaxLength?: number
}

export interface YearbookSearchResponseV12<T extends YearbookSearchable> {
  parsed: ParsedYearbookQueryV12
  results: YearbookSearchResultV10<T>[]
  highlightedResults: YearbookHighlightedResultV12<T>[]
  groups: YearbookPeriodGroupV11<T>[]
  facets: YearbookFacetsV12
  total: number
}

export function parseYearbookQueryV12(raw: string): ParsedYearbookQueryV12 {
  const trimmed = raw.trim()
  const phrases: string[] = []
  const terms: string[] = []
  const excludedTerms: string[] = []
  const excludedTags: string[] = []
  const excludedAuthors: string[] = []
  const excludedLocations: string[] = []
  let tagFilter: string | null = null
  let authorFilter: string | null = null
  let locationFilter: string | null = null

  const tokenRegex = /"([^"]+)"|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = tokenRegex.exec(trimmed)) !== null) {
    if (match[1]) {
      phrases.push(match[1].trim())
      continue
    }
    const token = match[2]
    if (token.startsWith('-tag:') && token.length > 5) {
      excludedTags.push(token.slice(5))
    } else if (token.startsWith('-author:') && token.length > 8) {
      excludedAuthors.push(token.slice(8))
    } else if (token.startsWith('-location:') && token.length > 10) {
      excludedLocations.push(token.slice(10))
    } else if (token.startsWith('-') && token.length > 1) {
      excludedTerms.push(token.slice(1))
    } else if (token.startsWith('tag:') && token.length > 4) {
      tagFilter = token.slice(4)
    } else if (token.startsWith('author:') && token.length > 7) {
      authorFilter = token.slice(7)
    } else if (token.startsWith('location:') && token.length > 9) {
      locationFilter = token.slice(9)
    } else {
      terms.push(token)
    }
  }

  const effectiveQuery = [...phrases, ...terms].join(' ').trim()
  return {
    raw,
    terms,
    phrases,
    tagFilter,
    authorFilter,
    locationFilter,
    effectiveQuery,
    excludedTerms,
    excludedTags,
    excludedAuthors,
    excludedLocations,
  }
}

function toSortedFacetItems(counts: Map<string, number>): YearbookFacetItemV12[] {
  return [...counts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .map(([value, count]) => ({ value, count }))
}

export function computeYearbookFacetsV12<T extends YearbookSearchable>(
  results: YearbookSearchResultV10<T>[],
): YearbookFacetsV12 {
  const authors = new Map<string, number>()
  const locations = new Map<string, number>()
  const tags = new Map<string, number>()
  const periods = new Map<string, number>()

  for (const r of results) {
    const author = r.item.author?.trim()
    if (author) authors.set(author, (authors.get(author) ?? 0) + 1)

    const location = r.item.location?.trim()
    if (location) locations.set(location, (locations.get(location) ?? 0) + 1)

    for (const tag of r.item.tags ?? []) {
      const clean = tag.trim()
      if (clean) tags.set(clean, (tags.get(clean) ?? 0) + 1)
    }

    const period = r.item.date && r.item.date.length >= 7 ? r.item.date.slice(0, 7) : 'unknown'
    periods.set(period, (periods.get(period) ?? 0) + 1)
  }

  return {
    authors: toSortedFacetItems(authors),
    locations: toSortedFacetItems(locations),
    tags: toSortedFacetItems(tags),
    periods: toSortedFacetItems(periods),
  }
}

export function highlightYearbookSnippetV12(
  text: string,
  needles: string[],
  openTag = '[[',
  closeTag = ']]',
  maxLength = 120,
): string {
  const source = text.trim()
  if (!source) return ''
  const cleanNeedles = [...new Set(needles.map((n) => n.trim()).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  )

  let excerpt = source
  if (source.length > maxLength) {
    const lower = source.toLowerCase()
    let firstIdx = -1
    for (const needle of cleanNeedles) {
      const idx = lower.indexOf(needle.toLowerCase())
      if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
        firstIdx = idx
      }
    }
    const start = firstIdx > 20 ? Math.max(0, firstIdx - 20) : 0
    const end = Math.min(source.length, start + maxLength)
    excerpt = (start > 0 ? '...' : '') + source.slice(start, end) + (end < source.length ? '...' : '')
  }

  if (cleanNeedles.length === 0) return excerpt

  const escaped = cleanNeedles.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
  return excerpt.replace(regex, `${openTag}$1${closeTag}`)
}

export function searchYearbookEntriesV12<T extends YearbookSearchable>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV12 = {},
): YearbookSearchResponseV12<T> {
  const parsed = parseYearbookQueryV12(query)
  const v11Query = [
    ...parsed.phrases.map((p) => `"${p}"`),
    ...parsed.terms,
    ...(parsed.tagFilter ? [`tag:${parsed.tagFilter}`] : []),
    ...(parsed.authorFilter ? [`author:${parsed.authorFilter}`] : []),
    ...(parsed.locationFilter ? [`location:${parsed.locationFilter}`] : []),
  ].join(' ')

  const base = searchYearbookEntriesV11(items, v11Query, options)
  let results = base.results

  if (parsed.excludedTags.length > 0) {
    const excluded = new Set(parsed.excludedTags.map((t) => t.toLowerCase()))
    results = results.filter(
      (r) => !(r.item.tags ?? []).some((t) => excluded.has(t.toLowerCase())),
    )
  }

  if (parsed.excludedAuthors.length > 0) {
    const excluded = new Set(parsed.excludedAuthors.map((a) => a.toLowerCase()))
    results = results.filter((r) => !excluded.has((r.item.author ?? '').toLowerCase()))
  }

  if (parsed.excludedLocations.length > 0) {
    const excluded = new Set(parsed.excludedLocations.map((l) => l.toLowerCase()))
    results = results.filter((r) => !excluded.has((r.item.location ?? '').toLowerCase()))
  }

  if (parsed.excludedTerms.length > 0) {
    const excludedLower = parsed.excludedTerms.map((t) => t.toLowerCase())
    results = results.filter((r) => {
      const haystack = `${r.item.title ?? ''} ${r.item.content ?? ''} ${r.item.location ?? ''}`.toLowerCase()
      return excludedLower.every((term) => !haystack.includes(term))
    })
  }

  const openTag = options.highlightOpen ?? '[['
  const closeTag = options.highlightClose ?? ']]'
  const maxLength = options.snippetMaxLength ?? 120
  const needles = [...parsed.phrases, ...parsed.terms]

  const highlightedResults: YearbookHighlightedResultV12<T>[] = results.map((result) => ({
    result,
    snippet: highlightYearbookSnippetV12(
      result.item.content || result.item.title || '',
      needles,
      openTag,
      closeTag,
      maxLength,
    ),
  }))

  const groups = groupYearbookResultsByPeriodV11(results)
  const facets = computeYearbookFacetsV12(results)

  return {
    parsed,
    results,
    highlightedResults,
    groups,
    facets,
    total: results.length,
  }
}
