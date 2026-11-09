import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildCat } from '../src/nest/build-cat.ts'
import { decodeCatBake, encodeCatBake, catBakeUrl } from '../src/nest/cat-bake.ts'

test('cat bake roundtrip preserves position, index and normalized skin weights', () => {
  const { group } = buildCat('medium')
  const coat = group.getObjectByName('Maimai_ContinuousCoat')
  const buffer = encodeCatBake(coat.geometry)
  const decoded = decodeCatBake(buffer)
  assert.ok(decoded, 'roundtrip decodes')

  const source = coat.geometry.getAttribute('position')
  const target = decoded.getAttribute('position')
  assert.equal(target.count, source.count, 'vertex count preserved')
  for (let i = 0; i < source.count; i++) {
    assert.ok(Math.abs(source.getX(i) - target.getX(i)) < 1e-6)
    assert.ok(Math.abs(source.getY(i) - target.getY(i)) < 1e-6)
    assert.ok(Math.abs(source.getZ(i) - target.getZ(i)) < 1e-6)
  }
  const bones = decoded.getAttribute('skinIndex')
  const weights = decoded.getAttribute('skinWeight')
  for (let i = 0; i < weights.count; i++) {
    const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)
    assert.ok(Math.abs(sum - 1) < 1e-3, 'weights renormalized after 8-bit quantization')
    assert.ok(bones.getX(i) < 6 && bones.getY(i) < 6 && bones.getZ(i) < 6 && bones.getW(i) < 6)
  }
})

test('checked-in bake assets match the current model and decode cleanly', () => {
  for (const quality of ['low', 'medium', 'high']) {
    const url = catBakeUrl(quality)
    const file = new URL('../public' + url, import.meta.url)
    const bytes = readFileSync(file)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    const decoded = decodeCatBake(buffer)
    assert.ok(decoded, quality + ' asset decodes')

    // 预烘焙产物必须与当前模型逐点一致：改了造型忘跑 bake:cat 会在这里失败
    const { group } = buildCat(quality)
    const coat = group.getObjectByName('Maimai_ContinuousCoat')
    const fresh = coat.geometry.getAttribute('position')
    const baked = decoded.getAttribute('position')
    assert.equal(baked.count, fresh.count, quality + ' vertex count matches the current model')
    for (let i = 0; i < fresh.count; i++) {
      assert.ok(Math.abs(fresh.getX(i) - baked.getX(i)) < 1e-5, quality + ' vertex ' + i + ' drifted')
      assert.ok(Math.abs(fresh.getY(i) - baked.getY(i)) < 1e-5)
      assert.ok(Math.abs(fresh.getZ(i) - baked.getZ(i)) < 1e-5)
    }
  }
})
