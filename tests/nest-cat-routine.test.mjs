import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { CAT_ROUTINE_SCHEDULE, sampleCatRoutine, sampleCatAftercare, catPresentationWindowScale, sampleCatDailyBehavior } from '../src/nest/cat-routine.ts'
import { CatNavigationController } from '../src/nest/cat-navigation.ts'
import { applyCatLocomotion, applyCatMotion, applyCatRoutinePose } from '../src/nest/cat-motion.ts'
import { buildCat } from '../src/nest/build-cat.ts'
import { sampleRoomWeather } from '../src/nest/room-weather.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const active = { active: true }
const at = (hours, minutes = 0) => new Date(2026, 11, 12, hours, minutes)
const sleep = sampleCatRoutine(at(23))
const feed = sampleCatRoutine(at(7))
const wake = sampleCatRoutine(at(6))
const play = sampleCatRoutine(at(8))
const copy = (sample) => structuredClone(sample)

function seek(nav, pose) {
  for (let frame = 0; frame < 10000; frame++) {
    const sample = nav.update(1 / 60, active)
    if (sample.pose === pose && sample.poseBlend > 0.6) return copy(sample)
  }
  assert.fail(`route never reached ${pose}`)
}
function settle(nav, routine) {
  for (let frame = 0; frame < 2000; frame++) {
    const sample = nav.update(1 / 60, { ...active, routine })
    if (sample.routineActivity === routine.activity) return copy(sample)
  }
  assert.fail('routine did not reach a supported rest')
}

test('local routine has explicit sleep, wake, play and feeding boundaries', () => {
  for (const [h, m, expected] of [
    [0, 0, 'sleep'], [5, 59, 'sleep'], [6, 0, 'wake'], [6, 59, 'wake'],
    [7, 0, 'feed'], [7, 19, 'feed'], [7, 20, 'play'], [9, 59, 'play'],
    [10, 0, 'sleep'], [15, 59, 'sleep'], [16, 0, 'wake'], [17, 59, 'wake'],
    [18, 0, 'feed'], [18, 19, 'feed'], [18, 20, 'play'], [20, 59, 'play'],
    [21, 0, 'wake'], [21, 59, 'wake'], [22, 0, 'sleep'], [23, 59, 'sleep'],
  ]) assert.equal(sampleCatRoutine(at(h, m)).activity, expected, `${h}:${m}`)
  assert.equal(sleep.behavior, 'sleep')
  assert.equal(play.behavior, 'play')
  assert.equal(feed.hold, true)
  assert.equal(wake.hold, false)
})

test('the frozen display schedule covers every local minute exactly once with the same shared samples', () => {
  assert.equal(CAT_ROUTINE_SCHEDULE.length, 10)
  assert.ok(Object.isFrozen(CAT_ROUTINE_SCHEDULE))
  let boundary = 0
  const samples = new Map()
  for (const slot of CAT_ROUTINE_SCHEDULE) {
    assert.ok(Object.isFrozen(slot))
    assert.equal(slot.startMinute, boundary)
    assert.ok(slot.endMinute > slot.startMinute)
    assert.match(slot.timeLabel, /^\d{2}:\d{2}–\d{2}:\d{2}$/)
    assert.ok(slot.label)
    for (let minute = slot.startMinute; minute < slot.endMinute; minute++) {
      const sample = sampleCatRoutine(at(0, minute))
      assert.equal(sample.activity, slot.activity)
      if (!samples.has(slot.activity)) samples.set(slot.activity, sample)
      assert.equal(sample, samples.get(slot.activity), 'per-frame sampling reuses frozen results')
      assert.equal(sample.hold, ['sleep', 'feed'].includes(slot.activity))
    }
    boundary = slot.endMinute
  }
  assert.equal(boundary, 1440)
  assert.throws(() => { CAT_ROUTINE_SCHEDULE[0].activity = 'play' }, TypeError)
})

