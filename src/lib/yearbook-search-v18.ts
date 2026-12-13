import type { YearbookSearchable } from './yearbook.ts'
import type { YearbookSearchResultV10 } from './yearbook-search-v10.ts'
import type { YearbookHighlightedResultV12 } from './yearbook-search-v12.ts'
import {
  buildHighlightedSnippetV17,
  buildYearbookSearchAnalyticsV17,
  computeTagCooccurrenceV17,
  createSearchPresetV17,
  expandYearbookQueryTermsV17,
  expandYearbookQueryWithSynonymsV17,
  mergeAndSortSearchHistoryV17,
  mergeSearchPresetsV17,
  searchYearbookEntriesV17,
  type YearbookHighlightedSnippetV17,
  type YearbookSearchFacetsV17,
  type YearbookSearchOptionsV17,
  type YearbookSearchPresetV17,
  type YearbookSearchResponseV17,
} from './yearbook-search-v17.ts'

export {
  buildHighlightedSnippetV17 as buildHighlightedSnippetV18,
  buildYearbookSearchAnalyticsV17 as buildYearbookSearchAnalyticsV18,
  computeTagCooccurrenceV17 as computeTagCooccurrenceV18,
  createSearchPresetV17 as createSearchPresetV18,
  expandYearbookQueryTermsV17 as expandYearbookQueryTermsV18,
  expandYearbookQueryWithSynonymsV17 as expandYearbookQueryWithSynonymsV18,
  mergeAndSortSearchHistoryV17 as mergeAndSortSearchHistoryV18,
  mergeSearchPresetsV17 as mergeSearchPresetsV18,
}

export type YearbookGroupByV18 = 'year' | 'location' | 'author'

export interface YearbookSearchOptionsV18 extends YearbookSearchOptionsV17 {
  excludeTags?: string[]
  excludeAuthors?: string[]
  excludeLocations?: string[]
  boostRecentDays?: number
  boostWithPhotos?: number
  referenceDate?: string
  groupBy?: YearbookGroupByV18
  suggestWhenZeroResults?: boolean
  maxSuggestions?: number
  suggestionMaxDistance?: number
}

export interface YearbookSearchGroupV18<T extends YearbookSearchable> {
  key: string
  count: number
  items: YearbookSearchResultV10<T>[]
}

export interface YearbookSearchResponseV18<T extends YearbookSearchable>
  extends YearbookSearchResponseV17<T> {
  didYouMeanSuggestions: string[]
  groupedResults: YearbookSearchGroupV18<T>[]
  appliedBoosts: {
    recentDays: number
    withPhotos: number
  }
}

export interface YearbookSearchPresetV18
  extends Omit<YearbookSearchPresetV17, 'options'> {
  options: YearbookSearchOptionsV18
}

function normalizeTerms(values?: ReadonlyArray<string>): string[] {
  if (!values) return []
  return values.map((v) => v.trim().toLowerCase()).filter(Boolean)
}

function getEntryDate<T extends YearbookSearchable>(item: T): string {
  return ((item as { date?: string }).date ?? '').trim()
}

function getEntryLocation<T extends YearbookSearchable>(item: T): string {
  return ((item as { location?: string }).location ?? '').trim()
}

function getEntryAuthor<T extends YearbookSearchable>(item: T): string {
  return ((item as { author?: string }).author ?? '').trim()
}

function getEntryPhotosCount<T extends YearbookSearchable>(item: T): number {
  const photos = (item as { photos?: unknown[] }).photos
  return Array.isArray(photos) ? photos.length : 0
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
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      )
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j]
  }
  return prev[n]
}

function computeFacetsV18<T extends YearbookSearchable>(
  results: ReadonlyArray<YearbookSearchResultV10<T>>,
): YearbookSearchFacetsV17 {
  const authorCounts = new Map<string, number>()
  const locationCounts = new Map<string, number>()
  const tagCounts = new Map<string, number>()
  const yearCounts = new Map<string, number>()
  let withPhotosCount = 0

  for (const r of results) {
    const author = getEntryAuthor(r.item)
    if (author) {
      authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1)
    }

    const location = getEntryLocation(r.item)
    if (location) {
      locationCounts.set(location, (locationCounts.get(location) ?? 0) + 1)
    }

    const date = getEntryDate(r.item)
    if (date.length >= 4) {
      const year = date.slice(0, 4)
      yearCounts.set(year, (yearCounts.get(year) ?? 0) + 1)
    }

    for (const tag of r.item.tags ?? []) {
      const clean = tag.trim()
      if (clean) {
        tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1)
      }
    }

    if (getEntryPhotosCount(r.item) > 0) {
      withPhotosCount += 1
    }
  }

  const toBuckets = (map: Map<string, number>) =>
    [...map.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))

  return {
    authors: toBuckets(authorCounts),
    locations: toBuckets(locationCounts),
    tags: toBuckets(tagCounts),
    years: toBuckets(yearCounts),
    withPhotosCount,
  }
}

