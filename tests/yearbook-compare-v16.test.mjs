import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV16,
  computeCompareV16MilestoneDelta,
  computeStreakConsistencyComparison,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'album', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeStreakConsistencyComparison computes streak, coActiveMonths, and tiers', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const streak = computeStreakConsistencyComparison(report)

  assert.equal(streak.longestStreakA, 3)
  assert.equal(streak.longestStreakB, 1)
  assert.equal(streak.longestStreakDelta, 2)
  assert.equal(streak.activeMonthsA, 3)
  assert.equal(streak.activeMonthsB, 2)
  assert.equal(streak.activeMonthsDelta, 1)
  assert.equal(streak.consistencyTierA, 'sporadic')
  assert.equal(streak.consistencyTierB, 'sporadic')
  assert.match(streak.consistencyVerdict, /连续记录拉长至 3 个月 \(\+2\)/)
})

test('computeMilestoneDeltaSummary extracts milestone diffs, growth and decline axes', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const milestone = computeCompareV16MilestoneDelta(report)

  assert.equal(milestone.longestStreakDelta, report.milestoneDiff.longestStreakDelta)
  assert.equal(milestone.coActiveMonthsDelta, report.milestoneDiff.coActiveMonthsDelta)
  assert.equal(milestone.newTopicsCount, report.milestoneDiff.newTopicsCount)
  assert.equal(milestone.fadedTopicsCount, report.milestoneDiff.fadedTopicsCount)
  assert.equal(milestone.echoesCount, report.milestoneDiff.echoesCount)
  assert.ok(milestone.echoesCount >= 1)
  assert.ok(milestone.topGrowthAxis !== null)
  assert.ok((milestone.topGrowthAxis?.delta ?? 0) > 0)
  assert.match(milestone.milestoneVerdict, /维度领先/)
})

test('buildYearbookCompareV16 produces coherent v16Headline for active comparison', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v16 = buildYearbookCompareV16(report)

  assert.match(v16.v16Headline, /连续记录拉长至 3 个月/)
  assert.match(v16.v16Headline, /维度领先/)
  assert.match(v16.v16Headline, /同日回响 1 处/)
})

test('buildYearbookCompareV16 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v16 = buildYearbookCompareV16(emptyReport)

  assert.equal(v16.streakConsistency.longestStreakA, 0)
  assert.equal(v16.streakConsistency.longestStreakB, 0)
  assert.equal(v16.streakConsistency.longestStreakDelta, 0)
  assert.equal(v16.streakConsistency.coActiveMonthsDelta, 0)
  assert.equal(v16.streakConsistency.activeMonthsDelta, 0)
  assert.equal(v16.streakConsistency.consistencyTierA, 'empty')
  assert.equal(v16.streakConsistency.consistencyTierB, 'empty')
  assert.equal(v16.streakConsistency.consistencyVerdict, '暂无连击与活跃度数据')

  assert.equal(v16.milestoneDelta.longestStreakDelta, 0)
  assert.equal(v16.milestoneDelta.newTopicsCount, 0)
  assert.equal(v16.milestoneDelta.fadedTopicsCount, 0)
  assert.equal(v16.milestoneDelta.echoesCount, 0)
  assert.equal(v16.milestoneDelta.topGrowthAxis, null)
  assert.equal(v16.milestoneDelta.topDeclineAxis, null)
  assert.equal(v16.milestoneDelta.milestoneVerdict, '暂无里程碑对比数据')

  assert.equal(v16.v16Headline, '暂无连击与里程碑对比')
})
