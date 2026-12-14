import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleRoomAtmosphere } from '../src/nest/room-atmosphere.ts'
import {
  ROOM_WEATHER_LABEL, sampleRoomWeatherCycle, sampleRoomWeather,
  createRoomWeather, updateRoomWeather,
} from '../src/nest/room-weather.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const at = (hour, minute = 0, second = 0, millisecond = 0, month = 3) =>
  new Date(2026, month - 1, 15, hour, minute, second, millisecond)
const dispose = (weather) => {
  const resources = new TrackedResources()
  resources.track(weather.group)
  resources.dispose()
}
const numeric = (cycle) => [cycle.daylight, cycle.cloudCover, cycle.precipitation, cycle.wind]
const pose = (weather) => [...weather.precipitation.geometry.getAttribute('position').array]

test('weather clock exact phase boundaries agree with existing room lighting, including 07/19 semantics', () => {
  for (const [hour, from, to, mix, daylight] of [
    [0, 'night', 'night', 0, 0], [7, 'night', 'dawn', 0, 0],
    [7.5, 'night', 'dawn', 0.5, 0.325], [8, 'dawn', 'day', 0, 0.65],
    [9, 'dawn', 'day', 0.5, 0.825], [10, 'day', 'day', 0, 1],
    [16, 'day', 'dusk', 0, 1], [17, 'day', 'dusk', 0.5, 0.725],
    [18, 'dusk', 'night', 0, 0.45], [18.5, 'dusk', 'night', 0.5, 0.225],
    [19, 'night', 'night', 0, 0], [23, 'night', 'night', 0, 0],
  ]) {
    const date = at(Math.floor(hour), (hour % 1) * 60)
    const cycle = sampleRoomWeatherCycle(date)
    assert.deepEqual([cycle.phaseFrom, cycle.phaseTo, cycle.phaseMix, cycle.daylight], [from, to, mix, daylight])
  }
  const date = at(0), out = sampleRoomWeatherCycle(date), atmosphere = sampleRoomAtmosphere(date)
  for (let second = 0; second < 86400; second += 29) {
    date.setHours(0, 0, second, 123)
    sampleRoomWeatherCycle(date, out)
    sampleRoomAtmosphere(date, atmosphere)
    assert.equal(out.phaseFrom, atmosphere.phaseFrom)
    assert.equal(out.phaseTo, atmosphere.phaseTo)
    assert.equal(out.phaseMix, atmosphere.phaseMix)
    assert.equal(out.daylight, atmosphere.windowStrength)
    for (const value of numeric(out)) assert.ok(Number.isFinite(value) && value >= 0 && value <= 1)
  }
})

test('cycle weights are continuous at every phase boundary and midnight, with zero daylight edge slopes', () => {
  for (const hour of [0, 7, 8, 10, 16, 18, 19, 24]) {
    const center = at(hour)
    const before = numeric(sampleRoomWeatherCycle(new Date(center.getTime() - 1)))
    const after = numeric(sampleRoomWeatherCycle(new Date(center.getTime() + 1)))
    before.forEach((value, i) => assert.ok(Math.abs(value - after[i]) < 0.000001, `${hour}: ${i}`))
    const light = sampleRoomWeatherCycle(center).daylight
    for (const offset of [-1, 1]) {
      const edge = sampleRoomWeatherCycle(new Date(center.getTime() + offset)).daylight
      assert.ok(Math.abs(edge - light) < 1e-10)
    }
  }
  assert.equal(sampleRoomWeatherCycle(at(7, 15)).phaseMix, 0.15625)
  assert.deepEqual(sampleRoomWeatherCycle(at(24)), sampleRoomWeatherCycle(at(0)))
})

test('local clock is deterministic and offline, invalid dates have finite quiet-night fallback', () => {
  const localOnly = { getHours: () => 18, getMinutes: () => 30, getSeconds: () => 0, getMilliseconds: () => 0 }
  assert.deepEqual(sampleRoomWeatherCycle(localOnly), sampleRoomWeatherCycle(at(18, 30)))
  assert.deepEqual(sampleRoomWeatherCycle(new Date(NaN)), sampleRoomWeatherCycle(at(0)))
  assert.deepEqual(sampleRoomWeatherCycle({ getMonth: () => 5 }), sampleRoomWeatherCycle(at(0)))
  const date = at(12), original = date.getTime(), out = sampleRoomWeather(date)
  const cycle = out.cycle
  for (const hour of [0, 8, 12, 18, 23]) {
    assert.equal(sampleRoomWeather(at(hour), out), out)
    assert.equal(out.cycle, cycle)
    assert.equal(out.kind, 'rain', 'clock detail never invents another seasonal forecast')
    assert.equal(out.label, ROOM_WEATHER_LABEL)
  }
  assert.equal(date.getTime(), original)
  assert.notEqual(sampleRoomWeather(date).cycle, cycle)
})