test('visit-local care aftertaste is allowlisted, delayed, bounded and stronger than scheduled cues', () => {
  assert.equal(sampleCatAftercare('cat', 0), null, 'the immediate reaction is handled by the scene')
  assert.deepEqual(sampleCatAftercare('cat', 2.4), { behavior: 'idle', mood: 'affectionate', cue: 'pet' })
  assert.deepEqual(sampleCatAftercare('feed', 3), { behavior: 'groom', mood: 'calm', cue: 'after-feed' })
  assert.deepEqual(sampleCatAftercare('wand', 4), { behavior: 'lookAround', mood: 'playful', cue: 'after-play' })
  assert.deepEqual(sampleCatAftercare('yarn', 4), sampleCatAftercare('wand', 4))
  for (const age of [-1, NaN, Infinity, 10]) assert.equal(sampleCatAftercare('cat', age), null)
  assert.equal(sampleCatAftercare('secret', 4), null)
  assert.ok(Object.isFrozen(sampleCatAftercare('feed', 3)))
})

test('bounded presentation light accents affect only the window factor', () => {
  assert.equal(catPresentationWindowScale('rest'), 0.76)
  assert.equal(catPresentationWindowScale('pet'), 0.9)
  assert.equal(catPresentationWindowScale('feed'), 0.94)
  assert.equal(catPresentationWindowScale('after-feed'), 0.88)
  assert.equal(catPresentationWindowScale('play'), 1.04)
  assert.equal(catPresentationWindowScale('after-play'), 1.1)
  assert.equal(catPresentationWindowScale('observe'), 1)
  assert.equal(catPresentationWindowScale(null), 1)
})

test('sampler uses supplied local hours, is deterministic and has no mutable output', () => {
  const date = at(8, 25)
  const before = date.getTime()
  assert.equal(sampleCatRoutine(date), play)
  assert.equal(sampleCatRoutine(at(8, 25)), play)
  assert.equal(date.getTime(), before)
  assert.ok(Object.isFrozen(play))
  assert.throws(() => { play.activity = 'sleep' }, TypeError)
  // A Date subclass deliberately disagrees with its UTC timestamp.
  class LocalMorning extends Date {
    getHours() { return 7 }
    getMinutes() { return 10 }
  }
  assert.equal(sampleCatRoutine(new LocalMorning(0)), feed)
  assert.equal(sampleCatRoutine(new Date(NaN)), wake)
})

test('daily behavior alternates absolute wake/play bouts and honors aftercare only in waking routines', () => {
  const date = at(6)
  const before = date.getTime()
  date.setSeconds(2)
  assert.equal(sampleCatDailyBehavior(date, wake, null, 10).behavior, 'lookAround')
  date.setSeconds(6)
  assert.equal(sampleCatDailyBehavior(date, wake, null, 10).behavior, 'groom')
  date.setSeconds(10)
  assert.equal(sampleCatDailyBehavior(date, wake, null, 10).behavior, 'idle')
  date.setSeconds(14)
  assert.equal(sampleCatDailyBehavior(date, wake, null, 10).behavior, 'stretch')
  date.setSeconds(2)
  assert.equal(sampleCatDailyBehavior(date, play, null, 10).behavior, 'play')
  date.setSeconds(6)
  assert.equal(sampleCatDailyBehavior(date, play, null, 10).behavior, 'lookAround')
  date.setSeconds(10)
  assert.equal(sampleCatDailyBehavior(date, play, null, 10).behavior, 'idle')
  date.setSeconds(14)
  assert.equal(sampleCatDailyBehavior(date, play, null, 10).behavior, 'groom')
  assert.ok(sampleCatDailyBehavior(date, wake, 'cat', 12).blend > 0)
  assert.equal(sampleCatDailyBehavior(date, feed, 'feed', 12).behavior, 'idle')
  assert.equal(sampleCatDailyBehavior(date, sleep, 'wand', 12).behavior, 'sleep')
  date.setTime(before)
  const reference = sampleCatDailyBehavior(date, wake, null, 1)
  assert.deepEqual(sampleCatDailyBehavior(date, wake, null, 100000), reference)
  assert.equal(date.getTime(), before, 'sampling must not mutate supplied local Date')
  for (let ms = 0; ms < 16000; ms += 25) {
    date.setTime(before + ms)
    const sample = sampleCatDailyBehavior(date, play, null, 0)
    assert.ok(Number.isFinite(sample.blend) && sample.blend >= 0 && sample.blend <= 0.75)
  }
})