export function buildDidYouMeanSuggestionsV18<T extends YearbookSearchable>(
  entries: ReadonlyArray<T>,
  query: string,
  maxSuggestions = 3,
  maxDistance = 2,
): string[] {
  const cleanQuery = query.trim().toLowerCase()
  if (!cleanQuery || maxSuggestions <= 0) return []

  const vocab = new Set<string>()
  for (const entry of entries) {
    for (const tag of entry.tags ?? []) {
      const t = tag.trim()
      if (t) vocab.add(t)
    }
    const loc = getEntryLocation(entry)
    if (loc) vocab.add(loc)
    const author = getEntryAuthor(entry)
    if (author) vocab.add(author)
    for (const word of (entry.title ?? '').split(/[\s,，。!?！？、]+/)) {
      const w = word.trim()
      if (w.length >= 2) vocab.add(w)
    }
  }

  const scored: Array<{ term: string; dist: number }> = []
  for (const term of vocab) {
    const lower = term.toLowerCase()
    if (lower === cleanQuery) continue
    const dist = levenshteinDistance(cleanQuery, lower)
    if (dist > 0 && dist <= maxDistance) {
      scored.push({ term, dist })
    }
  }

  scored.sort((a, b) => a.dist - b.dist || a.term.localeCompare(b.term))
  return scored.slice(0, maxSuggestions).map((s) => s.term)
}

