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
export interface BlogOfflineInventory {
  entries: BlogOfflineEntry[]
  estimatedBytes: number
  // Keep the catalog metadata-only. Empty libraries need no per-record breakdown.
  details?: { checkedAt: number; entryBytes: ReadonlyMap<string, number> }
}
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
function currentRaw(storage: Pick<Storage, 'getItem'>): string | null {
  try { return storage.getItem(BLOG_OFFLINE_STORAGE_KEY) } catch { return fail('unavailable') }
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
  if (!data.entries.length) return { estimatedBytes: bytes, entries: [] }
  // Standalone compact entry JSON excludes the enclosing object, array and separators.
  const entryBytes = new Map(data.entries.map(entry => [entry.article.slug, JSON.stringify(entry).length * 2]))
  const entries = data.entries.map(({ article, savedAt, expiresAt, revision }) => ({
    slug: article.slug, title: article.title, author: article.author, createdAt: article.created_at,
    savedAt, expiresAt, revision, expired: expiresAt <= now,
  })).sort((a, b) => b.savedAt - a.savedAt)
  return { estimatedBytes: bytes, details: { checkedAt: now, entryBytes }, entries }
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
export function cleanupExpiredBlogOfflineArticles(storage: StoragePort, origin: string, now = Date.now()): BlogOfflineInventory & { removedCount: number; receipt?: BlogOfflineCleanupReceipt } {
  const base = currentRaw(storage)
  const { data, bytes } = read({ getItem: () => base }, origin, now)
  const removed = data.entries.filter(entry => entry.expiresAt <= now)
  const entries = data.entries.filter(entry => entry.expiresAt > now)
  const removedCount = data.entries.length - entries.length
  if (!removedCount) return { ...inventory(data, bytes, now), removedCount }
  const next: Envelope = { version: 1, origin, entries }
  const raw = JSON.stringify(next)
  try {
    if (currentRaw(storage) !== base) return { ...inventory(data, bytes, now), removedCount: 0 }
    storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw)
  } catch (error) { writeFailure(error) }
  const receipt: BlogOfflineCleanupReceipt = { at: now, undoUntil: Math.min(MAX_DATE, now + BLOG_OFFLINE_UNDO_TTL),
    removed: removed.map(entry => ({ slug: entry.article.slug, title: entry.article.title })), retained: [],
    estimatedFreedBytes: bytes - raw.length * 2 }
  if (removedCount) cleanupUndo.set(receipt, { origin, at: now, entries: removed })
  return { ...inventory(next, raw.length * 2, now), removedCount, receipt }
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
  const currentInventory = inventory(data, bytes, now)
  return {
    inventory: currentInventory, projectedBytes, projectedCount: entries.length,
    fits: entries.length <= BLOG_OFFLINE_STORAGE_COUNT && projectedBytes <= BLOG_OFFLINE_STORAGE_LIMIT,
    comparison: !current ? 'missing' as const : JSON.stringify(snapshot(current.article)) === JSON.stringify(snapshot(article)) ? 'same' as const : 'different' as const,
    expiringSoon: data.entries.filter(entry => entry.expiresAt > now && entry.expiresAt <= now + 3 * 86_400_000).length,
    expiredBytes: currentInventory.entries.reduce((sum, entry) =>
      entry.expired ? sum + (currentInventory.details?.entryBytes.get(entry.slug) ?? 0) : sum, 0),
  }
}

export const BLOG_OFFLINE_EXPIRY_DAYS = [0, 3, 7] as const
export interface BlogOfflineExpiryPolicy {
  minExpiredDays: typeof BLOG_OFFLINE_EXPIRY_DAYS[number]
  slugs: readonly string[] | null // null explicitly covers the whole library
}
export interface BlogOfflineRemovalPlan {
  inventory: BlogOfflineInventory
  policy?: BlogOfflineExpiryPolicy
  targets: { slug: string; title: string; expiresAt: number; snapshot: string }[]
  estimatedFreedBytes: number
  projectedBytes: number
}
function validSelection(slugs: readonly string[]): boolean {
  return Array.isArray(slugs) && slugs.length <= BLOG_OFFLINE_STORAGE_COUNT && slugs.every(slug => typeof slug === 'string')
}
function eligibleAt(policy: BlogOfflineExpiryPolicy, now: number) {
  if (!policy || Array.isArray(policy) || !BLOG_OFFLINE_EXPIRY_DAYS.includes(policy.minExpiredDays) ||
    (policy.slugs !== null && !validSelection(policy.slugs))) return fail('invalid')
  const cutoff = now - policy.minExpiredDays * 86_400_000
  return (entry: SavedArticle) => entry.expiresAt <= cutoff && (policy.slugs === null || policy.slugs.includes(entry.article.slug))
}
/** Freeze the exact targets (including legacy bodies) and the policy from a single read.
 * New matches must wait for a new preview, even when the clock advances. */
