import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { resolveVisitRequest, RoomWalkthrough } from '../src/nest/walkthrough.ts'

function fixture(obstacles = []) {
  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 100)
  const controls = new OrbitControls(camera)
  const walk = new RoomWalkthrough(camera, controls, obstacles)
  walk.enter('entry')
  return { camera, controls, walk }
}

function advance(walk, seconds, fps) {
  let elapsed = 0
  while (elapsed < seconds) {
    const dt = Math.min(1 / fps, seconds - elapsed)
    walk.update(dt)
    elapsed += dt
  }
}

test('rapid visit requests during one transition preserve the last selected station', () => {
  let transitionSpot = 'entry'
  let queuedSpot = null
  for (const spot of ['sofa', 'window', 'bed']) {
    const result = resolveVisitRequest(true, transitionSpot, spot)
    transitionSpot = result.transitionSpot
    queuedSpot = result.queuedSpot
  }
  assert.equal(transitionSpot, 'entry')
  assert.equal(queuedSpot, 'bed')
})

test('garden walking uses outdoor ground height and cannot leave the island', () => {
  const { camera, walk } = fixture()
  walk.enter('garden')
  assert.equal(camera.position.y, 0.52)
  walk.setMovement(1, 0)
  advance(walk, 20, 60)
  assert.ok(Math.hypot(camera.position.x, camera.position.z) <= 3.85)
  assert.ok(camera.position.distanceTo(new THREE.Vector3(0, 0.52, 1.95)) > 0.5)
  walk.dispose()
})

test('garden clear paths are not blocked by oversized furniture rectangles', () => {
  const { walk } = fixture()
  walk.enter('garden')
  for (const [x, z] of [[0, 1.3], [1.85, 2.15], [2.9, 1.85], [1.8, 0.65]]) {
    assert.equal(walk.canStand(x, z), true, `clear path ${x},${z}`)
  }
  for (const [x, z] of [[0, 0], [2.12, 0.1], [1.6, 2.15], [2.3, 2.15]]) {
    assert.equal(walk.canStand(x, z), false, `solid object ${x},${z}`)
  }
  walk.dispose()
})

test('garden obstacles block planted objects while preserving the main paths', () => {
  const obstacle = new THREE.Box3(
    new THREE.Vector3(-1.1, -1, 1.2),
    new THREE.Vector3(-0.3, 0.2, 2.1),
  )
  const { walk } = fixture([])
  walk.dispose()
  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 100)
  const controls = new OrbitControls(camera)
  const gardenWalk = new RoomWalkthrough(camera, controls, [], [obstacle])
  gardenWalk.enter('garden')
  assert.equal(gardenWalk.canStand(-0.7, 1.65), false)
  assert.equal(gardenWalk.canStand(0, 1.3), true)
  gardenWalk.dispose()
})

test('outdoor seats stand onto clear ground and swing camera follows the seat', () => {
  const { camera, walk } = fixture()
  for (const spot of ['bench', 'swing']) {
    walk.enter(spot)
    if (spot === 'swing') {
      walk.followSwing(0.3)
      assert.ok(camera.position.y > 0.27)
      assert.ok(camera.position.z < 2.15)
    }
    walk.setMovement(1, 0)
    advance(walk, 0.3, 60)
    assert.ok(Math.abs(camera.position.y - 0.52) < 1e-6)
  }
  walk.dispose()
})

test('visit requests before the camera switches coalesce into the active transition', () => {
  let transitionSpot = 'entry'
  let queuedSpot = null
  for (const spot of ['sofa', 'window', 'bed']) {
    const result = resolveVisitRequest(false, transitionSpot, spot)
    transitionSpot = result.transitionSpot
    queuedSpot = result.queuedSpot
  }
  assert.equal(transitionSpot, 'bed')
  assert.equal(queuedSpot, null)
})

