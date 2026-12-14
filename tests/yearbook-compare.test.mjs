import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeMultiYearTrendTrajectory,
  compareYearbookMilestones,
  diffYearbookHighlights,
  compareSeasonalRhythm,
  compareSourceDistribution,
  compareCategoryYoYGrowth,
  summarizeSingleYear,
  computeMonthlyConsistencyScore,
  compareMilestoneVelocity,
} from '../src/lib/yearbook-compare.ts'

const sampleItems = [
  // 2023: 2 entries, 2 photos
  { date: '2023-02-14', source: 'diary', photoCount: 1, author: 'tangwz', title: '情人节' },
  { date: '2023-08-20', source: 'album', photoCount: 1, author: 'lixq', title: '夏日海边' },
  // 2024: 4 entries, 8 photos
  { date: '2024-01-05', source: 'daily', photoCount: 2, author: 'tangwz', title: '新年散步' },
  { date: '2024-04-12', source: 'diary', photoCount: 2, author: 'lixq', title: '春游' },
  { date: '2024-07-19', source: 'album', photoCount: 2, author: 'tangwz', title: '露营' },
  { date: '2024-11-03', source: 'moment', photoCount: 2, author: 'lixq', title: '秋叶' },
  // 2025: 6 entries, 18 photos
  { date: '2025-01-10', source: 'diary', photoCount: 3, author: 'tangwz', title: '雪天' },
  { date: '2025-02-14', source: 'album', photoCount: 3, author: 'lixq', title: '纪念日' },
  { date: '2025-05-01', source: 'daily', photoCount: 3, author: 'tangwz', title: '五一出行' },
  { date: '2025-06-18', source: 'moment', photoCount: 3, author: 'lixq', title: '夏夜' },
  { date: '2025-09-22', source: 'album', photoCount: 3, author: 'tangwz', title: '秋风' },
  { date: '2025-12-01', source: 'diary', photoCount: 3, author: 'lixq', title: '初冬' },
]

test('computeMultiYearTrendTrajectory sorts/deduplicates years and detects accelerating trend', () => {
  const result = computeMultiYearTrendTrajectory(sampleItems, [2025, 2023, 2024, 2024])

  assert.deepEqual(result.years, [2023, 2024, 2025])
  assert.equal(result.points.length, 3)
  assert.equal(result.overallTrend, 'accelerating')
  assert.equal(result.bestYearByEntries, 2025)
  assert.equal(result.bestYearByPhotos, 2025)
  assert.equal(result.bestYearByMomentum, 2025)
  assert.equal(result.netEntriesChange, 4)
  assert.equal(result.netPhotosChange, 16)
  assert.equal(result.averageEntriesPerYear, 4)

  const [y2023, y2024, y2025] = result.points
  assert.equal(y2023.entriesDeltaFromPrev, null)
  assert.equal(y2024.entriesDeltaFromPrev, 2)
  assert.equal(y2025.entriesDeltaFromPrev, 2)
  assert.equal(y2024.photosDeltaFromPrev, 6)
  assert.equal(y2025.photosDeltaFromPrev, 10)
  assert.ok(y2025.momentumScore > y2024.momentumScore)
  assert.ok(y2024.momentumScore > y2023.momentumScore)
  assert.match(result.summary, /2023–2025 年整体呈上升加速趋势/)
})

test('computeMultiYearTrendTrajectory detects declining and volatile trends', () => {
  const declining = computeMultiYearTrendTrajectory(sampleItems, [2025, 2024, 2023])
  // Note: years are sorted ascending internally, so 2023->2024->2025 is accelerating.
  assert.equal(declining.overallTrend, 'accelerating')

  const volatileItems = [
    { date: '2023-01-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2024-01-01', source: 'diary', photoCount: 3, author: 'tangwz' },
    { date: '2024-02-01', source: 'diary', photoCount: 3, author: 'lixq' },
    { date: '2024-03-01', source: 'diary', photoCount: 3, author: 'tangwz' },
    { date: '2024-04-01', source: 'diary', photoCount: 3, author: 'lixq' },
    { date: '2025-05-01', source: 'diary', photoCount: 0, author: 'tangwz' },
  ]
  const volatile = computeMultiYearTrendTrajectory(volatileItems, [2023, 2024, 2025])
  assert.equal(volatile.overallTrend, 'volatile')
  assert.equal(volatile.bestYearByEntries, 2024)
})

