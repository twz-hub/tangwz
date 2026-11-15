import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gardenTime, isDaytime } from '../src/nest/garden-time.ts'

test('background day phase has explicit 07:00 inclusive and 19:00 exclusive boundaries', () => {
  for (const [hour, minute, expected] of [[6, 59, false], [7, 0, true], [18, 59, true], [19, 0, false]]) {
    assert.equal(isDaytime(new Date(2026, 10, 13, hour, minute)), expected)
  }
})

test('garden follows local morning, daylight, dusk and night continuously', () => {
  const at = (hour) => gardenTime(new Date(2026, 10, 5, hour))
  assert.deepEqual(at(0), { daylight: 0, lamps: 1 })
  assert.deepEqual(at(12), { daylight: 1, lamps: 0.09999999999999998 })
  assert.equal(at(7).daylight, 0.5)
  assert.equal(at(19).daylight, 0.5)
  assert.equal(at(20).lamps, 1)
})
