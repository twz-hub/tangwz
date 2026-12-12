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

test('wrapTextLines wraps and truncates with ellipsis when exceeding maxLines', () => {
  const measure = (s) => s.length * 10
  const lines = wrapTextLines('abcdefghij', 40, measure, 2)
  assert.deepEqual(lines, ['abcd', 'efg…'])

  const shortLines = wrapTextLines('hello', 100, measure, 2)
  assert.deepEqual(shortLines, ['hello'])
})
