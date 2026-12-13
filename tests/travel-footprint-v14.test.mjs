import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildProvinceCoverage,
  buildTravelFootprintV14Report,
  evaluateFootprintBadges,
  exportTravelFootprintV14Markdown,
  formatTravelFootprintV14Summary,
} from '../src/lib/travel-footprint-v14.ts'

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

test('travel-footprint-v14: province coverage aggregates trips, places, photos, and shares', () => {
  const coverage = buildProvinceCoverage(trips, places)
  assert.equal(coverage.length, 2)

  assert.equal(coverage[0].province, '浙江')
  assert.equal(coverage[0].tripCount, 2)
  assert.equal(coverage[0].placeCount, 2)
  assert.equal(coverage[0].photoCount, 5)
  assert.deepEqual(coverage[0].cities, ['杭州'])
  assert.deepEqual(coverage[0].years, ['2026'])
  assert.equal(coverage[0].activityScore, 6)
  assert.equal(coverage[0].coverageShare, 75)

  assert.equal(coverage[1].province, '黑龙江')
  assert.equal(coverage[1].tripCount, 1)
  assert.equal(coverage[1].placeCount, 0)
  assert.equal(coverage[1].coverageShare, 25)
})

test('travel-footprint-v14: report, badges, summary, and markdown export work together', () => {
  const report = buildTravelFootprintV14Report(trips, places, stats)
  assert.ok(report.v13)
  assert.equal(report.topProvince, '浙江')
  assert.equal(report.totalBadgeCount, 5)
  assert.equal(report.unlockedBadgeCount, 4)

  const allSeasons = report.badges.find((b) => b.id === 'all-seasons')
  assert.equal(allSeasons.unlocked, false)
  assert.equal(allSeasons.current, 3)
  assert.equal(allSeasons.target, 4)
  assert.equal(allSeasons.progress, 0.75)

  const summary = formatTravelFootprintV14Summary(report)
  assert.ok(summary.includes('共 3 个出行时段'))
  assert.ok(summary.includes('最常前往：浙江'))
  assert.ok(summary.includes('徽章解锁：4/5'))
  assert.ok(summary.includes('覆盖省份：2 个'))

  const md = exportTravelFootprintV14Markdown(report)
  assert.ok(md.includes('# 旅行足迹报告 (v14)'))
  assert.ok(md.includes('## 省份覆盖'))
  assert.ok(md.includes('浙江：2 次行程，2 个地点，5 张照片（占比 75%）'))
  assert.ok(md.includes('- [x] **步履不停**'))
  assert.ok(md.includes('- [ ] **四季同行**'))
})

test('travel-footprint-v14: handles empty inputs gracefully', () => {
  const emptyStats = {
    totalTrips: 0,
    totalPlaces: 0,
    totalCities: 0,
    totalProvinces: 0,
    totalPhotos: 0,
    totalDays: 0,
  }
  const report = buildTravelFootprintV14Report([], [], emptyStats)
  assert.deepEqual(report.provinceCoverage, [])
  assert.equal(report.topProvince, null)
  assert.equal(report.unlockedBadgeCount, 0)
  assert.equal(evaluateFootprintBadges(report.v13, [], emptyStats).length, 5)

  const md = exportTravelFootprintV14Markdown(report)
  assert.ok(md.includes('- 暂无省份记录'))
})
