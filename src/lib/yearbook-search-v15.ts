import type { YearbookSearchable } from './yearbook.ts'
import type { YearbookSearchResultV10 } from './yearbook-search-v10.ts'
import {
  groupYearbookResultsByPeriodV11,
  type YearbookPeriodGroupV11,
} from './yearbook-search-v11.ts'
import {
  computeYearbookFacetsV12,
  highlightYearbookSnippetV12,
  type ParsedYearbookQueryV12,
  type YearbookFacetsV12,
  type YearbookHighlightedResultV12,
} from './yearbook-search-v12.ts'
import {
  searchYearbookEntriesV14,
  expandYearbookQueryTermsV14,
  type YearbookFacetFiltersV14,
  type YearbookFieldWeightsV14,
  type YearbookSearchHistoryItemV14,
  type YearbookSearchOptionsV14,
} from './yearbook-search-v14.ts'

export { expandYearbookQueryTermsV14 as expandYearbookQueryTermsV15 }

export interface YearbookDateRangeV15 {
  from?: string
  to?: string
}

export interface YearbookSearchOptionsV15 extends YearbookSearchOptionsV14 {
  excludeTerms?: string[]
  dateRange?: YearbookDateRangeV15
  recencyBoost?: number
}

export interface YearbookSearchResponseV15<T extends YearbookSearchable> {
  parsed: ParsedYearbookQueryV12
  expandedTerms: string[]
  results: YearbookSearchResultV10<T>[]
  highlightedResults: YearbookHighlightedResultV12<T>[]
  groups: YearbookPeriodGroupV11<T>[]
  facets: YearbookFacetsV12
  total: number
  usedFuzzyFallback: boolean
  didYouMean?: string
  excludedCount: number
  appliedFilters: {
    excludeTerms: string[]
    dateRange?: YearbookDateRangeV15
    facetFilters?: YearbookFacetFiltersV14
    fieldWeights?: YearbookFieldWeightsV14
  }
}

export interface YearbookSearchAnalyticsV15 {
  totalSearches: number
  uniqueQueries: number
  totalHits: number
  averageResultCount: number
  zeroResultQueries: string[]
  topQueries: Array<{ query: string; hitCount: number; lastSearchedAt: string }>
}

function matchesExcludeTerms<T extends YearbookSearchable>(
  item: T,
  excludeTerms: string[],
): boolean {
  if (excludeTerms.length === 0) return false
  const haystack = [
    item.title ?? '',
    item.content ?? '',
    item.location ?? '',
    item.author ?? '',
    ...(item.tags ?? []),
  ]
    .join(' ')
    .toLowerCase()

  return excludeTerms.some((term) => {
    const clean = term.trim().toLowerCase()
    return clean.length > 0 && haystack.includes(clean)
  })
}

function matchesDateRange<T extends YearbookSearchable>(
  item: T,
  dateRange?: YearbookDateRangeV15,
): boolean {
  if (!dateRange || (!dateRange.from && !dateRange.to)) return true
  const date = (item as { date?: string }).date?.trim()
  if (!date) return false
  if (dateRange.from && date < dateRange.from) return false
  if (dateRange.to && date > dateRange.to) return false
  return true
}

function computeRecencyBonus(
  dateStr: string | undefined,
  newestDate: string | undefined,
  boost: number,
): number {
  if (!dateStr || !newestDate || boost <= 0) return 0
  const t = Date.parse(dateStr)
  const maxT = Date.parse(newestDate)
  if (!Number.isFinite(t) || !Number.isFinite(maxT) || maxT <= 0) return 0
  const daysDiff = Math.max(0, (maxT - t) / (1000 * 60 * 60 * 24))
  // Decay over 365 days
  const factor = Math.max(0, 1 - daysDiff / 365)
  return Number((boost * factor).toFixed(3))
}

export function searchYearbookEntriesV15<
  T extends YearbookSearchable & { id: string | number },
>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV15 = {},
): YearbookSearchResponseV15<T> {
  const v14 = searchYearbookEntriesV14(items, query, options)
  const excludeTerms = (options.excludeTerms ?? [])
    .map((t) => t.trim())
    .filter(Boolean)

  let excludedCount = 0
  let results = v14.results.filter((r) => {
    if (matchesExcludeTerms(r.item, excludeTerms)) {
      excludedCount += 1
      return false
    }
    if (!matchesDateRange(r.item, options.dateRange)) {
      excludedCount += 1
      return false
    }
    return true
  })

  if (options.recencyBoost && options.recencyBoost > 0 && results.length > 0) {
    let newestDate: string | undefined
    for (const r of results) {
      const d = (r.item as { date?: string }).date
      if (d && (!newestDate || d > newestDate)) {
        newestDate = d
      }
    }
    results = results
      .map((r) => ({
        ...r,
        score:
          r.score +
          computeRecencyBonus(
            (r.item as { date?: string }).date,
            newestDate,
            options.recencyBoost!,
          ),
      }))
      .sort((a, b) => b.score - a.score)
  }

  const needles = [...v14.parsed.phrases, ...v14.expandedTerms]
  const highlightedResults = results.map((r) => ({
    result: r,
    snippet: highlightYearbookSnippetV12(r.item.content ?? '', needles),
  }))

  return {
    parsed: v14.parsed,
    expandedTerms: v14.expandedTerms,
    results,
    highlightedResults,
    groups: groupYearbookResultsByPeriodV11(results),
    facets: computeYearbookFacetsV12(results),
    total: results.length,
    usedFuzzyFallback: v14.usedFuzzyFallback,
    didYouMean: v14.didYouMean,
    excludedCount,
    appliedFilters: {
      excludeTerms,
      dateRange: options.dateRange,
      facetFilters: options.facetFilters,
      fieldWeights: options.fieldWeights,
    },
  }
}

export function buildYearbookSearchAnalyticsV15(
  history: ReadonlyArray<YearbookSearchHistoryItemV14>,
  topLimit = 5,
): YearbookSearchAnalyticsV15 {
  if (history.length === 0) {
    return {
      totalSearches: 0,
      uniqueQueries: 0,
      totalHits: 0,
      averageResultCount: 0,
      zeroResultQueries: [],
      topQueries: [],
    }
  }

  let totalHits = 0
  let totalResults = 0
  const zeroResultQueries: string[] = []

  for (const item of history) {
    totalHits += item.hitCount
    totalResults += item.resultCount
    if (item.resultCount === 0) {
      zeroResultQueries.push(item.query)
    }
  }

  const topQueries = [...history]
    .sort(
      (a, b) =>
        b.hitCount - a.hitCount ||
        b.lastSearchedAt.localeCompare(a.lastSearchedAt),
    )
    .slice(0, Math.max(0, topLimit))
    .map((item) => ({
      query: item.query,
      hitCount: item.hitCount,
      lastSearchedAt: item.lastSearchedAt,
    }))

  return {
    totalSearches: totalHits,
    uniqueQueries: history.length,
    totalHits,
    averageResultCount: Number((totalResults / history.length).toFixed(2)),
    zeroResultQueries,
    topQueries,
  }
}
