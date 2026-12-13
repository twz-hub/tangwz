import {
  highlightYearbookText,
  type YearbookHighlightSegment,
  type YearbookSavedSearch,
  type YearbookSearchable,
} from './yearbook.ts'
import {
  expandYearbookTagGroups,
  filterYearbookByDateRange,
  type YearbookSavedSearchPresetV9,
} from './yearbook-search-v9.ts'

export interface YearbookSavedPresetV10 extends YearbookSavedSearchPresetV9 {
  category: 'time' | 'tag' | 'author' | 'custom'
}

export interface YearbookFacetScoreBreakdown {
  exactScore: number
  fuzzyScore: number
  tagGroupScore: number
  facetBoost: number
  totalScore: number
}

export interface YearbookContextualSnippetV10 {
  text: string
  segments: YearbookHighlightSegment[]
  matchedTerms: string[]
  truncatedStart: boolean
  truncatedEnd: boolean
}

export interface YearbookSearchResultV10<T extends YearbookSearchable> {
  item: T
  score: number
  breakdown: YearbookFacetScoreBreakdown
  snippet: YearbookContextualSnippetV10
}

export interface YearbookSearchOptionsV10 {
  fromDate?: string
  toDate?: string
  author?: string
  location?: string
  minPhotos?: number
  maxSnippetLength?: number
}

export function buildDefaultYearbookPresetsV10(): YearbookSavedPresetV10[] {
  return [
    {
      id: 'preset-photos',
      label: '有图回忆',
      query: 'has:photo',
      pinned: true,
      usageCount: 0,
      lastUsedAt: '',
      category: 'custom',
      sortMode: 'relevance',
      createdAt: Date.UTC(2026, 0, 1),
    },
    {
      id: 'preset-outdoor',
      label: '户外踏青',
      query: 'tag:春游',
      pinned: false,
      usageCount: 0,
      lastUsedAt: '',
      category: 'tag',
      sortMode: 'relevance',
      createdAt: Date.UTC(2026, 0, 1),
    },
    {
      id: 'preset-food',
      label: '美食探店',
      query: 'tag:奶茶',
      pinned: false,
      usageCount: 0,
      lastUsedAt: '',
      category: 'tag',
      sortMode: 'relevance',
      createdAt: Date.UTC(2026, 0, 1),
    },
  ]
}

export function upsertYearbookSavedPresetV10(
  presets: ReadonlyArray<YearbookSavedPresetV10>,
  input: {
    id?: string
    label: string
    query: string
    pinned?: boolean
    category?: YearbookSavedPresetV10['category']
  },
): YearbookSavedPresetV10[] {
  const label = input.label.trim()
  const query = input.query.trim().replace(/\s+/g, ' ')
  if (!label || !query) return [...presets]

  const normQuery = query.toLowerCase()
  const existingIndex = presets.findIndex(
    (p) => (input.id && p.id === input.id) || p.query.trim().toLowerCase() === normQuery,
  )

  if (existingIndex >= 0) {
    const existing = presets[existingIndex]!
    const updated: YearbookSavedPresetV10 = {
      ...existing,
      label,
      query,
      pinned: input.pinned ?? existing.pinned,
      category: input.category ?? existing.category,
    }
    return presets.map((p, idx) => (idx === existingIndex ? updated : p))
  }

  const created: YearbookSavedPresetV10 = {
    id: input.id?.trim() || `preset-${presets.length + 1}`,
    label,
    query,
    pinned: Boolean(input.pinned),
    usageCount: 0,
    lastUsedAt: '',
    category: input.category ?? 'custom',
    sortMode: 'relevance',
    createdAt: Date.UTC(2026, 0, 1),
  }
  return [...presets, created]
}

export function recordYearbookPresetUsageV10(
  presets: ReadonlyArray<YearbookSavedPresetV10>,
  id: string,
  usedAtIso: string,
): YearbookSavedPresetV10[] {
  return presets.map((p) =>
    p.id === id
      ? {
          ...p,
          usageCount: p.usageCount + 1,
          lastUsedAt: usedAtIso,
        }
      : p,
  )
}

export function rankYearbookSavedPresetsV10(
  presets: ReadonlyArray<YearbookSavedSearch & { usageCount?: number; lastUsedAt?: string }>,
): Array<YearbookSavedSearch & { usageCount?: number; lastUsedAt?: string }> {
  return [...presets].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    const usageDiff = (b.usageCount ?? 0) - (a.usageCount ?? 0)
    if (usageDiff !== 0) return usageDiff
    return a.label.localeCompare(b.label)
  })
}

function fuzzySubsequenceScore(haystack: string, needle: string): number {
  const h = haystack.toLowerCase()
  const n = needle.toLowerCase()
  if (!n) return 0
  if (h.includes(n)) return 1

  let hi = 0
  let ni = 0
  let matched = 0
  while (hi < h.length && ni < n.length) {
    if (h[hi] === n[ni]) {
      matched += 1
      ni += 1
    }
    hi += 1
  }
  if (ni < n.length) return 0
  return Math.min(0.85, matched / Math.max(h.length, n.length))
}

