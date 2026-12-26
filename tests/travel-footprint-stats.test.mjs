import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeAuthorFootprintBalance,
  analyzeCityRevisits,
  analyzeRegionalDistribution,
  analyzeSeasonalTravelRhythm,
  buildCityClusterDensity,
  buildCityTransitionSummary,
  buildFootprintHighlightTimeline,
  buildMonthlyFootprintGrid,
  buildTravelFootprintStats,
  buildTravelFootprintV5Insights,
  compareSeasonalTrendsByYear,
  compareYearlyFootprintDeltas,
  computeFootprintConsistencyIndex,
  computeFootprintDensityByQuarter,
  computeTravelVelocityAndStreak,
  computeTripDurationDays,
  computeTripDurationTiers,
  detectTravelAnniversaries,
  evaluateFootprintBadgeProgress,
  formatFootprintReportText,
  inferSeason,
  summarizeFootprintGapPeriods,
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
  assert.equal(inferSeason('0001-07-15'), 'summer')
  assert.equal(inferSeason('0000-07-15'), null)
  assert.equal(inferSeason('2024-02-30'), null)

  assert.equal(computeTripDurationDays('2025-05-01', '2025-05-04'), 4)
  assert.equal(computeTripDurationDays('2025-05-04', '2025-05-01'), 1)
  assert.equal(computeTripDurationDays('0099-12-31', '0100-01-01'), 2)
})