test('entry is inside the room at eye level with free look, not a distant orbit', () => {
  const { camera, controls } = fixture()
  assert.ok(camera.position.length() < 4)
  assert.ok(Math.abs(camera.position.y - 1.52) < 1e-8)
  assert.ok(Math.abs(camera.position.distanceTo(controls.target) - 0.02) < 1e-8)
  assert.equal(controls.minAzimuthAngle, -Infinity)
  assert.equal(controls.maxAzimuthAngle, Infinity)
  assert.equal(controls.enableZoom, false)
})

test('idle eye-level controls do not report phantom zoom changes at any station', () => {
  const { controls, walk } = fixture()
  for (const spot of ['entry', 'sofa', 'cat', 'window', 'fire', 'table']) {
    walk.enter(spot)
    controls.update()
    for (let i = 0; i < 30; i++) {
      assert.equal(controls.update(1 / 60), false, `${spot}: frame ${i}`)
    }
  }
})

test('rounding at eye height cannot leave a phantom standing transition after stop', () => {
  const { camera, walk } = fixture()
  camera.position.y -= 1e-12
  walk.setMovement(1, 0)
  walk.stop()
  assert.equal(walk.moving, false)
  assert.equal(walk.update(1 / 60), false)
})

test('walking accelerates briefly, moves the look pivot with the eye, and stops without drift', () => {
  const { camera, controls, walk } = fixture()
  const original = camera.position.clone()
  const offset = controls.target.clone().sub(camera.position)
  walk.setMovement(1, 0)
  assert.equal(walk.update(0.1), true)
  const startingDistance = camera.position.distanceTo(original)
  assert.ok(startingDistance > 0 && startingDistance < 0.165)
  const accelerating = camera.position.clone()
  walk.update(0.1)
  assert.ok(camera.position.distanceTo(accelerating) > startingDistance)
  assert.ok(camera.position.distanceTo(accelerating) < 0.165)
  assert.ok(controls.target.clone().sub(camera.position).distanceTo(offset) < 1e-8)
  walk.stop()
  const stopped = camera.position.clone()
  assert.equal(walk.moving, false)
  assert.equal(walk.update(0.1), false)
  assert.deepEqual(camera.position.toArray(), stopped.toArray())
})

test('releasing all movement cancels velocity and the next press accelerates from rest', () => {
  const { camera, walk } = fixture()
  const original = camera.position.clone()
  walk.setMovement(1, 0)
  walk.update(0.1)
  const startingDistance = camera.position.distanceTo(original)
  walk.setMovement(0, 0)
  const released = camera.position.clone()
  assert.equal(walk.moving, false)
  assert.equal(walk.update(1), false)
  assert.deepEqual(camera.position.toArray(), released.toArray())
  walk.setMovement(1, 0)
  walk.update(0.1)
  assert.ok(Math.abs(camera.position.distanceTo(released) - startingDistance) < 1e-8)
})

test('reversing direction eases through zero velocity without a sudden direction snap', () => {
  const { camera, walk } = fixture()
  const direction = camera.getWorldDirection(new THREE.Vector3())
  direction.y = 0
  direction.normalize()
  walk.setMovement(1, 0)
  walk.update(0.3)
  const beforeReverse = camera.position.clone()
  walk.setMovement(-1, 0)
  walk.update(0.01)
  const initialTravel = camera.position.clone().sub(beforeReverse).dot(direction)
  assert.ok(initialTravel > 0 && initialTravel < 0.0165)
  walk.update(0.06)
  const reversed = camera.position.clone()
  walk.update(0.03)
  assert.ok(camera.position.clone().sub(reversed).dot(direction) < 0)
})

test('acceleration and reversals cover the same distance at different frame rates', () => {
  const results = [30, 60, 144].map((fps) => {
    const { camera, walk } = fixture()
    walk.setMovement(1, 0.35)
    advance(walk, 0.4, fps)
    walk.setMovement(-1, -0.35)
    advance(walk, 0.3, fps)
    return camera.position.clone()
  })
  for (const position of results.slice(1)) {
    assert.ok(position.distanceTo(results[0]) < 1e-8)
  }
})

