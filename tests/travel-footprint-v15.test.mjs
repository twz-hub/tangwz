import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCityFootprintRanking,
  buildTravelFootprintV15Report,
  buildYearlyTravelTimeline,
  exportTravelFootprintV15Markdown,
  formatTravelFootprintV15Summary,
} from '../src/lib/travel-footprint-v15.ts'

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
    start_date: '2025-10-12',
    end_date: '2025-10-14',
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
    visited_on: '2025-10-13',
    photos: ['p2.jpg'],
  },
]

const stats = {
  totalTrips: 3,
  totalPlaces: 2,
  totalPhotos: 5,
  totalDays: 10,
  totalProvinces: 2,
  totalCities: 2,
}

test('travel-footprint-v15: buildYearlyTravelTimeline aggregates by year descending', () => {
  const timeline = buildYearlyTravelTimeline(trips, places)
  assert.equal(timeline.length, 2)
  assert.equal(timeline[0].year, '2026')
  assert.equal(timeline[0].tripCount, 2)
  assert.equal(timeline[0].placeCount, 1)
  assert.equal(timeline[0].photoCount, 3)
  assert.equal(timeline[0].mostActiveProvince, '浙江')

  assert.equal(timeline[1].year, '2025')
  assert.equal(timeline[1].tripCount, 1)
  assert.equal(timeline[1].placeCount, 1)
  assert.equal(timeline[1].photoCount, 2)
})

test('travel-footprint-v15: buildCityFootprintRanking ranks cities by activityScore and supports limit', () => {
  const ranked = buildCityFootprintRanking(trips, places)
  assert.equal(ranked.length, 2)
  assert.equal(ranked[0].city, '杭州')
  assert.equal(ranked[0].province, '浙江')
  assert.equal(ranked[0].tripCount, 2)
  assert.equal(ranked[0].placeCount, 2)
  assert.equal(ranked[0].activityScore, 6)
  assert.deepEqual(ranked[0].years, ['2025', '2026'])

  assert.equal(ranked[1].city, '哈尔滨')
  assert.equal(ranked[1].activityScore, 2)

  const limited = buildCityFootprintRanking(trips, places, 1)
  assert.equal(limited.length, 1)
  assert.equal(limited[0].city, '杭州')
})

test('travel-footprint-v15: buildTravelFootprintV15Report, summary, and markdown export', () => {
  const report = buildTravelFootprintV15Report(trips, places, stats)
  assert.equal(report.totalCities, 2)
  assert.equal(report.activeYearsCount, 2)
  assert.equal(report.v14.topProvince, '浙江')
  assert.equal(report.topCities[0].city, '杭州')

  const summary = formatTravelFootprintV15Summary(report)
  assert.match(summary, /2 个省份/)
  assert.match(summary, /2 座城市/)
  assert.match(summary, /杭州/)

  const md = exportTravelFootprintV15Markdown(report)
  assert.match(md, /^# 旅行足迹报告 \(v15\)/)
  assert.match(md, /## 年度足迹时间线/)
  assert.match(md, /## 热门城市排行/)
  assert.match(md, /\*\*2026\*\*/)
})

test('travel-footprint-v15: handles empty inputs gracefully', () => {
  const emptyReport = buildTravelFootprintV15Report([], [], {
    totalTrips: 0,
    totalPlaces: 0,
    totalPhotos: 0,
    totalDays: 0,
    totalProvinces: 0,
    totalCities: 0,
  })
  assert.equal(emptyReport.totalCities, 0)
  assert.equal(emptyReport.activeYearsCount, 0)
  assert.deepEqual(emptyReport.yearlyTimeline, [])
  assert.deepEqual(emptyReport.topCities, [])

  const md = exportTravelFootprintV15Markdown(emptyReport)
  assert.match(md, /暂无年度记录/)
  assert.match(md, /暂无城市记录/)
})
