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

import {
  DEFAULT_YEARBOOK_SEARCH_PRESETS,
  highlightYearbookText,
  parseYearbookSearchQuery,
  resolveSeasonFromMonth,
  yearbookSeasonLabels,
  yearbookSourceLabels,
  type YearbookHighlightSegment,
  type YearbookSavedSearch,
  type YearbookSearchable,
  type YearbookSeason,
  type YearbookSource,
} from './yearbook.ts'

// --- Inlined from yearbook-search-v5 ---

export type YearbookFilterChipKind =
  | 'source'
  | 'season'
  | 'author'
  | 'tag'
  | 'month'
  | 'has-photo'
  | 'min-photos'
  | 'exclude'
  | 'keyword'

export interface YearbookActiveFilterChip {
  id: string
  kind: YearbookFilterChipKind
  label: string
  rawToken: string
}

export interface YearbookSearchResultGroup<T extends YearbookSearchable = YearbookSearchable> {
  key: string
  label: string
  count: number
  photoCount: number
  items: T[]
}

export interface YearbookSearchRecoverySuggestion {
  label: string
  query: string
  reason: 'relax-photo' | 'relax-exclude' | 'relax-tag' | 'keyword-only'
}

/**
 * Normalize a yearbook search query:
 * - Collapses extra whitespace
 * - Removes spaces after filter colons (e.g. "tag: 旅行" -> "tag:旅行")
 * - Deduplicates identical tokens while preserving order
 */
export function normalizeYearbookSearchQuery(query: string): string {
  const trimmed = query.trim()
  if (!trimmed) return ''

  // Collapse "key: value" into "key:value" for known prefixes
  const collapsed = trimmed.replace(
    /\b(tag|author|source|month|season|has|min|after|before|from|to|-tag|-author):\s+/gi,
    (_, key: string) => `${key.toLowerCase()}:`,
  )

  const tokens: string[] = []
  const seen = new Set<string>()
  const parts = collapsed.match(/"[^"]+"|\S+/g) ?? []

  for (const part of parts) {
    const key = part.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      tokens.push(part)
    }
  }

  return tokens.join(' ')
}

/**
 * Extract structured, removable active filter chips from a query string.
 */
export function extractYearbookActiveFilters(query: string): YearbookActiveFilterChip[] {
  const parsed = parseYearbookSearchQuery(query)
  const chips: YearbookActiveFilterChip[] = []

  if (parsed.source) {
    const label = yearbookSourceLabels[parsed.source as YearbookSource] ?? parsed.source
    chips.push({
      id: `source:${parsed.source}`,
      kind: 'source',
      label: `来源: ${label}`,
      rawToken: `source:${parsed.source}`,
    })
  }

  if (parsed.season) {
    const label = yearbookSeasonLabels[parsed.season as YearbookSeason] ?? parsed.season
    chips.push({
      id: `season:${parsed.season}`,
      kind: 'season',
      label: `季节: ${label}`,
      rawToken: `season:${parsed.season}`,
    })
  }

  if (parsed.author) {
    chips.push({
      id: `author:${parsed.author}`,
      kind: 'author',
      label: `作者: ${parsed.author}`,
      rawToken: `author:${parsed.author}`,
    })
  }

  for (const tag of parsed.tags) {
    chips.push({
      id: `tag:${tag}`,
      kind: 'tag',
      label: `标签: #${tag}`,
      rawToken: `tag:${tag}`,
    })
  }

  if (parsed.month) {
    chips.push({
      id: `month:${parsed.month}`,
      kind: 'month',
      label: `月份: ${parsed.month}`,
      rawToken: `month:${parsed.month}`,
    })
  }

  if (parsed.hasPhotos) {
    chips.push({
      id: 'has:photo',
      kind: 'has-photo',
      label: '仅含照片',
      rawToken: 'has:photo',
    })
  }

  if (typeof parsed.minPhotos === 'number' && parsed.minPhotos > 0) {
    chips.push({
      id: `min:${parsed.minPhotos}`,
      kind: 'min-photos',
      label: `至少 ${parsed.minPhotos} 张图`,
      rawToken: `min:${parsed.minPhotos}`,
    })
  }

  for (const ex of parsed.excludedKeywords) {
    chips.push({
      id: `exclude:${ex}`,
      kind: 'exclude',
      label: `排除: ${ex}`,
      rawToken: `-${ex}`,
    })
  }

  for (const kw of parsed.keywords) {
    chips.push({
      id: `kw:${kw}`,
      kind: 'keyword',
      label: `关键词: ${kw}`,
      rawToken: kw,
    })
  }

  return chips
}

/**
 * Remove a specific filter token from a query string cleanly.
 */
export function removeYearbookFilterToken(query: string, rawToken: string): string {
  const normalized = normalizeYearbookSearchQuery(query)
  if (!normalized) return ''
  const target = rawToken.trim().toLowerCase()
  const parts = normalized.match(/"[^"]+"|\S+/g) ?? []
  const remaining = parts.filter((part) => part.toLowerCase() !== target)
  return remaining.join(' ')
}

/**
 * Group search results by month (YYYY-MM) or season.
 */
export function groupYearbookSearchResults<T extends YearbookSearchable>(
  items: ReadonlyArray<T>,
  by: 'month' | 'season' = 'month',
): YearbookSearchResultGroup<T>[] {
  const map = new Map<string, YearbookSearchResultGroup<T>>()

  for (const item of items) {
    const dateStr = item.date ?? ''
    const monthKey = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : 'unknown'

    let key = monthKey
    let label = monthKey === 'unknown' ? '未标注日期' : monthKey

    if (by === 'season') {
      const mm = monthKey === 'unknown' ? undefined : monthKey.slice(5, 7)
      const season = resolveSeasonFromMonth(mm)
      key = season ?? 'unknown'
      label = season ? yearbookSeasonLabels[season] : '未标注季节'
    }

    let group = map.get(key)
    if (!group) {
      group = { key, label, count: 0, photoCount: 0, items: [] }
      map.set(key, group)
    }
    group.items.push(item)
    group.count += 1
    const withPhotos = item as { photos?: unknown[]; photoCount?: number }
    group.photoCount += Array.isArray(withPhotos.photos)
      ? withPhotos.photos.length
      : typeof withPhotos.photoCount === 'number'
        ? withPhotos.photoCount
        : 0
  }

  const groups = Array.from(map.values())
  if (by === 'month') {
    groups.sort((a, b) => {
      if (a.key === 'unknown') return 1
      if (b.key === 'unknown') return -1
      return b.key.localeCompare(a.key)
    })
  } else {
    const order: Record<string, number> = {
      spring: 0,
      summer: 1,
      autumn: 2,
      winter: 3,
      unknown: 4,
    }
    groups.sort((a, b) => (order[a.key] ?? 9) - (order[b.key] ?? 9))
  }

  return groups
}

