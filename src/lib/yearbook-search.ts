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
  parseYearbookSearchQuery,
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
