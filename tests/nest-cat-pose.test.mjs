import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { buildCat } = await import('../src/nest/build-cat.ts')
const { buildRoom } = await import('../src/nest/build-room.ts')
const { applyCatPose, catBehaviorForMood } = await import('../src/nest/enhanced-scene.ts')
const { applyCatMotion } = await import('../src/nest/cat-motion.ts')
const { TrackedResources } = await import('../src/nest/resource-manager.ts')
process.on('exit', restore)

/** 造一个可独立操作姿态的房间，避免每个用例都建整间屋。 */
function makeRoom() {
  const room = buildRoom(buildCat)
  return room
}

test('each interaction mood produces a different cat pose', () => {
  const moods = ['calm', 'curious', 'affectionate', 'playful']
  const poses = moods.map((mood) => {
    const room = makeRoom()
    applyCatPose(room, catBehaviorForMood(mood), 0.5, 0.8)
    return [
      room.catHead.rotation.x,
      room.catHead.rotation.y,
      room.catHead.position.y,
      room.catEars[0].rotation.x,
      room.catPaw.rotation.x,
      room.catTail.rotation.y,
      room.cat.scale.y,
    ]
  })
  assert.equal(new Set(poses.map((pose) => pose.join(','))).size, poses.length)
  assert.notDeepEqual(poses[0], poses[1])
  assert.notDeepEqual(poses[1], poses[2])
  assert.notDeepEqual(poses[2], poses[3])
})

test('lookAround turns the head on both axes', () => {
  const room = makeRoom()
  applyCatPose(room, 'lookAround', 1, 1.2)
  assert.ok(Math.abs(room.catHead.rotation.y) > 0.01, 'head should turn on y')
  assert.ok(Math.abs(room.catHead.rotation.x) > 0.001, 'head should tilt on x')
})

test('switching from lookAround to sleep straightens the head', () => {
  // 回归：从 lookAround 切到 sleep 时，头必须归零，
  // 否则在没有重新采样基础姿态的直接行为切换中会残留歪头。
  const room = makeRoom()
  applyCatPose(room, 'lookAround', 1, 1.2)
  assert.ok(Math.abs(room.catHead.rotation.y) > 0.01, 'precondition: head is turned')

  applyCatPose(room, 'sleep', 1, 2.4)
  assert.equal(room.catHead.rotation.y, 0)
  assert.equal(room.catHead.rotation.x, 0)
})

test('switching from lookAround to sleep also releases the ears', () => {
  const room = makeRoom()
  applyCatPose(room, 'groom', 1, 0.5)
  assert.ok(room.catEars[0].rotation.x < -0.05, 'precondition: ears are pinned down')

  applyCatPose(room, 'sleep', 1, 1)
  for (const ear of room.catEars) assert.equal(ear.rotation.x, 0)
})

test('switching from groom to play clears the grooming pose', () => {
  const room = makeRoom()
  applyCatPose(room, 'groom', 1, 0.5)
  applyCatPose(room, 'play', 1, 1)
  assert.equal(room.catHead.rotation.x, 0)
  for (const ear of room.catEars) assert.equal(ear.rotation.x, 0)
})

test('every behaviour that does not move the head resets the leftover pose', () => {
  // lookAround 和 groom 都会主动转头/歪头，其余行为必须把残留归零。
  const behaviours = ['stretch', 'sleep', 'play', 'idle']
  for (const behaviour of behaviours) {
    const room = makeRoom()
    // 先摆一个明显的歪头姿态
    room.catHead.rotation.x = 0.42
    room.catHead.rotation.y = -0.37
    applyCatPose(room, behaviour, 1, 0.9)
    assert.equal(Math.abs(room.catHead.rotation.x), 0, `${behaviour} should reset head tilt`)
    assert.equal(Math.abs(room.catHead.rotation.y), 0, `${behaviour} should reset head turn`)
  }
})

test('groom tilts the head but resets the axis it does not use', () => {
  // 舔毛时会左右转头，但不该同时留着上一个行为留下的歪头角度。
  const room = makeRoom()
  room.catHead.rotation.x = 0.42
  applyCatPose(room, 'groom', 1, 1.0)
  assert.equal(room.catHead.rotation.x, 0)
  assert.ok(Math.abs(room.catHead.rotation.y) > 0.01, 'groom should turn the head')
})

test('sleep closes the eyes without forcing them fully open otherwise', () => {
  const room = makeRoom()
  room.catEyes.forEach((eye) => { eye.scale.y = 1 })
  applyCatPose(room, 'sleep', 1, 1)
  for (const eye of room.catEyes) {
    assert.ok(eye.scale.y <= 0.1, `eye should be nearly closed, got ${eye.scale.y}`)
  }
})

