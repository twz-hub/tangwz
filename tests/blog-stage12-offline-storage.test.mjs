import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BLOG_OFFLINE_STORAGE_COUNT, BLOG_OFFLINE_STORAGE_KEY, BLOG_OFFLINE_STORAGE_LIMIT, BLOG_OFFLINE_STORAGE_TTL,
  BlogOfflineStorageError, cleanupExpiredBlogOfflineArticles, clearBlogOfflineArticles, listBlogOfflineArticles, removeBlogOfflineArticle,
  retrieveBlogOfflineArticle, retrieveBlogOfflineArticleWithInventory, saveBlogOfflineArticle,
} from '../src/lib/blog-offline-storage.ts'

const origin = 'https://www.tangwz.cn'
const now = 1_700_000_000_000
const article = (slug, patch = {}) => ({ slug, title: `文章 ${slug}`, author: 'Tangwz', created_at: now - 1000,
  content_md: `# ${slug}\n\n完整正文 ${slug}。`, ...patch })
function storage(initial) {
  const data = new Map(initial ? [[BLOG_OFFLINE_STORAGE_KEY, initial]] : [])
  let failWrite = false, failRead = false, failRemove = false
  return {
    getItem(key) { if (failRead) throw new Error('private'); return data.get(key) ?? null },
    setItem(key, value) { if (failWrite) throw new Error('quota'); data.set(key, value) },
    removeItem(key) { if (failRemove) throw new Error('denied'); data.delete(key) },
    get value() { return data.get(BLOG_OFFLINE_STORAGE_KEY) },
    set failWrite(value) { failWrite = value }, set failRead(value) { failRead = value }, set failRemove(value) { failRemove = value },
    keys() { return [...data.keys()] },
  }
}
function code(fn, expected) { assert.throws(fn, error => error instanceof BlogOfflineStorageError && error.code === expected) }

test('explicit save lists estimated usage and expiry, replaces same slug, and never caches automatically', () => {
  const s = storage()
  assert.deepEqual(listBlogOfflineArticles(s, origin, now), { entries: [], estimatedBytes: 0 })
  const saved = saveBlogOfflineArticle(s, origin, article('first'), now)
  assert.equal(saved.entries.length, 1)
  assert.equal(saved.entries[0].slug, 'first')
  assert.equal(saved.entries[0].savedAt, now)
  assert.equal(saved.entries[0].expiresAt, now + BLOG_OFFLINE_STORAGE_TTL)
  assert.equal(saved.entries[0].expired, false)
  assert.equal(saved.estimatedBytes, s.value.length * 2)
  saveBlogOfflineArticle(s, origin, article('first', { title: '更新快照', content_md: '# 新正文' }), now + 1)
  const updated = listBlogOfflineArticles(s, origin, now + 1)
  assert.equal(updated.entries.length, 1)
  assert.equal(updated.entries[0].savedAt, now + 1)
  assert.equal(updated.entries[0].expiresAt, now + 1 + BLOG_OFFLINE_STORAGE_TTL)
  assert.equal(JSON.parse(s.value).entries[0].article.title, '更新快照')
  assert.equal(JSON.parse(s.value).entries[0].article.content_md, '# 新正文')
  assert.match(retrieveBlogOfflineArticle(s, origin, 'first', now + 1).html, /新正文/)
  assert.deepEqual(s.keys(), [BLOG_OFFLINE_STORAGE_KEY])
})

test('successful atomic save returns its validated inventory without a fallible post-write read', () => {
  const s = storage()
  let reads = 0, writes = 0
  const port = {
    getItem(key) { reads++; return s.getItem(key) },
    setItem(key, value) { writes++; s.setItem(key, value); s.failRead = true },
  }
  const result = saveBlogOfflineArticle(port, origin, article('committed'), now)
  assert.equal(reads, 1)
  assert.equal(writes, 1)
  assert.equal(result.entries[0].slug, 'committed')
  assert.equal(result.entries[0].expired, false)
  assert.equal(result.estimatedBytes, s.value.length * 2)
  s.failRead = false
  assert.deepEqual(result, listBlogOfflineArticles(s, origin, now))
})

