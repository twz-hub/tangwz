import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRouteLegClusters,
  buildSeasonalFootprintHeatmap,
  buildTravelFootprintV17Report,
  exportTravelFootprintV17Markdown,
  formatTravelFootprintV17Summary,
} from '../src/lib/travel-footprint-v17.ts'

const trips = [
  {
    id: 1,
    title: '冬日哈尔滨',
    city: '哈尔滨',
    province: '黑龙江',
    start_date: '2026-01-10',
    end_date: '2026-01-15', // 6 days, winter
    photos: ['w1.jpg'],
  },
  {
    id: 2,
    title: '春日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-04-02',
    end_date: '2026-04-05', // 4 days, spring
    photos: ['s1.jpg', 's2.jpg'],
  },
  {
    id: 3,
    title: '夏日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-07-10',
    end_date: '2026-07-12', // 3 days, summer (same city as id 2)
    photos: [],
  },
  {
    id: 4,
    title: '秋日南京',
    city: '南京',
    province: '江苏',
    start_date: '2026-10-01',
    end_date: '2026-10-04', // 4 days, autumn
    photos: ['a1.jpg'],
  },
  {
    id: 5,
    title: '冬日杭州',
    city: '杭州',
    province: '浙江',
    start_date: '2026-12-20',
    end_date: '2026-12-22', // 3 days, winter
    photos: ['w2.jpg'],
  },
]

const places = [
  {
    id: 101,
    name: '冰雪大世界',
    city: '哈尔滨',
    province: '黑龙江',
    visited_on: '2026-01-11',
    photos: ['p1.jpg'],
  },
  {
    id: 102,
    name: '西湖',
    city: '杭州',
    province: '浙江',
    visited_on: '2026-04-03',
    photos: [],
  },
]

const stats = {
  totalTrips: 5,
  totalPlaces: 2,
  totalPhotos: 6,
  totalDays: 20,
  totalProvinces: 3,
  totalCities: 3,
}

test('travel-footprint-v17: buildSeasonalFootprintHeatmap aggregates all four seasons', () => {
  const heatmap = buildSeasonalFootprintHeatmap(trips, places)
  assert.equal(heatmap.activeSeasonsCount, 4)
  assert.equal(heatmap.peakSeason, 'winter')

  const winter = heatmap.cells.find((c) => c.season === 'winter')
  const spring = heatmap.cells.find((c) => c.season === 'spring')
  const summer = heatmap.cells.find((c) => c.season === 'summer')
  const autumn = heatmap.cells.find((c) => c.season === 'autumn')

  assert.equal(winter.tripCount, 2)
  assert.equal(winter.totalDays, 9)
  assert.equal(winter.placeCount, 1)
  assert.equal(winter.photoCount, 3)
  assert.equal(winter.percentage, 40)
  assert.equal(winter.intensity, 'high')

  assert.equal(spring.tripCount, 1)
  assert.equal(spring.placeCount, 1)
  assert.equal(spring.intensity, 'medium')

  assert.equal(summer.tripCount, 1)
  assert.equal(autumn.tripCount, 1)
})

test('travel-footprint-v17: buildRouteLegClusters clusters cross-city legs and skips same-city transitions', () => {
  const legs = buildRouteLegClusters(trips)
  // Chronological cities: 哈尔滨 -> 杭州 -> 杭州 (skipped) -> 南京 -> 杭州
  assert.equal(legs.length, 3)

  const keys = legs.map((l) => `${l.fromCity}->${l.toCity}`)
  assert.deepEqual(keys, ['南京->杭州', '哈尔滨->杭州', '杭州->南京'])
  const hrbLeg = legs.find((l) => l.fromCity === '哈尔滨' && l.toCity === '杭州')
  assert.equal(hrbLeg.legCount, 1)
  assert.equal(hrbLeg.avgGapDays, 76)
})

test('travel-footprint-v17: buildTravelFootprintV17Report evaluates milestones and formats output', () => {
  const report = buildTravelFootprintV17Report(trips, places, stats)

  const allSeasons = report.milestones.find((m) => m.id === 'all-seasons-traveler')
  const crossCity = report.milestones.find((m) => m.id === 'cross-city-explorer')
  const deepImmersion = report.milestones.find((m) => m.id === 'deep-immersion')
  const provincePioneer = report.milestones.find((m) => m.id === 'province-pioneer')

  assert.equal(allSeasons.unlocked, true)
  assert.equal(allSeasons.progress, 1)
  assert.equal(crossCity.unlocked, true)
  assert.equal(deepImmersion.unlocked, true)
  assert.equal(provincePioneer.unlocked, false)

  const summary = formatTravelFootprintV17Summary(report)
  assert.match(summary, /已解锁 3\/4 项进阶里程碑/)
  assert.match(summary, /跨城路线 3 条/)
  assert.match(summary, /最爱在冬季出发（2 次）/)

  const md = exportTravelFootprintV17Markdown(report)
  assert.match(md, /# 旅行足迹报告 \(v17\)/)
  assert.match(md, /## 季节热力分布/)
  assert.match(md, /## 跨城路线聚类/)
  assert.match(md, /## 进阶里程碑/)
})

test('travel-footprint-v17: handles empty inputs gracefully', () => {
  const emptyStats = {
    totalTrips: 0,
    totalPlaces: 0,
    totalPhotos: 0,
    totalDays: 0,
    totalProvinces: 0,
    totalCities: 0,
  }
  const report = buildTravelFootprintV17Report([], [], emptyStats)
  assert.equal(report.seasonalHeatmap.activeSeasonsCount, 0)
  assert.equal(report.seasonalHeatmap.peakSeason, null)
  assert.equal(report.routeLegs.length, 0)
  assert.ok(report.milestones.every((m) => !m.unlocked && m.progress === 0))

  const md = exportTravelFootprintV17Markdown(report)
  assert.match(md, /暂无跨城路线记录/)
})
