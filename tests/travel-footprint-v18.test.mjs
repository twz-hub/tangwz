import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCityAffinityRanking,
  buildTravelFootprintV18Report,
  buildTravelFootprintV18ShareCard,
  buildYearlyTravelCadence,
  evaluateTravelRhythmProfile,
  exportTravelFootprintV18Markdown,
  formatTravelFootprintV18Summary,
} from '../src/lib/travel-footprint-v18.ts'

const trips = [
  {
    id: 1,
    title: '冬日哈尔滨',
    city: '哈尔滨',
    province: '黑龙江',
    start_date: '2025-01-10',
    end_date: '2025-01-15', // 6 days
    photos: ['w1.jpg', 'w2.jpg'],
  },
  {
    id: 2,
    title: '春日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2025-04-02',
    end_date: '2025-04-05', // 4 days
    photos: ['s1.jpg'],
  },
  {
    id: 3,
    title: '夏日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-07-10',
    end_date: '2026-07-12', // 3 days
    photos: ['s2.jpg'],
  },
  {
    id: 4,
    title: '秋日南京',
    city: '南京',
    province: '江苏',
    start_date: '2026-10-01',
    end_date: '2026-10-04', // 4 days
    photos: ['a1.jpg'],
  },
  {
    id: 5,
    title: '冬日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-12-20',
    end_date: '2026-12-22', // 3 days
    photos: ['w3.jpg'],
  },
]

const places = [
  {
    id: 101,
    name: '冰雪大世界',
    city: '哈尔滨',
    province: '黑龙江',
    visited_on: '2025-01-11',
    photos: ['p1.jpg'],
  },
  {
    id: 102,
    name: '西湖',
    city: '杭州',
    province: '浙江',
    visited_on: '2025-04-03',
    photos: [],
  },
]

const stats = {
  totalTrips: 5,
  totalPlaces: 2,
  totalPhotos: 7,
  totalDays: 20,
  totalProvinces: 3,
  totalCities: 3,
}

test('travel-footprint-v18: buildYearlyTravelCadence aggregates years and YoY deltas', () => {
  const cadence = buildYearlyTravelCadence(trips, places)
  assert.equal(cadence.totalActiveYears, 2)
  assert.equal(cadence.peakYear, 2026)
  assert.equal(cadence.years.length, 2)

  const y2025 = cadence.years[0]
  const y2026 = cadence.years[1]
  assert.equal(y2025.year, 2025)
  assert.equal(y2025.tripCount, 2)
  assert.equal(y2025.placeCount, 2)
  assert.equal(y2025.totalDays, 10)
  assert.equal(y2025.yearOverYearTripDelta, null)

  assert.equal(y2026.year, 2026)
  assert.equal(y2026.tripCount, 3)
  assert.equal(y2026.totalDays, 10)
  assert.equal(y2026.yearOverYearTripDelta, 1)
})

test('travel-footprint-v18: buildCityAffinityRanking ranks revisit cities first', () => {
  const ranking = buildCityAffinityRanking(trips, places)
  assert.equal(ranking.length, 3)
  assert.equal(ranking[0].city, '杭州')
  assert.equal(ranking[0].tripCount, 3)
  assert.equal(ranking[0].placeCount, 1)
  assert.equal(ranking[0].totalDays, 10)
  assert.equal(ranking[0].firstVisited, '2025-04-02')
  assert.equal(ranking[0].lastVisited, '2026-12-20')
})

test('travel-footprint-v18: evaluateTravelRhythmProfile classifies rhythm and durations', () => {
  const profile = evaluateTravelRhythmProfile(trips, stats)
  assert.equal(profile.rhythmLabel, '均衡探索')
  assert.equal(profile.longestTripDays, 6)
  assert.equal(profile.shortestTripDays, 3)
  assert.equal(profile.avgDaysPerTrip, 4)
  assert.equal(profile.shortHopRate, 0.4)
  assert.equal(profile.photoPerTripAvg, 1.4)
})

test('travel-footprint-v18: buildTravelFootprintV18Report evaluates milestones, card, and markdown', () => {
  const report = buildTravelFootprintV18Report(trips, places, stats)
  assert.equal(report.v17.routeLegs.length, 3)

  const byId = Object.fromEntries(report.milestones.map((m) => [m.id, m]))
  assert.equal(byId['multi-year-companions'].unlocked, true)
  assert.equal(byId['city-revisit-lover'].unlocked, true)
  assert.equal(byId['photo-storyteller'].unlocked, false)
  assert.equal(byId['rhythm-master'].unlocked, true)

  const summary = formatTravelFootprintV18Summary(report)
  assert.match(summary, /行旅节奏：均衡探索/)
  assert.match(summary, /跨越 2 个年份/)
  assert.match(summary, /偏爱城市 杭州（3 次）/)

  const card = buildTravelFootprintV18ShareCard(report)
  assert.equal(card.topCity, '杭州')
  assert.equal(card.peakYear, 2026)
  assert.equal(card.unlockedBadgesCount, 3)
  assert.equal(card.totalBadgesCount, 4)

  const md = exportTravelFootprintV18Markdown(report)
  assert.match(md, /# 旅行足迹报告 \(v18\)/)
  assert.match(md, /## 年度出行节奏/)
  assert.match(md, /## 城市偏爱榜/)
  assert.match(md, /## v18 里程碑/)
})

test('travel-footprint-v18: handles empty inputs gracefully', () => {
  const emptyStats = {
    totalTrips: 0,
    totalPlaces: 0,
    totalPhotos: 0,
    totalDays: 0,
    totalProvinces: 0,
    totalCities: 0,
  }
  const report = buildTravelFootprintV18Report([], [], emptyStats)
  assert.equal(report.yearlyCadence.totalActiveYears, 0)
  assert.equal(report.yearlyCadence.peakYear, null)
  assert.equal(report.cityAffinities.length, 0)
  assert.equal(report.rhythmProfile.rhythmLabel, '蓄势待发')
  assert.equal(report.milestones.every((m) => !m.unlocked), true)

  const md = exportTravelFootprintV18Markdown(report)
  assert.match(md, /暂无年度出行记录/)
  assert.match(md, /暂无城市足迹记录/)
})
