import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV15,
  computeQuarterlyMomentumShift,
  computeTopicOverlapSummary,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步' },
  { date: '2026-02-14', source: 'diary', photoCount: 2, author: 'lixq', title: '情人节' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游' },
  { date: '2026-03-20', source: 'album', photoCount: 2, author: 'lixq', title: '春日周末' },
  { date: '2025-01-10', source: 'moment', photoCount: 1, author: 'tangwz', title: '冬日散步' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初' },
]

test('computeTopicOverlapSummary computes shared, emerging, fading counts and overlapRate', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const overlap = computeTopicOverlapSummary(report)

  assert.equal(overlap.sharedCount, report.topics.sharedTopics.length)
  assert.equal(overlap.emergingCount, report.topics.emergingInA.length)
  assert.equal(overlap.fadingCount, report.topics.fadingFromB.length)
  assert.equal(
    overlap.totalUniqueTopics,
    overlap.sharedCount + overlap.emergingCount + overlap.fadingCount,
  )
  assert.ok(overlap.overlapRate >= 0 && overlap.overlapRate <= 100)
  assert.equal(overlap.topSharedTopic?.token, '冬日散步')
  assert.ok(overlap.topEmergingTopic !== null)
  assert.ok(overlap.topFadingTopic !== null)
  assert.match(overlap.topicVerdict, /主题/)
})

test('computeQuarterlyMomentumShift identifies strongest and most shifted quarters', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const shift = computeQuarterlyMomentumShift(report)

  assert.equal(shift.strongestQuarterA?.quarter, 'Q1')
  assert.ok((shift.strongestQuarterA?.momentumScore ?? 0) > 0)
  assert.equal(shift.strongestQuarterB?.quarter, 'Q1')
  assert.equal(shift.mostImprovedQuarter?.quarter, 'Q1')
  assert.ok((shift.mostImprovedQuarter?.deltaScore ?? 0) > 0)
  assert.equal(shift.mostDeclinedQuarter?.quarter, 'Q2')
  assert.ok((shift.mostDeclinedQuarter?.deltaScore ?? 0) < 0)
  assert.match(shift.momentumVerdict, /季度动能跃升 Q1/)
})

test('buildYearbookCompareV15 produces coherent v15Headline for active comparison', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v15 = buildYearbookCompareV15(report)

  assert.match(v15.v15Headline, /主题/)
  assert.match(v15.v15Headline, /季度动能跃升 Q1/)
  assert.match(v15.v15Headline, /新增焦点「/)
})

test('buildYearbookCompareV15 handles empty items gracefully', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const v15 = buildYearbookCompareV15(emptyReport)

  assert.equal(v15.topicOverlap.sharedCount, 0)
  assert.equal(v15.topicOverlap.emergingCount, 0)
  assert.equal(v15.topicOverlap.fadingCount, 0)
  assert.equal(v15.topicOverlap.totalUniqueTopics, 0)
  assert.equal(v15.topicOverlap.overlapRate, 0)
  assert.equal(v15.topicOverlap.topSharedTopic, null)
  assert.equal(v15.topicOverlap.topEmergingTopic, null)
  assert.equal(v15.topicOverlap.topFadingTopic, null)
  assert.equal(v15.topicOverlap.topicVerdict, '暂无主题重叠数据')

  assert.equal(v15.quarterlyShift.strongestQuarterA, null)
  assert.equal(v15.quarterlyShift.strongestQuarterB, null)
  assert.equal(v15.quarterlyShift.mostImprovedQuarter, null)
  assert.equal(v15.quarterlyShift.mostDeclinedQuarter, null)
  assert.equal(v15.quarterlyShift.momentumVerdict, '暂无季度动能数据')

  assert.equal(v15.v15Headline, '暂无主题重叠与季度动能对比')
})
