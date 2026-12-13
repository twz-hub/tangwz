export {
  DEFAULT_YEARBOOK_SEARCH_PRESETS,
  buildYearbookSearchMonthSummary,
  buildYearbookSearchSnippet,
  buildYearbookSearchStats,
  extractYearbookSearchSuggestions,
  filterYearbookCandidates,
  highlightYearbookText,
  matchesYearbookQuery,
  parseYearbookSearchQuery,
  recordYearbookSearchHistory,
  removeYearbookSavedSearch,
  resolveSeasonFromMonth,
  scoreYearbookCandidate,
  searchYearbookCandidates,
  toggleYearbookSavedSearchPin,
  upsertYearbookSavedSearch,
  yearbookSeasonLabels,
  yearbookSourceLabels,
  type ParsedYearbookQuery,
  type YearbookHighlightSegment,
  type YearbookSavedSearch,
  type YearbookSearchMonthBucket,
  type YearbookSearchStats,
  type YearbookSearchable,
  type YearbookSeason,
  type YearbookSortMode,
  type YearbookSource,
} from './yearbook.ts'

export {
  extractYearbookActiveFilters,
  groupYearbookSearchResults,
  normalizeYearbookSearchQuery,
  removeYearbookFilterToken,
  suggestYearbookSearchRecovery,
  type YearbookActiveFilterChip,
  type YearbookFilterChipKind,
  type YearbookSearchRecoverySuggestion,
  type YearbookSearchResultGroup,
} from './yearbook-search-v5.ts'

export {
  buildYearbookContextualSnippet,
  rankYearbookSavedSearches,
  summarizeYearbookSearchAnalytics,
  validateYearbookSearchQuery,
  type YearbookQueryIssueCode,
  type YearbookQueryValidationIssue,
  type YearbookQueryValidationResult,
  type YearbookSearchAnalytics,
} from './yearbook-search-v6.ts'

export {
  buildYearbookHighlightedSnippet,
  computeYearbookFacetCounts,
  suggestYearbookAutocomplete,
  toggleYearbookFilterToken,
  type YearbookAutocompleteKind,
  type YearbookAutocompleteSuggestion,
  type YearbookFacetCounts,
  type YearbookHighlightedSnippet,
} from './yearbook-search-v7.ts'

export {
  DEFAULT_YEARBOOK_SYNONYMS,
  applyYearbookPreset,
  buildYearbookFacetDrilldown,
  buildYearbookResultPreview,
  buildYearbookSmartPresets,
  expandYearbookQueryTerms,
  isFuzzyYearbookMatch,
  type YearbookFacetDrilldown,
  type YearbookFacetOption,
  type YearbookResultPreview,
} from './yearbook-search-v8.ts'

export {
  DEFAULT_YEARBOOK_TAG_GROUPS,
  computeYearbookDateRangeFacets,
  createYearbookSavedSearchPreset,
  expandYearbookTagGroups,
  extractYearbookMultiFieldSnippets,
  filterYearbookByDateRange,
  findYearbookTagGroups,
  matchYearbookSavedPresets,
  type YearbookDateRangeFacet,
  type YearbookDateRangeFacets,
  type YearbookMultiFieldHighlights,
  type YearbookPresetMatch,
} from './yearbook-search-v9.ts'

import type { YearbookSearchable } from './yearbook.ts'

export type YearbookSearchField =
  | 'title'
  | 'tags'
  | 'location'
  | 'excerpt'
  | 'content'
  | 'author'
  | 'date'

export interface YearbookWeightedSearchOptions {
  fuzzy?: boolean
  weights?: Partial<Record<YearbookSearchField, number>>
  limit?: number
}

export interface YearbookWeightedSearchResult<T extends YearbookSearchable = YearbookSearchable> {
  item: T
  score: number
  matchedFields: YearbookSearchField[]
}

export interface YearbookFacetBucket {
  value: string
  count: number
}

