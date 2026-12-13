import assert from 'node:assert/strict'
import test from 'node:test'

import {
  boostPinnedHubEntries,
  buildHubScopeChips,
  buildHubSearchV12,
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
    category: 'life',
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

test('buildHubScopeChips counts entries by kind and handles empty list', () => {
  const chips = buildHubScopeChips(SAMPLE_ENTRIES)
  assert.deepEqual(
    chips.map((c) => [c.scope, c.count]),
    [
      ['all', 4],
      ['route', 2],
      ['post', 1],
      ['action', 1],
    ],
  )

  const emptyChips = buildHubScopeChips([])
  assert.deepEqual(
    emptyChips.map((c) => c.count),
    [0, 0, 0, 0],
  )
})

test('boostPinnedHubEntries promotes pinned items while preserving relative order', () => {
  const { results, pinnedBoostCount } = boostPinnedHubEntries(SAMPLE_ENTRIES, ['love', 'post:kyoto-autumn'])
  assert.equal(pinnedBoostCount, 2)
  assert.deepEqual(
    results.map((r) => r.id),
    ['route:love', 'post:kyoto-autumn', 'route:trips', 'action:toggle-minimal'],
  )

  const noPins = boostPinnedHubEntries(SAMPLE_ENTRIES, [])
  assert.equal(noPins.pinnedBoostCount, 0)
  assert.deepEqual(
    noPins.results.map((r) => r.id),
    SAMPLE_ENTRIES.map((r) => r.id),
  )
})

test('buildHubSearchV12 integrates scopeChips and pinnedBoostCount with v11 result', () => {
  const res = buildHubSearchV12(SAMPLE_ENTRIES, '旅行', {
    pinnedIds: ['trips'],
  })
  assert.equal(res.isEmpty, false)
  assert.equal(res.pinnedBoostCount, 1)
  assert.equal(res.results[0]?.id, 'route:trips')
  assert.equal(res.scopeChips.find((c) => c.scope === 'all')?.count, res.results.length)
})
