export type YearbookSource = 'diary' | 'daily' | 'album' | 'moment'
export type YearbookSortMode = 'date-desc' | 'date-asc' | 'relevance' | 'photos-desc'
export type YearbookSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export const yearbookSourceLabels: Record<YearbookSource, string> = {
  diary: '我们的日记',
  daily: '日常碎片',
  album: '照片夹',
  moment: '我们的动态',
}

export const yearbookSeasonLabels: Record<YearbookSeason, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
}

export interface ParsedYearbookQuery {
  raw: string
  keywords: string[]
  exactPhrases: string[]
  tags: string[]
  excludedKeywords: string[]
  excludedTags: string[]
  author?: string
  source?: YearbookSource
  month?: string
  hasPhotos?: boolean
  dateFrom?: string
  dateTo?: string
  season?: YearbookSeason
  minPhotos?: number
}

export interface YearbookSearchable {
  key?: string
  source?: YearbookSource
  title: string
  excerpt?: string
  content?: string
  date: string
  author?: string
  location?: string
  tags?: string[]
  sourceLabel?: string
  photoCount?: number
}

export interface YearbookHighlightSegment {
  text: string
  matched: boolean
}

export interface YearbookSavedSearch {
  id: string
  label: string
  query: string
  sortMode: YearbookSortMode
  pinned?: boolean
  createdAt: number
}

export interface YearbookSearchStats {
  totalItems: number
  matchedItems: number
  matchRatePct: number
  totalPhotos: number
  bySeason: Record<'spring' | 'summer' | 'autumn' | 'winter', number>
  bySource: Record<YearbookSource, number>
  topMatchedTags: Array<{ tag: string; count: number }>
}

export const DEFAULT_YEARBOOK_SEARCH_PRESETS: ReadonlyArray<YearbookSavedSearch> = [
  {
    id: 'preset-spring-photos',
    label: '🌸 春日出游含图',
    query: 'season:spring has:photo',
    sortMode: 'date-desc',
    pinned: true,
    createdAt: 0,
  },
  {
    id: 'preset-multi-photos',
    label: '🖼️ 多图高光相册',
    query: 'photos:>=3',
    sortMode: 'photos-desc',
    pinned: true,
    createdAt: 0,
  },
  {
    id: 'preset-diary-select',
    label: '📖 我们的日记精选',
    query: 'source:diary',
    sortMode: 'date-desc',
    pinned: true,
    createdAt: 0,
  },
  {
    id: 'preset-summer-memory',
    label: '☀️ 夏日回忆',
    query: 'season:summer',
    sortMode: 'date-desc',
    pinned: false,
    createdAt: 0,
  },
]

const SOURCE_ALIASES: Record<string, YearbookSource> = {
  diary: 'diary',
  '我们的日记': 'diary',
  '日记': 'diary',
  daily: 'daily',
  '日常碎片': 'daily',
  '日常': 'daily',
  album: 'album',
  '照片夹': 'album',
  '相册': 'album',
  moment: 'moment',
  '我们的动态': 'moment',
  '动态': 'moment',
}

const SEASON_ALIASES: Record<string, YearbookSeason> = {
  spring: 'spring',
  '春': 'spring',
  '春季': 'spring',
  '春天': 'spring',
  summer: 'summer',
  '夏': 'summer',
  '夏季': 'summer',
  '夏天': 'summer',
  autumn: 'autumn',
  fall: 'autumn',
  '秋': 'autumn',
  '秋季': 'autumn',
  '秋天': 'autumn',
  winter: 'winter',
  '冬': 'winter',
  '冬季': 'winter',
  '冬天': 'winter',
}

function normalizeMonthValue(raw: string): string | undefined {
  const cleaned = raw.trim().replace(/月$/, '')
  if (!/^\d{1,2}$/.test(cleaned)) return undefined
  const num = Number(cleaned)
  if (!Number.isInteger(num) || num < 1 || num > 12) return undefined
  return String(num).padStart(2, '0')
}

function normalizeDateToken(raw: string): string | undefined {
  const cleaned = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned) || /^\d{4}-\d{2}$/.test(cleaned)) {
    return cleaned
  }
  return undefined
}

function normalizeMinPhotos(raw: string): number | undefined {
  const cleaned = raw.trim().replace(/^(?:>=|>|=)/, '').replace(/\+$/, '')
  if (!/^\d+$/.test(cleaned)) return undefined
  const num = Number(cleaned)
  if (!Number.isInteger(num) || num < 0) return undefined
  return num
}

export function resolveSeasonFromMonth(month?: string): YearbookSeason | undefined {
  if (!month) return undefined
  const num = Number(month)
  if (num >= 3 && num <= 5) return 'spring'
  if (num >= 6 && num <= 8) return 'summer'
  if (num >= 9 && num <= 11) return 'autumn'
  if (num === 12 || num === 1 || num === 2) return 'winter'
  return undefined
}