export function planBlogOfflineRemoval(storage: StoragePort, origin: string,
  scope: readonly string[] | BlogOfflineExpiryPolicy, now = Date.now()): BlogOfflineRemovalPlan {
  if (!scope || typeof scope !== 'object') return fail('invalid')
  let policy: BlogOfflineExpiryPolicy | undefined
  let matches: (entry: SavedArticle) => boolean
  if ('minExpiredDays' in scope) {
    matches = eligibleAt(scope, now)
    policy = { minExpiredDays: scope.minExpiredDays, slugs: scope.slugs?.slice() ?? null }
  } else {
    if (!validSelection(scope)) return fail('invalid')
    matches = entry => scope.includes(entry.article.slug)
  }
  const { data, bytes } = read(storage, origin, now)
  const targets: BlogOfflineRemovalPlan['targets'] = []
  const entries = data.entries.filter(entry => {
    if (!matches(entry)) return true
    targets.push({ slug: entry.article.slug, title: entry.article.title, expiresAt: entry.expiresAt, snapshot: JSON.stringify(entry) })
    return false
  })
  // A no-op preserves even non-canonical whitespace and an absent key (0 bytes).
  const projectedBytes = targets.length ? JSON.stringify({ ...data, entries }).length * 2 : bytes
  return { inventory: inventory(data, bytes, now), policy, targets, estimatedFreedBytes: bytes - projectedBytes, projectedBytes }
}
/** Re-read at confirmation. Updated, newly added and unselected copies survive;
 * exact snapshot comparison also protects same-millisecond and legacy replacements.
 * A rejected single atomic write leaves every original byte intact. */
export function applyBlogOfflineRemoval(storage: StoragePort, origin: string, plan: BlogOfflineRemovalPlan, now = Date.now()) {
  if (!plan || !Array.isArray(plan.targets) || plan.targets.length > BLOG_OFFLINE_STORAGE_COUNT ||
    plan.targets.some(target => !target || typeof target.snapshot !== 'string' || typeof target.slug !== 'string') ||
    new Set(plan.targets.map(target => target.slug)).size !== plan.targets.length ||
    plan.targets.reduce((size, target) => size + target.snapshot.length * 2, 0) > BLOG_OFFLINE_STORAGE_LIMIT) return fail('invalid')
  const eligible = plan.policy === undefined ? undefined : eligibleAt(plan.policy, now)
  const base = currentRaw(storage)
  const { data, bytes } = read({ getItem: () => base }, origin, now)
  const removed: SavedArticle[] = []
  const targets = new Set(plan.targets.map(target => target.slug))
  if (plan.targets.some(target => {
    try {
      const parsed = JSON.parse(target.snapshot)
      if (parsed?.article?.slug !== target.slug) return true
      const wrapper = JSON.stringify({ version: 1, origin, entries: [parsed] })
      if (wrapper.length * 2 > BLOG_OFFLINE_STORAGE_LIMIT) return true
      read({ getItem: () => wrapper }, origin, now)
      return target.snapshot !== JSON.stringify(parsed)
    } catch { return true }
  })) return fail('invalid')
  if (plan.policy && plan.targets.some(target => plan.policy!.slugs !== null && !plan.policy!.slugs.includes(target.slug))) return fail('invalid')
  const entries = data.entries.filter(entry => {
    if ((eligible && !eligible(entry)) || !targets.has(entry.article.slug) || !plan.targets.some(target => target.slug === entry.article.slug && target.snapshot === JSON.stringify(entry))) return true
    removed.push(entry)
    return false
  })
  const removedCount = removed.length
  const retainedCount = plan.targets.length - removedCount
  const next = { ...data, entries }
  const raw = removedCount ? JSON.stringify(next) : base
  if (raw !== null && raw.length * 2 > BLOG_OFFLINE_STORAGE_LIMIT) return fail('full')
  if (removedCount) {
    try {
      if (currentRaw(storage) !== base) return fail('unavailable')
      storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw!)
    } catch (error) { writeFailure(error) }
  }
  const receipt: BlogOfflineCleanupReceipt = {
    at: now, undoUntil: Math.min(MAX_DATE, now + BLOG_OFFLINE_UNDO_TTL),
    removed: removed.map(entry => ({ slug: entry.article.slug, title: entry.article.title })),
    retained: plan.targets.filter(target => !removed.some(entry => entry.article.slug === target.slug))
      .map(target => ({ slug: target.slug, title: target.title })),
    estimatedFreedBytes: bytes - (raw?.length ?? 0) * 2,
  }
  if (removedCount) cleanupUndo.set(receipt, { origin, at: now, entries: removed })
  return { ...inventory(next, (raw?.length ?? 0) * 2, now), removedCount, retainedCount, receipt }
}

