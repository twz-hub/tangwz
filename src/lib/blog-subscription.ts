export type BlogSubscriptionFormat = 'rss' | 'atom'
export type BlogSubscriptionReader = 'feedly' | 'inoreader'

export interface BlogSubscriptionHandoff {
  readonly reader: BlogSubscriptionReader
  readonly name: string
  readonly host: string
  readonly url: string
  readonly feedUrl: string
}

export interface BlogSubscription {
  readonly format: BlogSubscriptionFormat
  readonly title: string
  readonly url: string
  readonly type: 'application/rss+xml' | 'application/atom+xml'
  readonly htmlUrl: string
  readonly scope: 'recent40-summary'
}

export interface BlogSubscriptionStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type BlogSubscriptionPreferenceResult =
  | { readonly ok: true; readonly format: BlogSubscriptionFormat; readonly stored: boolean }
  | { readonly ok: false; readonly reason: 'invalid' | 'unavailable' }

export const BLOG_SUBSCRIPTION_PREFERENCE_KEY = 'tangwz:blog-subscription:v1'
export const BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES = 128
let clipboardBusy = false
const MAX_TITLE_LENGTH = 160
const FEED_PATHS: Record<BlogSubscriptionFormat, string> = { rss: '/feed.xml', atom: '/atom.xml' }
const FEED_TYPES: Record<BlogSubscriptionFormat, BlogSubscription['type']> = {
  rss: 'application/rss+xml',
  atom: 'application/atom+xml',
}

function isFormat(value: unknown): value is BlogSubscriptionFormat {
  return value === 'rss' || value === 'atom'
}

function pageOrigin(pageUrl: string): string | null {
  if (typeof pageUrl !== 'string' || pageUrl.length > 8192) return null
  try {
    const parsed = new URL(pageUrl)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
        !parsed.hostname || parsed.username || parsed.password || parsed.origin === 'null') return null
    return parsed.origin
  } catch {
    return null
  }
}

function safeTitle(title: string): string {
  if (typeof title !== 'string') return '博客订阅'
  // Unicode mode removes lone surrogates, but preserves valid supplementary characters.
  const cleaned = title.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ud800-\udfff\ufffe\uffff]/gu, '').trim()
  return Array.from(cleaned || '博客订阅').slice(0, MAX_TITLE_LENGTH).join('')
}

export function createBlogSubscription(
  pageUrl: string,
  format: BlogSubscriptionFormat = 'rss',
  title = '博客订阅',
): BlogSubscription | null {
  const origin = pageOrigin(pageUrl)
  if (!origin || !isFormat(format)) return null
  return {
    format,
    title: safeTitle(title),
    url: `${origin}${FEED_PATHS[format]}`,
    type: FEED_TYPES[format],
    htmlUrl: `${origin}/blog`,
    scope: 'recent40-summary',
  }
}

/** Build a handoff, never a request: only the fixed public feed leaves this site. */
export function createBlogSubscriptionHandoff(
  pageUrl: string,
  format: BlogSubscriptionFormat,
  reader: BlogSubscriptionReader,
): BlogSubscriptionHandoff | null {
  const feed = createBlogSubscription(pageUrl, format)
  if (!feed) return null
  if (reader === 'feedly') return {
    reader, name: 'Feedly', host: 'feedly.com', feedUrl: feed.url,
    url: `https://feedly.com/i/subscription/feed%2F${encodeURIComponent(feed.url)}`,
  }
  if (reader === 'inoreader') return {
    reader, name: 'Inoreader', host: 'www.inoreader.com', feedUrl: feed.url,
    url: `https://www.inoreader.com/?add_feed=${encodeURIComponent(feed.url)}`,
  }
  return null
}

function escapeXml(value: string): string {
  // References survive XML attribute whitespace and document line-ending normalization.
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
    .replace(/[\t\n\r]/g, character => `&#${character.charCodeAt(0)};`)
}

/** Clipboard writes survive panel remounts, so serialize them at module scope. */
export function acquireBlogSubscriptionClipboard(): boolean {
  if (clipboardBusy) return false
  clipboardBusy = true
  return true
}

export function releaseBlogSubscriptionClipboard(): void {
  clipboardBusy = false
}

export function createBlogSubscriptionOpml(
  pageUrl: string,
  format: BlogSubscriptionFormat = 'rss',
  title = '博客订阅',
): string | null {
  const subscription = createBlogSubscription(pageUrl, format, title)
  if (!subscription) return null
  const xmlTitle = escapeXml(subscription.title)
  const feedUrl = escapeXml(subscription.url)
  const htmlUrl = escapeXml(subscription.htmlUrl)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>${xmlTitle}</title></head>\n  <body>\n    <outline text="${xmlTitle}" title="${xmlTitle}" type="rss" xmlUrl="${feedUrl}" htmlUrl="${htmlUrl}" />\n  </body>\n</opml>`
}

export function loadBlogSubscriptionPreference(
  storage?: BlogSubscriptionStorage | null,
): BlogSubscriptionPreferenceResult {
  if (!storage || typeof storage.getItem !== 'function') return { ok: false, reason: 'unavailable' }
  let raw: string | null
  try {
    raw = storage.getItem(BLOG_SUBSCRIPTION_PREFERENCE_KEY)
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
  if (raw === null) return { ok: true, format: 'rss', stored: false }
  if (typeof raw !== 'string' || raw.length > BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES ||
      new TextEncoder().encode(raw).byteLength > BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES) {
    return { ok: false, reason: 'invalid' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'invalid' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      (parsed as { version?: unknown }).version !== 1 ||
      !isFormat((parsed as { format?: unknown }).format)) return { ok: false, reason: 'invalid' }
  return { ok: true, format: (parsed as { format: BlogSubscriptionFormat }).format, stored: true }
}

export function saveBlogSubscriptionPreference(
  format: BlogSubscriptionFormat,
  storage?: BlogSubscriptionStorage | null,
): BlogSubscriptionPreferenceResult {
  if (!isFormat(format)) return { ok: false, reason: 'invalid' }
  if (!storage || typeof storage.setItem !== 'function') return { ok: false, reason: 'unavailable' }
  const value = JSON.stringify({ version: 1, format })
  if (value.length > BLOG_SUBSCRIPTION_PREFERENCE_MAX_BYTES) return { ok: false, reason: 'invalid' }
  try {
    storage.setItem(BLOG_SUBSCRIPTION_PREFERENCE_KEY, value)
    return { ok: true, format, stored: true }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}
