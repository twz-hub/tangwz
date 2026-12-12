import {
  DEFAULT_YEARBOOK_SEARCH_PRESETS,
  highlightYearbookText,
  parseYearbookSearchQuery,
  yearbookSeasonLabels,
  type YearbookHighlightSegment,
  type YearbookSavedSearch,
  type YearbookSearchable,
  type YearbookSeason,
} from './yearbook.ts'
import {
  buildYearbookHighlightedSnippet,
  computeYearbookFacetCounts,
  toggleYearbookFilterToken,
  type YearbookHighlightedSnippet,
} from './yearbook-search-v7.ts'

export const DEFAULT_YEARBOOK_SYNONYMS: Readonly<Record<string, ReadonlyArray<string>>> = {
  樱花: ['赏花', '花海'],
  赏花: ['樱花', '郁金香'],
  海边: ['看海', '沙滩', '海风'],
  看海: ['海边', '沙滩'],
  旅行: ['出游', '旅游', '春游', '秋游'],
  出游: ['旅行', '旅游', '春游'],
  奶茶: ['饮品', '咖啡'],
  拍照: ['照片', '摄影', '合影'],
  生日: ['庆生', '蛋糕'],
  纪念日: ['周年', '恋爱'],
}

export interface YearbookFacetOption {
  value: string
  label: string
  count: number
  active: boolean
  nextQuery: string
}

export interface YearbookFacetDrilldown {
  sources: YearbookFacetOption[]
  seasons: YearbookFacetOption[]
  authors: YearbookFacetOption[]
  tags: YearbookFacetOption[]
  withPhotos: {
    count: number
    active: boolean
    nextQuery: string
  }
}

export interface YearbookResultPreview {
  key: string
  titleSegments: YearbookHighlightSegment[]
  snippet: YearbookHighlightedSnippet
  matchedTags: string[]
}

/**
 * Expand search terms with domain synonyms (case-insensitive, deduplicated).
 */
export function expandYearbookQueryTerms(
  terms: ReadonlyArray<string>,
  synonyms: Readonly<Record<string, ReadonlyArray<string>>> = DEFAULT_YEARBOOK_SYNONYMS,
): string[] {
  const result: string[] = []
  const seen = new Set<string>()

  const push = (term: string) => {
    const clean = term.trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    result.push(clean)
  }

  for (const term of terms) {
    push(term)
    const lower = term.trim().toLowerCase()
    for (const [dictKey, related] of Object.entries(synonyms)) {
      if (dictKey.toLowerCase() === lower || related.some((r) => r.toLowerCase() === lower)) {
        push(dictKey)
        for (const r of related) push(r)
      }
    }
  }

  return result
}

function boundedLevenshtein(a: string, b: string, maxDistance: number): number {
  if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const val = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
      curr.push(val)
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDistance) return maxDistance + 1
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]
  }
  return prev[b.length]
}

/**
 * Check if `text` matches `term` either directly or within `maxDistance` edits on any word/slice.
 */
export function isFuzzyYearbookMatch(
  text: string,
  term: string,
  maxDistance = 1,
): boolean {
  const cleanTerm = term.trim().toLowerCase()
  const cleanText = text.trim().toLowerCase()
  if (!cleanTerm || !cleanText) return false
  if (cleanText.includes(cleanTerm)) return true
  if (cleanTerm.length < 3 || maxDistance <= 0) return false

  const words = cleanText.split(/[\s,，。！？、;；:：]+/).filter(Boolean)
  for (const word of words) {
    if (boundedLevenshtein(word, cleanTerm, maxDistance) <= maxDistance) {
      return true
    }
  }
  return false
}

/**
 * Build interactive facet drill-down options with active state and toggleable nextQuery.
 */