/**
 * Suggest relaxed queries when a search returns zero results.
 */
export function suggestYearbookSearchRecovery(query: string): YearbookSearchRecoverySuggestion[] {
  const normalized = normalizeYearbookSearchQuery(query)
  if (!normalized) return []

  const parsed = parseYearbookSearchQuery(normalized)
  const suggestions: YearbookSearchRecoverySuggestion[] = []
  const seen = new Set<string>([normalized.toLowerCase()])

  const pushIfNew = (
    label: string,
    candidate: string,
    reason: YearbookSearchRecoverySuggestion['reason'],
  ) => {
    const clean = candidate.trim()
    if (!clean || seen.has(clean.toLowerCase())) return
    seen.add(clean.toLowerCase())
    suggestions.push({ label, query: clean, reason })
  }

  if (parsed.hasPhotos) {
    pushIfNew('去掉「仅含照片」限制', removeYearbookFilterToken(normalized, 'has:photo'), 'relax-photo')
  }

  if (parsed.excludedKeywords.length > 0) {
    let relaxed = normalized
    for (const ex of parsed.excludedKeywords) {
      relaxed = removeYearbookFilterToken(relaxed, `-${ex}`)
    }
    pushIfNew('去掉排除条件', relaxed, 'relax-exclude')
  }

  if (parsed.tags.length > 0) {
    const lastTag = parsed.tags[parsed.tags.length - 1]
    pushIfNew(`去掉标签 #${lastTag}`, removeYearbookFilterToken(normalized, `tag:${lastTag}`), 'relax-tag')
  }

  if (parsed.keywords.length > 0 && suggestions.length < 3) {
    pushIfNew('仅保留关键词搜索', parsed.keywords.join(' '), 'keyword-only')
  }

  return suggestions.slice(0, 4)
}

// --- Inlined from yearbook-search-v6 ---

export type YearbookQueryIssueCode =
  | 'unclosed-quote'
  | 'empty-filter'
  | 'invalid-month'
  | 'invalid-season'
  | 'invalid-source'
  | 'inverted-date-range'

export interface YearbookQueryValidationIssue {
  code: YearbookQueryIssueCode
  message: string
  token?: string
}

export interface YearbookQueryValidationResult {
  valid: boolean
  issues: YearbookQueryValidationIssue[]
}

export interface YearbookSearchAnalytics {
  totalCount: number
  totalPhotos: number
  withPhotosCount: number
  topTags: Array<{ tag: string; count: number }>
  sourceBreakdown: Record<string, number>
  dateRange: { earliest: string; latest: string } | null
}

const VALID_SEASONS = new Set(['spring', 'summer', 'autumn', 'winter'])
const VALID_SOURCES = new Set(['diary', 'moment', 'blog', 'todo', 'wish'])
const FILTER_PREFIX_RE = /^(?:-?tag|-?author|by|source|month|season|has|min|photos|minphotos|after|before|from|to|since|until):$/i

/**
 * Validate a yearbook search query for common syntax or range issues.
 */
