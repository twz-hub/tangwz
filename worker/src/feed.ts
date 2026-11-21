export type BlogFeedFormat = 'rss' | 'atom'

interface FeedPost {
  slug: string
  title: string
  summary: string
  tags: string
  created_at: number
  updated_at: number
}

const SITE_ORIGIN = 'https://www.tangwz.cn'
const BLOG_URL = `${SITE_ORIGIN}/blog`
const FEED_TITLE = 'Tangwz & Lixq · Blog'
const FEED_DESCRIPTION = 'Tangwz 与 Lixq 的文章、笔记与生活记录。'
const FALLBACK_UPDATED = '1970-01-01T00:00:00.000Z'
const MAX_ITEMS = 40

function xmlCharacters(value: string): string {
  return Array.from(value).filter((character) => {
    const point = character.codePointAt(0)!
    return point === 9 || point === 10 || point === 13 || point >= 0x20 && point <= 0xd7ff
      || point >= 0xe000 && point <= 0xfffd || point >= 0x10000 && point <= 0x10ffff
  }).join('')
}

function escapeXml(value: string): string {
  return xmlCharacters(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character]!)
}

function postDate(value: number): Date | null {
  if (!Number.isFinite(value) || value <= 0) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

function postUrl(post: FeedPost): string {
  return `${BLOG_URL}/${encodeURIComponent(xmlCharacters(post.slug))}`
}

function categories(value: string): string[] {
  return [...new Set(value.split(',').map((tag) => tag.trim().slice(0, 80)).filter(Boolean))].slice(0, 20)
}

function feedUpdated(posts: FeedPost[]): Date | null {
  const timestamps = posts.flatMap((post) => [postDate(post.updated_at)?.getTime(), postDate(post.created_at)?.getTime()])
    .filter((value): value is number => value !== undefined)
  return timestamps.length ? new Date(Math.max(...timestamps)) : null
}

function rssFeed(posts: FeedPost[]): string {
  const updated = feedUpdated(posts)
  const items = posts.map((post) => {
    const published = postDate(post.created_at)
    const url = escapeXml(postUrl(post))
    // RSS descriptions contain encoded HTML; escape once more so summaries stay plain text in readers.
    const summary = escapeXml(escapeXml(post.summary))
    return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <description>${summary}</description>${published ? `
      <pubDate>${published.toUTCString()}</pubDate>` : ''}${categories(post.tags).map((tag) => `
      <category>${escapeXml(tag)}</category>`).join('')}
    </item>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(FEED_TITLE)}</title>
    <link>${BLOG_URL}</link>
    <description>${escapeXml(FEED_DESCRIPTION)}</description>
    <language>zh-CN</language>
    <atom:link href="${SITE_ORIGIN}/feed.xml" rel="self" type="application/rss+xml" />${updated ? `
    <lastBuildDate>${updated.toUTCString()}</lastBuildDate>` : ''}
${items.join('\n')}
  </channel>
</rss>`
}

function atomFeed(posts: FeedPost[]): string {
  const updated = feedUpdated(posts)?.toISOString() ?? FALLBACK_UPDATED
  const items = posts.map((post) => {
    const published = postDate(post.created_at)?.toISOString()
    const entryUpdated = postDate(post.updated_at)?.toISOString() ?? published ?? FALLBACK_UPDATED
    const url = escapeXml(postUrl(post))
    return `  <entry>
    <id>${url}</id>
    <title type="text">${escapeXml(post.title)}</title>
    <link href="${url}" rel="alternate" type="text/html" />
    <summary type="text">${escapeXml(post.summary)}</summary>
    <updated>${entryUpdated}</updated>${published ? `
    <published>${published}</published>` : ''}${categories(post.tags).map((tag) => `
    <category term="${escapeXml(tag)}" />`).join('')}
  </entry>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="zh-CN">
  <id>${BLOG_URL}</id>
  <title type="text">${escapeXml(FEED_TITLE)}</title>
  <subtitle type="text">${escapeXml(FEED_DESCRIPTION)}</subtitle>
  <link href="${SITE_ORIGIN}/atom.xml" rel="self" type="application/atom+xml" />
  <link href="${BLOG_URL}" rel="alternate" type="text/html" />
  <author><name>Tangwz &amp; Lixq</name></author>
  <updated>${updated}</updated>
${items.join('\n')}
</feed>`
}

/** Public summaries only; the author-controlled article body never enters a feed. */
export async function receiveBlogFeed(
  request: Request,
  db: D1Database,
  format: BlogFeedFormat,
  extraHeaders?: HeadersInit,
): Promise<Response> {
  const headers = new Headers(extraHeaders)
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Content-Type', `${format === 'rss' ? 'application/rss+xml' : 'application/atom+xml'}; charset=utf-8`)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD')
    headers.set('Cache-Control', 'no-store')
    return new Response(null, { status: 405, headers })
  }
  try {
    const { results } = await db.prepare(
      `SELECT slug, substr(title, 1, 300) AS title, substr(summary, 1, 2000) AS summary,
       substr(tags, 1, 1800) AS tags, created_at, updated_at FROM posts
       WHERE status = 'published' ORDER BY created_at DESC, id DESC LIMIT ${MAX_ITEMS}`,
    ).all<FeedPost>()
    const body = format === 'rss' ? rssFeed(results ?? []) : atomFeed(results ?? [])
    headers.set('Cache-Control', 'public, max-age=300')
    return new Response(request.method === 'HEAD' ? null : body, { headers })
  } catch {
    headers.set('Content-Type', 'text/plain; charset=utf-8')
    headers.set('Cache-Control', 'no-store')
    headers.set('Retry-After', '60')
    return new Response(request.method === 'HEAD' ? null : '订阅暂时不可用，请稍后重试。', { status: 503, headers })
  }
}
