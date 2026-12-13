import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelFootprintStats } from '../src/lib/travel-footprint-stats.ts'
import {
  buildTravelFootprintV6Insights,
  formatFootprintV6Digest,
} from '../src/lib/travel-footprint-v6.ts'

test('buildTravelFootprintV6Insights computes badges, cadence, and companion synergy', () => {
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
      start_date: '2025-10-01',
      end_date: '2025-10-05',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
    {
      id: 4,
      title: '哈尔滨冬雪',
      destination: '哈尔滨',
      start_date: '2025-12-20',
      end_date: '2025-12-24',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'lixq',
      journal_id: null,
      version: 1,
      created_at: 4,
      updated_at: 4,
    },
    {
      id: 5,
      title: '跨年上海',
      destination: '上海',
      start_date: '2026-01-02',
      end_date: '2026-01-04',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 5,
      updated_at: 5,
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
  const v6 = buildTravelFootprintV6Insights(trips, places, stats)

  assert.equal(v6.badges.length, 6)
  assert.equal(v6.unlockedBadgeCount, 3)
  assert.equal(v6.cadence.activeSeasonsCount, 4)
  assert.equal(v6.cadence.activeMonthsCount, 5)
  assert.equal(v6.cadence.currentMonthlyStreak, 2)
  assert.equal(v6.cadence.favoriteSeason?.season, 'winter')
  assert.equal(v6.cadence.favoriteSeason?.count, 3)

  assert.equal(v6.synergy.sharedCitiesCount, 3)
  assert.deepEqual(v6.synergy.sharedCities, ['杭州', '上海', '苏州'])
  assert.equal(v6.synergy.tangwzUniqueCities, 1)
  assert.equal(v6.synergy.lixqUniqueCities, 1)
  assert.equal(v6.synergy.synergyRate, 60)

  const digest = formatFootprintV6Digest(v6)
  assert.match(digest, /徽章解锁：3\/6/)
  assert.match(digest, /偏爱季节：冬季（3 次）/)
  assert.match(digest, /共同城市：3 座（共鸣度 60%）/)
})

test('buildTravelFootprintV6Insights handles empty inputs safely', () => {
  const stats = buildTravelFootprintStats([], [])
  const v6 = buildTravelFootprintV6Insights([], [], stats)

  assert.equal(v6.unlockedBadgeCount, 0)
  assert.equal(v6.cadence.favoriteSeason, null)
  assert.equal(v6.cadence.activeSeasonsCount, 0)
  assert.equal(v6.cadence.activeMonthsCount, 0)
  assert.equal(v6.cadence.currentMonthlyStreak, 0)
  assert.equal(v6.synergy.sharedCitiesCount, 0)
  assert.deepEqual(v6.synergy.sharedCities, [])
  assert.equal(v6.synergy.synergyRate, 0)

  const digest = formatFootprintV6Digest(v6)
  assert.equal(digest, '徽章解锁：0/6')
})

test('buildTravelFootprintV6Insights handles invalid dates and blank cities', () => {
  const trips = [
    {
      id: 1,
      title: '无效日期',
      destination: '   ',
      start_date: 'not-a-date',
      end_date: 'not-a-date',
      status: 'planned',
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
  const v6 = buildTravelFootprintV6Insights(trips, [], stats)

  assert.equal(v6.cadence.activeMonthsCount, 0)
  assert.equal(v6.cadence.favoriteSeason, null)
  assert.equal(v6.synergy.sharedCitiesCount, 0)
  assert.equal(v6.synergy.tangwzUniqueCities, 0)
})