test('day/night material interpolation is continuous across former 0.5 threshold without geometry uploads', () => {
  const weather = createRoomWeather(), sample = sampleRoomWeather(at(12))
  const attribute = weather.precipitation.geometry.getAttribute('position')
  updateRoomWeather(weather, sample, 7, true, 0.5 - 1e-6)
  const color = weather.clouds.material.color.clone(), opacity = weather.clouds.material.opacity
  const version = attribute.version, positions = pose(weather)
  updateRoomWeather(weather, sample, 7, true, 0.5 + 1e-6)
  assert.ok(weather.clouds.material.color.toArray().every((v, i) => Math.abs(v - color.toArray()[i]) < 0.00001))
  assert.ok(Math.abs(weather.clouds.material.opacity - opacity) < 0.00001)
  assert.equal(attribute.version, version)
  assert.deepEqual(pose(weather), positions)
  updateRoomWeather(weather, sample, 7, true, 0)
  const night = weather.clouds.material.color.clone()
  updateRoomWeather(weather, sample, 7, true, 1)
  assert.ok(!weather.clouds.material.color.equals(night))
  dispose(weather)
})

test('explicit manual illumination overrides real-clock light only, leaving weather cycle and supplied Date untouched', () => {
  const weather = createRoomWeather(), date = at(23), time = date.getTime()
  const sample = sampleRoomWeather(date), cycle = { ...sample.cycle }
  updateRoomWeather(weather, sample, 3, true, 1)
  assert.equal(weather.daylight, 1)
  const positions = pose(weather), version = weather.precipitation.geometry.getAttribute('position').version
  updateRoomWeather(weather, sample, 3, true, 0)
  assert.equal(weather.daylight, 0)
  assert.deepEqual(pose(weather), positions)
  assert.equal(weather.precipitation.geometry.getAttribute('position').version, version)
  assert.deepEqual(sample.cycle, cycle)
  assert.equal(date.getTime(), time)
  updateRoomWeather(weather, sample, 3, true)
  assert.equal(weather.daylight, cycle.daylight)
  dispose(weather)
})

test('low/reduced/book motion gates share quiet pose; minute changes update materials without buffer writes', () => {
  const weather = createRoomWeather()
  for (const month of [1, 3, 6, 9]) {
    const sample = sampleRoomWeather(at(8, 0, 0, 0, month))
    updateRoomWeather(weather, sample, 100, true)
    updateRoomWeather(weather, sample, 100, false)
    const quiet = pose(weather), cloud = weather.clouds.position.clone()
    const attribute = weather.precipitation.geometry.getAttribute('position'), version = attribute.version
    for (const hour of [9, 12, 18, 23]) {
      sampleRoomWeather(at(hour, 0, 0, 0, month), sample)
      updateRoomWeather(weather, sample, 1e6, false)
      assert.deepEqual(pose(weather), quiet)
      assert.ok(weather.clouds.position.equals(cloud))
      assert.equal(attribute.version, version)
      assert.equal(weather.time, 0)
      assert.equal(updateRoomWeather(weather, sample, 1e6 + 1, false), false)
    }
    sample.cycle.cloudCover = NaN
    sample.cycle.precipitation = Infinity
    sample.cycle.wind = -Infinity
    updateRoomWeather(weather, sample, NaN, true, NaN)
    assert.deepEqual(pose(weather), quiet)
    assert.equal(attribute.version, version)
    for (const material of [weather.clouds.material, weather.precipitation.material]) {
      assert.ok(Number.isFinite(material.opacity))
      assert.ok(material.color.toArray().every(Number.isFinite))
    }
  }
  dispose(weather)
})

test('hot-path sampling/updates reuse all resources, avoid constructors and bounds scans, and retain 2 draw/64 vertex budget', () => {
  const weather = createRoomWeather(), date = at(12), sample = sampleRoomWeather(date)
  const cycle = sample.cycle, geometry = weather.precipitation.geometry
  const attribute = geometry.getAttribute('position'), buffer = attribute.array, sphere = geometry.boundingSphere
  const cloudColor = weather.clouds.material.color, precipitationColor = weather.precipitation.material.color
  const resources = new TrackedResources()
  resources.track(weather.group)
  assert.deepEqual(resources.getStats(), { geometries: 2, materials: 2, textures: 0 })
  assert.equal(weather.group.children.length, 2)
  assert.equal(attribute.count, 64)
  geometry.computeBoundingSphere = () => { throw new Error('no per-frame bounds scan') }
  geometry.computeBoundingBox = () => { throw new Error('no per-frame bounds scan') }
  const originalDate = globalThis.Date, originalFloat32 = globalThis.Float32Array, originalRandom = Math.random
  globalThis.Date = new Proxy(originalDate, { construct() { throw new Error('no hidden date allocation') } })
  globalThis.Float32Array = new Proxy(originalFloat32, { construct() { throw new Error('no buffer allocation') } })
  Math.random = () => { throw new Error('no random pose') }
  try {
    for (let i = 0; i < 2000; i++) {
      date.setHours(i % 24, i % 60, i % 60)
      sampleRoomWeather(date, sample)
      updateRoomWeather(weather, sample, i / 10, true)
      assert.equal(sample.cycle, cycle)
    }
  } finally {
    globalThis.Date = originalDate
    globalThis.Float32Array = originalFloat32
    Math.random = originalRandom
  }
  assert.equal(weather.precipitation.geometry, geometry)
  assert.equal(geometry.getAttribute('position'), attribute)
  assert.equal(attribute.array, buffer)
  assert.equal(geometry.boundingSphere, sphere)
  assert.equal(weather.clouds.material.color, cloudColor)
  assert.equal(weather.precipitation.material.color, precipitationColor)
  for (let i = 0; i < attribute.count; i++) {
    const x = attribute.getX(i), y = attribute.getY(i)
    assert.ok(Math.abs(x) < 0.485 && Math.abs(y) < 0.62)
    assert.ok(Math.hypot(x, y) < sphere.radius)
  }
  resources.dispose()
})