export function validateYearbookSearchQuery(query: string): YearbookQueryValidationResult {
  const trimmed = query.trim()
  if (!trimmed) {
    return { valid: true, issues: [] }
  }

  const issues: YearbookQueryValidationIssue[] = []

  // Check unclosed double quotes
  const quoteCount = (trimmed.match(/"/g) ?? []).length
  if (quoteCount % 2 !== 0) {
    issues.push({
      code: 'unclosed-quote',
      message: '存在未闭合的双引号',
    })
  }

  const tokens = trimmed.match(/"[^"]*"|\S+/g) ?? []
  for (const token of tokens) {
    const lower = token.toLowerCase()
    if (FILTER_PREFIX_RE.test(lower)) {
      issues.push({
        code: 'empty-filter',
        message: `筛选条件 ${token} 缺少值`,
        token,
      })
      continue
    }

    if (lower.startsWith('month:')) {
      const raw = lower.slice(6).replace(/月$/, '')
      const num = Number(raw)
      if (!Number.isInteger(num) || num < 1 || num > 12) {
        issues.push({
          code: 'invalid-month',
          message: `月份 ${token} 应为 1-12`,
          token,
        })
      }
    } else if (lower.startsWith('season:')) {
      const val = lower.slice(7)
      if (!VALID_SEASONS.has(val)) {
        issues.push({
          code: 'invalid-season',
          message: `季节 ${token} 应为 spring/summer/autumn/winter`,
          token,
        })
      }
    } else if (lower.startsWith('source:')) {
      const val = lower.slice(7)
      if (!VALID_SOURCES.has(val)) {
        issues.push({
          code: 'invalid-source',
          message: `未知来源 ${token}`,
          token,
        })
      }
    }
  }

  const parsed = parseYearbookSearchQuery(trimmed)
  if (parsed.dateFrom && parsed.dateTo && parsed.dateFrom > parsed.dateTo) {
    issues.push({
      code: 'inverted-date-range',
      message: `起始日期 (${parsed.dateFrom}) 晚于结束日期 (${parsed.dateTo})`,
    })
  }

  return {
    valid: issues.length === 0,
    issues,
  }
}

/**
 * Extract a contextual snippet centered around the earliest keyword match.
 */
export function buildYearbookContextualSnippet(
  text: string,
  keywords: ReadonlyArray<string>,
  maxLength = 80,
): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  if (clean.length <= maxLength) return clean

  const lower = clean.toLowerCase()
  let bestIdx = -1
  let bestLen = 0

  for (const kw of keywords) {
    const k = kw.trim().toLowerCase()
    if (!k) continue
    const idx = lower.indexOf(k)
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx
      bestLen = k.length
    }
  }

  if (bestIdx === -1) {
    return `${clean.slice(0, maxLength).trimEnd()}…`
  }

  const half = Math.max(0, Math.floor((maxLength - bestLen) / 2))
  let start = Math.max(0, bestIdx - half)
  let end = start + maxLength
  if (end > clean.length) {
    end = clean.length
    start = Math.max(0, end - maxLength)
  }

  const prefix = start > 0 ? '…' : ''
  const suffix = end < clean.length ? '…' : ''
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`
}

/**
 * Summarize analytics (counts, top tags, source breakdown, date range) for search results.
 */
export function summarizeYearbookSearchAnalytics(
  items: ReadonlyArray<YearbookSearchable>,
): YearbookSearchAnalytics {
  if (items.length === 0) {
    return {
      totalCount: 0,
      totalPhotos: 0,
      withPhotosCount: 0,
      topTags: [],
      sourceBreakdown: {},
      dateRange: null,
    }
  }

  let totalPhotos = 0
  let withPhotosCount = 0
  const tagCounts = new Map<string, number>()
  const sourceBreakdown: Record<string, number> = {}
  let earliest = ''
  let latest = ''

  for (const item of items) {
    const photoCount = item.photoCount ?? (item as { photos?: unknown[] }).photos?.length ?? 0
    totalPhotos += photoCount
    if (photoCount > 0) withPhotosCount += 1

    const src = item.sourceLabel || '其他'
    sourceBreakdown[src] = (sourceBreakdown[src] ?? 0) + 1

    for (const tag of item.tags ?? []) {
      const t = tag.trim()
      if (t) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)
    }

    if (item.date) {
      if (!earliest || item.date < earliest) earliest = item.date
      if (!latest || item.date > latest) latest = item.date
    }
  }

  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([tag, count]) => ({ tag, count }))

  return {
    totalCount: items.length,
    totalPhotos,
    withPhotosCount,
    topTags,
    sourceBreakdown,
    dateRange: earliest && latest ? { earliest, latest } : null,
  }
}

/**
 * Rank saved searches: pinned first, then recent history matches, then remaining presets.
 */
export function rankYearbookSavedSearches(
  presets: ReadonlyArray<YearbookSavedSearch>,
  history: ReadonlyArray<string>,
): YearbookSavedSearch[] {
  const historyOrder = new Map<string, number>()
  history.forEach((q, idx) => {
    const key = q.trim().toLowerCase()
    if (key && !historyOrder.has(key)) {
      historyOrder.set(key, idx)
    }
  })

  return [...presets].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff

    const aHist = historyOrder.get(a.query.trim().toLowerCase())
    const bHist = historyOrder.get(b.query.trim().toLowerCase())
    if (aHist !== undefined && bHist !== undefined) return aHist - bHist
    if (aHist !== undefined) return -1
    if (bHist !== undefined) return 1
    return 0
  })
}

// --- Inlined from yearbook-search-v7 ---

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

// --- Inlined from yearbook-search-v8 ---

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

// --- Inlined from yearbook-search-v9 ---

export const DEFAULT_YEARBOOK_TAG_GROUPS: Readonly<Record<string, ReadonlyArray<string>>> = {
  户外: ['春游', '秋游', '海边', '沙滩', '赏花', '旅行', '出游'],
  美食: ['奶茶', '咖啡', '蛋糕', '火锅', '甜品'],
  纪念: ['生日', '庆生', '周年', '纪念日', '恋爱'],
  日常: ['日常', '家里', '散步', '拍照', '合影'],
}

export interface YearbookDateRangeFacet {
  key: string
  label: string
  count: number
  startDate: string
  endDate: string
  active: boolean
  nextQuery: string
}

export interface YearbookDateRangeFacets {
  years: YearbookDateRangeFacet[]
  months: YearbookDateRangeFacet[]
}

export interface YearbookSavedSearchPresetV9 extends YearbookSavedSearch {
  usageCount: number
  lastUsedAt: string
}

export interface YearbookPresetMatch {
  preset: YearbookSavedSearch & { usageCount?: number }
  score: number
  matchedIn: 'label' | 'query' | 'both'
}

export interface YearbookMultiFieldHighlights {
  key: string
  titleSegments: YearbookHighlightSegment[]
  excerptSegments: YearbookHighlightSegment[]
  contentSnippet: YearbookHighlightedSnippet
  locationSegments: YearbookHighlightSegment[]
  matchedFields: Array<'title' | 'excerpt' | 'content' | 'location' | 'tags'>
  matchedTags: string[]
}

/**
 * Expand tag names or group names into all related tags in matching groups (case-insensitive, deduplicated).
 */
export function expandYearbookTagGroups(
  tagsOrGroups: ReadonlyArray<string>,
  groups: Readonly<Record<string, ReadonlyArray<string>>> = DEFAULT_YEARBOOK_TAG_GROUPS,
): string[] {
  const result: string[] = []
  const seen = new Set<string>()

  const push = (value: string) => {
    const clean = value.trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    result.push(clean)
  }

  for (const raw of tagsOrGroups) {
    const clean = raw.trim()
    if (!clean) continue
    push(clean)
    const lower = clean.toLowerCase()
    for (const [groupName, members] of Object.entries(groups)) {
      if (
        groupName.toLowerCase() === lower ||
        members.some((member) => member.toLowerCase() === lower)
      ) {
        for (const member of members) {
          push(member)
        }
      }
    }
  }

  return result
}

/**
 * Find all semantic tag group names that contain the given tag (or match the group name).
 */
export function findYearbookTagGroups(
  tagOrGroup: string,
  groups: Readonly<Record<string, ReadonlyArray<string>>> = DEFAULT_YEARBOOK_TAG_GROUPS,
): string[] {
  const lower = tagOrGroup.trim().toLowerCase()
  if (!lower) return []

  const matched: string[] = []
  for (const [groupName, members] of Object.entries(groups)) {
    if (
      groupName.toLowerCase() === lower ||
      members.some((member) => member.toLowerCase() === lower)
    ) {
      matched.push(groupName)
    }
  }
  return matched
}

/**
 * Filter searchable items by an inclusive YYYY-MM-DD date range.
 */
export function filterYearbookByDateRange<T extends YearbookSearchable>(
  items: ReadonlyArray<T>,
  fromDate?: string,
  toDate?: string,
): T[] {
  const from = fromDate?.trim() || ''
  const to = toDate?.trim() || ''
  if (!from && !to) return [...items]

  return items.filter((item) => {
    const date = item.date.trim()
    if (!date) return false
    if (from && date < from) return false
    if (to && date > to) return false
    return true
  })
}

/**
 * Compute year and month facet counts with active state and toggleable nextQuery.
 */
export function computeYearbookDateRangeFacets(
  items: ReadonlyArray<YearbookSearchable>,
  currentQuery = '',
): YearbookDateRangeFacets {
  const yearCounts = new Map<string, number>()
  const monthCounts = new Map<string, number>()

  for (const item of items) {
    const date = item.date.trim()
    if (!/^\d{4}-\d{2}/.test(date)) continue
    const year = date.slice(0, 4)
    const month = date.slice(0, 7)
    yearCounts.set(year, (yearCounts.get(year) ?? 0) + 1)
    monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1)
  }

  const activeTokens = new Set(
    currentQuery
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => t.toLowerCase()),
  )

  const years: YearbookDateRangeFacet[] = [...yearCounts.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, count]) => {
      const token = `year:${year}`
      return {
        key: year,
        label: `${year} 年`,
        count,
        startDate: `${year}-01-01`,
        endDate: `${year}-12-31`,
        active: activeTokens.has(token.toLowerCase()),
        nextQuery: toggleYearbookFilterToken(currentQuery, token),
      }
    })

  const months: YearbookDateRangeFacet[] = [...monthCounts.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, count]) => {
      const [y, m] = month.split('-')
      const lastDay = new Date(Number(y), Number(m), 0).getDate()
      const token = `month:${month}`
      return {
        key: month,
        label: `${y} 年 ${Number(m)} 月`,
        count,
        startDate: `${month}-01`,
        endDate: `${month}-${String(lastDay).padStart(2, '0')}`,
        active: activeTokens.has(token.toLowerCase()),
        nextQuery: toggleYearbookFilterToken(currentQuery, token),
      }
    })

  return { years, months }
}

/**
 * Create a normalized saved search preset.
 */
export function createYearbookSavedSearchPreset(
  label: string,
  query: string,
  options: {
    id?: string
    pinned?: boolean
    usageCount?: number
    lastUsedAt?: string
  } = {},
): YearbookSavedSearchPresetV9 {
  const cleanLabel = label.trim()
  const cleanQuery = query.trim().replace(/\s+/g, ' ')
  const fallbackId = `preset:${cleanQuery.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')}`

  return {
    id: options.id?.trim() || fallbackId,
    label: cleanLabel || cleanQuery || '未命名搜索',
    query: cleanQuery,
    pinned: Boolean(options.pinned),
    sortMode: 'relevance',
    createdAt: 0,
    usageCount: Math.max(0, Math.floor(options.usageCount ?? 0)),
    lastUsedAt: options.lastUsedAt ?? new Date(0).toISOString(),
  }
}

/**
 * Match and rank saved search presets against a query string.
 */
export function matchYearbookSavedPresets(
  presets: ReadonlyArray<YearbookSavedSearch & { usageCount?: number }>,
  query: string,
): YearbookPresetMatch[] {
  const clean = query.trim().toLowerCase()
  if (!clean) {
    return presets.map((preset) => ({
      preset,
      score: (preset.pinned ? 100 : 0) + (preset.usageCount ?? 0),
      matchedIn: 'both' as const,
    }))
  }

  const matches: YearbookPresetMatch[] = []
  for (const preset of presets) {
    const labelMatch = preset.label.toLowerCase().includes(clean)
    const queryMatch = preset.query.toLowerCase().includes(clean)
    if (!labelMatch && !queryMatch) continue

    const matchedIn = labelMatch && queryMatch ? 'both' : labelMatch ? 'label' : 'query'
    let score = preset.pinned ? 50 : 0
    score += Math.min(preset.usageCount ?? 0, 30)
    if (matchedIn === 'both') score += 40
    else if (matchedIn === 'label') score += 25
    else score += 15
    if (preset.label.toLowerCase() === clean || preset.query.toLowerCase() === clean) {
      score += 30
    }

    matches.push({ preset, score, matchedIn })
  }

  return matches.sort((a, b) => b.score - a.score)
}

/**
 * Extract highlighted segments across title, excerpt, content snippet, location, and tags.
 */
export function extractYearbookMultiFieldSnippets(
  item: YearbookSearchable,
  terms: ReadonlyArray<string>,
  snippetMaxLength = 90,
): YearbookMultiFieldHighlights {
  const expandedTerms = expandYearbookQueryTerms(terms)
  const highlightQuery = expandedTerms.join(' ')
  const titleSegments = highlightYearbookText(item.title, highlightQuery)
  const excerptSegments = highlightYearbookText(item.excerpt ?? '', highlightQuery)
  const contentSnippet = buildYearbookHighlightedSnippet(
    item.content || item.excerpt || item.title,
    expandedTerms,
    snippetMaxLength,
  )
  const locationSegments = highlightYearbookText(item.location ?? '', highlightQuery)

  const lowerTerms = expandedTerms.map((t) => t.toLowerCase())
  const matchedTags = (item.tags ?? []).filter((tag) =>
    lowerTerms.some((term) => tag.toLowerCase().includes(term)),
  )

  const matchedFields: YearbookMultiFieldHighlights['matchedFields'] = []
  if (titleSegments.some((s) => s.matched)) matchedFields.push('title')
  if (excerptSegments.some((s) => s.matched)) matchedFields.push('excerpt')
  if (contentSnippet.segments.some((s) => s.matched)) matchedFields.push('content')
  if (locationSegments.some((s) => s.matched)) matchedFields.push('location')
  if (matchedTags.length > 0) matchedFields.push('tags')

  return {
    key: item.key ?? '',
    titleSegments,
    excerptSegments,
    contentSnippet,
    locationSegments,
    matchedFields,
    matchedTags,
  }
}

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

export interface YearbookStructuredQuery {
  terms: string[]
  excludedTerms: string[]
  tags: string[]
  excludedTags: string[]
  years: string[]
  excludedYears: string[]
  authors: string[]
  excludedAuthors: string[]
  sources: string[]
  excludedSources: string[]
  locations: string[]
  excludedLocations: string[]
}

export type YearbookGroupByField = 'year' | 'source' | 'author'

export interface YearbookGroupedBucket<T extends YearbookSearchable = YearbookSearchable> {
  key: string
  count: number
  items: T[]
}

function tokenizeStructuredQuery(rawQuery: string): string[] {
  const tokens: string[] = []
  const pattern = /(-?(?:tag|year|author|source|location):"[^"]*"|"[^"]+"|\S+)/gi
  for (const match of rawQuery.trim().matchAll(pattern)) {
    const token = match[0]?.trim()
    if (token) tokens.push(token)
  }
  return tokens
}

function stripOuterQuotes(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).trim()
  }
  return value.trim()
}

