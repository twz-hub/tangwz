import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  buildYearbookCompareV6,
  computeCategoryShift,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步', excerpt: '海边咖啡' },
  { date: '2026-02-14', source: 'moment', photoCount: 2, author: 'lixq', title: '情人节', excerpt: '一起做饭' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游', excerpt: '樱花公园' },
  { date: '2026-04-20', source: 'daily', photoCount: 2, author: 'lixq', title: '周末', excerpt: '电影与晚风' },
  { date: '2025-01-10', source: 'diary', photoCount: 1, author: 'tangwz', title: '去年冬日', excerpt: '雪夜火锅' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初', excerpt: '散步' },
]

test('computeCategoryShift ranks sources deterministically by shareDelta then countDelta', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const shifts = computeCategoryShift(report.statsA, report.statsB)
  assert.equal(shifts.length, 4)
  // 2026 has 25% each; 2025 has 50% diary, 50% moment, 0% album, 0% daily
  // All 4 have |shareDelta| = 25; daily/album have |countDelta| = 1, diary/moment have |countDelta| = 0
  assert.deepEqual(
    shifts.map((s) => s.source),
    ['daily', 'album', 'diary', 'moment'],
  )
  assert.equal(shifts[0].shareA, 25)
  assert.equal(shifts[0].shareB, 0)
  assert.equal(shifts[0].shareDelta, 25)
  assert.equal(shifts[2].shareDelta, -25)
})

test('computeCategoryShift handles zero-entry years without NaN', () => {
  const emptyStats = {
    year: 2026,
    entries: 0,
    photos: 0,
    activeMonths: 0,
    bySource: { diary: 0, daily: 0, album: 0, moment: 0 },
    byAuthor: { tangwz: 0, lixq: 0, other: 0 },
    monthlyCounts: new Array(12).fill(0),
    busiestMonth: null,
    topMemory: null,
  }
  const shifts = computeCategoryShift(emptyStats, { ...emptyStats, year: 2025 })
  assert.equal(shifts.length, 4)
  for (const s of shifts) {
    assert.equal(s.shareA, 0)
    assert.equal(s.shareB, 0)
    assert.equal(s.shareDelta, 0)
  }
})

test('buildYearbookCompareV6 summarizes sampleItems with positive highlightDeltaScore and verdict', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const v6 = buildYearbookCompareV6(report)
  // entries.delta=2 (*3=6) + photos.delta=10 + activeMonths.delta=2 (*5=10) + longestStreakDelta=3 (*4=12) + echoes=1 (*2=2) = 40
  assert.equal(v6.highlightDeltaScore, 40)
  assert.equal(v6.highlightVerdict, '全面跃升')
  assert.ok(v6.dominantShift)
  assert.equal(v6.dominantShift.source, 'daily')
  assert.equal(v6.streakSummary, '最长连月 +3 月 · 双人共创月持平')
})

test('buildYearbookCompareV6 handles empty items and declining year', () => {
  const emptyReport = buildYearbookCompareReport([], 2026, 2025)
  const emptyV6 = buildYearbookCompareV6(emptyReport)
  assert.equal(emptyV6.highlightDeltaScore, 0)
  assert.equal(emptyV6.highlightVerdict, '平缓过渡')
  assert.equal(emptyV6.dominantShift, null)
  assert.equal(emptyV6.streakSummary, '最长连月持平 · 双人共创月持平')

  const reversedReport = buildYearbookCompareReport(sampleItems, 2025, 2026)
  const reversedV6 = buildYearbookCompareV6(reversedReport)
  assert.ok(reversedV6.highlightDeltaScore < 0)
  assert.equal(reversedV6.highlightVerdict, '轻量沉淀')
})
