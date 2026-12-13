import {
  highlightYearbookText,
  resolveSeasonFromMonth,
  yearbookSeasonLabels,
  yearbookSourceLabels,
  type YearbookHighlightSegment,
  type YearbookSearchable,
  type YearbookSeason,
  type YearbookSource,
} from './yearbook.ts'
import { removeYearbookFilterToken } from './yearbook-search-v5.ts'
import { buildYearbookContextualSnippet } from './yearbook-search-v6.ts'

export type YearbookAutocompleteKind =
  | 'tag'
  | 'author'
  | 'source'
  | 'season'
  | 'month'
  | 'has'
  | 'prefix'

export interface YearbookAutocompleteSuggestion {
  kind: YearbookAutocompleteKind
  token: string
  label: string
  description: string
  nextQuery: string
}

export interface YearbookHighlightedSnippet {
  snippet: string
  segments: YearbookHighlightSegment[]
}

export interface YearbookFacetCounts {
  sources: Record<string, number>
  seasons: Record<YearbookSeason, number>
  authors: Record<string, number>
  tags: Array<{ tag: string; count: number }>
  withPhotos: number
}

const ALL_SOURCES: ReadonlyArray<YearbookSource> = Object.keys(yearbookSourceLabels) as YearbookSource[]
const ALL_SEASONS: ReadonlyArray<YearbookSeason> = ['spring', 'summer', 'autumn', 'winter']
const FILTER_PREFIX_HINTS: ReadonlyArray<{ token: string; label: string; description: string }> = [
  { token: 'tag:', label: 'tag:标签', description: '按标签筛选' },
  { token: 'source:', label: 'source:来源', description: '按内容来源筛选' },
  { token: 'season:', label: 'season:季节', description: '按季节筛选' },
  { token: 'month:', label: 'month:月份', description: '按月份 (01-12) 筛选' },
  { token: 'author:', label: 'author:作者', description: '按作者筛选' },
  { token: 'has:photo', label: 'has:photo', description: '仅看含照片内容' },
]

function replaceTrailingToken(query: string, replacement: string): string {
  const trimmedEnd = query.replace(/\s+$/, '')
  if (!trimmedEnd || /\s$/.test(query)) {
    return trimmedEnd ? `${trimmedEnd} ${replacement}` : replacement
  }
  const match = trimmedEnd.match(/^(.*\s)(\S+)$/)
  if (!match) {
    return replacement
  }
  return `${match[1]}${replacement}`
}

/**
 * Suggest autocomplete tokens based on the trailing token of the search query.
 */
