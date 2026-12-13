import {
  highlightYearbookText,
  type YearbookHighlightSegment,
  type YearbookSavedSearch,
  type YearbookSearchable,
} from './yearbook.ts'
import {
  buildYearbookHighlightedSnippet,
  toggleYearbookFilterToken,
  type YearbookHighlightedSnippet,
} from './yearbook-search-v7.ts'
import { expandYearbookQueryTerms } from './yearbook-search-v8.ts'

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