test('a behaviour never forces the eyes open, so blinking keeps working', () => {
  // 回归：曾经有个 eyesOpen() 会把 eye.scale.y 强制设为 1，
  // 那样主循环负责的眨眼就永远不会生效了。
  const behaviours = ['groom', 'stretch', 'lookAround', 'play', 'idle']
  for (const behaviour of behaviours) {
    const room = makeRoom()
    room.catEyes.forEach((eye) => { eye.scale.y = 0.3 })
    applyCatPose(room, behaviour, 1, 0.5)
    for (const eye of room.catEyes) {
      assert.ok(
        Math.abs(eye.scale.y - 0.3) < 1e-6,
        `${behaviour} must not overwrite the eye scale, got ${eye.scale.y}`,
      )
    }
  }
})

test('idle clears a pose left over from any previous behaviour', () => {
  const room = makeRoom()
  applyCatPose(room, 'lookAround', 1, 1.1)
  applyCatPose(room, 'groom', 1, 2)
  applyCatPose(room, 'idle', 1, 3)
  assert.equal(room.catHead.rotation.y, 0)
  assert.equal(room.catHead.rotation.x, 0)
  for (const ear of room.catEars) assert.equal(ear.rotation.x, 0)
})

function withMotionRig(run) {
  const model = buildCat()
  const resources = new TrackedResources()
  resources.track(model.group)
  const rig = {
    cat: model.group, catHead: model.head, catTail: model.tail,
    catEyes: model.eyes, catPaw: model.paw, catEars: model.ears,
  }
  try { run(rig) } finally { resources.dispose() }
}

function motionPose(rig) {
  return [
    ...rig.cat.scale.toArray(), rig.catHead.position.y,
    ...rig.catHead.rotation.toArray().slice(0, 3),
    ...rig.catTail.rotation.toArray().slice(0, 3),
    ...rig.catEyes.map((eye) => eye.scale.y),
    rig.catPaw.rotation.x, rig.catPaw.rotation.z,
    ...rig.catEars.flatMap((ear) => [ear.rotation.x, ear.rotation.y, ear.rotation.z]),
  ]
}

test('every enhanced behavior transition matches a fresh base sample without accumulating', () => {
  withMotionRig((rig) => {
    const behaviors = ['idle', 'groom', 'stretch', 'lookAround', 'sleep', 'play']
    const sample = (behavior) => {
      applyCatMotion(rig, 0.8, 0.65, true)
      applyCatPose(rig, behavior, 0.5, 0.8)
      return motionPose(rig)
    }
    const expected = new Map(behaviors.map((behavior) => [behavior, sample(behavior)]))
    for (const previous of behaviors) {
      for (const next of behaviors) {
        sample(previous)
        assert.deepEqual(sample(next), expected.get(next), `${previous} -> ${next}`)
      }
    }
    for (let frame = 0; frame < 600; frame++) {
      const behavior = behaviors[frame % behaviors.length]
      assert.deepEqual(sample(behavior), expected.get(behavior))
    }
    applyCatMotion(rig, 0, 0, false)
    const rest = motionPose(rig)
    for (const behavior of behaviors) {
      sample(behavior)
      applyCatMotion(rig, 5.04, 0, false)
      assert.deepEqual(motionPose(rig), rest, `${behavior} releases to static rest`)
    }
  })
})

test('sleep narrows sampled eyes without reopening a full blink', () => {
  withMotionRig((rig) => {
    for (const attention of [0, 0.65, 1]) {
      for (const time of [0.8, 5.04]) {
        applyCatMotion(rig, time, attention, true)
        const sampled = rig.catEyes.map((eye) => eye.scale.y)
        applyCatPose(rig, 'sleep', 1, time)
        rig.catEyes.forEach((eye, index) => {
          assert.ok(eye.scale.y <= sampled[index], 'sleep never opens the sampled eye')
          assert.ok(Math.abs(eye.scale.y - sampled[index] * 0.05) < 1e-12)
        })
      }
    }
  })
})

test('the head turn never grows without bound over many frames', () => {
  // 回归：增强层的转头使用赋值；即使直接重复应用也不会逐帧累积。
  const room = makeRoom()
  let max = 0
  for (let i = 0; i < 600; i++) {
    applyCatPose(room, 'lookAround', 1, i * 0.05)
    max = Math.max(max, Math.abs(room.catHead.rotation.y))
  }
  assert.ok(max < 1, `head turn should stay bounded, got ${max}`)
})
