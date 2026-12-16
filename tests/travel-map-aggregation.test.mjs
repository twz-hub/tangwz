import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aggregateTravelMap, inferRegion, resolveMapPoint } from '../src/lib/travel-map-aggregation.ts'

test('inferRegion maps known cities, provinces, and fallback regions', () => {
  assert.equal(inferRegion('上海'), '华东')
  assert.equal(inferRegion('成都'), '西南')
  assert.equal(inferRegion('北海道'), '华北'.replace('华北', '其他'))
  assert.equal(inferRegion('日本东京'), '海外')
  assert.equal(inferRegion('浙江省某古镇'), '华东')
  assert.equal(inferRegion(''), '其他')
})

test('resolveMapPoint returns stable coordinates within SVG viewport', () => {
  const sh = resolveMapPoint('上海', '华东')
  assert.deepEqual(sh, { x: 728, y: 315 })

  const unknownA = resolveMapPoint('未知海岛', '华南')
  const unknownB = resolveMapPoint('未知海岛', '华南')
  assert.deepEqual(unknownA, unknownB)
  assert.ok(unknownA.x >= 48 && unknownA.x <= 952)
  assert.ok(unknownA.y >= 48 && unknownA.y <= 525)
})

test('travel map top-destination button reads the canonical cluster count field', () => {
  const component = readFileSync(new URL('../src/components/travel/TravelMapAggregation.vue', import.meta.url), 'utf8')
  assert.match(component, /最常去：\{\{ filteredAggregation\.clusters\[0\]\.destination \}\} \(\{\{ filteredAggregation\.clusters\[0\]\.count \}\} 次\)/)
  assert.doesNotMatch(component, /filteredAggregation\.clusters\[0\]\.totalCount/)
})

test('aggregateTravelMap returns empty stats for empty inputs', () => {
  const result = aggregateTravelMap([], [])
  assert.equal(result.totalRecords, 0)
  assert.equal(result.totalDestinations, 0)
  assert.equal(result.totalRegions, 0)
  assert.equal(result.totalPhotos, 0)
  assert.deepEqual(result.clusters, [])
  assert.deepEqual(result.regions, [])
})

test('aggregateTravelMap groups trips and places by destination and region', () => {
  const trips = [
    {
      id: 1,
      title: '外滩散步',
      destination: '上海',
      start_date: '2026-03-01',
      end_date: '2026-03-03',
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
      title: '吃火锅',
      destination: '成都',
      start_date: '2026-05-01',
      end_date: '2026-05-04',
      status: 'planning',
      itinerary: [],
      checklist: [],
      author: 'lixq',
      journal_id: null,
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]
  const places = [
    {
      id: 10,
      name: '武康路',
      city: '上海',
      visited_on: '2026-04-10',
      note: '咖啡',
      photo_count: 3,
      author: 'tangwz',
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
    {
      id: 11,
      name: '西湖',
      city: '杭州',
      visited_on: '2026-02-14',
      note: '散步',
      photo_count: 2,
      author: 'lixq',
      version: 1,
      created_at: 4,
      updated_at: 4,
    },
  ]

  const result = aggregateTravelMap(trips, places)
  assert.equal(result.totalRecords, 4)
  assert.equal(result.totalDestinations, 3)
  assert.equal(result.totalRegions, 2)
  assert.equal(result.totalPhotos, 5)

  assert.equal(result.clusters[0].destination, '上海')
  assert.equal(result.clusters[0].count, 2)
  assert.equal(result.clusters[0].tripCount, 1)
  assert.equal(result.clusters[0].placeCount, 1)
  assert.equal(result.clusters[0].photoCount, 3)
  assert.equal(result.clusters[0].firstDate, '2026-03-01')
  assert.equal(result.clusters[0].lastDate, '2026-04-10')

  assert.equal(result.regions[0].region, '华东')
  assert.equal(result.regions[0].count, 3)
  assert.deepEqual(result.regions[0].destinations, ['上海', '杭州'])
})
