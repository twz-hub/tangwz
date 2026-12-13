import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleCatSeasonalActivity } from '../src/nest/cat-seasonal-activity.ts'
import { applyCatMotion } from '../src/nest/cat-motion.ts'
import { buildCat } from '../src/nest/build-cat.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const localDate = (month, day = 15) => new Date(2026, month - 1, day, 12)

const MONTH_SEASONS = [
  'winter', 'winter', 'spring', 'spring', 'spring', 'summer',
  'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter',
]

const OFFSET_KEYS = ['headTilt', 'tailSway', 'earTilt']

// Start on an absolute two-minute boundary while retaining the local month.
const cycleDate = (month, seconds = 0) => {
  const timestamp = localDate(month).getTime()
  return new Date(Math.floor(timestamp / 120_000) * 120_000 + seconds * 1000)
}
const offsets = sample => OFFSET_KEYS.map(key => sample[key])
const near = (actual, expected, tolerance = 1e-12) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`)
}
const accent = (month, seconds) => {
  const rest = sampleCatSeasonalActivity(cycleDate(month))
  const sample = sampleCatSeasonalActivity(cycleDate(month, seconds))
  return Object.fromEntries(OFFSET_KEYS.map(key => [key, sample[key] - rest[key]]))
}

test('all twelve local months follow the room seasonal calendar', () => {
  for (const [index, expected] of MONTH_SEASONS.entries()) {
    assert.equal(sampleCatSeasonalActivity(localDate(index + 1)).season, expected, `month ${index + 1}`)
  }
})

test('each season starts at local midnight on its first day', () => {
  for (const [month, before, after] of [
    [3, 'winter', 'spring'],
    [6, 'spring', 'summer'],
    [9, 'summer', 'autumn'],
    [12, 'autumn', 'winter'],
  ]) {
    const boundary = new Date(2026, month - 1, 1)
    assert.equal(sampleCatSeasonalActivity(new Date(boundary.getTime() - 1)).season, before)
    assert.equal(sampleCatSeasonalActivity(boundary).season, after)
  }

  const january = new Date(2027, 0, 1)
  assert.equal(sampleCatSeasonalActivity(new Date(january.getTime() - 1)), sampleCatSeasonalActivity(january))

  // Make local and UTC months disagree even when the test runner uses UTC.
  class LocalJune extends Date {
    getMonth() { return 5 }
  }
  assert.equal(sampleCatSeasonalActivity(new LocalJune(0)).season, 'summer')
})

test('each season has distinct authored copy and finite, modest pose offsets', () => {
  const samples = [3, 6, 9, 12].map((month) => sampleCatSeasonalActivity(localDate(month)))
  assert.equal(new Set(samples.map(({ title }) => title)).size, 4)
  assert.equal(new Set(samples.map(({ description }) => description)).size, 4)
  for (const sample of samples) {
    assert.ok(sample.title.trim() && sample.description.trim())
    assert.ok(OFFSET_KEYS.some((key) => sample[key] !== 0), sample.season)
    for (const key of OFFSET_KEYS) {
      assert.ok(Number.isFinite(sample[key]) && Math.abs(sample[key]) <= 0.05, `${sample.season}.${key}`)
    }
  }
})

test('quiet gaps reuse frozen seasonal rests without mutating the supplied Date', () => {
  const date = cycleDate(4)
  const timestamp = date.getTime()
  const first = sampleCatSeasonalActivity(date)
  sampleCatSeasonalActivity(cycleDate(10, 7))
  assert.equal(sampleCatSeasonalActivity(new Date(timestamp)), first)
  assert.equal(sampleCatSeasonalActivity(cycleDate(5, 19)), first)
  assert.equal(date.getTime(), timestamp)
  assert.ok(Object.isFrozen(first))
  assert.throws(() => { first.headTilt = 1 }, TypeError)
})

test('every season has three visibly different gestures and a mirrored second minute', () => {
  for (const month of [3, 6, 9, 12]) {
    const rest = sampleCatSeasonalActivity(cycleDate(month))
    const listen = accent(month, 5)
    const peek = accent(month, 24.2)
    const survey = accent(month, 29)
    const relax = accent(month, 47)
    assert.ok(listen.headTilt > 0.035 && listen.earTilt > 0.035 && listen.tailSway < 0)
    assert.ok(peek.headTilt > 0.04 && peek.tailSway === 0, 'short head-first peek')
    assert.ok(survey.headTilt < -0.035 && survey.tailSway > 0.03, 'opposite sustained survey')
    assert.ok(relax.headTilt < -0.03 && relax.tailSway < -0.035 && relax.earTilt < -0.025)
    assert.equal(new Set([listen, peek, survey, relax].map(value => JSON.stringify(value))).size, 4)
    for (const seconds of [3.5, 5, 7, 24.2, 29, 43.5, 47, 49]) {
      const sample = sampleCatSeasonalActivity(cycleDate(month, seconds))
      const mirrored = sampleCatSeasonalActivity(cycleDate(month, seconds + 60))
      assert.equal(sample.title, rest.title, 'existing allowlisted seasonal copy stays stable')
      assert.equal(sample.description, rest.description)
      for (const key of OFFSET_KEYS) near(sample[key] - rest[key], rest[key] - mirrored[key])
    }
  }
})

test('ears, head and tail enter in authored order and dwell before releasing', () => {
  const earLead = accent(3, 3.5)
  assert.ok(earLead.earTilt > 0.03)
  assert.equal(earLead.headTilt, 0)
  assert.equal(earLead.tailSway, 0)
  const headFollow = accent(3, 4.4)
  assert.ok(headFollow.headTilt > 0.03)
  assert.equal(headFollow.tailSway, 0)
  const tailFollow = accent(3, 5.8)
  assert.ok(tailFollow.tailSway < -0.018)
  near(accent(3, 4.8).headTilt, accent(3, 6).headTilt)
  near(accent(3, 24).headTilt, accent(3, 24.5).headTilt)
  const tailLead = accent(3, 43.8)
  assert.ok(tailLead.tailSway < -0.01)
  assert.equal(tailLead.headTilt, 0)
  assert.equal(tailLead.earTilt, 0)
  assert.ok(Math.abs(accent(3, 50).headTilt) < Math.abs(accent(3, 48).headTilt), 'slow release')
})

test('all gesture ramps, slot boundaries and cycle wrap meet with zero endpoint velocity', () => {
  const knots = [0, 3, 3.6, 3.7, 4.5, 4.7, 5.5, 6, 6.4, 6.8, 8.2, 9,
    20, 23, 23.2, 23.9, 24.6, 24.7, 25.8, 26, 26.6, 26.9, 27.8, 27.9,
    29.1, 29.4, 30.9, 31.6, 40, 43, 44.4, 45, 46.4, 46.6, 47, 47.6, 47.8,
    49.4, 50, 50.8, 60]
  for (const minute of [0, 60]) {
    for (const knot of knots) {
      const time = knot + minute
      const before = offsets(sampleCatSeasonalActivity(cycleDate(3, time - 0.001)))
      const center = offsets(sampleCatSeasonalActivity(cycleDate(3, time)))
      const after = offsets(sampleCatSeasonalActivity(cycleDate(3, time + 0.001)))
      for (let channel = 0; channel < center.length; channel++) {
        const left = (center[channel] - before[channel]) / 0.001
        const right = (after[channel] - center[channel]) / 0.001
        assert.ok(Math.abs(left - right) < 0.001, `continuous velocity at ${time}, channel ${channel}`)
      }
    }
  }
  // All channels have returned to rest at every slot/cycle boundary, not just
  // matched positions on either side while moving at a nonzero speed.
  for (const time of [0, 3, 19, 20, 23, 39, 40, 43, 59, 60, 79, 80, 99, 100, 119, 120]) {
    assert.deepEqual(accent(3, time), { headTilt: 0, tailSway: 0, earTilt: 0 })
  }
})

test('absolute sampling is frame-rate/order independent and does not replay missed gestures', () => {
  const date = cycleDate(9, 29)
  const timestamp = date.getTime()
  const expected = sampleCatSeasonalActivity(date)
  for (let frame = 0; frame < 600; frame++) {
    sampleCatSeasonalActivity(cycleDate(3 + frame % 10, frame * 0.137))
    assert.deepEqual(sampleCatSeasonalActivity(date), expected)
  }
  assert.equal(date.getTime(), timestamp)
  assert.ok(Object.isFrozen(expected))
  assert.throws(() => { expected.tailSway = 4 }, TypeError)
  assert.deepEqual(sampleCatSeasonalActivity(cycleDate(9, 149)), expected, 'exact repeating absolute phase')
  assert.deepEqual(accent(9, 15), { headTilt: 0, tailSway: 0, earTilt: 0 }, 'resume into quiet gap')
})

test('dense samples stay finite within original bounds, retain shape and leave a majority quiet', () => {
  for (const month of [3, 6, 9, 12]) {
    const rest = sampleCatSeasonalActivity(cycleDate(month))
    let quiet = 0
    for (let frame = 0; frame < 7200; frame++) {
      const sample = sampleCatSeasonalActivity(cycleDate(month, frame / 60))
      assert.deepEqual(Object.keys(sample).sort(), Object.keys(rest).sort(), 'no new pose/state channels')
      assert.equal(sample.season, rest.season)
      if (sample === rest) quiet++
      for (const key of OFFSET_KEYS) assert.ok(Number.isFinite(sample[key]) && Math.abs(sample[key]) <= 0.05)
    }
    assert.ok(quiet > 3600, 'quiet intervals outlast active gestures')
  }
  for (const timestamp of [-8.64e15, -123456789, 0, 8.64e15]) {
    const sample = sampleCatSeasonalActivity(new Date(timestamp))
    assert.ok(offsets(sample).every(value => Number.isFinite(value) && Math.abs(value) <= 0.05))
  }
})

test('active accents on the real rig preserve placement/limbs/eyes and reset without accumulation', () => {
  const model = buildCat()
  const resources = new TrackedResources()
  resources.track(model.group)
  const rig = { cat: model.group, catHead: model.head, catTail: model.tail,
    catEyes: model.eyes, catEars: model.ears, catPaw: model.paw }
  const transforms = () => {
    const result = []
    model.group.traverse(node => result.push([node.uuid, ...node.position, ...node.rotation, ...node.scale]))
    return result
  }
  const unchanged = () => [
    ...rig.cat.position, ...rig.cat.rotation, ...rig.cat.scale,
    ...rig.catHead.position, rig.catHead.rotation.x, rig.catHead.rotation.y,
    ...rig.catTail.position, rig.catTail.rotation.x, rig.catTail.rotation.z,
    ...rig.catPaw.position, ...rig.catPaw.rotation,
    ...rig.catEyes.flatMap(eye => [...eye.scale]),
    ...rig.catEars.flatMap(ear => [ear.rotation.x, ear.rotation.y]),
  ]
  try {
    rig.cat.position.set(-0.3, 0.59, 0.06)
    rig.cat.rotation.y = -0.7
    applyCatMotion(rig, 0.8, 0, true)
    const base = unchanged()
    const applyAccent = seconds => {
      applyCatMotion(rig, 0.8, 0, true)
      const sample = sampleCatSeasonalActivity(cycleDate(9, seconds))
      // Same three additive channels as the production seasonal overlay. The
      // real scene eligibility/priority guards are covered in its integration suite.
      rig.catHead.rotation.z += sample.headTilt
      rig.catTail.rotation.y += sample.tailSway
      rig.catEars.forEach((ear, index) => { ear.rotation.z += index % 2 === 0 ? sample.earTilt : -sample.earTilt })
      assert.deepEqual(unchanged(), base)
      return transforms()
    }
    const times = [3.5, 5, 7, 24.2, 29, 43.8, 47, 50, 65, 89, 107]
    const expected = times.map(applyAccent)
    for (let frame = 0; frame < 120; frame++) {
      const index = frame % times.length
      assert.deepEqual(applyAccent(times[index]), expected[index])
    }
    applyCatMotion(rig, 0, 0, false)
    const rest = transforms()
    applyAccent(29)
    applyCatMotion(rig, 0, 0, false)
    assert.deepEqual(transforms(), rest, 'reduced motion clears every seasonal channel')
  } finally { resources.dispose() }
})

test('invalid dates share a frozen neutral pose, distinct from the winter accent', () => {
  const invalid = sampleCatSeasonalActivity(new Date(NaN))
  const winter = sampleCatSeasonalActivity(localDate(12))
  assert.equal(invalid, sampleCatSeasonalActivity(new Date(Infinity)))
  assert.equal(invalid.season, 'winter')
  assert.notEqual(invalid.title, winter.title)
  assert.ok(invalid.title.trim() && invalid.description.trim())
  assert.ok(Object.isFrozen(invalid))
  for (const key of OFFSET_KEYS) assert.equal(invalid[key], 0)
})
