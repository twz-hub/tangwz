import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildHubFacetCounts,
  buildHubQueryCompletions,
  buildHubSearchV16,
  rankRecentHubQueries,
} from '../src/lib/hubSearch.ts'

const SAMPLE_ENTRIES = [
  {
    id: 'route:trips',
    title: '旅行足迹',
    subtitle: '两人去过的城市与预算记录',
    to: '/trips',
    kind: 'route',
    keywords: ['travel', 'trip', 'budget'],
    category: 'life',
  },
  {
    id: 'route:love',
    title: '情侣空间',
    subtitle: '纪念日、动态与心愿清单',
    to: '/love',
    kind: 'route',
    keywords: ['couple', 'anniversary'],
    category: 'core',
  },
  {
    id: 'action:toggle-minimal',
    title: '切换极简模式',
    subtitle: '隐藏次要卡片专注阅读',
    to: '/tangwz',
    kind: 'action',
    action: 'toggle-minimal',
    category: 'action',
  },
  {
    id: 'post:kyoto-autumn',
    title: '京都秋日漫步',
    subtitle: '清水寺与鸭川记录',
    to: '/blog/kyoto-autumn',
    kind: 'post',
    tags: ['旅行', '摄影'],
    updatedAt: 1760000000000,
    category: 'content',
  },
  {
    id: 'post:osaka-food',
    title: '大阪美食清单',
    subtitle: '道顿堀与黑门市场',
    to: '/blog/osaka-food',
    kind: 'post',
    tags: ['旅行', '美食'],
    updatedAt: 1760100000000,
    category: 'content',
  },
]

test('buildHubQueryCompletions prioritizes prefix matches, supports tags and macros, and respects limit', () => {
  const macroCompletions = buildHubQueryCompletions(SAMPLE_ENTRIES, 'macro:')
  assert.ok(macroCompletions.length >= 3)
  assert.ok(macroCompletions.every((item) => item.source === 'macro'))

  const tagCompletions = buildHubQueryCompletions(SAMPLE_ENTRIES, '#旅')
  assert.equal(tagCompletions.length, 1)
  assert.equal(tagCompletions[0]?.query, '#旅行')
  assert.equal(tagCompletions[0]?.source, 'tag')

  const limited = buildHubQueryCompletions(SAMPLE_ENTRIES, '', 2)
  assert.equal(limited.length, 2)
})

test('rankRecentHubQueries deduplicates case-insensitively and sorts by frequency then recency', () => {
  const ranked = rankRecentHubQueries([
    '  ',
    'Travel',
    'kyoto',
    'travel',
    'love',
    'KYOTO',
    'kyoto',
  ])

  assert.equal(ranked.length, 3)
  assert.deepEqual(ranked[0], { query: 'kyoto', count: 3, lastIndex: 6 })
  assert.deepEqual(ranked[1], { query: 'travel', count: 2, lastIndex: 3 })
  assert.deepEqual(ranked[2], { query: 'love', count: 1, lastIndex: 4 })

  assert.deepEqual(rankRecentHubQueries([], 5), [])
})

test('buildHubFacetCounts aggregates kind, category, and sorted topTags', () => {
  const facets = buildHubFacetCounts(SAMPLE_ENTRIES)

  assert.deepEqual(facets.byKind, { route: 2, post: 2, action: 1 })
  assert.deepEqual(facets.byCategory, { core: 1, life: 1, content: 2, action: 1 })
  assert.deepEqual(facets.byTag, { 旅行: 2, 摄影: 1, 美食: 1 })
  assert.equal(facets.topTags[0]?.tag, '旅行')
  assert.equal(facets.topTags[0]?.count, 2)
})

test('buildHubSearchV16 preserves v15 fields and adds completions, facets, and rankedRecent', () => {
  const res = buildHubSearchV16(SAMPLE_ENTRIES, '旅行', {
    recentQueries: ['旅行', '情侣空间', '旅行'],
    completionLimit: 4,
  })

  assert.equal(res.isEmpty, false)
  assert.equal(res.intent.kind, 'content')
  assert.ok(res.snippets['route:trips'])
  assert.ok(res.completions.length <= 4)
  assert.equal(res.facets.byKind.post, 2)
  assert.equal(res.rankedRecent[0]?.query, '旅行')
  assert.equal(res.rankedRecent[0]?.count, 2)
})