export function parseStructuredYearbookQuery(rawQuery: string): YearbookStructuredQuery {
  const result: YearbookStructuredQuery = {
    terms: [],
    excludedTerms: [],
    tags: [],
    excludedTags: [],
    years: [],
    excludedYears: [],
    authors: [],
    excludedAuthors: [],
    sources: [],
    excludedSources: [],
    locations: [],
    excludedLocations: [],
  }

  for (const rawToken of tokenizeStructuredQuery(rawQuery)) {
    const isNegated = rawToken.startsWith('-') && rawToken.length > 1
    const token = isNegated ? rawToken.slice(1) : rawToken
    const opMatch = /^(tag|year|author|source|location):(.*)$/i.exec(token)

    if (opMatch) {
      const op = opMatch[1].toLowerCase()
      const val = stripOuterQuotes(opMatch[2])
      if (!val) continue
      if (op === 'tag') (isNegated ? result.excludedTags : result.tags).push(val)
      else if (op === 'year') (isNegated ? result.excludedYears : result.years).push(val)
      else if (op === 'author') (isNegated ? result.excludedAuthors : result.authors).push(val)
      else if (op === 'source') (isNegated ? result.excludedSources : result.sources).push(val)
      else if (op === 'location') (isNegated ? result.excludedLocations : result.locations).push(val)
      continue
    }

    const term = stripOuterQuotes(token)
    if (term) {
      (isNegated ? result.excludedTerms : result.terms).push(term)
    }
  }

  return result
}

