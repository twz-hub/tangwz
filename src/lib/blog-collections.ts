/**
 * Public collection tags deliberately use a namespaced convention so ordinary
 * topic tags never become collections by accident.
 */
const COLLECTION_PREFIXES = [
  { prefix: '系列:', kind: 'series' as const, label: '系列' as const },
  { prefix: '系列：', kind: 'series' as const, label: '系列' as const },
  { prefix: '专栏:', kind: 'column' as const, label: '专栏' as const },
]

const MAX_COLLECTION_NAME_LENGTH = 80

export interface BlogCollection {
  key: string
  tag: string
  name: string
  kind: 'series' | 'column'
  kindLabel: '系列' | '专栏'
  count: number
}

interface ParsedCollectionTag {
  key: string
  tag: string
  name: string
  kind: BlogCollection['kind']
  kindLabel: BlogCollection['kindLabel']
}

/**
 * Parse one exact collection tag. A space immediately after the namespace is
 * intentionally invalid: keeping one canonical spelling lets the existing
 * exact-tag URL filter select every member without a second filtering mode.
 */
export function parseBlogCollectionTag(value: unknown): ParsedCollectionTag | null {
  if (typeof value !== 'string') return null
  const tag = value.trim()
  if (/[\u0000-\u001F\u007F]/.test(tag)) return null

  for (const { prefix, kind, label: kindLabel } of COLLECTION_PREFIXES) {
    if (!tag.startsWith(prefix)) continue
    const name = tag.slice(prefix.length)
    if (!name || name.length > MAX_COLLECTION_NAME_LENGTH || name.trim() !== name) return null
    return {
      key: `${kind}:${name}`,
      tag: `${prefix}${name}`,
      name,
      kind,
      kindLabel,
    }
  }
  return null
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
