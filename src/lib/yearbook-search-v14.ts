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
  expandYearbookQueryTermsV13,
  searchYearbookEntriesV13,
  type YearbookFacetBoostsV13,
  type YearbookSearchOptionsV13,
} from './yearbook-search-v13.ts'

export interface YearbookFieldWeightsV14 {
  title?: number
  content?: number
  tags?: number
  location?: number
  author?: number
}

export interface YearbookFacetFiltersV14 {
  authors?: string[]
  locations?: string[]
  tags?: string[]
  hasPhotos?: boolean
}

export interface YearbookSearchOptionsV14 extends YearbookSearchOptionsV13 {
  fieldWeights?: YearbookFieldWeightsV14
  facetFilters?: YearbookFacetFiltersV14
}

export interface YearbookSearchResponseV14<T extends YearbookSearchable> {
  parsed: ParsedYearbookQueryV12
  expandedTerms: string[]
  results: YearbookSearchResultV10<T>[]
  highlightedResults: YearbookHighlightedResultV12<T>[]
  groups: YearbookPeriodGroupV11<T>[]
  facets: YearbookFacetsV12
  total: number
  usedFuzzyFallback: boolean
  didYouMean?: string
}

export interface YearbookSavedSearchV14 {
  id: string
  name: string
  query: string
  options?: YearbookSearchOptionsV14
  pinned?: boolean
  updatedAt: string
}

export interface YearbookSearchHistoryItemV14 {
  query: string
  resultCount: number
  hitCount: number
  lastSearchedAt: string
}

export interface YearbookQuerySuggestionV14 {
  value: string
  kind: 'history' | 'title' | 'tag' | 'location' | 'author'
  score: number
}

export { expandYearbookQueryTermsV13 as expandYearbookQueryTermsV14 }

function levenshteinDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m

  const prev = new Array<number>(n + 1)
  const curr = new Array<number>(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j

  for (let i = 1; i <= m; i++) {
    curr[0] = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]
  }
  return prev[n]
}

function computeFieldWeightBonus<T extends YearbookSearchable>(
  item: T,
  needles: string[],
  weights?: YearbookFieldWeightsV14,
): number {
  if (!weights || needles.length === 0) return 0
  let bonus = 0
  const lowerNeedles = needles.map((n) => n.trim().toLowerCase()).filter(Boolean)
  if (lowerNeedles.length === 0) return 0

  const title = (item.title ?? '').toLowerCase()
  const content = (item.content ?? '').toLowerCase()
  const location = (item.location ?? '').toLowerCase()
  const author = (item.author ?? '').toLowerCase()
  const tags = (item.tags ?? []).map((t) => t.toLowerCase())

  for (const needle of lowerNeedles) {
    if (weights.title && title.includes(needle)) bonus += weights.title
    if (weights.content && content.includes(needle)) bonus += weights.content
    if (weights.location && location.includes(needle)) bonus += weights.location
    if (weights.author && author.includes(needle)) bonus += weights.author
    if (weights.tags && tags.some((t) => t.includes(needle))) bonus += weights.tags
  }
  return bonus
}

function matchesFacetFilters<T extends YearbookSearchable>(
  item: T,
  filters?: YearbookFacetFiltersV14,
): boolean {
  if (!filters) return true
  if (filters.authors && filters.authors.length > 0) {
    const author = (item.author ?? '').toLowerCase()
    if (!filters.authors.some((a) => a.toLowerCase() === author)) return false
  }
  if (filters.locations && filters.locations.length > 0) {
    const location = (item.location ?? '').toLowerCase()
    if (!filters.locations.some((l) => l.toLowerCase() === location)) return false
  }
  if (filters.tags && filters.tags.length > 0) {
    const itemTags = new Set((item.tags ?? []).map((t) => t.toLowerCase()))
    if (!filters.tags.some((t) => itemTags.has(t.toLowerCase()))) return false
  }
  if (filters.hasPhotos !== undefined) {
    const photos = (item as { photos?: unknown[] }).photos
    const has = Array.isArray(photos) && photos.length > 0
    if (has !== filters.hasPhotos) return false
  }
  return true
}

function findDidYouMean<T extends YearbookSearchable>(
  items: T[],
  terms: string[],
): string | undefined {
  if (terms.length === 0) return undefined
  const vocab = new Set<string>()
  for (const item of items) {
    if (item.title) vocab.add(item.title.trim())
    if (item.location) vocab.add(item.location.trim())
    if (item.author) vocab.add(item.author.trim())
    for (const tag of item.tags ?? []) {
      if (tag.trim()) vocab.add(tag.trim())
    }
  }

  let bestWord: string | undefined
  let bestDist = Infinity
  for (const term of terms) {
    const clean = term.trim().toLowerCase()
    if (!clean) continue
    const maxAllowed = clean.length >= 5 ? 2 : 1
    for (const candidate of vocab) {
      const lowerCand = candidate.toLowerCase()
      if (lowerCand === clean) continue
      const dist = levenshteinDistance(clean, lowerCand)
      if (dist <= maxAllowed && dist < bestDist) {
        bestDist = dist
        bestWord = candidate
      }
    }
  }
  return bestWord
}

