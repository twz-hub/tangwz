interface SeriesEntry { slug: string; title: string; isCurrent?: boolean }
interface SavedPosition { ratio: number; updatedAt: number }
type PositionReader = (slug: string) => { record: SavedPosition | null; sessionOnly: boolean }

/** Read only the explicit directory (current plus at most twelve summaries).
 * Missing/evicted memory is not evidence that an article is unread, and a
 * scroll position at the end is not a completion event. Never writes memory.
 */
export function deriveBlogSeriesProgress(posts: readonly SeriesEntry[], read: PositionReader) {
  const seen = new Set<string>()
  let sessionOnly = false
  let unavailable = false
  const items = posts.slice(0, 13).filter(post => {
    if (!post || typeof post.slug !== 'string' || !post.slug || post.slug.length > 200 || seen.has(post.slug)) return false
    seen.add(post.slug)
    return true
  }).map(post => {
    let record: SavedPosition | null = null
    let failed = false
    try {
      const saved = read(post.slug)
      sessionOnly ||= saved.sessionOnly
      const value = saved.record
      if (value && Number.isFinite(value.ratio) && value.ratio >= 0 && value.ratio <= 1
        && Number.isSafeInteger(value.updatedAt) && value.updatedAt >= 0) record = value
    } catch { unavailable = true; failed = true }
    return { ...post, record, percent: record ? Math.round(record.ratio * 100) : null, unavailable: failed }
  })
  const resume = items.filter(item => !item.isCurrent && item.record && item.record.ratio < 1)
    .sort((a, b) => b.record!.updatedAt - a.record!.updatedAt || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))[0] ?? null
  const explore = items.find(item => !item.isCurrent && !item.record && !item.unavailable) ?? null
  return { items, total: items.length, recorded: items.filter(item => item.record).length, resume, explore, sessionOnly, unavailable }
}