test('zero, negative, and nonfinite deltas do not advance movement or acceleration', () => {
  const { camera, walk } = fixture()
  const control = fixture()
  const original = camera.position.clone()
  walk.setMovement(1, 0)
  control.walk.setMovement(1, 0)
  for (const dt of [0, -0.1, NaN, Infinity]) {
    assert.equal(walk.update(dt), false)
    assert.deepEqual(camera.position.toArray(), original.toArray())
  }
  walk.update(0.1)
  control.walk.update(0.1)
  assert.ok(camera.position.distanceTo(control.camera.position) < 1e-8)
})

test('diagonal movement has the same speed as straight movement', () => {
  const first = fixture()
  const second = fixture()
  const origin = first.camera.position.clone()
  first.walk.setMovement(1, 0)
  second.walk.setMovement(1, 1)
  first.walk.update(0.1)
  second.walk.update(0.1)
  assert.ok(Math.abs(first.camera.position.distanceTo(origin) - second.camera.position.distanceTo(origin)) < 1e-8)
})

test('long movement cannot cross room walls', () => {
  const { camera, walk } = fixture()
  walk.setMovement(1, 0)
  walk.update(20)
  assert.ok(camera.position.x >= -4.0 && camera.position.x <= 4.0)
  assert.ok(camera.position.z >= -2.8 && camera.position.z <= 2.8)
})

test('rounded body clearance releases diagonal furniture corners without crossing faces', () => {
  const obstacle = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1))
  const { walk } = fixture([obstacle])
  assert.equal(walk.canStand(1.18, 1.18), true)
  assert.equal(walk.canStand(1.1, 1.1), false)
  assert.equal(walk.canStand(1.2, 0.5), false)
  assert.equal(walk.canStand(1.24, 0.5), true)
  walk.dispose()
})

test('swept movement cannot tunnel through a thin furniture boundary', () => {
  const obstacle = new THREE.Box3(new THREE.Vector3(-4, 0, 0), new THREE.Vector3(4, 0.7, 0.05))
  const { camera, walk } = fixture([obstacle])
  walk.setMovement(1, 0)
  walk.update(10)
  assert.ok(camera.position.z >= 0.28)
  assert.ok(camera.position.z < 0.35)
})

test('standing up clears the sofa immediately and eases to eye height without release drift', () => {
  const obstacle = new THREE.Box3(new THREE.Vector3(-2.29, 0, 1.02), new THREE.Vector3(0.57, 1, 2.08))
  const { camera, controls, walk } = fixture([obstacle])
  walk.enter('sofa')
  assert.equal(camera.position.y, 1.12)
  const lookOffset = controls.target.clone().sub(camera.position)
  walk.setMovement(1, 0)
  assert.equal(camera.position.y, 1.12)
  assert.ok(camera.position.z < 0.79)
  walk.update(0.06)
  assert.ok(camera.position.y > 1.12 && camera.position.y < 1.52)
  const released = camera.position.clone()
  walk.setMovement(0, 0)
  assert.equal(walk.moving, true)
  assert.equal(walk.update(0.18), true)
  assert.equal(camera.position.x, released.x)
  assert.equal(camera.position.z, released.z)
  assert.equal(camera.position.y, 1.52)
  assert.equal(walk.moving, false)
  assert.ok(controls.target.clone().sub(camera.position).distanceTo(lookOffset) < 1e-8)
  assert.equal(walk.update(0.1), false)
})

test('stopping immediately after standing never leaves the eye inside the sofa', () => {
  const obstacle = new THREE.Box3(new THREE.Vector3(-2.29, 0, 1.02), new THREE.Vector3(0.57, 1, 2.08))
  const { camera, walk } = fixture([obstacle])
  walk.enter('sofa')
  walk.setMovement(1, 0)
  walk.stop()
  assert.equal(walk.moving, true)
  walk.update(0.3)
  assert.equal(camera.position.x, -1.5)
  assert.ok(camera.position.z < 0.79)
  assert.equal(camera.position.y, 1.52)
  assert.equal(walk.moving, false)
  const beforeWalking = camera.position.clone()
  walk.setMovement(1, 0)
  walk.update(0.1)
  assert.ok(camera.position.distanceTo(beforeWalking) > 0)
})

