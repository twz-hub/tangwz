import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BLOG_OFFLINE_STORAGE_KEY as key, BLOG_OFFLINE_STORAGE_TTL as ttl, BLOG_OFFLINE_STORAGE_LIMIT as limit,
  inspectBlogOfflineSave, planBlogOfflineRemoval, applyBlogOfflineRemoval,
  listBlogOfflineArticles, saveBlogOfflineArticle,
} from '../src/lib/blog-offline-storage.ts'

const origin = 'https://www.tangwz.cn', now = 1_700_000_000_000
const article = (slug, patch = {}) => ({ slug, title: `Article ${slug}`, author: 'Author', created_at: now, content_md: `Body ${slug}`, ...patch })
function storage() {
  const data = new Map([['unrelated', 'keep']]), calls = []
  let denied = false
  return {
    calls, data,
    getItem(k) { calls.push('read'); return data.get(k) ?? null },
    setItem(k, value) { calls.push('write'); if (denied) throw Object.assign(new Error('private'), { name: 'QuotaExceededError' }); data.set(k, value) },
    removeItem(k) { calls.push('remove'); data.delete(k) },
    set denied(value) { denied = value },
  }
}
const raw = s => s.data.get(key)
const errorCode = (fn, code) => assert.throws(fn, error => error.code === code)

test('local inspection distinguishes missing, identical and all changed article fields without writes or freshness claims', () => {
  const s = storage(), a = article('one')
  assert.equal(inspectBlogOfflineSave(s, origin, a, now).comparison, 'missing')
  assert.equal(raw(s), undefined)
  saveBlogOfflineArticle(s, origin, a, now)
  const before = raw(s)
  s.calls.length = 0
  assert.equal(inspectBlogOfflineSave(s, origin, a, now).comparison, 'same')
  for (const patch of [{ title: 'new' }, { author: 'other' }, { content_md: 'new body' }, { created_at: now - 1 }]) {
    assert.equal(inspectBlogOfflineSave(s, origin, article('one', patch), now).comparison, 'different')
  }
  assert.equal(raw(s), before)
  assert.deepEqual(s.calls, Array(5).fill('read'))
})

test('inspection models replacement and expired eviction, bounds bytes conservatively, and detects count or byte overflow', () => {
  const s = storage()
  for (let i = 0; i < 10; i++) saveBlogOfflineArticle(s, origin, article(`item-${i}`), now + i)
  const full = inspectBlogOfflineSave(s, origin, article('extra'), now + 10)
  assert.equal(full.projectedCount, 11)
  assert.equal(full.fits, false)
  const replaced = inspectBlogOfflineSave(s, origin, article('item-0', { content_md: 'changed' }), now + 10)
  assert.equal(replaced.projectedCount, 10)
  assert.equal(replaced.fits, true)
  saveBlogOfflineArticle(s, origin, article('item-0', { content_md: 'changed' }), now + 10)
  assert.ok(raw(s).length * 2 <= replaced.projectedBytes)
  assert.equal(inspectBlogOfflineSave(s, origin, article('extra'), now + ttl + 10).projectedCount, 1)
  const large = storage()
  saveBlogOfflineArticle(large, origin, article('large', { content_md: 'x'.repeat(1_100_000) }), now)
  const overflow = inspectBlogOfflineSave(large, origin, article('other', { content_md: 'y'.repeat(1_100_000) }), now)
  assert.equal(overflow.fits, false)
  assert.ok(overflow.projectedBytes > limit)
  assert.equal(listBlogOfflineArticles(large, origin, now).entries.length, 1)
})

test('expiry warnings use exact three-day and expiration boundaries without renewing or cleaning anything', () => {
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('one'), now)
  const before = raw(s)
  assert.equal(inspectBlogOfflineSave(s, origin, article('one'), now + ttl - 3 * 86_400_000 - 1).expiringSoon, 0)
  assert.equal(inspectBlogOfflineSave(s, origin, article('one'), now + ttl - 3 * 86_400_000).expiringSoon, 1)
  const expired = inspectBlogOfflineSave(s, origin, article('one'), now + ttl)
  assert.equal(expired.expiringSoon, 0)
  assert.equal(expired.inventory.entries[0].expired, true)
  assert.ok(expired.expiredBytes > 0)
  assert.equal(expired.comparison, 'same', 'equal content is not a renewal')
  assert.equal(raw(s), before)
})

