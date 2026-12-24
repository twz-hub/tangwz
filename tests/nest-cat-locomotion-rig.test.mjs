import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'
import { applyCatMotion, applyCatLocomotion } from '../src/nest/cat-motion.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

function withRig(run) {
  const cat = buildCat()
  const resources = new TrackedResources()
  resources.track(cat.group)
  const room = {
    cat: cat.group, catHead: cat.head, catTail: cat.tail, catEyes: cat.eyes,
    catPaw: cat.paw, catEars: cat.ears, catRig: cat.rig,
  }
  try { run(room, cat.rig) } finally { resources.dispose() }
}
function sample(pose, gait = 1, poseBlend = 1) {
  return { position: { x: 0, y: 0, z: 0 }, yaw: 0, pose, gait, poseBlend, support: 'floor', supportY: 0, shadow: true }
}
function rigPose(room) {
  return [room.catHead, room.catRig.torso, ...room.catRig.forelegs, ...room.catRig.hindlegs]
    .flatMap((part) => [...part.position.toArray(), ...part.rotation.toArray(), ...part.scale.toArray()])
}

test('walking uses independent forelegs and diagonal hindlegs, not whole-root bobbing', () => {
  withRig((room, rig) => {
    assert.equal(rig.forelegs.length, 2)
    assert.equal(rig.hindlegs.length, 2)
    assert.equal(rig.forelegs[1], room.catPaw)
    applyCatMotion(room, 0, 0, false)
    applyCatLocomotion(room, sample('walk', Math.PI / 2))
    const left = rig.forelegs.map((leg) => leg.position.y)
    assert.ok(left[0] > left[1])
    assert.ok(rig.hindlegs[1].position.y > rig.hindlegs[0].position.y)
    assert.ok(rig.torso.scale.y < 1 && rig.torso.scale.z > 1)
    applyCatMotion(room, 0, 0, false)
    applyCatLocomotion(room, sample('walk', Math.PI * 1.5))
    assert.ok(rig.forelegs[1].position.y > rig.forelegs[0].position.y)
    assert.ok(rig.hindlegs[0].position.y > rig.hindlegs[1].position.y)
    assert.deepEqual(room.cat.position.toArray(), [0, 0, 0])
    assert.deepEqual(room.cat.scale.toArray(), [1, 1, 1])
  })
})

test('every locomotion pose resets channels and leaves root transforms/picking/baselines intact', () => {
  withRig((room, rig) => {
    room.cat.position.set(-0.3, 0.59, 0.06)
    room.cat.rotation.y = 0.6
    const rootPosition = room.cat.position.toArray()
    const rootRotation = room.cat.rotation.toArray()
    const baselines = [rig.torso, ...rig.forelegs, ...rig.hindlegs].map((part) => [...part.userData.basePosition])
    const poses = ['sit', 'walk', 'jump', 'lie', 'stretch', 'window-look']
    const expected = new Map()
    for (const pose of poses) {
      applyCatMotion(room, 0.8, 0.65, true)
      const scale = room.cat.scale.toArray()
      applyCatLocomotion(room, sample(pose))
      expected.set(pose, rigPose(room))
      assert.deepEqual(room.cat.position.toArray(), rootPosition)
      assert.deepEqual(room.cat.rotation.toArray(), rootRotation)
      assert.deepEqual(room.cat.scale.toArray(), scale)
    }
    for (let frame = 0; frame < 600; frame++) {
      const pose = poses[frame % poses.length]
      applyCatMotion(room, 0.8, 0.65, true)
      applyCatLocomotion(room, sample(pose))
      assert.deepEqual(rigPose(room), expected.get(pose), pose)
    }
    applyCatMotion(room, 0, 0, false)
    applyCatLocomotion(room, sample('sit'))
    assert.deepEqual([rig.torso, ...rig.forelegs, ...rig.hindlegs].map((part) => part.position.toArray()), baselines)
    assert.deepEqual([rig.torso, ...rig.forelegs, ...rig.hindlegs].map((part) => part.userData.basePosition), baselines)
    room.cat.traverse((part) => {
      assert.equal(part.userData.kind, 'cat')
      assert.equal(part.userData.dynamic, true)
      assert.equal(part.userData.interactive, true)
    })
  })
})

test('all authored rig pose vertices stay at or above support, including gait extremes', () => {
  withRig((room) => {
    for (const pose of ['sit', 'walk', 'jump', 'lie', 'stretch', 'window-look']) {
      for (const blend of [0, 0.25, 0.5, 0.75, 1]) {
        for (const gait of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
          applyCatMotion(room, 0, 0, false)
          applyCatLocomotion(room, sample(pose, gait, blend))
          const bounds = new THREE.Box3().setFromObject(room.cat)
          assert.ok(bounds.min.y >= -1e-6, `${pose}/${blend}/${gait} below support: ${bounds.min.y}`)
          assert.ok(bounds.max.y <= 0.71)
        }
      }
    }
  })
})

test('lying pose keeps both forelegs in front of the lowered head', () => {
  withRig((room, rig) => {
    for (const blend of [0, 0.25, 0.5, 0.75, 1]) {
      for (const gait of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        applyCatMotion(room, 0, 0, false)
        applyCatLocomotion(room, sample('lie', gait, blend))
        room.cat.updateMatrixWorld(true)
        const head = new THREE.Box3().setFromObject(room.catHead)
        for (const foreleg of rig.forelegs) {
          const leg = new THREE.Box3().setFromObject(foreleg)
          const overlap = Math.min(head.max.x, leg.max.x) - Math.max(head.min.x, leg.min.x) > 0
            && Math.min(head.max.y, leg.max.y) - Math.max(head.min.y, leg.min.y) > 0
            && Math.min(head.max.z, leg.max.z) - Math.max(head.min.z, leg.min.z) > 0
          assert.equal(overlap, false, `lie/${blend}/${gait} foreleg must not pass through head`)
        }
      }
    }
  })
})
