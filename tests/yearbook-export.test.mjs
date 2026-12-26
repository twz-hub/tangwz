import test from 'node:test'
import assert from 'node:assert/strict'
import { computeDaysTogether, wrapTextLines } from '../src/utils/yearbookExport.ts'

test('computeDaysTogether calculates inclusive days from anniversary', () => {
  const now = new Date(2026, 11, 12) // 2026-12-12
  assert.equal(computeDaysTogether('2026-12-12', now), 1)
  assert.equal(computeDaysTogether('2026-12-10', now), 3)
  assert.equal(computeDaysTogether('invalid-date', now), null)
  assert.equal(computeDaysTogether('', now), null)
  assert.equal(computeDaysTogether('2027-01-01', now), null)
})

test('computeDaysTogether preserves year zero leap dates and rejects impossible dates', () => {
  const now = new Date(0)
  now.setFullYear(0, 2, 1)
  now.setHours(0, 0, 0, 0)
  assert.equal(computeDaysTogether('0000-02-28', now), 3)
  assert.equal(computeDaysTogether('0001-01-01', now), null)
  assert.equal(computeDaysTogether('0000-02-30', now), null)
})

test('computeDaysTogether counts local calendar days across the spring clock change', () => {
  const previousTimezone = process.env.TZ
  try {
    process.env.TZ = 'America/New_York'
    const now = new Date(2026, 2, 9, 23, 30)
    assert.equal(computeDaysTogether('2026-03-07', now), 3)
    assert.equal(computeDaysTogether('2026-03-09', now), 1)
    assert.equal(computeDaysTogether('2026-02-29', now), null)
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ
    else process.env.TZ = previousTimezone
  }
})

test('wrapTextLines wraps and truncates with ellipsis when exceeding maxLines', () => {
  const measure = (s) => s.length * 10
  const lines = wrapTextLines('abcdefghij', 40, measure, 2)
  assert.deepEqual(lines, ['abcd', 'efg…'])

  const shortLines = wrapTextLines('hello', 100, measure, 2)
  assert.deepEqual(shortLines, ['hello'])
})
