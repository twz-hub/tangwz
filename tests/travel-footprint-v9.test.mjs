import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelFootprintStats } from '../src/lib/travel-footprint-stats.ts'
import {
  buildTravelFootprintV9Report,
  exportFootprintV9Markdown,
  formatFootprintV9Digest,
} from '../src/lib/travel-footprint-v9.ts'

test('buildTravelFootprintV9Report computes yearly comparison, city heatmap clusters, and execution summary', () => {
  const trips = [
    {
      id: 1,
      title: '杭州春游',
      destination: '杭州',
      start_date: '2025-04-01',
      end_date: '2025-04-03',
      status: 'completed',
      itinerary: [
        { day: 1, title: '西湖', note: '' },
        { day: 2, title: '灵隐寺', note: '' },
      ],
      checklist: [
        { text: '身份证', done: true },
        { text: '相机', done: true },
      ],
      author: 'tangwz',
      journal_id: 101,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      title: '杭州秋行',
      destination: '杭州',
      start_date: '2025-10-10',
      end_date: '2025-10-12',
      status: 'completed',
      itinerary: [{ day: 1, title: '九溪', note: '' }],
      checklist: [{ text: '雨伞', done: false }],
      author: 'lixq',
      journal_id: null,
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
    {
      id: 3,
      title: '上海跨年',
      destination: '上海',
      start_date: '2026-01-02',
      end_date: '2026-01-04',
      status: 'planning',
      itinerary: [],
      checklist: [{ text: '充电宝', done: true }],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
  ]

  const places = [
    {
      id: 10,
      name: '西湖',
      city: '杭州',
      visited_on: '2025-04-02',
      note: '晴天散步',
      photo_count: 5,
      author: 'lixq',
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 11,
      name: '外滩',
      city: '上海',
      visited_on: '2026-01-03',
      note: '',
      photo_count: 3,
      author: 'tangwz',
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]

  const stats = buildTravelFootprintStats(trips, places)
  const report = buildTravelFootprintV9Report(trips, places, stats)

  // Yearly comparison
  assert.equal(report.yearly.years.length, 2)
  assert.deepEqual(report.yearly.years[0], {
    year: 2025,
    tripCount: 2,
    placeCount: 1,
    total: 3,
    totalTripDays: 6,
    totalPhotos: 5,
    distinctCities: 1,
  })
  assert.deepEqual(report.yearly.years[1], {
    year: 2026,
    tripCount: 1,
    placeCount: 1,
    total: 2,
    totalTripDays: 3,
    totalPhotos: 3,
    distinctCities: 1,
  })
  assert.deepEqual(report.yearly.latestDelta, {
    previousYear: 2025,
    currentYear: 2026,
    tripDelta: -1,
    placeDelta: 0,
    totalDelta: -1,
    photoDelta: -2,
    trend: 'down',
  })

  // City heatmap
  assert.equal(report.cityHeatmap.cityCount, 2)
  assert.equal(report.cityHeatmap.topCluster?.city, '杭州')
  assert.equal(report.cityHeatmap.topCluster?.total, 3)
  assert.equal(report.cityHeatmap.topCluster?.sharePercent, 60)
  assert.equal(report.cityHeatmap.topCluster?.heatLevel, 4)
  assert.equal(report.cityHeatmap.clusters[1]?.city, '上海')
  assert.equal(report.cityHeatmap.clusters[1]?.heatLevel, 3)

  // Execution summary
  assert.deepEqual(report.execution, {
    totalTrips: 3,
    completedTrips: 2,
    planningTrips: 1,
    completionRatePercent: 67,
    totalItineraryItems: 3,
    totalChecklistItems: 4,
    completedChecklistItems: 3,
    checklistCompletionPercent: 75,
    journalLinkedTrips: 1,
  })

  // Digest & Markdown export
  const digest = formatFootprintV9Digest(report)
  assert.match(digest, /覆盖 2 座城市/)
  assert.match(digest, /最热目的地：杭州（3 次）/)
  assert.match(digest, /行程完成率：67%/)
  assert.match(digest, /2026 较 2025：-1 次/)

  const md = exportFootprintV9Markdown(report)
  assert.match(md, /# 旅行足迹报告（九期）/)
  assert.match(md, /2025 年：2 次行程，1 个地点，6 天，5 张照片/)
})

test('buildTravelFootprintV9Report handles empty inputs safely', () => {
  const report = buildTravelFootprintV9Report([], [])

  assert.equal(report.yearly.years.length, 0)
  assert.equal(report.yearly.latestDelta, null)
  assert.equal(report.cityHeatmap.cityCount, 0)
  assert.equal(report.cityHeatmap.topCluster, null)
  assert.equal(report.cityHeatmap.clusters.length, 0)
  assert.equal(report.execution.totalTrips, 0)
  assert.equal(report.execution.completionRatePercent, 0)
  assert.equal(report.execution.checklistCompletionPercent, 0)

  assert.equal(formatFootprintV9Digest(report), '覆盖 0 座城市')
  assert.match(exportFootprintV9Markdown(report), /覆盖城市：0 座/)
})

test('buildTravelFootprintV9Report ignores invalid dates and whitespace-only cities', () => {
  const trips = [
    {
      id: 1,
      title: '无效',
      destination: '   ',
      start_date: 'invalid-date',
      end_date: '2025-05-01',
      status: 'planning',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
  ]

  const report = buildTravelFootprintV9Report(trips, [])
  assert.equal(report.yearly.years.length, 0)
  assert.equal(report.cityHeatmap.cityCount, 0)
  assert.equal(report.execution.totalTrips, 1)
  assert.equal(report.execution.planningTrips, 1)
})