export function searchYearbookEntriesV14<T extends YearbookSearchable & { id: string | number }>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV14 = {},
): YearbookSearchResponseV14<T> {
  const v13 = searchYearbookEntriesV13(items, query, options)
  let results = v13.results

  if (options.facetFilters) {
    results = results.filter((r) => matchesFacetFilters(r.item, options.facetFilters))
  }

  const needles = [...v13.parsed.phrases, ...v13.expandedTerms]
  if (options.fieldWeights) {
    results = results
      .map((r) => ({
        ...r,
        score: r.score + computeFieldWeightBonus(r.item, needles, options.fieldWeights),
      }))
      .sort((a, b) => b.score - a.score)
  }

  const openTag = options.highlightOpen ?? '[['
  const closeTag = options.highlightClose ?? ']]'
  const maxLength = options.snippetMaxLength ?? 120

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

  const didYouMean =
    results.length === 0 || v13.usedFuzzyFallback
      ? findDidYouMean(items, v13.expandedTerms)
      : undefined

  return {
    parsed: v13.parsed,
    expandedTerms: v13.expandedTerms,
    results,
    highlightedResults,
    groups,
    facets,
    total: results.length,
    usedFuzzyFallback: v13.usedFuzzyFallback,
    ...(didYouMean ? { didYouMean } : {}),
  }
}

export function suggestYearbookQueriesV14<T extends YearbookSearchable>(
  items: T[],
  prefix: string,
  recentQueries: string[] = [],
  limit = 8,
): YearbookQuerySuggestionV14[] {
  const cleanPrefix = prefix.trim().toLowerCase()
  const candidates = new Map<string, YearbookQuerySuggestionV14>()

  const addCandidate = (
    value: string,
    kind: YearbookQuerySuggestionV14['kind'],
    baseScore: number,
  ) => {
    const trimmed = value.trim()
    if (!trimmed) return
    const lower = trimmed.toLowerCase()
    if (cleanPrefix && !lower.includes(cleanPrefix)) return

    const prefixBonus = cleanPrefix && lower.startsWith(cleanPrefix) ? 20 : 0
    const score = baseScore + prefixBonus
    const existing = candidates.get(lower)
    if (!existing || score > existing.score) {
      candidates.set(lower, { value: trimmed, kind, score })
    }
  }

  for (const q of recentQueries) {
    addCandidate(q, 'history', 100)
  }
  for (const item of items) {
    if (item.title) addCandidate(item.title, 'title', 60)
    if (item.location) addCandidate(`location:${item.location}`, 'location', 40)
    if (item.author) addCandidate(`author:${item.author}`, 'author', 35)
    for (const tag of item.tags ?? []) {
      addCandidate(`tag:${tag}`, 'tag', 45)
    }
  }

  return [...candidates.values()]
    .sort((a, b) => b.score - a.score || a.value.localeCompare(b.value))
    .slice(0, Math.max(0, limit))
}

export function recordYearbookSearchHistoryV14(
  history: YearbookSearchHistoryItemV14[],
  query: string,
  resultCount: number,
  maxItems = 20,
): YearbookSearchHistoryItemV14[] {
  const clean = query.trim()
  if (!clean) return [...history]

  const lower = clean.toLowerCase()
  const existing = history.find((h) => h.query.trim().toLowerCase() === lower)
  const updated: YearbookSearchHistoryItemV14 = {
    query: clean,
    resultCount,
    hitCount: (existing?.hitCount ?? 0) + 1,
    lastSearchedAt: new Date().toISOString(),
  }

  const rest = history.filter((h) => h.query.trim().toLowerCase() !== lower)
  return [updated, ...rest].slice(0, Math.max(1, maxItems))
}

export function createSavedYearbookSearchV14(
  id: string,
  name: string,
  query: string,
  options?: YearbookSearchOptionsV14,
  pinned = false,
): YearbookSavedSearchV14 {
  return {
    id: id.trim(),
    name: name.trim(),
    query,
    options,
    pinned,
    updatedAt: new Date().toISOString(),
  }
}

export function runSavedYearbookSearchV14<T extends YearbookSearchable & { id: string | number }>(
  items: T[],
  saved: YearbookSavedSearchV14,
  overrideOptions: YearbookSearchOptionsV14 = {},
): YearbookSearchResponseV14<T> {
  return searchYearbookEntriesV14(items, saved.query, {
    ...saved.options,
    ...overrideOptions,
  })
}

export type { YearbookFacetBoostsV13 as YearbookFacetBoostsV14 }
