import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildHubSavedPresets,
  buildHubSearchBreadcrumbs,
  buildHubSearchQuickStats,
  buildHubSearchV17,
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
    author: 'tangwz',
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
    author: 'lixq',
    updatedAt: 1760100000000,
    category: 'content',
  },
]

test('buildHubSavedPresets marks active preset, estimates counts, and supports custom presets', () => {
  const defaults = buildHubSavedPresets(SAMPLE_ENTRIES, 'post:')
  const postPreset = defaults.find((p) => p.id === 'preset:posts')
  assert.ok(postPreset)
  assert.equal(postPreset.active, true)
  assert.equal(postPreset.estimatedCount, 2)

  const travelPreset = defaults.find((p) => p.id === 'preset:travel')
  assert.ok(travelPreset)
  assert.equal(travelPreset.active, false)
  assert.equal(travelPreset.estimatedCount, 2)

  const custom = buildHubSavedPresets(SAMPLE_ENTRIES, 'cat:life', [
    { id: 'custom:life', label: '生活', query: 'cat:life' },
  ])
  assert.equal(custom.length, 1)
  assert.equal(custom[0]?.active, true)
  assert.equal(custom[0]?.estimatedCount, 1)
})

test('buildHubSearchBreadcrumbs decomposes filters and computes clearQuery steps', () => {
  const emptyCrumbs = buildHubSearchBreadcrumbs('   ')
  assert.equal(emptyCrumbs.length, 1)
  assert.equal(emptyCrumbs[0]?.key, 'root')

  const crumbs = buildHubSearchBreadcrumbs('post: #旅行 cat:content 京都')
  assert.deepEqual(
    crumbs.map((c) => c.key),
    ['root', 'scope', 'tag', 'category', 'query'],
  )
  assert.equal(crumbs[1]?.clearQuery, '#旅行 cat:content 京都')
  assert.equal(crumbs[2]?.clearQuery, 'post: cat:content 京都')
  assert.equal(crumbs[3]?.clearQuery, 'post: #旅行 京都')
  assert.equal(crumbs[4]?.clearQuery, 'post: #旅行 cat:content')
})

test('buildHubSearchQuickStats computes totals, matchRatio, and topKind', () => {
  const v17 = buildHubSearchV17(SAMPLE_ENTRIES, '旅行')
  assert.equal(v17.quickStats.totalEntries, 5)
  assert.equal(v17.quickStats.matchedEntries, 3)
  assert.equal(v17.quickStats.matchRatio, 0.6)
  assert.equal(v17.quickStats.hasActiveFilter, true)
  assert.equal(v17.quickStats.topKind, 'post')

  const emptyStats = buildHubSearchQuickStats([], {
    results: [],
    facets: {
      byKind: { route: 0, post: 0, action: 0 },
      byCategory: { core: 0, life: 0, content: 0, action: 0 },
      byTag: {},
      topTags: [],
    },
    querySummary: { chips: [], cleanQuery: '', hasFilters: false },
  })
  assert.equal(emptyStats.matchRatio, 0)
  assert.equal(emptyStats.topKind, null)
  assert.equal(emptyStats.hasActiveFilter, false)
})

test('buildHubSearchV17 preserves v16 fields and attaches presets, breadcrumbs, and quickStats', () => {
  const res = buildHubSearchV17(SAMPLE_ENTRIES, 'post: #旅行', {
    recentQueries: ['旅行', '京都'],
    completionLimit: 3,
  })

  assert.equal(res.isEmpty, false)
  assert.equal(res.results.length, 2)
  assert.ok(res.completions.length <= 3)
  assert.equal(res.facets.byKind.post, 2)
  assert.equal(res.rankedRecent[0]?.query, '京都')
  assert.ok(res.presets.length >= 4)
  assert.deepEqual(
    res.breadcrumbs.map((b) => b.key),
    ['root', 'scope', 'tag'],
  )
  assert.equal(res.quickStats.matchedEntries, 2)
  assert.equal(res.quickStats.topKind, 'post')
})