export function parseYearbookSearchQuery(query: string): ParsedYearbookQuery {
  const raw = query ?? ''
  const keywords: string[] = []
  const exactPhrases: string[] = []
  const tags: string[] = []
  const excludedKeywords: string[] = []
  const excludedTags: string[] = []
  const keywordSet = new Set<string>()
  const exactPhraseSet = new Set<string>()
  const tagSet = new Set<string>()
  const exKeywordSet = new Set<string>()
  const exTagSet = new Set<string>()
  let author: string | undefined
  let source: YearbookSource | undefined
  let month: string | undefined
  let hasPhotos: boolean | undefined
  let dateFrom: string | undefined
  let dateTo: string | undefined
  let season: YearbookSeason | undefined
  let minPhotos: number | undefined

  const trimmed = raw.trim()
  if (!trimmed) {
    return { raw, keywords, exactPhrases, tags, excludedKeywords, excludedTags }
  }

  const remainder = trimmed.replace(/"([^"]+)"|'([^']+)'/g, (_, dq: string | undefined, sq: string | undefined) => {
    const phrase = (dq ?? sq ?? '').trim().toLowerCase()
    if (phrase && !exactPhraseSet.has(phrase)) {
      exactPhraseSet.add(phrase)
      exactPhrases.push(phrase)
    }
    return ' '
  })

  const tokens = remainder.split(/\s+/).filter(Boolean)
  for (const token of tokens) {
    const lower = token.toLowerCase()

    if ((lower.startsWith('-#') || lower.startsWith('!#')) && lower.length > 2) {
      const tag = lower.slice(2).replace(/^[#.,!?，。！？]+|[#.,!?，。！？]+$/g, '')
      if (tag && !exTagSet.has(tag)) {
        exTagSet.add(tag)
        excludedTags.push(tag)
      }
      continue
    }

    if ((lower.startsWith('-tag:') || lower.startsWith('!tag:')) && lower.length > 5) {
      const tag = lower.slice(5).replace(/^#+/, '').trim()
      if (tag && !exTagSet.has(tag)) {
        exTagSet.add(tag)
        excludedTags.push(tag)
      }
      continue
    }

    if (lower.startsWith('#') && lower.length > 1) {
      const tag = lower.slice(1).replace(/^[#.,!?，。！？]+|[#.,!?，。！？]+$/g, '')
      if (tag && !tagSet.has(tag)) {
        tagSet.add(tag)
        tags.push(tag)
      }
      continue
    }

    const colonIdx = lower.indexOf(':')
    if (colonIdx > 0 && colonIdx < lower.length - 1) {
      const prefix = lower.slice(0, colonIdx)
      const val = lower.slice(colonIdx + 1)

      if (prefix === 'tag') {
        const tag = val.replace(/^#+/, '').trim()
        if (tag && !tagSet.has(tag)) {
          tagSet.add(tag)
          tags.push(tag)
        }
        continue
      }

      if (prefix === 'author' || prefix === 'by') {
        if (val) author = val
        continue
      }

      if (prefix === 'source') {
        const mapped = SOURCE_ALIASES[val]
        if (mapped) {
          source = mapped
          continue
        }
      }

      if (prefix === 'month') {
        const normMonth = normalizeMonthValue(val)
        if (normMonth) {
          month = normMonth
          continue
        }
      }

      if (prefix === 'has' && (val === 'photo' || val === 'photos' || val === 'image' || val === 'images')) {
        hasPhotos = true
        continue
      }

      if (prefix === 'from' || prefix === 'after' || prefix === 'since') {
        const normDate = normalizeDateToken(val)
        if (normDate) {
          dateFrom = normDate
          continue
        }
      }

      if (prefix === 'to' || prefix === 'before' || prefix === 'until') {
        const normDate = normalizeDateToken(val)
        if (normDate) {
          dateTo = normDate
          continue
        }
      }

      if (prefix === 'season') {
        const mappedSeason = SEASON_ALIASES[val]
        if (mappedSeason) {
          season = mappedSeason
          continue
        }
      }

      if (prefix === 'photos' || prefix === 'minphotos') {
        const count = normalizeMinPhotos(val)
        if (count !== undefined) {
          minPhotos = count
          if (count > 0) hasPhotos = true
          continue
        }
      }
    }

    if ((lower.startsWith('-') || lower.startsWith('!')) && lower.length > 1) {
      const exKw = lower.slice(1).trim()
      if (exKw && !exKeywordSet.has(exKw)) {
        exKeywordSet.add(exKw)
        excludedKeywords.push(exKw)
      }
      continue
    }

    if (!keywordSet.has(lower)) {
      keywordSet.add(lower)
      keywords.push(lower)
    }
  }

  const result: ParsedYearbookQuery = {
    raw,
    keywords,
    exactPhrases,
    tags,
    excludedKeywords,
    excludedTags,
  }
  if (author !== undefined) result.author = author
  if (source !== undefined) result.source = source
  if (month !== undefined) result.month = month
  if (hasPhotos !== undefined) result.hasPhotos = hasPhotos
  if (dateFrom !== undefined) result.dateFrom = dateFrom
  if (dateTo !== undefined) result.dateTo = dateTo
  if (season !== undefined) result.season = season
  if (minPhotos !== undefined) result.minPhotos = minPhotos
  return result
}

function collectCandidateTags(item: YearbookSearchable): string[] {
  const result = new Set<string>()
  for (const t of item.tags ?? []) {
    const clean = t.trim().replace(/^#+/, '').toLowerCase()
    if (clean) result.add(clean)
  }
  const text = `${item.title ?? ''} ${item.excerpt ?? ''} ${item.content ?? ''}`
  for (const match of text.matchAll(/#([^\s#.,!?，。！？]+)/g)) {
    const tag = match[1]?.trim().toLowerCase()
    if (tag) result.add(tag)
  }
  return [...result]
}

function resolveCandidateMonth(date: string): string | undefined {
  const m = /^\d{4}-(\d{2})/.exec(date ?? '')
  return m ? m[1] : undefined
}

function resolveCandidateSource(item: YearbookSearchable): YearbookSource | undefined {
  if (item.source) return item.source
  if (item.sourceLabel) {
    const mapped = SOURCE_ALIASES[item.sourceLabel.trim().toLowerCase()]
    if (mapped) return mapped
  }
  if (item.key) {
    const prefix = item.key.split(':')[0]?.toLowerCase()
    if (prefix && prefix in SOURCE_ALIASES) return SOURCE_ALIASES[prefix]
  }
  return undefined
}

export function scoreYearbookCandidate(item: YearbookSearchable, parsed: ParsedYearbookQuery): number {
  if (parsed.author) {
    const itemAuthor = (item.author ?? '').trim().toLowerCase()
    if (!itemAuthor || !itemAuthor.includes(parsed.author)) return 0
  }

  if (parsed.source) {
    const itemSource = resolveCandidateSource(item)
    if (itemSource !== parsed.source) return 0
  }

  const itemMonth = resolveCandidateMonth(item.date)
  if (parsed.month) {
    if (itemMonth !== parsed.month) return 0
  }

  if (parsed.season) {
    const itemSeason = resolveSeasonFromMonth(itemMonth)
    if (itemSeason !== parsed.season) return 0
  }

  if (parsed.dateFrom) {
    const itemDate = (item.date ?? '').trim()
    const cmpTarget = parsed.dateFrom.length === 7 ? `${parsed.dateFrom}-01` : parsed.dateFrom
    if (!itemDate || itemDate < cmpTarget) return 0
  }

  if (parsed.dateTo) {
    const itemDate = (item.date ?? '').trim()
    const cmpTarget = parsed.dateTo.length === 7 ? `${parsed.dateTo}-31` : parsed.dateTo
    if (!itemDate || itemDate > cmpTarget) return 0
  }

  const photoCount = Number.isFinite(item.photoCount) ? (item.photoCount ?? 0) : 0
  if (parsed.minPhotos !== undefined) {
    if (photoCount < parsed.minPhotos) return 0
  }

  if (parsed.hasPhotos) {
    if (photoCount <= 0) return 0
  }

  const candidateTags = collectCandidateTags(item)
  if (parsed.excludedTags && parsed.excludedTags.length > 0) {
    for (const exTag of parsed.excludedTags) {
      if (candidateTags.some((t) => t === exTag || t.includes(exTag))) return 0
    }
  }

  if (parsed.tags.length > 0) {
    for (const reqTag of parsed.tags) {
      const matched = candidateTags.some((t) => t === reqTag || t.includes(reqTag))
      if (!matched) return 0
    }
  }

  const titleLower = (item.title ?? '').toLowerCase()
  const locationLower = (item.location ?? '').toLowerCase()
  const sourceLabelLower = (
    item.sourceLabel ?? (item.source ? yearbookSourceLabels[item.source] : '') ?? ''
  ).toLowerCase()
  const excerptLower = (item.excerpt ?? '').toLowerCase()
  const contentLower = (item.content ?? '').toLowerCase()
  const dateLower = (item.date ?? '').toLowerCase()
  const authorLower = (item.author ?? '').toLowerCase()

  if (parsed.excludedKeywords && parsed.excludedKeywords.length > 0) {
    for (const exKw of parsed.excludedKeywords) {
      if (
        titleLower.includes(exKw) ||
        excerptLower.includes(exKw) ||
        contentLower.includes(exKw) ||
        locationLower.includes(exKw) ||
        authorLower.includes(exKw)
      ) {
        return 0
      }
    }
  }

  const photoBonus = Math.min(8, Math.max(0, photoCount))
  const tagFilterBonus = parsed.tags.length * 15

  if (parsed.keywords.length === 0 && parsed.exactPhrases.length === 0) {
    return 10 + tagFilterBonus + photoBonus
  }

  let totalScore = tagFilterBonus + photoBonus

  const terms = [...parsed.exactPhrases, ...parsed.keywords]
  for (const kw of terms) {
    let kwScore = 0

    if (titleLower.includes(kw)) {
      kwScore += 30
      if (titleLower === kw) kwScore += 15
      else if (titleLower.startsWith(kw)) kwScore += 6
    }

    if (candidateTags.some((t) => t === kw)) {
      kwScore += 25
    } else if (candidateTags.some((t) => t.includes(kw))) {
      kwScore += 20
    }

    if (locationLower && locationLower.includes(kw)) {
      kwScore += locationLower === kw ? 24 : 20
    }

    if (sourceLabelLower && sourceLabelLower.includes(kw)) {
      kwScore += 20
    }

    if (excerptLower && excerptLower.includes(kw)) {
      kwScore += 10
    }

    if (contentLower && contentLower.includes(kw)) {
      kwScore += 10
    }

    if (dateLower && dateLower.includes(kw)) {
      kwScore += 10
    }

    if (authorLower && authorLower.includes(kw)) {
      kwScore += 10
    }

    if (kwScore === 0) return 0
    totalScore += kwScore
  }

  return totalScore
}

function hasParsedFilter(parsed: ParsedYearbookQuery): boolean {
  return (
    parsed.keywords.length > 0 ||
    parsed.exactPhrases.length > 0 ||
    parsed.tags.length > 0 ||
    parsed.excludedKeywords.length > 0 ||
    parsed.excludedTags.length > 0 ||
    parsed.author !== undefined ||
    parsed.source !== undefined ||
    parsed.month !== undefined ||
    parsed.hasPhotos !== undefined ||
    parsed.dateFrom !== undefined ||
    parsed.dateTo !== undefined ||
    parsed.season !== undefined ||
    parsed.minPhotos !== undefined
  )
}

export function matchesYearbookQuery(item: YearbookSearchable, query: string): boolean {
  const q = query.trim()
  if (!q) return true
  const parsed = parseYearbookSearchQuery(q)
  const hasStructured =
    parsed.tags.length > 0 ||
    parsed.excludedKeywords.length > 0 ||
    parsed.excludedTags.length > 0 ||
    parsed.author !== undefined ||
    parsed.source !== undefined ||
    parsed.month !== undefined ||
    parsed.hasPhotos !== undefined ||
    parsed.dateFrom !== undefined ||
    parsed.dateTo !== undefined ||
    parsed.season !== undefined ||
    parsed.minPhotos !== undefined

  if (hasStructured || parsed.keywords.length > 1 || parsed.exactPhrases.length > 0) {
    return scoreYearbookCandidate(item, parsed) > 0
  }

  const lower = q.toLowerCase()
  const haystack = [
    item.title,
    item.excerpt,
    item.content,
    item.date,
    item.author,
    item.location,
    item.sourceLabel,
    ...(item.tags ?? []),
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase()
  return haystack.includes(lower) || scoreYearbookCandidate(item, parsed) > 0
}

export function filterYearbookCandidates<T extends YearbookSearchable>(
  items: readonly T[],
  query: string,
): T[] {
  const q = query.trim()
  if (!q) return [...items]
  return items.filter((item) => matchesYearbookQuery(item, q))
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function highlightYearbookText(text: string, query: string): YearbookHighlightSegment[] {
  if (!text) return [{ text: '', matched: false }]
  const parsed = parseYearbookSearchQuery(query ?? '')
  const terms = [...new Set([...parsed.exactPhrases, ...parsed.keywords, ...parsed.tags])]
    .map((t) => t.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)

  if (terms.length === 0) {
    return [{ text, matched: false }]
  }

  const pattern = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'gi')
  const segments: YearbookHighlightSegment[] = []
  let lastIndex = 0

  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    const matchedText = match[0]
    if (!matchedText) continue
    if (index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, index), matched: false })
    }
    segments.push({ text: matchedText, matched: true })
    lastIndex = index + matchedText.length
  }

  if (lastIndex === 0) {
    return [{ text, matched: false }]
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), matched: false })
  }
  return segments
}

export function buildYearbookSearchSnippet(
  text: string,
  query: string,
  maxLength = 72,
): { snippet: string; segments: YearbookHighlightSegment[]; matchedCount: number } {
  const cleanText = (text ?? '').replace(/\s+/g, ' ').trim()
  const safeMax = Math.max(16, Math.floor(maxLength))
  if (!cleanText) {
    return { snippet: '', segments: [{ text: '', matched: false }], matchedCount: 0 }
  }

  const parsed = parseYearbookSearchQuery(query ?? '')
  const terms = [...new Set([...parsed.exactPhrases, ...parsed.keywords, ...parsed.tags])]
    .map((t) => t.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)

  let windowText = cleanText
  if (cleanText.length > safeMax) {
    let firstMatchIdx = -1
    let firstMatchLen = 0
    if (terms.length > 0) {
      const pattern = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'i')
      const m = pattern.exec(cleanText)
      if (m && m.index !== undefined) {
        firstMatchIdx = m.index
        firstMatchLen = m[0]?.length ?? 0
      }
    }

    if (firstMatchIdx <= 0) {
      windowText = `${cleanText.slice(0, safeMax)}…`
    } else {
      const half = Math.max(4, Math.floor((safeMax - firstMatchLen) / 2))
      const start = Math.max(0, Math.min(firstMatchIdx - half, cleanText.length - safeMax))
      const end = Math.min(cleanText.length, start + safeMax)
      const prefix = start > 0 ? '…' : ''
      const suffix = end < cleanText.length ? '…' : ''
      windowText = `${prefix}${cleanText.slice(start, end)}${suffix}`
    }
  }

  const segments = highlightYearbookText(windowText, query)
  const matchedCount = segments.filter((s) => s.matched).length
  return { snippet: windowText, segments, matchedCount }
}

