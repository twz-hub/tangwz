import { articleMetadata, errorMetadata, normalizedPath, pageMetadata } from './site-metadata.ts'

export async function resolveMetadata(path: string, apiOrigin: string, request: typeof fetch = fetch) {
  path = normalizedPath(path)
  const article = /^\/blog\/([^/]+)$/i.exec(path)
  if (!article) return pageMetadata(path)
  let decodedSlug: string
  let slug: string
  try {
    decodedSlug = decodeURIComponent(article[1]!)
    slug = encodeURIComponent(decodedSlug)
  } catch { return errorMetadata(path, 404) }
  // Dot-only path segments are navigation instructions to URL parsers, not valid
  // article identifiers. Reject them before a fetch can target a different path.
  if (decodedSlug === '.' || decodedSlug === '..' || /[\u0000-\u001f\u007f]/u.test(decodedSlug)) return errorMetadata(path, 404)
  try {
    const result = await request(`${apiOrigin}/api/posts/${slug}`, { headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(5000) })
    if (result.status === 404) return errorMetadata(path, 404)
    if (!result.ok) return errorMetadata(path, 503)
    const data = await result.json() as { post?: Parameters<typeof articleMetadata>[1] }
    const post = data.post
    if (post?.status !== 'published') return errorMetadata(path, 404)
    if (typeof post.title !== 'string' || typeof post.summary !== 'string') return errorMetadata(path, 503)
    return articleMetadata(path, post)
  } catch { return errorMetadata(path, 503) }
}
