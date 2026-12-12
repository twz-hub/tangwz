import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelFootprintStats } from '../src/lib/travel-footprint-stats.ts'
import {
  buildTravelFootprintV7Insights,
  formatFootprintV7Digest,
} from '../src/lib/travel-footprint-v7.ts'

test('buildTravelFootprintV7Insights computes monthly distribution, revisit density, and execution readiness', () => {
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
      title: '成都秋行',
      destination: '成都',
      start_date: '2025-04-15',
      end_date: '2025-04-18',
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
      photo_count: 4,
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
      photo_count: 3,
      author: 'lixq',
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
  ]

  const stats = buildTravelFootprintStats(trips, places)
  const v7 = buildTravelFootprintV7Insights(trips, places, stats)

  assert.equal(v7.monthlyDistribution.length, 12)
  assert.equal(v7.peakMonth?.month, 4)
  assert.equal(v7.peakMonth?.label, '4月')
  assert.equal(v7.peakMonth?.total, 3)

  const april = v7.monthlyDistribution[3]
  assert.equal(april.tripCount, 2)
  assert.equal(april.placeCount, 1)
  assert.equal(april.intensity, 3)

  assert.equal(v7.revisitDensity.revisitedCitiesCount, 3)
  assert.equal(v7.revisitDensity.revisitRate, 75)
  assert.equal(v7.revisitDensity.topRevisitedCity?.city, '杭州')
  assert.equal(v7.revisitDensity.topRevisitedCity?.count, 2)
  assert.equal(v7.revisitDensity.avgFootprintsPerCity, 1.8)

  assert.equal(v7.execution.completionRate, 75)
  assert.equal(v7.execution.planningTripsCount, 1)
  assert.equal(v7.execution.journalLinkedCount, 2)
  assert.equal(v7.execution.journalLinkedRate, 50)

  const digest = formatFootprintV7Digest(v7)
  assert.match(digest, /高频月份：4月（3 次）/)
  assert.match(digest, /重访率：75%（3 城）/)
  assert.match(digest, /游记关联：50%/)
})

test('buildTravelFootprintV7Insights handles empty inputs safely', () => {
  const stats = buildTravelFootprintStats([], [])
  const v7 = buildTravelFootprintV7Insights([], [], stats)

  assert.equal(v7.monthlyDistribution.length, 12)
  assert.ok(v7.monthlyDistribution.every((m) => m.total === 0 && m.intensity === 0))
  assert.equal(v7.peakMonth, null)
  assert.equal(v7.revisitDensity.revisitedCitiesCount, 0)
  assert.equal(v7.revisitDensity.revisitRate, 0)
  assert.equal(v7.revisitDensity.topRevisitedCity, null)
  assert.equal(v7.revisitDensity.avgFootprintsPerCity, 0)
  assert.equal(v7.execution.completionRate, 0)
  assert.equal(v7.execution.planningTripsCount, 0)
  assert.equal(v7.execution.journalLinkedRate, 0)

  const digest = formatFootprintV7Digest(v7)
  assert.equal(digest, '重访率：0%（0 城） · 游记关联：0%')
})

test('buildTravelFootprintV7Insights ignores invalid dates and blank cities', () => {
  const trips = [
    {
      id: 1,
      title: '无效日期',
      destination: '   ',
      start_date: 'invalid',
      end_date: 'invalid',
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

  const stats = buildTravelFootprintStats(trips, [])
  const v7 = buildTravelFootprintV7Insights(trips, [], stats)

  assert.equal(v7.peakMonth, null)
  assert.equal(v7.revisitDensity.revisitedCitiesCount, 0)
  assert.equal(v7.revisitDensity.avgFootprintsPerCity, 0)
  assert.equal(v7.execution.planningTripsCount, 1)
  assert.equal(v7.execution.completionRate, 0)
})