export function searchYearbookCandidates<T extends YearbookSearchable>(
  items: readonly T[],
  query: string,
  options?: { sort?: YearbookSortMode },
): T[] {
  const sortMode: YearbookSortMode = options?.sort ?? 'date-desc'
  const q = (query ?? '').trim()
  const parsed = parseYearbookSearchQuery(q)
  const hasFilter = q.length > 0 && hasParsedFilter(parsed)

  const scored: Array<{ item: T; score: number; index: number }> = []
  items.forEach((item, index) => {
    if (!hasFilter) {
      scored.push({ item, score: 10 + Math.min(8, Math.max(0, item.photoCount ?? 0)), index })
      return
    }
    const score = scoreYearbookCandidate(item, parsed)
    if (score > 0) {
      scored.push({ item, score, index })
    }
  })

  scored.sort((a, b) => {
    if (sortMode === 'relevance') {
      if (b.score !== a.score) return b.score - a.score
      const dateCmp = (b.item.date ?? '').localeCompare(a.item.date ?? '')
      if (dateCmp !== 0) return dateCmp
      return a.index - b.index
    }
    if (sortMode === 'photos-desc') {
      const photosA = a.item.photoCount ?? 0
      const photosB = b.item.photoCount ?? 0
      if (photosB !== photosA) return photosB - photosA
      const dateCmp = (b.item.date ?? '').localeCompare(a.item.date ?? '')
      if (dateCmp !== 0) return dateCmp
      return a.index - b.index
    }
    if (sortMode === 'date-asc') {
      const dateCmp = (a.item.date ?? '').localeCompare(b.item.date ?? '')
      if (dateCmp !== 0) return dateCmp
      const keyCmp = (a.item.key ?? '').localeCompare(b.item.key ?? '')
      if (keyCmp !== 0) return keyCmp
      return a.index - b.index
    }
    // default: 'date-desc'
    const dateCmp = (b.item.date ?? '').localeCompare(a.item.date ?? '')
    if (dateCmp !== 0) return dateCmp
    const keyCmp = (a.item.key ?? '').localeCompare(b.item.key ?? '')
    if (keyCmp !== 0) return keyCmp
    return a.index - b.index
  })

  return scored.map((entry) => entry.item)
}