test('offline calendar weather visibly selects different waking vignettes without changing the routine', () => {
  for (const [month, expected] of [
    [2, ['groom', 'idle', 'lookAround']], [5, ['idle', 'idle', 'stretch']],
    [8, ['lookAround', 'idle', 'play']], [11, ['idle', 'groom', 'stretch']],
  ]) {
    const date = new Date(2026, month, 15, 16, 0)
    const routine = sampleCatRoutine(date)
    assert.equal(routine.activity, 'wake')
    for (const [index, second] of [6, 10, 14].entries()) {
      date.setSeconds(second)
      const weather = sampleRoomWeather(date)
      Object.freeze(weather.cycle)
      Object.freeze(weather)
      const before = date.getTime()
      const sample = sampleCatDailyBehavior(date, routine, null, 18, weather)
      assert.equal(sample.behavior, expected[index])
      assert.ok(sample.blend > 0 && sample.blend <= 0.55, 'existing pose has a visible bounded blend')
      assert.deepEqual(sampleCatDailyBehavior(date, routine, null, 18, weather), sample)
      assert.equal(date.getTime(), before)
      assert.equal(sampleCatRoutine(date), routine)
    }
  }
})

test('weather cannot override care, sleep, feeding, night or missing-cycle fallback', () => {
  const date = new Date(2026, 11, 15, 16, 0, 6)
  const weather = sampleRoomWeather(date)
  for (const routine of [wake, play, sleep, feed]) {
    for (const [careKind, careAge] of [['cat', 12], ['feed', 12], ['yarn', 15]]) {
      assert.deepEqual(sampleCatDailyBehavior(date, routine, careKind, careAge, weather),
        sampleCatDailyBehavior(date, routine, careKind, careAge))
    }
  }
  for (const sample of [sampleRoomWeather(at(21)), { ...weather, cycle: undefined },
    { ...weather, cycle: { ...weather.cycle, daylight: NaN } }]) {
    assert.deepEqual(sampleCatDailyBehavior(date, wake, null, 18, sample),
      sampleCatDailyBehavior(date, wake, null, 18))
  }
  assert.deepEqual(sampleCatDailyBehavior(new Date(NaN), wake, null, 18, sampleRoomWeather(new Date(NaN))),
    sampleCatDailyBehavior(new Date(NaN), wake, null, 18))
})

test('sleep/feed wait for the authored jump and stride chains to reach supported rest', () => {
  for (const pose of ['jump', 'walk']) for (const routine of [sleep, feed]) {
    const nav = new CatNavigationController(42)
    const reference = new CatNavigationController(42)
    for (let frame = 0; frame < 10000; frame++) {
      reference.update(1 / 60, active)
      const sample = nav.update(1 / 60, active)
      if (sample.pose === pose && sample.poseBlend > 0.6) break
    }
    const before = copy(nav.getSample())
    const moving = nav.update(1 / 60, { ...active, routine })
    assert.equal(moving.routineActivity, undefined)
    assert.notDeepEqual(moving.position, before.position, 'routine boundary cannot freeze travel')
    assert.deepEqual(moving.position, reference.update(1 / 60, active).position)
    for (let frame = 0; frame < 2000; frame++) {
      const sample = nav.update(1 / 60, { ...active, routine })
      const expected = reference.update(1 / 60, active)
      assert.deepEqual(sample.position, expected.position, 'same validated route, no shortcut')
      assert.equal(sample.yaw, expected.yaw)
      if (sample.routineActivity) break
      assert.ok(frame < 1999)
    }
    const settled = copy(nav.getSample())
    assert.equal(settled.routineActivity, routine.activity)
    assert.notEqual(settled.support, 'air')
    assert.equal(settled.pose, routine.activity === 'sleep' ? 'lie' : 'sit')
    for (let frame = 0; frame < 100; frame++) {
      assert.deepEqual(nav.update(0.2, { ...active, routine }), settled)
    }
  }
})

