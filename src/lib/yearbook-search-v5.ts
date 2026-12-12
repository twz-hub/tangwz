import {
  parseYearbookSearchQuery,
  resolveSeasonFromMonth,
  yearbookSeasonLabels,
  yearbookSourceLabels,
  type YearbookSearchable,
  type YearbookSeason,
  type YearbookSource,
} from './yearbook.ts'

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
