import type { YearbookSearchable } from './yearbook.ts'
import type { YearbookSearchResultV10 } from './yearbook-search-v10.ts'
import type { YearbookHighlightedResultV12 } from './yearbook-search-v12.ts'
import type { YearbookSearchHistoryItemV14 } from './yearbook-search-v14.ts'
import {
  buildYearbookSearchAnalyticsV15,
  expandYearbookQueryTermsV15,
  searchYearbookEntriesV15,
  type YearbookSearchOptionsV15,
  type YearbookSearchResponseV15,
} from './yearbook-search-v15.ts'

export {
  buildYearbookSearchAnalyticsV15 as buildYearbookSearchAnalyticsV16,
  expandYearbookQueryTermsV15 as expandYearbookQueryTermsV16,
}

export type YearbookSortOrderV16 = 'relevance' | 'date-desc' | 'date-asc'

export interface YearbookSearchOptionsV16 extends YearbookSearchOptionsV15 {
  sortBy?: YearbookSortOrderV16
  hasPhotosOnly?: boolean
  authorFilter?: string
  limit?: number
  offset?: number
}

export interface YearbookPageInfoV16 {
  limit: number
  offset: number
  hasMore: boolean
}

export interface YearbookSearchResponseV16<T extends YearbookSearchable>
  extends YearbookSearchResponseV15<T> {
  sortBy: YearbookSortOrderV16
  paginatedResults: YearbookSearchResultV10<T>[]
  paginatedHighlightedResults: YearbookHighlightedResultV12<T>[]
  pageInfo: YearbookPageInfoV16
}

export interface YearbookTagCooccurrenceV16 {
  tag: string
  count: number
}

function getEntryDate<T extends YearbookSearchable>(item: T): string {
  return ((item as { date?: string }).date ?? '').trim()
}

function hasPhotos<T extends YearbookSearchable>(item: T): boolean {
  const photos = (item as { photos?: unknown[] }).photos
  return Array.isArray(photos) && photos.length > 0
}

export function searchYearbookEntriesV16<
  T extends YearbookSearchable & { id: string | number },
>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV16 = {},
): YearbookSearchResponseV16<T> {
  const v15 = searchYearbookEntriesV15(items, query, options)
  const sortBy: YearbookSortOrderV16 = options.sortBy ?? 'relevance'
  const authorFilter = options.authorFilter?.trim().toLowerCase() ?? ''

  let extraExcluded = 0
  let results = v15.results.filter((r) => {
    if (options.hasPhotosOnly && !hasPhotos(r.item)) {
      extraExcluded += 1
      return false
    }
    if (authorFilter) {
      const author = (r.item.author ?? '').trim().toLowerCase()
      if (author !== authorFilter) {
        extraExcluded += 1
        return false
      }
    }
    return true
  })

  if (sortBy === 'date-desc') {
    results = [...results].sort((a, b) => {
      const cmp = getEntryDate(b.item).localeCompare(getEntryDate(a.item))
      return cmp !== 0 ? cmp : b.score - a.score
    })
  } else if (sortBy === 'date-asc') {
    results = [...results].sort((a, b) => {
      const cmp = getEntryDate(a.item).localeCompare(getEntryDate(b.item))
      return cmp !== 0 ? cmp : b.score - a.score
    })
  }

  const resultIds = new Set(results.map((r) => r.item.id))
  const highlightById = new Map<string | number, YearbookHighlightedResultV12<T>>()
  for (const hr of v15.highlightedResults) {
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

  return {
    ...v15,
    results,
    highlightedResults,
    total,
    excludedCount: v15.excludedCount + extraExcluded,
    sortBy,
    paginatedResults,
    paginatedHighlightedResults,
    pageInfo: {
      limit,
      offset,
      hasMore: offset + paginatedResults.length < total,
    },
  }
}

export function mergeAndSortSearchHistoryV16(
  history: ReadonlyArray<YearbookSearchHistoryItemV14>,
  maxItems = 20,
): YearbookSearchHistoryItemV14[] {
  const byKey = new Map<string, YearbookSearchHistoryItemV14>()

  for (const item of history) {
    const cleanQuery = item.query.trim()
    if (!cleanQuery) continue
    const key = cleanQuery.toLowerCase()
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, {
        query: cleanQuery,
        resultCount: item.resultCount,
        hitCount: item.hitCount,
        lastSearchedAt: item.lastSearchedAt,
      })
    } else {
      const isNewer =
        item.lastSearchedAt.localeCompare(existing.lastSearchedAt) >= 0
      byKey.set(key, {
        query: isNewer ? cleanQuery : existing.query,
        resultCount: isNewer ? item.resultCount : existing.resultCount,
        hitCount: existing.hitCount + item.hitCount,
        lastSearchedAt: isNewer ? item.lastSearchedAt : existing.lastSearchedAt,
      })
    }
  }

  return [...byKey.values()]
    .sort(
      (a, b) =>
        b.hitCount - a.hitCount ||
        b.lastSearchedAt.localeCompare(a.lastSearchedAt),
    )
    .slice(0, Math.max(0, maxItems))
}

export function computeTagCooccurrenceV16<T extends YearbookSearchable>(
  entries: ReadonlyArray<T>,
  targetTag: string,
  limit = 5,
): YearbookTagCooccurrenceV16[] {
  const cleanTarget = targetTag.trim().toLowerCase()
  if (!cleanTarget) return []

  const counts = new Map<string, number>()
  for (const entry of entries) {
    const tags = (entry.tags ?? []).map((t) => t.trim()).filter(Boolean)
    const hasTarget = tags.some((t) => t.toLowerCase() === cleanTarget)
    if (!hasTarget) continue

    for (const tag of tags) {
      if (tag.toLowerCase() === cleanTarget) continue
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }

  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, Math.max(0, limit))
}