test('retrieval rebuilds protected standalone HTML from untrusted stored text and rejects expiry', () => {
  const hostile = article('hostile', { title: '</title><script>alert(1)</script>',
    content_md: '# 文章\n\n<script>bad()</script> [label](javascript:alert(1)) ![secret](https://evil.invalid/image)' })
  const s = storage()
  saveBlogOfflineArticle(s, origin, hostile, now)
  // Tampering cannot inject active HTML; output is regenerated, not read as stored HTML.
  const raw = JSON.parse(s.value)
  raw.entries[0].article.content_md = '<img src=x onerror=alert(1)>\n\n[link](https://evil.invalid)'
  s.setItem(BLOG_OFFLINE_STORAGE_KEY, JSON.stringify(raw))
  const result = retrieveBlogOfflineArticle(s, origin, 'hostile', now + 1)
  const atomic = retrieveBlogOfflineArticleWithInventory(s, origin, 'hostile', now + 1)
  assert.deepEqual(atomic.inventory, listBlogOfflineArticles(s, origin, now + 1))
  assert.equal(atomic.article.html, result.html)
  const expired = retrieveBlogOfflineArticleWithInventory(s, origin, 'hostile', now + BLOG_OFFLINE_STORAGE_TTL)
  assert.equal(expired.error, 'expired')
  assert.equal(expired.inventory.entries[0].expired, true)
  assert.match(result.html, /Content-Security-Policy/)
  assert.match(result.html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.doesNotMatch(result.html, /<script\b|<img\b|<a\b|evil\.invalid|javascript:/i)
  assert.match(result.html, /links only|链接仅保留文字/)
  code(() => retrieveBlogOfflineArticle(s, origin, 'hostile', now + BLOG_OFFLINE_STORAGE_TTL), 'expired')
  assert.equal(listBlogOfflineArticles(s, origin, now + BLOG_OFFLINE_STORAGE_TTL).entries[0].expired, true)
})

test('save drops expired snapshots but refuses to evict live entries or exceed item limits', () => {
  const s = storage()
  for (let i = 0; i < BLOG_OFFLINE_STORAGE_COUNT; i++) saveBlogOfflineArticle(s, origin, article(`item-${i}`), now + i)
  const before = s.value
  code(() => saveBlogOfflineArticle(s, origin, article('extra'), now + BLOG_OFFLINE_STORAGE_COUNT), 'full')
  assert.equal(s.value, before)
  const raw = JSON.parse(before)
  raw.entries[0].savedAt = now
  raw.entries[0].expiresAt = now + BLOG_OFFLINE_STORAGE_TTL
  s.setItem(BLOG_OFFLINE_STORAGE_KEY, JSON.stringify(raw))
  const saved = saveBlogOfflineArticle(s, origin, article('new'), now + BLOG_OFFLINE_STORAGE_TTL)
  assert.equal(saved.entries.length, BLOG_OFFLINE_STORAGE_COUNT - 1)
  assert.ok(saved.entries.some(entry => entry.slug === 'new'))
  assert.ok(!saved.entries.some(entry => entry.slug === 'item-0'))
  assert.equal(BLOG_OFFLINE_STORAGE_COUNT, 10)
  assert.ok(BLOG_OFFLINE_STORAGE_LIMIT > saved.estimatedBytes)
})

test('quota, unavailable and malformed storage fail honestly without destroying prior data', () => {
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('kept'), now)
  const before = s.value
  s.failWrite = true
  code(() => saveBlogOfflineArticle(s, origin, article('new'), now + 1), 'unavailable')
  assert.equal(s.value, before)
  s.failWrite = false
  s.failRead = true
  code(() => listBlogOfflineArticles(s, origin, now), 'unavailable')
  s.failRead = false
  const corrupt = storage('{')
  code(() => listBlogOfflineArticles(corrupt, origin, now), 'corrupt')
  code(() => listBlogOfflineArticles(s, 'https://other.example', now), 'corrupt')
  const outOfRangeRevision = storage()
  saveBlogOfflineArticle(outOfRangeRevision, origin, article('bad-revision'), now)
  const malformedEnvelope = JSON.parse(outOfRangeRevision.value)
  malformedEnvelope.entries[0].revision = -1
  outOfRangeRevision.setItem(BLOG_OFFLINE_STORAGE_KEY, JSON.stringify(malformedEnvelope))
  code(() => listBlogOfflineArticles(outOfRangeRevision, origin, now), 'corrupt')
  const oversized = storage('x'.repeat(BLOG_OFFLINE_STORAGE_LIMIT / 2 + 1))
  code(() => listBlogOfflineArticles(oversized, origin, now), 'corrupt')
})

test('remove and clear are scoped to this library key, and clear works despite corrupt envelope', () => {
  const s = storage()
  s.setItem('unrelated', 'preserve')
  saveBlogOfflineArticle(s, origin, article('one'), now)
  saveBlogOfflineArticle(s, origin, article('two'), now + 1)
  removeBlogOfflineArticle(s, origin, 'one', now + 2)
  assert.deepEqual(listBlogOfflineArticles(s, origin, now + 2).entries.map(e => e.slug), ['two'])
  s.setItem(BLOG_OFFLINE_STORAGE_KEY, 'damaged')
  clearBlogOfflineArticles(s)
  assert.equal(s.value, undefined)
  assert.deepEqual(s.keys(), ['unrelated'])
  s.failRemove = true
  code(() => clearBlogOfflineArticles(s), 'unavailable')
})