export interface YearbookFacetSummary {
  years: YearbookFacetBucket[]
  tags: YearbookFacetBucket[]
  sources: YearbookFacetBucket[]
  authors: YearbookFacetBucket[]
}

export interface YearbookSnippetHighlightSegment {
  text: string
  matched: boolean
}

export interface YearbookSnippetHighlightResult {
  snippet: string
  segments: YearbookSnippetHighlightSegment[]
}

export interface YearbookQuerySuggestion {
  query: string
  kind: 'recent' | 'tag' | 'location'
  count: number
}

const DEFAULT_FIELD_WEIGHTS: Record<YearbookSearchField, number> = {
  title: 5,
  tags: 4,
  location: 3.5,
  excerpt: 2.5,
  content: 1.5,
  author: 2,
  date: 2,
}

function isSubsequenceMatch(haystack: string, needle: string): boolean {
  if (!needle) return true
  if (needle.length > haystack.length) return false
  let i = 0
  let j = 0
  while (i < haystack.length && j < needle.length) {
    if (haystack[i] === needle[j]) j += 1
    i += 1
  }
  return j === needle.length
}

export function searchYearbookWeighted<T extends YearbookSearchable>(
  items: readonly T[],
  rawQuery: string,
  options?: YearbookWeightedSearchOptions,
): YearbookWeightedSearchResult<T>[] {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  if (tokens.length === 0) {
    const all = items.map((item) => ({
      item,
      score: 0,
      matchedFields: [] as YearbookSearchField[],
    }))
    return options?.limit && options.limit > 0 ? all.slice(0, options.limit) : all
  }

  const weights: Record<YearbookSearchField, number> = {
    ...DEFAULT_FIELD_WEIGHTS,
    ...options?.weights,
  }
  const allowFuzzy = options?.fuzzy ?? true

  const results: YearbookWeightedSearchResult<T>[] = []
  for (const item of items) {
    const fieldValues: Record<YearbookSearchField, string> = {
      title: (item.title || '').toLowerCase(),
      tags: (item.tags || []).join(' ').toLowerCase(),
      location: (item.location || '').toLowerCase(),
      excerpt: (item.excerpt || '').toLowerCase(),
      content: (item.content || '').toLowerCase(),
      author: (item.author || '').toLowerCase(),
      date: (item.date || '').toLowerCase(),
    }

    let totalScore = 0
    const matchedFieldsSet = new Set<YearbookSearchField>()
    let allTokensMatched = true

    for (const token of tokens) {
      let tokenScore = 0
      for (const field of Object.keys(fieldValues) as YearbookSearchField[]) {
        const val = fieldValues[field]
        if (!val) continue
        if (val.includes(token)) {
          const exactBonus = val === token ? 1.5 : 1
          tokenScore += weights[field] * exactBonus
          matchedFieldsSet.add(field)
        } else if (allowFuzzy && token.length >= 2 && isSubsequenceMatch(val, token)) {
          tokenScore += weights[field] * 0.45
          matchedFieldsSet.add(field)
        }
      }
      if (tokenScore === 0) {
        allTokensMatched = false
        break
      }
      totalScore += tokenScore
    }

    if (allTokensMatched && totalScore > 0) {
      results.push({
        item,
        score: Math.round(totalScore * 100) / 100,
        matchedFields: [...matchedFieldsSet],
      })
    }
  }

  results.sort(
    (a, b) =>
      b.score - a.score
      || (b.item.date || '').localeCompare(a.item.date || '')
      || (a.item.key || '').localeCompare(b.item.key || ''),
  )

  return options?.limit && options.limit > 0 ? results.slice(0, options.limit) : results
}

function toSortedFacetBuckets(map: Map<string, number>): YearbookFacetBucket[] {
  return [...map.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'zh-CN'))
}

