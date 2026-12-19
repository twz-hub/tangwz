export interface GuestbookLinkageQuery {
  place?: string
  date?: string
  highlight?: string
}

export interface GuestbookLinkageMessage {
  id?: string | number
  nickname?: string
  content?: string
  created_at?: string | number
}

/** Format epoch milliseconds as the visitor's local calendar date for cross-page links. */
export function formatGuestbookDateKey(timestamp: number): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return ''
  const date = new Date(timestamp)
  const year = date.getFullYear()
  if (!Number.isFinite(date.getTime()) || year < 1 || year > 9999) return ''
  return `${String(year).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Match a public guestbook item against date/place/text context from another visitor page. */
export function matchesGuestbookLinkage(
  message: GuestbookLinkageMessage,
  query: GuestbookLinkageQuery,
  dismissed = false,
): boolean {
  if (dismissed) return false
  const place = (query.place || '').trim().toLowerCase()
  const date = (query.date || '').trim().toLowerCase()
  const highlight = (query.highlight || '').trim().toLowerCase()
  const nickname = (message.nickname || '').toLowerCase()
  const content = (message.content || '').toLowerCase()
  const rawTimestamp = typeof message.created_at === 'number'
    ? message.created_at
    : typeof message.created_at === 'string' && message.created_at.trim() ? Number(message.created_at) : NaN
  const created = formatGuestbookDateKey(rawTimestamp).toLowerCase()
  const id = String(message.id ?? '').toLowerCase()
  return Boolean(
    (place && content.includes(place))
    || (date && created === date)
    || (highlight && (id === highlight || nickname.includes(highlight) || content.includes(highlight)))
  )
}

export type GuestbookReplyFacet = 'all' | 'with-replies' | 'without-replies'
export type GuestbookSearchScope = 'all' | 'author' | 'reply'

export interface GuestbookFilterMessage {
  id: number
  nickname: string
  content: string
  created_at: number
  parent_id?: number | null
}

/** Filter a previously grouped list, never regroup a reply whose ancestor is hidden. */
export function selectVisibleGuestbookThreads<T extends GuestbookFilterMessage>(
  grouped: { topLevel: readonly T[]; repliesByParent: Readonly<Record<number, readonly T[]>> },
  isVisible: (message: T) => boolean,
): { topLevel: T[]; repliesByParent: Record<number, T[]>; messages: T[] } {
  const topLevel = grouped.topLevel.filter(isVisible)
  const repliesByParent: Record<number, T[]> = {}
  const messages: T[] = []

  for (const root of topLevel) {
    const replies = grouped.repliesByParent[root.id] ?? []
    const byId = new Map(replies.map((reply) => [reply.id, reply]))
    const visibility = new Map<number, boolean>([[root.id, true]])
    const visiting = new Set<number>()
    const individuallyVisible = new Set(replies.filter(isVisible).map((reply) => reply.id))

    function hasVisibleParents(reply: T): boolean {
      if (visibility.has(reply.id)) return visibility.get(reply.id)!
      if (!individuallyVisible.has(reply.id) || visiting.has(reply.id)) return false
      visiting.add(reply.id)
      const parentId = reply.parent_id
      const parent = typeof parentId === 'number' ? byId.get(parentId) : undefined
      const visible = parentId === root.id || (parent !== undefined && hasVisibleParents(parent))
      visiting.delete(reply.id)
      visibility.set(reply.id, visible)
      return visible
    }

    const visibleReplies = replies.filter(hasVisibleParents)
    repliesByParent[root.id] = visibleReplies
    messages.push(root, ...visibleReplies)
  }
  return { topLevel, repliesByParent, messages }
}

export interface GuestbookLocalDateRange {
  valid: boolean
  error: string
  fromInclusive: number | null
  toExclusive: number | null
}

export interface GuestbookThreadFilterOptions<T extends GuestbookFilterMessage> {
  dateFrom?: string
  dateTo?: string
  replyFacet?: GuestbookReplyFacet
  author?: string | null
  query?: string
  searchScope?: GuestbookSearchScope
  repliesFor?: (rootId: number) => readonly T[]
}

function parseLocalDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null

  const check = new Date(0)
  check.setUTCFullYear(year, month - 1, day)
  check.setUTCHours(0, 0, 0, 0)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
  return { year, month, day }
}

function localCalendarDayStart(parts: { year: number; month: number; day: number }, dayOffset = 0): number {
  const date = new Date(0)
  date.setFullYear(parts.year, parts.month - 1, parts.day + dayOffset)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** Inclusive local calendar dates, represented as a half-open timestamp interval. */
export function resolveGuestbookLocalDateRange(dateFrom = '', dateTo = ''): GuestbookLocalDateRange {
  const fromParts = dateFrom ? parseLocalDateParts(dateFrom) : null
  const toParts = dateTo ? parseLocalDateParts(dateTo) : null
  if ((dateFrom && !fromParts) || (dateTo && !toParts)) {
    return {
      valid: false,
      error: '日期无效，请选择有效的本地日历日期。',
      fromInclusive: null,
      toExclusive: null,
    }
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    return {
      valid: false,
      error: '起始日期不能晚于结束日期；请调整日期范围。',
      fromInclusive: null,
      toExclusive: null,
    }
  }
  return {
    valid: true,
    error: '',
    fromInclusive: fromParts ? localCalendarDayStart(fromParts) : null,
    toExclusive: toParts ? localCalendarDayStart(toParts, 1) : null,
  }
}

function matchesLocalDateRange(message: GuestbookFilterMessage, range: GuestbookLocalDateRange): boolean {
  if (!range.valid) return false
  if (range.fromInclusive !== null && message.created_at < range.fromInclusive) return false
  if (range.toExclusive !== null && message.created_at >= range.toExclusive) return false
  return true
}

/** Applies the page-level thread facets conjunctively; repliesFor must contain only displayable replies. */
export function filterGuestbookThreads<T extends GuestbookFilterMessage>(
  messages: readonly T[],
  options: GuestbookThreadFilterOptions<T> = {},
): T[] {
  const range = resolveGuestbookLocalDateRange(options.dateFrom ?? '', options.dateTo ?? '')
  if (!range.valid) return []

  const author = options.author ?? null
  const query = (options.query ?? '').trim().toLowerCase()
  const searchScope = options.searchScope ?? 'all'
  const replyFacet = options.replyFacet ?? 'all'
  const repliesFor = options.repliesFor ?? (() => [])

  return messages.filter((message) => {
    if (!matchesLocalDateRange(message, range)) return false
    if (author && (message.nickname.trim() || '匿名') !== author) return false

    const replies = repliesFor(message.id)
    if (replyFacet === 'with-replies' && replies.length === 0) return false
    if (replyFacet === 'without-replies' && replies.length > 0) return false
    if (!query) return true

    const rootMatchesAuthor = (message.nickname.trim() || '匿名').toLowerCase().includes(query)
    const rootMatchesContent = message.content.toLowerCase().includes(query)
    const replyMatchesAuthor = replies.some((reply) => (reply.nickname.trim() || '匿名').toLowerCase().includes(query))
    const replyMatchesContent = replies.some((reply) => reply.content.toLowerCase().includes(query))
    if (searchScope === 'author') return rootMatchesAuthor || replyMatchesAuthor
    if (searchScope === 'reply') return replyMatchesAuthor || replyMatchesContent
    return rootMatchesAuthor || rootMatchesContent || replyMatchesAuthor || replyMatchesContent
  })
}