export function extractYearbookSearchSuggestions(
  items: readonly YearbookSearchable[],
  limit = 6,
): { tags: string[]; authors: string[]; months: string[] } {
  const safeLimit = Math.max(1, Math.floor(limit))
  const tagCounts = new Map<string, { display: string; count: number }>()
  const authorCounts = new Map<string, { display: string; count: number }>()
  const monthSet = new Set<string>()

  for (const item of items) {
    for (const rawTag of item.tags ?? []) {
      const clean = rawTag.trim().replace(/^#+/, '')
      if (!clean) continue
      const key = clean.toLowerCase()
      const prev = tagCounts.get(key)
      tagCounts.set(key, { display: prev?.display ?? clean, count: (prev?.count ?? 0) + 1 })
    }
    const text = `${item.title ?? ''} ${item.excerpt ?? ''} ${item.content ?? ''}`
    for (const match of text.matchAll(/#([^\s#.,!?，。！？]+)/g)) {
      const clean = match[1]?.trim()
      if (!clean) continue
      const key = clean.toLowerCase()
      const prev = tagCounts.get(key)
      tagCounts.set(key, { display: prev?.display ?? clean, count: (prev?.count ?? 0) + 1 })
    }

    const rawAuthor = (item.author ?? '').trim()
    if (rawAuthor) {
      const key = rawAuthor.toLowerCase()
      const prev = authorCounts.get(key)
      authorCounts.set(key, { display: prev?.display ?? rawAuthor, count: (prev?.count ?? 0) + 1 })
    }

    const m = resolveCandidateMonth(item.date)
    if (m) monthSet.add(m)
  }

  const tags = [...tagCounts.values()]
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, safeLimit)
    .map((entry) => entry.display)

  const authors = [...authorCounts.values()]
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, safeLimit)
    .map((entry) => entry.display)

  const months = [...monthSet].sort((a, b) => a.localeCompare(b)).slice(0, 12)

  return { tags, authors, months }
}

export function recordYearbookSearchHistory(
  history: readonly string[],
  query: string,
  limit = 8,
): string[] {
  const safeLimit = Math.max(1, Math.floor(limit))
  const trimmed = (query ?? '').trim()
  const seen = new Set<string>()
  const next: string[] = []

  if (trimmed) {
    seen.add(trimmed.toLowerCase())
    next.push(trimmed)
  }

  for (const entry of history ?? []) {
    const clean = (entry ?? '').trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    next.push(clean)
    if (next.length >= safeLimit) break
  }

  return next.slice(0, safeLimit)
}

export function upsertYearbookSavedSearch(
  list: readonly YearbookSavedSearch[],
  item: {
    id?: string
    label: string
    query: string
    sortMode?: YearbookSortMode
    pinned?: boolean
  },
  nowMs = Date.now(),
): YearbookSavedSearch[] {
  const cleanLabel = (item.label ?? '').trim()
  const cleanQuery = (item.query ?? '').trim()
  if (!cleanLabel || !cleanQuery) return [...(list ?? [])]

  const targetId =
    item.id?.trim() ||
    `saved-${cleanQuery.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '') || nowMs}`

  const existingIdx = (list ?? []).findIndex(
    (entry) => entry.id === targetId || entry.query.trim().toLowerCase() === cleanQuery.toLowerCase(),
  )

  const record: YearbookSavedSearch = {
    id: existingIdx >= 0 ? list[existingIdx]!.id : targetId,
    label: cleanLabel,
    query: cleanQuery,
    sortMode: item.sortMode ?? (existingIdx >= 0 ? list[existingIdx]!.sortMode : 'date-desc'),
    pinned: item.pinned ?? (existingIdx >= 0 ? list[existingIdx]!.pinned : false),
    createdAt: nowMs,
  }

  const next = [...(list ?? [])]
  if (existingIdx >= 0) {
    next.splice(existingIdx, 1, record)
  } else {
    next.unshift(record)
  }

  return next.sort((a, b) => {
    const pinA = a.pinned ? 1 : 0
    const pinB = b.pinned ? 1 : 0
    if (pinB !== pinA) return pinB - pinA
    return b.createdAt - a.createdAt
  })
}

export function removeYearbookSavedSearch(
  list: readonly YearbookSavedSearch[],
  id: string,
): YearbookSavedSearch[] {
  return (list ?? []).filter((entry) => entry.id !== id)
}

export function buildYearbookSearchStats(
  items: readonly YearbookSearchable[],
  query: string,
): YearbookSearchStats {
  const totalItems = items.length
  const matched = searchYearbookCandidates(items, query)
  const matchedItems = matched.length
  const matchRatePct = totalItems > 0 ? Math.round((matchedItems / totalItems) * 100) : 0

  let totalPhotos = 0
  const bySeason: Record<'spring' | 'summer' | 'autumn' | 'winter', number> = {
    spring: 0,
    summer: 0,
    autumn: 0,
    winter: 0,
  }
  const bySource: Record<YearbookSource, number> = {
    diary: 0,
    daily: 0,
    album: 0,
    moment: 0,
  }
  const tagMap = new Map<string, { tag: string; count: number }>()

  for (const item of matched) {
    totalPhotos += Math.max(0, item.photoCount ?? 0)
    const month = resolveCandidateMonth(item.date)
    const season = resolveSeasonFromMonth(month)
    if (season) bySeason[season] += 1

    const src = resolveCandidateSource(item)
    if (src) bySource[src] += 1

    for (const t of collectCandidateTags(item)) {
      const prev = tagMap.get(t)
      tagMap.set(t, { tag: prev?.tag ?? t, count: (prev?.count ?? 0) + 1 })
    }
  }

  const topMatchedTags = [...tagMap.values()]
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 6)

  return {
    totalItems,
    matchedItems,
    matchRatePct,
    totalPhotos,
    bySeason,
    bySource,
    topMatchedTags,
  }
}