test('routine change during airborne reverse turn finishes landing before sleeping', () => {
  const nav = new CatNavigationController(1)
  let turn
  for (let frame = 0; frame < 10000; frame++) {
    const sample = nav.update(1 / 60, active)
    if (sample.pose === 'jump' && sample.position.y === 1.03 && sample.position.z === 1.49 && sample.yaw > Math.PI * 2.1) {
      turn = copy(sample)
      break
    }
  }
  assert.ok(turn, 'reverse elevated turn exercised')
  const next = nav.update(0.1, { ...active, routine: sleep })
  assert.equal(next.support, 'air')
  assert.equal(next.routineActivity, undefined)
  assert.notEqual(next.yaw, turn.yaw)
  const settled = settle(nav, sleep)
  assert.equal(settled.support, 'sofa')
  assert.deepEqual(settled.position, { x: -0.56, y: 0.61, z: 1.49 })
})

test('feeding and sleeping hold current safe position; waking resumes rather than teleports', () => {
  const nav = new CatNavigationController(3)
  seek(nav, 'window-look')
  const before = copy(nav.getSample())
  const eating = settle(nav, feed)
  assert.deepEqual(eating.position, before.position)
  const sleeping = settle(nav, sleep)
  assert.deepEqual(sleeping.position, eating.position)
  assert.equal(sleeping.yaw, eating.yaw)
  const resumed = nav.update(1 / 60, { ...active, routine: wake })
  assert.equal(resumed.routineActivity, undefined)
  assert.deepEqual(resumed.position, sleeping.position)
  assert.equal(resumed.pose, 'window-look')
  let moved = false
  for (let frame = 0; frame < 2000; frame++) {
    nav.update(1 / 60, { ...active, routine: play })
    if (nav.getSample().position.x !== sleeping.position.x) moved = true
  }
  assert.ok(moved)
})

test('scene gates, reduced/low mode and furniture reactions preserve exact routine/transit samples', () => {
  for (const pose of ['jump', 'walk', 'sit']) {
    const nav = new CatNavigationController(1)
    seek(nav, pose)
    if (pose === 'sit') settle(nav, sleep)
    const before = copy(nav.getSample())
    for (const gate of [{ active: false }, { reducedMotion: true }, { lowPerformance: true }, { reaction: true }]) {
      for (let frame = 0; frame < 20; frame++) {
        assert.deepEqual(nav.update(0.2, { ...active, routine: feed, ...gate }), before)
      }
    }
    for (const dt of [0, -1, NaN, Infinity]) assert.deepEqual(nav.update(dt, { ...active, routine: sleep }), before)
  }
})

test('a clock change during a furniture reaction drops the held activity as soon as navigation resumes', () => {
  const nav = new CatNavigationController(1)
  const sleeping = settle(nav, sleep)
  assert.equal(sleeping.routineActivity, 'sleep')
  assert.deepEqual(nav.update(0.1, { ...active, routine: wake, reaction: true }), sleeping)
  const resumed = nav.update(0.1, { ...active, routine: wake, reaction: false })
  assert.equal(resumed.routineActivity, undefined)
  assert.equal(resumed.pose, 'sit')
  assert.deepEqual(resumed.position, sleeping.position)
  assert.equal(settle(nav, feed).routineActivity, 'feed')
})