export function buildYearbookFacetDrilldown(
  items: ReadonlyArray<YearbookSearchable>,
  currentQuery: string,
): YearbookFacetDrilldown {
  const counts = computeYearbookFacetCounts(items)
  const parsed = parseYearbookSearchQuery(currentQuery)
  const lowerTokens = new Set(
    (currentQuery.trim().match(/"[^"]*"|\S+/g) ?? []).map((t) => t.toLowerCase()),
  )

  const sources: YearbookFacetOption[] = Object.entries(counts.sources).map(([label, count]) => {
    const token = `source:${label}`
    return {
      value: label,
      label,
      count,
      active: lowerTokens.has(token.toLowerCase()),
      nextQuery: toggleYearbookFilterToken(currentQuery, token),
    }
  })

  const seasons: YearbookFacetOption[] = (Object.keys(counts.seasons) as YearbookSeason[])
    .filter((season) => counts.seasons[season] > 0)
    .map((season) => {
      const token = `season:${season}`
      return {
        value: season,
        label: yearbookSeasonLabels[season] ?? season,
        count: counts.seasons[season],
        active: lowerTokens.has(token.toLowerCase()),
        nextQuery: toggleYearbookFilterToken(currentQuery, token),
      }
    })

  const authors: YearbookFacetOption[] = Object.entries(counts.authors).map(([author, count]) => {
    const token = `author:${author}`
    return {
      value: author,
      label: author,
      count,
      active: lowerTokens.has(token.toLowerCase()),
      nextQuery: toggleYearbookFilterToken(currentQuery, token),
    }
  })

  const tags: YearbookFacetOption[] = counts.tags.map(({ tag, count }) => {
    const token = `tag:${tag}`
    return {
      value: tag,
      label: `#${tag}`,
      count,
      active: parsed.tags.some((t) => t.toLowerCase() === tag.toLowerCase()) || lowerTokens.has(token.toLowerCase()),
      nextQuery: toggleYearbookFilterToken(currentQuery, token),
    }
  })

  return {
    sources,
    seasons,
    authors,
    tags,
    withPhotos: {
      count: counts.withPhotos,
      active: parsed.hasPhotos === true || lowerTokens.has('has:photo'),
      nextQuery: toggleYearbookFilterToken(currentQuery, 'has:photo'),
    },
  }
}

/**
 * Apply a saved search preset by replacing the query or merging its filter tokens.
 */
export function applyYearbookPreset(
  currentQuery: string,
  presetQuery: string,
  mode: 'replace' | 'merge' = 'replace',
): string {
  const cleanPreset = presetQuery.trim()
  if (mode === 'replace' || !currentQuery.trim()) {
    return cleanPreset
  }
  const existingTokens = currentQuery.trim().match(/"[^"]*"|\S+/g) ?? []
  const seen = new Set(existingTokens.map((t) => t.toLowerCase()))
  const presetTokens = cleanPreset.match(/"[^"]*"|\S+/g) ?? []
  const merged = [...existingTokens]
  for (const token of presetTokens) {
    if (!seen.has(token.toLowerCase())) {
      seen.add(token.toLowerCase())
      merged.push(token)
    }
  }
  return merged.join(' ')
}

/**
 * Build smart presets derived from the current yearbook items, combined with defaults.
 */
export function buildYearbookSmartPresets(
  items: ReadonlyArray<YearbookSearchable>,
  maxPresets = 6,
): YearbookSavedSearch[] {
  const counts = computeYearbookFacetCounts(items)
  const dynamic: YearbookSavedSearch[] = []

  if (counts.tags.length > 0) {
    const topTag = counts.tags[0].tag
    dynamic.push({
      id: `smart-tag-${topTag}`,
      label: `热门标签 · #${topTag}`,
      query: `tag:${topTag}`,
      sortMode: 'relevance',
      createdAt: 0,
      pinned: true,
    })
  }

  const topSeason = (Object.entries(counts.seasons) as Array<[YearbookSeason, number]>)
    .sort((a, b) => b[1] - a[1])[0]
  if (topSeason && topSeason[1] > 0) {
    const [season] = topSeason
    dynamic.push({
      id: `smart-season-${season}`,
      label: `${yearbookSeasonLabels[season]}记忆`,
      query: `season:${season}`,
      sortMode: 'relevance',
      createdAt: 0,
      pinned: false,
    })
  }

  const seenQueries = new Set(dynamic.map((p) => p.query.toLowerCase()))
  const combined = [...dynamic]
  for (const preset of DEFAULT_YEARBOOK_SEARCH_PRESETS) {
    if (combined.length >= maxPresets) break
    if (!seenQueries.has(preset.query.toLowerCase())) {
      seenQueries.add(preset.query.toLowerCase())
      combined.push(preset)
    }
  }

  return combined.slice(0, maxPresets)
}

/**
 * Build a highlighted preview for a single yearbook search result item.
 */
export function buildYearbookResultPreview(
  item: YearbookSearchable,
  terms: ReadonlyArray<string>,
  snippetLength = 120,
): YearbookResultPreview {
  const expanded = expandYearbookQueryTerms(terms)
  const titleSegments = highlightYearbookText(item.title, expanded.join(' '))
  const bodySource = item.content || item.excerpt || ''
  const snippet = buildYearbookHighlightedSnippet(bodySource, expanded, snippetLength)
  const lowerTerms = expanded.map((t) => t.toLowerCase())
  const matchedTags = (item.tags ?? []).filter((tag) =>
    lowerTerms.some((term) => tag.toLowerCase().includes(term)),
  )

  return {
    key: item.key ?? '',
    titleSegments,
    snippet,
    matchedTags,
  }
}
