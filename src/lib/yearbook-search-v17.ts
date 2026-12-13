import type { YearbookSearchable } from './yearbook.ts'
import type { YearbookSearchResultV10 } from './yearbook-search-v10.ts'
import type { YearbookHighlightedResultV12 } from './yearbook-search-v12.ts'
import {
  buildYearbookSearchAnalyticsV16,
  computeTagCooccurrenceV16,
  expandYearbookQueryTermsV16,
  mergeAndSortSearchHistoryV16,
  searchYearbookEntriesV16,
  type YearbookSearchOptionsV16,
  type YearbookSearchResponseV16,
} from './yearbook-search-v16.ts'

export {
  buildYearbookSearchAnalyticsV16 as buildYearbookSearchAnalyticsV17,
  computeTagCooccurrenceV16 as computeTagCooccurrenceV17,
  expandYearbookQueryTermsV16 as expandYearbookQueryTermsV17,
  mergeAndSortSearchHistoryV16 as mergeAndSortSearchHistoryV17,
}

export interface YearbookDateRangeV17 {
  from?: string
  to?: string
}

export interface YearbookSearchOptionsV17 extends YearbookSearchOptionsV16 {
  tagsAny?: string[]
  tagsAll?: string[]
  locationFilter?: string
  dateRange?: YearbookDateRangeV17
  minPhotos?: number
  synonyms?: Record<string, string[]>
  fuzzyMatch?: boolean
  maxEditDistance?: number
  snippetMaxLength?: number
}

export interface YearbookFacetBucketV17 {
  value: string
  count: number
}

export interface YearbookSearchFacetsV17 {
  authors: YearbookFacetBucketV17[]
  locations: YearbookFacetBucketV17[]
  tags: YearbookFacetBucketV17[]
  years: YearbookFacetBucketV17[]
  withPhotosCount: number
}

export interface YearbookHighlightRangeV17 {
  start: number
  end: number
}

export interface YearbookHighlightedSnippetV17 {
  text: string
  matchedTerms: string[]
  ranges: YearbookHighlightRangeV17[]
}

export interface YearbookSearchResponseV17<T extends YearbookSearchable>
  extends Omit<YearbookSearchResponseV16<T>, 'facets'> {
  facets: YearbookSearchFacetsV17
  snippetsById: Record<string, YearbookHighlightedSnippetV17>
  expandedTerms: string[]
}

export interface YearbookSearchPresetV17 {
  id: string
  name: string
  query: string
  options: YearbookSearchOptionsV17
  createdAt: string
  updatedAt: string
}

function getEntryDate<T extends YearbookSearchable>(item: T): string {
  return ((item as { date?: string }).date ?? '').trim()
}

function getEntryLocation<T extends YearbookSearchable>(item: T): string {
  return ((item as { location?: string }).location ?? '').trim()
}

function getEntryPhotosCount<T extends YearbookSearchable>(item: T): number {
  const photos = (item as { photos?: unknown[] }).photos
  return Array.isArray(photos) ? photos.length : 0
}

function normalizeTerms(values?: ReadonlyArray<string>): string[] {
  if (!values) return []
  return values.map((v) => v.trim().toLowerCase()).filter(Boolean)
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m

  const prev = new Array<number>(n + 1)
  const curr = new Array<number>(n + 1)
  for (let j = 0; j <= n; j += 1) prev[j] = j

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j]
  }
  return prev[n]
}

export function expandYearbookQueryWithSynonymsV17(
  terms: ReadonlyArray<string>,
  synonyms: Record<string, string[]> = {},
  fuzzyCandidates: ReadonlyArray<string> = [],
  maxEditDistance = 1,
): string[] {
  const baseExpanded = expandYearbookQueryTermsV16([...terms], synonyms)
  const seen = new Set<string>(baseExpanded.map((t) => t.toLowerCase()))
  const result = [...baseExpanded]

  const cleanDist = Math.max(0, Math.floor(maxEditDistance))
  if (cleanDist > 0 && fuzzyCandidates.length > 0) {
    for (const term of baseExpanded) {
      const lowerTerm = term.toLowerCase()
      if (lowerTerm.length < 2) continue
      for (const candidate of fuzzyCandidates) {
        const cleanCand = candidate.trim()
        const lowerCand = cleanCand.toLowerCase()
        if (!lowerCand || seen.has(lowerCand)) continue
        if (Math.abs(lowerCand.length - lowerTerm.length) > cleanDist) continue
        if (levenshteinDistance(lowerTerm, lowerCand) <= cleanDist) {
          seen.add(lowerCand)
          result.push(cleanCand)
        }
      }
    }
  }

  return result
}

