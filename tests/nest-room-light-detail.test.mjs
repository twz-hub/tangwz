import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleRoomAtmosphere } from '../src/nest/room-atmosphere.ts'
import { sampleRoomLightDetail } from '../src/nest/room-light-detail.ts'

const at = (hour, minute = 0) => new Date(2026, 11, 12, hour, minute)
const modes = ['auto', 'day', 'night']
const neutral = { windowScale: 1, contactOpacity: 1, warmth: 0 }
const bounds = { windowScale: [0.88, 1.08], contactOpacity: [0.9, 1.1], warmth: [0, 0.06] }

test('disabled room light detail is neutral in every mode, even without an atmosphere', () => {
  for (const mode of modes) {
    assert.deepEqual(sampleRoomLightDetail(sampleRoomAtmosphere(at(12)), false, mode), neutral)
    assert.deepEqual(sampleRoomLightDetail(undefined, false, mode), neutral)
  }
})

test('enabled detail stays finite and bounded throughout the daily room atmosphere cycle', () => {
  for (let minute = 0; minute < 24 * 60; minute++) {
    const atmosphere = sampleRoomAtmosphere(at(0, minute))
    const detail = sampleRoomLightDetail(atmosphere, true, 'auto')
    for (const [channel, [min, max]] of Object.entries(bounds)) {
      const value = detail[channel]
      assert.ok(Number.isFinite(value) && value >= min && value <= max, `${minute}: ${channel}=${value}`)
    }
  }
})

test('phase details blend with the supplied atmosphere and leave it unchanged', () => {
  const sample = (hour, minute) => sampleRoomLightDetail(sampleRoomAtmosphere(at(hour, minute)), true, 'auto')
  const [night, dawn, day, dusk] = [sample(23), sample(8), sample(12), sample(18)]
  assert.ok(day.windowScale < dawn.windowScale)
  assert.ok(night.contactOpacity > day.contactOpacity)
  assert.ok(dusk.warmth > day.warmth)
  const atmosphere = Object.freeze(sampleRoomAtmosphere(at(7, 30)))
  const snapshot = { ...atmosphere, keyColor: atmosphere.keyColor.clone(), fillColor: atmosphere.fillColor.clone(),
    ambientColor: atmosphere.ambientColor.clone(), patchColor: atmosphere.patchColor.clone() }
  const midpoint = sampleRoomLightDetail(atmosphere, true, 'auto')
  for (const channel of Object.keys(bounds)) {
    assert.ok(Math.abs(midpoint[channel] - (night[channel] + dawn[channel]) / 2) < 1e-12, channel)
  }
  assert.deepEqual(atmosphere, snapshot)
})

test('manual modes consume the already-selected atmosphere without overriding its phase', () => {
  for (const hour of [8, 12, 18, 23]) {
    const atmosphere = sampleRoomAtmosphere(at(hour))
    const auto = sampleRoomLightDetail(atmosphere, true, 'auto')
    assert.notDeepEqual(auto, neutral)
    for (const mode of ['day', 'night']) assert.deepEqual(sampleRoomLightDetail(atmosphere, true, mode), auto)
  }
})

test('a reusable result is overwritten on blended, steady, invalid and disabled samples', () => {
  const out = { ...neutral }
  for (const [atmosphere, enabled] of [
    [sampleRoomAtmosphere(at(7, 30)), true],
    [sampleRoomAtmosphere(at(12)), true],
    [null, true],
    [sampleRoomAtmosphere(at(23)), true],
    [sampleRoomAtmosphere(at(23)), false],
  ]) {
    assert.equal(sampleRoomLightDetail(atmosphere, enabled, 'auto', out), out)
    assert.deepEqual(out, sampleRoomLightDetail(atmosphere, enabled, 'auto'))
  }
})

test('invalid samples fall back safely and finite out-of-range weights use phase endpoints', () => {
  const atmosphere = sampleRoomAtmosphere(at(7, 30))
  const sample = (input) => sampleRoomLightDetail(input, true, 'auto')
  for (const input of [undefined, null, {}, { ...atmosphere, phaseFrom: 'constructor' },
    { ...atmosphere, phaseTo: 'invalid' },
    ...[NaN, Infinity, -Infinity, '0.5'].map((phaseMix) => ({ ...atmosphere, phaseMix })),
  ]) assert.deepEqual(sample(input), neutral)
  assert.deepEqual(sampleRoomLightDetail(atmosphere, true, 'invalid'), neutral)
  assert.deepEqual(sample({ ...atmosphere, phaseMix: -10 }), sample({ ...atmosphere, phaseMix: 0 }))
  assert.deepEqual(sample({ ...atmosphere, phaseMix: 10 }), sample({ ...atmosphere, phaseMix: 1 }))
  assert.deepEqual(sample(sampleRoomAtmosphere(new Date(NaN))), sample(sampleRoomAtmosphere(at(23))))
})
