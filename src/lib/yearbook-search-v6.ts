import {
  parseYearbookSearchQuery,
  type YearbookSavedSearch,
  type YearbookSearchable,
} from './yearbook.ts'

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
