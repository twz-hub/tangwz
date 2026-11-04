import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { buildRoom } = await import('../src/nest/build-room.ts')
const { buildGarden } = await import('../src/nest/build-garden.ts')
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