test('selected cleanup previews then commits one atomic write and preserves unselected live bytes and unrelated keys', () => {
  const s = storage()
  for (const slug of ['one', 'two', 'keep']) saveBlogOfflineArticle(s, origin, article(slug), now)
  const before = raw(s), kept = JSON.parse(before).entries.find(e => e.article.slug === 'keep')
  s.calls.length = 0
  const plan = planBlogOfflineRemoval(s, origin, ['one', 'one', 'two', 'absent'], now)
  assert.equal(plan.targets.length, 2)
  assert.equal(raw(s), before)
  assert.deepEqual(s.calls, ['read'])
  s.calls.length = 0
  const result = applyBlogOfflineRemoval(s, origin, plan, now)
  assert.deepEqual(s.calls, ['read', 'read', 'write'], 'confirmation rechecks the raw snapshot immediately before its single write')
  assert.equal(result.removedCount, 2)
  assert.equal(result.retainedCount, 0)
  assert.deepEqual(JSON.parse(raw(s)).entries, [kept])
  assert.equal(before.length * 2 - raw(s).length * 2, plan.estimatedFreedBytes)
  assert.equal(s.data.get('unrelated'), 'keep')
})

test('confirmation protects same-millisecond body replacements, new entries and legacy snapshots without revisions', () => {
  for (const legacy of [false, true]) {
    const s = storage()
    saveBlogOfflineArticle(s, origin, article('one'), now)
    if (legacy) {
      const data = JSON.parse(raw(s)); delete data.entries[0].revision
      s.data.set(key, JSON.stringify(data))
    }
    const plan = planBlogOfflineRemoval(s, origin, ['one'], now)
    const data = JSON.parse(raw(s))
    data.entries[0].article.content_md = 'changed without timestamp or revision change'
    s.data.set(key, JSON.stringify(data))
    saveBlogOfflineArticle(s, origin, article('added'), now)
    const before = raw(s)
    s.calls.length = 0
    const result = applyBlogOfflineRemoval(s, origin, plan, now)
    assert.equal(result.removedCount, 0)
    assert.equal(result.retainedCount, 1)
    assert.deepEqual(s.calls, ['read'])
    assert.equal(raw(s), before)
  }
})

test('missing targets and empty selection never recreate keys or write; updated targets can coexist with removed targets', () => {
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('one'), now)
  saveBlogOfflineArticle(s, origin, article('two'), now)
  const plan = planBlogOfflineRemoval(s, origin, ['one', 'two'], now)
  saveBlogOfflineArticle(s, origin, article('two', { title: 'Updated' }), now)
  const result = applyBlogOfflineRemoval(s, origin, plan, now)
  assert.equal(result.removedCount, 1)
  assert.equal(result.retainedCount, 1)
  assert.equal(result.entries[0].title, 'Updated')
  s.data.delete(key); s.calls.length = 0
  assert.equal(applyBlogOfflineRemoval(s, origin, plan, now).removedCount, 0)
  assert.deepEqual(s.calls, ['read'])
  assert.equal(raw(s), undefined)
  const empty = planBlogOfflineRemoval(s, origin, [], now)
  assert.equal(empty.estimatedFreedBytes, 0)
  assert.equal(applyBlogOfflineRemoval(s, origin, empty, now).removedCount, 0)
  assert.equal(raw(s), undefined)
})

test('quota failure is specific for saves; failed batch removal preserves every byte and remains retryable', () => {
  const s = storage()
  saveBlogOfflineArticle(s, origin, article('one'), now)
  const before = raw(s), plan = planBlogOfflineRemoval(s, origin, ['one'], now)
  s.denied = true
  errorCode(() => saveBlogOfflineArticle(s, origin, article('two'), now), 'quota')
  assert.equal(raw(s), before)
  errorCode(() => applyBlogOfflineRemoval(s, origin, plan, now), 'quota')
  assert.equal(raw(s), before)
  s.denied = false
  assert.equal(applyBlogOfflineRemoval(s, origin, plan, now).removedCount, 1)
})

test('new inspection and removal paths fail closed on corrupt, wrong-origin and oversized inputs', () => {
  const s = storage()
  s.data.set(key, '{')
  for (const fn of [() => inspectBlogOfflineSave(s, origin, article('one'), now),
    () => planBlogOfflineRemoval(s, origin, ['one'], now),
    () => applyBlogOfflineRemoval(s, origin, { targets: [] }, now)]) errorCode(fn, 'corrupt')
  assert.equal(raw(s), '{')
  s.data.delete(key)
  saveBlogOfflineArticle(s, origin, article('one'), now)
  const before = raw(s)
  errorCode(() => planBlogOfflineRemoval(s, 'https://other.example', ['one'], now), 'corrupt')
  errorCode(() => planBlogOfflineRemoval(s, origin, Array(11).fill('one'), now), 'invalid')
  errorCode(() => applyBlogOfflineRemoval(s, origin, { targets: [{ slug: 'one', snapshot: 'x'.repeat(limit) }] }, now), 'invalid')
  assert.equal(raw(s), before)
})
