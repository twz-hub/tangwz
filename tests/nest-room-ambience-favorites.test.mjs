import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isRoomAmbienceFavorite,
  parseRoomAmbienceCombos,
  parseRoomAmbienceFavorites,
  removeRoomAmbienceCombo,
  ROOM_AMBIENCE_COMBOS_LIMIT,
  ROOM_AMBIENCE_COMBOS_VERSION,
  ROOM_AMBIENCE_FAVORITES_LIMIT,
  ROOM_AMBIENCE_FAVORITES_VERSION,
  sampleRoomAmbienceSuggestion,
  saveRoomAmbienceCombo,
  serializeRoomAmbienceCombos,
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

test('saved ambience combinations are versioned, bounded, immutable and never apply a preset', () => {
  assert.equal(ROOM_AMBIENCE_COMBOS_VERSION, 1)
  assert.equal(ROOM_AMBIENCE_COMBOS_LIMIT, 4)
  const raw = JSON.stringify({ version: 1, combos: [{ ids: ['reading', 'cinema'] }, { ids: ['home', 'reading', 'home'] }, { ids: ['bad', 'home'] }] })
  const loaded = parseRoomAmbienceCombos(raw)
  assert.deepEqual(loaded.map(combo => combo.ids), [['reading', 'cinema']])
  assert.ok(Object.isFrozen(loaded) && Object.isFrozen(loaded[0]) && Object.isFrozen(loaded[0].ids))
  assert.deepEqual(parseRoomAmbienceCombos(JSON.stringify({ version: 2, combos: [{ ids: ['home', 'reading'] }] })), [])
  assert.deepEqual(parseRoomAmbienceCombos('not-json'), [])
  let saved = saveRoomAmbienceCombo([], ['cinema', 'reading'])
  assert.deepEqual(saved.map(combo => combo.ids), [['cinema', 'reading']])
  const before = saved
  saved = saveRoomAmbienceCombo(saved, ['home', 'reading'])
  assert.deepEqual(saved.map(combo => combo.ids), [['cinema', 'reading'], ['home', 'reading']])
  assert.deepEqual(before.map(combo => combo.ids), [['cinema', 'reading']])
  assert.equal(saveRoomAmbienceCombo(saved, ['home']), null)
  assert.equal(saveRoomAmbienceCombo(saved, ['reading', 'reading']), null)
  assert.deepEqual(JSON.parse(serializeRoomAmbienceCombos(saved)).combos.map(combo => combo.ids), [['cinema', 'reading'], ['home', 'reading']])
  assert.deepEqual(removeRoomAmbienceCombo(saved, 0).map(combo => [combo.slot, combo.ids]), [[0, ['home', 'reading']]])
  assert.equal(removeRoomAmbienceCombo(saved, -1), null)
  assert.equal(removeRoomAmbienceCombo(saved, '0'), null)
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