// One bounded deletion batch, owned by a panel, never serialized into storage or exports.
export const BLOG_OFFLINE_UNDO_TTL = 10 * 60_000
export interface BlogOfflineCleanupReceipt {
  at: number
  undoUntil: number
  removed: { slug: string; title: string }[]
  retained: { slug: string; title: string }[]
  estimatedFreedBytes: number
}
const cleanupUndo = new WeakMap<BlogOfflineCleanupReceipt, { origin: string; at: number; entries: SavedArticle[] }>()
export function forgetBlogOfflineCleanup(receipt: BlogOfflineCleanupReceipt | null | undefined): void {
  if (receipt) cleanupUndo.delete(receipt)
}

/** Restore missing slugs only. Original savedAt/expiry/revision survive; expired copies stay expired.
 * Capacity rejection keeps the ticket for retry. A successful (even no-op) undo consumes it. */
export function undoBlogOfflineCleanup(storage: StoragePort, origin: string, receipt: BlogOfflineCleanupReceipt, now = Date.now()) {
  checkContext(origin, now)
  const undo = cleanupUndo.get(receipt)
  if (!undo || undo.origin !== origin) return fail('invalid')
  if (now < undo.at || now > undo.at + BLOG_OFFLINE_UNDO_TTL) {
    cleanupUndo.delete(receipt)
    return fail('expired')
  }
  const base = currentRaw(storage)
  const { data, bytes } = read({ getItem: () => base }, origin, now)
  if (new Set(undo.entries.map(entry => entry.article.slug)).size !== undo.entries.length) return fail('invalid')
  const additions = undo.entries.filter(entry => !data.entries.some(current => current.article.slug === entry.article.slug))
  const next = { ...data, entries: [...data.entries, ...additions] }
  const raw = additions.length ? JSON.stringify(next) : base
  if (next.entries.length > BLOG_OFFLINE_STORAGE_COUNT || (raw?.length ?? 0) * 2 > BLOG_OFFLINE_STORAGE_LIMIT) return fail('full')
  if (additions.length) {
    try {
      if (currentRaw(storage) !== base) return fail('unavailable')
      storage.setItem(BLOG_OFFLINE_STORAGE_KEY, raw!)
    } catch (error) { writeFailure(error) }
  }
  cleanupUndo.delete(receipt)
  return { ...inventory(next, raw === base ? bytes : (raw?.length ?? 0) * 2, now),
    restoredCount: additions.length, skippedCount: undo.entries.length - additions.length }
}

// A separate, small key keeps opt-in local to this browser and out of v1 exports.
export const BLOG_OFFLINE_CLEANUP_KEY = 'tangwz:blog-offline-cleanup:v1'
export const BLOG_OFFLINE_CLEANUP_REPORT_LIMIT = 6
export const BLOG_OFFLINE_CLEANUP_REPORT_TTL = 90 * 86_400_000
export const BLOG_OFFLINE_INTERVAL_DAYS = [1, 7] as const
export const BLOG_OFFLINE_CLEANUP_PRESET_LIMIT = 4
export const BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT = 24
interface CleanupRule {
  minExpiredDays: BlogOfflineExpiryPolicy['minExpiredDays']
  intervalDays: typeof BLOG_OFFLINE_INTERVAL_DAYS[number]
}
export interface BlogOfflineCleanupPreset extends CleanupRule { name: string }
export interface BlogOfflineCleanupRulePreview extends CleanupRule {
  origin: string
  at: number
  eligibleCount: number
  eligibleBytes: number
  totalCount: number
  firstCheckAfterSaveAt: number
}
const cleanupRulePreviews = new WeakMap<BlogOfflineCleanupRulePreview, { origin: string; raw: string | null; rule: CleanupRule }>()

