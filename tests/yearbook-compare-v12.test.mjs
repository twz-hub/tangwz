import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV12,
  computeCategoryShiftSummary,
  computeMilestoneDeltaSummary,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'daily', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeCategoryShiftSummary computes source shares, deltas, and dominant/growing/declining sources', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const shift = computeCategoryShiftSummary(report)

  assert.equal(shift.sources.length, 4)

  const diary = shift.sources.find((s) => s.source === 'diary')
  assert.equal(diary?.countA, 2)
  assert.equal(diary?.countB, 0)
  assert.equal(diary?.delta, 2)
  assert.equal(diary?.shareA, 50)
  assert.equal(diary?.shareB, 0)
  assert.equal(diary?.shareDelta, 50)
  assert.equal(diary?.trend, 'up')

  const moment = shift.sources.find((s) => s.source === 'moment')
  assert.equal(moment?.countA, 0)
  assert.equal(moment?.countB, 2)
  assert.equal(moment?.delta, -2)
  assert.equal(moment?.trend, 'down')

  assert.equal(shift.dominantSourceA?.source, 'diary')
  assert.equal(shift.dominantSourceB?.source, 'moment')
  assert.equal(shift.topGrowingSource?.source, 'diary')
  assert.equal(shift.topDecliningSource?.source, 'moment')
})

test('computeMilestoneDeltaSummary formats streak, co-active months, and same-day echoes', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const milestone = computeMilestoneDeltaSummary(report)

  assert.equal(milestone.echoesCount, 1)
  assert.equal(milestone.longestStreakDelta, 2)
  assert.match(milestone.milestoneBadge, /连更 \+2 月/)
  assert.match(milestone.milestoneBadge, /同日回响 1 处/)
})

test('buildYearbookCompareV12 produces coherent v12Headline for active comparison', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v12 = buildYearbookCompareV12(report)

  assert.match(v12.v12Headline, /主力 我们的日记 \(50%\)/)
  assert.match(v12.v12Headline, /增幅最大 我们的日记 \(\+2\)/)
  assert.match(v12.v12Headline, /同日回响 1 处/)
})

test('buildYearbookCompareV12 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v12 = buildYearbookCompareV12(emptyReport)

  assert.equal(v12.categoryShift.dominantSourceA, null)
  assert.equal(v12.categoryShift.dominantSourceB, null)
  assert.equal(v12.categoryShift.topGrowingSource, null)
  assert.equal(v12.categoryShift.topDecliningSource, null)
  assert.equal(v12.milestoneSummary.milestoneBadge, '暂无里程碑变化')
  assert.equal(v12.v12Headline, '暂无分类与里程碑对比')
})