export function buildYearbookFacetSummary(items: readonly YearbookSearchable[]): YearbookFacetSummary {
  const years = new Map<string, number>()
  const tags = new Map<string, number>()
  const sources = new Map<string, number>()
  const authors = new Map<string, number>()

  for (const item of items) {
    const yearMatch = /^(\d{4})/.exec((item.date || '').trim())
    if (yearMatch?.[1]) {
      years.set(yearMatch[1], (years.get(yearMatch[1]) ?? 0) + 1)
    }

    for (const rawTag of item.tags || []) {
      const tag = rawTag.trim()
      if (tag) tags.set(tag, (tags.get(tag) ?? 0) + 1)
    }

    const source = (item.sourceLabel || '').trim()
    if (source) sources.set(source, (sources.get(source) ?? 0) + 1)

    const author = (item.author || '').trim()
    if (author) authors.set(author, (authors.get(author) ?? 0) + 1)
  }

  return {
    years: toSortedFacetBuckets(years),
    tags: toSortedFacetBuckets(tags),
    sources: toSortedFacetBuckets(sources),
    authors: toSortedFacetBuckets(authors),
  }
}

export function highlightYearbookSnippet(
  text: string,
  rawQuery: string,
  maxLength = 120,
): YearbookSnippetHighlightResult {
  const cleanText = (text || '').trim()
  if (!cleanText) return { snippet: '', segments: [] }

  const tokens = [...new Set(rawQuery.trim().split(/\s+/).filter(Boolean))]
  const safeMax = Math.max(20, maxLength)

  let startIdx = 0
  if (tokens.length > 0 && cleanText.length > safeMax) {
    const lowerText = cleanText.toLowerCase()
    let firstMatch = -1
    for (const token of tokens) {
      const idx = lowerText.indexOf(token.toLowerCase())
      if (idx !== -1 && (firstMatch === -1 || idx < firstMatch)) {
        firstMatch = idx
      }
    }
    if (firstMatch > 0) {
      startIdx = Math.max(0, firstMatch - Math.floor(safeMax / 3))
    }
  }

  let snippet = cleanText.slice(startIdx, startIdx + safeMax)
  if (startIdx > 0) snippet = `…${snippet}`
  if (startIdx + safeMax < cleanText.length) snippet = `${snippet}…`

  if (tokens.length === 0) {
    return { snippet, segments: [{ text: snippet, matched: false }] }
  }

  const escaped = tokens
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
  const parts = snippet.split(regex).filter((p) => p.length > 0)
  const tokenLowerSet = new Set(tokens.map((t) => t.toLowerCase()))

  const segments: YearbookSnippetHighlightSegment[] = parts.map((part) => ({
    text: part,
    matched: tokenLowerSet.has(part.toLowerCase()),
  }))

  return { snippet, segments }
}

export function suggestYearbookQueries(
  items: readonly YearbookSearchable[],
  recentQueries: readonly string[] = [],
  limit = 8,
): YearbookQuerySuggestion[] {
  const seen = new Set<string>()
  const suggestions: YearbookQuerySuggestion[] = []

  for (const raw of recentQueries) {
    const q = raw.trim()
    if (!q) continue
    const key = q.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    suggestions.push({ query: q, kind: 'recent', count: 1 })
  }

  const tagCounts = new Map<string, number>()
  const locationCounts = new Map<string, number>()
  for (const item of items) {
    for (const rawTag of item.tags || []) {
      const tag = rawTag.trim()
      if (tag) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
    const loc = (item.location || '').trim()
    if (loc) locationCounts.set(loc, (locationCounts.get(loc) ?? 0) + 1)
  }

  for (const { value, count } of toSortedFacetBuckets(tagCounts)) {
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    suggestions.push({ query: value, kind: 'tag', count })
  }

  for (const { value, count } of toSortedFacetBuckets(locationCounts)) {
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    suggestions.push({ query: value, kind: 'location', count })
  }

  return limit > 0 ? suggestions.slice(0, limit) : suggestions
}