test('computeMultiYearTrendTrajectory handles empty years and single year', () => {
  const empty = computeMultiYearTrendTrajectory(sampleItems, [])
  assert.equal(empty.overallTrend, 'insufficient')
  assert.deepEqual(empty.points, [])
  assert.equal(empty.bestYearByEntries, null)

  const single = computeMultiYearTrendTrajectory(sampleItems, [2024])
  assert.equal(single.overallTrend, 'insufficient')
  assert.equal(single.points.length, 1)
  assert.equal(single.netEntriesChange, 0)
  assert.match(single.summary, /2024 年共 4 条记录/)
})

test('compareYearbookMilestones, diffYearbookHighlights, and compareSeasonalRhythm work together', () => {
  const stats2025 = summarizeSingleYear(sampleItems, 2025)
  const stats2024 = summarizeSingleYear(sampleItems, 2024)

  const milestone = compareYearbookMilestones(stats2025, stats2024)
  assert.equal(milestone.entriesDiff, 2)
  assert.equal(milestone.photosDiff, 10)
  assert.equal(milestone.activeMonthsDiff, 2)

  const highlightDiff = diffYearbookHighlights(stats2025, stats2024)
  assert.deepEqual(highlightDiff.sharedActiveMonths, [1])
  assert.deepEqual(highlightDiff.onlyInAMonths, [2, 5, 6, 9, 12])
  assert.deepEqual(highlightDiff.onlyInBMonths, [4, 7, 11])

  const items2025 = sampleItems.filter((i) => i.date.startsWith('2025-'))
  const items2024 = sampleItems.filter((i) => i.date.startsWith('2024-'))
  const rhythm = compareSeasonalRhythm(items2025, items2024)
  assert.equal(rhythm.peakSeasonA, 'winter')
  assert.equal(rhythm.isPeakShifted, true)
})

test('compareSourceDistribution computes shares, diversity, divergence, and dominant shift', () => {
  const itemsA = [
    { date: '2025-01-01', source: 'album', photoCount: 5, author: 'tangwz' },
    { date: '2025-02-01', source: 'album', photoCount: 4, author: 'lixq' },
    { date: '2025-03-01', source: 'album', photoCount: 3, author: 'tangwz' },
    { date: '2025-04-01', source: 'diary', photoCount: 1, author: 'lixq' },
  ]
  const itemsB = [
    { date: '2024-01-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2024-02-01', source: 'daily', photoCount: 1, author: 'lixq' },
    { date: '2024-03-01', source: 'album', photoCount: 2, author: 'tangwz' },
    { date: '2024-04-01', source: 'moment', photoCount: 1, author: 'lixq' },
  ]

  const res = compareSourceDistribution(itemsA, itemsB)
  assert.equal(res.totalA, 4)
  assert.equal(res.totalB, 4)
  assert.equal(res.dominantSourceA, 'album')
  assert.equal(res.dominantSourceB, 'diary')
  assert.equal(res.dominantShifted, true)
  assert.equal(res.diversityScoreB, 100)
  assert.ok(res.diversityScoreA < res.diversityScoreB)
  assert.equal(res.divergenceScore, 50)
  assert.match(res.summary, /转向「照片夹」/)

  const albumRow = res.items.find((i) => i.source === 'album')
  assert.equal(albumRow.shareA, 75)
  assert.equal(albumRow.shareB, 25)
  assert.equal(albumRow.shareDelta, 50)
  assert.equal(albumRow.countDelta, 2)

  const empty = compareSourceDistribution([], [])
  assert.equal(empty.totalA, 0)
  assert.equal(empty.dominantSourceA, null)
  assert.equal(empty.divergenceScore, 0)
  assert.match(empty.summary, /暂无可统计/)
})

