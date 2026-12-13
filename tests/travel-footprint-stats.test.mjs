import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeCityRevisits,
  buildMonthlyFootprintGrid,
  buildTravelFootprintStats,
  computeTravelVelocityAndStreak,
  computeTripDurationDays,
  formatFootprintReportText,
  inferSeason,
} from '../src/lib/travel-footprint-stats.ts'

const sampleTrips = [
  {
    id: 1,
    title: '青岛看海',
    destination: '青岛',
    start_date: '2025-05-01',
    end_date: '2025-05-04',
    status: 'completed',
    author: 'tangwz',
  },
  {
    id: 2,
    title: '成都美食',
    destination: '成都',
    start_date: '2025-06-10',
    end_date: '2025-06-12',
    status: 'completed',
    author: 'lixq',
  },
  {
    id: 3,
    title: '重返青岛',
    destination: '青岛',
    start_date: '2026-07-01',
    end_date: '2026-07-03',
    status: 'planning',
    author: 'tangwz',
  },
]

const samplePlaces = [
  {
    id: 10,
    name: '栈桥',
    city: '青岛',
    visited_on: '2025-05-02',
    photo_count: 12,
    author: 'tangwz',
  },
  {
    id: 11,
    name: '宽窄巷子',
    city: '成都',
    visited_on: '2025-06-11',
    photo_count: 8,
    author: 'lixq',
  },
  {
    id: 12,
    name: '西湖',
    city: '杭州',
    visited_on: '2025-07-15',
    photo_count: 5,
    author: 'tangwz',
  },
]

test('inferSeason and computeTripDurationDays handle valid and invalid dates', () => {
  assert.equal(inferSeason('2025-04-15'), 'spring')
  assert.equal(inferSeason('2025-07-15'), 'summer')
  assert.equal(inferSeason('2025-10-15'), 'autumn')
  assert.equal(inferSeason('2025-01-15'), 'winter')
  assert.equal(inferSeason('invalid-date'), null)

  assert.equal(computeTripDurationDays('2025-05-01', '2025-05-04'), 4)
  assert.equal(computeTripDurationDays('2025-05-04', '2025-05-01'), 1)
})

test('buildTravelFootprintStats and formatFootprintReportText aggregate core metrics', () => {
  const stats = buildTravelFootprintStats(sampleTrips, samplePlaces)
  assert.equal(stats.totalTrips, 3)
  assert.equal(stats.completedTrips, 2)
  assert.equal(stats.planningTrips, 1)
  assert.equal(stats.totalPlaces, 3)
  assert.equal(stats.totalCities, 3)
  assert.equal(stats.totalPhotos, 25)
  assert.deepEqual(stats.availableYears, ['2026', '2025'])
  assert.equal(stats.milestones.mostVisitedCity?.city, '青岛')

  const report = formatFootprintReportText(stats)
  assert.ok(report.includes('Tangwz & Lixq'))
  assert.ok(report.includes('青岛'))
})

test('buildMonthlyFootprintGrid computes 12-month density and normalized intensity', () => {
  const grid = buildMonthlyFootprintGrid(sampleTrips, samplePlaces)
  assert.equal(grid.length, 12)

  const may = grid[4]
  assert.equal(may.month, 5)
  assert.equal(may.tripCount, 1)
  assert.equal(may.placeCount, 1)
  assert.equal(may.photoCount, 12)
  assert.equal(may.totalEvents, 2)
  assert.equal(may.intensity, 4)

  const jan = grid[0]
  assert.equal(jan.totalEvents, 0)
  assert.equal(jan.intensity, 0)

  const only2026 = buildMonthlyFootprintGrid(sampleTrips, samplePlaces, { year: '2026' })
  assert.equal(only2026[6].tripCount, 1)
  assert.equal(only2026[4].totalEvents, 0)
})

test('computeTravelVelocityAndStreak computes active months, streaks, and trip cadence', () => {
  const velocity = computeTravelVelocityAndStreak(sampleTrips, samplePlaces)
  // Active months: 2025-05, 2025-06, 2025-07 (streak 3), and 2026-07 (streak 1)
  assert.equal(velocity.activeMonths, 4)
  assert.equal(velocity.longestMonthlyStreak, 3)
  assert.equal(velocity.currentMonthlyStreak, 1)
  assert.equal(typeof velocity.averageDaysBetweenTrips, 'number')
  assert.ok(velocity.averageDaysBetweenTrips > 0)
  assert.equal(velocity.tripsPerActiveYear, 1.5)

  const single = computeTravelVelocityAndStreak([sampleTrips[0]], [])
  assert.equal(single.averageDaysBetweenTrips, null)
  assert.equal(single.longestMonthlyStreak, 1)
})

test('analyzeCityRevisits identifies revisited cities, span days, and revisit rate', () => {
  const revisits = analyzeCityRevisits(sampleTrips, samplePlaces)
  // 青岛: 2 trips + 1 place = 3 visits across 2025 and 2026
  // 成都: 1 trip + 1 place = 2 visits in 2025
  // 杭州: 1 place = 1 visit
  assert.equal(revisits.revisitedCities.length, 2)
  assert.equal(revisits.oneTimeCitiesCount, 1)
  assert.equal(revisits.revisitRate, 67)

  const qingdao = revisits.revisitedCities[0]
  assert.equal(qingdao.city, '青岛')
  assert.equal(qingdao.totalVisits, 3)
  assert.equal(qingdao.distinctYears, 2)
  assert.equal(qingdao.firstDate, '2025-05-01')
  assert.equal(qingdao.latestDate, '2026-07-01')
  assert.ok(qingdao.spanDays > 400)
})
