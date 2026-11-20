import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gardenTime, isDaytime, millisecondsUntilNextMinute } from '../src/nest/garden-time.ts'

test('background, window and garden lighting share 07:00 inclusive and 19:00 exclusive boundaries', () => {
  for (const [hour, minute, expected] of [[6, 59, false], [7, 0, true], [18, 59, true], [19, 0, false], [0, 0, false]]) {
    const date = new Date(2026, 10, 13, hour, minute)
    const garden = gardenTime(date)
    assert.equal(isDaytime(date), expected)
    assert.equal(garden.isDay, expected)
    assert.equal(garden.daylight > 0, expected)
    assert.equal(garden.lamps < 1, expected)
  }
})

test('garden keeps softer dawn and dusk within the daytime period', () => {
  const at = (hour, minute = 0) => gardenTime(new Date(2026, 10, 5, hour, minute))
  assert.deepEqual(at(0), { isDay: false, daylight: 0, lamps: 1 })
  assert.deepEqual(at(12), { isDay: true, daylight: 1, lamps: 0.09999999999999998 })
  assert.equal(at(7).daylight, 0.5)
  assert.equal(at(7, 30).daylight, 0.75)
  assert.equal(at(18, 30).daylight, 0.75)
  assert.equal(at(19).daylight, 0)
})

test('idle refresh aligns with the next wall-clock minute', () => {
  const at = (second, ms) => new Date(2026, 10, 13, 6, 59, second, ms)
  assert.equal(millisecondsUntilNextMinute(at(0, 0)), 60_000)
  assert.equal(millisecondsUntilNextMinute(at(59, 250)), 750)
  assert.equal(millisecondsUntilNextMinute(at(59, 999)), 1)
})
