import { createBlogOfflinePackage, type BlogOfflineArticle, type BlogOfflinePackage } from './blog-offline-package.ts'

export const BLOG_OFFLINE_STORAGE_KEY = 'tangwz:blog-offline-library:v1'
export const BLOG_OFFLINE_STORAGE_LIMIT = 4_000_000
export const BLOG_OFFLINE_STORAGE_COUNT = 10
export const BLOG_OFFLINE_STORAGE_TTL = 30 * 24 * 60 * 60 * 1000
const ARTICLE_LIMIT = 1_500_000
const MAX_DATE = 8_640_000_000_000_000

type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
// Older v1 snapshots have no revision. New saves can share a timestamp across tabs.
interface SavedArticle { article: BlogOfflineArticle; savedAt: number; expiresAt: number; revision?: number }
interface Envelope { version: 1; origin: string; entries: SavedArticle[] }
export interface BlogOfflineEntry {
  slug: string; title: string; author: string; createdAt: number; savedAt: number; expiresAt: number; expired: boolean
  revision?: number
}
export interface BlogOfflineInventory { entries: BlogOfflineEntry[]; estimatedBytes: number }
export type BlogOfflineStorageCode = 'unavailable' | 'quota' | 'corrupt' | 'full' | 'missing' | 'expired' | 'invalid'
export class BlogOfflineStorageError extends Error {
  readonly code: BlogOfflineStorageCode
  constructor(code: BlogOfflineStorageCode) { super(code); this.name = 'BlogOfflineStorageError'; this.code = code }
}
const fail = (code: BlogOfflineStorageCode): never => { throw new BlogOfflineStorageError(code) }
const writeFailure = (error: unknown): never => fail(
  error && typeof error === 'object' && 'name' in error && error.name === 'QuotaExceededError' ? 'quota' : 'unavailable',
)

function checkContext(origin: string, now: number): void {
  try {
    const url = new URL(origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password ||
      !Number.isSafeInteger(now) || now < 0 || now > MAX_DATE - BLOG_OFFLINE_STORAGE_TTL) fail('invalid')
  } catch { fail('invalid') }
}
function isArticle(value: unknown): value is BlogOfflineArticle {
  if (!value || typeof value !== 'object') return false
  const a = value as BlogOfflineArticle
  return typeof a.slug === 'string' && /^[a-z0-9-]{1,200}$/.test(a.slug) &&
    typeof a.title === 'string' && !!a.title.trim() && a.title.length <= 4_000 &&
    typeof a.author === 'string' && a.author.length <= 4_000 &&
    typeof a.content_md === 'string' && a.content_md.length <= ARTICLE_LIMIT &&
    new TextEncoder().encode(a.content_md).byteLength <= ARTICLE_LIMIT &&
    Number.isSafeInteger(a.created_at) && a.created_at >= 0 && a.created_at <= MAX_DATE
}
function snapshot(a: BlogOfflineArticle): BlogOfflineArticle {
  return { slug: a.slug, title: a.title, author: a.author, content_md: a.content_md, created_at: a.created_at }
}
function read(storage: Pick<Storage, 'getItem'>, origin: string, now: number): { data: Envelope; bytes: number } {
  checkContext(origin, now)
  let raw: string | null
  try { raw = storage.getItem(BLOG_OFFLINE_STORAGE_KEY) } catch { return fail('unavailable') }
  if (raw === null) return { data: { version: 1, origin, entries: [] }, bytes: 0 }
  // Conservative UTF-16 estimate, including JSON overhead. Never parse an unbounded envelope.
  if (typeof raw !== 'string' || raw.length * 2 > BLOG_OFFLINE_STORAGE_LIMIT) return fail('corrupt')
  try {
    const data = JSON.parse(raw) as Envelope
    if (!data || data.version !== 1 || data.origin !== origin || !Array.isArray(data.entries) ||
      data.entries.length > BLOG_OFFLINE_STORAGE_COUNT) return fail('corrupt')
    const slugs = new Set<string>()
    for (const entry of data.entries) {
      if (!entry || !isArticle(entry.article) || !Number.isSafeInteger(entry.savedAt) || entry.savedAt < 0 ||
        (entry.revision !== undefined && (!Number.isSafeInteger(entry.revision) || entry.revision < 0 || entry.revision > 0xffff_ffff)) ||
        entry.savedAt > now || !Number.isSafeInteger(entry.expiresAt) || entry.expiresAt > MAX_DATE ||
        entry.expiresAt !== entry.savedAt + BLOG_OFFLINE_STORAGE_TTL || slugs.has(entry.article.slug)) return fail('corrupt')
      slugs.add(entry.article.slug)
    }
    return { data, bytes: raw.length * 2 }
  } catch { return fail('corrupt') }
}
function inventory(data: Envelope, bytes: number, now: number): BlogOfflineInventory {
  return { estimatedBytes: bytes, entries: data.entries.map(e => ({ slug: e.article.slug, title: e.article.title,
    author: e.article.author, createdAt: e.article.created_at, savedAt: e.savedAt, expiresAt: e.expiresAt,
    revision: e.revision, expired: e.expiresAt <= now })).sort((a, b) => b.savedAt - a.savedAt) }
}
/** Build an in-memory search projection from one validated read. Leave the envelope and TTL untouched. */
export function indexBlogOfflineArticles(storage: Pick<Storage, 'getItem'>, origin: string, now = Date.now()) {
  const { data } = read(storage, origin, now)
  return data.entries.filter(entry => entry.expiresAt > now).map(({ article, expiresAt }) => ({
    slug: article.slug, title: article.title, expiresAt,
    // A pasted data URL can account for most of a snapshot. Do not expose its bytes as text matches.
    text: foldOfflineText(article.content_md.replace(/data:image\/[^\s)]+/giu, ' ')),
  }))
}
export function foldOfflineText(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').replace(/\s+/gu, ' ')
}
export function listBlogOfflineArticles(storage: StoragePort, origin: string, now = Date.now()): BlogOfflineInventory {
  const { data, bytes } = read(storage, origin, now)
  return inventory(data, bytes, now)
}
/** Explicit cleanup only: re-read at activation and keep every still-valid snapshot.
 * A no-op never writes; one atomic write preserves the library if storage rejects it. */