test('routine head/eye overlay only applies to settled samples and never changes placement', () => {
  const group = () => new THREE.Group()
  const rig = { cat: group(), catHead: group(), catTail: group(), catPaw: group(), catEyes: [group(), group()], catEars: [group(), group()] }
  rig.catHead.userData.baseY = 0.5
  for (const ear of rig.catEars) ear.userData.baseRotationZ = 0
  const nav = new CatNavigationController(1)
  const settled = settle(nav, feed)
  for (const time of [0, 1, -5, NaN, Number.MAX_VALUE]) {
    applyCatMotion(rig, 0, 0, false)
    const scale = rig.cat.scale.clone()
    const rotation = rig.cat.rotation.toArray()
    const position = rig.cat.position.clone()
    applyCatRoutinePose(rig, feed, settled, time, true)
    assert.ok(Number.isFinite(rig.catHead.rotation.x))
    assert.ok(rig.catHead.rotation.x >= 0.125 && rig.catHead.rotation.x <= 0.175)
    assert.deepEqual(rig.cat.position, position)
    assert.deepEqual(rig.cat.scale, scale)
    assert.deepEqual(rig.cat.rotation.toArray(), rotation)
  }
  applyCatMotion(rig, 0, 0, false)
  applyCatRoutinePose(rig, feed, { ...settled, support: 'air' }, 0, true)
  assert.equal(rig.catHead.rotation.x, 0)
  applyCatRoutinePose(rig, sleep, settled, 0, true)
  assert.equal(rig.catEyes[0].scale.y, 1, 'different activity cannot leak a stale pose')
  const sleeping = settle(nav, sleep)
  applyCatRoutinePose(rig, sleep, sleeping, 0, false)
  assert.equal(rig.catEyes[0].scale.y, 0.06)
  rig.catEyes[0].scale.y = 0
  applyCatRoutinePose(rig, sleep, sleeping, 0, false)
  assert.equal(rig.catEyes[0].scale.y, 0, 'sleep cannot reopen a base-sampled blink')
  applyCatMotion(rig, 0, 0, false)
  assert.equal(rig.catEyes[0].scale.y, 1, 'base sampler clears sleep on waking')
})

test('sleep and feed rig bounds clear furniture at every supported route rest', async () => {
  const restore = installDomStub()
  const { buildRoom } = await import('../src/nest/build-room.ts')
  const room = buildRoom(buildCat)
  const resources = new TrackedResources()
  resources.track(room.group)
  const rig = room.catRig ?? {
    torso: room.cat.getObjectByName('nest-cat-torso'),
    forelegs: ['nest-cat-resting-paw', 'nest-cat-paw'].map((name) => room.cat.getObjectByName(name)),
    hindlegs: ['nest-cat-hindleg--1', 'nest-cat-hindleg-1'].map((name) => room.cat.getObjectByName(name)),
  }
  const moving = { ...room, catRig: rig }
  const obstacles = [], meshes = []
  room.group.updateMatrixWorld(true)
  room.group.traverse((object) => {
    if (!object.isMesh) return
    if (object.userData.kind === 'cat') meshes.push(object)
    else if (object.userData.kind === 'sofa' || object.userData.kind === 'bed' ||
      object.parent?.name === 'nest-coffee-table' ||
      (object.parent === room.group && object.position.y === 0.025)) obstacles.push(new THREE.Box3().setFromObject(object))
  })
  const local = new THREE.Vector3(), bounds = new THREE.Box3()
  try {
    for (const pose of ['sit', 'stretch', 'window-look', 'lie']) for (const routine of [sleep, feed]) {
      const nav = new CatNavigationController(1)
      seek(nav, pose)
      const sample = settle(nav, routine)
      local.set(sample.position.x, sample.position.y, sample.position.z)
      room.group.localToWorld(local)
      room.cat.parent.worldToLocal(local)
      room.cat.position.copy(local)
      room.cat.rotation.y = sample.yaw - room.sofa.rotation.y
      for (const t of [0, 0.4, 1, 2]) {
        applyCatMotion(moving, t, 0, true)
        applyCatLocomotion(moving, sample)
        applyCatRoutinePose(moving, routine, sample, t, true)
        room.group.updateMatrixWorld(true)
        for (const mesh of meshes) {
          bounds.setFromObject(mesh)
          assert.ok(bounds.min.y >= 0.011, `${routine.activity}/${pose}/${mesh.name} below floor`)
          assert.ok(sample.supportY <= bounds.min.y + 0.012, 'contact receiver below geometry')
          for (const obstacle of obstacles) {
            const overlap = ['x', 'y', 'z'].map((axis) => Math.min(bounds.max[axis], obstacle.max[axis]) - Math.max(bounds.min[axis], obstacle.min[axis]))
            assert.ok(!overlap.every((distance) => distance >= 0.001), `${routine.activity}/${pose}/${mesh.name} intersects furniture: ${overlap}`)
          }
        }
      }
    }
  } finally {
    resources.dispose()
    restore()
  }
})
