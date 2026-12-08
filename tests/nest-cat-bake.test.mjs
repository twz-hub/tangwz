import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'
import { decodeCatBake, encodeCatBake, catBakeUrl, preloadCatBake, takeCatBake } from '../src/nest/cat-bake.ts'

function fixtureGeometry() {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
  geometry.setIndex([0, 1, 2])
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0], 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.8, 0.7, 0.6, 1, 0.5, 0.4, 0.3, 1], 3))
  return geometry
}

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
  assert.equal(decoded.index.count, coat.geometry.index.count, 'surface topology preserved')
  const colors = decoded.getAttribute('color')
  const sourceColors = coat.geometry.getAttribute('color')
  assert.equal(colors.count, sourceColors.count, 'vertex colors preserved')
  for (let i = 0; i < colors.count; i++) for (let channel = 0; channel < 3; channel++) {
    assert.ok(Math.abs(colors.getComponent(i, channel) - sourceColors.getComponent(i, channel)) < 0.005)
  }
  for (let i = 0; i < decoded.index.count; i++) {
    assert.equal(decoded.index.getX(i), coat.geometry.index.getX(i), `index ${i} preserved`)
  }
  const bones = decoded.getAttribute('skinIndex')
  const weights = decoded.getAttribute('skinWeight')
  const sourceBones = coat.geometry.getAttribute('skinIndex')
  const sourceWeights = coat.geometry.getAttribute('skinWeight')
  for (let i = 0; i < weights.count; i++) {
    const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)
    assert.ok(Math.abs(sum - 1) < 1e-3, 'weights renormalized after 8-bit quantization')
    for (let channel = 0; channel < 4; channel++) {
      assert.equal(bones.getComponent(i, channel), sourceBones.getComponent(i, channel), `vertex ${i} bone ${channel} preserved`)
      assert.ok(
        Math.abs(weights.getComponent(i, channel) - sourceWeights.getComponent(i, channel)) < 0.005,
        `vertex ${i} weight ${channel} stays within quantization tolerance`,
      )
      assert.ok(bones.getComponent(i, channel) < 6)
    }
  }
})

test('checked-in bake assets match the current model and decode cleanly', () => {
  for (const quality of ['low', 'medium', 'high']) {
    const url = catBakeUrl(quality)
    const file = new URL('../public' + new URL(url, 'https://local.invalid').pathname, import.meta.url)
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
    const freshIndex = coat.geometry.index
    assert.equal(decoded.index.count, freshIndex.count, quality + ' topology count matches')
    for (let i = 0; i < freshIndex.count; i++) {
      assert.equal(decoded.index.getX(i), freshIndex.getX(i), quality + ' topology index ' + i + ' matches')
    }
    for (const [attribute, tolerance] of [['color', 0.005], ['skinWeight', 0.005]]) {
      const current = coat.geometry.getAttribute(attribute)
      const bakedAttribute = decoded.getAttribute(attribute)
      assert.equal(bakedAttribute.count, current.count, quality + ' ' + attribute + ' count matches')
      for (let i = 0; i < current.count; i++) {
        for (let channel = 0; channel < current.itemSize; channel++) {
          assert.ok(
            Math.abs(current.getComponent(i, channel) - bakedAttribute.getComponent(i, channel)) <= tolerance,
            quality + ' ' + attribute + ' vertex ' + i + ' channel ' + channel + ' drifted',
          )
        }
      }
    }
    const freshSkinIndex = coat.geometry.getAttribute('skinIndex')
    const bakedSkinIndex = decoded.getAttribute('skinIndex')
    assert.equal(bakedSkinIndex.count, freshSkinIndex.count, quality + ' skin index count matches')
    for (let i = 0; i < freshSkinIndex.count; i++) {
      for (let channel = 0; channel < freshSkinIndex.itemSize; channel++) {
        assert.equal(
          bakedSkinIndex.getComponent(i, channel),
          freshSkinIndex.getComponent(i, channel),
          quality + ' skin index vertex ' + i + ' channel ' + channel + ' drifted',
        )
      }
    }
  }
})

test('preload requests the model revision and rejects stale bakes before caching', async (t) => {
  const current = encodeCatBake(fixtureGeometry())
  const wrongRevision = current.slice(0)
  new DataView(wrongRevision).setUint32(16, 0, true)
  const legacy = new ArrayBuffer(16)
  new Uint32Array(legacy).set([0x32544143, 3, 3, 2])
  const requests = []
  const assets = { low: legacy, medium: wrongRevision, high: current }
  t.mock.method(globalThis, 'fetch', async (input) => {
    requests.push(String(input))
    const quality = new URL(String(input), 'https://local.invalid').pathname.match(/cat-coat-(low|medium|high)\.bin$/)?.[1]
    assert.ok(quality)
    return new Response(assets[quality])
  })

  for (const quality of ['low', 'medium', 'high']) await preloadCatBake(quality)

  assert.deepEqual(requests.map((url) => new URL(url, 'https://local.invalid').search), ['?v=12', '?v=12', '?v=12'])
  assert.equal(takeCatBake('low'), undefined, 'legacy CAT2 assets are not cached')
  assert.equal(takeCatBake('medium'), undefined, 'a different model revision is not cached')
  assert.ok(takeCatBake('high'), 'the current model revision is cached')
})

test('CAT4 rejects legacy geometry and truncated color payloads', () => {
  const encoded = encodeCatBake(fixtureGeometry())
  assert.ok(decodeCatBake(encoded))
  assert.equal(decodeCatBake(encoded.slice(0, encoded.byteLength - 1)), undefined)
  const legacy = encoded.slice(0)
  new Uint32Array(legacy, 0, 1)[0] = 0x33544143
  assert.equal(decodeCatBake(legacy), undefined)
})
