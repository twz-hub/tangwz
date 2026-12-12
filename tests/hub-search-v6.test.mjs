import test from 'node:test'
import assert from 'node:assert/strict'

import {
  scoreHubFuzzyMatch,
  buildHubSearchV6,
} from '../src/lib/hubSearch.ts'

const SAMPLE_ENTRIES = [
  {
    id: 'trips',
    title: '旅行足迹',
    subtitle: '/trips · 共同旅行记录与路线',
    to: '/trips',
    kind: 'route',
    category: 'life',
    keywords: ['trips', 'travel', '足迹'],
  },
  {
    id: 'memories',
    title: '年度回忆册',
    subtitle: '/memories · 珍藏照片与时间线',
    to: '/memories',
    kind: 'route',
    category: 'life',
    keywords: ['memories', 'album', '回忆'],
  },
  {
    id: 'post-1',
    title: '杭州西湖秋日漫步',
    subtitle: '记录秋天的风景与咖啡',
    to: '/blog/hangzhou',
    kind: 'post',
    category: 'content',
    tags: ['旅行', '杭州'],
  },
]

test('scoreHubFuzzyMatch handles exact, substring, subsequence, and typo tolerance', () => {
  assert.equal(scoreHubFuzzyMatch('trips', 'trips'), 100)
  assert.ok(scoreHubFuzzyMatch('trip', 'trips') >= 70)
  assert.ok(scoreHubFuzzyMatch('trps', 'trips') >= 45)
  assert.ok(scoreHubFuzzyMatch('memores', 'memories') >= 30)
  assert.equal(scoreHubFuzzyMatch('', 'trips'), 0)
  assert.equal(scoreHubFuzzyMatch('xyz', 'trips'), 0)
})

test('buildHubSearchV6 returns direct v2 matches without fuzzy flag when exact', () => {
  const res = buildHubSearchV6(SAMPLE_ENTRIES, '杭州')
  assert.equal(res.usedFuzzy, false)
  assert.equal(res.results.length, 1)
  assert.equal(res.results[0].id, 'post-1')
})

test('buildHubSearchV6 falls back to fuzzy matching on typos that v2 misses', () => {
  const res = buildHubSearchV6(SAMPLE_ENTRIES, 'tripa')
  assert.equal(res.usedFuzzy, true)
  assert.ok(res.results.length >= 1)
  assert.equal(res.results[0].id, 'trips')
  assert.equal(res.results[0].matchedField, 'fuzzy')
})

test('buildHubSearchV6 respects scope and exclusion filters during fuzzy fallback', () => {
  const res = buildHubSearchV6(SAMPLE_ENTRIES, 'type:post -杭州 trpis')
  assert.equal(res.usedFuzzy, false)
  assert.equal(res.results.length, 0)
})

test('buildHubSearchV6 returns empty results for empty query', () => {
  const res = buildHubSearchV6(SAMPLE_ENTRIES, '   ')
  assert.equal(res.usedFuzzy, false)
  assert.equal(res.querySummary.hasFilters, false)
})