function itemMatchesFreeTerm(item: YearbookSearchable, term: string): boolean {
  const needle = term.toLowerCase()
  const haystacks = [
    item.title || '',
    item.excerpt || '',
    item.content || '',
    item.location || '',
    item.author || '',
    item.date || '',
    item.sourceLabel || '',
    ...(item.tags || []),
  ]
  return haystacks.some((h) => h.toLowerCase().includes(needle))
}

export function filterYearbookByStructuredQuery<T extends YearbookSearchable>(
  items: readonly T[],
  rawQuery: string,
): T[] {
  const q = parseStructuredYearbookQuery(rawQuery)
  const hasAnyFilter =
    q.terms.length > 0
    || q.excludedTerms.length > 0
    || q.tags.length > 0
    || q.excludedTags.length > 0
    || q.years.length > 0
    || q.excludedYears.length > 0
    || q.authors.length > 0
    || q.excludedAuthors.length > 0
    || q.sources.length > 0
    || q.excludedSources.length > 0
    || q.locations.length > 0
    || q.excludedLocations.length > 0

  if (!hasAnyFilter) return [...items]

  return items.filter((item) => {
    const tagsLower = (item.tags || []).map((t) => t.trim().toLowerCase())
    const year = (/^(\d{4})/.exec((item.date || '').trim())?.[1] ?? '').toLowerCase()
    const author = (item.author || '').trim().toLowerCase()
    const source = (item.sourceLabel || '').trim().toLowerCase()
    const location = (item.location || '').trim().toLowerCase()

    if (!q.tags.every((t) => tagsLower.includes(t.toLowerCase()))) return false
    if (q.excludedTags.some((t) => tagsLower.includes(t.toLowerCase()))) return false

    if (!q.years.every((y) => year === y.toLowerCase())) return false
    if (q.excludedYears.some((y) => year === y.toLowerCase())) return false

    if (!q.authors.every((a) => author === a.toLowerCase())) return false
    if (q.excludedAuthors.some((a) => author === a.toLowerCase())) return false

    if (!q.sources.every((s) => source === s.toLowerCase())) return false
    if (q.excludedSources.some((s) => source === s.toLowerCase())) return false

    if (!q.locations.every((l) => location.includes(l.toLowerCase()))) return false
    if (q.excludedLocations.some((l) => location.includes(l.toLowerCase()))) return false

    if (!q.terms.every((t) => itemMatchesFreeTerm(item, t))) return false
    if (q.excludedTerms.some((t) => itemMatchesFreeTerm(item, t))) return false

    return true
  })
}

export function groupYearbookItemsByField<T extends YearbookSearchable>(
  items: readonly T[],
  groupBy: YearbookGroupByField,
): YearbookGroupedBucket<T>[] {
  const buckets = new Map<string, T[]>()

  for (const item of items) {
    let key = ''
    if (groupBy === 'year') {
      key = /^(\d{4})/.exec((item.date || '').trim())?.[1] ?? '未知年份'
    } else if (groupBy === 'source') {
      key = (item.sourceLabel || '').trim() || '未分类'
    } else {
      key = (item.author || '').trim() || '未知作者'
    }

    const list = buckets.get(key)
    if (list) list.push(item)
    else buckets.set(key, [item])
  }

  const result: YearbookGroupedBucket<T>[] = [...buckets.entries()].map(([key, groupedItems]) => ({
    key,
    count: groupedItems.length,
    items: groupedItems,
  }))

  if (groupBy === 'year') {
    result.sort((a, b) => {
      if (a.key === '未知年份') return 1
      if (b.key === '未知年份') return -1
      return b.key.localeCompare(a.key)
    })
  } else {
    result.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'zh-CN'))
  }

  return result
}

export interface YearbookDateWindow {
  start?: string
  end?: string
}

function normalizeWindowBound(raw: string | undefined, edge: 'start' | 'end'): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d{4}$/.test(trimmed)) {
    return edge === 'start' ? `${trimmed}-01-01` : `${trimmed}-12-31`
  }
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return edge === 'start' ? `${trimmed}-01` : `${trimmed}-31`
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed
  }
  return null
}

function normalizeItemDate(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim())
  return match?.[1] ?? null
}

export function filterYearbookByDateWindow<T extends YearbookSearchable>(
  items: readonly T[],
  window: YearbookDateWindow,
): T[] {
  const startBound = normalizeWindowBound(window.start, 'start')
  const endBound = normalizeWindowBound(window.end, 'end')
  if (!startBound && !endBound) return [...items]
  if (startBound && endBound && startBound > endBound) return []

  return items.filter((item) => {
    const itemDate = normalizeItemDate(item.date)
    if (!itemDate) return false
    if (startBound && itemDate < startBound) return false
    if (endBound && itemDate > endBound) return false
    return true
  })
}

