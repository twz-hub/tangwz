import type { YearbookSearchable } from './yearbook.ts'
import {
  searchYearbookV10,
  type YearbookSearchOptionsV10,
  type YearbookSearchResultV10,
} from './yearbook-search-v10.ts'

export interface ParsedYearbookQueryV11 {
  raw: string
  terms: string[]
  phrases: string[]
  tagFilter: string | null
  authorFilter: string | null
  locationFilter: string | null
  effectiveQuery: string
}

export interface YearbookPeriodGroupV11<T extends YearbookSearchable> {
  period: string
  count: number
  results: YearbookSearchResultV10<T>[]
}

export interface YearbookSearchResponseV11<T extends YearbookSearchable> {
  parsed: ParsedYearbookQueryV11
  results: YearbookSearchResultV10<T>[]
  groups: YearbookPeriodGroupV11<T>[]
  total: number
}

export function parseYearbookQueryV11(raw: string): ParsedYearbookQueryV11 {
  const trimmed = raw.trim()
  const phrases: string[] = []
  const terms: string[] = []
  let tagFilter: string | null = null
  let authorFilter: string | null = null
  let locationFilter: string | null = null

  const tokenRegex = /"([^"]+)"|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = tokenRegex.exec(trimmed)) !== null) {
    if (match[1]) {
      phrases.push(match[1].trim())
      continue
    }
    const token = match[2]
    if (token.startsWith('tag:') && token.length > 4) {
      tagFilter = token.slice(4)
    } else if (token.startsWith('author:') && token.length > 7) {
      authorFilter = token.slice(7)
    } else if (token.startsWith('location:') && token.length > 9) {
      locationFilter = token.slice(9)
    } else {
      terms.push(token)
    }
  }

  const effectiveQuery = [...phrases, ...terms].join(' ').trim()
  return {
    raw,
    terms,
    phrases,
    tagFilter,
    authorFilter,
    locationFilter,
    effectiveQuery,
  }
}

export function groupYearbookResultsByPeriodV11<T extends YearbookSearchable>(
  results: YearbookSearchResultV10<T>[],
): YearbookPeriodGroupV11<T>[] {
  const map = new Map<string, YearbookSearchResultV10<T>[]>()
  for (const r of results) {
    const period = r.item.date && r.item.date.length >= 7 ? r.item.date.slice(0, 7) : 'unknown'
    const list = map.get(period) ?? []
    list.push(r)
    map.set(period, list)
  }

  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([period, groupResults]) => ({
      period,
      count: groupResults.length,
      results: groupResults,
    }))
}

export function searchYearbookEntriesV11<T extends YearbookSearchable>(
  items: T[],
  query: string,
  options: YearbookSearchOptionsV10 = {},
): YearbookSearchResponseV11<T> {
  const parsed = parseYearbookQueryV11(query)
  const mergedOptions: YearbookSearchOptionsV10 = {
    ...options,
    author: options.author ?? parsed.authorFilter ?? undefined,
    location: options.location ?? parsed.locationFilter ?? undefined,
  }

  let results = searchYearbookV10(items, parsed.effectiveQuery, mergedOptions)

  if (parsed.tagFilter) {
    const tagLower = parsed.tagFilter.toLowerCase()
    results = results.filter((r) =>
      (r.item.tags ?? []).some((t) => t.toLowerCase() === tagLower),
    )
  }

  if (parsed.phrases.length > 0) {
    results = results.filter((r) => {
      const haystack = `${r.item.title ?? ''} ${r.item.content ?? ''} ${r.item.location ?? ''}`.toLowerCase()
      return parsed.phrases.every((p) => haystack.includes(p.toLowerCase()))
    })
  }

  const groups = groupYearbookResultsByPeriodV11(results)
  return {
    parsed,
    results,
    groups,
    total: results.length,
  }
}
