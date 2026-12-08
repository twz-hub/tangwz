import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { buildCat } = await import('../src/nest/build-cat.ts')
const { buildHouse } = await import('../src/nest/build-house.ts')
const { buildRoom } = await import('../src/nest/build-room.ts')
const { buildRoomDecor } = await import('../src/nest/build-room-decor.ts')

process.on('exit', restore)

/** 复刻增强层的标记收集逻辑：按 kind 去重，只取第一个可交互锚点。 */
function collectMarkers() {
  const room = buildRoom(buildCat)
  const decor = buildRoomDecor()
  const house = buildHouse()
  const byKind = new Map()
  const collect = (root, offset) => {
    root.traverse((object) => {
      const kind = object.userData.kind
      if (!object.userData.interactive || typeof kind !== 'string') return
      if (byKind.has(kind)) return
      byKind.set(kind, { anchor: object, offset: new THREE.Vector3(...offset) })
    })
  }
  collect(room.cat, [0, 0.5, 0])
  collect(decor.lampShade, [0, 0.34, 0])
  collect(decor.tvScreen, [0, 0.3, 0])
  collect(decor.fireHit, [0, 0.34, 0])
  collect(house.chime, [0, 0.3, 0])
  collect(house.porchLantern, [0, 0.28, 0])
  const birdbath = house.garden.group.getObjectByName('nest-birdbath')
  if (birdbath) collect(birdbath, [0, 0.95, 0])
  collect(decor.plant, [0, 0.62, 0])
  return byKind
}

test('the marker collector finds every interactive kind exactly once', () => {
  const markers = collectMarkers()
  assert.deepEqual(
    [...markers.keys()].sort(),
    ['birdbath', 'cat', 'chime', 'fire', 'gardenLight', 'lamp', 'plant', 'tv'],
  )
})

test('the cat contributes a single marker rather than one per body part', () => {
  const markers = collectMarkers()
  const cat = markers.get('cat')
  assert.ok(cat)
  // 锚点必须是猫身体的一部分，且带 kind 标记。
  assert.equal(cat.anchor.userData.kind, 'cat')
  assert.equal(cat.anchor.userData.interactive, true)
})

test('the fire marker anchors on the hit target that carries the fire kind', () => {
  const markers = collectMarkers()
  const fire = markers.get('fire')
  assert.ok(fire)
  assert.equal(fire.anchor.userData.kind, 'fire')
})

test('the porch lantern contributes a garden light marker', () => {
  const markers = collectMarkers()
  const lamp = markers.get('gardenLight')
  assert.ok(lamp)
  assert.equal(lamp.anchor.userData.kind, 'gardenLight')
})

test('the birdbath and the indoor plant each contribute one marker', () => {
  const markers = collectMarkers()
  assert.equal(markers.get('birdbath')?.anchor.name, 'nest-birdbath')
  const plant = markers.get('plant')
  assert.equal(plant?.anchor.userData.kind, 'plant')
  // 锚点可以是盆、接水盘或叶子，但必须真的长在室内绿植那一组上
  assert.equal(plant?.anchor.parent?.name, 'nest-room-plant')
})

test('a marker anchor resolves to a finite world position', () => {
  const markers = collectMarkers()
  for (const { anchor, offset } of markers.values()) {
    const world = anchor.getWorldPosition(new THREE.Vector3()).add(offset)
    assert.ok(Number.isFinite(world.x), 'x must be finite')
    assert.ok(Number.isFinite(world.y), 'y must be finite')
    assert.ok(Number.isFinite(world.z), 'z must be finite')
  }
})

test('hiding the room group hides the cat marker anchor', () => {
  const room = buildRoom(buildCat)
  room.group.visible = false
  const isVisible = (object) => {
    let current = object
    while (current) {
      if (!current.visible) return false
      current = current.parent
    }
    return true
  }
  const catPart = room.cat.children[0]
  assert.equal(isVisible(catPart), false)
  room.group.visible = true
  assert.equal(isVisible(catPart), true)
})
