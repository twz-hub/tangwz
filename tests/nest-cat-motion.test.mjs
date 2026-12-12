import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'

import { buildCat } from '../src/nest/build-cat.ts'
import { applyCatMotion } from '../src/nest/cat-motion.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

function withRig(run) {
  const model = buildCat()
  const resources = new TrackedResources()
  resources.track(model.group)
  const rig = {
    cat: model.group, catHead: model.head, catTail: model.tail,
    catEyes: model.eyes, catPaw: model.paw, catEars: model.ears,
  }
  try { run(rig) } finally { resources.dispose() }
}

function pose(rig) {
  return [
    ...rig.cat.scale.toArray(), rig.catHead.position.y,
    ...rig.catHead.rotation.toArray().slice(0, 3),
    ...rig.catTail.rotation.toArray().slice(0, 3),
    ...rig.catEyes.map((eye) => eye.scale.y),
    rig.catPaw.rotation.x, rig.catPaw.rotation.z,
    ...rig.catEars.flatMap((ear) => [ear.rotation.x, ear.rotation.z]),
  ].map((value) => value === 0 ? 0 : value)
}

function near(actual, expected, message, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected}`)
}

test('production sampler is deterministic and replaces all owned channels without accumulation', () => {
  withRig((rig) => {
    applyCatMotion(rig, 2.28, 0.8, true)
    const expected = pose(rig)
    for (let frame = 0; frame < 600; frame++) {
      applyCatMotion(rig, frame / 30, frame % 100 / 99, true)
      rig.cat.scale.set(2, 3, 4)
      rig.catHead.position.y = -10
      rig.catHead.rotation.set(8, 9, 10)
      rig.catTail.rotation.set(2, 3, 4)
      rig.catEyes.forEach((eye) => { eye.scale.y = 5 })
      rig.catPaw.rotation.x = rig.catPaw.rotation.z = 10
      rig.catEars.forEach((ear) => { ear.rotation.x = 8; ear.rotation.z = 10 })
      applyCatMotion(rig, 2.28, 0.8, true)
      assert.deepEqual(pose(rig), expected)
    }
  })
})

test('ending petting and disabling motion restores model baselines and open eyes', () => {
  withRig((rig) => {
    const baseline = pose(rig)
    const headY = rig.catHead.userData.baseY
    const ears = rig.catEars.map((ear) => ear.userData.baseRotationZ)
    applyCatMotion(rig, 6, 1, true)
    assert.notDeepEqual(pose(rig), baseline)
    applyCatMotion(rig, 123, 0, false)
    assert.deepEqual(pose(rig), baseline)
    assert.equal(rig.catHead.userData.baseY, headY)
    assert.deepEqual(rig.catEars.map((ear) => ear.userData.baseRotationZ), ears)
    applyCatMotion(rig, 0, 0, true)
    assert.deepEqual(pose(rig), baseline)
  })
})

test('idle breathing, tail sway and occasional ear twitches are independently visible', () => {
  withRig((rig) => {
    applyCatMotion(rig, 0, 0, true)
    const rest = pose(rig)
    applyCatMotion(rig, 0.6, 0, true)
    assert.ok(rig.cat.scale.y > 1.005)
    assert.ok(Math.abs(rig.catTail.rotation.y) > 0.04)
    for (const ear of rig.catEars) assert.equal(ear.rotation.z, ear.userData.baseRotationZ)
    applyCatMotion(rig, 2.28, 0, true)
    assert.ok(Math.abs(rig.catEars[0].rotation.z - rig.catEars[0].userData.baseRotationZ) > 0.06)
    assert.equal(rig.catEars[1].rotation.z, rig.catEars[1].userData.baseRotationZ)
    applyCatMotion(rig, 0, 0, true)
    assert.deepEqual(pose(rig), rest)
  })
})

test('blink closes fully, reopens, and still closes during an affectionate squint', () => {
  withRig((rig) => {
    for (const attention of [0, 0.65, 1]) {
      applyCatMotion(rig, 4.88, attention, true)
      const open = rig.catEyes[0].scale.y
      assert.ok(open > 0.3)
      applyCatMotion(rig, 5.04, attention, true)
      for (const eye of rig.catEyes) near(eye.scale.y, 0, 'full blink closure', 1e-12)
      applyCatMotion(rig, 5.2, attention, true)
      for (const eye of rig.catEyes) near(eye.scale.y, open, 'eyes reopen')
      applyCatMotion(rig, -0.16, attention, true)
      for (const eye of rig.catEyes) near(eye.scale.y, 0, 'negative time wraps safely', 1e-12)
    }
  })
})

test('pet envelope adds nuzzle, squint, paw lift, squish and a gentle release rebound', () => {
  withRig((rig) => {
    const headY = rig.catHead.userData.baseY
    applyCatMotion(rig, 0, 1, true)
    near(rig.cat.scale.y, 0.95, 'pet compression')
    assert.ok(rig.cat.scale.x > 1 && rig.cat.scale.z > 1)
    assert.ok(rig.catHead.position.y > headY)
    assert.ok(rig.catHead.rotation.z > 0.15)
    assert.ok(rig.catEyes.every((eye) => eye.scale.y < 0.4))
    assert.ok(rig.catPaw.rotation.x < -0.4)
    applyCatMotion(rig, 0.4, 1, true)
    const nuzzle = rig.catHead.rotation.z
    applyCatMotion(rig, 1.4, 1, true)
    assert.notEqual(rig.catHead.rotation.z, nuzzle)
    applyCatMotion(rig, 0, 0.3, true)
    assert.ok(rig.cat.scale.y > 1 && rig.cat.scale.y < 1.025, 'release has a bounded rebound')
    applyCatMotion(rig, 0, 0, true)
    assert.equal(rig.cat.scale.y, 1)
    assert.equal(rig.catHead.position.y, headY)
  })
})

test('pet tail is faster and broader, and pet ears flick beyond their static pose', () => {
  withRig((rig) => {
    const changes = (attention) => {
      let crossings = 0
      let max = 0
      let previous = 0
      const ears = []
      for (let frame = 0; frame <= 600; frame++) {
        applyCatMotion(rig, frame / 100, attention, true)
        const yaw = rig.catTail.rotation.y
        if (yaw * previous < 0) crossings++
        if (yaw !== 0) previous = yaw
        max = Math.max(max, Math.abs(yaw))
        ears.push(rig.catEars[0].rotation.z)
      }
      return { crossings, max, earRange: Math.max(...ears) - Math.min(...ears) }
    }
    const idle = changes(0)
    const pet = changes(1)
    assert.ok(pet.crossings > idle.crossings * 2)
    assert.ok(pet.max > idle.max * 2)
    assert.ok(pet.earRange > 0.08)
  })
})

test('reduced-motion idle and active poses are time-independent and reset a moving frame', () => {
  withRig((rig) => {
    for (const attention of [0, 0.65, 1]) {
      applyCatMotion(rig, 2, attention, false)
      const expected = pose(rig)
      for (const time of [-100, 0, 0.7, 5.04, 1000, Number.MAX_VALUE, NaN, Infinity]) {
        applyCatMotion(rig, 2.28, 1, true)
        // Simulate enhanced look-around/groom channels from the prior frame.
        rig.catHead.rotation.x = 0.4
        rig.catHead.rotation.y = -0.3
        rig.catEars.forEach((ear) => { ear.rotation.x = -0.5 })
        applyCatMotion(rig, time, attention, false)
        assert.deepEqual(pose(rig), expected)
      }
      if (attention > 0) assert.ok(rig.catEyes.every((eye) => eye.scale.y < 1 && eye.scale.y > 0))
      assert.equal(rig.catTail.rotation.y, 0)
      assert.equal(rig.catPaw.rotation.z, 0)
    }
  })
})

test('all sampled outputs stay finite and bounded, including invalid/extreme inputs', () => {
  withRig((rig) => {
    const headY = rig.catHead.userData.baseY
    const times = [NaN, Infinity, -Infinity, Number.MAX_VALUE, -Number.MAX_VALUE]
    for (let frame = 0; frame < 1000; frame++) times.push(frame * 0.017 - 2)
    for (const motion of [true, false]) {
      for (const attention of [-100, 0, 0.3, 0.65, 1, 100, NaN, Infinity]) {
        for (const time of times) {
          applyCatMotion(rig, time, attention, motion)
          assert.ok(pose(rig).every(Number.isFinite))
          assert.ok(rig.cat.scale.y >= 0.94 && rig.cat.scale.y <= 1.04)
          assert.ok(rig.cat.scale.x >= 0.98 && rig.cat.scale.x <= 1.03)
          assert.equal(rig.cat.scale.x, rig.cat.scale.z)
          assert.ok(rig.catHead.position.y >= headY && rig.catHead.position.y <= headY + 0.017)
          assert.ok(Math.abs(rig.catHead.rotation.z) <= 0.235)
          assert.ok(Math.abs(rig.catTail.rotation.y) <= 0.23)
          assert.ok(rig.catEyes.every((eye) => eye.scale.y >= 0 && eye.scale.y <= 1))
          assert.ok(rig.catPaw.rotation.x >= -0.61 && rig.catPaw.rotation.x <= 0)
          assert.ok(Math.abs(rig.catPaw.rotation.z) <= 0.055)
          for (const ear of rig.catEars) {
            assert.ok(Math.abs(ear.rotation.z - ear.userData.baseRotationZ) <= 0.151)
          }
        }
      }
    }
    applyCatMotion(rig, 0.8, -100, true)
    const zero = pose(rig)
    applyCatMotion(rig, 0.8, 0, true)
    assert.deepEqual(pose(rig), zero)
    applyCatMotion(rig, 0.8, 100, true)
    const one = pose(rig)
    applyCatMotion(rig, 0.8, 1, true)
    assert.deepEqual(pose(rig), one)
  })
})

test('sampling leaves unowned local channels unchanged in moving and static modes', () => {
  withRig((rig) => {
    const channels = [
      [rig.catHead.position, 'x'], [rig.catHead.position, 'z'],
      [rig.catTail.position, 'x'], [rig.catTail.position, 'y'], [rig.catTail.position, 'z'],
      [rig.catPaw.rotation, 'y'],
      ...rig.catEyes.flatMap((eye) => [[eye.scale, 'x'], [eye.scale, 'z']]),
      ...rig.catEars.map((ear) => [ear.rotation, 'y']),
    ]
    channels.forEach(([object, axis], index) => { object[axis] = 0.1 + index * 0.03 })
    const expected = channels.map(([object, axis]) => object[axis])
    for (const motion of [true, false, true]) {
      for (const attention of [0, 0.5, 1]) {
        applyCatMotion(rig, 5.04, attention, motion)
        assert.deepEqual(channels.map(([object, axis]) => object[axis]), expected)
      }
    }
  })
})

test('actual geometry stays on the floor, tail stays horizontal and placement/orientation are untouched', () => {
  withRig((rig) => {
    rig.cat.position.set(-0.3, 0.59, 0.06)
    rig.cat.rotation.y = -0.7
    const position = rig.cat.position.toArray()
    const rotation = rig.cat.rotation.toArray()
    const headXZ = [rig.catHead.position.x, rig.catHead.position.z]
    const tailY = rig.catTail.getObjectByName('Maimai_TailTip').getWorldPosition(new THREE.Vector3()).y
    for (const motion of [true, false]) {
      for (const attention of [0, 0.3, 0.65, 1]) {
        for (let frame = 0; frame < 30; frame++) {
          rig.catTail.rotation.z = 0.9
          rig.catTail.rotation.x = -0.4
          applyCatMotion(rig, frame * 0.23, attention, motion)
          assert.deepEqual(rig.cat.position.toArray(), position)
          assert.deepEqual(rig.cat.rotation.toArray(), rotation)
          assert.deepEqual([rig.catHead.position.x, rig.catHead.position.z], headXZ)
          assert.equal(rig.catTail.rotation.x, 0)
          assert.equal(rig.catTail.rotation.z, 0)
          const bounds = new THREE.Box3().setFromObject(rig.cat)
          near(bounds.min.y, position[1], 'floor contact', 1e-6)
          const tipY = rig.catTail.getObjectByName('Maimai_TailTip').getWorldPosition(new THREE.Vector3()).y
          near(tipY, position[1] + (tailY - position[1]) * rig.cat.scale.y, 'tail yaw preserves height')
        }
      }
    }
  })
})
