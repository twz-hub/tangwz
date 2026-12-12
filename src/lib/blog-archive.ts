export interface ArchivePostLike {
  slug?: unknown
  created_at?: unknown
}

export interface BlogArchiveMonth {
  month: number
  count: number
}

export interface BlogArchiveYear {
  year: number
  count: number
  months: BlogArchiveMonth[]
}

export interface BlogArchiveFilter {
  year: number | null
  month: number | null
}

function postDate(value: unknown): Date | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  // Match PostSummary and the list's existing browser-local date display: the
  // Worker stores milliseconds, never strings or guessed Unix-second values.
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Convert one summary timestamp to a local calendar bucket, or omit it safely. */
export function getBlogArchiveDate(value: unknown): { year: number; month: number } | null {
  const date = postDate(value)
  if (!date) return null
  return { year: date.getFullYear(), month: date.getMonth() + 1 }
}

/**
 * Summarise only the summaries supplied by the caller. Duplicate slugs count
 * once, and malformed dates do not become a fictional year or month.
 */
export function summarizeBlogArchive(posts: readonly ArchivePostLike[]): BlogArchiveYear[] {
  const years = new Map<number, number[]>()
  const seen = new Set<string>()
  for (const post of posts) {
    const slug = typeof post.slug === 'string' && post.slug ? post.slug : null
    if (slug && seen.has(slug)) continue
    if (slug) seen.add(slug)
    const date = getBlogArchiveDate(post.created_at)
    if (!date) continue
    const months = years.get(date.year) ?? Array.from({ length: 12 }, () => 0)
    months[date.month - 1]++
    years.set(date.year, months)
  }
  return [...years.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, months]) => ({ year, count: months.reduce((sum, count) => sum + count, 0), months: months.map((count, index) => ({ month: index + 1, count })) }))
}

export function archiveMonths(posts: readonly ArchivePostLike[], year: number | null): BlogArchiveMonth[] {
  const summary = summarizeBlogArchive(posts)
  if (year !== null) return summary.find(item => item.year === year)?.months ?? Array.from({ length: 12 }, (_, index) => ({ month: index + 1, count: 0 }))
  const months = Array.from({ length: 12 }, () => 0)
  for (const item of summary) item.months.forEach(({ month, count }) => { months[month - 1] += count })
  return months.map((count, index) => ({ month: index + 1, count }))
}

export function matchesBlogArchiveFilter(post: ArchivePostLike, filter: BlogArchiveFilter): boolean {
  const date = getBlogArchiveDate(post.created_at)
  return Boolean(date && (filter.year === null || date.year === filter.year) && (filter.month === null || date.month === filter.month))
}
