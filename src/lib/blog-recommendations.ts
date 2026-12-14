import { parseBlogCollectionTag } from './blog-collections-minimal.ts'

function recommendationSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200
    && value.trim() === value && value !== '.' && value !== '..' && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value)
}
type ParsedCollectionTag = NonNullable<ReturnType<typeof parseBlogCollectionTag>>
interface RecommendationPost {
  slug: string
  title: string
  tags: string
  created_at?: number
}

function recommendationTags(tags: unknown): { collections: Map<string, ParsedCollectionTag>; topics: Set<string> } {
  const collections = new Map<string, ParsedCollectionTag>()
  const topics = new Set<string>()
  if (typeof tags !== 'string' || tags.length > 1_000) return { collections, topics }
  for (const raw of tags.split(',')) {
    const tag = raw.trim()
    if (!tag) continue
    const parsed = parseBlogCollectionTag(tag)
    if (parsed) collections.set(parsed.key, parsed)
    else topics.add(tag)
  }
  return { collections, topics }
}

/** At most 12 already-loaded public summaries in, 3 recommendations out.
 * Shared collection identity outranks ordinary topics; namespaced tags are not
 * double-counted as topics. No title/body scanning, dates or authors inferred.
 * Ties use valid publication dates newest first then code-point slug order.
 */
export function rankLoadedBlogRecommendations<T extends RecommendationPost>(
  current: { slug: string; tags: string }, loaded: readonly T[],
): { post: T; reason: string }[] {
  if (!recommendationSlug(current.slug)) return []
  const tags = recommendationTags(current.tags)
  const seen = new Set([current.slug])
  const ranked: { post: T; sharedCollections: number; sharedTopics: number; date: number; reason: string }[] = []
  for (const post of loaded.slice(0, 12)) {
    if (!post || !recommendationSlug(post.slug) || seen.has(post.slug)) continue
    seen.add(post.slug)
    const candidate = recommendationTags(post.tags)
    const shared = [...candidate.collections.keys()].filter(key => tags.collections.has(key)).sort()
    const sharedTopics = [...candidate.topics].filter(tag => tags.topics.has(tag)).length
    if (!shared.length && !sharedTopics) continue
    const primary = tags.collections.get(shared[0] ?? '')
    const date = typeof post.created_at === 'number' && Number.isSafeInteger(post.created_at)
      && post.created_at >= 0 && !Number.isNaN(new Date(post.created_at).getTime()) ? post.created_at : -1
    ranked.push({ post, sharedCollections: shared.length, sharedTopics, date,
      reason: primary ? `同${primary.kindLabel} · ${primary.name}` : `${sharedTopics} 个共同主题标签` })
  }
  return ranked.sort((a, b) => b.sharedCollections - a.sharedCollections || b.sharedTopics - a.sharedTopics
    || b.date - a.date || (a.post.slug < b.post.slug ? -1 : a.post.slug > b.post.slug ? 1 : 0))
    .slice(0, 3).map(({ post, reason }) => ({ post, reason }))
}
