import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSeasonalBreakdown,
  buildTimelineClusters,
  buildTravelFootprintV13Report,
  formatTravelFootprintV13Summary,
} from '../src/lib/travel-footprint-v13.ts'

const trips = [
  {
    id: 1,
    title: '春日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-04-02',
    end_date: '2026-04-04',
    photos: ['a.jpg', 'b.jpg'],
  },
  {
    id: 2,
    title: '秋日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-10-12',
    end_date: '2026-10-14',
    photos: ['c.jpg'],
  },
  {
    id: 3,
    title: '冬日哈尔滨',
    city: '哈尔滨',
    province: '黑龙江',
    start_date: '2026-01-15',
    end_date: '2026-01-18',
    photos: [],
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
    visited_on: '2026-04-03',
    photos: ['p2.jpg'],
  },
]

const stats = {
  totalTrips: 3,
  totalPlaces: 2,
  totalCities: 2,
  totalProvinces: 2,
  totalPhotos: 5,
  totalDays: 10,
}

test('travel-footprint-v13: seasonal breakdown groups trips, places, and photos by season', () => {
  const breakdown = buildSeasonalBreakdown(trips, places)
  assert.equal(breakdown.length, 4)
  assert.deepEqual(
    breakdown.map((s) => s.season),
    ['spring', 'summer', 'autumn', 'winter'],
  )

  const spring = breakdown.find((s) => s.season === 'spring')
  assert.equal(spring.label, '春季')
  assert.equal(spring.tripCount, 1)
  assert.equal(spring.placeCount, 2)
  assert.equal(spring.photoCount, 4)
  assert.deepEqual(spring.provinces, ['浙江'])
  assert.deepEqual(spring.cities, ['杭州'])

  const summer = breakdown.find((s) => s.season === 'summer')
  assert.equal(summer.tripCount, 0)
  assert.equal(summer.placeCount, 0)
})

test('travel-footprint-v13: timeline clusters group nearby events within gapDays', () => {
  const clusters = buildTimelineClusters(trips, places, 14)
  assert.equal(clusters.length, 3)

  assert.equal(clusters[0].id, 'cluster-1')
  assert.equal(clusters[0].startDate, '2026-01-15')
  assert.equal(clusters[0].endDate, '2026-01-18')
  assert.equal(clusters[0].tripCount, 1)

  assert.equal(clusters[1].id, 'cluster-2')
  assert.equal(clusters[1].startDate, '2026-04-02')
  assert.equal(clusters[1].endDate, '2026-04-04')
  assert.equal(clusters[1].tripCount, 1)
  assert.equal(clusters[1].placeCount, 2)
  assert.ok(clusters[1].densityScore > 0)
})

test('travel-footprint-v13: report and summary combine v12 with seasonal and cluster analytics', () => {
  const report = buildTravelFootprintV13Report(trips, places, stats)
  assert.ok(report.v12)
  assert.equal(report.favoriteSeason, 'spring')
  assert.equal(report.clusterCount, 3)

  const summary = formatTravelFootprintV13Summary(report)
  assert.ok(summary.includes('共 3 个出行时段'))
  assert.ok(summary.includes('最常出行季节：春季'))
  assert.ok(summary.includes('最活跃月份：2026-04'))
  assert.ok(summary.includes('已解锁里程碑：3 项'))
})