/** Compact panel-session policy, deliberately not saved with cleanup schedules. */
export function copyBlogOfflineCleanupPreset(value: unknown): BlogOfflineCleanupPreset | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const row = value as Record<string, unknown>
  if (Object.keys(row).length !== 3 || Object.keys(row).some(key => !['name', 'minExpiredDays', 'intervalDays'].includes(key)) ||
    typeof row.name !== 'string' || ![...row.name].length || [...row.name].length > BLOG_OFFLINE_CLEANUP_PRESET_NAME_LIMIT ||
    row.name !== row.name.trim().normalize('NFC') || /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(row.name) ||
    !BLOG_OFFLINE_EXPIRY_DAYS.includes(row.minExpiredDays as BlogOfflineExpiryPolicy['minExpiredDays']) ||
    !BLOG_OFFLINE_INTERVAL_DAYS.includes(row.intervalDays as CleanupRule['intervalDays'])) return null
  return { name: row.name, minExpiredDays: row.minExpiredDays as CleanupRule['minExpiredDays'],
    intervalDays: row.intervalDays as CleanupRule['intervalDays'] }
}

/** Apply a saved panel-session policy to a read-only projection, never to storage. */
export function previewBlogOfflineCleanupRule(storage: StoragePort, origin: string, rule: CleanupRule,
  now = Date.now()): BlogOfflineCleanupRulePreview {
  checkContext(origin, now)
  if (!rule || Object.keys(rule).length !== 2 || Object.keys(rule).some(key => !['minExpiredDays', 'intervalDays'].includes(key)) ||
    !validRule(rule)) return fail('invalid')
  const base = currentRaw(storage)
  const snapshotStorage: StoragePort = {
    getItem: () => base,
    setItem() { throw new Error('read-only preview') },
    removeItem() { throw new Error('read-only preview') },
  }
  const current = listBlogOfflineArticles(snapshotStorage, origin, now)
  const cutoff = now - rule.minExpiredDays * 86_400_000
  const eligible = current.entries.filter(entry => entry.expiresAt <= cutoff)
  const interval = intervalMs(rule)
  if (!Number.isSafeInteger(now + interval) || now + interval > MAX_DATE) return fail('invalid')
  const preview: BlogOfflineCleanupRulePreview = { origin, at: now, minExpiredDays: rule.minExpiredDays,
    intervalDays: rule.intervalDays, eligibleCount: eligible.length,
    eligibleBytes: eligible.reduce((sum, entry) => sum + (current.details?.entryBytes.get(entry.slug) ?? 0), 0),
    totalCount: current.entries.length, firstCheckAfterSaveAt: now + interval }
  if (currentRaw(storage) !== base) return fail('unavailable')
  cleanupRulePreviews.set(preview, { origin, raw: base, rule: { ...rule } })
  return Object.freeze(preview)
}

/** Verify a panel-session preview against the exact current library snapshot. */
export function confirmBlogOfflineCleanupRulePreview(storage: StoragePort, preview: BlogOfflineCleanupRulePreview,
  now = Date.now()): boolean {
  const saved = cleanupRulePreviews.get(preview)
  if (!saved || saved.origin !== preview.origin || !Number.isSafeInteger(now) || now < preview.at || now > MAX_DATE) return false
  try {
    if (currentRaw(storage) !== saved.raw) return false
    const next = previewBlogOfflineCleanupRule(storage, saved.origin, saved.rule, now)
    return next.eligibleCount === preview.eligibleCount && next.eligibleBytes === preview.eligibleBytes &&
      next.totalCount === preview.totalCount
  } catch { return false }
}

export interface BlogOfflineCleanupReport {
  at: number
  minExpiredDays: CleanupRule['minExpiredDays']
  outcome: 'ok' | 'failed' | 'unknown'
  removedCount: number
  retainedCount: number
}
export interface BlogOfflineCleanupReportFilter {
  query?: string
  outcome?: 'all' | BlogOfflineCleanupReport['outcome']
  minExpiredDays?: 'all' | CleanupRule['minExpiredDays']
  period?: 'all' | '7d' | '30d' | '90d'
  minRemoved?: 'all' | 0 | 1 | 3
  minRetained?: 'all' | 0 | 1 | 3
}
export interface BlogOfflineCleanupSchedule extends CleanupRule {
  version: 1
  origin: string
  enabled: true
  revision: number
  dueAt: number
  last: BlogOfflineCleanupReport | null
  /** Optional bounded history keeps existing v1 schedules readable. */
  reports?: BlogOfflineCleanupReport[]
}
const intervalMs = (rule: CleanupRule) => rule.intervalDays * 86_400_000
const validRule = (rule: CleanupRule) => BLOG_OFFLINE_EXPIRY_DAYS.includes(rule.minExpiredDays) &&
  BLOG_OFFLINE_INTERVAL_DAYS.includes(rule.intervalDays)

