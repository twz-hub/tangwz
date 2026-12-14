import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleTouchVector, validTouchFrameSample } from '../src/nest/touch-controls.ts'

test('touch vector dead-zone, radial clamp and precise pace make movement easier to place', () => {
  assert.deepEqual(sampleTouchVector(2, 1, 40, 'normal'), { x: 0, y: 0, forward: 0, sideways: 0 })
  const normal = sampleTouchVector(20, 0, 40, 'normal')
  const precise = sampleTouchVector(20, 0, 40, 'precise')
  assert.equal(normal.forward, 0)
  assert.ok(normal.sideways > precise.sideways && precise.sideways > 0)
  assert.deepEqual(sampleTouchVector(400, 0, 40, 'normal'), { x: 40, y: 0, forward: 0, sideways: 1 })
  assert.deepEqual(sampleTouchVector(Number.NaN, 0, 40, 'normal'), { x: 0, y: 0, forward: 0, sideways: 0 })
})

test('frame sample reports only valid on-demand scene statistics', () => {
  assert.deepEqual(validTouchFrameSample({ fps: 58.2, avgFps: 57, minFps: 45, limited: true, preset: 'low' }),
    { fps: 58.2, avgFps: 57, minFps: 45, limited: true, preset: 'low' })
  for (const invalid of [null, {}, { fps: 0, avgFps: 57, minFps: 45, preset: 'low' },
    { fps: 58, avgFps: 57, minFps: 45, preset: 'ultra' }]) assert.equal(validTouchFrameSample(invalid), null)
})
