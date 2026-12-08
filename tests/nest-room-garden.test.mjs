import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { installDomStub } from './helpers/dom-stub.mjs'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { RoomWalkthrough } from '../src/nest/walkthrough.ts'

const restore = installDomStub()
const { buildCat } = await import('../src/nest/build-cat.ts')
const { buildHouse } = await import('../src/nest/build-house.ts')
const { buildRoom } = await import('../src/nest/build-room.ts')
const { buildGarden } = await import('../src/nest/build-garden.ts')
const { allowsPickThrough, canPassPickBlocker } = await import('../src/nest/scene.ts')
process.on('exit', restore)

test('bedside panorama has distinct day and moonlit snow textures', async () => {
  const room = buildRoom(buildCat)
  const picture = room.group.getObjectByName('nest-room-picture-window')
  assert.equal(picture, undefined)
  const day = room.group.userData.bedsideMountainTexture
  const night = room.group.userData.bedsideMountainNightTexture
  assert.ok(day?.isTexture)
  assert.ok(night?.isTexture)
  assert.notEqual(day, night)
  day.dispose()
  night.dispose()

  const { paintBedsideLandscape } = await import('../src/nest/bedside-landscape.ts')
  const sky = (nightMode) => {
    const noop = () => {}
    const colors = []
    const ctx = new Proxy({
      fillStyle: '',
      createLinearGradient: () => ({ addColorStop: (offset, color) => colors.push({ offset, color }) }),
      createRadialGradient: () => ({ addColorStop: noop }),
      fillRect: () => {},
    }, { get: (target, key) => key in target ? target[key] : noop })
    paintBedsideLandscape(ctx, 100, 100, nightMode)
    return colors
  }
  assert.equal(sky(false)[0].color, '#609cc8')
  assert.equal(sky(true)[0].color, '#122741')
})

test('the whole indoor door is clickable, including the lower panel and knob', () => {
  const room = buildRoom(buildCat)
  room.enclosure.visible = true
  room.group.updateMatrixWorld(true)
  for (const [x, y] of [[1.1, 0.6], [1.1, 1.3], [1.45, 1.06]]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, 1))
    const hit = ray.intersectObject(room.enclosure, true)[0]
    assert.equal(hit?.object.userData.kind, 'door')
  }
})

test('porch planters block outdoor walking without closing the center path', () => {
  const house = buildHouse()
  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 100)
  const controls = new OrbitControls(camera)
  const walk = new RoomWalkthrough(camera, controls, [], house.garden.obstacles)
  walk.enter('garden')
  assert.equal(walk.canStand(-0.43, 1.3), false)
  assert.equal(walk.canStand(0.43, 1.3), false)
  assert.equal(walk.canStand(0, 1.3), true)
  walk.dispose()
})

test('swing seat hangs from a pivot so it can actually swing', () => {
  const garden = buildGarden()
  const swing = garden.group.getObjectByName('nest-swing')
  assert.deepEqual(swing.position.toArray(), [2.3, -1, 2.15])
  assert.ok(Math.hypot(swing.position.x + 0.78, swing.position.z) < 4.2,
    'outer post remains on the garden platform')
  const pivot = garden.swingPivot
  const seat = pivot.children.find((child) => child instanceof THREE.Mesh && child.position.y < -1)
  assert.ok(seat, 'seat is a child of the pivot')
  assert.equal(pivot.userData.dynamic, true, 'pivot is kept out of static batching')

  garden.group.updateWorldMatrix(true, true)
  const rest = seat.getWorldPosition(new THREE.Vector3())
  pivot.rotation.x = 0.4
  garden.group.updateWorldMatrix(true, true)
  const swung = seat.getWorldPosition(new THREE.Vector3())
  assert.ok(Math.abs(swung.z - rest.z) > 0.3, 'seat moves along z when the pivot rotates')
  assert.ok(swung.y > rest.y, 'seat rises at the end of its arc')
})

