import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodePresetFile, encodePresetFile, planPresetImport, readSharedSearchPreset,
} from '../src/lib/blog-search-filters.ts'
import { queueTagStatistics } from '../src/lib/blog-reading-queue.ts'
import {
  appendViewResolutions, planActivityViewImport, readViewResolutions, resolutionRecordKey,
  resolutionRecordLimit, viewResolutionRecords,
} from '../src/lib/home-activity-wall.ts'
import * as offline from '../src/lib/blog-offline-storage.ts'

const filters = (q = '') => ({ q, tag: '', collection: '', saved: false, match: 'phrase', in: 'all', sort: 'loaded', where: [] })
const view = (id, name, query = '') => ({ id, name, kind: 'all', author: 'all', order: 'newest', month: 'all', day: 'all', query })

test('Block76 search preset transfer stays allowlisted and resolves names only at import time', () => {
  const origin = 'https://example.test'
  const raw = encodePresetFile([filters('rain'), filters('snow')], origin)
  const imported = decodePresetFile(raw, origin)
  assert.deepEqual(imported.map(row => row.q), ['rain', 'snow'])
  assert.equal(raw.includes('"name"'), false)
  assert.equal(readSharedSearchPreset(`${origin}/blog?name=secret`, origin), null)
  const current = [{ ...filters('local'), name: 'Existing', default: true }]
  const plan = planPresetImport(current, [
    { filters: filters('new'), name: 'New', include: true, replace: false },
    { filters: filters('replacement'), name: 'Existing', include: true, replace: true },
  ])
  assert.equal(plan.canApply, true)
  assert.equal(plan.added, 1)
  assert.equal(plan.replaced, 1)
  assert.equal(plan.presets[0].default, true)
  assert.equal(plan.presets[0].q, 'replacement')
  assert.equal(plan.presets[1].name, 'New')
})

test('Block76 queue statistics count bounded personal labels without mixing public tags', () => {
  const items = [
    { slug: 'a', title: 'A', tags: ['later', 'favorite'] },
    { slug: 'b', title: 'B' },
    { slug: 'c', title: 'C', tags: ['later'] },
  ]
  const stats = queueTagStatistics(items, items.slice(0, 2))
  assert.deepEqual({ total: stats.total, visibleTotal: stats.visibleTotal, tagged: stats.tagged,
    untagged: stats.untagged, multiple: stats.multiple, assignments: stats.assignments, visibleUntagged: stats.visibleUntagged },
  { total: 3, visibleTotal: 2, tagged: 2, untagged: 1, multiple: 1, assignments: 3, visibleUntagged: 1 })
  assert.deepEqual(stats.rows.map(row => [row.tag, row.count, row.visibleCount]), [['later', 2, 1], ['favorite', 1, 1]])
})

test('Block76 home resolution records are profile-scoped, bounded and payload-free', () => {
  const now = 2_000_000_000_000
  const current = [view('local', 'Local')]
  const incoming = [view('local', 'Local', 'secret query'), view('new', 'New', 'private query')]
  const plan = planActivityViewImport(current, incoming, { local: 'skip', new: 'copy' })
  const records = viewResolutionRecords(plan, now)
  assert.equal(records.length, 2)
  assert.equal(records[0].action, 'skip')
  assert.equal(records[1].result, 'New')
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  const baseline = null
  assert.equal(appendViewResolutions(storage, 'tangwz', baseline, records, now), true)
  const raw = values.get(resolutionRecordKey('tangwz'))
  assert.equal(raw.includes('secret query'), false)
  assert.equal(raw.includes('private query'), false)
  assert.equal(readViewResolutions(raw, 'tangwz', now).length, 2)
  assert.deepEqual(readViewResolutions(values.get(resolutionRecordKey('lixq')) ?? null, 'lixq', now), [])
  const many = Array.from({ length: resolutionRecordLimit + 4 }, (_, index) => ({ ...records[1], at: now - index }))
  appendViewResolutions(storage, 'tangwz', raw, many, now)
  assert.equal(readViewResolutions(values.get(resolutionRecordKey('tangwz')), 'tangwz', now).length, resolutionRecordLimit)
})

test('Block76 offline plan preview is read-only and reflects the exact policy snapshot', () => {
  const origin = 'https://example.test'
  const now = 2_000_000_000_000
  const storageValues = new Map()
  const storage = { getItem: key => storageValues.get(key) ?? null, setItem: (key, value) => storageValues.set(key, value), removeItem: key => storageValues.delete(key) }
  const article = { slug: 'old', title: 'Old', author: 'author', content_md: '# old', created_at: now - 10_000 }
  const savedAt = now - offline.BLOG_OFFLINE_STORAGE_TTL - 2 * 86_400_000
  const articleRaw = JSON.stringify({ version: 1, origin, entries: [{ article, savedAt, expiresAt: savedAt + offline.BLOG_OFFLINE_STORAGE_TTL }] })
  storageValues.set(offline.BLOG_OFFLINE_STORAGE_KEY, articleRaw)
  const schedule = offline.scheduleBlogOfflineCleanup(storage, origin, null, { minExpiredDays: 3, intervalDays: 1 }, now)
  const before = storageValues.get(offline.BLOG_OFFLINE_STORAGE_KEY)
  const preview = offline.previewBlogOfflineCleanup(storage, origin, schedule, schedule.dueAt)
  assert.equal(preview.eligibleCount, 1)
  assert.ok(preview.eligibleBytes > 0)
  assert.equal(storageValues.get(offline.BLOG_OFFLINE_STORAGE_KEY), before)
  assert.equal(offline.readBlogOfflineCleanup(storage, origin, schedule.dueAt).revision, schedule.revision)
})