function validCleanupReport(report: unknown, now: number): report is BlogOfflineCleanupReport {
  if (!report || typeof report !== 'object') return false
  const row = report as BlogOfflineCleanupReport
  return Object.keys(row).length === 5 && BLOG_OFFLINE_EXPIRY_DAYS.includes(row.minExpiredDays) &&
    Number.isSafeInteger(row.at) && row.at >= 0 && row.at <= now &&
    ['ok', 'failed', 'unknown'].includes(row.outcome) && Number.isSafeInteger(row.removedCount) &&
    Number.isSafeInteger(row.retainedCount) && row.removedCount >= 0 && row.retainedCount >= 0 &&
    row.removedCount + row.retainedCount <= (row.outcome === 'ok' ? BLOG_OFFLINE_STORAGE_COUNT : 0)
}

function boundedCleanupReports(reports: readonly BlogOfflineCleanupReport[], now: number): BlogOfflineCleanupReport[] {
  const unique = new Map<number, BlogOfflineCleanupReport>()
  for (const report of reports) {
    if (!validCleanupReport(report, now) || report.at < now - BLOG_OFFLINE_CLEANUP_REPORT_TTL) continue
    unique.set(report.at, report)
  }
  return [...unique.values()].sort((a, b) => b.at - a.at).slice(0, BLOG_OFFLINE_CLEANUP_REPORT_LIMIT)
}

/** Search only the six bounded metadata reports; never examines library entries or bodies. */
export function filterBlogOfflineCleanupReports(reports: readonly BlogOfflineCleanupReport[],
  filter: BlogOfflineCleanupReportFilter = {}, now = Date.now()): BlogOfflineCleanupReport[] {
  if (filter.query !== undefined && typeof filter.query !== 'string') return []
  const query = (filter.query ?? '').trim().normalize('NFKC').toLowerCase()
  if (query.length > 80 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(query) || !Number.isSafeInteger(now) || now < 0) return []
  const outcome = filter.outcome ?? 'all'
  const age = filter.minExpiredDays ?? 'all'
  const period = filter.period ?? 'all'
  const minRemoved = filter.minRemoved ?? 'all'
  const minRetained = filter.minRetained ?? 'all'
  if (!['all', 'ok', 'failed', 'unknown'].includes(outcome) || (age !== 'all' && !BLOG_OFFLINE_EXPIRY_DAYS.includes(age))
    || !['all', '7d', '30d', '90d'].includes(period)
    || (minRemoved !== 'all' && ![0, 1, 3].includes(minRemoved))
    || (minRetained !== 'all' && ![0, 1, 3].includes(minRetained))) return []
  const labels = { ok: '成功 清理', failed: '失败', unknown: '未知 不完整' }
  const threshold = period === 'all' ? 0 : now - (period === '7d' ? 7 : period === '30d' ? 30 : 90) * 86_400_000
  return boundedCleanupReports(reports.slice(0, BLOG_OFFLINE_CLEANUP_REPORT_LIMIT), now)
    .filter(report => report.at >= threshold && (outcome === 'all' || report.outcome === outcome)
      && (age === 'all' || report.minExpiredDays === age)
      && (minRemoved === 'all' || (report.outcome === 'ok' && report.removedCount >= minRemoved))
      && (minRetained === 'all' || (report.outcome === 'ok' && report.retainedCount >= minRetained))
      && (!query || `${report.at} ${new Date(report.at).toISOString()} ${labels[report.outcome]} ${report.minExpiredDays} ${report.removedCount} ${report.retainedCount}`
        .normalize('NFKC').toLowerCase().includes(query)))
}

