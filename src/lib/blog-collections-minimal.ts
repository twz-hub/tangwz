/** Cold BlogList collection namespace helpers. Keep this independent of article
 * recommendation scoring so collection browsing does not consume article-route budget.
 */
const PREFIXES = [
  { prefix: '系列:', kind: 'series' as const, label: '系列' as const },
  { prefix: '系列：', kind: 'series' as const, label: '系列' as const },
  { prefix: '专栏:', kind: 'column' as const, label: '专栏' as const },
]
const MAX_NAME = 80


export function parseBlogCollectionTag(value: unknown) {
  if (typeof value !== 'string') return null
  const tag = value.trim()
  if (/[\u0000-\u001F\u007F]/.test(tag)) return null
  for (const { prefix, kind, label: kindLabel } of PREFIXES) {
    if (!tag.startsWith(prefix)) continue
    const name = tag.slice(prefix.length)
    if (!name || name.length > MAX_NAME || name.trim() !== name) return null
    return { key: `${kind}:${name}`, tag: `${prefix}${name}`, name, kind, kindLabel }
  }
  return null
}

/** Validate loaded public summary identifiers without pulling recommendation scoring. */
export function validCollectionSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200
    && value.trim() === value && value !== '.' && value !== '..' && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value)
}

export interface BlogCollection {
  key: string; tag: string; name: string; kind: 'series' | 'column'; kindLabel: '系列' | '专栏'; count: number
}

/**
 * Group only the summaries already present in the list. The first-seen order
 * is intentional: it reflects the loaded window and never pretends to be a
 * server-side or complete collection order. Duplicate slugs and tags in one
 * summary count once.
 */
export function extractBlogCollections(posts: readonly { slug: unknown; tags: unknown }[]): BlogCollection[] {
  const groups = new Map<string, BlogCollection>()
  const seenSlugs = new Set<string>()

  for (const post of posts) {
    if (typeof post.slug !== 'string' || !post.slug || seenSlugs.has(post.slug)) continue
    seenSlugs.add(post.slug)
    if (typeof post.tags !== 'string' || post.tags.length > 1_000) continue
    const seenInPost = new Set<string>()
    for (const rawTag of post.tags.split(',')) {
      const parsed = parseBlogCollectionTag(rawTag)
      if (!parsed || seenInPost.has(parsed.key)) continue
      seenInPost.add(parsed.key)
      const existing = groups.get(parsed.key)
      if (existing) {
        existing.count++
      } else {
        groups.set(parsed.key, { ...parsed, count: 1 })
      }
    }
  }

  return [...groups.values()]
}

