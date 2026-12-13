import assert from 'node:assert/strict'
import test from 'node:test'

import {
  boostFrequentHubEntries,
  buildHubSearchBreakdown,
  buildHubSearchV14,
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
]

test('boostFrequentHubEntries promotes frequent non-pinned non-recent entries by usage count', () => {
  const { results, frequentBoostCount } = boostFrequentHubEntries(
    SAMPLE_ENTRIES,
    {
      'post:kyoto-autumn': 5,
      'action:toggle-minimal': 2,
      'route:love': 10,
      'route:trips': 8,
    },
    ['love'],
    ['/trips'],
  )

  assert.equal(frequentBoostCount, 2)
  assert.deepEqual(
    results.map((r) => r.id),
    ['route:love', 'route:trips', 'post:kyoto-autumn', 'action:toggle-minimal'],
  )

  const noUsage = boostFrequentHubEntries(SAMPLE_ENTRIES, {})
  assert.equal(noUsage.frequentBoostCount, 0)
  assert.deepEqual(
    noUsage.results.map((r) => r.id),
    SAMPLE_ENTRIES.map((r) => r.id),
  )
})

test('buildHubSearchBreakdown counts kinds, categories, and dominantKind', () => {
  const empty = buildHubSearchBreakdown([])
  assert.equal(empty.total, 0)
  assert.equal(empty.dominantKind, null)
  assert.deepEqual(empty.byKind, { route: 0, post: 0, action: 0 })

  const breakdown = buildHubSearchBreakdown(SAMPLE_ENTRIES)
  assert.equal(breakdown.total, 4)
  assert.deepEqual(breakdown.byKind, { route: 2, post: 1, action: 1 })
  assert.deepEqual(breakdown.byCategory, { core: 1, life: 1, content: 1, action: 1 })
  assert.equal(breakdown.dominantKind, 'route')
})

test('buildHubSearchV14 integrates frequentBoostCount and breakdown with v13', () => {
  const res = buildHubSearchV14(SAMPLE_ENTRIES, '旅行', {
    pinnedIds: ['trips'],
    usageCounts: { 'post:kyoto-autumn': 4 },
  })
  assert.equal(res.isEmpty, false)
  assert.equal(res.pinnedBoostCount, 1)
  assert.equal(res.frequentBoostCount, 1)
  assert.equal(res.results[0]?.id, 'route:trips')
  assert.equal(res.results[1]?.id, 'post:kyoto-autumn')
  assert.equal(res.breakdown.total, res.results.length)
  assert.equal(res.breakdown.dominantKind, 'route')
})