export function suggestRelatedYearbookTags(
  items: readonly YearbookSearchable[],
  seedTags: readonly string[],
  limit = 6,
): YearbookFacetBucket[] {
  const seedSet = new Set(
    seedTags.map((t) => t.trim().toLowerCase()).filter(Boolean),
  )
  if (seedSet.size === 0) return []

  const cooccurrence = new Map<string, number>()
  for (const item of items) {
    const cleanTags = (item.tags || []).map((t) => t.trim()).filter(Boolean)
    const hasSeed = cleanTags.some((t) => seedSet.has(t.toLowerCase()))
    if (!hasSeed) continue

    const seenInItem = new Set<string>()
    for (const tag of cleanTags) {
      const lower = tag.toLowerCase()
      if (seedSet.has(lower) || seenInItem.has(lower)) continue
      seenInItem.add(lower)
      cooccurrence.set(tag, (cooccurrence.get(tag) ?? 0) + 1)
    }
  }

  const sorted = toSortedFacetBuckets(cooccurrence)
  return limit > 0 ? sorted.slice(0, limit) : sorted
}

export function diversifyYearbookResults<T extends YearbookSearchable>(
  items: readonly T[],
  clusterBy: YearbookGroupByField = 'source',
  maxPerCluster = 2,
  limit?: number,
): T[] {
  const safeMax = Math.max(1, Math.floor(maxPerCluster))
  const counts = new Map<string, number>()
  const result: T[] = []

  for (const item of items) {
    let key = ''
    if (clusterBy === 'year') {
      key = /^(\d{4})/.exec((item.date || '').trim())?.[1] ?? '未知年份'
    } else if (clusterBy === 'source') {
      key = (item.sourceLabel || '').trim() || '未分类'
    } else {
      key = (item.author || '').trim() || '未知作者'
    }

    const current = counts.get(key) ?? 0
    if (current >= safeMax) continue
    counts.set(key, current + 1)
    result.push(item)
    if (limit && limit > 0 && result.length >= limit) break
  }

  return result
}

export type YearbookTimelineGranularity = 'year' | 'month'

export interface YearbookTimelineBucket<T extends YearbookSearchable = YearbookSearchable> {
  period: string
  count: number
  items: T[]
}

export interface YearbookSearchTimeline<T extends YearbookSearchable = YearbookSearchable> {
  granularity: YearbookTimelineGranularity
  buckets: YearbookTimelineBucket<T>[]
  undatedCount: number
  totalItems: number
}

export function buildYearbookSearchTimeline<T extends YearbookSearchable>(
  items: readonly T[],
  granularity: YearbookTimelineGranularity = 'month',
): YearbookSearchTimeline<T> {
  const bucketMap = new Map<string, T[]>()
  let undatedCount = 0

  for (const item of items) {
    const rawDate = (item.date || '').trim()
    const match = granularity === 'year'
      ? /^(\d{4})/.exec(rawDate)
      : /^(\d{4}-\d{2})/.exec(rawDate)
    if (!match) {
      undatedCount += 1
      continue
    }
    const period = match[1]
    const list = bucketMap.get(period)
    if (list) {
      list.push(item)
    } else {
      bucketMap.set(period, [item])
    }
  }

  const buckets: YearbookTimelineBucket<T>[] = [...bucketMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, bucketItems]) => ({
      period,
      count: bucketItems.length,
      items: bucketItems,
    }))

  return {
    granularity,
    buckets,
    undatedCount,
    totalItems: items.length,
  }
}

export interface YearbookFieldContribution {
  field: YearbookSearchField
  weight: number
  matchedTokens: string[]
  contribution: number
}

export interface YearbookRelevanceExplanation {
  totalScore: number
  matchedTokens: string[]
  unmatchedTokens: string[]
  fieldContributions: YearbookFieldContribution[]
}

export function scoreYearbookRelevanceExplain(
  item: YearbookSearchable,
  rawQuery: string,
  options?: Pick<YearbookWeightedSearchOptions, 'fuzzy' | 'weights'>,
): YearbookRelevanceExplanation {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  if (tokens.length === 0) {
    return {
      totalScore: 0,
      matchedTokens: [],
      unmatchedTokens: [],
      fieldContributions: [],
    }
  }

  const weights: Record<YearbookSearchField, number> = {
    ...DEFAULT_FIELD_WEIGHTS,
    ...options?.weights,
  }
  const allowFuzzy = options?.fuzzy ?? true

  const fieldValues: Record<YearbookSearchField, string> = {
    title: (item.title || '').toLowerCase(),
    tags: (item.tags || []).join(' ').toLowerCase(),
    location: (item.location || '').toLowerCase(),
    excerpt: (item.excerpt || '').toLowerCase(),
    content: (item.content || '').toLowerCase(),
    author: (item.author || '').toLowerCase(),
    date: (item.date || '').toLowerCase(),
  }

  const fields = Object.keys(fieldValues) as YearbookSearchField[]
  const fieldMatches = new Map<YearbookSearchField, { tokens: string[]; contribution: number }>()
  const matchedTokenSet = new Set<string>()
  const unmatchedTokens: string[] = []
  let totalScore = 0

  for (const token of tokens) {
    let tokenMatched = false
    for (const field of fields) {
      const value = fieldValues[field]
      if (!value) continue
      let factor = 0
      if (value.includes(token)) {
        factor = 1
      } else if (allowFuzzy && token.length >= 2 && isSubsequenceMatch(value, token)) {
        factor = 0.45
      }
      if (factor > 0) {
        tokenMatched = true
        const contribution = Number((weights[field] * factor).toFixed(4))
        totalScore += contribution
        const existing = fieldMatches.get(field)
        if (existing) {
          existing.tokens.push(token)
          existing.contribution = Number((existing.contribution + contribution).toFixed(4))
        } else {
          fieldMatches.set(field, { tokens: [token], contribution })
        }
      }
    }
    if (tokenMatched) {
      matchedTokenSet.add(token)
    } else {
      unmatchedTokens.push(token)
    }
  }

  const fieldContributions: YearbookFieldContribution[] = [...fieldMatches.entries()]
    .map(([field, data]) => ({
      field,
      weight: weights[field],
      matchedTokens: data.tokens,
      contribution: data.contribution,
    }))
    .sort((a, b) => b.contribution - a.contribution)

  return {
    totalScore: Number(totalScore.toFixed(4)),
    matchedTokens: [...matchedTokenSet],
    unmatchedTokens,
    fieldContributions,
  }
}