export const BLOG_OFFLINE_CLEANUP_EXPORT_LIMIT = 4_000
export type BlogOfflineCleanupExportFormat = 'json' | 'csv'
export interface BlogOfflineCleanupReportSummary {
  total: number
  ok: number
  failed: number
  unknown: number
  successRatePermille: number | null
  confirmedRemoved: number
  confirmedRetained: number
  zeroRemovalSuccesses: number
  positiveRemovalSuccesses: number
  maxConfirmedRemoved: number
  maxConfirmedRetained: number
  averageConfirmedRemoved: number | null
  thresholds: Array<{ minExpiredDays: CleanupRule['minExpiredDays']; count: number }>
  outcomesByThreshold: Array<{ minExpiredDays: CleanupRule['minExpiredDays']; ok: number; failed: number; unknown: number }>
}
export function summarizeBlogOfflineCleanupReports(reports: readonly BlogOfflineCleanupReport[], now = Date.now()): BlogOfflineCleanupReportSummary {
  const rows = reportExportRows(reports, now)
  const thresholds = new Map<CleanupRule['minExpiredDays'], { minExpiredDays: CleanupRule['minExpiredDays']; count: number; ok: number; failed: number; unknown: number }>()
  let ok = 0, failed = 0, unknown = 0, confirmedRemoved = 0, confirmedRetained = 0
  let zeroRemovalSuccesses = 0, positiveRemovalSuccesses = 0, maxConfirmedRemoved = 0, maxConfirmedRetained = 0
  for (const row of rows) {
    const bucket = thresholds.get(row.minExpiredDays) ?? { minExpiredDays: row.minExpiredDays, count: 0, ok: 0, failed: 0, unknown: 0 }
    bucket.count++
    thresholds.set(row.minExpiredDays, bucket)
    if (row.outcome === 'ok') {
      ok++
      confirmedRemoved += row.removedCount
      confirmedRetained += row.retainedCount
      maxConfirmedRemoved = Math.max(maxConfirmedRemoved, row.removedCount)
      maxConfirmedRetained = Math.max(maxConfirmedRetained, row.retainedCount)
      if (row.removedCount === 0) zeroRemovalSuccesses++
      else positiveRemovalSuccesses++
      bucket.ok++
    } else if (row.outcome === 'failed') { failed++; bucket.failed++ }
    else { unknown++; bucket.unknown++ }
  }
  return {
    total: rows.length, ok, failed, unknown, successRatePermille: rows.length ? Math.round(ok * 1000 / rows.length) : null,
    confirmedRemoved, confirmedRetained, zeroRemovalSuccesses, positiveRemovalSuccesses,
    maxConfirmedRemoved, maxConfirmedRetained, averageConfirmedRemoved: ok ? Math.round(confirmedRemoved * 10 / ok) / 10 : null,
    thresholds: [...thresholds.values()].map(({ minExpiredDays, count }) => ({ minExpiredDays, count })),
    outcomesByThreshold: [...thresholds.values()].map(({ minExpiredDays, ok, failed, unknown }) => ({ minExpiredDays, ok, failed, unknown })),
  }
}
function reportExportRows(reports: readonly BlogOfflineCleanupReport[], now: number): BlogOfflineCleanupReport[] {
  const selected = boundedCleanupReports(reports.slice(0, BLOG_OFFLINE_CLEANUP_REPORT_LIMIT), now)
  if (selected.length !== reports.length) throw new Error('invalid reports')
  return selected
}
export function encodeBlogOfflineCleanupReports(reports: readonly BlogOfflineCleanupReport[], now = Date.now()): string {
  const selected = reportExportRows(reports, now)
  const raw = JSON.stringify({ format: 'tangwz-blog-offline-cleanup-reports', version: 1, reports: selected }, null, 2)
  if (raw.length > BLOG_OFFLINE_CLEANUP_EXPORT_LIMIT) throw new Error('size')
  return raw
}
function cleanupCsvCell(value: string | number): string {
  const raw = String(value)
  const safe = typeof value === 'string' && /^[\s]*[=+@-]/u.test(raw) ? `'${raw}` : raw
  return /[",\n\r]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
/** A second explicit format for spreadsheets; no article or undo metadata is added. */
export function encodeBlogOfflineCleanupReportsCsv(reports: readonly BlogOfflineCleanupReport[], now = Date.now()): string {
  const rows = reportExportRows(reports, now)
  const output = [['执行时间', '到期门槛（天）', '结果', '移除篇数', '保留篇数'],
    ...rows.map(row => [new Date(row.at).toISOString(), row.minExpiredDays, row.outcome === 'ok' ? '成功' : row.outcome === 'failed' ? '失败' : '未知', row.removedCount, row.retainedCount])]
    .map(row => row.map(cell => cleanupCsvCell(cell)).join(',')).join('\n') + '\n'
  if (output.length > BLOG_OFFLINE_CLEANUP_EXPORT_LIMIT) throw new Error('size')
  return output
}

function appendCleanupReport(reports: readonly BlogOfflineCleanupReport[], report: BlogOfflineCleanupReport, now: number) {
  return boundedCleanupReports([report, ...reports.filter(item => item.at !== report.at)], now)
}

export interface BlogOfflineCleanupPreview {
  origin: string
  at: number
  dueAt: number
  minExpiredDays: CleanupRule['minExpiredDays']
  intervalDays: CleanupRule['intervalDays']
  eligibleCount: number
  eligibleBytes: number
  totalCount: number
  nextAfterRun: number
  paused: boolean
}

/** Read-only plan preview. It does not claim a cleanup, advance dueAt, or expose article bodies. */
export function previewBlogOfflineCleanup(storage: StoragePort, origin: string,
  schedule: BlogOfflineCleanupSchedule | null, now = Date.now()): BlogOfflineCleanupPreview | null {
  if (!schedule) return null
  const current = readBlogOfflineCleanup(storage, origin, now)
  if (!current || JSON.stringify(current) !== JSON.stringify(schedule)) return null
  const inventory = listBlogOfflineArticles(storage, origin, now)
  const cutoff = now - current.minExpiredDays * 86_400_000
  const eligible = inventory.entries.filter(entry => entry.expiresAt <= cutoff)
  return {
    origin, at: now, dueAt: current.dueAt, minExpiredDays: current.minExpiredDays,
    intervalDays: current.intervalDays, eligibleCount: eligible.length,
    eligibleBytes: eligible.reduce((sum, entry) => sum + (inventory.details?.entryBytes.get(entry.slug) ?? 0), 0),
    totalCount: inventory.entries.length, nextAfterRun: current.dueAt + intervalMs(current), paused: current.dueAt > now,
  }
}

export function readBlogOfflineCleanup(storage: StoragePort, origin: string, now = Date.now()): BlogOfflineCleanupSchedule | null {
  checkContext(origin, now)
  let raw: string | null
  try { raw = storage.getItem(BLOG_OFFLINE_CLEANUP_KEY) } catch { return fail('unavailable') }
  if (raw === null) return null
  if (typeof raw !== 'string' || raw.length > 1024) return fail('corrupt')
  try {
    const rule = JSON.parse(raw) as BlogOfflineCleanupSchedule
    // Never interpret a partial, unknown-scope or disabled record as permission to clean the whole library.
    if (!rule || rule.version !== 1 || rule.origin !== origin || rule.enabled !== true || !validRule(rule) ||
      Object.keys(rule).length !== (Object.hasOwn(rule, 'reports') ? 9 : 8) ||
      !Number.isSafeInteger(rule.revision) || rule.revision < 0 || rule.revision > 0xffff_ffff ||
      !Number.isSafeInteger(rule.dueAt) || rule.dueAt < intervalMs(rule) || rule.dueAt > MAX_DATE) return fail('corrupt')
    if (rule.last !== null && (!validCleanupReport(rule.last, now) || rule.last.at > rule.dueAt - intervalMs(rule))) return fail('corrupt')
    if (Object.hasOwn(rule, 'reports') && (!Array.isArray(rule.reports) || rule.reports.length > BLOG_OFFLINE_CLEANUP_REPORT_LIMIT ||
      rule.reports.some((report: unknown) => !validCleanupReport(report, now)) ||
      new Set(rule.reports.map((report: BlogOfflineCleanupReport) => report.at)).size !== rule.reports.length ||
      rule.reports.some((report: BlogOfflineCleanupReport) => report.at > rule.dueAt - intervalMs(rule)))) return fail('corrupt')
    if (rule.reports) rule.reports = boundedCleanupReports(rule.reports, now)
    return rule
  } catch { return fail('corrupt') }
}

/** A stale editor or another tab's completed run must not re-enable or replace a newer policy. */
export function scheduleBlogOfflineCleanup(storage: StoragePort, origin: string, previous: BlogOfflineCleanupSchedule | null,
  rule: CleanupRule, now = Date.now()) {
  if (!rule || !validRule(rule)) return fail('invalid')
  return writeSchedule(storage, origin, previous, rule, now, previous?.last ?? null,
    previous?.reports ?? (previous?.last ? [previous.last] : undefined))
}
function writeSchedule(storage: StoragePort, origin: string, previous: BlogOfflineCleanupSchedule | null,
  rule: CleanupRule, now: number, last: BlogOfflineCleanupReport | null,
  reports?: readonly BlogOfflineCleanupReport[]) {
  const current = readBlogOfflineCleanup(storage, origin, now)
  if (JSON.stringify(current) !== JSON.stringify(previous)) return null
  const currentReports = reports ?? previous?.reports ?? (previous?.last ? [previous.last] : [])
  const nextReports = last ? appendCleanupReport(currentReports, last, now) : boundedCleanupReports(currentReports, now)
  const schedule: BlogOfflineCleanupSchedule = {
    version: 1, origin, enabled: true, revision: crypto.getRandomValues(new Uint32Array(1))[0],
    minExpiredDays: rule.minExpiredDays, intervalDays: rule.intervalDays, dueAt: now + intervalMs(rule),
    last: last && last.at <= now ? last : null, reports: nextReports,
  }
  const raw = JSON.stringify(schedule)
  if (raw.length > 1024) return fail('invalid')
  try { storage.setItem(BLOG_OFFLINE_CLEANUP_KEY, raw) } catch (error) { writeFailure(error) }
  return schedule
}

export function disableBlogOfflineCleanup(storage: StoragePort, origin: string, previous: BlogOfflineCleanupSchedule | null, now = Date.now()): boolean {
  let observed: string | null
  try { observed = storage.getItem(BLOG_OFFLINE_CLEANUP_KEY) } catch { return fail('unavailable') }
  let current: BlogOfflineCleanupSchedule | null
  try {
    current = readBlogOfflineCleanup(storage, origin, now)
    if (JSON.stringify(current) !== JSON.stringify(previous)) return false
  } catch (error) {
    // Allow explicit recovery only for a malformed record that remains byte-for-byte unchanged.
    if (!(error instanceof BlogOfflineStorageError && error.code === 'corrupt')) throw error
  }
  // localStorage has no compare-and-swap; repeat the exact read immediately before removal.
  try {
    if (storage.getItem(BLOG_OFFLINE_CLEANUP_KEY) !== observed) return false
  } catch { return fail('unavailable') }
  try { storage.removeItem(BLOG_OFFLINE_CLEANUP_KEY) } catch { fail('unavailable') }
  return true
}

/** Claim one elapsed interval before touching articles. Never replay missed intervals in a loop. */
export function runDueBlogOfflineCleanup(storage: StoragePort, origin: string, now = Date.now()) {
  const current = readBlogOfflineCleanup(storage, origin, now)
  if (!current || current.dueAt > now) return null
  const { minExpiredDays } = current
  const unknown: BlogOfflineCleanupReport = { at: now, minExpiredDays, outcome: 'unknown', removedCount: 0, retainedCount: 0 }
  const claim = writeSchedule(storage, origin, current, current, now, unknown,
    appendCleanupReport(current.reports ?? (current.last ? [current.last] : []), unknown, now))
  if (!claim) return null
  const claimed = JSON.stringify(claim)
  let inventory: BlogOfflineInventory | undefined
  let receipt: BlogOfflineCleanupReceipt | undefined
  let last: BlogOfflineCleanupReport
  try {
    const plan = planBlogOfflineRemoval(storage, origin, { minExpiredDays, slugs: null }, now)
    // Keep the manual exact-snapshot check, then recheck both keys just before the single article write.
    const base = storage.getItem(BLOG_OFFLINE_STORAGE_KEY)
    const result = applyBlogOfflineRemoval({
      getItem: () => base, removeItem: () => fail('invalid'),
      setItem(key, raw) {
        if (currentRaw(storage) !== base || storage.getItem(BLOG_OFFLINE_CLEANUP_KEY) !== claimed) fail('unavailable')
        storage.setItem(key, raw)
      },
    }, origin, plan, now)
    inventory = result
    receipt = result.receipt
    last = { at: now, minExpiredDays, outcome: 'ok', removedCount: result.removedCount, retainedCount: result.retainedCount }
  } catch {
    last = { at: now, minExpiredDays, outcome: 'failed', removedCount: 0, retainedCount: 0 }
  }
  // A separate report write can fail after a successful deletion. Keep the actual result for this panel.
  const schedule: BlogOfflineCleanupSchedule = {
    ...claim, last, reports: appendCleanupReport(claim.reports ?? [], last, now),
  }
  try {
    if (storage.getItem(BLOG_OFFLINE_CLEANUP_KEY) !== claimed) {
      if (!receipt?.removed.length) return null
      return { schedule, inventory, receipt, stored: readBlogOfflineCleanup(storage, origin, now), reportSaved: false }
    }
    storage.setItem(BLOG_OFFLINE_CLEANUP_KEY, JSON.stringify(schedule))
  } catch { return { schedule, inventory, receipt, stored: claim, reportSaved: false } }
  return { schedule, inventory, receipt, stored: schedule, reportSaved: true }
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