export interface YearbookPhoto { dataUrl: string; caption: string }
export interface YearbookRecord {
  key: string
  source: YearbookSource
  title: string
  date: string
  author: string
  content: string
  photos: YearbookPhoto[]
}

export interface YearbookOptions {
  year: number
  title: string
  names: readonly string[]
  records: YearbookRecord[]
}

export interface YearbookExportSummary {
  year: number
  title: string
  names: string[]
  filename: string
  recordCount: number
  sourceCounts: Record<YearbookSource, number>
  authorCounts: Array<{ author: string; count: number }>
  monthCounts: Array<{ month: string; label: string; count: number; photoCount: number }>
  totalPhotos: number
  inlinePhotoCount: number
  omittedPhotoCount: number
  textBytes: number
  inlinePhotoBytes: number
  largestRecordBytes: number
  csvPhotoPolicy: 'omitted-inline-image-data'
}

export const YEARBOOK_SELECTION_LIMIT = 20
export const YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES = 1_500_000

export class YearbookExportTooLargeError extends Error {
  readonly limitBytes: number
  readonly observedBytes: number
  readonly summary?: YearbookExportSummary

  constructor(limitBytes: number, observedBytes: number, summary?: YearbookExportSummary) {
    super(`导出内容至少为 ${observedBytes} 字节，超过 ${limitBytes} 字节上限`)
    this.name = 'YearbookExportTooLargeError'
    this.limitBytes = limitBytes
    this.observedBytes = observedBytes
    this.summary = summary
  }
}

export function isInlineYearbookPhoto(value: string): boolean {
  if (value.length > 400_000) return false
  const match = /^data:image\/(jpeg|png|webp|gif|avif);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2]!.length % 4 !== 0) return false
  let decoded: string
  try { decoded = atob(match[2]!) } catch { return false }
  if (match[1] === 'jpeg') return decoded.startsWith('\xff\xd8\xff')
  if (match[1] === 'png') return decoded.startsWith('\x89PNG\r\n\x1a\n')
  if (match[1] === 'webp') return decoded.startsWith('RIFF') && decoded.slice(8, 12) === 'WEBP'
  if (match[1] === 'gif') return decoded.startsWith('GIF87a') || decoded.startsWith('GIF89a')
  return decoded.slice(4, 8) === 'ftyp' && /avif|avis/.test(decoded.slice(8, 64))
}

export function sortYearbookRecords(records: YearbookRecord[]): YearbookRecord[] {
  return [...records].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function countYearbookUtf8Bytes(value: string): number {
  // Count without allocating a second, potentially oversized UTF-8 buffer.
  let bytes = 0
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code < 0x80) bytes++
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length
      && value.charCodeAt(index + 1) >= 0xdc00 && value.charCodeAt(index + 1) <= 0xdfff) {
      bytes += 4
      index++
    } else bytes += 3 // Includes the replacement character for a lone surrogate.
  }
  return bytes
}

/** A filename component, never a path; truncate by code point, not UTF-16 unit. */
export function sanitizeYearbookFilenamePart(value: string, maxLength = 60): string {
  const limit = Number.isFinite(maxLength) ? Math.max(1, Math.min(80, Math.floor(maxLength))) : 60
  const normalized = value.normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/g, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.{2,}/g, '.')
    .replace(/^[. ]+|[. ]+$/g, '')
  const safe = Array.from(normalized).slice(0, limit).join('').replace(/[. ]+$/g, '')
  if (!safe) return '年度回忆册'
  const deviceStem = safe.split('.')[0]!.replace(/[. ]+$/g, '')
  const windowsDeviceName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(deviceStem)
  return windowsDeviceName ? `_${safe}` : safe
}

function clampExportLimit(limitBytes: number): number {
  return Number.isFinite(limitBytes) ? Math.max(1, Math.min(YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES, Math.floor(limitBytes))) : YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES
}

function createBoundedExportWriter(limitBytes: number, summary: YearbookExportSummary, collectText = true) {
  const limit = clampExportLimit(limitBytes)
  const chunks: string[] = []
  let bytes = 0
  const append = (value: string): void => {
    const nextBytes = countYearbookUtf8Bytes(value)
    if (bytes + nextBytes > limit) throw new YearbookExportTooLargeError(limit, bytes + nextBytes, summary)
    bytes += nextBytes
    if (collectText) chunks.push(value)
  }
  const appendJsonString = (value: string): void => {
    append('"')
    let escaped = '', chunkBytes = 0
    const flush = (): void => {
      if (!escaped) return
      append(escaped)
      escaped = ''
      chunkBytes = 0
    }
    for (let index = 0; index < value.length; index++) {
      const code = value.charCodeAt(index)
      let chunk: string
      if (code === 0x22) chunk = '\\"'
      else if (code === 0x5c) chunk = '\\\\'
      else if (code === 0x08) chunk = '\\b'
      else if (code === 0x09) chunk = '\\t'
      else if (code === 0x0a) chunk = '\\n'
      else if (code === 0x0c) chunk = '\\f'
      else if (code === 0x0d) chunk = '\\r'
      else if (code < 0x20) chunk = `\\u${code.toString(16).padStart(4, '0')}`
      else if (code >= 0xd800 && code <= 0xdbff) {
        const next = value.charCodeAt(index + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          chunk = value[index]! + value[++index]!
        } else chunk = `\\u${code.toString(16)}`
      } else if (code >= 0xdc00 && code <= 0xdfff) chunk = `\\u${code.toString(16)}`
      else chunk = value[index]!
      escaped += chunk
      chunkBytes += countYearbookUtf8Bytes(chunk)
      if (chunkBytes >= 256) flush()
    }
    flush()
    append('"')
  }
  const appendJsonValue = (value: unknown, depth = 0): void => {
    if (value === null) { append('null'); return }
    if (typeof value === 'string') { appendJsonString(value); return }
    if (typeof value === 'number' || typeof value === 'boolean') { append(String(value)); return }
    if (Array.isArray(value)) {
      append('[')
      value.forEach((entry, index) => {
        append(index ? ',\n' : '\n')
        append('  '.repeat(depth + 1))
        appendJsonValue(entry, depth + 1)
      })
      if (value.length) { append('\n'); append('  '.repeat(depth)) }
      append(']')
      return
    }
    if (typeof value === 'object') {
      const entries = Object.entries(value)
      append('{')
      entries.forEach(([key, entry], index) => {
        append(index ? ',\n' : '\n')
        append('  '.repeat(depth + 1))
        appendJsonString(key)
        append(': ')
        appendJsonValue(entry, depth + 1)
      })
      if (entries.length) { append('\n'); append('  '.repeat(depth)) }
      append('}')
      return
    }
    throw new Error('导出内容包含不支持的数据类型')
  }
  const appendCsvFragment = (value: string): void => {
    let escaped = '', chunkBytes = 0
    for (const character of value) {
      const chunk = character === '"' ? '""' : character
      escaped += chunk
      chunkBytes += countYearbookUtf8Bytes(chunk)
      if (chunkBytes >= 256) {
        append(escaped)
        escaped = ''
        chunkBytes = 0
      }
    }
    if (escaped) append(escaped)
  }
  const appendCsvCell = (value: string | number): void => {
    const text = String(value)
    append('"')
    if (/^[\s﻿​-‏؜‪-‮⁦-⁩]*[=+@-]/.test(text)) append("'")
    appendCsvFragment(text)
    append('"')
  }
  const appendCsvJoinedCell = (values: readonly string[], separator: string): void => {
    const first = values.find((value) => Boolean(value))
    append('"')
    if (first && /^[\s﻿​-‏؜‪-‮⁦-⁩]*[=+@-]/.test(first)) append("'")
    let wroteValue = false
    for (const value of values) {
      if (!value) continue
      if (wroteValue) appendCsvFragment(separator)
      appendCsvFragment(value)
      wroteValue = true
    }
    append('"')
  }
  return { append, appendJsonString, appendJsonValue, appendCsvCell, appendCsvJoinedCell, finish: () => chunks.join(''), get bytes() { return bytes } }
}