export interface YearbookCoverageMetrics {
  totalItems: number
  withDatePct: number
  withLocationPct: number
  withTagsPct: number
  withExcerptPct: number
  withAuthorPct: number
  averageTagsPerItem: number
}

export function computeYearbookCoverageMetrics(
  items: readonly YearbookSearchable[],
): YearbookCoverageMetrics {
  const totalItems = items.length
  if (totalItems === 0) {
    return {
      totalItems: 0,
      withDatePct: 0,
      withLocationPct: 0,
      withTagsPct: 0,
      withExcerptPct: 0,
      withAuthorPct: 0,
      averageTagsPerItem: 0,
    }
  }

  let withDate = 0
  let withLocation = 0
  let withTags = 0
  let withExcerpt = 0
  let withAuthor = 0
  let totalTags = 0

  for (const item of items) {
    if ((item.date || '').trim()) withDate += 1
    if ((item.location || '').trim()) withLocation += 1
    const cleanTags = (item.tags || []).map((t) => t.trim()).filter(Boolean)
    if (cleanTags.length > 0) withTags += 1
    totalTags += cleanTags.length
    if ((item.excerpt || '').trim()) withExcerpt += 1
    if ((item.author || '').trim()) withAuthor += 1
  }

  const pct = (count: number) => Math.round((count / totalItems) * 100)

  return {
    totalItems,
    withDatePct: pct(withDate),
    withLocationPct: pct(withLocation),
    withTagsPct: pct(withTags),
    withExcerptPct: pct(withExcerpt),
    withAuthorPct: pct(withAuthor),
    averageTagsPerItem: Number((totalTags / totalItems).toFixed(2)),
  }
}

export interface YearbookMultiFacetFilter {
  years?: readonly string[]
  tags?: readonly string[]
  tagMatchMode?: 'any' | 'all'
  authors?: readonly string[]
  sources?: readonly string[]
  dateWindow?: YearbookDateWindow
}

export function filterYearbookByMultiFacet<T extends YearbookSearchable>(
  items: readonly T[],
  facets: YearbookMultiFacetFilter,
): T[] {
  const yearSet = new Set((facets.years || []).map((y) => y.trim()).filter(Boolean))
  const tagList = (facets.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean)
  const tagMode = facets.tagMatchMode ?? 'all'
  const authorSet = new Set((facets.authors || []).map((a) => a.trim().toLowerCase()).filter(Boolean))
  const sourceSet = new Set((facets.sources || []).map((s) => s.trim().toLowerCase()).filter(Boolean))

  let candidates = facets.dateWindow
    ? filterYearbookByDateWindow(items, facets.dateWindow)
    : [...items]

  if (
    yearSet.size === 0
    && tagList.length === 0
    && authorSet.size === 0
    && sourceSet.size === 0
  ) {
    return candidates
  }

  return candidates.filter((item) => {
    if (yearSet.size > 0) {
      const y = /^(\d{4})/.exec((item.date || '').trim())?.[1] ?? ''
      if (!yearSet.has(y)) return false
    }
    if (authorSet.size > 0) {
      const author = (item.author || '').trim().toLowerCase()
      if (!authorSet.has(author)) return false
    }
    if (sourceSet.size > 0) {
      const source = (item.sourceLabel || '').trim().toLowerCase()
      if (!sourceSet.has(source)) return false
    }
    if (tagList.length > 0) {
      const itemTags = new Set((item.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean))
      if (tagMode === 'any') {
        if (!tagList.some((t) => itemTags.has(t))) return false
      } else {
        if (!tagList.every((t) => itemTags.has(t))) return false
      }
    }
    return true
  })
}

export type YearbookRelevanceTier = 'high' | 'medium' | 'low'

export interface YearbookRelevanceTierGroup<T extends YearbookSearchable = YearbookSearchable> {
  tier: YearbookRelevanceTier
  count: number
  items: YearbookWeightedSearchResult<T>[]
}

export function groupSearchResultsByRelevanceTier<T extends YearbookSearchable>(
  results: readonly YearbookWeightedSearchResult<T>[],
  thresholds: { highMin?: number; mediumMin?: number } = {},
): YearbookRelevanceTierGroup<T>[] {
  const highMin = thresholds.highMin ?? 8
  const mediumMin = thresholds.mediumMin ?? 4

  const groups: Record<YearbookRelevanceTier, YearbookWeightedSearchResult<T>[]> = {
    high: [],
    medium: [],
    low: [],
  }

  for (const res of results) {
    if (res.score >= highMin) groups.high.push(res)
    else if (res.score >= mediumMin) groups.medium.push(res)
    else groups.low.push(res)
  }

  return (['high', 'medium', 'low'] as const).map((tier) => ({
    tier,
    count: groups[tier].length,
    items: groups[tier],
  }))
}

export interface YearbookSpellingReplacement {
  original: string
  suggestion: string
  distance: number
}

export interface YearbookDidYouMeanResult {
  originalQuery: string
  suggestedQuery: string | null
  replacements: YearbookSpellingReplacement[]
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
    const ca = a.charCodeAt(i - 1)
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]
  }
  return prev[n]
}

