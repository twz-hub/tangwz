import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleCatSeasonalActivity } from '../src/nest/cat-seasonal-activity.ts'

const localDate = (month, day = 15) => new Date(2026, month - 1, day, 12)

const MONTH_SEASONS = [
  'winter', 'winter', 'spring', 'spring', 'spring', 'summer',
  'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter',
]

const OFFSET_KEYS = ['headTilt', 'tailSway', 'earTilt']

test('all twelve local months follow the room seasonal calendar', () => {
  for (const [index, expected] of MONTH_SEASONS.entries()) {
    assert.equal(sampleCatSeasonalActivity(localDate(index + 1)).season, expected, `month ${index + 1}`)
  }
})

test('each season starts at local midnight on its first day', () => {
  for (const [month, before, after] of [
    [3, 'winter', 'spring'],
    [6, 'spring', 'summer'],
    [9, 'summer', 'autumn'],
    [12, 'autumn', 'winter'],
  ]) {
    const boundary = new Date(2026, month - 1, 1)
    assert.equal(sampleCatSeasonalActivity(new Date(boundary.getTime() - 1)).season, before)
    assert.equal(sampleCatSeasonalActivity(boundary).season, after)
  }

  const january = new Date(2027, 0, 1)
  assert.equal(sampleCatSeasonalActivity(new Date(january.getTime() - 1)), sampleCatSeasonalActivity(january))

  // Make local and UTC months disagree even when the test runner uses UTC.
  class LocalJune extends Date {
    getMonth() { return 5 }
  }
  assert.equal(sampleCatSeasonalActivity(new LocalJune(0)).season, 'summer')
})

test('each season has distinct authored copy and finite, modest pose offsets', () => {
  const samples = [3, 6, 9, 12].map((month) => sampleCatSeasonalActivity(localDate(month)))
  assert.equal(new Set(samples.map(({ title }) => title)).size, 4)
  assert.equal(new Set(samples.map(({ description }) => description)).size, 4)
  for (const sample of samples) {
    assert.ok(sample.title.trim() && sample.description.trim())
    assert.ok(OFFSET_KEYS.some((key) => sample[key] !== 0), sample.season)
    for (const key of OFFSET_KEYS) {
      assert.ok(Number.isFinite(sample[key]) && Math.abs(sample[key]) <= 0.05, `${sample.season}.${key}`)
    }
  }
})

test('sampling reuses frozen presets without mutating the input or depending on call order', () => {
  const date = localDate(4)
  const timestamp = date.getTime()
  const first = sampleCatSeasonalActivity(date)
  sampleCatSeasonalActivity(localDate(10))
  assert.equal(sampleCatSeasonalActivity(new Date(timestamp)), first)
  assert.equal(sampleCatSeasonalActivity(localDate(5, 31)), first)
  assert.equal(date.getTime(), timestamp)
  assert.ok(Object.isFrozen(first))
  assert.throws(() => { first.headTilt = 1 }, TypeError)
})

test('invalid dates share a frozen neutral pose, distinct from the winter accent', () => {
  const invalid = sampleCatSeasonalActivity(new Date(NaN))
  const winter = sampleCatSeasonalActivity(localDate(12))
  assert.equal(invalid, sampleCatSeasonalActivity(new Date(Infinity)))
  assert.equal(invalid.season, 'winter')
  assert.notEqual(invalid.title, winter.title)
  assert.ok(invalid.title.trim() && invalid.description.trim())
  assert.ok(Object.isFrozen(invalid))
  for (const key of OFFSET_KEYS) assert.equal(invalid[key], 0)
})
