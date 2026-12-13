import type { YearbookSearchable } from './yearbook.ts'
import type { YearbookSearchResultV10 } from './yearbook-search-v10.ts'
import {
  groupYearbookResultsByPeriodV11,
  type YearbookPeriodGroupV11,
} from './yearbook-search-v11.ts'
import {
  computeYearbookFacetsV12,
  highlightYearbookSnippetV12,
  parseYearbookQueryV12,
  searchYearbookEntriesV12,
  type ParsedYearbookQueryV12,
  type YearbookFacetsV12,
  type YearbookHighlightedResultV12,
  type YearbookSearchOptionsV12,
} from './yearbook-search-v12.ts'

export interface YearbookFacetBoostsV13 {
  authors?: Record<string, number>
  locations?: Record<string, number>
  tags?: Record<string, number>
}

export interface YearbookSearchOptionsV13 extends YearbookSearchOptionsV12 {
  aliases?: Record<string, string[]>
  facetBoosts?: YearbookFacetBoostsV13
  fuzzy?: boolean
}

export interface YearbookSearchResponseV13<T extends YearbookSearchable> {
  parsed: ParsedYearbookQueryV12
  expandedTerms: string[]
  results: YearbookSearchResultV10<T>[]
  highlightedResults: YearbookHighlightedResultV12<T>[]
  groups: YearbookPeriodGroupV11<T>[]
  facets: YearbookFacetsV12
  total: number
  usedFuzzyFallback: boolean
}

export interface YearbookSavedSearchV13 {
  id: string
  name: string
  query: string
  options?: YearbookSearchOptionsV13
  pinned?: boolean
  updatedAt: string
}

export function expandYearbookQueryTermsV13(
  terms: string[],
  aliases: Record<string, string[]> = {},
): string[] {
  const expanded = new Set<string>()
  const normalizedAliases = new Map<string, string[]>()
  for (const [key, values] of Object.entries(aliases)) {
    normalizedAliases.set(key.trim().toLowerCase(), values)
  }

  for (const term of terms) {
    const clean = term.trim()
    if (!clean) continue
    expanded.add(clean)
    const mapped = normalizedAliases.get(clean.toLowerCase())
    if (mapped) {
      for (const alias of mapped) {
        const cleanAlias = alias.trim()
        if (cleanAlias) expanded.add(cleanAlias)
      }
    }
  }
  return [...expanded]
}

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

function isFuzzyTokenMatch(term: string, text: string): boolean {
  const cleanTerm = term.trim().toLowerCase()
  const cleanText = text.trim().toLowerCase()
  if (!cleanTerm || !cleanText) return false
  if (cleanText.includes(cleanTerm)) return true

  const maxDist = cleanTerm.length >= 5 ? 2 : 1
  const words = cleanText.split(/[\s,，。！？、;；:：]+/).filter(Boolean)
  for (const word of words) {
    if (Math.abs(word.length - cleanTerm.length) <= maxDist) {
      if (levenshteinDistance(cleanTerm, word) <= maxDist) return true
    }
  }
  return false
}

function computeFacetBoostScore<T extends YearbookSearchable>(
  item: T,
  boosts?: YearbookFacetBoostsV13,
): number {
  if (!boosts) return 0
  let bonus = 0
  if (boosts.authors && item.author) {
    bonus += boosts.authors[item.author] ?? 0
  }
  if (boosts.locations && item.location) {
    bonus += boosts.locations[item.location] ?? 0
  }
  if (boosts.tags && item.tags) {
    for (const tag of item.tags) {
      bonus += boosts.tags[tag] ?? 0
    }
  }
  return bonus
}

function mergeResultsByItemId<T extends YearbookSearchable & { id: string | number }>(
  lists: YearbookSearchResultV10<T>[][],
): YearbookSearchResultV10<T>[] {
  const byId = new Map<string | number, YearbookSearchResultV10<T>>()
  for (const list of lists) {
    for (const res of list) {
      const existing = byId.get(res.item.id)
      if (!existing || res.score > existing.score) {
        byId.set(res.item.id, res)
      }
    }
  }
  return [...byId.values()]
}

export function searchYearbookEntriesV13<T extends YearbookSearchable & { id: string | number }>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV13 = {},
): YearbookSearchResponseV13<T> {
  const parsed = parseYearbookQueryV12(query)
  const expandedTerms = expandYearbookQueryTermsV13(parsed.terms, options.aliases)

  const baseResponse = searchYearbookEntriesV12(items, query, options)
  let results = baseResponse.results
  let usedFuzzyFallback = false

  const extraAliases = expandedTerms.filter((t) => !parsed.terms.includes(t))
  if (extraAliases.length > 0) {
    const aliasResponses = extraAliases.map((aliasTerm) => {
      const aliasQuery = [
        ...parsed.phrases.map((p) => `"${p}"`),
        aliasTerm,
        ...(parsed.tagFilter ? [`tag:${parsed.tagFilter}`] : []),
        ...(parsed.authorFilter ? [`author:${parsed.authorFilter}`] : []),
        ...(parsed.locationFilter ? [`location:${parsed.locationFilter}`] : []),
        ...parsed.excludedTags.map((t) => `-tag:${t}`),
        ...parsed.excludedAuthors.map((a) => `-author:${a}`),
        ...parsed.excludedLocations.map((l) => `-location:${l}`),
        ...parsed.excludedTerms.map((t) => `-${t}`),
      ].join(' ')
      return searchYearbookEntriesV12(items, aliasQuery, options).results
    })
    results = mergeResultsByItemId([results, ...aliasResponses])
  }

  if (results.length === 0 && options.fuzzy && expandedTerms.length > 0) {
    const fuzzyMatches: YearbookSearchResultV10<T>[] = []
    for (const item of items) {
      const fields = [
        item.title ?? '',
        item.content ?? '',
        item.location ?? '',
        item.author ?? '',
        ...(item.tags ?? []),
      ].join(' ')
      const matched = expandedTerms.some((term) => isFuzzyTokenMatch(term, fields))
      if (matched) {
        fuzzyMatches.push({
          item,
          score: 1,
        } as YearbookSearchResultV10<T>)
      }
    }
    if (fuzzyMatches.length > 0) {
      results = fuzzyMatches
      usedFuzzyFallback = true
    }
  }

  if (options.facetBoosts) {
    results = results
      .map((r) => ({
        ...r,
        score: r.score + computeFacetBoostScore(r.item, options.facetBoosts),
      }))
      .sort((a, b) => b.score - a.score)
  }

  const openTag = options.highlightOpen ?? '[['
  const closeTag = options.highlightClose ?? ']]'
  const maxLength = options.snippetMaxLength ?? 120
  const needles = [...parsed.phrases, ...expandedTerms]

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
    expandedTerms,
    results,
    highlightedResults,
    groups,
    facets,
    total: results.length,
    usedFuzzyFallback,
  }
}

export function createSavedYearbookSearchV13(
  id: string,
  name: string,
  query: string,
  options?: YearbookSearchOptionsV13,
  pinned = false,
): YearbookSavedSearchV13 {
  return {
    id: id.trim(),
    name: name.trim(),
    query,
    options,
    pinned,
    updatedAt: new Date().toISOString(),
  }
}

export function runSavedYearbookSearchV13<T extends YearbookSearchable & { id: string | number }>(
  items: T[],
  saved: YearbookSavedSearchV13,
  overrideOptions: YearbookSearchOptionsV13 = {},
): YearbookSearchResponseV13<T> {
  return searchYearbookEntriesV13(items, saved.query, {
    ...saved.options,
    ...overrideOptions,
  })
}