export function cleanupExpiredBlogOfflineArticles(storage: StoragePort, origin: string, now = Date.now()): BlogOfflineInventory & { removedCount: number } {
  const { data, bytes } = read(storage, origin, now)
  const entries = data.entries.filter(entry => entry.expiresAt > now)
  const removedCount = data.entries.length - entries.length
  if (!removedCount) return { ...inventory(data, bytes, now), removedCount }
  const next: Envelope = { version: 1, origin, entries }
  const raw = JSON.stringify(next)
  try { storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw) } catch (error) { writeFailure(error) }
  return { ...inventory(next, raw.length * 2, now), removedCount }
}
/** Read-only, local comparison: “different” is not proof of a newer server version.
 * The byte bound uses the longest possible revision; browser quota remains unknown. */
export function inspectBlogOfflineSave(storage: StoragePort, origin: string, article: BlogOfflineArticle, now = Date.now()) {
  if (!isArticle(article)) return fail('invalid')
  try { createBlogOfflinePackage(article, origin) } catch { return fail('invalid') }
  const { data, bytes } = read(storage, origin, now)
  const current = data.entries.find(entry => entry.article.slug === article.slug)
  const entries = data.entries.filter(entry => entry.expiresAt > now && entry.article.slug !== article.slug)
  entries.unshift({ article: snapshot(article), savedAt: now, expiresAt: now + BLOG_OFFLINE_STORAGE_TTL, revision: 0xffff_ffff })
  const projectedBytes = JSON.stringify({ version: 1, origin, entries }).length * 2
  return {
    inventory: inventory(data, bytes, now), projectedBytes, projectedCount: entries.length,
    fits: entries.length <= BLOG_OFFLINE_STORAGE_COUNT && projectedBytes <= BLOG_OFFLINE_STORAGE_LIMIT,
    comparison: !current ? 'missing' as const : JSON.stringify(snapshot(current.article)) === JSON.stringify(snapshot(article)) ? 'same' as const : 'different' as const,
    expiringSoon: data.entries.filter(entry => entry.expiresAt > now && entry.expiresAt <= now + 3 * 86_400_000).length,
    expiredBytes: data.entries.filter(entry => entry.expiresAt <= now).reduce((sum, entry) => sum + JSON.stringify(entry).length * 2, 0),
  }
}

export interface BlogOfflineRemovalPlan {
  targets: { slug: string; title: string; snapshot: string }[]
  estimatedFreedBytes: number
}
/** Preview only the selected, freshly read copies; retain exact content for legacy v1
 * snapshots too. Nothing is written and no expiration is renewed. */
export function planBlogOfflineRemoval(storage: StoragePort, origin: string, slugs: readonly string[], now = Date.now()): BlogOfflineRemovalPlan {
  if (!Array.isArray(slugs) || slugs.length > BLOG_OFFLINE_STORAGE_COUNT || slugs.some(slug => typeof slug !== 'string')) return fail('invalid')
  const { data } = read(storage, origin, now)
  const targets = data.entries.filter(entry => slugs.includes(entry.article.slug)).map(entry => ({
    slug: entry.article.slug, title: entry.article.title, snapshot: JSON.stringify(entry),
  }))
  const remaining = data.entries.filter(entry => !slugs.includes(entry.article.slug))
  return { targets, estimatedFreedBytes: (JSON.stringify(data).length - JSON.stringify({ ...data, entries: remaining }).length) * 2 }
}
/** Re-read at confirmation. Updated, newly added and unselected copies survive;
 * exact snapshot comparison also protects same-millisecond and legacy replacements.
 * A rejected single atomic write leaves every original byte intact. */