export function buildHighlightedSnippetV17(
  content: string,
  terms: ReadonlyArray<string>,
  maxLength = 120,
): YearbookHighlightedSnippetV17 {
  const cleanContent = content.trim()
  if (!cleanContent) {
    return { text: '', matchedTerms: [], ranges: [] }
  }

  const cleanTerms = [...new Set(terms.map((t) => t.trim()).filter(Boolean))]
  const lowerContent = cleanContent.toLowerCase()

  let firstMatchIdx = -1
  for (const term of cleanTerms) {
    const idx = lowerContent.indexOf(term.toLowerCase())
    if (idx !== -1 && (firstMatchIdx === -1 || idx < firstMatchIdx)) {
      firstMatchIdx = idx
    }
  }

  const effectiveMax = Math.max(20, Math.floor(maxLength))
  let start = 0
  let end = cleanContent.length

  if (cleanContent.length > effectiveMax) {
    if (firstMatchIdx === -1) {
      end = effectiveMax
    } else {
      const half = Math.floor(effectiveMax / 2)
      start = Math.max(0, firstMatchIdx - half)
      end = Math.min(cleanContent.length, start + effectiveMax)
      if (end - start < effectiveMax) {
        start = Math.max(0, end - effectiveMax)
      }
    }
  }

  const prefix = start > 0 ? '...' : ''
  const suffix = end < cleanContent.length ? '...' : ''
  const slice = cleanContent.slice(start, end)
  const text = `${prefix}${slice}${suffix}`

  const lowerSlice = slice.toLowerCase()
  const ranges: YearbookHighlightRangeV17[] = []
  const matchedSet = new Set<string>()

  for (const term of cleanTerms) {
    const lowerTerm = term.toLowerCase()
    let searchFrom = 0
    while (searchFrom < lowerSlice.length) {
      const idx = lowerSlice.indexOf(lowerTerm, searchFrom)
      if (idx === -1) break
      matchedSet.add(term)
      ranges.push({
        start: prefix.length + idx,
        end: prefix.length + idx + lowerTerm.length,
      })
      searchFrom = idx + lowerTerm.length
    }
  }

  ranges.sort((a, b) => a.start - b.start || a.end - b.end)

  return {
    text,
    matchedTerms: [...matchedSet],
    ranges,
  }
}

function toSortedBuckets(counts: Map<string, number>): YearbookFacetBucketV17[] {
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
}

export function computeSearchFacetsV17<T extends YearbookSearchable>(
  results: ReadonlyArray<YearbookSearchResultV10<T>>,
): YearbookSearchFacetsV17 {
  const authorCounts = new Map<string, number>()
  const locationCounts = new Map<string, number>()
  const tagCounts = new Map<string, number>()
  const yearCounts = new Map<string, number>()
  let withPhotosCount = 0

  for (const { item } of results) {
    const author = (item.author ?? '').trim()
    if (author) authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1)

    const location = getEntryLocation(item)
    if (location) {
      locationCounts.set(location, (locationCounts.get(location) ?? 0) + 1)
    }

    const date = getEntryDate(item)
    if (date.length >= 4) {
      const year = date.slice(0, 4)
      yearCounts.set(year, (yearCounts.get(year) ?? 0) + 1)
    }

    for (const rawTag of item.tags ?? []) {
      const tag = rawTag.trim()
      if (tag) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }

    if (getEntryPhotosCount(item) > 0) {
      withPhotosCount += 1
    }
  }

  return {
    authors: toSortedBuckets(authorCounts),
    locations: toSortedBuckets(locationCounts),
    tags: toSortedBuckets(tagCounts),
    years: toSortedBuckets(yearCounts),
    withPhotosCount,
  }
}

export function searchYearbookEntriesV17<
  T extends YearbookSearchable & { id: string | number },