test('footprints retain four-digit years in trend, quarter, month streak and anniversary calculations', () => {
  const trips = ['0099-12-31', '0100-01-01'].map((date, index) => ({
    ...sampleTrips[index], start_date: date, end_date: date,
  }))
  const stats = buildTravelFootprintStats(trips, [])
  assert.deepEqual(compareSeasonalTrendsByYear(trips, []).years.map((entry) => entry.year), ['0099', '0100'])
  assert.deepEqual(computeFootprintDensityByQuarter(trips, []).quarters.map((entry) => entry.quarter), ['0099-Q4', '0100-Q1'])
  const { pace } = buildTravelFootprintV5Insights(trips, [], stats)
  assert.equal(pace.longestMonthlyStreak, 2)
  assert.equal(pace.avgGapDays, 1)
  const earlyTrip = { ...sampleTrips[0], start_date: '0004-02-29', end_date: '0004-02-29' }
  const summary = detectTravelAnniversaries([earlyTrip], [], '0005-02-28', 1)
  assert.equal(summary.anniversaries[0].daysOffset, 0)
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

test('analyzeRegionalDistribution aggregates visits, cities, photos, and percentages by region', () => {
  const regional = analyzeRegionalDistribution(sampleTrips, samplePlaces)
  assert.equal(regional.totalRegions, 2)
  assert.equal(regional.topRegion, '华东')

  const eastChina = regional.regions[0]
  assert.equal(eastChina.region, '华东')
  assert.equal(eastChina.tripCount, 2)
  assert.equal(eastChina.placeCount, 2)
  assert.equal(eastChina.cityCount, 2)
  assert.equal(eastChina.photoCount, 17)
  assert.equal(eastChina.totalEvents, 4)
  assert.equal(eastChina.percentage, 67)

  const southwest = regional.regions[1]
  assert.equal(southwest.region, '西南')
  assert.equal(southwest.totalEvents, 2)
  assert.equal(southwest.percentage, 33)

  const empty = analyzeRegionalDistribution([], [])
  assert.equal(empty.totalRegions, 0)
  assert.equal(empty.topRegion, null)
  assert.deepEqual(empty.regions, [])
})

test('compareYearlyFootprintDeltas computes year-over-year deltas and growth percentages', () => {
  const stats = buildTravelFootprintStats(sampleTrips, samplePlaces)
  const deltas = compareYearlyFootprintDeltas(stats.yearlyTrend)

  assert.equal(deltas.length, 2)
  assert.equal(deltas[0].year, '2025')
  assert.equal(deltas[0].previousYear, null)
  assert.equal(deltas[0].tripDelta, 0)
  assert.equal(deltas[0].tripGrowthPct, null)

  assert.equal(deltas[1].year, '2026')
  assert.equal(deltas[1].previousYear, '2025')
  assert.equal(deltas[1].tripDelta, -1)
  assert.equal(deltas[1].placeDelta, -3)
  assert.equal(deltas[1].cityDelta, -2)
  assert.equal(deltas[1].photoDelta, -25)
  assert.equal(deltas[1].daysDelta, -4)
  assert.equal(deltas[1].tripGrowthPct, -50)

  assert.deepEqual(compareYearlyFootprintDeltas([]), [])
})

test('analyzeAuthorFootprintBalance computes author shares, dominant author, and joint cities', () => {
  const balance = analyzeAuthorFootprintBalance(sampleTrips, samplePlaces)
  assert.equal(balance.totalCombinedEvents, 6)
  assert.equal(balance.dominantAuthor, 'tangwz')
  assert.equal(balance.jointCitiesCount, 0)

  assert.equal(balance.tangwz.trips, 2)
  assert.equal(balance.tangwz.places, 2)
  assert.equal(balance.tangwz.photos, 17)
  assert.equal(balance.tangwz.totalEvents, 4)
  assert.equal(balance.tangwz.eventSharePct, 67)

  assert.equal(balance.lixq.trips, 1)
  assert.equal(balance.lixq.places, 1)
  assert.equal(balance.lixq.photos, 8)
  assert.equal(balance.lixq.totalEvents, 2)
  assert.equal(balance.lixq.eventSharePct, 33)

  const empty = analyzeAuthorFootprintBalance([], [])
  assert.equal(empty.dominantAuthor, null)
  assert.equal(empty.totalCombinedEvents, 0)
})

test('analyzeSeasonalTravelRhythm computes dominant/quietest season, weekend rate, and diversity', () => {
  const rhythm = analyzeSeasonalTravelRhythm(sampleTrips, samplePlaces)
  // 2025-05 (spring): 1 trip + 1 place = 2; 2025-06/07 & 2026-07 (summer): 2 trips + 2 places = 4
  assert.equal(rhythm.dominantSeason, 'summer')
  assert.equal(rhythm.quietestSeason, 'autumn')
  assert.equal(rhythm.seasonDiversityCount, 2)
  assert.equal(rhythm.averageTripDays, 3.3)
  // 2025-05-01 (Thu), 2025-06-10 (Tue), 2026-07-01 (Wed) -> 0% weekend departures
  assert.equal(rhythm.weekendDepartureRate, 0)

  const weekendTrips = [
    { ...sampleTrips[0], start_date: '2025-05-02', end_date: '2025-05-04' }, // Friday
    { ...sampleTrips[1], start_date: '2025-06-14', end_date: '2025-06-15' }, // Saturday
  ]
  const weekendRhythm = analyzeSeasonalTravelRhythm(weekendTrips, [])
  assert.equal(weekendRhythm.weekendDepartureRate, 100)

  const empty = analyzeSeasonalTravelRhythm([], [])
  assert.equal(empty.dominantSeason, null)
  assert.equal(empty.quietestSeason, null)
  assert.equal(empty.seasonDiversityCount, 0)
  assert.equal(empty.averageTripDays, 0)
})

test('buildCityTransitionSummary orders route chronologically and aggregates transitions', () => {
  const summary = buildCityTransitionSummary(sampleTrips)
  assert.deepEqual(summary.orderedRoute, ['青岛', '成都', '青岛'])
  assert.equal(summary.uniqueCityCount, 2)
  assert.equal(summary.totalTransitions, 2)
  assert.equal(summary.transitions.length, 2)
  assert.deepEqual(summary.transitions[0], {
    from: '成都',
    to: '青岛',
    count: 1,
    latestDate: '2026-07-01',
  })

  // Consecutive duplicate cities collapse
  const repeated = buildCityTransitionSummary([
    sampleTrips[0],
    { ...sampleTrips[2], start_date: '2025-05-10', end_date: '2025-05-12' },
  ])
  assert.deepEqual(repeated.orderedRoute, ['青岛'])
  assert.equal(repeated.totalTransitions, 0)
  assert.deepEqual(repeated.transitions, [])

  const empty = buildCityTransitionSummary([])
  assert.deepEqual(empty.orderedRoute, [])
  assert.equal(empty.uniqueCityCount, 0)
})

test('evaluateFootprintBadgeProgress calculates milestone progress and unlock flags', () => {
  const stats = buildTravelFootprintStats(sampleTrips, samplePlaces)
  const badges = evaluateFootprintBadgeProgress(stats)
  assert.equal(badges.length, 6)

  const firstTrip = badges.find((b) => b.id === 'first_trip')
  assert.equal(firstTrip?.unlocked, true)
  assert.equal(firstTrip?.progressPct, 100)

  const fiveCities = badges.find((b) => b.id === 'city_explorer_5')
  assert.equal(fiveCities?.current, 3)
  assert.equal(fiveCities?.target, 5)
  assert.equal(fiveCities?.progressPct, 60)
  assert.equal(fiveCities?.unlocked, false)
})

test('computeFootprintDensityByQuarter aggregates quarterly counts, peak quarter, and filters', () => {
  const density = computeFootprintDensityByQuarter(sampleTrips, samplePlaces)
  assert.equal(density.totalQuarters, 3)
  assert.equal(density.peakQuarter, '2025-Q2')
  assert.deepEqual(
    density.quarters.map((q) => [q.quarter, q.totalEvents]),
    [
      ['2025-Q2', 4],
      ['2025-Q3', 1],
      ['2026-Q3', 1],
    ],
  )

  const lixqOnly = computeFootprintDensityByQuarter(sampleTrips, samplePlaces, {
    year: '2025',
    author: 'lixq',
  })
  assert.equal(lixqOnly.totalQuarters, 1)
  assert.equal(lixqOnly.quarters[0].quarter, '2025-Q2')
  assert.equal(lixqOnly.quarters[0].tripCount, 1)
  assert.equal(lixqOnly.quarters[0].placeCount, 1)

  const empty = computeFootprintDensityByQuarter([], [])
  assert.equal(empty.totalQuarters, 0)
  assert.equal(empty.peakQuarter, null)
})

test('summarizeFootprintGapPeriods detects travel gaps above threshold and computes longest/average', () => {
  const summary = summarizeFootprintGapPeriods(sampleTrips, samplePlaces, 30)
  assert.equal(summary.gaps.length, 3)
  assert.equal(summary.longestGap?.startDate, '2025-07-15')
  assert.equal(summary.longestGap?.endDate, '2026-07-01')
  assert.ok((summary.longestGap?.gapDays ?? 0) > 300)
  assert.ok(typeof summary.averageGapDays === 'number' && summary.averageGapDays > 0)

  const highThreshold = summarizeFootprintGapPeriods(sampleTrips, samplePlaces, 400)
  assert.equal(highThreshold.gaps.length, 0)
  assert.equal(highThreshold.longestGap, null)
  assert.equal(highThreshold.averageGapDays, null)
})

test('buildFootprintHighlightTimeline orders events chronologically and respects filters and limit', () => {
  const timeline = buildFootprintHighlightTimeline(sampleTrips, samplePlaces)
  assert.equal(timeline.length, 6)
  assert.equal(timeline[0].kind, 'trip')
  assert.equal(timeline[0].date, '2025-05-01')
  assert.equal(timeline[1].kind, 'place')
  assert.equal(timeline[1].date, '2025-05-02')
  assert.equal(timeline[timeline.length - 1].date, '2026-07-01')

  const limited = buildFootprintHighlightTimeline(sampleTrips, samplePlaces, {
    author: 'tangwz',
    year: '2025',
    limit: 2,
  })
  assert.equal(limited.length, 2)
  assert.equal(limited[0].title, '青岛看海')
  assert.equal(limited[1].title, '栈桥')

  const invalid = buildFootprintHighlightTimeline(
    [{ ...sampleTrips[0], start_date: 'bad-date' }],
    [{ ...samplePlaces[0], visited_on: '' }],
  )
  assert.deepEqual(invalid, [])
})

test('computeTripDurationTiers categorizes trips into duration tiers and computes averages', () => {
  const tiers = computeTripDurationTiers(sampleTrips)
  assert.equal(tiers.totalTrips, 3)
  assert.equal(tiers.averageDays, 3.3)
  assert.equal(tiers.dominantTier, 'weekend')
  assert.equal(tiers.tiers.find((t) => t.tier === 'weekend')?.count, 2)
  assert.equal(tiers.tiers.find((t) => t.tier === 'short')?.count, 1)

  const empty = computeTripDurationTiers([])
  assert.equal(empty.totalTrips, 0)
  assert.equal(empty.dominantTier, null)
  assert.equal(empty.averageDays, 0)
})

test('buildCityClusterDensity computes events-per-city density and top city per region', () => {
  const density = buildCityClusterDensity(sampleTrips, samplePlaces)
  assert.equal(density.length, 2)
  assert.equal(density[0].region, '华东')
  assert.equal(density[0].cityCount, 2)
  assert.equal(density[0].totalEvents, 4)
  assert.equal(density[0].eventsPerCity, 2)
  assert.equal(density[0].topCity, '青岛')

  assert.equal(density[1].region, '西南')
  assert.equal(density[1].topCity, '成都')

  assert.deepEqual(buildCityClusterDensity([], []), [])
})

test('compareSeasonalTrendsByYear groups seasonal counts per year and identifies peakYearSeason', () => {
  const comparison = compareSeasonalTrendsByYear(sampleTrips, samplePlaces)
  assert.equal(comparison.years.length, 2)
  assert.deepEqual(comparison.years[0], {
    year: '2025',
    spring: 2,
    summer: 3,
    autumn: 0,
    winter: 0,
    total: 5,
    dominantSeason: 'summer',
  })
  assert.deepEqual(comparison.years[1], {
    year: '2026',
    spring: 0,
    summer: 1,
    autumn: 0,
    winter: 0,
    total: 1,
    dominantSeason: 'summer',
  })
  assert.deepEqual(comparison.peakYearSeason, {
    year: '2025',
    season: 'summer',
    total: 3,
  })

  const empty = compareSeasonalTrendsByYear([], [])
  assert.deepEqual(empty.years, [])
  assert.equal(empty.peakYearSeason, null)
})

test('detectTravelAnniversaries finds past events within windowDays and handles invalid dates', () => {
  const summary = detectTravelAnniversaries(sampleTrips, samplePlaces, '2026-05-03', 5)
  assert.equal(summary.referenceDate, '2026-05-03')
  assert.equal(summary.windowDays, 5)
  assert.equal(summary.anniversaries.length, 2)
  assert.deepEqual(summary.anniversaries[0], {
    kind: 'place',
    title: '栈桥',
    city: '青岛',
    originalDate: '2025-05-02',
    yearsAgo: 1,
    daysOffset: -1,
  })
  assert.deepEqual(summary.anniversaries[1], {
    kind: 'trip',
    title: '青岛看海',
    city: '青岛',
    originalDate: '2025-05-01',
    yearsAgo: 1,
    daysOffset: -2,
  })

  const invalid = detectTravelAnniversaries(sampleTrips, samplePlaces, 'not-a-date', 14)
  assert.deepEqual(invalid.anniversaries, [])
})

test('computeFootprintConsistencyIndex computes deterministic score, grade, and span metrics', () => {
  const index = computeFootprintConsistencyIndex(sampleTrips, samplePlaces)
  assert.equal(index.activeMonths, 4)
  assert.equal(index.spanMonths, 15)
  assert.equal(index.seasonalCoverageCount, 2)
  assert.ok(index.score > 0 && index.score <= 100)
  assert.ok(['S', 'A', 'B', 'C', 'D'].includes(index.grade))

  const empty = computeFootprintConsistencyIndex([], [])
  assert.equal(empty.score, 0)
  assert.equal(empty.grade, 'D')
  assert.equal(empty.activeMonths, 0)
  assert.equal(empty.spanMonths, 0)
})
