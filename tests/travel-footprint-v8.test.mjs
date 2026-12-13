import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelFootprintStats } from '../src/lib/travel-footprint-stats.ts'
import {
  buildTravelFootprintV8Insights,
  formatFootprintV8Digest,
} from '../src/lib/travel-footprint-v8.ts'

test('buildTravelFootprintV8Insights computes seasonal distribution, companion balance, and duration/photo insights', () => {
  const trips = [
    {
      id: 1,
      title: '杭州春游',
      destination: '杭州',
      start_date: '2025-04-01',
      end_date: '2025-04-03',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: 101,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      title: '苏州初夏',
      destination: '苏州',
      start_date: '2025-06-01',
      end_date: '2025-06-02',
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
      title: '成都春行',
      destination: '成都',
      start_date: '2025-05-15',
      end_date: '2025-05-18',
      status: 'planning',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: 102,
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
    {
      id: 4,
      title: '上海跨年',
      destination: '上海',
      start_date: '2026-01-02',
      end_date: '2026-01-04',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 4,
      updated_at: 4,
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
      name: '平江路',
      city: '苏州',
      visited_on: '2025-06-01',
      note: '夜景很美',
      photo_count: 2,
      author: 'tangwz',
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
    {
      id: 12,
      name: '外滩',
      city: '上海',
      visited_on: '2026-01-03',
      note: '',
      photo_count: 0,
      author: 'lixq',
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
  ]

  const stats = buildTravelFootprintStats(trips, places)
  const v8 = buildTravelFootprintV8Insights(trips, places, stats)

  assert.equal(v8.seasonalDistribution.length, 4)
  assert.equal(v8.peakSeason?.season, 'spring')
  assert.equal(v8.peakSeason?.label, '春季')
  assert.equal(v8.peakSeason?.total, 3)

  const spring = v8.seasonalDistribution[0]
  assert.equal(spring.tripCount, 2)
  assert.equal(spring.placeCount, 1)
  assert.equal(spring.sharePercent, 43)
  assert.equal(spring.intensity, 3)

  assert.equal(v8.companion.tangwzCount, 4)
  assert.equal(v8.companion.lixqCount, 3)
  assert.equal(v8.companion.otherCount, 0)
  assert.equal(v8.companion.totalAuthored, 7)
  assert.equal(v8.companion.balanceScore, 86)
  assert.equal(v8.companion.leadAuthor, 'tangwz')

  assert.equal(v8.durationAndMemory.validDurationTrips, 4)
  assert.equal(v8.durationAndMemory.totalTripDays, 12)
  assert.equal(v8.durationAndMemory.avgTripDays, 3)
  assert.equal(v8.durationAndMemory.longestTrip?.title, '成都春行')
  assert.equal(v8.durationAndMemory.longestTrip?.days, 4)
  assert.equal(v8.durationAndMemory.totalPhotos, 7)
  assert.equal(v8.durationAndMemory.placesWithPhotos, 2)
  assert.equal(v8.durationAndMemory.avgPhotosPerPlace, 2.3)
  assert.equal(v8.durationAndMemory.topPhotoPlace?.name, '西湖')
  assert.equal(v8.durationAndMemory.topPhotoPlace?.photoCount, 5)

  const digest = formatFootprintV8Digest(v8)
  assert.match(digest, /最爱季节：春季（3 次）/)
  assert.match(digest, /共同足迹均衡度：86%/)
  assert.match(digest, /平均行程：3 天/)
})

test('buildTravelFootprintV8Insights handles empty inputs safely', () => {
  const stats = buildTravelFootprintStats([], [])
  const v8 = buildTravelFootprintV8Insights([], [], stats)

  assert.equal(v8.seasonalDistribution.length, 4)
  assert.ok(v8.seasonalDistribution.every((s) => s.total === 0 && s.intensity === 0))
  assert.equal(v8.peakSeason, null)
  assert.equal(v8.companion.totalAuthored, 0)
  assert.equal(v8.companion.balanceScore, 0)
  assert.equal(v8.companion.leadAuthor, null)
  assert.equal(v8.durationAndMemory.validDurationTrips, 0)
  assert.equal(v8.durationAndMemory.avgTripDays, 0)
  assert.equal(v8.durationAndMemory.longestTrip, null)
  assert.equal(v8.durationAndMemory.topPhotoPlace, null)

  const digest = formatFootprintV8Digest(v8)
  assert.equal(digest, '共同足迹均衡度：0%')
})

test('buildTravelFootprintV8Insights ignores invalid dates and reversed trip ranges', () => {
  const trips = [
    {
      id: 1,
      title: '倒序日期',
      destination: '南京',
      start_date: '2025-05-10',
      end_date: '2025-05-08',
      status: 'planning',
      itinerary: [],
      checklist: [],
      author: 'lixq',
      journal_id: null,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      title: '无效日期',
      destination: '北京',
      start_date: '2025-02-30',
      end_date: 'invalid',
      status: 'planning',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]

  const v8 = buildTravelFootprintV8Insights(trips, [])
  assert.equal(v8.durationAndMemory.validDurationTrips, 0)
  assert.equal(v8.durationAndMemory.longestTrip, null)
  assert.equal(v8.companion.balanceScore, 100)
  assert.equal(v8.companion.leadAuthor, 'tie')
})