>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV17 = {},
): YearbookSearchResponseV17<T> {
  const rawTerms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  const fuzzyCandidates: string[] = []
  if (options.fuzzyMatch) {
    for (const item of items) {
      if (item.title) fuzzyCandidates.push(item.title)
      const loc = getEntryLocation(item)
      if (loc) fuzzyCandidates.push(loc)
      for (const tag of item.tags ?? []) {
        if (tag.trim()) fuzzyCandidates.push(tag.trim())
      }
    }
  }

  const expandedTerms = expandYearbookQueryWithSynonymsV17(
    rawTerms,
    options.synonyms,
    fuzzyCandidates,
    options.maxEditDistance ?? 1,
  )

  const effectiveOptions: YearbookSearchOptionsV16 = {
    ...options,
  }

  const effectiveQuery =
    expandedTerms.length > rawTerms.length ? expandedTerms.join(' ') : query

  const v16 = searchYearbookEntriesV16(items, effectiveQuery, effectiveOptions)

  const tagsAny = normalizeTerms(options.tagsAny)
  const tagsAll = normalizeTerms(options.tagsAll)
  const locationFilter = options.locationFilter?.trim().toLowerCase() ?? ''
  const dateFrom = options.dateRange?.from?.trim() ?? ''
  const dateTo = options.dateRange?.to?.trim() ?? ''
  const minPhotos =
    options.minPhotos !== undefined ? Math.max(0, options.minPhotos) : 0

  let extraExcluded = 0
  const results = v16.results.filter((r) => {
    const entryTags = (r.item.tags ?? []).map((t) => t.trim().toLowerCase())

    if (tagsAny.length > 0 && !tagsAny.some((t) => entryTags.includes(t))) {
      extraExcluded += 1
      return false
    }

    if (tagsAll.length > 0 && !tagsAll.every((t) => entryTags.includes(t))) {
      extraExcluded += 1
      return false
    }

    if (locationFilter) {
      if (getEntryLocation(r.item).toLowerCase() !== locationFilter) {
        extraExcluded += 1
        return false
      }
    }

    if (dateFrom || dateTo) {
      const entryDate = getEntryDate(r.item)
      if (!entryDate) {
        extraExcluded += 1
        return false
      }
      if (dateFrom && entryDate < dateFrom) {
        extraExcluded += 1
        return false
      }
      if (dateTo && entryDate > dateTo) {
        extraExcluded += 1
        return false
      }
    }

    if (minPhotos > 0 && getEntryPhotosCount(r.item) < minPhotos) {
      extraExcluded += 1
      return false
    }

    return true
  })

  const resultIds = new Set(results.map((r) => r.item.id))
  const highlightById = new Map<string | number, YearbookHighlightedResultV12<T>>()
  for (const hr of v16.highlightedResults) {
    if (resultIds.has(hr.result.item.id)) {
      highlightById.set(hr.result.item.id, hr)
    }
  }
  const highlightedResults = results
    .map((r) => highlightById.get(r.item.id))
    .filter((hr): hr is YearbookHighlightedResultV12<T> => Boolean(hr))

  const total = results.length
  const offset = Math.max(0, Math.floor(options.offset ?? 0))
  const limit =
    options.limit !== undefined && options.limit >= 0
      ? Math.floor(options.limit)
      : total

  const paginatedResults = results.slice(offset, offset + limit)
  const paginatedHighlightedResults = highlightedResults.slice(
    offset,
    offset + limit,
  )

  const snippetsById: Record<string, YearbookHighlightedSnippetV17> = {}
  const snippetMaxLength = options.snippetMaxLength ?? 120
  for (const r of paginatedResults) {
    snippetsById[String(r.item.id)] = buildHighlightedSnippetV17(
      r.item.content ?? '',
      expandedTerms,
      snippetMaxLength,
    )
  }

  return {
    ...v16,
    results,
    highlightedResults,
    total,
    excludedCount: v16.excludedCount + extraExcluded,
    paginatedResults,
    paginatedHighlightedResults,
    pageInfo: {
      limit,
      offset,
      hasMore: offset + paginatedResults.length < total,
    },
    facets: computeSearchFacetsV17(results),
    snippetsById,
    expandedTerms,
  }
}

export function createSearchPresetV17(
  name: string,
  query: string,
  options: YearbookSearchOptionsV17 = {},
  nowIso = new Date().toISOString(),
): YearbookSearchPresetV17 {
  const cleanName = name.trim()
  const id = cleanName
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5-_]/g, '')
  return {
    id: id || `preset-${nowIso}`,
    name: cleanName,
    query: query.trim(),
    options: { ...options },
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}

export function applySearchPresetV17<
  T extends YearbookSearchable & { id: string | number },
>(
  entries: T[],
  preset: YearbookSearchPresetV17,
  overrideOptions: YearbookSearchOptionsV17 = {},
): YearbookSearchResponseV17<T> {
  return searchYearbookEntriesV17(entries, preset.query, {
    ...preset.options,
    ...overrideOptions,
  })
}

export function mergeSearchPresetsV17(
  presets: ReadonlyArray<YearbookSearchPresetV17>,
  maxItems = 20,
): YearbookSearchPresetV17[] {
  const byName = new Map<string, YearbookSearchPresetV17>()
  for (const preset of presets) {
    const cleanName = preset.name.trim()
    if (!cleanName) continue
    const key = cleanName.toLowerCase()
    const existing = byName.get(key)
    if (!existing || preset.updatedAt.localeCompare(existing.updatedAt) >= 0) {
      byName.set(key, {
        ...preset,
        name: cleanName,
      })
    }
  }

  return [...byName.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, Math.max(0, maxItems))
}
