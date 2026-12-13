import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV9,
  computeConsistencyComparison,
  computeSourceMixShift,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-04-20', source: 'daily', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeSourceMixShift identifies dominant sources, gains/drops, and diversity', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const mix = computeSourceMixShift(report)

  assert.equal(mix.dominantSourceA?.source, 'diary')
  assert.equal(mix.dominantSourceA?.count, 2)
  assert.equal(mix.dominantSourceA?.share, 50)
  assert.equal(mix.dominantSourceB?.source, 'moment')
  assert.equal(mix.dominantSourceB?.share, 100)
  assert.equal(mix.biggestGainSource?.source, 'diary')
  assert.equal(mix.biggestGainSource?.delta, 2)
  assert.equal(mix.biggestDropSource?.source, 'moment')
  assert.equal(mix.biggestDropSource?.delta, -2)
  assert.equal(mix.diversityCountA, 3)
  assert.equal(mix.diversityCountB, 1)
})

test('computeConsistencyComparison tracks streak delta, activeMonthRate, and trend', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const consistency = computeConsistencyComparison(report)

  assert.equal(consistency.longestStreakA, 4)
  assert.equal(consistency.longestStreakB, 1)
  assert.equal(consistency.longestStreakDelta, 3)
  assert.equal(consistency.activeMonthRateA, 33.3)
  assert.equal(consistency.activeMonthRateB, 16.7)
  assert.equal(consistency.consistencyTrend, 'more-consistent')

  const reversed = buildYearbookCompareReport(sampleItems, 2025, 2026)
  assert.equal(computeConsistencyComparison(reversed).consistencyTrend, 'less-consistent')

  const sameYear = buildYearbookCompareReport(sampleItems, 2026, 2026)
  assert.equal(computeConsistencyComparison(sameYear).consistencyTrend, 'steady')
})

test('buildYearbookCompareV9 produces coherent v9Headline', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v9 = buildYearbookCompareV9(report)

  assert.equal(v9.sourceMixShift.dominantSourceA?.source, 'diary')
  assert.equal(v9.consistency.longestStreakA, 4)
  assert.equal(v9.v9Headline, '主力 我们的日记 (50%) · 最长连更 4 月 · 节奏更稳')
})

test('buildYearbookCompareV9 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v9 = buildYearbookCompareV9(emptyReport)

  assert.equal(v9.sourceMixShift.dominantSourceA, null)
  assert.equal(v9.sourceMixShift.dominantSourceB, null)
  assert.equal(v9.sourceMixShift.biggestGainSource, null)
  assert.equal(v9.sourceMixShift.biggestDropSource, null)
  assert.equal(v9.sourceMixShift.diversityCountA, 0)
  assert.equal(v9.consistency.longestStreakA, 0)
  assert.equal(v9.consistency.activeMonthRateA, 0)
  assert.equal(v9.consistency.consistencyTrend, 'empty')
  assert.equal(v9.v9Headline, '暂无内容分布 · 最长连更 0 月 · 暂无记录')
})
