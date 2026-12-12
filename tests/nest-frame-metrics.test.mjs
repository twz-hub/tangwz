import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FrameMetrics, summarizeMilliseconds } from '../src/nest/frame-metrics.ts'

test('nearest-rank tail percentiles retain rare long raw intervals, not capped animation delta', () => {
  const metrics = new FrameMetrics(100)
  for (let i = 0; i < 95; i++) metrics.record(1 / 60, 0.25)
  for (let i = 0; i < 4; i++) metrics.record(0.08, 2)
  metrics.record(0.5, 6)
  const result = metrics.snapshot()
  assert.equal(result.rawIntervalMs.samples, 100)
  assert.equal(result.rawIntervalMs.medianMs, 16.666667)
  assert.equal(result.rawIntervalMs.p95Ms, 16.666667)
  assert.equal(result.rawIntervalMs.p99Ms, 80)
  assert.equal(result.rawIntervalMs.maxMs, 500)
  assert.equal(result.cpuMs.p99Ms, 2)
  assert.equal(result.cpuMs.maxMs, 6)
  assert.equal(summarizeMilliseconds([1, 2, 3, 4, 5, 6, 7, 8, 90]).p95Ms, 90)
  assert.equal(summarizeMilliseconds([1, 3]).medianMs, 2)
})

test('first/resumed/static and invalid intervals do not become slow scheduler frames', () => {
  const metrics = new FrameMetrics(8)
  for (const interval of [0, NaN, Infinity, -1, Number.MAX_VALUE]) metrics.record(interval, 0.1)
  metrics.record(0.02, NaN)
  metrics.record(0.03, -1)
  const result = metrics.snapshot()
  assert.equal(result.cpuMs.samples, 5)
  assert.equal(result.rawIntervalMs.samples, 2)
  assert.equal(result.rawIntervalMs.medianMs, 25)
  metrics.reset()
  assert.deepEqual(metrics.snapshot(), {
    rawIntervalMs: summarizeMilliseconds([]), cpuMs: summarizeMilliseconds([]),
  })
})

test('recording keeps bounded independent typed rings and snapshots cannot mutate history', () => {
  const metrics = new FrameMetrics(3)
  for (let i = 1; i <= 20; i++) metrics.record(i / 1000, i)
  let result = metrics.snapshot()
  assert.equal(result.rawIntervalMs.samples, 3)
  assert.equal(result.rawIntervalMs.minMs, 18)
  assert.equal(result.rawIntervalMs.maxMs, 20)
  result.cpuMs.minMs = -100
  metrics.record(0, 21)
  result = metrics.snapshot()
  assert.equal(result.cpuMs.minMs, 19)
  assert.equal(result.rawIntervalMs.minMs, 18)
  assert.ok(metrics.intervals instanceof Float64Array)
  assert.equal(metrics.intervals.length, 3)
  for (const invalid of [0, -1, 0.5, NaN, Infinity, 60_001]) {
    assert.throws(() => new FrameMetrics(invalid), RangeError)
  }
})