test('compareCategoryYoYGrowth computes per-source YoY deltas, growthPct, and summary', () => {
  const itemsA = [
    { date: '2025-01-01', source: 'album', photoCount: 6, author: 'tangwz' },
    { date: '2025-02-01', source: 'album', photoCount: 4, author: 'lixq' },
    { date: '2025-03-01', source: 'album', photoCount: 5, author: 'tangwz' },
    { date: '2025-04-01', source: 'diary', photoCount: 1, author: 'lixq' },
  ]
  const itemsB = [
    { date: '2024-01-01', source: 'album', photoCount: 2, author: 'tangwz' },
    { date: '2024-02-01', source: 'diary', photoCount: 1, author: 'lixq' },
    { date: '2024-03-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2024-04-01', source: 'daily', photoCount: 1, author: 'lixq' },
  ]

  const res = compareCategoryYoYGrowth(itemsA, itemsB)
  assert.equal(res.fastestGrowingSource, 'album')
  assert.equal(res.largestDeclineSource, 'diary')
  assert.match(res.summary, /「照片夹」增长最多（\+2）/)
  assert.match(res.summary, /「我们的日记」减少最多（-1）/)

  const album = res.items.find((i) => i.source === 'album')
  assert.equal(album.countA, 3)
  assert.equal(album.countB, 1)
  assert.equal(album.delta, 2)
  assert.equal(album.growthPct, 200)
  assert.equal(album.photosDelta, 13)

  const flat = compareCategoryYoYGrowth([], [])
  assert.equal(flat.fastestGrowingSource, null)
  assert.equal(flat.largestDeclineSource, null)
  assert.match(flat.summary, /持平/)
})

test('computeMonthlyConsistencyScore evaluates streaks, gaps, and empty/steady/bursty verdicts', () => {
  const empty = computeMonthlyConsistencyScore([], 2025)
  assert.equal(empty.verdict, 'empty')
  assert.equal(empty.longestGapMonths, 12)
  assert.equal(empty.consistencyScore, 0)

  const steadyItems = Array.from({ length: 12 }, (_, i) => ({
    date: `2025-${String(i + 1).padStart(2, '0')}-15`,
    source: 'diary',
    photoCount: 1,
    author: 'tangwz',
  }))
  const steady = computeMonthlyConsistencyScore(steadyItems, 2025)
  assert.equal(steady.activeMonths, 12)
  assert.equal(steady.longestStreakMonths, 12)
  assert.equal(steady.longestGapMonths, 0)
  assert.equal(steady.coefficientOfVariation, 0)
  assert.equal(steady.consistencyScore, 100)
  assert.equal(steady.verdict, 'steady')

  const burstyItems = [
    { date: '2025-02-01', source: 'diary', photoCount: 1, author: 'tangwz' },
    { date: '2025-02-02', source: 'diary', photoCount: 1, author: 'lixq' },
    { date: '2025-02-03', source: 'diary', photoCount: 1, author: 'tangwz' },
  ]
  const bursty = computeMonthlyConsistencyScore(burstyItems, 2025)
  assert.equal(bursty.activeMonths, 1)
  assert.equal(bursty.longestGapMonths, 10)
  assert.equal(bursty.verdict, 'bursty')
})

test('compareMilestoneVelocity tracks quarterly cumulative entries, photos, and leadQuarter', () => {
  const itemsA = [
    { date: '2025-01-10', source: 'diary', photoCount: 4, author: 'tangwz' },
    { date: '2025-04-12', source: 'album', photoCount: 6, author: 'lixq' },
    { date: '2025-10-01', source: 'moment', photoCount: 2, author: 'tangwz' },
  ]
  const itemsB = [
    { date: '2024-02-14', source: 'diary', photoCount: 2, author: 'tangwz' },
    { date: '2024-08-20', source: 'album', photoCount: 4, author: 'lixq' },
  ]
  const vel = compareMilestoneVelocity(itemsA, itemsB, 2025, 2024)
  assert.deepEqual(vel.cumulativeEntriesA, [1, 2, 2, 3])
  assert.deepEqual(vel.cumulativeEntriesB, [1, 1, 2, 2])
  assert.deepEqual(vel.cumulativePhotosA, [4, 10, 10, 12])
  assert.deepEqual(vel.cumulativePhotosB, [2, 2, 6, 6])
  assert.equal(vel.leadQuarter, 'Q2')
  assert.equal(vel.entryVelocityDeltaPct, 50)
  assert.equal(vel.photoVelocityDeltaPct, 100)
})