export function escapeYearbookCsvCell(value: string | number): string {
  const text = String(value)
  const safe = /^[\s﻿​-‏؜‪-‮⁦-⁩]*[=+@-]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}


export interface YearbookStructuredExportOptions {
  includeInlinePhotos?: boolean
  includePhotoCaptions?: boolean
}

export function buildYearbookExportSummary(
  options: YearbookOptions,
  exportOptions: YearbookStructuredExportOptions = {},
): YearbookExportSummary {
  const includeInlinePhotos = exportOptions.includeInlinePhotos !== false
  const includePhotoCaptions = exportOptions.includePhotoCaptions !== false
  if (!options || typeof options !== 'object') throw new Error('回忆册导出参数格式无效')
  if (!Number.isInteger(options.year) || options.year < 1900 || options.year > 2199) throw new Error('请选择有效年份')
  if (typeof options.title !== 'string') throw new Error('回忆册标题格式无效')
  if (!Array.isArray(options.names) || options.names.some((name) => typeof name !== 'string')) throw new Error('回忆册署名格式无效')
  if (!Array.isArray(options.records)) throw new Error('回忆记录格式无效')
  if (!options.records.length || options.records.length > YEARBOOK_SELECTION_LIMIT) {
    throw new Error(`请选择 1 至 ${YEARBOOK_SELECTION_LIMIT} 条回忆`)
  }
  const seenKeys = new Set<string>()
  const sourceCounts: Record<YearbookSource, number> = { diary: 0, daily: 0, album: 0, moment: 0 }
  const authorCounts = new Map<string, number>()
  const monthCounts = new Map<string, { count: number; photoCount: number }>()
  let totalPhotos = 0
  let inlinePhotoCount = 0
  let omittedPhotoCount = 0
  let textBytes = 0
  let inlinePhotoBytes = 0
  let largestRecordBytes = 0

  for (const record of options.records) {
    if (!record || typeof record !== 'object') throw new Error('回忆记录格式无效')
    const source = record.source
    if (!['diary', 'daily', 'album', 'moment'].includes(source)) throw new Error('回忆来源无效')
    if (typeof record.key !== 'string' || !record.key.trim() || seenKeys.has(record.key)) {
      throw new Error('回忆标识无效或重复')
    }
    seenKeys.add(record.key)
    if (record.key.length > 160) throw new Error('回忆标识格式无效')
    if (typeof record.date !== 'string' || !isCalendarDate(record.date) || !record.date.startsWith(`${options.year}-`)) {
      throw new Error('回忆日期不属于选定年份')
    }
    const expectedKeyPrefix = `${source}:`
    const idText = record.key.startsWith(expectedKeyPrefix) ? record.key.slice(expectedKeyPrefix.length) : ''
    const id = Number(idText)
    if (!/^\d+$/.test(idText) || !Number.isSafeInteger(id) || id < 1 || String(id) !== idText) {
      throw new Error('回忆标识与来源不匹配')
    }
    if (!Array.isArray(record.photos) || typeof record.title !== 'string' || typeof record.author !== 'string' || typeof record.content !== 'string') {
      throw new Error('回忆内容格式无效')
    }
    sourceCounts[source] += 1
    const author = record.author.trim() || '未署名'
    authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1)
    const month = record.date.slice(5, 7)
    const monthBucket = monthCounts.get(month) ?? { count: 0, photoCount: 0 }
    monthBucket.count += 1
    monthBucket.photoCount += record.photos.length
    monthCounts.set(month, monthBucket)
    const recordTextBytes = countYearbookUtf8Bytes(record.title)
      + countYearbookUtf8Bytes(record.date) + countYearbookUtf8Bytes(record.author)
      + countYearbookUtf8Bytes(record.content) + 3
    let recordPhotoBytes = 0
    const includedCaptions: string[] = []
    totalPhotos += record.photos.length
    for (const photo of record.photos) {
      if (typeof photo?.caption !== 'string' || typeof photo?.dataUrl !== 'string') throw new Error('照片内容格式无效')
      if (isInlineYearbookPhoto(photo.dataUrl)) {
        if (includeInlinePhotos) {
          inlinePhotoCount += 1
          const bytes = countYearbookUtf8Bytes(photo.dataUrl)
          inlinePhotoBytes += bytes
          recordPhotoBytes += bytes
        } else omittedPhotoCount += 1
      } else omittedPhotoCount += 1
      if (includePhotoCaptions) includedCaptions.push(photo.caption)
    }
    if (includePhotoCaptions) {
      const joinedCaption = includedCaptions.filter(Boolean).join('；')
      const captionBytes = countYearbookUtf8Bytes(joinedCaption)
      textBytes += captionBytes
      recordPhotoBytes += captionBytes
    }
    textBytes += recordTextBytes
    largestRecordBytes = Math.max(largestRecordBytes, recordTextBytes + recordPhotoBytes)
  }

  const title = options.title || `${options.year} 年度回忆册`
  const filenameTitle = sanitizeYearbookFilenamePart(title)
  return {
    year: options.year,
    title,
    names: [...options.names],
    filename: `tangwz-yearbook-${options.year}-${filenameTitle}`,
    recordCount: options.records.length,
    sourceCounts,
    authorCounts: [...authorCounts.entries()]
      .map(([author, count]) => ({ author, count }))
      .sort((a, b) => b.count - a.count || a.author.localeCompare(b.author, 'zh-CN')),
    monthCounts: [...monthCounts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, bucket]) => ({ month, label: `${Number(month)}月`, ...bucket })),
    totalPhotos,
    inlinePhotoCount,
    omittedPhotoCount,
    textBytes,
    inlinePhotoBytes,
    largestRecordBytes,
    csvPhotoPolicy: 'omitted-inline-image-data',
  }
}