function extractCorpusVocabulary<T extends YearbookSearchable>(items: readonly T[]): string[] {
  const vocab = new Set<string>()
  for (const item of items) {
    for (const tag of item.tags || []) {
      const t = tag.trim()
      if (t) vocab.add(t)
    }
    if (item.location?.trim()) vocab.add(item.location.trim())
    if (item.author?.trim()) vocab.add(item.author.trim())
    const titleWords = (item.title || '')
      .split(/[\s,，。、;；:：!！?？/\\|()（）]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2)
    for (const w of titleWords) vocab.add(w)
  }
  return Array.from(vocab).sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

export function suggestYearbookDidYouMean<T extends YearbookSearchable>(
  items: readonly T[],
  query: string,
  options: { maxDistance?: number } = {},
): YearbookDidYouMeanResult {
  const originalQuery = query.trim()
  if (!originalQuery) {
    return { originalQuery, suggestedQuery: null, replacements: [] }
  }

  const maxDistance = options.maxDistance ?? 2
  const vocab = extractCorpusVocabulary(items)
  const vocabLower = vocab.map((v) => v.toLowerCase())

  const tokens = originalQuery.split(/\s+/).filter(Boolean)
  const replacements: YearbookSpellingReplacement[] = []
  const rebuilt: string[] = []

  for (const token of tokens) {
    const lower = token.toLowerCase()
    const exactOrSub = vocabLower.some((v) => v === lower || v.includes(lower))
    if (exactOrSub) {
      rebuilt.push(token)
      continue
    }

    let bestIdx = -1
    let bestDist = Infinity
    for (let i = 0; i < vocabLower.length; i++) {
      const candidate = vocabLower[i]
      if (Math.abs(candidate.length - lower.length) > maxDistance) continue
      const dist = levenshteinDistance(lower, candidate)
      if (dist > 0 && dist <= maxDistance && dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }

    if (bestIdx >= 0) {
      const suggestion = vocab[bestIdx]
      replacements.push({ original: token, suggestion, distance: bestDist })
      rebuilt.push(suggestion)
    } else {
      rebuilt.push(token)
    }
  }

  return {
    originalQuery,
    suggestedQuery: replacements.length > 0 ? rebuilt.join(' ') : null,
    replacements,
  }
}

export interface YearbookSimilarityCluster<T extends YearbookSearchable = YearbookSearchable> {
  primary: T
  related: T[]
  maxSimilarity: number
}

export interface YearbookClusteringOptions {
  threshold?: number
}

function itemFeatureSet(item: YearbookSearchable): Set<string> {
  const features = new Set<string>()
  for (const tag of item.tags || []) {
    const t = tag.trim().toLowerCase()
    if (t) features.add(`tag:${t}`)
  }
  if (item.location?.trim()) features.add(`loc:${item.location.trim().toLowerCase()}`)
  if (item.date?.trim()) features.add(`date:${item.date.trim().slice(0, 7)}`)
  const titleTokens = (item.title || '')
    .toLowerCase()
    .split(/[\s,，。、;；:：!！?？/\\|()（）]+/)
    .map((w) => w.trim())
    .filter(Boolean)
  for (const w of titleTokens) features.add(`w:${w}`)
  return features
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0
  let intersection = 0
  for (const x of a) {
    if (b.has(x)) intersection++
  }
  const union = a.size + b.size - intersection
  return union === 0 ? 0 : intersection / union
}

export function clusterYearbookResultsBySimilarity<T extends YearbookSearchable>(
  items: readonly T[],
  options: YearbookClusteringOptions = {},
): YearbookSimilarityCluster<T>[] {
  const threshold = options.threshold ?? 0.5
  const clusters: { primary: T; features: Set<string>; related: T[]; maxSimilarity: number }[] = []

  for (const item of items) {
    const features = itemFeatureSet(item)
    let matchedCluster: (typeof clusters)[number] | null = null
    let bestSim = 0

    for (const cluster of clusters) {
      const sim = jaccardSimilarity(features, cluster.features)
      if (sim >= threshold && sim > bestSim) {
        bestSim = sim
        matchedCluster = cluster
      }
    }

    if (matchedCluster) {
      matchedCluster.related.push(item)
      if (bestSim > matchedCluster.maxSimilarity) {
        matchedCluster.maxSimilarity = Number(bestSim.toFixed(3))
      }
    } else {
      clusters.push({
        primary: item,
        features,
        related: [],
        maxSimilarity: 1,
      })
    }
  }

  return clusters.map(({ primary, related, maxSimilarity }) => ({
    primary,
    related,
    maxSimilarity,
  }))
}

export type YearbookQueryCompletionKind = 'tag' | 'location' | 'author' | 'title'

export interface YearbookQueryCompletion {
  value: string
  kind: YearbookQueryCompletionKind
  count: number
  completedQuery: string
}

export function completeYearbookQueryPrefix<T extends YearbookSearchable>(
  items: readonly T[],
  partialQuery: string,
  limit = 8,
): YearbookQueryCompletion[] {
  const trimmed = partialQuery.trimStart()
  if (!trimmed || limit <= 0) return []

  const lastSpaceIdx = trimmed.lastIndexOf(' ')
  const prefixContext = lastSpaceIdx >= 0 ? trimmed.slice(0, lastSpaceIdx + 1) : ''
  const activeToken = lastSpaceIdx >= 0 ? trimmed.slice(lastSpaceIdx + 1) : trimmed
  if (!activeToken) return []

  let kindFilter: YearbookQueryCompletionKind | null = null
  let operatorPrefix = ''
  let needle = activeToken

  const opMatch = /^(tag|location|loc|author):(.*)$/i.exec(activeToken)
  if (opMatch) {
    const op = opMatch[1].toLowerCase()
    kindFilter = op === 'tag' ? 'tag' : op === 'author' ? 'author' : 'location'
    operatorPrefix = `${opMatch[1]}:`
    needle = opMatch[2]
  }

  const needleLower = needle.toLowerCase()
  const counts = new Map<string, { value: string; kind: YearbookQueryCompletionKind; count: number }>()

  const record = (value: string | undefined, kind: YearbookQueryCompletionKind) => {
    const clean = (value || '').trim()
    if (!clean) return
    if (kindFilter && kind !== kindFilter) return
    const key = `${kind}:${clean.toLowerCase()}`
    const existing = counts.get(key)
    if (existing) existing.count += 1
    else counts.set(key, { value: clean, kind, count: 1 })
  }

  for (const item of items) {
    for (const tag of item.tags || []) record(tag, 'tag')
    record(item.location, 'location')
    record(item.author, 'author')
    record(item.title, 'title')
  }

  const candidates: YearbookQueryCompletion[] = []
  for (const entry of counts.values()) {
    const lower = entry.value.toLowerCase()
    if (needleLower && !lower.startsWith(needleLower) && !lower.includes(needleLower)) continue
    candidates.push({
      value: entry.value,
      kind: entry.kind,
      count: entry.count,
      completedQuery: `${prefixContext}${operatorPrefix}${entry.value}`,
    })
  }

  candidates.sort((a, b) => {
    const aStarts = needleLower ? (a.value.toLowerCase().startsWith(needleLower) ? 0 : 1) : 0
    const bStarts = needleLower ? (b.value.toLowerCase().startsWith(needleLower) ? 0 : 1) : 0
    if (aStarts !== bStarts) return aStarts - bStarts
    if (b.count !== a.count) return b.count - a.count
    return a.value.localeCompare(b.value, 'zh-CN')
  })

  return candidates.slice(0, limit)
}