export function suggestYearbookAutocomplete(
  query: string,
  options: {
    tags?: ReadonlyArray<string>
    authors?: ReadonlyArray<string>
    months?: ReadonlyArray<string>
    maxItems?: number
  } = {},
): YearbookAutocompleteSuggestion[] {
  const maxItems = options.maxItems ?? 8
  const hasTrailingSpace = /\s$/.test(query)
  const trimmed = query.trim()
  const tokens = trimmed ? (trimmed.match(/"[^"]*"|\S+/g) ?? []) : []
  const activeToken = hasTrailingSpace || tokens.length === 0 ? '' : tokens[tokens.length - 1]
  const lower = activeToken.toLowerCase()

  const results: YearbookAutocompleteSuggestion[] = []
  const seen = new Set<string>()

  const push = (item: Omit<YearbookAutocompleteSuggestion, 'nextQuery'>) => {
    if (results.length >= maxItems || seen.has(item.token.toLowerCase())) return
    seen.add(item.token.toLowerCase())
    results.push({
      ...item,
      nextQuery: replaceTrailingToken(query, item.token),
    })
  }

  if (lower.startsWith('tag:') || lower.startsWith('#')) {
    const prefix = lower.startsWith('#') ? lower.slice(1) : lower.slice(4)
    for (const tag of options.tags ?? []) {
      if (!prefix || tag.toLowerCase().includes(prefix)) {
        push({
          kind: 'tag',
          token: `tag:${tag}`,
          label: `#${tag}`,
          description: '标签',
        })
      }
    }
    return results
  }

  if (lower.startsWith('author:') || lower.startsWith('by:')) {
    const prefix = lower.startsWith('by:') ? lower.slice(3) : lower.slice(7)
    for (const author of options.authors ?? []) {
      if (!prefix || author.toLowerCase().includes(prefix)) {
        push({
          kind: 'author',
          token: `author:${author}`,
          label: author,
          description: '作者',
        })
      }
    }
    return results
  }

  if (lower.startsWith('source:')) {
    const prefix = lower.slice(7)
    for (const src of ALL_SOURCES) {
      const label = yearbookSourceLabels[src] ?? src
      if (!prefix || src.includes(prefix) || label.includes(prefix)) {
        push({
          kind: 'source',
          token: `source:${src}`,
          label: `${label} (${src})`,
          description: '来源',
        })
      }
    }
    return results
  }

  if (lower.startsWith('season:')) {
    const prefix = lower.slice(7)
    for (const season of ALL_SEASONS) {
      const label = yearbookSeasonLabels[season] ?? season
      if (!prefix || season.includes(prefix) || label.includes(prefix)) {
        push({
          kind: 'season',
          token: `season:${season}`,
          label: `${label} (${season})`,
          description: '季节',
        })
      }
    }
    return results
  }

  if (lower.startsWith('month:')) {
    const prefix = lower.slice(6).replace(/月$/, '')
    const months = options.months?.length
      ? options.months
      : ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']
    for (const m of months) {
      const norm = m.padStart(2, '0')
      if (!prefix || norm.includes(prefix)) {
        push({
          kind: 'month',
          token: `month:${norm}`,
          label: `${Number(norm)}月`,
          description: '月份',
        })
      }
    }
    return results
  }

  if (lower.startsWith('has:')) {
    const prefix = lower.slice(4)
    if (!prefix || 'photo'.includes(prefix) || 'photos'.includes(prefix)) {
      push({
        kind: 'has',
        token: 'has:photo',
        label: 'has:photo',
        description: '仅看含照片内容',
      })
    }
    return results
  }

  // Plain text or empty: suggest matching tags, authors, and filter prefixes
  for (const tag of options.tags ?? []) {
    if (!lower || tag.toLowerCase().includes(lower)) {
      push({
        kind: 'tag',
        token: `tag:${tag}`,
        label: `#${tag}`,
        description: '标签筛选',
      })
    }
  }

  for (const author of options.authors ?? []) {
    if (!lower || author.toLowerCase().includes(lower)) {
      push({
        kind: 'author',
        token: `author:${author}`,
        label: author,
        description: '作者筛选',
      })
    }
  }

  for (const hint of FILTER_PREFIX_HINTS) {
    if (!lower || hint.token.startsWith(lower)) {
      push({
        kind: 'prefix',
        token: hint.token,
        label: hint.label,
        description: hint.description,
      })
    }
  }

  return results
}

/**
 * Toggle a filter token in a query string: remove if present, append if absent.
 */
export function toggleYearbookFilterToken(query: string, token: string): string {
  const cleanToken = token.trim()
  if (!cleanToken) return query.trim()

  const tokens = query.trim().match(/"[^"]*"|\S+/g) ?? []
  const targetLower = cleanToken.toLowerCase()
  const exists = tokens.some((t) => t.toLowerCase() === targetLower)

  if (exists) {
    return removeYearbookFilterToken(query, cleanToken)
  }

  return tokens.length > 0 ? `${tokens.join(' ')} ${cleanToken}` : cleanToken
}

/**
 * Build a contextual snippet around the earliest keyword match and split it into highlight segments.
 */
export function buildYearbookHighlightedSnippet(
  text: string,
  keywords: ReadonlyArray<string>,
  maxLength = 80,
): YearbookHighlightedSnippet {
  const snippet = buildYearbookContextualSnippet(text, keywords, maxLength)
  return {
    snippet,
    segments: highlightYearbookText(snippet, keywords.join(' ')),
  }
}

/**
 * Compute facet counts (sources, seasons, authors, tags, withPhotos) across candidate items.
 */
export function computeYearbookFacetCounts(
  items: ReadonlyArray<YearbookSearchable>,
): YearbookFacetCounts {
  const sources: Record<string, number> = {}
  const seasons: Record<YearbookSeason, number> = {
    spring: 0,
    summer: 0,
    autumn: 0,
    winter: 0,
  }
  const authors: Record<string, number> = {}
  const tagMap = new Map<string, number>()
  let withPhotos = 0

  for (const item of items) {
    const src = item.sourceLabel || '其他'
    sources[src] = (sources[src] ?? 0) + 1

    const monthMatch = item.date?.match(/^\d{4}-(\d{2})/)
    if (monthMatch) {
      const season = resolveSeasonFromMonth(monthMatch[1])
      if (season) {
        seasons[season] += 1
      }
    }

    if (item.author) {
      authors[item.author] = (authors[item.author] ?? 0) + 1
    }

    const photoCount = item.photoCount ?? (item as { photos?: unknown[] }).photos?.length ?? 0
    if (photoCount > 0) {
      withPhotos += 1
    }

    for (const tag of item.tags ?? []) {
      const t = tag.trim()
      if (t) tagMap.set(t, (tagMap.get(t) ?? 0) + 1)
    }
  }

  const tags = Array.from(tagMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }))

  return {
    sources,
    seasons,
    authors,
    tags,
    withPhotos,
  }
}