test('low cat and fire viewpoints stand smoothly and repeated input does not restart the transition', () => {
  for (const spot of ['cat', 'fire']) {
    const { camera, walk } = fixture()
    walk.enter(spot)
    const lowHeight = camera.position.y
    walk.setMovement(1, 0)
    assert.equal(camera.position.y, lowHeight)
    assert.equal(walk.update(0), false)
    walk.update(0.12)
    assert.ok(Math.abs(camera.position.y - (lowHeight + 1.52) / 2) < 1e-8)
    walk.setMovement(1, 0.2)
    walk.stop()
    walk.update(0.12)
    assert.equal(camera.position.y, 1.52)
    assert.equal(walk.moving, false)
  }
})

test('the standing transition is frame-rate independent and does not bob after completion', () => {
  const results = [30, 60, 144].map((fps) => {
    const { camera, walk } = fixture()
    walk.enter('cat')
    walk.setMovement(1, 0)
    advance(walk, 0.12, fps)
    const halfwayHeight = camera.position.y
    advance(walk, 0.5, fps)
    assert.equal(camera.position.y, 1.52)
    return { halfwayHeight, position: camera.position.clone() }
  })
  for (const result of results.slice(1)) {
    assert.ok(Math.abs(result.halfwayHeight - results[0].halfwayHeight) < 1e-8)
    assert.ok(result.position.distanceTo(results[0].position) < 1e-8)
  }
})

test('reduced motion stands immediately and can finish an in-progress posture transition', () => {
  const { camera, walk } = fixture()
  walk.setReducedMotion(true)
  for (const spot of ['sofa', 'cat', 'fire']) {
    walk.enter(spot)
    walk.setMovement(1, 0)
    assert.equal(camera.position.y, 1.52)
    walk.stop()
    assert.equal(walk.moving, false)
  }
  walk.setReducedMotion(false)
  walk.enter('sofa')
  walk.setMovement(1, 0)
  walk.update(0.06)
  walk.stop()
  assert.equal(walk.moving, true)
  walk.setReducedMotion(true)
  assert.equal(camera.position.y, 1.52)
  assert.equal(walk.moving, false)
})

test('visiting a station clears movement and restores camera field of view', () => {
  const { camera, walk } = fixture()
  walk.setMovement(1, 0)
  camera.fov = 45
  walk.enter('cat')
  assert.equal(walk.moving, false)
  assert.equal(camera.fov, 68)
  assert.equal(camera.position.y, 1.15)
})

test('visiting another station and leaving cancel pending posture and movement', () => {
  const { camera, walk } = fixture()
  walk.enter('sofa')
  walk.setMovement(1, 0)
  walk.update(0.05)
  walk.enter('cat')
  assert.equal(walk.moving, false)
  assert.equal(walk.update(0.3), false)
  assert.equal(camera.position.y, 1.15)
  walk.setMovement(1, 0)
  walk.update(0.05)
  walk.leave()
  const left = camera.position.clone()
  assert.equal(walk.moving, false)
  assert.equal(walk.update(0.3), false)
  walk.setMovement(1, 0)
  assert.equal(walk.moving, false)
  assert.deepEqual(camera.position.toArray(), left.toArray())
})

test('looking around cannot push the eye into furniture or leave it stuck', () => {
  const obstacle = new THREE.Box3(new THREE.Vector3(1.56, 0, -3), new THREE.Vector3(3, 1, 3))
  const { camera, controls, walk } = fixture([obstacle])
  const eye = camera.position.clone()
  controls.rotateLeft(Math.PI)
  controls.rotateUp(0.4)
  controls.update()
  assert.ok(camera.position.distanceTo(eye) < 1e-8)
  walk.setMovement(-1, 0)
  for (let i = 0; i < 120; i++) {
    walk.update(1 / 120)
    controls.update()
  }
  assert.ok(camera.position.distanceTo(eye) > 0.5)
})
