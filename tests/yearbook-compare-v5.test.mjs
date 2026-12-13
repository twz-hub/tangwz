import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildYearbookCompareReport,
  computeYearbookMilestoneDiff,
  computeYearbookPaceComparison,
  exportYearbookCompareJson,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  { date: '2026-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '冬日散步', excerpt: '海边咖啡' },
  { date: '2026-02-14', source: 'moment', photoCount: 2, author: 'lixq', title: '情人节', excerpt: '一起做饭' },
  { date: '2026-03-08', source: 'album', photoCount: 5, author: 'tangwz', title: '春游', excerpt: '樱花公园' },
  { date: '2026-04-20', source: 'daily', photoCount: 2, author: 'lixq', title: '周末', excerpt: '电影与晚风' },
  { date: '2025-01-10', source: 'diary', photoCount: 1, author: 'tangwz', title: '去年冬日', excerpt: '雪夜火锅' },
  { date: '2025-06-01', source: 'moment', photoCount: 1, author: 'lixq', title: '夏初', excerpt: '散步' },
]

test('buildYearbookCompareReport includes v5 pace and milestoneDiff', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  assert.equal(report.yearA, 2026)
  assert.equal(report.yearB, 2025)
  assert.equal(report.pace.avgEntriesPerActiveMonthA, 1)
  assert.equal(report.pace.avgEntriesPerActiveMonthB, 1)
  assert.equal(report.pace.avgPhotosPerEntryA, 3)
  assert.equal(report.pace.avgPhotosPerEntryB, 1)
  assert.equal(report.pace.peakMonthShareA, 25)
  assert.equal(report.milestoneDiff.echoesCount, 1)
  assert.equal(report.milestoneDiff.longestStreakDelta, 3)
})

test('computeYearbookPaceComparison classifies accelerating pace', () => {
  const pace = computeYearbookPaceComparison(
    {
      year: 2026,
      entries: 12,
      photos: 36,
      activeMonths: 6,
      bySource: { diary: 4, daily: 4, album: 2, moment: 2 },
      byAuthor: { tangwz: 6, lixq: 6, other: 0 },
      monthlyCounts: [2, 2, 2, 2, 2, 2, 0, 0, 0, 0, 0, 0],
      busiestMonth: { month: 1, label: '1月', count: 2 },
      topMemory: null,
    },
    {
      year: 2025,
      entries: 6,
      photos: 12,
      activeMonths: 6,
      bySource: { diary: 3, daily: 3, album: 0, moment: 0 },
      byAuthor: { tangwz: 3, lixq: 3, other: 0 },
      monthlyCounts: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
      busiestMonth: { month: 1, label: '1月', count: 1 },
      topMemory: null,
    },
  )
  assert.equal(pace.avgEntriesPerActiveMonthA, 2)
  assert.equal(pace.avgEntriesPerActiveMonthB, 1)
  assert.equal(pace.avgPhotosPerEntryA, 3)
  assert.equal(pace.paceVerdict, '稳步提速')
})

test('computeYearbookMilestoneDiff picks top positive growth axis', () => {
  const diff = computeYearbookMilestoneDiff(
    {
      balanceScoreA: 90,
      balanceScoreB: 70,
      coActiveMonthsA: 5,
      coActiveMonthsB: 2,
      longestStreakA: 6,
      longestStreakB: 3,
      photoDensityA: 3,
      photoDensityB: 1,
    },
    {
      sharedTopics: [],
      emergingInA: [{ token: '樱花', count: 2 }],
      fadingFromB: [{ token: '火锅', count: 1 }],
    },
    [],
    [
      { key: 'volume', label: '记录丰度', scoreA: 80, scoreB: 60, delta: 20 },
      { key: 'imagery', label: '影像珍藏', scoreA: 90, scoreB: 50, delta: 40 },
    ],
  )
  assert.equal(diff.longestStreakDelta, 3)
  assert.equal(diff.coActiveMonthsDelta, 3)
  assert.equal(diff.newTopicsCount, 1)
  assert.equal(diff.fadedTopicsCount, 1)
  assert.deepEqual(diff.topGrowthAxis, { label: '影像珍藏', delta: 40 })
})

test('exportYearbookCompareJson outputs version 5 with pace and milestoneDiff', () => {
  const report = buildYearbookCompareReport(sampleItems, 2026, 2025)
  const parsed = JSON.parse(exportYearbookCompareJson(report))
  assert.equal(parsed.version, 5)
  assert.ok(parsed.pace)
  assert.ok(parsed.milestoneDiff)
  assert.equal(parsed.milestoneDiff.echoesCount, 1)
})
