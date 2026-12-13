import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildZeroResultFallbacks,
  buildQueryRefineHints,
  buildHubSearchV9,
  buildHubSearchV8,
} from '../src/lib/hubSearch.ts'

const SAMPLE_ENTRIES = [
  {
    id: 'route:trips',
    title: '旅行足迹',
    subtitle: '/trips · 共同旅行记录与路线',
    to: '/trips',
    kind: 'route',
    category: 'life',
    keywords: ['trips', 'travel', '足迹'],
  },
  {
    id: 'route:memories',
    title: '年度回忆册',
    subtitle: '/memories · 珍藏照片与时间线',
    to: '/memories',
    kind: 'route',
    category: 'life',
    keywords: ['memories', 'album', '回忆'],
  },
  {
    id: 'post:hangzhou',
    title: '杭州西湖秋日漫步',
    subtitle: '记录秋天的风景与旅行咖啡',
    to: '/blog/hangzhou',
    kind: 'post',
    category: 'content',
    tags: ['旅行', '杭州'],
  },
  {
    id: 'action:toggle-minimal',
    title: '切换极简模式',
    subtitle: '快捷指令 · 切换全站极简视图与完整布局',
    to: '/',
    kind: 'action',
    category: 'action',
    action: 'toggle-minimal',
    keywords: ['minimal', '极简'],
  },
]

test('buildZeroResultFallbacks prioritizes usageCounts, recentRoutes, and pinnedIds', () => {
  const fallbacks = buildZeroResultFallbacks(SAMPLE_ENTRIES, {
    usageCounts: { 'post:hangzhou': 4 },
    recentRoutes: ['/memories'],
    pinnedIds: ['trips'],
    fallbackLimit: 3,
  })
  assert.equal(fallbacks.length, 3)
  assert.equal(fallbacks[0].id, 'post:hangzhou')
  assert.equal(fallbacks[1].id, 'route:memories')
  assert.equal(fallbacks[2].id, 'route:trips')
})

test('buildZeroResultFallbacks respects scope filter', () => {
  const postOnly = buildZeroResultFallbacks(SAMPLE_ENTRIES, {
    scope: 'post',
    fallbackLimit: 4,
  })
  assert.equal(postOnly.length, 1)
  assert.equal(postOnly[0].kind, 'post')
})

test('buildQueryRefineHints suggests scope narrowing when general query hits both routes and posts', () => {
  const v8 = buildHubSearchV8(SAMPLE_ENTRIES, '旅行')
  const hints = buildQueryRefineHints('旅行', v8)
  assert.equal(hints.length, 2)
  assert.equal(hints[0].query, 'post:旅行')
  assert.equal(hints[1].query, 'route:旅行')
})

test('buildHubSearchV9 populates fallbacks and refineHints on zero-result filtered query', () => {
  const res = buildHubSearchV9(SAMPLE_ENTRIES, 'nonexistent_xyz_query', {
    recentRoutes: ['/trips'],
    fallbackLimit: 2,
  })
  assert.equal(res.isEmpty, true)
  assert.equal(res.results.length, 0)
  assert.equal(res.fallbacks.length, 2)
  assert.equal(res.fallbacks[0].id, 'route:trips')
  assert.ok(res.refineHints.some((h) => h.query === '>'))
})

test('buildHubSearchV9 returns empty fallbacks on empty query or matched query', () => {
  const emptyRes = buildHubSearchV9(SAMPLE_ENTRIES, '   ')
  assert.equal(emptyRes.isEmpty, true)
  assert.deepEqual(emptyRes.fallbacks, [])
  assert.deepEqual(emptyRes.refineHints, [])

  const matchedRes = buildHubSearchV9(SAMPLE_ENTRIES, '旅行')
  assert.equal(matchedRes.isEmpty, false)
  assert.deepEqual(matchedRes.fallbacks, [])
})