test('explicit expiry cleanup uses the exact boundary, preserves live snapshots and reports updated usage without saving an article', () => {
  const s = storage()
  s.setItem('unrelated', 'preserve')
  saveBlogOfflineArticle(s, origin, article('expired'), now)
  saveBlogOfflineArticle(s, origin, article('live'), now + 1)
  const live = JSON.parse(s.value).entries.find(entry => entry.article.slug === 'live')
  const before = s.value
  const atExpiry = now + BLOG_OFFLINE_STORAGE_TTL
  assert.equal(listBlogOfflineArticles(s, origin, atExpiry).entries.filter(entry => entry.expired).length, 1)
  assert.equal(s.value, before, 'listing expired copies never cleans up automatically')
  const result = cleanupExpiredBlogOfflineArticles(s, origin, atExpiry)
  assert.equal(result.removedCount, 1)
  assert.deepEqual(result.entries.map(entry => entry.slug), ['live'])
  assert.equal(result.entries[0].expired, false)
  assert.equal(result.estimatedBytes, s.value.length * 2)
  assert.ok(result.estimatedBytes < before.length * 2)
  assert.deepEqual(JSON.parse(s.value).entries, [live], 'cleanup never renews or changes a valid snapshot')
  assert.deepEqual(s.keys(), ['unrelated', BLOG_OFFLINE_STORAGE_KEY])
  assert.match(retrieveBlogOfflineArticle(s, origin, 'live', atExpiry).html, /完整正文 live/)
  code(() => retrieveBlogOfflineArticle(s, origin, 'expired', atExpiry), 'missing')
  const empty = cleanupExpiredBlogOfflineArticles(s, origin, atExpiry + 1)
  assert.equal(empty.removedCount, 1)
  assert.deepEqual(empty.entries, [])
  assert.deepEqual(JSON.parse(s.value).entries, [])
})

test('expiry cleanup re-reads a renewed snapshot instead of deleting based on an old inventory', () => {
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('renewed'), now)
  const atExpiry = now + BLOG_OFFLINE_STORAGE_TTL
  assert.equal(listBlogOfflineArticles(s, origin, atExpiry).entries[0].expired, true)
  saveBlogOfflineArticle(s, origin, article('renewed', { title: '其他标签页更新', content_md: '# 新快照' }), atExpiry)
  const updated = s.value
  const result = cleanupExpiredBlogOfflineArticles(s, origin, atExpiry + 1)
  assert.equal(result.removedCount, 0)
  assert.equal(result.entries[0].title, '其他标签页更新')
  assert.equal(result.entries[0].savedAt, atExpiry)
  assert.equal(s.value, updated)
})

test('expiry cleanup is a write-free no-op for absent or live-only libraries, including denied writes', () => {
  const empty = storage()
  empty.failWrite = true
  assert.deepEqual(cleanupExpiredBlogOfflineArticles(empty, origin, now), { entries: [], estimatedBytes: 0, removedCount: 0 })
  assert.equal(empty.value, undefined)
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('live'), now)
  const before = s.value
  s.failWrite = true
  assert.equal(cleanupExpiredBlogOfflineArticles(s, origin, now + BLOG_OFFLINE_STORAGE_TTL - 1).removedCount, 0)
  assert.equal(s.value, before)
})

test('expiry cleanup fails closed and preserves bytes on quota, read, corruption, origin or invalid-time errors', () => {
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('expired'), now)
  const before = s.value
  const atExpiry = now + BLOG_OFFLINE_STORAGE_TTL
  s.failWrite = true
  code(() => cleanupExpiredBlogOfflineArticles(s, origin, atExpiry), 'unavailable')
  assert.equal(s.value, before)
  s.failWrite = false
  s.failRead = true
  code(() => cleanupExpiredBlogOfflineArticles(s, origin, atExpiry), 'unavailable')
  s.failRead = false
  code(() => cleanupExpiredBlogOfflineArticles(s, 'https://other.example', atExpiry), 'corrupt')
  code(() => cleanupExpiredBlogOfflineArticles(s, origin, -1), 'invalid')
  assert.equal(s.value, before)
  for (const raw of ['{', 'x'.repeat(BLOG_OFFLINE_STORAGE_LIMIT / 2 + 1)]) {
    const corrupt = storage(raw)
    code(() => cleanupExpiredBlogOfflineArticles(corrupt, origin, atExpiry), 'corrupt')
    assert.equal(corrupt.value, raw)
  }
})

test('bounds metadata, body and canonical origin before writing', () => {
  const s = storage()
  code(() => saveBlogOfflineArticle(s, origin, article('../bad'), now), 'invalid')
  code(() => saveBlogOfflineArticle(s, origin, article('large', { content_md: 'x'.repeat(1_500_001) }), now), 'invalid')
  code(() => saveBlogOfflineArticle(s, 'https://www.tangwz.cn/', article('valid'), now), 'invalid')
  assert.equal(s.value, undefined)
})
