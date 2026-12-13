import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelFootprintStats } from '../src/lib/travel-footprint-stats.ts'
import {
  buildFootprintTimelineReplay,
  buildMultiTripRouteClusters,
  buildTravelFootprintV10Report,
  exportFootprintV10Markdown,
  formatFootprintV10Digest,
} from '../src/lib/travel-footprint-v10.ts'

const sampleTrips = [
  {
    id: 1,
    title: '杭州春游',
    destination: '杭州',
    start_date: '2025-04-01',
    end_date: '2025-04-03',
    status: 'completed',
    itinerary: [{ day: 1, title: '西湖', note: '' }],
    checklist: [{ text: '相机', done: true }],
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
    itinerary: [],
    checklist: [],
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
    checklist: [],
    author: 'tangwz',
    journal_id: null,
    version: 1,
    created_at: 3,
    updated_at: 3,
  },
]

const samplePlaces = [
  {
    id: 10,
    name: '西湖',
    city: '杭州',
    visited_on: '2025-04-02',
    note: '晴天散步',
    photo_count: 30,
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
    photo_count: 25,
    author: 'tangwz',
    version: 1,
    created_at: 2,
    updated_at: 2,
  },
]

test('buildFootprintTimelineReplay orders frames chronologically with cumulative counters', () => {
  const replay = buildFootprintTimelineReplay(sampleTrips, samplePlaces)

  assert.equal(replay.totalFrames, 5)
  assert.equal(replay.startDate, '2025-04-01')
  assert.equal(replay.endDate, '2026-01-03')
  assert.deepEqual(
    replay.frames.map((f) => `${f.date}:${f.kind}:${f.id}`),
    [
      '2025-04-01:trip:1',
      '2025-04-02:place:10',
      '2025-10-10:trip:2',
      '2026-01-02:trip:3',
      '2026-01-03:place:11',
    ],
  )
  assert.equal(replay.frames[4]?.cumulativeTrips, 3)
  assert.equal(replay.frames[4]?.cumulativePlaces, 2)
  assert.equal(replay.frames[4]?.cumulativeCities, 2)
  assert.equal(replay.frames[4]?.cumulativePhotos, 55)
})

test('buildMultiTripRouteClusters groups trips and places by city and marks repeat destinations', () => {
  const clusters = buildMultiTripRouteClusters(sampleTrips, samplePlaces)

  assert.equal(clusters.length, 2)
  assert.equal(clusters[0]?.city, '杭州')
  assert.deepEqual(clusters[0]?.tripIds, [1, 2])
  assert.deepEqual(clusters[0]?.placeIds, [10])
  assert.equal(clusters[0]?.visitCount, 3)
  assert.equal(clusters[0]?.totalDays, 6)
  assert.equal(clusters[0]?.totalPhotos, 30)
  assert.equal(clusters[0]?.isRepeatDestination, true)

  assert.equal(clusters[1]?.city, '上海')
  assert.equal(clusters[1]?.isRepeatDestination, false)
})

test('buildTravelFootprintV10Report evaluates milestones, digest, and markdown export', () => {
  const stats = buildTravelFootprintStats(sampleTrips, samplePlaces)
  const report = buildTravelFootprintV10Report(sampleTrips, samplePlaces, stats)

  assert.equal(report.unlockedMilestoneCount, 3)
  const firstTrip = report.milestones.find((m) => m.id === 'first-trip')
  const fiftyPhotos = report.milestones.find((m) => m.id === 'fifty-photos')
  const fiveCities = report.milestones.find((m) => m.id === 'five-cities')

  assert.equal(firstTrip?.unlocked, true)
  assert.equal(firstTrip?.unlockedAt, '2025-04-01')
  assert.equal(fiftyPhotos?.unlocked, true)
  assert.equal(fiftyPhotos?.unlockedAt, '2026-01-03')
  assert.equal(fiveCities?.unlocked, false)
  assert.equal(fiveCities?.progress, 2)

  const digest = formatFootprintV10Digest(report)
  assert.match(digest, /时间线 5 帧/)
  assert.match(digest, /路线聚类 2 座城市/)
  assert.match(digest, /徽章 3\/5/)

  const md = exportFootprintV10Markdown(report)
  assert.match(md, /# 旅行足迹报告（十期）/)
  assert.match(md, /启程纪念：已解锁（2025-04-01）/)
})

test('buildTravelFootprintV10Report handles empty inputs safely', () => {
  const report = buildTravelFootprintV10Report([], [])
  assert.equal(report.replay.totalFrames, 0)
  assert.equal(report.replay.startDate, null)
  assert.equal(report.routeClusters.length, 0)
  assert.equal(report.unlockedMilestoneCount, 0)
})
