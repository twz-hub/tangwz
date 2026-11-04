import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const restore = installDomStub()
const { buildHouse } = await import('../src/nest/build-house.ts')
const { buildRoom } = await import('../src/nest/build-room.ts')
const { buildGarden } = await import('../src/nest/build-garden.ts')
const { allowsPickThrough, canPassPickBlocker } = await import('../src/nest/scene.ts')
process.on('exit', restore)

test('picture window lives in the walk-only enclosure, flush with the right wall', () => {
  // 回归：落地窗曾直接加在房间根节点、立在屋子中间，俯瞰时挡住整张床。
  const room = buildRoom()
  const picture = room.group.getObjectByName('nest-room-picture-window')
  assert.ok(picture, 'picture window exists')
  let parent = picture.parent
  while (parent && parent !== room.enclosure) parent = parent.parent
  assert.equal(parent, room.enclosure, 'picture window is hidden together with the right wall')

  room.group.updateWorldMatrix(true, true)
  const bounds = new THREE.Box3().setFromObject(picture)
  assert.ok(bounds.min.x > 3.8 && bounds.max.x < 4.0, `window hugs the wall, got x ${bounds.min.x}..${bounds.max.x}`)
  assert.ok(bounds.min.y >= 0, 'window does not sink into the floor')
})

test('swing seat hangs from a pivot so it can actually swing', () => {
  const garden = buildGarden()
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

  assert.equal(crowns.length, 3, 'matching crown meshes remain batched by material')
  assert.ok(crowns.every((crown) => crown.name === 'nest-static-batch'))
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
