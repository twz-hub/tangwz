import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractYearbookActiveFilters,
  groupYearbookSearchResults,
  normalizeYearbookSearchQuery,
  removeYearbookFilterToken,
  suggestYearbookSearchRecovery,
} from '../src/lib/yearbook-search.ts'

const sampleItems = [
  {
    key: 'diary:1',
    title: '春游植物园',
    excerpt: '樱花开了',
    content: '天气很好',
    date: '2026-04-12',
    author: 'Tangwz',
    location: '北京',
    tags: ['春游'],
    photos: ['a.jpg', 'b.jpg'],
    sourceLabel: '日记',
  },
  {
    key: 'moment:2',
    title: '海边日落',
    excerpt: '青岛看海',
    content: '傍晚的风',
    date: '2026-08-14',
    author: 'Lixq',
    location: '青岛',
    tags: ['海边'],
    photos: ['c.jpg'],
    sourceLabel: '动态',
  },
  {
    key: 'diary:3',
    title: '立秋',
    excerpt: '第一杯奶茶',
    content: '秋天到了',
    date: '2026-08-20',
    author: 'Tangwz',
    location: '家里',
    tags: ['日常'],
    photos: [],
    sourceLabel: '日记',
  },
]

test('normalizeYearbookSearchQuery collapses colon spaces and deduplicates tokens', () => {
  assert.equal(normalizeYearbookSearchQuery('   '), '')
  assert.equal(
    normalizeYearbookSearchQuery('  tag: 旅行   author: Tangwz  tag:旅行  海边  '),
    'tag:旅行 author:Tangwz 海边',
  )
})

test('extractYearbookActiveFilters and removeYearbookFilterToken manage active filter chips', () => {
  const query = 'source:diary season:summer tag:海边 has:photo -暴雨 青岛'
  const chips = extractYearbookActiveFilters(query)
  assert.ok(chips.some((c) => c.kind === 'source' && c.rawToken === 'source:diary'))
  assert.ok(chips.some((c) => c.kind === 'season' && c.rawToken === 'season:summer'))
  assert.ok(chips.some((c) => c.kind === 'tag' && c.rawToken === 'tag:海边'))
  assert.ok(chips.some((c) => c.kind === 'has-photo' && c.rawToken === 'has:photo'))
  assert.ok(chips.some((c) => c.kind === 'exclude' && c.rawToken === '-暴雨'))
  assert.ok(chips.some((c) => c.kind === 'keyword' && c.rawToken === '青岛'))

  const afterRemove = removeYearbookFilterToken(query, 'has:photo')
  assert.equal(afterRemove, 'source:diary season:summer tag:海边 -暴雨 青岛')
})

test('groupYearbookSearchResults groups items by month and by season', () => {
  const byMonth = groupYearbookSearchResults(sampleItems, 'month')
  assert.deepEqual(
    byMonth.map((g) => ({ key: g.key, count: g.count, photoCount: g.photoCount })),
    [
      { key: '2026-08', count: 2, photoCount: 1 },
      { key: '2026-04', count: 1, photoCount: 2 },
    ],
  )

  const bySeason = groupYearbookSearchResults(sampleItems, 'season')
  assert.deepEqual(
    bySeason.map((g) => ({ key: g.key, count: g.count })),
    [
      { key: 'spring', count: 1 },
      { key: 'summer', count: 2 },
    ],
  )
})

test('suggestYearbookSearchRecovery proposes relaxed queries for zero-result searches', () => {
  const suggestions = suggestYearbookSearchRecovery('tag:海边 has:photo -暴雨 青岛')
  assert.ok(suggestions.length >= 3)
  assert.equal(suggestions[0].reason, 'relax-photo')
  assert.equal(suggestions[0].query, 'tag:海边 -暴雨 青岛')
  assert.ok(suggestions.some((s) => s.reason === 'relax-exclude'))
  assert.ok(suggestions.some((s) => s.reason === 'relax-tag'))
})
