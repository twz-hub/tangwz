import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleRoomAtmosphere } from '../src/nest/room-atmosphere.ts'
import { ROOM_AMBIENCES, isRoomAmbienceId, sampleRoomAmbience } from '../src/nest/room-ambience.ts'

test('room ambience is a frozen finite allowlist with neutral outdoor fallback', () => {
  assert.deepEqual(ROOM_AMBIENCES.map(option => option.id), ['home','reading','cinema'])
  const home=sampleRoomAmbience('home')
  assert.deepEqual(home,{domesticScale:1,topScale:1,warmScale:1,topColor:0xfff2df,warmColor:0xffead0})
  for(const bad of [null,'__proto__','constructor',{},['reading']]) { assert.equal(isRoomAmbienceId(bad),false); assert.equal(sampleRoomAmbience(bad),home) }
  for(const option of ROOM_AMBIENCES) assert.equal(sampleRoomAmbience(option.id,false),home)
  assert.ok(sampleRoomAmbience('reading').warmScale>1)
  assert.ok(sampleRoomAmbience('cinema').topScale<sampleRoomAmbience('reading').topScale)
})

const at = (h, m = 0, s = 0, ms = 0) => new Date(2026, 11, 12, h, m, s, ms)
const colors = ['keyColor', 'fillColor', 'ambientColor', 'patchColor']
const scalars = [
  'hemiIntensity', 'keyIntensity', 'fillIntensity', 'topIntensity', 'warmIntensity',
  'hemiWindowIntensity', 'keyWindowIntensity', 'fillWindowIntensity', 'windowStrength', 'patchOpacity',
]
const values = (sample) => [...colors.flatMap((key) => sample[key].toArray()), ...scalars.map((key) => sample[key])]

test('room atmosphere selects adjacent local-time phases with smoothstep blending', () => {
  for (const [hour, from, to, mix] of [
    [0, 'night', 'night', 0], [6, 'night', 'night', 0],
    [7, 'night', 'dawn', 0], [7.5, 'night', 'dawn', 0.5],
    [8, 'dawn', 'day', 0], [9, 'dawn', 'day', 0.5],
    [10, 'day', 'day', 0], [15, 'day', 'day', 0],
    [16, 'day', 'dusk', 0], [17, 'day', 'dusk', 0.5],
    [18, 'dusk', 'night', 0], [18.5, 'dusk', 'night', 0.5],
    [19, 'night', 'night', 0], [23, 'night', 'night', 0],
  ]) {
    const sample = sampleRoomAtmosphere(at(Math.floor(hour), (hour % 1) * 60))
    assert.deepEqual([sample.phaseFrom, sample.phaseTo, sample.phaseMix], [from, to, mix])
  }
  assert.equal(sampleRoomAtmosphere(at(7, 15)).phaseMix, 0.15625)
})

test('light and color outputs are continuous across every phase boundary and midnight', () => {
  for (const hour of [0, 7, 8, 10, 16, 18, 19, 24]) {
    const boundary = at(hour)
    const before = values(sampleRoomAtmosphere(new Date(boundary.getTime() - 1)))
    const after = values(sampleRoomAtmosphere(new Date(boundary.getTime() + 1)))
    before.forEach((value, index) => assert.ok(Math.abs(value - after[index]) < 1e-7, `${hour}: channel ${index}`))
  }
})

test('sampler reuses the supplied object and all color instances without sharing target colors', () => {
  const out = sampleRoomAtmosphere(at(0))
  const refs = colors.map((key) => out[key])
  for (let minute = 0; minute < 24 * 60; minute++) {
    assert.equal(sampleRoomAtmosphere(at(0, minute), out), out)
    colors.forEach((key, index) => assert.equal(out[key], refs[index]))
    for (const value of values(out)) assert.ok(Number.isFinite(value) && value >= 0)
    assert.ok(out.phaseMix >= 0 && out.phaseMix <= 1)
  }
  const independent = sampleRoomAtmosphere(at(12))
  out.keyColor.setHex(0)
  assert.notEqual(independent.keyColor.getHex(), 0)
  assert.equal(sampleRoomAtmosphere(at(12)).keyColor.getHex(), independent.keyColor.getHex())
})

test('curtain formulas retain domestic illumination independently of window contribution', () => {
  const night = sampleRoomAtmosphere(at(22)), day = sampleRoomAtmosphere(at(12))
  for (const key of ['hemiIntensity', 'keyIntensity', 'fillIntensity', 'topIntensity', 'warmIntensity']) {
    assert.ok(day[key] > 0)
    assert.equal(day[key], night[key], key)
  }
  for (const key of ['hemiWindowIntensity', 'keyWindowIntensity', 'fillWindowIntensity']) {
    assert.ok(day[key] > night[key])
  }
  assert.equal(day.windowStrength, 1)
  assert.equal(night.windowStrength, 0)
})

test('sampling respects local clock fields including seconds and invalid-date fallback', () => {
  const mid = sampleRoomAtmosphere(at(7, 30))
  const later = sampleRoomAtmosphere(at(7, 30, 0, 1))
  assert.ok(later.phaseMix > mid.phaseMix)
  const invalid = sampleRoomAtmosphere(new Date(NaN))
  assert.deepEqual(values(invalid), values(sampleRoomAtmosphere(at(0))))
  assert.deepEqual([invalid.phaseFrom, invalid.phaseTo, invalid.phaseMix], ['night', 'night', 0])
})
