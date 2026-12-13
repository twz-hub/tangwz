import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'
import { buildCat } from '../src/nest/build-cat.ts'
import { buildRoom } from '../src/nest/build-room.ts'
import { buildRoomDecor } from '../src/nest/build-room-decor.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const restore = installDomStub()
after(restore)

function close(actual, expected, epsilon = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} differs from ${expected}`)
}

function contacts(room) {
  return room.group.children.filter(child => child.name.startsWith('nest-contact-'))
}

test('base contact grounding shares one soft material and stays outside picking and collision', () => {
  const room = buildRoom(buildCat, 'low')
  const shadows = contacts(room)
  assert.equal(shadows.length, 8)
  assert.equal(new Set(shadows.map(shadow => shadow.material)).size, 1)
  assert.equal(shadows.filter(shadow => shadow.name === 'nest-contact-sofa').length, 1)
  assert.equal(room.obstacles.length, 4, 'grounding is not a walking obstacle')
  for (const shadow of shadows) {
    assert.equal(shadow.visible, true, 'base grounding does not depend on enhanced effects')
    assert.equal(shadow.material.isMeshBasicMaterial, true)
    assert.equal(shadow.material.transparent, true)
    assert.equal(shadow.material.depthWrite, false)
    assert.equal(shadow.material.blending, THREE.NormalBlending)
    assert.ok(shadow.material.opacity > 0 && shadow.material.opacity <= 0.45)
    assert.equal(shadow.castShadow, false)
    assert.equal(shadow.receiveShadow, false)
    assert.equal(shadow.userData.interactive, undefined)
    close(shadow.rotation.x, -Math.PI / 2)
    assert.ok(shadow.position.y >= 0.012 && shadow.position.y <= 0.05)
    const ray = new THREE.Raycaster(new THREE.Vector3(shadow.position.x, 2, shadow.position.z), new THREE.Vector3(0, -1, 0))
    shadow.updateMatrixWorld(true)
    assert.equal(ray.intersectObject(shadow).length, 0)
  }
  batchStaticMeshes(room.group)
  assert.equal(contacts(room).length, 8, 'transparent grounding survives opaque batching')
})

test('muted sofa upholstery shares room-local materials without converting furniture to toon', () => {
  const room = buildRoom(buildCat, 'low')
  const [base, back, leftArm, rightArm, leftSeat, rightSeat] = room.sofa.children
  assert.equal(back.material, leftArm.material)
  assert.equal(leftArm.material, rightArm.material)
  assert.equal(leftSeat.material, rightSeat.material)
  for (const part of [base, back, leftArm, rightArm, leftSeat, rightSeat]) {
    assert.equal(part.material.isMeshStandardMaterial, true)
    assert.equal(part.material.roughness, 0.96)
    assert.equal(part.material.metalness, 0)
    assert.equal(part.material.map, base.material.map)
    assert.equal(part.userData.kind, 'sofa')
  }
  const secondRoom = buildRoom(buildCat, 'low')
  assert.notEqual(secondRoom.sofa.children[1].material, back.material, 'disposed rooms cannot poison another instance')
  assert.notEqual(secondRoom.sofa.children[1].material.map, back.material.map)
})

test('cat factory rig and parent are preserved while decorative children cannot enlarge furniture bounds', () => {
  let model
  const room = buildRoom(quality => {
    model = buildCat(quality)
    // An animated extent must not become a sofa collision wall.
    const decoration = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial())
    decoration.userData = { kind: 'cat', dynamic: true }
    model.group.add(decoration)
    return model
  }, 'low')
  assert.equal(room.cat, model.group)
  assert.equal(room.cat.parent, room.sofa)
  assert.equal(room.catRig, model.rig)
  assert.equal(room.catRig.torso, model.rig.torso)
  assert.equal(room.catPaw, model.paw)
  assert.equal(room.catHead, model.head)
  assert.equal(room.catTail, model.tail)
  assert.deepEqual(room.cat.position.toArray(), [-0.3, 0.59, 0.06])
  assert.deepEqual(room.sofa.position.toArray(), [-0.86, 0.02, 1.55])
  const sofaBounds = room.obstacles[0]
  close(sofaBounds.min.x, -2.29); close(sofaBounds.max.x, 0.57)
  close(sofaBounds.min.z, 1.05); close(sofaBounds.max.z, 2.08)
  close(sofaBounds.min.y, 0.16); close(sofaBounds.max.y, 1.01)
  assert.equal(room.obstacles.length, 4)
})

test('legacy cat factories without locomotion rig still build a usable room', () => {
  const room = buildRoom(quality => {
    const { rig: _rig, ...legacy } = buildCat(quality)
    return legacy
  }, 'low')
  assert.equal(room.catRig, undefined)
  assert.equal(room.cat.parent, room.sofa)
  assert.ok(room.catHead && room.catTail && room.catPaw)
})

test('room and decor share every phase map without losing inactive textures or day/night aliases', () => {
  const room = buildRoom(buildCat, 'low')
  const decor = buildRoomDecor(room.bedsideLandscape)
  const phases = room.bedsideLandscape.phases
  assert.deepEqual(Object.keys(phases).sort(), ['dawn', 'day', 'dusk', 'night'])
  assert.equal(decor.windowPhaseMaps, phases)
  assert.equal(new Set(Object.values(phases)).size, 4)
  assert.equal(room.group.userData.bedsideMountainPhases, phases)
  assert.equal(room.group.userData.bedsideMountainTexture, phases.day)
  assert.equal(room.group.userData.bedsideMountainNightTexture, phases.night)
  assert.equal(decor.windowBase.material.map, phases.day)
  assert.equal(decor.windowOverlay.material.map, phases.day)
  for (const texture of Object.values(phases)) {
    assert.equal(texture.isCanvasTexture, true)
    assert.equal(texture.image.width, 512)
    assert.equal(texture.image.height, 512)
  }
  // Changing the active layers must not drop the never-displayed maps needed at teardown.
  decor.windowBase.material.map = phases.night
  decor.windowOverlay.material.map = phases.dusk
  assert.equal(decor.windowPhaseMaps.dawn, phases.dawn)
  assert.equal(decor.windowPhaseMaps.day, phases.day)
  const standalone = buildRoomDecor()
  assert.equal(new Set(Object.values(standalone.windowPhaseMaps)).size, 4)
  assert.notEqual(standalone.windowPhaseMaps.day, phases.day)
})

test('window overlay uses ordinary alpha behind mullions and cannot mask curtain picking or lose identity in batching', () => {
  const decor = buildRoomDecor()
  const { windowBase: base, windowOverlay: overlay } = decor
  assert.equal(base.name, 'nest-bedside-window-landscape')
  assert.equal(overlay.name, 'nest-bedside-window-landscape-overlay')
  assert.equal(base.userData.kind, 'curtain')
  assert.equal(base.userData.interactive, true)
  assert.equal(base.userData.dynamic, true)
  assert.equal(overlay.userData.dynamic, true)
  assert.equal(overlay.userData.interactive, undefined)
  assert.equal(overlay.userData.kind, undefined)
  assert.equal(overlay.geometry, base.geometry)
  assert.equal(overlay.material.isMeshBasicMaterial, true)
  assert.equal(overlay.material.blending, THREE.NormalBlending)
  assert.equal(overlay.material.transparent, true)
  assert.equal(overlay.material.opacity, 0)
  assert.equal(overlay.material.depthWrite, false)
  assert.equal(overlay.material.depthTest, true)
  assert.equal(base.material.toneMapped, false)
  assert.equal(overlay.material.toneMapped, false)
  assert.ok(overlay.position.z > base.position.z)
  const mullions = decor.group.children.filter(child => child.isMesh && child.geometry.type === 'BoxGeometry'
    && child.position.x === base.position.x && child.position.y === base.position.y)
  assert.equal(mullions.length, 2)
  for (const mullion of mullions) {
    assert.ok(overlay.position.z < new THREE.Box3().setFromObject(mullion).min.z, 'overlay is behind the entire mullion depth')
  }
  decor.group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(new THREE.Vector3(base.position.x + 0.2, base.position.y + 0.2, -2), new THREE.Vector3(0, 0, -1))
  overlay.material.opacity = 1
  assert.equal(ray.intersectObject(overlay).length, 0)
  assert.equal(ray.intersectObject(base)[0]?.object, base)
  batchStaticMeshes(decor.group)
  assert.equal(decor.group.getObjectByName(base.name), base)
  assert.equal(decor.group.getObjectByName(overlay.name), overlay)
  assert.equal(base.userData.kind, 'curtain')
})
