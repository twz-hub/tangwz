import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isRoomAmbienceFavorite,
  parseRoomAmbienceFavorites,
  ROOM_AMBIENCE_FAVORITES_LIMIT,
  ROOM_AMBIENCE_FAVORITES_VERSION,
  sampleRoomAmbienceSuggestion,
  serializeRoomAmbienceFavorites,
  toggleRoomAmbienceFavorite,
} from '../src/nest/room-ambience-favorites.ts'

test('favorites load only versioned, unique room-preset IDs and serialize a bounded allowlist', () => {
  const loaded = parseRoomAmbienceFavorites(JSON.stringify({
    version: ROOM_AMBIENCE_FAVORITES_VERSION,
    ids: ['reading', 'bad', 'reading', 'cinema', '__proto__', 'home', 'home'],
  }))
  assert.deepEqual(loaded, ['reading', 'cinema', 'home'])
  assert.ok(Object.isFrozen(loaded))
  assert.equal(loaded.length, ROOM_AMBIENCE_FAVORITES_LIMIT)
  assert.deepEqual(JSON.parse(serializeRoomAmbienceFavorites(['reading', 'reading', 'invalid', 'home'])), {
    version: ROOM_AMBIENCE_FAVORITES_VERSION,
    ids: ['reading', 'home'],
  })
  assert.deepEqual(parseRoomAmbienceFavorites('{"version":2,"ids":["reading"]}'), [])
  assert.deepEqual(parseRoomAmbienceFavorites('{"version":"1","ids":["reading"]}'), [])
  assert.deepEqual(parseRoomAmbienceFavorites('x'.repeat(513)), [])
  assert.deepEqual(parseRoomAmbienceFavorites('not-json'), [])
})

test('favorite toggles are allowlisted, deduplicated and do not mutate caller state', () => {
  const current = Object.freeze(['home'])
  const next = toggleRoomAmbienceFavorite(current, 'reading')
  assert.deepEqual(current, ['home'])
  assert.deepEqual(next, ['home', 'reading'])
  assert.ok(Object.isFrozen(next))
  assert.equal(isRoomAmbienceFavorite(next, 'reading'), true)
  assert.deepEqual(toggleRoomAmbienceFavorite(next, 'home'), ['reading'])
  assert.equal(toggleRoomAmbienceFavorite(next, 'unknown'), null)
  assert.equal(isRoomAmbienceFavorite(next, 'unknown'), false)
})

test('local-time ambience suggestions follow fixed dayparts and never apply a preset', () => {
  const at = (hour, minute = 0) => new Date(2026, 11, 15, hour, minute)
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(5, 59)), { period: 'night', periodLabel: '夜间', ambience: 'cinema' })
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(6)), { period: 'morning', periodLabel: '清晨', ambience: 'reading' })
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(9, 59)).ambience, 'reading')
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(10)).ambience, 'home')
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(16)).ambience, 'reading')
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(18)).ambience, 'cinema')
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(20, 59)).ambience, 'cinema')
  assert.deepEqual(sampleRoomAmbienceSuggestion(at(21)).period, 'night')
  assert.equal(sampleRoomAmbienceSuggestion(new Date(Number.NaN)), null)
  assert.equal(sampleRoomAmbienceSuggestion(null), null)
  assert.equal(sampleRoomAmbienceSuggestion({ getTime: () => 0, getHours: () => 4 }), null)
})
