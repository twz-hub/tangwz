import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildRouteStopNodes,
  buildRouteStoryCards,
  buildRouteSvgPath,
  getStopProgressPct,
  interpolateRoutePoint,
} from '../src/lib/travel-route-animation.ts'

const samplePlaces = [
  { id: 1, name: '杭州', city: '杭州', visited_on: '2026-05-01', notes: '西湖漫步', photo_count: 12 },
  { id: 2, name: '苏州', city: '苏州', visited_on: '2026-05-03', notes: '平江路夜游', photo_count: 8 },
  { id: 3, name: '上海', city: '上海', visited_on: '2026-05-05', notes: '外滩日落', photo_count: 15 },
]

test('buildRouteStopNodes and buildRouteSvgPath preserve chronological route order', () => {
  const stops = buildRouteStopNodes(samplePlaces, 'places')
  assert.equal(stops.length, 3)
  assert.deepEqual(
    stops.map((s) => s.label),
    ['杭州', '苏州', '上海'],
  )
  const path = buildRouteSvgPath(stops)
  assert.ok(path.startsWith('M '))
  assert.ok(path.includes(' C '))
})

test('interpolateRoutePoint and getStopProgressPct step through stops accurately', () => {
  const stops = buildRouteStopNodes(samplePlaces, 'places')
  const midPct = getStopProgressPct(1, stops.length)
  assert.equal(midPct, 50)

  const point = interpolateRoutePoint(stops, midPct / 100)
  assert.equal(point.activeIndex, 1)
  assert.equal(point.currentStop?.label, '苏州')
})

test('buildRouteStoryCards links stops with dates, highlights, photo counts, and budget', () => {
  const stops = buildRouteStopNodes(samplePlaces, 'places')
  const cards = buildRouteStoryCards(stops, samplePlaces, { budget: 3200, start_date: '2026-05-01' })
  assert.equal(cards.length, 3)
  assert.equal(cards[0].title, '杭州')
  assert.equal(cards[0].photoCount, 12)
  assert.equal(cards[0].budgetSummary, '预算 ¥3200')
  assert.equal(cards[1].progressPct, 50)
  assert.equal(cards[2].progressPct, 100)
})