test('rain, snow and leaves keep the 768-byte upload budget and frozen-time pause/resume semantics', () => {
  const weather = createRoomWeather()
  const attribute = weather.precipitation.geometry.getAttribute('position')
  assert.equal(attribute.array.byteLength, 768)
  for (const month of [1, 3, 9]) {
    const sample = sampleRoomWeather(at(12, 0, 0, 0, month))
    updateRoomWeather(weather, sample, 9, true)
    let version = attribute.version
    for (let frame = 1; frame <= 180; frame++) {
      const elapsed = 9 + frame / 60
      assert.equal(updateRoomWeather(weather, sample, elapsed, true), true)
      assert.equal(attribute.version, ++version, 'exactly one existing buffer upload per animated call')
      assert.equal(updateRoomWeather(weather, sample, elapsed, true), false)
      assert.equal(attribute.version, version, 'duplicate frozen-time call does not upload')
    }
    const paused = pose(weather), cloud = weather.clouds.position.clone()
    for (let i = 0; i < 10; i++) {
      assert.equal(updateRoomWeather(weather, sample, 12, true), false)
      assert.deepEqual(pose(weather), paused)
      assert.ok(weather.clouds.position.equals(cloud))
    }
    assert.equal(attribute.version, version)
    updateRoomWeather(weather, sample, 12 + 1 / 60, true)
    assert.notDeepEqual(pose(weather), paused)
    assert.equal(attribute.version, version + 1)
    // Switching wind bends the same fall clock, even after a long scene lifetime.
    updateRoomWeather(weather, sample, 1_000_000, true)
    const before = pose(weather)
    sample.cycle.wind = 0
    updateRoomWeather(weather, sample, 1_000_000, true)
    const after = pose(weather)
    for (let j = 0; j < 64; j += month === 3 ? 2 : 4) {
      assert.ok(Math.abs((before[j * 3 + 1] + before[(j + 1) * 3 + 1]) / 2
        - (after[j * 3 + 1] + after[(j + 1) * 3 + 1]) / 2) < 1e-7)
    }
  }
  dispose(weather)
})

test('legacy month-only samples remain supported and mutated cycle outputs are fully reset without shared state', () => {
  const weather = createRoomWeather()
  const legacy = { season: 'spring', kind: 'rain', label: ROOM_WEATHER_LABEL }
  updateRoomWeather(weather, legacy, 10, true)
  assert.equal(weather.daylight, 1)
  const date = at(8, 30), sample = sampleRoomWeather(date)
  const expected = sampleRoomWeather(date)
  const cycle = sample.cycle
  for (const key of Object.keys(cycle)) cycle[key] = typeof cycle[key] === 'number' ? NaN : 'broken'
  sampleRoomWeather(date, sample)
  assert.equal(sample.cycle, cycle)
  assert.deepEqual(sample, expected)
  sample.cycle.wind = 100
  sample.cycle.cloudCover = -100
  sample.cycle.precipitation = 100
  updateRoomWeather(weather, sample, 10, true, 100)
  assert.equal(weather.wind, 1)
  assert.equal(weather.cloudCover, 0)
  assert.equal(weather.precipitationStrength, 1)
  assert.equal(weather.daylight, 1)
  assert.deepEqual(sampleRoomWeather(date), expected, 'caller mutation never reaches shared palette/clock state')
  dispose(weather)
})

test('all extreme cycle weights and long absolute poses remain inside glazing and analytic culling sphere', () => {
  const weather = createRoomWeather()
  for (const month of [1, 3, 6, 9]) for (const hour of [0, 7, 8, 12, 18, 19, 23]) {
    const sample = sampleRoomWeather(at(hour, 0, 0, 0, month))
    for (const wind of [0, 1]) for (const time of [0, 7, 3600, 1e6, Number.MAX_VALUE]) {
      sample.cycle.wind = wind
      updateRoomWeather(weather, sample, time, true)
      const attribute = weather.precipitation.geometry.getAttribute('position')
      for (let i = 0; i < attribute.count; i++) {
        const x = attribute.getX(i), y = attribute.getY(i)
        assert.ok(Math.abs(x) < 0.485 && Math.abs(y) < 0.62)
        assert.ok(Math.hypot(x, y) < weather.precipitation.geometry.boundingSphere.radius)
      }
    }
  }
  dispose(weather)
})
