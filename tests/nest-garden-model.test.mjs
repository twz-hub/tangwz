import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const {
  createCurvedBladeGeometry,
  createGardenShrubs,
  createGardenTree,
  GARDEN_SHRUBS,
  GRASS_BLADES_PER_PATCH,
  GRASS_PATCH_COUNT,
  isGrassPointClear,
} = await import('../src/nest/garden-vegetation.ts')
const { buildGarden } = await import('../src/nest/build-garden.ts')
process.on('exit', restore)

function bladeWidth(geometry, row) {
  const position = geometry.getAttribute('position')
  const widthSegments = 6
  const first = row * (widthSegments + 1)
  const values = Array.from({ length: widthSegments + 1 }, (_, index) => position.getX(first + index))
  return Math.max(...values) - Math.min(...values)
}

test('curved blade geometry tapers at both ends and bends away from a straight cone profile', () => {
  const geometry = createCurvedBladeGeometry()
  const position = geometry.getAttribute('position')
  const bounds = geometry.boundingBox
  assert.ok(position.count > 60)
  assert.ok(bounds.max.y - bounds.min.y > 0.99)
  assert.ok(bladeWidth(geometry, 6) > bladeWidth(geometry, 0) * 8)
  assert.ok(bladeWidth(geometry, 6) > bladeWidth(geometry, 12) * 8)
  assert.ok(Math.abs(position.getX(position.count - 1)) > 0.1, 'the tip curves sideways')
  assert.ok(bounds.max.z - bounds.min.z > 0.04, 'the blade has a curved, ridged surface')
})

test('garden grass stays deterministic, distributed, obstacle-free and within one instanced draw', () => {
  const garden = buildGarden()
  const grass = garden.group.getObjectByName('nest-grass-clumps')
  assert.ok(grass?.isInstancedMesh)
  assert.equal(grass.count, GRASS_PATCH_COUNT * GRASS_BLADES_PER_PATCH)
  assert.ok(grass.geometry.boundingBox.max.y - grass.geometry.boundingBox.min.y > 0.99)
  assert.notEqual(grass.geometry.type, 'ConeGeometry')

  const matrix = new THREE.Matrix4()
  const point = new THREE.Vector3()
  const radii = []
  for (let i = 0; i < grass.count; i++) {
    grass.getMatrixAt(i, matrix)
    point.setFromMatrixPosition(matrix)
    radii.push(Math.hypot(point.x, point.z))
    assert.ok(isGrassPointClear(point.x, point.z), `blade ${i} overlaps a path or garden fixture`)
  }
  assert.ok(Math.max(...radii) - Math.min(...radii) > 1.1, 'patches cover more than a narrow outer ring')

  const repeated = buildGarden().group.getObjectByName('nest-grass-clumps')
  const first = new THREE.Matrix4()
  const second = new THREE.Matrix4()
  for (let i = 0; i < 20; i++) {
    grass.getMatrixAt(i, first)
    repeated.getMatrixAt(i, second)
    assert.deepEqual(first.elements, second.elements, `instance ${i} must be deterministic`)
  }
})

test('tree crowns are layered lobed meshes with the existing swing-pick and motion contract', () => {
  const bark = new THREE.MeshStandardMaterial({ color: 0x817965, roughness: 1 })
  const { group, crowns } = createGardenTree(bark)
  assert.equal(group.name, 'nest-garden-tree')
  assert.equal(crowns.length, 6)
  assert.ok(group.getObjectByName('nest-garden-tree-branches'))
  for (const crown of crowns) {
    const positions = crown.geometry.getAttribute('position')
    const colors = crown.geometry.getAttribute('color')
    assert.equal(crown.geometry.groups.length, 0, 'layer colors share one draw instead of material groups')
    assert.equal(crown.material.vertexColors, true)
    assert.equal(colors.count, positions.count, 'each canopy vertex has a foliage color')
    const layers = new Set()
    for (let vertex = 0; vertex < colors.count; vertex++) {
      layers.add([
        colors.getX(vertex).toFixed(3),
        colors.getY(vertex).toFixed(3),
        colors.getZ(vertex).toFixed(3),
      ].join(','))
    }
    assert.equal(layers.size, 3, 'merged lobes preserve all three foliage color layers')
    assert.equal(crown.userData.kind, 'tree')
    assert.equal(crown.userData.dynamic, true)
    assert.deepEqual(crown.userData.clickThroughFor, ['swing'])
  }
})

test('shrubs use curved leaf instances at the established collision anchors', () => {
  const shrubs = createGardenShrubs()
  assert.equal(shrubs.name, 'nest-garden-shrubs')
  assert.ok(shrubs.isInstancedMesh)
  assert.equal(shrubs.count, GARDEN_SHRUBS.length * 9)
  assert.notEqual(shrubs.geometry.type, 'SphereGeometry')
  assert.ok(shrubs.geometry.boundingBox.max.y - shrubs.geometry.boundingBox.min.y > 0.99)
  assert.ok(shrubs.material.side === THREE.DoubleSide)
})
