import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV8,
  computeSeasonalShift,
  computeTopicTurnover,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步', excerpt: '海边咖啡' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游', excerpt: '樱花公园' },
  { date: '2026-04-20', source: 'daily', photoCount: 2, author: 'lixq', title: '春日周末', excerpt: '电影与晚风' },
  { date: '2026-05-01', source: 'moment', photoCount: 4, author: 'lixq', title: '五月野餐', excerpt: '草坪阳光' },
  { date: '2025-01-10', source: 'diary', photoCount: 1, author: 'tangwz', title: '冬日散步', excerpt: '雪夜火锅' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初', excerpt: '散步' },
]

test('computeSeasonalShift identifies peak seasons, gain/drop, and concentration', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const shift = computeSeasonalShift(report.seasonal)
  assert.equal(shift.peakSeasonA?.season, 'spring')
  assert.equal(shift.peakSeasonA?.countA, 3)
  assert.equal(shift.seasonalConcentrationA, 75)
  assert.equal(shift.biggestGainSeason?.season, 'spring')
  assert.equal(shift.biggestDropSeason?.season, 'summer')
})

test('computeTopicTurnover computes counts, turnoverRate, and continuityTrend', () => {
  const highContinuity = computeTopicTurnover({
    sharedTopics: [
      { token: '散步', countA: 3, countB: 2 },
      { token: '咖啡', countA: 2, countB: 2 },
      { token: '电影', countA: 2, countB: 1 },
    ],
    emergingInA: [{ token: '樱花', count: 2 }],
    fadingFromB: [],
  })
  assert.equal(highContinuity.sharedCount, 3)
  assert.equal(highContinuity.emergingCount, 1)
  assert.equal(highContinuity.fadingCount, 0)
  assert.equal(highContinuity.turnoverRate, 25)
  assert.equal(highContinuity.continuityTrend, 'high-continuity')

  const balanced = computeTopicTurnover({
    sharedTopics: [{ token: '散步', countA: 2, countB: 2 }],
    emergingInA: [{ token: '樱花', count: 2 }],
    fadingFromB: [],
  })
  assert.equal(balanced.turnoverRate, 50)
  assert.equal(balanced.continuityTrend, 'balanced-shift')

  const fresh = computeTopicTurnover({
    sharedTopics: [],
    emergingInA: [{ token: '樱花', count: 2 }],
    fadingFromB: [{ token: '火锅', count: 1 }],
  })
  assert.equal(fresh.turnoverRate, 100)
  assert.equal(fresh.continuityTrend, 'fresh-chapter')
})

test('buildYearbookCompareV8 produces coherent v8Headline', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v8 = buildYearbookCompareV8(report)
  assert.equal(v8.seasonalShift.peakSeasonA?.season, 'spring')
  assert.ok(v8.v8Headline.startsWith('旺季 春'))
  assert.ok(v8.v8Headline.includes('主题更替率'))
})

test('buildYearbookCompareV8 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v8 = buildYearbookCompareV8(emptyReport)
  assert.equal(v8.seasonalShift.peakSeasonA, null)
  assert.equal(v8.seasonalShift.peakSeasonB, null)
  assert.equal(v8.seasonalShift.biggestGainSeason, null)
  assert.equal(v8.seasonalShift.biggestDropSeason, null)
  assert.equal(v8.seasonalShift.seasonalConcentrationA, 0)
  assert.equal(v8.topicTurnover.turnoverRate, 0)
  assert.equal(v8.topicTurnover.continuityTrend, 'empty')
  assert.equal(v8.v8Headline, '暂无旺季数据 · 主题更替率 0% · 暂无主题')
})