test('flower bed soil and flowers share the stone border center', () => {
  const garden = buildGarden()
  const soil = garden.group.getObjectByName('nest-flower-bed-soil')
  const stones = garden.group.getObjectByName('nest-border-stones')
  const stems = garden.group.getObjectByName('nest-flower-stems')
  const matrix = new THREE.Matrix4()
  const center = new THREE.Vector3()
  for (let i = 80; i < 140; i++) {
    stones.getMatrixAt(i, matrix)
    center.add(new THREE.Vector3().setFromMatrixPosition(matrix))
  }
  center.divideScalar(60)
  assert.ok(Math.abs(center.x - soil.position.x) < 1e-6)
  assert.ok(Math.abs(center.z - soil.position.z) < 1e-6)
  for (let i = 0; i < stems.count; i++) {
    stems.getMatrixAt(i, matrix)
    const position = new THREE.Vector3().setFromMatrixPosition(matrix)
    assert.ok(Math.hypot(position.x - center.x, position.z - center.z) < 0.58)
  }
  assert.ok(soil.scale.x > 0.85 && soil.scale.z > 0.8)
})

test('swing seat has a broad invisible pick area that follows its pivot', () => {
  const garden = buildGarden()
  const hitArea = garden.group.getObjectByName('nest-swing-seat-hit-area')
  assert.ok(hitArea?.isMesh)
  assert.equal(hitArea.visible, true, 'raycaster must include the target')
  assert.equal(hitArea.material.colorWrite, false, 'target is not drawn')
  assert.equal(hitArea.castShadow, false)
  assert.equal(hitArea.receiveShadow, false)
  const size = new THREE.Box3().setFromObject(hitArea).getSize(new THREE.Vector3())
  assert.ok(size.x > 1.5 && size.z > 0.8, `hit area covers the seat, got ${size.x}x${size.z}`)

  const rest = hitArea.getWorldPosition(new THREE.Vector3())
  garden.swingPivot.rotation.x = 0.4
  garden.group.updateWorldMatrix(true, true)
  const swung = hitArea.getWorldPosition(new THREE.Vector3())
  assert.ok(swung.distanceTo(rest) > 0.2, 'hit area follows seat swing motion')
})

test('tree crowns only let swing picks pass through', () => {
  const house = buildHouse()
  batchStaticMeshes(house.group)
  const crowns = []
  const opaqueBatches = []
  let tree
  house.group.traverse((object) => {
    if (object.name === 'nest-garden-tree') tree = object
    if (object.isMesh && object.userData.clickThroughFor) crowns.push(object)
    else if (object.isMesh && object.name === 'nest-static-batch') opaqueBatches.push(object)
  })

  // 摇树交互需要单独转树冠：树冠已标记 dynamic 不再入静态批；clickThroughFor 穿透行为不变
  assert.equal(crowns.length, 6, 'crown meshes stay individual so the wobble can rotate each one')
  assert.ok(crowns.every((crown) => crown.userData.kind === 'tree' && crown.userData.dynamic))
  assert.ok(crowns.every((crown) => allowsPickThrough(crown, 'swing')))
  assert.ok(crowns.every((crown) => !allowsPickThrough(crown, 'cat')))
  assert.ok(tree, 'tree grouping remains available for scene organization')
  assert.ok(opaqueBatches.length > 0)
  assert.ok(opaqueBatches.every((blocker) => !allowsPickThrough(blocker, 'swing')),
    'other opaque static batches remain blockers')
  assert.ok(canPassPickBlocker(crowns[0], 'swing', 5, 10))
  assert.equal(canPassPickBlocker(crowns[0], 'swing', 10, 5), false, 'objects behind the swing do not get special treatment')
  assert.equal(canPassPickBlocker(crowns[0], 'cat', 5, 10), false, 'crowns block unrelated interactions')
  assert.equal(canPassPickBlocker(opaqueBatches[0], 'swing', 5, 10), false, 'opaque house and trunk meshes still block the swing')
})
