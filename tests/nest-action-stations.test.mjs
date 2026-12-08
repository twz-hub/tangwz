import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { installDomStub } from './helpers/dom-stub.mjs'
import { RoomWalkthrough } from '../src/nest/walkthrough.ts'

const restore = installDomStub()
const { buildCat } = await import('../src/nest/build-cat.ts')
const { buildRoom } = await import('../src/nest/build-room.ts')
const { buildRoomDecor } = await import('../src/nest/build-room-decor.ts')
const room = buildRoom(buildCat, 'low')
const decor = buildRoomDecor()
room.group.add(decor.group)
// Match the renderer's traversal so the cat's skinned bind matrices are current.
room.group.updateMatrixWorld(true)
process.on('exit', restore)

function fixture(width, height) {
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100)
  const controls = new OrbitControls(camera)
  const walk = new RoomWalkthrough(camera, controls, room.obstacles)
  return { camera, controls, walk }
}

function projectedBounds(object, camera) {
  const box = new THREE.Box3().setFromObject(object)
  const bounds = new THREE.Box3()
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        bounds.expandByPoint(new THREE.Vector3(x, y, z).project(camera))
      }
    }
  }
  return bounds
}

test('art and yarn stations frame the full target at desktop, portrait and short landscape sizes', () => {
  for (const [width, height] of [[1440, 900], [375, 812], [320, 568], [812, 375]]) {
    const { camera, walk } = fixture(width, height)
    for (const [spot, targets] of [['art', [decor.artwork]], ['yarn', [room.yarn, room.cat]]]) {
      walk.enter(spot)
      camera.updateMatrixWorld()
      for (const target of targets) {
        const bounds = projectedBounds(target, camera)
        const label = `${spot} ${width}x${height} ${target === room.cat ? 'cat' : 'target'} (${bounds.min.toArray()} to ${bounds.max.toArray()})`
        assert.ok(bounds.min.x > -0.65 && bounds.max.x < 0.65, `${label}: horizontal target clipping`)
        assert.ok(bounds.min.y > -0.45 && bounds.max.y < 0.72, `${label}: target overlaps top or bottom controls`)
        assert.ok(bounds.min.z > -1 && bounds.max.z < 1, `${label}: target is outside the camera depth range`)
      }
    }
    walk.dispose()
  }
})

test('action station sight lines reach the artwork and yarn before another solid room mesh', () => {
  const meshes = []
  room.group.traverse(object => { if (object.isMesh && !object.isSkinnedMesh) meshes.push(object) })
  const { camera, walk } = fixture(320, 568)
  for (const [spot, target] of [['art', decor.artwork], ['yarn', room.yarn]]) {
    walk.enter(spot)
    const position = target.getWorldPosition(new THREE.Vector3())
    const ray = new THREE.Raycaster(camera.position, position.sub(camera.position).normalize())
    const hit = ray.intersectObjects(meshes, false).find(({ object }) => {
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      return materials.some(material => material.visible && !material.transparent)
    })
    assert.ok(hit?.object === target, `${spot}: sight line is blocked`)
  }
  walk.dispose()
})

test('action stations begin in a clear standing position and allow movement away without posture jumps', () => {
  const { camera, controls, walk } = fixture(320, 568)
  for (const spot of ['art', 'yarn']) {
    for (const [forward, sideways] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      walk.enter(spot)
      assert.ok(walk.canStand(camera.position.x, camera.position.z), `${spot}: station intersects furniture`)
      const start = camera.position.clone()
      assert.ok(Math.abs(start.y - 1.52) < 1e-8)
      walk.setMovement(forward, sideways)
      for (let frame = 0; frame < 8; frame++) walk.update(1 / 60)
      const distance = camera.position.distanceTo(start)
      assert.ok(distance > 0.05 && distance < 0.23, `${spot}: leaving should move without a jump`)
      assert.ok(Math.abs(camera.position.y - start.y) < 1e-8)
      assert.ok(walk.canStand(camera.position.x, camera.position.z))
      assert.ok(Math.abs(camera.position.distanceTo(controls.target) - 0.02) < 1e-7)
      walk.stop()
      const stopped = camera.position.clone()
      assert.equal(walk.update(0.2), false)
      assert.ok(camera.position.equals(stopped))
    }
  }
  walk.dispose()
})

test('dedicated action stations leave the existing sofa and cat viewpoints intact', () => {
  const { camera, walk } = fixture(1440, 900)
  for (const [spot, position, lookAt] of [
    ['sofa', [-1.5, 1.12, 1.48], [-0.86, 1.64, -2.9]],
    ['cat', [0.18, 1.15, 0.64], [-0.58, 0.98, 1.42]],
  ]) {
    walk.enter(spot)
    assert.deepEqual(camera.position.toArray(), position)
    const direction = new THREE.Vector3(...lookAt).sub(camera.position).normalize()
    assert.ok(camera.getWorldDirection(new THREE.Vector3()).distanceTo(direction) < 1e-7)
  }
  walk.dispose()
})

test('the tea station keeps both pot and cup in frame and within reach of a pick ray', () => {
  const targets = [room.group.getObjectByName('nest-teapot'), room.teaGroup.children[0]]
  for (const [w, h] of [[1440, 900], [375, 812], [320, 568], [812, 375]]) {
    const { camera, walk } = fixture(w, h)
    walk.enter('table')
    camera.updateMatrixWorld()
    assert.ok(walk.canStand(camera.position.x, camera.position.z))
    for (const object of targets) {
      const bounds = projectedBounds(object, camera)
      assert.ok(bounds.min.x > -0.93 && bounds.max.x < 0.93, `tea outside ${w}x${h}`)
      assert.ok(bounds.min.y > -0.6 && bounds.max.y < 0.7)
      const center = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3())
      const ray = new THREE.Raycaster()
      ray.setFromCamera(center.project(camera), camera)
      const hit = ray.intersectObject(room.group, true).find(({ object }) => object.isMesh && object.material.visible && !object.material.transparent)
      assert.equal(hit?.object.userData.kind, 'tea')
    }
    walk.dispose()
  }
})
