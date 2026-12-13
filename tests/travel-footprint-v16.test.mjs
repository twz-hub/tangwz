import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDurationBuckets,
  buildTravelFootprintV16Report,
  detectTripContinuity,
  exportTravelFootprintV16Markdown,
  formatTravelFootprintV16Summary,
} from '../src/lib/travel-footprint-v16.ts'

const trips = [
  {
    id: 1,
    title: '春日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-04-02',
    end_date: '2026-04-04', // 3 days -> medium
    photos: ['a.jpg', 'b.jpg'],
  },
  {
    id: 2,
    title: '秋日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2025-10-12',
    end_date: '2025-10-13', // 2 days -> short
    photos: ['c.jpg'],
  },
  {
    id: 3,
    title: '冬日哈尔滨',
    city: '哈尔滨',
    province: '黑龙江',
    start_date: '2026-01-15',
    end_date: '2026-01-20', // 6 days -> long
    photos: [],
  },
  {
    id: 4,
    title: '宁波重叠行',
    city: '宁波',
    province: '浙江',
    start_date: '2026-04-03',
    end_date: '2026-04-03', // 1 day -> short, overlaps with id 1
    photos: ['d.jpg'],
  },
]

const places = [
  {
    id: 10,
    name: '西湖',
    city: '杭州',
    province: '浙江',
    visited_on: '2026-04-03',
    photos: ['p1.jpg'],
  },
  {
    id: 11,
    name: '灵隐寺',
    city: '杭州',
    province: '浙江',
    visited_on: '2025-10-13',
    photos: ['p2.jpg'],
  },
]

const stats = {
  totalTrips: 4,
  totalPlaces: 2,
  totalPhotos: 6,
  totalDays: 12,
  totalProvinces: 2,
  totalCities: 3,
}

test('travel-footprint-v16: buildDurationBuckets classifies short, medium, and long trips', () => {
  const buckets = buildDurationBuckets(trips)
  assert.equal(buckets.length, 3)

  const short = buckets.find((b) => b.key === 'short')
  const medium = buckets.find((b) => b.key === 'medium')
  const long = buckets.find((b) => b.key === 'long')

  assert.equal(short.tripCount, 2)
  assert.equal(short.totalDays, 3)
  assert.equal(short.percentage, 50)

  assert.equal(medium.tripCount, 1)
  assert.equal(medium.totalDays, 3)
  assert.equal(medium.percentage, 25)

  assert.equal(long.tripCount, 1)
  assert.equal(long.totalDays, 6)
  assert.equal(long.percentage, 25)
})

test('travel-footprint-v16: detectTripContinuity sorts trips, detects overlaps and longest gap', () => {
  const continuity = detectTripContinuity(trips)
  assert.equal(continuity.analyzedTripCount, 4)
  assert.equal(continuity.overlappingCount, 1)
  assert.equal(continuity.longestGapDays, 94) // 2025-10-13 -> 2026-01-15
  assert.equal(continuity.longestGapPair.fromTripId, 2)
  assert.equal(continuity.longestGapPair.toTripId, 3)
  assert.equal(continuity.gaps.length, 3)
  assert.equal(continuity.gaps[2].gapDays, -1) // 2026-04-04 -> 2026-04-03
})

test('travel-footprint-v16: buildTravelFootprintV16Report, summary, and markdown export', () => {
  const report = buildTravelFootprintV16Report(trips, places, stats)

  assert.equal(report.v15.totalCities, 3)
  assert.equal(report.density.multiVisitCitiesCount, 1) // 杭州
  assert.equal(report.density.avgPlacesPerTrip, 0.5)
  assert.equal(report.density.avgPhotosPerTrip, 1.5)
  assert.equal(report.density.avgDaysPerTrip, 3)
  assert.equal(report.density.provinceCoverageRate, Math.round((2 / 34) * 10000) / 10000)

  const summary = formatTravelFootprintV16Summary(report)
  assert.match(summary, /全国省级覆盖率/)
  assert.match(summary, /重游城市 1 座/)
  assert.match(summary, /最长间隔 94 天/)

  const md = exportTravelFootprintV16Markdown(report)
  assert.match(md, /^# 旅行足迹报告 \(v16\)/)
  assert.match(md, /## 停留时长分布/)
  assert.match(md, /## 行程连续性/)
  assert.match(md, /秋日杭州 → 冬日哈尔滨（94 天）/)
})

test('travel-footprint-v16: handles empty and single-trip inputs gracefully', () => {
  const emptyReport = buildTravelFootprintV16Report([], [], {
    totalTrips: 0,
    totalPlaces: 0,
    totalPhotos: 0,
    totalDays: 0,
    totalProvinces: 0,
    totalCities: 0,
  })
  assert.equal(emptyReport.density.provinceCoverageRate, 0)
  assert.equal(emptyReport.density.avgDaysPerTrip, 0)
  assert.equal(emptyReport.continuity.analyzedTripCount, 0)
  assert.equal(emptyReport.continuity.longestGapPair, null)

  const singleContinuity = detectTripContinuity([trips[0]])
  assert.equal(singleContinuity.analyzedTripCount, 1)
  assert.equal(singleContinuity.gaps.length, 0)
})
