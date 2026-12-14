import { parseBlogCollectionTag, validCollectionSlug, type BlogCollection } from './blog-collections-minimal.ts'

interface CollectionDirectoryPost { slug: string; title: string; tags: string; created_at: number }

/** A topic directory, not an editorial chapter order. Uses the loaded window
 * only; canonical collection keys merge the two supported series colon forms. */
export function loadedBlogCollectionDirectory<T extends CollectionDirectoryPost>(posts: readonly T[], tag: string): T[] {
  const key = parseBlogCollectionTag(tag)?.key
  if (!key) return []
  const seen = new Set<string>()
  return posts.filter(post => {
    if (!validCollectionSlug(post.slug) || seen.has(post.slug)) return false
    seen.add(post.slug)
    return typeof post.tags === 'string' && post.tags.length <= 1_000 && post.tags.split(',').some(raw => parseBlogCollectionTag(raw)?.key === key)
  }).sort((a, b) => {
    const stamp = (value: number) => Number.isSafeInteger(value) && value >= 0 && !Number.isNaN(new Date(value).getTime()) ? value : Infinity
    const aDate = stamp(a.created_at), bDate = stamp(b.created_at)
    return (aDate === bDate ? 0 : aDate < bDate ? -1 : 1) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
  })
}

/** Local catalog browsing never changes the article query or loads another page. */
export function browseBlogCollections(
  groups: readonly BlogCollection[],
  options: { kind: 'all' | 'series' | 'column'; query: string; order: 'loaded' | 'count' },
): BlogCollection[] {
  if (options.query.length > 80) return []
  const query = options.query.trim().normalize('NFKC').toLowerCase()
  const result = groups.filter(group => (options.kind === 'all' || group.kind === options.kind)
    && group.name.normalize('NFKC').toLowerCase().includes(query))
  return options.order === 'count' ? result.sort((a, b) => b.count - a.count) : result
}

