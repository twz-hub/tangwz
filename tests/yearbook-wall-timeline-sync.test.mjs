import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createDefaultYearbookFilters,
  filterYearbookTimelineAndWall,
  hasActiveYearbookFilters,
} from '../src/lib/yearbook.ts'

const sampleEntries = [
  { key: 'diary:1', source: 'diary', date: '2026-03-12', photoCount: 0 },
  { key: 'album:2', source: 'album', date: '2026-03-20', photoCount: 4 },
  { key: 'moment:3', source: 'moment', date: '2026-07-08', photoCount: 2 },
]

test('filterYearbookTimelineAndWall syncs source, month, and onlyWithPhotos filters', () => {
  const marchWithPhotos = filterYearbookTimelineAndWall(sampleEntries, {
    source: 'all',
    month: '03',
    onlyWithPhotos: true,
  })
  assert.deepEqual(
    marchWithPhotos.map((e) => e.key),
    ['album:2'],
  )

  const momentOnly = filterYearbookTimelineAndWall(sampleEntries, {
    source: 'moment',
    month: 'all',
    onlyWithPhotos: false,
  })
  assert.deepEqual(
    momentOnly.map((e) => e.key),
    ['moment:3'],
  )
})

test('hasActiveYearbookFilters and createDefaultYearbookFilters handle empty state reset', () => {
  const emptyResult = filterYearbookTimelineAndWall(sampleEntries, {
    source: 'diary',
    month: '07',
    onlyWithPhotos: true,
  })
  assert.equal(emptyResult.length, 0)
  assert.equal(hasActiveYearbookFilters({ source: 'diary', month: '07', onlyWithPhotos: true }), true)

  const defaults = createDefaultYearbookFilters()
  assert.equal(hasActiveYearbookFilters(defaults), false)
  assert.equal(filterYearbookTimelineAndWall(sampleEntries, defaults).length, 3)
})
