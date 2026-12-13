import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV11,
  computeCompareSnapshotSummary,
  computeMetricTrendHighlights,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'daily', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeMetricTrendHighlights computes metric deltas, pctDelta, and strongestGain', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const trends = computeMetricTrendHighlights(report)

  assert.equal(trends.metrics.length, 4)
  const entries = trends.metrics.find((m) => m.key === 'entries')
  const photos = trends.metrics.find((m) => m.key === 'photos')
  assert.equal(entries?.delta, 2)
  assert.equal(entries?.pctDelta, 100)
  assert.equal(entries?.trend, 'up')
  assert.equal(photos?.delta, 10)
  assert.equal(photos?.pctDelta, 500)
  assert.equal(trends.strongestGain?.key, 'photos')
  assert.equal(trends.biggestDrop, null)
  assert.equal(trends.overallMomentum, 'growing')
})

test('computeCompareSnapshotSummary formats yearPairLabel and signed deltas', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const snapshot = computeCompareSnapshotSummary(report)

  assert.equal(snapshot.yearPairLabel, '2026 vs 2025')
  assert.equal(snapshot.entriesDeltaText, '+2 篇')
  assert.equal(snapshot.photosDeltaText, '+10 张')
  assert.equal(snapshot.snapshotLine, '2026 vs 2025 · 篇数 +2 篇 · 照片 +10 张')
})

test('buildYearbookCompareV11 produces coherent v11Headline for growing and cooling trends', () => {
  const growingReport = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const growingV11 = buildYearbookCompareV11(growingReport)
  assert.equal(growingV11.v11Headline, '篇数 +2 篇 · 照片 +10 张 · 整体升温')

  const coolingReport = buildYearbookCompareReport(sampleItems, 2025, 2026)
  const coolingV11 = buildYearbookCompareV11(coolingReport)
  assert.equal(coolingV11.trendHighlights.overallMomentum, 'cooling')
  assert.equal(coolingV11.v11Headline, '篇数 -2 篇 · 照片 -10 张 · 整体放缓')
})

test('buildYearbookCompareV11 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v11 = buildYearbookCompareV11(emptyReport)

  assert.equal(v11.trendHighlights.overallMomentum, 'empty')
  assert.equal(v11.trendHighlights.strongestGain, null)
  assert.equal(v11.trendHighlights.biggestDrop, null)
  assert.equal(v11.snapshot.entriesDeltaText, '持平')
  assert.equal(v11.snapshot.photosDeltaText, '持平')
  assert.equal(v11.v11Headline, '暂无对比趋势')
})
