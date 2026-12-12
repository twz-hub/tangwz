import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseArgs, parseBoundedInteger, runMeasurement } from '../scripts/measure-nest-init.mjs'

test('measurement argument parser enforces finite bounded integers', () => {
  assert.equal(parseBoundedInteger('9', '--samples', 1, 100), 9)
  assert.equal(parseBoundedInteger(0, '--warmup', 0, 50), 0)

  for (const bad of ['0', '-1', '1.5', 'NaN', 'Infinity', '', '101']) {
    assert.throws(() => parseBoundedInteger(bad, '--samples', 1, 100), RangeError)
  }
  for (const bad of ['-1', '0.5', 'NaN', '51']) {
    assert.throws(() => parseBoundedInteger(bad, '--warmup', 0, 50), RangeError)
  }

  assert.throws(() => parseArgs(['--samples']), /Missing value/)
  assert.throws(() => parseArgs(['--samples', 'Infinity']), RangeError)
  assert.throws(() => parseArgs(['--unknown']), /Unknown argument/)
})

test('offline scene measurement restores globals and stays within draw/texture budgets', async () => {
  await assert.rejects(() => runMeasurement({ samples: 0, warmup: 0 }), RangeError)
  await assert.rejects(() => runMeasurement({ samples: 2, warmup: Infinity }), RangeError)

  const realDateBefore = globalThis.Date
  const randomBefore = Math.random
  const result = await runMeasurement({ samples: 1, warmup: 0 })

  assert.equal(globalThis.Date, realDateBefore)
  assert.equal(Math.random, randomBefore)

  const before = result.sceneStats.beforeBatch.all
  const after = result.sceneStats.afterBatch.all
  const enhanced = result.sceneStats.enhancedAfterBatch.all

  assert.ok(result.batchSummary.savedRoomDrawObjects >= 60)
  assert.ok(result.batchSummary.savedHouseDrawObjects >= 300)
  assert.equal(after.drawObjects, before.drawObjects - result.batchSummary.totalSavedDrawObjects)
  assert.equal(after.renderedTriangles, before.renderedTriangles)

  // Guard structural budgets without brittle CPU wall-clock assertions.
  assert.ok(after.drawObjects <= 430, `afterBatch drawObjects=${after.drawObjects}`)
  assert.ok(enhanced.drawObjects <= 440, `enhancedAfterBatch drawObjects=${enhanced.drawObjects}`)
  assert.ok(result.sceneStats.afterBatch.farVisible.drawObjects <= 145)
  assert.ok(result.sceneStats.afterBatch.insideOverviewVisible.drawObjects <= 280)
  assert.ok(after.uniqueTextures <= 52, `uniqueTextures=${after.uniqueTextures}`)
  assert.ok(after.textureBaseBytes <= 48 * 1024 * 1024, `textureBaseBytes=${after.textureBaseBytes}`)
})