export function buildYearbookCsvExport(
  options: YearbookOptions,
  includePhotoCaptions = true,
  maxBytes = YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES,
): string {
  const summary = buildYearbookExportSummary(options, { includeInlinePhotos: false, includePhotoCaptions })
  const writer = createBoundedExportWriter(maxBytes, summary)
  writeYearbookCsv(writer, options, includePhotoCaptions)
  return writer.finish()
}

export function measureYearbookCsvExportBytes(
  options: YearbookOptions,
  includePhotoCaptions: boolean,
  maxBytes = YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES,
): number {
  const summary = buildYearbookExportSummary(options, { includeInlinePhotos: false, includePhotoCaptions })
  const writer = createBoundedExportWriter(maxBytes, summary, false)
  writeYearbookCsv(writer, options, includePhotoCaptions)
  return writer.bytes
}

function joinedYearbookCaptions(photos: readonly YearbookPhoto[]): string[] {
  return photos.map((photo) => photo.caption).filter(Boolean)
}

function writeYearbookCsv(
  writer: ReturnType<typeof createBoundedExportWriter>,
  options: YearbookOptions,
  includePhotoCaptions: boolean,
): void {
  writer.append('﻿')
  const headers = ['日期', '来源', '标题', '作者', '正文', '照片数', '可离线照片数', ...(includePhotoCaptions ? ['照片说明'] : [])]
  headers.forEach((header, index) => { if (index) writer.append(','); writer.appendCsvCell(header) })
  writer.append('\r\n')
  const rows = sortYearbookRecords(options.records)
  rows.forEach((record, rowIndex) => {
    if (rowIndex) writer.append('\r\n')
    const inlineCount = record.photos.reduce((count, photo) => count + Number(isInlineYearbookPhoto(photo.dataUrl)), 0)
    const cells: Array<string | number> = [
      record.date, yearbookSourceLabels[record.source], record.title, record.author, record.content,
      record.photos.length, inlineCount,
    ]
    cells.forEach((cell, index) => { if (index) writer.append(','); writer.appendCsvCell(cell) })
    if (includePhotoCaptions) {
      writer.append(',')
      writer.appendCsvJoinedCell(joinedYearbookCaptions(record.photos), '；')
    }
  })
}

export function buildYearbookJsonExport(
  options: YearbookOptions,
  includeInlinePhotos = true,
  maxBytes = YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES,
): string {
  const summary = buildYearbookExportSummary(options, { includeInlinePhotos, includePhotoCaptions: includeInlinePhotos })
  const writer = createBoundedExportWriter(maxBytes, summary)
  writeYearbookJson(writer, options, summary, includeInlinePhotos)
  return writer.finish()
}

export function measureYearbookJsonExportBytes(
  options: YearbookOptions,
  includeInlinePhotos: boolean,
  maxBytes = YEARBOOK_STRUCTURED_EXPORT_LIMIT_BYTES,
): number {
  const summary = buildYearbookExportSummary(options, { includeInlinePhotos, includePhotoCaptions: includeInlinePhotos })
  const writer = createBoundedExportWriter(maxBytes, summary, false)
  writeYearbookJson(writer, options, summary, includeInlinePhotos)
  return writer.bytes
}

function writeYearbookJson(
  writer: ReturnType<typeof createBoundedExportWriter>,
  options: YearbookOptions,
  summary: YearbookExportSummary,
  includeInlinePhotos: boolean,
): void {
  const records = sortYearbookRecords(options.records)
  writer.append('{\n  "format": ')
  writer.appendJsonString('tangwz-yearbook-selection')
  writer.append(',\n  "version": 1,\n  "summary": ')
  writer.appendJsonValue(summary, 1)
  writer.append(',\n  "records": [')
  records.forEach((record, index) => {
    writer.append(index ? ',\n' : '\n')
    writer.append('    {\n      "key": ')
    writer.appendJsonString(record.key)
    writer.append(',\n      "source": ')
    writer.appendJsonString(record.source)
    writer.append(',\n      "title": ')
    writer.appendJsonString(record.title)
    writer.append(',\n      "date": ')
    writer.appendJsonString(record.date)
    writer.append(',\n      "author": ')
    writer.appendJsonString(record.author)
    writer.append(',\n      "content": ')
    writer.appendJsonString(record.content)
    writer.append(',\n      "photos": [')
    record.photos.forEach((photo, photoIndex) => {
      writer.append(photoIndex ? ',\n' : '\n')
      writer.append('        {\n          "caption": ')
      writer.appendJsonString(includeInlinePhotos ? photo.caption : '')
      writer.append(',\n          "dataUrl": ')
      const includedOffline = includeInlinePhotos && isInlineYearbookPhoto(photo.dataUrl)
      if (includedOffline) writer.appendJsonString(photo.dataUrl)
      else writer.append('null')
      writer.append(',\n          "includedOffline": ')
      writer.append(includedOffline ? 'true' : 'false')
      writer.append('\n        }')
    })
    if (record.photos.length) writer.append('\n      ')
    writer.append(']\n    }')
  })
  if (records.length) writer.append('\n  ')
  writer.append(']\n}')
}

