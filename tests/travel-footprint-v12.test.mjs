import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMonthlyActivityHeatmap,
  buildRegionClusters,
  buildTravelMilestones,
  buildTravelFootprintV12Report,
} from '../src/lib/travel-footprint-v12.ts'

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

test('travel-footprint-v12: monthly activity heatmap aggregates counts and intensity', () => {
  const heatmap = buildMonthlyActivityHeatmap(trips, places)
  assert.equal(heatmap.length, 3)
  assert.deepEqual(
    heatmap.map((c) => c.month),
    ['2026-01', '2026-04', '2026-10'],
  )

  const april = heatmap.find((c) => c.month === '2026-04')
  assert.equal(april.tripCount, 1)
  assert.equal(april.placeCount, 2)
  assert.equal(april.photoCount, 4)
  assert.equal(april.intensity, 4)
})

test('travel-footprint-v12: region clusters group by province with city and date spans', () => {
  const clusters = buildRegionClusters(trips, places)
  assert.equal(clusters.length, 2)

  const zj = clusters[0]
  assert.equal(zj.province, '浙江')
  assert.deepEqual(zj.cities, ['杭州'])
  assert.equal(zj.cityCount, 1)
  assert.equal(zj.tripCount, 2)
  assert.equal(zj.placeCount, 2)
  assert.equal(zj.firstVisitedOn, '2026-04-02')
  assert.equal(zj.lastVisitedOn, '2026-10-12')

  const hlj = clusters[1]
  assert.equal(hlj.province, '黑龙江')
  assert.equal(hlj.tripCount, 1)
})

test('travel-footprint-v12: milestones evaluate achievements deterministically', () => {
  const milestones = buildTravelMilestones(trips, places, stats, 1)
  const achievedIds = milestones.filter((m) => m.achieved).map((m) => m.id)
  assert.deepEqual(achievedIds, ['first-trip', 'multi-province', 'repeat-city'])

  const firstTrip = milestones.find((m) => m.id === 'first-trip')
  assert.equal(firstTrip.achievedAt, '2026-01-15')
})

test('travel-footprint-v12: report combines v11 with heatmap, clusters, and milestones', () => {
  const report = buildTravelFootprintV12Report(trips, places, stats)
  assert.ok(report.v11)
  assert.equal(report.mostActiveMonth, '2026-04')
  assert.equal(report.achievedMilestoneCount, 3)
})
