import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSeasonalFootprintDistribution,
  buildCityRevisitCadences,
  buildTravelFootprintV11Report,
} from '../src/lib/travel-footprint-v11.ts'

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
]

const stats = {
  totalTrips: 3,
  totalPlaces: 1,
  totalCities: 2,
  totalProvinces: 2,
  totalPhotos: 4,
  totalDays: 10,
}

test('travel-footprint-v11: seasonal distribution aggregates trips, places, and top city', () => {
  const dist = buildSeasonalFootprintDistribution(trips, places)
  assert.equal(dist.length, 4)
  const spring = dist.find((d) => d.season === 'spring')
  assert.equal(spring.tripCount, 1)
  assert.equal(spring.placeCount, 1)
  assert.equal(spring.photoCount, 3)
  assert.equal(spring.topCity, '杭州')

  const winter = dist.find((d) => d.season === 'winter')
  assert.equal(winter.tripCount, 1)
  assert.equal(winter.topCity, '哈尔滨')
})

test('travel-footprint-v11: city revisit cadence computes intervals and repeat counts', () => {
  const cadences = buildCityRevisitCadences(trips, places)
  const hz = cadences.find((c) => c.city === '杭州')
  assert.equal(hz.visitCount, 3)
  assert.equal(hz.lastVisitedOn, '2026-10-12')
  assert.ok(hz.avgIntervalDays > 0)
  assert.ok(hz.longestGapDays >= hz.avgIntervalDays)

  const hrb = cadences.find((c) => c.city === '哈尔滨')
  assert.equal(hrb.visitCount, 1)
  assert.equal(hrb.avgIntervalDays, null)
})

test('travel-footprint-v11: report combines v10 with peakSeason and repeatCityCount', () => {
  const report = buildTravelFootprintV11Report(trips, places, stats)
  assert.equal(report.peakSeason, 'spring')
  assert.equal(report.repeatCityCount, 1)
  assert.ok(report.v10)
})