export function buildYearbookHtml(options: YearbookOptions): string {
  const { year, title, names, records } = options
  if (!Number.isInteger(year) || year < 1900 || year > 2199) throw new Error('请选择有效年份')
  if (!records.length || records.length > YEARBOOK_SELECTION_LIMIT) throw new Error(`请选择 1 至 ${YEARBOOK_SELECTION_LIMIT} 条回忆`)
  if (records.some((record) => !isCalendarDate(record.date) || !record.date.startsWith(`${year}-`))) {
    throw new Error('回忆日期不属于选定年份')
  }
  const ordered = sortYearbookRecords(records)
  const tocItems = ordered.map((record, index) =>
    `<li><a href="#memory-${index + 1}"><span class="toc-idx">${String(index + 1).padStart(2, '0')}</span><span class="toc-name">${escapeHtml(record.title)}</span><time class="toc-date">${escapeHtml(record.date)}</time></a></li>`
  ).join('\n')
  const articles = ordered.map((record, index) => {
    const inlinePhotos = record.photos.filter((photo) => isInlineYearbookPhoto(photo.dataUrl))
    const omitted = record.photos.length - inlinePhotos.length
    const photos = inlinePhotos.map((photo) => `<figure><img src="${escapeHtml(photo.dataUrl)}" alt="${escapeHtml(photo.caption || '这一刻')}" />${photo.caption ? `<figcaption>${escapeHtml(photo.caption)}</figcaption>` : ''}</figure>`).join('\n')
    return `<article id="memory-${index + 1}" class="memory">
<p class="memory-meta"><span class="memory-idx">${String(index + 1).padStart(2, '0')}</span><time>${escapeHtml(record.date)}</time><span class="memory-source">${escapeHtml(yearbookSourceLabels[record.source] ?? '')}</span><span>${escapeHtml(record.author)}</span></p>
<h2>${escapeHtml(record.title)}</h2>
${record.content ? `<p class="memory-content">${escapeHtml(record.content)}</p>` : ''}
${photos ? `<div class="photos${inlinePhotos.length === 1 ? ' single' : ''}">${photos}</div>` : ''}
${omitted ? `<p class="omitted">${omitted} 张远程或不可嵌入的照片未纳入离线册。</p>` : ''}
</article>`
  }).join('\n')
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" />
<title>${escapeHtml(title || `${year} 年度回忆册`)}</title>
<style>
*{box-sizing:border-box}html{color:#243830;background:#ebe7dc;font:16px/1.9 Georgia,'Songti SC',SimSun,serif;letter-spacing:0}body{max-width:860px;margin:0 auto;padding:44px 52px;background:#fcfaf5}h1,h2,p{margin-top:0}h1{margin-bottom:18px;font-size:34px;font-weight:400;line-height:1.45;color:#243830;overflow-wrap:anywhere}h2{margin-bottom:14px;font-size:23px;font-weight:400;line-height:1.55;color:#243830;overflow-wrap:anywhere}.cover{padding:48px 36px;margin-bottom:34px;text-align:center;border:1px solid #cfc9b8;box-shadow:inset 0 0 0 5px #fcfaf5,inset 0 0 0 6px #d5cfbe}.year{display:inline-block;margin-bottom:18px;padding:3px 14px;border:1px solid #b8c4bc;border-radius:999px;font-size:13px;letter-spacing:.16em;color:#435c51}.names{margin-bottom:10px;color:#354f45;font-size:17px;overflow-wrap:anywhere}.count{margin:0;font-size:12px;letter-spacing:.06em;color:#4a5d54}.toc{margin:0 0 22px;padding:16px 0 26px;border-bottom:1px solid #d7d2c4}.toc-title{margin:0 0 12px;font-size:12px;letter-spacing:.16em;color:#435c51}.toc-list{list-style:none;padding:0;margin:0;display:grid;gap:4px}.toc-list a{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:6px 4px;color:#243830;text-decoration:none;border-bottom:1px dotted #d7d2c4;font-size:14px}.toc-list a:hover{background:#f3efe4}.toc-idx,.toc-date{font:12px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace;color:#4a5d54;font-variant-numeric:tabular-nums}.toc-name{overflow-wrap:anywhere}.memory{padding:34px 0;border-bottom:1px solid #dcd7c9}.memory-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-bottom:10px;color:#435c51;font-size:12px}.memory-idx{font:600 12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;color:#3d594d;letter-spacing:.06em}.memory-source{padding:1px 9px;border-radius:999px;background:#ebe8de;border:1px solid #cfc9b8;color:#2e473d;font-size:11px}.memory-content{max-width:66ch;color:#2f433b;line-height:1.95;white-space:pre-wrap;overflow-wrap:anywhere}.photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 18px;margin-top:24px}.photos.single{grid-template-columns:minmax(0,1fr)}figure{margin:0;padding:10px;background:#fff;border:1px solid #e3ded1;break-inside:avoid}img{display:block;width:100%;height:auto;max-height:440px;object-fit:contain}figcaption{margin-top:9px;color:#435c51;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.7}.omitted,.footer{font:12px/1.75 system-ui,sans-serif;color:#5f4d36}.footer{margin-top:18px;padding-top:22px;border-top:3px double #cfc9b8;text-align:center;color:#4a5d54}.memory:last-of-type{border-bottom:0}@media(max-width:600px){body{padding:20px 16px}.cover{padding:30px 18px}h1{font-size:26px}.photos{grid-template-columns:minmax(0,1fr)}}@media print{@page{size:A4;margin:18mm}html,body{background:#fff}body{max-width:none;padding:0}.cover{break-after:page;min-height:150mm;display:flex;flex-direction:column;justify-content:center}.toc{break-after:page}.memory{padding:16px 0 24px}h2,.memory-meta{break-after:avoid}.memory-content{orphans:3;widows:3}.photos{grid-template-columns:repeat(2,minmax(0,1fr))}.photos.single{grid-template-columns:minmax(0,1fr)}img{max-height:120mm}.footer{margin-top:15mm}}
</style></head><body>
<header class="cover"><p class="year">${year}</p><h1>${escapeHtml(title || `${year} 年度回忆册`)}</h1><p class="names">${names.map(escapeHtml).join(' &amp; ')}</p><p class="count">${ordered.length} 段一起走过的时光</p></header>
<nav class="toc" aria-label="本册目录"><p class="toc-title">本册目录</p><ol class="toc-list">${tocItems}</ol></nav>
${articles}
<footer class="footer">私密回忆册 · 仅包含手动选中的记录与可离线保存的照片 · ${names.map(escapeHtml).join(' &amp; ')}</footer>
</body></html>`
}


export interface YearbookSearchMonthBucket {
  month: string
  label: string
  count: number
  photoCount: number
}

export function toggleYearbookSavedSearchPin(
  list: ReadonlyArray<YearbookSavedSearch>,
  id: string,
): YearbookSavedSearch[] {
  const next = list.map((item) =>
    item.id === id ? { ...item, pinned: !item.pinned } : item,
  )
  return next.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
}

export function buildYearbookSearchMonthSummary(
  items: ReadonlyArray<YearbookSearchable>,
  query: string,
): YearbookSearchMonthBucket[] {
  const matched = searchYearbookCandidates(items, query)
  const buckets = new Map<string, YearbookSearchMonthBucket>()
  for (const item of matched) {
    const m = resolveCandidateMonth(item.date ?? '') ?? '00'
    const existing = buckets.get(m)
    const photos = Number.isFinite(item.photoCount) ? (item.photoCount ?? 0) : 0
    if (existing) {
      existing.count += 1
      existing.photoCount += photos
    } else {
      buckets.set(m, {
        month: m,
        label: m === '00' ? '未知月份' : `${Number(m)}月`,
        count: 1,
        photoCount: photos,
      })
    }
  }
  return [...buckets.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export interface YearbookSharedFilters {
  source: 'all' | YearbookSource
  month: 'all' | string
  onlyWithPhotos: boolean
}

export function createDefaultYearbookFilters(): YearbookSharedFilters {
  return {
    source: 'all',
    month: 'all',
    onlyWithPhotos: false,
  }
}

export function hasActiveYearbookFilters(filters: YearbookSharedFilters): boolean {
  return filters.source !== 'all' || filters.month !== 'all' || filters.onlyWithPhotos
}

export function filterYearbookTimelineAndWall<T extends { source: YearbookSource; date: string; photoCount: number }>(
  entries: T[],
  filters: YearbookSharedFilters,
): T[] {
  return entries.filter((entry) => {
    if (filters.source !== 'all' && entry.source !== filters.source) return false
    if (filters.month !== 'all' && entry.date.slice(5, 7) !== filters.month) return false
    if (filters.onlyWithPhotos && entry.photoCount <= 0) return false
    return true
  })
}
