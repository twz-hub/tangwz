import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelMonthLedger, isTravelLedgerDate } from '../src/lib/travel-month-ledger.ts'
import { readFileSync } from 'node:fs'

const trip = (id, start_date, options = {}) => ({
  id,
  title: options.title ?? `Trip ${id}`,
  destination: options.destination ?? 'Tokyo',
  start_date,
  end_date: options.end_date ?? start_date,
  status: options.status ?? 'completed',
  itinerary: [], checklist: [],
  author: options.author ?? 'tangwz',
  journal_id: null, version: 1, created_at: 1, updated_at: 1,
})
const place = (id, visited_on, options = {}) => ({
  id,
  name: options.name ?? `Place ${id}`,
  city: options.city ?? 'Tokyo',
  visited_on,
  note: 'private note omitted from ledger',
  photo_count: options.photo_count ?? 0,
  author: options.author ?? 'tangwz',
  version: 1, created_at: 1, updated_at: 1,
})

test('Travel month ledger validates date-only calendar labels without timezone conversion', () => {
  assert.equal(isTravelLedgerDate('2024-02-29'), true)
  assert.equal(isTravelLedgerDate('2025-02-29'), false)
  assert.equal(isTravelLedgerDate('2025-04-31'), false)
  assert.equal(isTravelLedgerDate('2025-1-01'), false)
  assert.equal(isTravelLedgerDate('0000-01-01'), false)
})

test('Travel month ledger groups loaded trip starts and visits while de-duplicating entity IDs', () => {
  const result = buildTravelMonthLedger([
    trip(1, '2025-01-03'),
    trip(2, '2025-01-20', { status: 'planning' }),
    trip(1, '2025-02-01', { title: 'duplicate ignored' }),
    trip(3, 'bad-date'),
    trip(4, '2024-12-31'),
  ], [
    place(8, '2025-01-05', { photo_count: 2 }),
    place(8, '2025-02-02', { name: 'duplicate ignored' }),
    place(9, '2025-01-06', { photo_count: -2 }),
  ], { year: '2025' })

  assert.equal(result.entryCount, 4)
  assert.equal(result.excludedDates, 1)
  assert.deepEqual(result.months.map((month) => month.month), ['2025-01'])
  assert.deepEqual(result.months[0], {
    month: '2025-01', trips: 2, completed: 1, planning: 1, places: 2, photos: 2,
    entries: [
      { key: 'place:9', kind: 'place', date: '2025-01-06', title: 'Place 9', city: 'Tokyo', author: 'tangwz', status: null, photos: 0 },
      { key: 'place:8', kind: 'place', date: '2025-01-05', title: 'Place 8', city: 'Tokyo', author: 'tangwz', status: null, photos: 2 },
      { key: 'trip:2', kind: 'trip', date: '2025-01-20', title: 'Trip 2', city: 'Tokyo', author: 'tangwz', status: 'planning', photos: 0 },
      { key: 'trip:1', kind: 'trip', date: '2025-01-03', title: 'Trip 1', city: 'Tokyo', author: 'tangwz', status: 'completed', photos: 0 },
    ].sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key)),
  })
})

test('city, author, status, and year filters compose without inferring a trip link for places', () => {
  const trips = [trip(1, '2025-01-01', { author: 'lixq', destination: 'Osaka' }), trip(2, '2025-02-01')]
  const places = [place(1, '2025-02-03', { author: 'lixq', city: 'Osaka' }), place(2, '2025-02-04')]
  const all = buildTravelMonthLedger(trips, places, { year: '2025', city: ' osaka ' })
  assert.deepEqual(all.months.flatMap((month) => month.entries.map((entry) => entry.key)), ['place:1', 'trip:1'])

  const completed = buildTravelMonthLedger(trips, places, { year: '2025', status: 'completed' })
  assert.deepEqual(completed.months.flatMap((month) => month.entries.map((entry) => entry.key)), ['trip:2', 'trip:1'])
  const planning = buildTravelMonthLedger([trip(5, '2025-03-01', { status: 'planning' })], [place(6, '2025-03-02')], { status: 'planning' })
  assert.deepEqual(planning.months.flatMap((month) => month.entries.map((entry) => entry.key)), ['trip:5'])
})

test('TravelFootprintStats mounts month ledger for loaded source records even when filters yield no matches', () => {
  const source = readFileSync(new URL('../src/components/travel/TravelFootprintStats.vue', import.meta.url), 'utf8')
  assert.match(source, /<TravelMonthlyLedger/)
  assert.match(source, /v-if="hasAnyData"/)
  assert.match(source, /:trips="trips"/)
  assert.match(source, /:places="places"/)
})
