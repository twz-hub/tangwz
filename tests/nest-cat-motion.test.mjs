import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'

import { buildCat } from '../src/nest/build-cat.ts'
import { applyCatMotion, applyCatLocomotion, applyCatRoutinePose } from '../src/nest/cat-motion.ts'
import { CatNavigationController } from '../src/nest/cat-navigation.ts'
import { sampleCatRoutine } from '../src/nest/cat-routine.ts'
import { installDomStub } from './helpers/dom-stub.mjs'
import { TrackedResources } from '../src/nest/resource-manager.ts'

function withRig(run) {
  const model = buildCat()
  const resources = new TrackedResources()
  resources.track(model.group)
  const rig = {
    cat: model.group, catHead: model.head, catTail: model.tail,
    catEyes: model.eyes, catPaw: model.paw, catEars: model.ears, catRig: model.rig,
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

test('pet nuzzle dwells at its peak and the paw and ears follow rather than move in lockstep', () => {
  withRig((rig) => {
    const headPeak = Math.PI / 6
    applyCatMotion(rig, headPeak, 1, true)
    near(rig.catHead.position.y, rig.catHead.userData.baseY + 0.016, 'nuzzle height')
    near(rig.catHead.rotation.z, 0.235, 'nuzzle roll')
    const leadingPaw = rig.catPaw.rotation.x
    const leadingEar = rig.catEars[0].rotation.z
    applyCatMotion(rig, headPeak + 0.12, 1, true)
    near(rig.catPaw.rotation.x, -0.61, 'paw follows head by 120 ms')
    assert.ok(leadingPaw > rig.catPaw.rotation.x + 0.0003)
    applyCatMotion(rig, headPeak + 0.08, 1, true)
    near(rig.catEars[0].rotation.z, rig.catEars[0].userData.baseRotationZ - 0.035 + 0.045, 'left ear follows by 80 ms')
    assert.ok(rig.catEars[0].rotation.z > leadingEar + 0.00004, 'delayed peak remains distinct despite eased dwell')
    applyCatMotion(rig, headPeak + 0.12, 1, true)
    near(rig.catEars[1].rotation.z, rig.catEars[1].userData.baseRotationZ + 0.035 + 0.045, 'right ear follows by 120 ms')
    applyCatMotion(rig, headPeak + 0.1, 1, true)
    const normalizedNuzzle = (rig.catHead.rotation.z - 0.2) / 0.035
    assert.ok(normalizedNuzzle > 0.995, 'peak dwell is flatter than the old cosine (about 0.955)')
  })
})

test('pet tail follows at two sweeps per nuzzle without changing its horizontal pivot', () => {
  withRig((rig) => {
    const tailPeak = 0.16 + Math.PI / 12
    for (const time of [tailPeak, tailPeak + Math.PI / 3]) {
      applyCatMotion(rig, time, 1, true)
      near(rig.catTail.rotation.y, 0.23, 'tail peak follows by 160 ms')
      assert.equal(rig.catTail.rotation.x, 0)
      assert.equal(rig.catTail.rotation.z, 0)
    }
    applyCatMotion(rig, tailPeak + Math.PI / 6, 1, true)
    near(rig.catTail.rotation.y, -0.23, 'opposing sweep stays bounded')
  })
})

test('head, paw and squint ease into and out of the pet envelope without an endpoint snap', () => {
  withRig((rig) => {
    const sample = (attention) => {
      applyCatMotion(rig, 0.7, attention, true)
      return [rig.catHead.rotation.z, rig.catPaw.rotation.x, rig.catEyes[0].scale.y]
    }
    const rest = sample(0)
    const start = sample(0.001)
    const finish = sample(0.999)
    const full = sample(1)
    for (let channel = 0; channel < rest.length; channel++) {
      const range = Math.abs(full[channel] - rest[channel])
      assert.ok(Math.abs(start[channel] - rest[channel]) / range < 0.000004, 'soft entry')
      assert.ok(Math.abs(finish[channel] - full[channel]) / range < 0.000004, 'soft release')
    }
    applyCatMotion(rig, 0.7, 0.65, false)
    const frozen = pose(rig)
    applyCatMotion(rig, 123, 0.65, false)
    assert.deepEqual(pose(rig), frozen, 'easing adds no time dependence to static feedback')
  })
})

test('blink has a fast closure, a closed hold and a slower smooth reopening across the wrap', () => {
  withRig((rig) => {
    const openness = (time) => {
      applyCatMotion(rig, time, 0, true)
      return rig.catEyes[0].scale.y
    }
    near(openness(4.93), 0.5, 'half closed after 50 ms')
    near(openness(5.12), 0.5, 'half reopened after 80 ms')
    for (const time of [4.98, 5, 5.04, -0.2]) near(openness(time), 0, 'closed hold', 1e-12)
    for (const boundary of [4.88, 4.98, 5.04, 5.2, 0]) {
      const epsilon = 1e-5
      const center = openness(boundary)
      const before = (center - openness(boundary - epsilon)) / epsilon
      const after = (openness(boundary + epsilon) - center) / epsilon
      assert.ok(Math.abs(before) < 0.004 && Math.abs(after) < 0.004, `zero boundary velocity at ${boundary}`)
    }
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

const feedRoutine = sampleCatRoutine(new Date(2026, 11, 14, 7))
const sleepRoutine = sampleCatRoutine(new Date(2026, 11, 14, 23))
function settled(routine) {
  return new CatNavigationController(72).update(0.05, { active: true, routine })
}
function routineFrame(rig, routine, time, motion = true, baseMotion = motion) {
  applyCatMotion(rig, time, 0, baseMotion)
  const navigation = settled(routine)
  applyCatLocomotion(rig, navigation)
  applyCatRoutinePose(rig, routine, navigation, time, motion)
  return pose(rig)
}

test('settled feeding has two unequal nibbles, a lifted sniff and a genuine rest', () => {
  withRig(rig => {
    const sample = time => {
      routineFrame(rig, feedRoutine, time, true, false)
      return { pitch: rig.catHead.rotation.x, yaw: rig.catHead.rotation.y, y: rig.catHead.position.y }
    }
    const rest = sample(0)
    near(rest.pitch, 0.15, 'resting feeding pitch')
    const first = sample(0.48)
    const second = sample(1.2)
    near(first.pitch, 0.175, 'first nibble')
    near(second.pitch, 0.1675, 'softer second nibble')
    assert.ok(first.y < second.y && second.y < rest.y, 'two distinct downward nibbles')
    const sniff = sample(3)
    near(sniff.pitch, 0.13, 'sniff lifts out of nibbling')
    assert.ok(sniff.y > rest.y + 0.007 && sniff.yaw > 0.05)
    for (const time of [1.9, 4.2, 4.8]) assert.deepEqual(sample(time), rest, 'separated by rest')
  })
})

test('settled sleep tucks and relaxes its head slowly while quieting the awake tail', () => {
  withRig(rig => {
    routineFrame(rig, sleepRoutine, 0, true, false)
    const rest = { y: rig.catHead.position.y, pitch: rig.catHead.rotation.x }
    near(rest.pitch, 0.12 + 0.04, 'resting tuck preserves locomotion recline')
    routineFrame(rig, sleepRoutine, 4.5, true, false)
    near(rig.catHead.position.y, rest.y - 0.004, 'deeper tuck')
    near(rig.catHead.rotation.x, 0.12 + 0.065, 'slow nod preserves locomotion recline')
    for (const time of [1, 2, 7, 9]) {
      applyCatMotion(rig, time, 0, true)
      const awakeTail = rig.catTail.rotation.y
      applyCatRoutinePose(rig, sleepRoutine, settled(sleepRoutine), time, true)
      near(rig.catTail.rotation.y, awakeTail * 0.12, 'quiet horizontal tail')
      assert.ok(rig.catEyes.every(eye => eye.scale.y >= 0 && eye.scale.y <= 0.06))
    }
    routineFrame(rig, sleepRoutine, 8, true, false)
    assert.equal(rig.catHead.position.y, rest.y)
    assert.equal(rig.catHead.rotation.x, rest.pitch)
  })
})

test('routine overlays reject air, travel, stale activities and unsettled blends without touching a channel', () => {
  withRig(rig => {
    for (const routine of [feedRoutine, sleepRoutine]) {
      const navigation = settled(routine)
      const invalid = [
        { ...navigation, support: 'air' },
        ...['walk', 'jump', 'stretch', 'window-look', routine.activity === 'feed' ? 'lie' : 'sit']
          .map(pose => ({ ...navigation, pose })),
        ...[0, 0.5, 0.999, NaN, Infinity].map(poseBlend => ({ ...navigation, poseBlend })),
        { ...navigation, routineActivity: undefined },
        { ...navigation, routineActivity: routine.activity === 'feed' ? 'sleep' : 'feed' },
      ]
      for (const sample of invalid) {
        applyCatMotion(rig, 0.7, 0.65, true)
        const before = pose(rig)
        applyCatRoutinePose(rig, routine, sample, 3.1, true)
        assert.deepEqual(pose(rig), before)
      }
    }
    for (const hour of [6, 8]) {
      const routine = sampleCatRoutine(new Date(2026, 11, 14, hour))
      applyCatMotion(rig, 0.7, 0.65, true)
      const before = pose(rig)
      applyCatRoutinePose(rig, routine, { ...settled(feedRoutine), routineActivity: routine.activity }, 3.1, true)
      assert.deepEqual(pose(rig), before, 'wake/play acquire no idle extra')
    }
  })
})

test('routine frame replay is absolute, time-independent when static, and clears on waking or disabling', () => {
  withRig(rig => {
    const baseline = routineFrame(rig, feedRoutine, 0, false)
    for (const routine of [sleepRoutine, feedRoutine]) {
      const expected = routineFrame(rig, routine, 3.1)
      for (let frame = 0; frame < 120; frame++) {
        routineFrame(rig, frame % 2 ? sleepRoutine : feedRoutine, frame * 0.37)
        assert.deepEqual(routineFrame(rig, routine, 3.1), expected, 'no accumulated head/tail transforms')
      }
      const frozen = routineFrame(rig, routine, 0, false)
      for (const time of [-100, 4.5, 1e6, Number.MAX_VALUE, NaN, Infinity]) {
        routineFrame(rig, routine, 4.5)
        assert.deepEqual(routineFrame(rig, routine, time, false), frozen)
      }
    }
    assert.deepEqual(routineFrame(rig, feedRoutine, 0, false), baseline, 'switching from sleep clears tuck')
    applyCatMotion(rig, 0, 0, false)
    applyCatLocomotion(rig, { ...settled(feedRoutine), routineActivity: undefined, poseBlend: 0 })
    const disabled = pose(rig)
    for (const routine of [feedRoutine, sleepRoutine]) {
      routineFrame(rig, routine, 3.1)
      applyCatMotion(rig, 0, 0, false)
      applyCatLocomotion(rig, { ...settled(feedRoutine), routineActivity: undefined, poseBlend: 0 })
      assert.deepEqual(pose(rig), disabled, 'skipping the overlay leaves no stale channels')
    }
  })
})

test('new routine envelopes wrap continuously with zero boundary velocity and bounded extreme inputs', () => {
  withRig(rig => {
    for (const [routine, period, boundaries] of [
      [feedRoutine, 4.8, [0, 0.3, 0.462, 0.516, 0.84, 1.05, 1.188, 1.234, 1.51, 2.4, 2.775, 3.15, 3.9, 4.8]],
      [sleepRoutine, 11, [0, 3, 4.05, 4.65, 6, 11]],
    ]) {
      const sample = time => routineFrame(rig, routine, time, true, false)
      const expected = sample(3.1)
      for (const time of [3.1 - period, 3.1 + period * 10]) {
        sample(time).forEach((value, index) => near(value, expected[index], 'periodic absolute sample', 1e-12))
      }
      for (const boundary of boundaries) {
        const center = sample(boundary), before = sample(boundary - 1e-5), after = sample(boundary + 1e-5)
        center.forEach((value, index) => {
          assert.ok(Math.abs(value - before[index]) / 1e-5 < 0.0002, `smooth entry at ${boundary}`)
          assert.ok(Math.abs(after[index] - value) / 1e-5 < 0.0002, `smooth exit at ${boundary}`)
        })
      }
      const times = [NaN, Infinity, -Infinity, Number.MAX_VALUE, -Number.MAX_VALUE]
      for (let frame = 0; frame < 1100; frame++) times.push(frame * 0.01 - 1)
      for (const time of times) {
        const values = sample(time)
        assert.ok(values.every(Number.isFinite))
        assert.ok(routine.activity === 'sleep'
          ? rig.catHead.rotation.x >= 0.16 && rig.catHead.rotation.x <= 0.185
          : rig.catHead.rotation.x >= 0.13 && rig.catHead.rotation.x <= 0.175)
        assert.ok(Math.abs(rig.catHead.rotation.y) <= 0.07)
        assert.ok(Math.abs(rig.catHead.position.y - rig.catHead.userData.baseY) <= 0.19)
        assert.ok(rig.catEyes.every(eye => eye.scale.y >= 0 && eye.scale.y <= 0.8))
      }
    }
  })
})

test('routine diversity preserves root, support limbs, unowned channels, picking and immutable rig baselines', () => {
  withRig(rig => {
    rig.cat.position.set(-0.3, 0.59, 0.06)
    rig.cat.rotation.set(0.01, -0.7, 0.02)
    const root = [...rig.cat.position.toArray(), ...rig.cat.rotation.toArray(), ...rig.cat.scale.toArray()]
    const limbs = [rig.catRig.torso, ...rig.catRig.forelegs, ...rig.catRig.hindlegs]
    const baselines = limbs.map(part => [...part.userData.basePosition])
    const channels = [[rig.catHead.position, 'x'], [rig.catHead.position, 'z'],
      ...rig.catEyes.flatMap(eye => [[eye.scale, 'x'], [eye.scale, 'z']]),
      ...rig.catEars.map(ear => [ear.rotation, 'y'])]
    channels.forEach(([object, axis], index) => { object[axis] = index * 0.01 })
    const unowned = channels.map(([object, axis]) => object[axis])
    for (const routine of [sleepRoutine, feedRoutine]) {
      for (let frame = 0; frame < 111; frame++) {
        applyCatMotion(rig, 0, 0, false)
        applyCatLocomotion(rig, settled(routine))
        const limbPose = limbs.flatMap(part => [...part.position.toArray(), ...part.rotation.toArray(), ...part.scale.toArray()])
        const supportY = new THREE.Box3().setFromObject(rig.cat).min.y
        applyCatRoutinePose(rig, routine, settled(routine), frame / 10, true)
        assert.deepEqual(limbs.flatMap(part => [...part.position.toArray(), ...part.rotation.toArray(), ...part.scale.toArray()]), limbPose)
        assert.deepEqual([...rig.cat.position.toArray(), ...rig.cat.rotation.toArray(), ...rig.cat.scale.toArray()], root)
        assert.deepEqual(channels.map(([object, axis]) => object[axis]), unowned)
        assert.deepEqual(limbs.map(part => part.userData.basePosition), baselines)
        const bounds = new THREE.Box3().setFromObject(rig.cat)
        near(bounds.min.y, supportY, 'routine head variation does not alter supported geometry height', 1e-6)
      }
    }
    rig.cat.traverse(part => {
      assert.equal(part.userData.kind, 'cat')
      assert.equal(part.userData.dynamic, true)
      assert.equal(part.userData.interactive, true)
    })
  })
})

test('production frame lets pet/toy reactions override a settled sniff or tuck and static recovery never replays it', async t => {
  const restore = installDomStub()
  t.after(restore)
  const { EnhancedNestScene } = await import('../src/nest/enhanced-scene.ts')
  withRig(rig => {
    const navigation = new CatNavigationController(72)
    let date = new Date(2026, 11, 14, 7), mood = null, furniture = null, reduced = false
    const enhanced = Object.create(EnhancedNestScene.prototype)
    Object.assign(enhanced, {
      disposed: false, elapsed: 3, options: {}, config: { enhancedCatAnimation: true }, presetName: 'high',
      monitor: { update() {}, reset() {} }, catNavigation: navigation,
      catNavigationSample: navigation.getSample(), catNavigationPrevious: {},
      catReactionRemaining: 0, catTimer: 0, catBlend: 0,
      nest: {
        isReducedMotion: () => reduced, canAnimateCat: () => !reduced,
        getFrameDate: () => date, getRoom: () => ({ ...rig, group: rig.cat.parent }),
        invalidateCatShadow() {}, consumeCatInteractionMood() { const value = mood; mood = null; return value },
        consumeCatFurnitureInteraction() { const value = furniture; furniture = null; return value },
      }, updateDust() {}, updateMarkers() {},
    })
    const group = new THREE.Group()
    group.add(rig.cat)
    const frame = () => { applyCatMotion(rig, enhanced.elapsed, mood ? 1 : 0, !reduced); enhanced.update(0.05) }
    frame()
    assert.ok(rig.catHead.rotation.y > 0.05 && rig.catHead.rotation.x >= 0.125, 'settled sniff reaches production')
    furniture = 'yarn'
    frame()
    assert.equal(enhanced.getCatBehavior(), 'play')
    assert.equal(rig.catHead.rotation.y, 0)
    assert.equal(rig.catHead.rotation.x, 0)
    date = new Date(2026, 11, 14, 23)
    mood = 'affectionate'
    frame()
    assert.equal(enhanced.getCatBehavior(), 'stretch')
    assert.equal(rig.catHead.rotation.x, 0, 'pet reaction wins over sleep tuck')
    assert.ok(rig.catEyes.every(eye => eye.scale.y > 0.06), 'routine closure is skipped during reaction')
    reduced = true
    frame()
    const frozen = pose(rig)
    for (let i = 0; i < 10; i++) frame()
    assert.deepEqual(pose(rig), frozen)
    assert.equal(enhanced.catReactionRemaining, 0)
    reduced = false
    frame()
    assert.equal(enhanced.getCatBehavior(), 'sleep')
    assert.ok(rig.catHead.rotation.x >= 0.04, 'routine resumes without old interaction')
    enhanced.config.enhancedCatAnimation = false
    frame()
    assert.equal(rig.catHead.rotation.x, 0.12, 'disabled overlay clears tuck but keeps the supported lie pose')
    assert.equal(rig.catHead.rotation.y, 0)
  })
})
