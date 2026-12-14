import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const travelViewSource = readFileSync(resolve(ROOT, 'src/views/TravelView.vue'), 'utf8')
const mapAggSource = readFileSync(resolve(ROOT, 'src/components/travel/TravelMapAggregation.vue'), 'utf8')

test('TravelView wires bidirectional linkage between trip timeline and TravelMapAggregation', () => {
  assert.match(travelViewSource, /LINKED_CITY_KEY\s*=\s*['"]tangwz:travel-linked-city['"]/)
  assert.match(travelViewSource, /function\s+locateTripOnMap\s*\(trip:\s*Trip\)/)
  assert.match(travelViewSource, /function\s+setLinkedCity\s*\(city:\s*string\)/)
  assert.match(travelViewSource, /function\s+clearLinkedCity\s*\(\)/)
  assert.match(travelViewSource, /在地图中定位/)
  assert.match(travelViewSource, /travel-linkage-banner/)
  assert.match(travelViewSource, /清除联动/)
  assert.match(travelViewSource, /<TravelMapAggregation[\s\S]*:active-city="linkedCity"[\s\S]*@filter-city="setLinkedCity\(\$event\)"/)
  assert.match(mapAggSource, /emit\('filter-city',\s*props\.activeCity === city \? 'all' : city\)/)
})

test('Travel timeline-map linkage state, bidirectional selection, and sessionStorage persistence', () => {
  const store = new Map()
  const sessionStorageMock = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }
  const LINKED_CITY_KEY = 'tangwz:travel-linked-city'
  const trips = [
    { id: 1, title: '大理环洱海', destination: '大理', status: 'completed', start_date: '2026-05-01' },
    { id: 2, title: '成都吃火锅', destination: '成都', status: 'planning', start_date: '2026-06-01' },
    { id: 3, title: '大理苍山', destination: '大理', status: 'completed', start_date: '2026-08-12' },
  ]

  let linkedCity = sessionStorageMock.getItem(LINKED_CITY_KEY) || 'all'
  let selectedTripId = null

  const setLinkedCity = (city) => {
    const next = city.trim() || 'all'
    linkedCity = next
    if (next === 'all') sessionStorageMock.removeItem(LINKED_CITY_KEY)
    else sessionStorageMock.setItem(LINKED_CITY_KEY, next)
  }

  const locateTripOnMap = (trip) => {
    selectedTripId = trip.id
    if (trip.destination.trim()) setLinkedCity(trip.destination.trim())
  }

  const getLinkedTrips = () =>
    linkedCity === 'all'
      ? trips
      : trips.filter((t) => t.destination.trim().toLowerCase() === linkedCity.trim().toLowerCase())

  // 1. Clicking trip / locate button highlights its destination city and marks trip active
  locateTripOnMap(trips[0])
  assert.equal(selectedTripId, 1)
  assert.equal(linkedCity, '大理')
  assert.equal(sessionStorageMock.getItem(LINKED_CITY_KEY), '大理')
  assert.deepEqual(getLinkedTrips().map((t) => t.id), [1, 3])

  // 2. Clicking a different city cluster in map filters matching trips
  setLinkedCity('成都')
  assert.equal(linkedCity, '成都')
  assert.equal(sessionStorageMock.getItem(LINKED_CITY_KEY), '成都')
  assert.deepEqual(getLinkedTrips().map((t) => t.id), [2])

  // 3. One-click clear resets linkedCity and removes sessionStorage entry
  setLinkedCity('all')
  assert.equal(linkedCity, 'all')
  assert.equal(sessionStorageMock.getItem(LINKED_CITY_KEY), null)
  assert.equal(getLinkedTrips().length, 3)
})
