import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV10,
  computeMilestoneEchoSummary,
  computePeakMonthComparison,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'daily', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computePeakMonthComparison identifies peak months, delta, and quiet months', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const peak = computePeakMonthComparison(report)

  assert.equal(peak.peakMonthA?.month, 3)
  assert.equal(peak.peakMonthA?.count, 2)
  assert.equal(peak.peakMonthA?.share, 50)
  assert.equal(peak.peakMonthB?.month, 1)
  assert.equal(peak.peakMonthB?.count, 1)
  assert.equal(peak.peakMonthB?.share, 50)
  assert.equal(peak.peakCountDelta, 1)
  assert.equal(peak.quietMonthsA, 9)
  assert.equal(peak.quietMonthsB, 10)
})

test('computeMilestoneEchoSummary tracks same-day echoes and top memories', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const milestone = computeMilestoneEchoSummary(report)

  assert.equal(milestone.echoCount, 1)
  assert.equal(milestone.topEcho?.monthDay, '01-10')
  assert.equal(milestone.topEcho?.totalPhotos, 4)
  assert.equal(milestone.topMemoryA?.title, '春游')
  assert.equal(milestone.topMemoryA?.photoCount, 5)
  assert.equal(milestone.topMemoryB?.title, '夏初')
  assert.equal(milestone.topMemoryB?.photoCount, 1)
})

test('buildYearbookCompareV10 produces coherent v10Headline', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v10 = buildYearbookCompareV10(report)

  assert.equal(v10.peakComparison.peakMonthA?.month, 3)
  assert.equal(v10.milestoneEcho.echoCount, 1)
  assert.equal(v10.v10Headline, '峰值 3月 (2 篇) · 同日回响 1 处 · 留白 9 月')
})

test('buildYearbookCompareV10 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v10 = buildYearbookCompareV10(emptyReport)

  assert.equal(v10.peakComparison.peakMonthA, null)
  assert.equal(v10.peakComparison.peakMonthB, null)
  assert.equal(v10.peakComparison.peakCountDelta, 0)
  assert.equal(v10.peakComparison.quietMonthsA, 12)
  assert.equal(v10.milestoneEcho.echoCount, 0)
  assert.equal(v10.milestoneEcho.topEcho, null)
  assert.equal(v10.milestoneEcho.topMemoryA, null)
  assert.equal(v10.milestoneEcho.topMemoryB, null)
  assert.equal(v10.v10Headline, '暂无峰值月 · 同日回响 0 处 · 留白 12 月')
})