export function groupSearchResultsV18<T extends YearbookSearchable>(
  results: ReadonlyArray<YearbookSearchResultV10<T>>,
  groupBy: YearbookGroupByV18,
): YearbookSearchGroupV18<T>[] {
  const groups = new Map<string, YearbookSearchResultV10<T>[]>()

  for (const r of results) {
    let key = '未知'
    if (groupBy === 'year') {
      const date = getEntryDate(r.item)
      key = date.length >= 4 ? date.slice(0, 4) : '未知'
    } else if (groupBy === 'location') {
      key = getEntryLocation(r.item) || '未知'
    } else if (groupBy === 'author') {
      key = getEntryAuthor(r.item) || '未知'
    }

    const list = groups.get(key)
    if (list) {
      list.push(r)
    } else {
      groups.set(key, [r])
    }
  }

  return [...groups.entries()]
    .map(([key, items]) => ({ key, count: items.length, items }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

function daysBetweenIso(dateA: string, dateB: string): number | null {
  const msA = Date.parse(dateA)
  const msB = Date.parse(dateB)
  if (Number.isNaN(msA) || Number.isNaN(msB)) return null
  return Math.abs(msB - msA) / 86_400_000
}

export function searchYearbookEntriesV18<
  T extends YearbookSearchable & { id: string | number },
>(
  entries: T[],
  query: string,
  options: YearbookSearchOptionsV18 = {},
): YearbookSearchResponseV18<T> {
  const excludeTags = new Set(normalizeTerms(options.excludeTags))
  const excludeAuthors = new Set(normalizeTerms(options.excludeAuthors))
  const excludeLocations = new Set(normalizeTerms(options.excludeLocations))
  const boostRecentDays = Math.max(0, options.boostRecentDays ?? 0)
  const boostWithPhotos = Math.max(0, options.boostWithPhotos ?? 0)
  const referenceDate =
    options.referenceDate ?? new Date().toISOString().slice(0, 10)

  const v17 = searchYearbookEntriesV17(entries, query, {
    ...options,
    offset: 0,
    limit: undefined,
  })

  let extraExcluded = 0
  let filtered = v17.results.filter((r) => {
    if (excludeTags.size > 0) {
      const entryTags = normalizeTerms(r.item.tags)
      if (entryTags.some((t) => excludeTags.has(t))) {
        extraExcluded += 1
        return false
      }
    }

    if (excludeAuthors.size > 0) {
      const author = getEntryAuthor(r.item).toLowerCase()
      if (author && excludeAuthors.has(author)) {
        extraExcluded += 1
        return false
      }
    }

    if (excludeLocations.size > 0) {
      const location = getEntryLocation(r.item).toLowerCase()
      if (location && excludeLocations.has(location)) {
        extraExcluded += 1
        return false
      }
    }

    return true
  })

  if (boostRecentDays > 0 || boostWithPhotos > 0) {
    filtered = filtered
      .map((r) => {
        let bonus = 0
        if (boostRecentDays > 0) {
          const entryDate = getEntryDate(r.item)
          const diff = entryDate ? daysBetweenIso(entryDate, referenceDate) : null
          if (diff !== null && diff <= boostRecentDays) {
            const freshness = 1 - diff / (boostRecentDays + 1)
            bonus += Math.round(freshness * 10 * 100) / 100
          }
        }
        if (boostWithPhotos > 0 && getEntryPhotosCount(r.item) > 0) {
          bonus += boostWithPhotos
        }
        return bonus > 0 ? { ...r, score: r.score + bonus } : r
      })
      .sort((a, b) => b.score - a.score)
  }

  const resultIds = new Set(filtered.map((r) => r.item.id))
  const highlightById = new Map<string | number, YearbookHighlightedResultV12<T>>()
  for (const hr of v17.highlightedResults) {
    if (resultIds.has(hr.result.item.id)) {
      highlightById.set(hr.result.item.id, hr)
    }
  }
  const highlightedResults = filtered
    .map((r) => highlightById.get(r.item.id))
    .filter((hr): hr is YearbookHighlightedResultV12<T> => Boolean(hr))

  const total = filtered.length
  const offset = Math.max(0, Math.floor(options.offset ?? 0))
  const limit =
    options.limit !== undefined && options.limit >= 0
      ? Math.floor(options.limit)
      : total

  const paginatedResults = filtered.slice(offset, offset + limit)
  const paginatedHighlightedResults = highlightedResults.slice(
    offset,
    offset + limit,
  )

  const snippetsById: Record<string, YearbookHighlightedSnippetV17> = {}
  const snippetMaxLength = options.snippetMaxLength ?? 120
  for (const r of paginatedResults) {
    snippetsById[String(r.item.id)] = buildHighlightedSnippetV17(
      r.item.content ?? '',
      v17.expandedTerms,
      snippetMaxLength,
    )
  }

  const shouldSuggest =
    (options.suggestWhenZeroResults ?? true) &&
    total === 0 &&
    query.trim().length > 0
  const didYouMeanSuggestions = shouldSuggest
    ? buildDidYouMeanSuggestionsV18(
        entries,
        query,
        options.maxSuggestions ?? 3,
        options.suggestionMaxDistance ?? 2,
      )
    : []

  const groupedResults = options.groupBy
    ? groupSearchResultsV18(filtered, options.groupBy)
    : []

  return {
    ...v17,
    results: filtered,
    highlightedResults,
    total,
    excludedCount: v17.excludedCount + extraExcluded,
    paginatedResults,
    paginatedHighlightedResults,
    pageInfo: {
      limit,
      offset,
      hasMore: offset + paginatedResults.length < total,
    },
    facets: computeFacetsV18(filtered),
    snippetsById,
    didYouMeanSuggestions,
    groupedResults,
    appliedBoosts: {
      recentDays: boostRecentDays,
      withPhotos: boostWithPhotos,
    },
  }
}

export function applySearchPresetV18<
  T extends YearbookSearchable & { id: string | number },
>(
  entries: T[],
  preset: YearbookSearchPresetV18,
  overrideOptions: YearbookSearchOptionsV18 = {},
): YearbookSearchResponseV18<T> {
  return searchYearbookEntriesV18(entries, preset.query, {
    ...preset.options,
    ...overrideOptions,
  })
}

export function serializeSearchPresetsV18(
  presets: ReadonlyArray<YearbookSearchPresetV18>,
): string {
  return JSON.stringify(presets)
}

export function deserializeSearchPresetsV18(
  raw: string,
): YearbookSearchPresetV18[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is YearbookSearchPresetV18 =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { id?: unknown }).id === 'string' &&
        typeof (item as { name?: unknown }).name === 'string' &&
        typeof (item as { query?: unknown }).query === 'string',
    )
  } catch {
    return []
  }
}