export function applyBlogOfflineRemoval(storage: StoragePort, origin: string, plan: BlogOfflineRemovalPlan, now = Date.now()) {
  if (!plan || !Array.isArray(plan.targets) || plan.targets.length > BLOG_OFFLINE_STORAGE_COUNT ||
    plan.targets.some(target => !target || typeof target.snapshot !== 'string' || typeof target.slug !== 'string') ||
    plan.targets.reduce((size, target) => size + target.snapshot.length * 2, 0) > BLOG_OFFLINE_STORAGE_LIMIT) return fail('invalid')
  const { data, bytes } = read(storage, origin, now)
  const entries = data.entries.filter(entry => !plan.targets.some(target => target.slug === entry.article.slug && target.snapshot === JSON.stringify(entry)))
  const removedCount = data.entries.length - entries.length
  if (!removedCount) return { ...inventory(data, bytes, now), removedCount, retainedCount: plan.targets.length }
  const next = { ...data, entries }
  const raw = JSON.stringify(next)
  try { storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw) } catch (error) { writeFailure(error) }
  return { ...inventory(next, raw.length * 2, now), removedCount, retainedCount: plan.targets.length - removedCount }
}

/** Explicit writes only. Expired entries are evicted on a successful save, never live entries.
 * One atomic setItem preserves the old library on quota/security failures. */
export function saveBlogOfflineArticle(storage: StoragePort, origin: string, article: BlogOfflineArticle, now = Date.now()): BlogOfflineInventory {
  if (!isArticle(article)) return fail('invalid')
  // Validate output bounds now, not after promising that this snapshot is readable.
  try { createBlogOfflinePackage(article, origin) } catch { return fail('invalid') }
  const { data } = read(storage, origin, now)
  const entries = data.entries.filter(e => e.expiresAt > now && e.article.slug !== article.slug)
  const revision = crypto.getRandomValues(new Uint32Array(1))[0]
  entries.unshift({ article: snapshot(article), savedAt: now, expiresAt: now + BLOG_OFFLINE_STORAGE_TTL, revision })
  const next: Envelope = { version: 1, origin, entries }
  const raw = JSON.stringify(next)
  if (entries.length > BLOG_OFFLINE_STORAGE_COUNT || raw.length * 2 > BLOG_OFFLINE_STORAGE_LIMIT) return fail('full')
  try { storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw) } catch (error) { writeFailure(error) }
  return inventory(next, raw.length * 2, now)
}
/** Storage is untrusted: do not persist or execute stored HTML. Rebuild from a validated
 * text snapshot with today's fixed CSP, escaped metadata, disabled HTML, links and images. */
export function retrieveBlogOfflineArticle(storage: StoragePort, origin: string, slug: string, now = Date.now()): BlogOfflinePackage & { title: string } {
  const entry = read(storage, origin, now).data.entries.find(e => e.article.slug === slug)
  if (!entry) return fail('missing')
  if (entry.expiresAt <= now) return fail('expired')
  return { ...createBlogOfflinePackage(snapshot(entry.article), origin), title: entry.article.title }
}
export function retrieveBlogOfflineArticleWithInventory(
  storage: StoragePort, origin: string, slug: string, now = Date.now(),
): { inventory: BlogOfflineInventory; article?: BlogOfflinePackage & { title: string }; error?: 'missing' | 'expired' } {
  const { data, bytes } = read(storage, origin, now)
  const entry = data.entries.find(candidate => candidate.article.slug === slug)
  const currentInventory = inventory(data, bytes, now)
  if (!entry) return { inventory: currentInventory, error: 'missing' }
  if (entry.expiresAt <= now) return { inventory: currentInventory, error: 'expired' }
  return { inventory: currentInventory, article: { ...createBlogOfflinePackage(snapshot(entry.article), origin), title: entry.article.title } }
}
export function removeBlogOfflineArticle(
  storage: StoragePort, origin: string, target: string | BlogOfflineEntry, now = Date.now(),
): BlogOfflineInventory & { status: 'missing' | 'updated' | 'removed' } {
  const { data, bytes } = read(storage, origin, now)
  const slug = typeof target === 'string' ? target : target.slug
  const entry = data.entries.find(e => e.article.slug === slug)
  // The storage event for another tab's update may still be queued.
  if (!entry || (typeof target !== 'string' && (entry.savedAt !== target.savedAt || entry.revision !== target.revision))) {
    return { ...inventory(data, bytes, now), status: entry ? 'updated' : 'missing' }
  }
  data.entries = data.entries.filter(e => e !== entry)
  const raw = JSON.stringify(data)
  try { storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw) } catch (error) { writeFailure(error) }
  return { ...inventory(data, raw.length * 2, now), status: 'removed' }
}
export function clearBlogOfflineArticles(storage: StoragePort): void {
  // Works even if the envelope is corrupt. Never clear unrelated same-origin storage.
  try { storage.removeItem(BLOG_OFFLINE_STORAGE_KEY) } catch { fail('unavailable') }
}