export function scoreYearbookItemV10(
  item: YearbookSearchable,
  query: string,
  options: YearbookSearchOptionsV10 = {},
): YearbookFacetScoreBreakdown {
  const rawTerms = query
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)

  const expandedTags = expandYearbookTagGroups(rawTerms)
  const title = item.title.toLowerCase()
  const excerpt = (item.excerpt ?? '').toLowerCase()
  const content = (item.content ?? '').toLowerCase()
  const location = (item.location ?? '').toLowerCase()
  const itemTagsLower = (item.tags ?? []).map((t) => t.toLowerCase())

  let exactScore = 0
  let fuzzyScore = 0

  for (const term of rawTerms) {
    const lower = term.toLowerCase()
    if (title.includes(lower)) exactScore += 10
    if (excerpt.includes(lower)) exactScore += 6
    if (content.includes(lower)) exactScore += 4
    if (location.includes(lower)) exactScore += 5
    if (itemTagsLower.some((t) => t === lower)) exactScore += 8

    const bestFuzzy = Math.max(
      fuzzySubsequenceScore(title, lower),
      fuzzySubsequenceScore(excerpt, lower),
      fuzzySubsequenceScore(location, lower),
    )
    if (bestFuzzy > 0 && bestFuzzy < 1) {
      fuzzyScore += Math.round(bestFuzzy * 5)
    }
  }

  let tagGroupScore = 0
  for (const expanded of expandedTags) {
    const lower = expanded.toLowerCase()
    if (itemTagsLower.includes(lower) && !rawTerms.some((t) => t.toLowerCase() === lower)) {
      tagGroupScore += 4
    }
  }

  let facetBoost = 0
  if (options.author && (item.author ?? '').toLowerCase() === options.author.trim().toLowerCase()) {
    facetBoost += 3
  }
  if (options.location && (item.location ?? '').toLowerCase().includes(options.location.trim().toLowerCase())) {
    facetBoost += 3
  }
  const photoCount =
    item.photoCount ??
    (Array.isArray((item as unknown as { photos?: unknown[] }).photos)
      ? (item as unknown as { photos: unknown[] }).photos.length
      : 0)
  if (typeof options.minPhotos === 'number' && photoCount >= options.minPhotos) {
    facetBoost += 2
  }

  const totalScore = exactScore + fuzzyScore + tagGroupScore + facetBoost
  return {
    exactScore,
    fuzzyScore,
    tagGroupScore,
    facetBoost,
    totalScore,
  }
}

export function extractYearbookContextualSnippetV10(
  item: YearbookSearchable,
  terms: ReadonlyArray<string>,
  maxLength = 72,
): YearbookContextualSnippetV10 {
  const source = (item.content ?? '').trim() || (item.excerpt ?? '').trim() || item.title.trim()
  const cleanTerms = terms.map((t) => t.trim()).filter(Boolean)
  const matchedTerms = cleanTerms.filter((t) =>
    source.toLowerCase().includes(t.toLowerCase()),
  )

  if (!source) {
    return {
      text: '',
      segments: [],
      matchedTerms: [],
      truncatedStart: false,
      truncatedEnd: false,
    }
  }

  let start = 0
  if (matchedTerms.length > 0) {
    const firstIdx = source.toLowerCase().indexOf(matchedTerms[0]!.toLowerCase())
    if (firstIdx > Math.floor(maxLength / 3)) {
      start = Math.max(0, firstIdx - Math.floor(maxLength / 4))
    }
  }

  const end = Math.min(source.length, start + maxLength)
  const sliced = source.slice(start, end)
  const truncatedStart = start > 0
  const truncatedEnd = end < source.length
  const display = `${truncatedStart ? '…' : ''}${sliced}${truncatedEnd ? '…' : ''}`

  return {
    text: display,
    segments: highlightYearbookText(display, cleanTerms.join(' ')),
    matchedTerms,
    truncatedStart,
    truncatedEnd,
  }
}

export function searchYearbookV10<T extends YearbookSearchable>(
  items: ReadonlyArray<T>,
  query: string,
  options: YearbookSearchOptionsV10 = {},
): Array<YearbookSearchResultV10<T>> {
  const dateFiltered = filterYearbookByDateRange(items, options.fromDate, options.toDate)
  const terms = query
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)

  const results: Array<YearbookSearchResultV10<T>> = []
  for (const item of dateFiltered) {
    if (
      options.author &&
      (item.author ?? '').toLowerCase() !== options.author.trim().toLowerCase()
    ) {
      continue
    }
    const photoCount =
      item.photoCount ??
      (Array.isArray((item as unknown as { photos?: unknown[] }).photos)
        ? (item as unknown as { photos: unknown[] }).photos.length
        : 0)
    if (
      typeof options.minPhotos === 'number' &&
      photoCount < options.minPhotos
    ) {
      continue
    }

    const breakdown = scoreYearbookItemV10(item, query, options)
    if (terms.length > 0 && breakdown.totalScore <= breakdown.facetBoost) {
      continue
    }

    results.push({
      item,
      score: breakdown.totalScore,
      breakdown,
      snippet: extractYearbookContextualSnippetV10(
        item,
        terms,
        options.maxSnippetLength ?? 72,
      ),
    })
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return b.item.date.localeCompare(a.item.date)
  })
}
