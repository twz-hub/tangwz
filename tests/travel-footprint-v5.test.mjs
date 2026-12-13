import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelFootprintStats } from '../src/lib/travel-footprint-stats.ts'
import {
  buildTravelFootprintV5Insights,
  formatFootprintV5Summary,
  resolveExplorationTier,
} from '../src/lib/travel-footprint-v5.ts'

test('resolveExplorationTier returns expected tiers', () => {
  assert.equal(resolveExplorationTier(1, 1), '初探旅途')
  assert.equal(resolveExplorationTier(3, 1), '渐入佳境')
  assert.equal(resolveExplorationTier(8, 3), '山河漫游')
  assert.equal(resolveExplorationTier(15, 6), '万里同行')
})

test('buildTravelFootprintV5Insights computes pace, memory density, and YoY delta', () => {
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
      journal_id: null,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      title: '苏州初夏',
      destination: '苏州',
      start_date: '2025-05-01',
      end_date: '2025-05-02',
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
      start_date: '2026-10-01',
      end_date: '2026-10-05',
      status: 'completed',
      itinerary: [],
      checklist: [],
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
      photo_count: 4,
      author: 'tangwz',
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 11,
      name: '平江路',
      city: '苏州',
      visited_on: '2025-05-01',
      note: '',
      photo_count: 2,
      author: 'lixq',
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]

  const stats = buildTravelFootprintStats(trips, places)
  const v5 = buildTravelFootprintV5Insights(trips, places, stats)

  assert.equal(v5.pace.avgTripDays, 3.3)
  assert.equal(v5.pace.longestMonthlyStreak, 2)
  assert.deepEqual(v5.pace.busiestMonth, { month: '2025-05', count: 2 })
  assert.equal(v5.memoryDensity.photoPerPlace, 3)
  assert.equal(v5.memoryDensity.richMemoryPlaces, 1)
  assert.equal(v5.memoryDensity.memoryRichnessRate, 50)
  assert.ok(v5.yearOverYear)
  assert.equal(v5.yearOverYear.latestYear, '2026')
  assert.equal(v5.yearOverYear.previousYear, '2025')
  assert.equal(v5.yearOverYear.tripsDelta, -1)

  const summary = formatFootprintV5Summary(v5)
  assert.match(summary, /探索段位：/)
  assert.match(summary, /平均每次 3\.3 天/)
})

test('buildTravelFootprintV5Insights handles empty inputs safely', () => {
  const stats = buildTravelFootprintStats([], [])
  const v5 = buildTravelFootprintV5Insights([], [], stats)

  assert.equal(v5.pace.avgTripDays, 0)
  assert.equal(v5.pace.avgGapDays, null)
  assert.equal(v5.pace.longestMonthlyStreak, 0)
  assert.equal(v5.pace.busiestMonth, null)
  assert.equal(v5.explorationTier, '初探旅途')
  assert.equal(v5.memoryDensity.photoPerPlace, 0)
  assert.equal(v5.yearOverYear, null)
})
