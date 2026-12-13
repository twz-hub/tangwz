import assert from 'node:assert/strict'
import test from 'node:test'

import {
  boostRecentHubEntries,
  buildHubSearchPreviewSummary,
  buildHubSearchV13,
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

test('boostRecentHubEntries promotes recent non-pinned entries after pinned entries', () => {
  const { results, recentBoostCount } = boostRecentHubEntries(
    SAMPLE_ENTRIES,
    ['/blog/kyoto-autumn', '/love'],
    ['love'],
  )
  assert.equal(recentBoostCount, 1)
  assert.deepEqual(
    results.map((r) => r.id),
    ['route:love', 'post:kyoto-autumn', 'route:trips', 'action:toggle-minimal'],
  )

  const noRecent = boostRecentHubEntries(SAMPLE_ENTRIES, [], ['love'])
  assert.equal(noRecent.recentBoostCount, 0)
  assert.deepEqual(
    noRecent.results.map((r) => r.id),
    SAMPLE_ENTRIES.map((r) => r.id),
  )
})

test('buildHubSearchPreviewSummary formats empty and populated summaries', () => {
  const emptySummary = buildHubSearchPreviewSummary([])
  assert.equal(emptySummary.totalResults, 0)
  assert.equal(emptySummary.topEntryId, null)
  assert.equal(emptySummary.headline, '暂无匹配结果')

  const summary = buildHubSearchPreviewSummary(SAMPLE_ENTRIES, {
    pinnedBoostCount: 1,
    recentBoostCount: 2,
  })
  assert.equal(summary.totalResults, 4)
  assert.equal(summary.pinnedCount, 1)
  assert.equal(summary.recentHitCount, 2)
  assert.equal(summary.topEntryId, 'route:trips')
  assert.equal(summary.topEntryTitle, '旅行足迹')
  assert.match(summary.headline, /共 4 项/)
  assert.match(summary.headline, /置顶 1 项/)
  assert.match(summary.headline, /最近访问 2 项/)
})

test('buildHubSearchV13 integrates recentBoostCount and previewSummary with v12', () => {
  const res = buildHubSearchV13(SAMPLE_ENTRIES, '旅行', {
    pinnedIds: ['trips'],
    recentRoutes: ['/blog/kyoto-autumn'],
  })
  assert.equal(res.isEmpty, false)
  assert.equal(res.pinnedBoostCount, 1)
  assert.equal(res.recentBoostCount, 1)
  assert.equal(res.results[0]?.id, 'route:trips')
  assert.equal(res.results[1]?.id, 'post:kyoto-autumn')
  assert.equal(res.previewSummary.totalResults, res.results.length)
  assert.equal(res.previewSummary.topEntryId, 'route:trips')
})
