import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { getLocalRoomSeason } from '../src/nest/room-atmosphere.ts'
import {
  ROOM_WEATHER_LABEL, sampleRoomWeather, sampleRoomWeatherCycle, sampleRoomWeatherAccent, createRoomWeather, updateRoomWeather,
  createRoomSeasonalProp, updateRoomSeasonalProp,
} from '../src/nest/room-weather.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { installDomStub } from './helpers/dom-stub.mjs'
import { buildRoomDecor } from '../src/nest/build-room-decor.ts'

const atMonth = (month) => new Date(2026, month - 1, 15, 12)
const sample = (month) => sampleRoomWeather(atMonth(month))
const positions = (weather) => [...weather.precipitation.geometry.getAttribute('position').array]
const pose = (weather) => ({
  positions: positions(weather), cloudPosition: weather.clouds.position.toArray(),
  cloudScale: weather.clouds.scale.toArray(), cloudRotation: weather.clouds.rotation.toArray(),
})
const center = (array, vertex) => [
  (array[vertex * 3] + array[(vertex + 1) * 3]) / 2,
  (array[vertex * 3 + 1] + array[(vertex + 1) * 3 + 1]) / 2,
]
const dispose = (...groups) => {
  const resources = new TrackedResources()
  groups.forEach((group) => resources.track(group))
  resources.dispose()
}

test('season illustration uses local months with explicit offline truth and deterministic invalid-date fallback', () => {
  const seasons = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']
  seasons.forEach((season, index) => {
    const date = atMonth(index + 1)
    assert.equal(getLocalRoomSeason(date), season)
    assert.deepEqual(sampleRoomWeather(date), {
      season, kind: season === 'winter' ? 'snow' : season === 'spring' ? 'rain' : 'cloud', label: ROOM_WEATHER_LABEL,
      cycle: sampleRoomWeatherCycle(date),
    })
  })
  assert.match(ROOM_WEATHER_LABEL, /季节插画.*非实时天气/)
  assert.deepEqual(sampleRoomWeather(new Date(NaN)), sampleRoomWeather(new Date(2026, 11, 15, 0)))
  // Only visitor-local calendar fields are read; no hidden current-time dependency.
  assert.equal(sampleRoomWeather({ getMonth: () => 5 }).season, 'summer')
})

test('sampling reuses caller output across all seasons without retaining caller mutations', () => {
  const out = sample(1)
  for (let month = 1; month <= 12; month++) {
    assert.equal(sampleRoomWeather(atMonth(month), out), out)
    assert.deepEqual(out, sample(month))
  }
  out.label = 'not weather'
  out.kind = 'rain'
  assert.equal(sampleRoomWeather(atMonth(1), out).label, ROOM_WEATHER_LABEL)
  assert.equal(out.kind, 'snow')
})

test('weather and seasonal prop really construct without DOM, canvas, network, lights or texture allocation', () => {
  const previousFetch = globalThis.fetch
  const previousDocument = globalThis.document
  globalThis.fetch = () => { throw new Error('illustration must be offline') }
  globalThis.document = { createElement() { throw new Error('no additional weather canvas') } }
  try {
    const weather = createRoomWeather(), prop = createRoomSeasonalProp()
    const resources = new TrackedResources()
    resources.track(weather.group)
    resources.track(prop.group)
    assert.deepEqual(resources.getStats(), { geometries: 5, materials: 5, textures: 0 })
    assert.equal(weather.group.children.length, 2)
    assert.equal(weather.precipitation.geometry.getAttribute('position').count, 64)
    assert.ok(weather.clouds.geometry.getAttribute('position').count < 180)
    for (const group of [weather.group, prop.group]) group.traverse((object) => {
      assert.ok(!object.isLight)
      assert.equal(object.userData.dynamic, true)
      assert.equal(object.userData.interactive, undefined)
      assert.equal(object.castShadow, false)
    })
    resources.dispose()
  } finally {
    globalThis.fetch = previousFetch
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('all animated weather endpoints and clouds stay confined to the glazing', () => {
  const weather = createRoomWeather()
  const attribute = weather.precipitation.geometry.getAttribute('position')
  const array = attribute.array
  const geometry = weather.precipitation.geometry
  const material = weather.precipitation.material
  for (const month of [1, 3, 6, 9]) {
    for (const time of [0, 0.1, 1, 9.7, 67, 3_600, 1_000_000]) {
      updateRoomWeather(weather, sample(month), time, true)
      if (weather.precipitation.visible) {
        for (let i = 0; i < attribute.count; i++) {
          assert.ok(Math.abs(attribute.getX(i)) < 0.485)
          assert.ok(Math.abs(attribute.getY(i)) < 0.62)
          assert.equal(attribute.getZ(i), 0)
        }
      }
      weather.clouds.updateMatrix()
      const cloudVertices = weather.clouds.geometry.getAttribute('position')
      const point = new THREE.Vector3()
      for (let i = 0; i < cloudVertices.count; i++) {
        point.fromBufferAttribute(cloudVertices, i).applyMatrix4(weather.clouds.matrix)
        assert.ok(Math.abs(point.x) < 0.485 && Math.abs(point.y) < 0.62,
          'actual cloud vertices remain confined after spreading and banking')
      }
    }
  }
  assert.equal(weather.precipitation.geometry, geometry)
  assert.equal(weather.precipitation.material, material)
  assert.equal(geometry.getAttribute('position'), attribute)
  assert.equal(attribute.array, array)
  dispose(weather.group)
})

test('reduced/low motion resets rain, snow, clouds and leaves to a stable pose and repeated updates are no-ops', () => {
  for (const month of [1, 3, 6, 9]) {
    const weather = createRoomWeather()
    updateRoomWeather(weather, sample(month), 0, false)
    const quiet = pose(weather)
    assert.equal(updateRoomWeather(weather, sample(month), 7, true), true)
    assert.notDeepEqual(pose(weather), quiet)
    assert.equal(updateRoomWeather(weather, sample(month), 7, false), true)
    assert.deepEqual(pose(weather), quiet)
    const version = weather.precipitation.geometry.getAttribute('position').version
    assert.equal(updateRoomWeather(weather, sample(month), 9_999, false), false)
    assert.equal(weather.precipitation.geometry.getAttribute('position').version, version)
    for (const time of [NaN, Infinity, -10]) {
      assert.equal(updateRoomWeather(weather, sample(month), time, true), false)
      assert.deepEqual(pose(weather), quiet)
    }
    dispose(weather.group)
  }
})

test('rain uses independent slanted streaks with a coherent gust and continuous fall paths', () => {
  const weather = createRoomWeather()
  const attribute = weather.precipitation.geometry.getAttribute('position')
  const rainSample = sample(3)
  const strokeAngles = (time) => {
    updateRoomWeather(weather, rainSample, time, true)
    return Array.from({ length: 32 }, (_, i) => {
      const j = i * 2
      const dx = attribute.getX(j + 1) - attribute.getX(j)
      const dy = attribute.getY(j + 1) - attribute.getY(j)
      assert.ok(dy <= 0, 'rain falls downward')
      if (Math.abs(dy) < 0.003) return NaN // smoothly hidden at a pane edge
      assert.ok(Math.abs(dx / dy) > 0.08, 'visible rain streak is slanted')
      return dx / dy
    }).filter(Number.isFinite)
  }
  const first = strokeAngles(12), gust = strokeAngles(13), repeat = strokeAngles(12)
  assert.deepEqual(repeat, first, 'absolute gust returns to the identical pose')
  assert.notDeepEqual(gust, first)
  assert.ok(first.length > 20, 'most drops remain visible through the pane')
  assert.ok(Math.max(...first) - Math.min(...first) > 0.025, 'near and far rain have visible wind shear')
  assert.ok(Math.max(...first) - Math.min(...first) < 0.075, 'depth shear stays within one coherent breeze')
  for (let i = 0; i < 32; i++) {
    const j = i * 2
    const midpoint = [(attribute.getX(j) + attribute.getX(j + 1)) / 2, (attribute.getY(j) + attribute.getY(j + 1)) / 2]
    assert.ok(Math.abs(midpoint[0]) < 0.435 && Math.abs(midpoint[1]) < 0.53)
  }
  const before = positions(weather)
  const dt = 0.0001
  updateRoomWeather(weather, rainSample, 12 + dt, true)
  const after = positions(weather)
  for (let i = 0; i < 32; i++) {
    const j = i * 2, a = center(before, j), b = center(after, j)
    const dy = b[1] - a[1]
    if (Math.abs(before[j * 3 + 1] - before[(j + 1) * 3 + 1]) < 0.003) continue
    assert.ok(dy < 0 && Math.abs(dy) < 0.001, 'visible drop falls without a frame jump')
    const tangent = (before[(j + 1) * 3] - before[j * 3]) / (before[(j + 1) * 3 + 1] - before[j * 3 + 1])
    assert.ok(Math.abs((b[0] - a[0]) / dy - tangent) < 0.003, 'rain stroke follows the path tangent')
  }
  assert.equal(attribute.count, 64)
  dispose(weather.group)
})

test('snowflakes fall in dispersed lanes, tumble out of phase and stay inside the pane', () => {
  const weather = createRoomWeather(), snowSample = sample(1)
  const attribute = weather.precipitation.geometry.getAttribute('position')
  const frame = (time) => {
    updateRoomWeather(weather, snowSample, time, true)
    return Array.from(attribute.array)
  }
  const first = frame(7), later = frame(7.5), repeat = frame(7)
  assert.deepEqual(repeat, first, 'snow uses an absolute pose')
  assert.notDeepEqual(later, first)
  const centers = []
  for (let i = 0; i < 16; i++) {
    const j = i * 4
    const x = (attribute.getX(j) + attribute.getX(j + 1)) / 2
    const y = (attribute.getY(j) + attribute.getY(j + 1)) / 2
    centers.push([x, y])
    assert.ok(Math.abs(x) < 0.485 && Math.abs(y) < 0.62)
    assert.ok(Math.abs(attribute.getX(j + 1) - attribute.getX(j)) + Math.abs(attribute.getY(j + 1) - attribute.getY(j)) > 0.01)
  }
  assert.ok(new Set(centers.map(([x]) => Math.round(x * 100))).size > 10, 'flakes are not arranged in a diagonal row')
  const drifts = [], falls = [], turns = []
  for (let i = 0; i < 16; i++) {
    const j = i * 4, a = center(first, j), b = center(later, j)
    drifts.push(b[0] - a[0])
    const fall = a[1] - b[1]
    if (fall > 0) falls.push(fall)
    const offset = j * 3
    turns.push((later[offset + 4] - later[offset + 1]) * (first[offset + 3] - first[offset])
      - (later[offset + 3] - later[offset]) * (first[offset + 4] - first[offset + 1]))
  }
  assert.ok(Math.max(...drifts) > 0.001 && Math.min(...drifts) < -0.001, 'flakes sway in different phases')
  assert.ok(Math.max(...falls) - Math.min(...falls) > 0.02, 'foreground and background fall at different rates')
  assert.ok(Math.max(...turns) > 0.00001 && Math.min(...turns) < -0.00001, 'flakes tumble in both directions')
  dispose(weather.group)
})

test('rain and snow shrink at vertical wrap boundaries instead of teleporting a full stroke', () => {
  const weather = createRoomWeather()
  for (const [month, rate] of [[1, 0.052], [3, 0.48]]) {
    const weatherSample = sample(month)
    // Particle zero begins half way through its fall; its first wrap is at this time.
    const wrap = 0.5 / rate
    for (const time of [wrap - 0.0001, wrap, wrap + 0.0001]) {
      updateRoomWeather(weather, weatherSample, time, true)
      const a = positions(weather)
      const length = Math.hypot(a[3] - a[0], a[4] - a[1])
      assert.ok(length < 1e-6, 'stroke disappears on both sides of the wrap')
    }
    updateRoomWeather(weather, weatherSample, wrap + 0.25 / rate, true)
    const a = positions(weather)
    assert.ok(Math.hypot(a[3] - a[0], a[4] - a[1]) > 0.01, 'stroke returns smoothly away from the border')
  }
  dispose(weather.group)
})

test('layered rain keeps actual stroke tangents aligned with curved paths across wind strengths', () => {
  const weather = createRoomWeather(), rain = sample(3), dt = 0.0002
  const frame = time => { updateRoomWeather(weather, rain, time, true); return positions(weather) }
  for (const wind of [0, 0.5, 1]) {
    rain.cycle.wind = wind
    for (const time of [2, 7, 12, 23]) {
      const before = frame(time - dt), current = frame(time), after = frame(time + dt)
      let checked = 0
      for (let j = 0; j < 64; j += 2) {
        const a = center(before, j), b = center(current, j), c = center(after, j)
        const offset = j * 3, dy = current[offset + 4] - current[offset + 1]
        if (Math.abs(dy) < 0.008 || Math.abs(c[0] - a[0]) > 0.1 || c[1] > a[1]) continue
        const tangent = (current[offset + 3] - current[offset]) / dy
        assert.ok(Math.abs((c[0] - a[0]) / (c[1] - a[1]) - tangent) < 0.001,
          'rendered line follows the finite-difference trajectory, including gust and layer bend')
        for (let axis = 0; axis < 2; axis++) {
          assert.ok(Math.abs((c[axis] - b[axis]) - (b[axis] - a[axis])) < 2e-7)
        }
        checked++
      }
      assert.ok(checked >= 24, 'tangent checked on most actual rain strokes')
    }
  }
  rain.cycle.wind = 0
  const first = frame(2), later = frame(2.01)
  const sizes = [], speeds = [], slopes = []
  for (let j = 0; j < 64; j += 2) {
    const offset = j * 3, a = center(first, j), b = center(later, j)
    const dy = first[offset + 4] - first[offset + 1]
    if (Math.abs(dy) < 0.008) continue
    sizes.push(Math.abs(dy))
    speeds.push((a[1] - b[1]) / 0.01)
    slopes.push(Math.abs((first[offset + 3] - first[offset]) / dy))
  }
  assert.ok(Math.max(...sizes) / Math.min(...sizes) > 1.7, 'near rain leaves longer streaks')
  assert.ok(Math.max(...speeds) / Math.min(...speeds) > 1.5, 'near rain falls faster')
  assert.ok(Math.max(...slopes) - Math.min(...slopes) > 0.025, 'steady shear exists even without a gust')
  dispose(weather.group)
})

test('snow projects tumbling faces and smoothly settles without reversing or tying fall to wind', () => {
  const weather = createRoomWeather(), snow = sample(1)
  snow.cycle.wind = 0
  const frame = time => { updateRoomWeather(weather, snow, time, true); return positions(weather) }
  const first = frame(7), later = frame(7.5), projections = []
  for (let j = 0; j < 64; j += 4) {
    const offset = j * 3
    const projection = array => {
      const dx = array[offset + 3] - array[offset], dy = array[offset + 4] - array[offset + 1]
      const sx = array[offset + 9] - array[offset + 6], sy = array[offset + 10] - array[offset + 7]
      assert.ok(Math.abs(dx * sx + dy * sy) < 1e-8, 'veins remain perpendicular when foreshortened')
      const a = center(array, j), b = center(array, j + 2)
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7, 'two veins stay centered on one flake')
      const ratio = Math.hypot(sx, sy) / Math.hypot(dx, dy)
      assert.ok(ratio >= 0.37999 && ratio <= 1.00001)
      return ratio
    }
    const ratio = projection(first)
    projections.push(ratio)
    assert.ok(Math.abs(projection(later) - ratio) > 0.002, 'each flake changes its projected face over time')
  }
  assert.ok(Math.max(...projections) - Math.min(...projections) > 0.5,
    'snow is not a layer of identical rigid crosses')
  const dt = 0.001, before = frame(7 - dt), after = frame(7 + dt)
  for (let j = 0; j < 64; j += 4) {
    const a = center(before, j), b = center(first, j), c = center(after, j)
    assert.ok(c[1] < a[1], 'settling never lifts a flake')
    for (let axis = 0; axis < 2; axis++) {
      assert.ok(Math.abs(c[axis] - a[axis]) < 0.001)
      assert.ok(Math.abs((c[axis] - b[axis]) - (b[axis] - a[axis])) < 2e-7, 'settling has no velocity cusp')
    }
  }
  // Same flake at different heights: its settling speed is not a constant conveyor.
  const speeds = []
  for (const time of [1, 4, 7, 10]) {
    const a = center(frame(time - dt), 0), b = center(frame(time + dt), 0)
    speeds.push((a[1] - b[1]) / (dt * 2))
  }
  assert.ok(Math.max(...speeds) - Math.min(...speeds) > 0.002)
  frame(3600)
  assert.deepEqual(frame(7), first, 'distant samples cannot accumulate tumble or settling')
  dispose(weather.group)
})

test('all snow veins shrink through their individual settling seams inside the fixed culling sphere', () => {
  const weather = createRoomWeather(), snow = sample(1)
  const sphere = weather.precipitation.geometry.boundingSphere
  for (let i = 0; i < 16; i++) {
    const rate = 0.052 + ((i * 5) % 7) / 6 * 0.052
    const wrap = (1 - (0.5 + i * 0.569840291) % 1) / rate
    for (const time of [wrap - 0.0001, wrap, wrap + 0.0001]) {
      updateRoomWeather(weather, snow, time, true)
      const a = positions(weather), offset = i * 12
      for (const vein of [0, 6]) {
        assert.ok(Math.hypot(a[offset + vein + 3] - a[offset + vein],
          a[offset + vein + 4] - a[offset + vein + 1]) < 1e-6)
      }
      for (let vertex = 0; vertex < 64; vertex++) {
        assert.ok(Math.hypot(...a.slice(vertex * 3, vertex * 3 + 3)) < sphere.radius)
      }
    }
    updateRoomWeather(weather, snow, wrap + 0.25 / rate, true)
    const a = positions(weather), offset = i * 12
    assert.ok(Math.hypot(a[offset + 9] - a[offset + 6], a[offset + 10] - a[offset + 7]) > 0.005)
  }
  assert.equal(weather.precipitation.geometry.boundingSphere, sphere)
  dispose(weather.group)
})

test('cloud bank spreads and banks via absolute transforms without touching its GPU arrays', () => {
  const weather = createRoomWeather(), summer = sample(6)
  const geometry = weather.clouds.geometry, attribute = geometry.getAttribute('position')
  const buffer = attribute.array, original = [...buffer], version = attribute.version
  const transformed = () => {
    weather.clouds.updateMatrix()
    const point = new THREE.Vector3(), vertices = []
    for (let i = 0; i < attribute.count; i++) {
      point.fromBufferAttribute(attribute, i).applyMatrix4(weather.clouds.matrix)
      vertices.push(...point.toArray())
    }
    return vertices
  }
  updateRoomWeather(weather, summer, 7, true)
  const first = pose(weather), projected = transformed()
  const width = vertices => {
    const xs = vertices.filter((_, i) => i % 3 === 0)
    return Math.max(...xs) - Math.min(...xs)
  }
  updateRoomWeather(weather, summer, 19, true)
  const later = transformed()
  assert.ok(Math.abs(width(later) - width(projected)) > 0.0001,
    'cloud silhouette changes, not just its translation')
  assert.notDeepEqual(weather.clouds.scale.toArray(), first.cloudScale)
  assert.notDeepEqual(weather.clouds.rotation.toArray(), first.cloudRotation)
  updateRoomWeather(weather, summer, 3600, true)
  updateRoomWeather(weather, summer, 7, true)
  assert.deepEqual(pose(weather), first)
  assert.deepEqual(transformed(), projected)
  const dt = 0.001
  updateRoomWeather(weather, summer, 7 - dt, true)
  const before = transformed()
  updateRoomWeather(weather, summer, 7 + dt, true)
  const after = transformed()
  projected.forEach((value, i) => {
    assert.ok(Math.abs(after[i] - before[i]) < 0.001)
    assert.ok(Math.abs(after[i] + before[i] - 2 * value) < 1e-7, 'cloud vertex motion has no cusp')
  })
  assert.equal(weather.clouds.geometry, geometry)
  assert.equal(attribute.array, buffer)
  assert.deepEqual([...buffer], original)
  assert.equal(attribute.version, version, 'cloud motion adds no buffer upload')
  updateRoomWeather(weather, summer, 7, false)
  assert.deepEqual(weather.clouds.scale.toArray(), [1, 1, 1])
  assert.equal(weather.clouds.rotation.z, 0)
  dispose(weather.group)
})

test('deepened poses retain exact upload, illumination, pause and scene-lifetime resource boundaries', () => {
  const weather = createRoomWeather(), replacement = createRoomWeather()
  const resources = new TrackedResources(), nextResources = new TrackedResources()
  resources.track(weather.group)
  nextResources.track(replacement.group)
  const tracked = [weather.clouds.geometry, weather.clouds.material,
    weather.precipitation.geometry, weather.precipitation.material]
  const releases = tracked.map(() => 0)
  tracked.forEach((resource, i) => resource.addEventListener('dispose', () => releases[i]++))
  const attribute = weather.precipitation.geometry.getAttribute('position'), buffer = attribute.array
  const sphere = weather.precipitation.geometry.boundingSphere
  const cloudAttribute = weather.clouds.geometry.getAttribute('position'), cloudVersion = cloudAttribute.version
  assert.deepEqual(resources.getStats(), { geometries: 2, materials: 2, textures: 0 })
  assert.equal(weather.group.children.length, 2)
  assert.equal(attribute.count, 64)
  assert.equal(buffer.byteLength, 768)
  for (const month of [1, 3, 6, 9]) {
    const weatherSample = sample(month)
    for (let frame = 0; frame < 30; frame++) {
      const version = attribute.version
      updateRoomWeather(weather, weatherSample, 7 + frame / 60, true)
      assert.equal(attribute.version - version, month === 6 ? 0 : 1,
        'one existing precipitation upload only when visible, never for clouds')
    }
    const frozen = pose(weather), version = attribute.version
    assert.equal(updateRoomWeather(weather, weatherSample, weather.time, true), false)
    assert.deepEqual(pose(weather), frozen, 'frozen elapsed time preserves all cloud and particle channels')
    const cloudColor = weather.clouds.material.color.clone()
    const precipitationColor = weather.precipitation.material.color.clone()
    const opacities = [weather.clouds.material.opacity, weather.precipitation.material.opacity]
    updateRoomWeather(weather, weatherSample, weather.time, true, 0)
    assert.deepEqual(pose(weather), frozen, 'manual illumination cannot change shape or trajectory')
    assert.equal(attribute.version, version)
    assert.ok(!weather.clouds.material.color.equals(cloudColor))
    assert.ok(!weather.precipitation.material.color.equals(precipitationColor))
    assert.ok(weather.clouds.material.opacity < opacities[0])
    assert.ok(weather.precipitation.material.opacity < opacities[1])
    updateRoomWeather(weather, weatherSample, weather.time, true, 1)
    assert.ok(weather.clouds.material.color.equals(cloudColor))
    assert.ok(weather.precipitation.material.color.equals(precipitationColor))
    updateRoomWeather(weather, weatherSample, 100, false)
    const quiet = pose(weather), quietVersion = attribute.version
    weatherSample.cycle.wind = 1
    weatherSample.cycle.cloudCover = 0
    weatherSample.cycle.precipitation = 0
    updateRoomWeather(weather, weatherSample, 1e6, false)
    assert.deepEqual(pose(weather), quiet, 'clock detail never animates the quiet pose')
    assert.equal(attribute.version, quietVersion)
  }
  assert.equal(attribute.array, buffer)
  assert.equal(weather.precipitation.geometry.boundingSphere, sphere)
  assert.equal(cloudAttribute.version, cloudVersion)
  assert.deepEqual(resources.getStats(), { geometries: 2, materials: 2, textures: 0 })
  const ray = new THREE.Raycaster()
  assert.deepEqual(ray.intersectObject(weather.group, true), [])
  resources.dispose()
  resources.dispose()
  assert.deepEqual(releases, [1, 1, 1, 1], 'all existing resources released exactly once')
  updateRoomWeather(replacement, sample(1), 7, true)
  const expected = pose(replacement)
  updateRoomWeather(replacement, sample(3), 23, true)
  updateRoomWeather(replacement, sample(1), 7, true)
  assert.deepEqual(pose(replacement), expected, 'disposing an earlier scene cannot affect the next lifetime')
  nextResources.dispose()
})

test('autumn leaves flutter, bank and foreshorten in dispersed depth layers without pose history', () => {
  const weather = createRoomWeather(), autumn = sample(9)
  autumn.cycle.wind = 0 // isolate individual flutter from the separately tested shared gust
  const frame = (time) => {
    updateRoomWeather(weather, autumn, time, true)
    return positions(weather)
  }
  const first = frame(7), later = frame(7.5)
  frame(3600)
  assert.deepEqual(frame(7), first, 'returning from a distant time restores every leaf channel')
  const falls = [], drifts = [], turns = [], sizes = [], folds = []
  for (let i = 0; i < 16; i++) {
    const j = i * 4, offset = j * 3
    const a = center(first, j), b = center(later, j)
    const dx = first[offset + 3] - first[offset], dy = first[offset + 4] - first[offset + 1]
    const length = Math.hypot(dx, dy)
    const acrossX = first[offset + 9] - first[offset + 6]
    const acrossY = first[offset + 10] - first[offset + 7]
    assert.ok(length > 0.005)
    assert.ok(Math.abs(dx * acrossX + dy * acrossY) < 1e-8, 'two veins keep their perpendicular bank')
    const fold = Math.hypot(acrossX, acrossY) / length
    assert.ok(fold >= 0.24999 && fold <= 0.60001, 'short vein foreshortens rather than growing outside its leaf')
    const laterLength = Math.hypot(later[offset + 3] - later[offset], later[offset + 4] - later[offset + 1])
    const laterFold = Math.hypot(later[offset + 9] - later[offset + 6], later[offset + 10] - later[offset + 7]) / laterLength
    assert.ok(Math.abs(laterFold - fold) > 0.001, 'each short vein foreshortens over time, not just between particles')
    folds.push(fold)
    sizes.push(length)
    drifts.push(b[0] - a[0])
    if (a[1] > b[1]) falls.push(a[1] - b[1])
    turns.push((later[offset + 4] - later[offset + 1]) * dx
      - (later[offset + 3] - later[offset]) * dy)
  }
  assert.ok(Math.max(...falls) - Math.min(...falls) > 0.02, 'near and far leaves do not fall as one rigid row')
  assert.ok(Math.max(...drifts) > 0.001 && Math.min(...drifts) < -0.001, 'individual flutter counters the common breeze')
  assert.ok(Math.max(...turns) > 0.00001 && Math.min(...turns) < -0.00001, 'tumble directions are staggered')
  assert.ok(Math.max(...sizes) - Math.min(...sizes) > 0.01, 'foreground leaves have larger silhouettes')
  assert.ok(Math.max(...folds) - Math.min(...folds) > 0.25, 'leaves expose different banks instead of fixed crosses')
  // Small steps on either side of an ordinary pose have continuous velocities.
  const dt = 0.001, before = frame(7 - dt), after = frame(7 + dt)
  for (let j = 0; j < 64; j += 4) {
    const a = center(before, j), b = center(first, j), c = center(after, j)
    assert.ok(c[1] < a[1], 'flutter never reverses the downward fall clock')
    for (let axis = 0; axis < 2; axis++) {
      assert.ok(Math.abs(c[axis] - a[axis]) < 0.001)
      assert.ok(Math.abs((c[axis] - b[axis]) - (b[axis] - a[axis])) < 2e-7, 'no cusp in flutter trajectory')
    }
  }
  dispose(weather.group)
})

test('all autumn leaves vanish smoothly at their own wrap boundaries and reappear inside the pane', () => {
  const weather = createRoomWeather(), autumn = sample(9)
  for (let i = 0; i < 16; i++) {
    const rate = 0.045 + ((i * 5) % 7) / 6 * 0.045
    const seed = (0.5 + i * 0.569840291) % 1
    const wrap = (1 - seed) / rate
    for (const time of [wrap - 0.0001, wrap, wrap + 0.0001]) {
      updateRoomWeather(weather, autumn, time, true)
      const a = positions(weather), offset = i * 12
      for (const vein of [0, 6]) {
        assert.ok(Math.hypot(a[offset + vein + 3] - a[offset + vein],
          a[offset + vein + 4] - a[offset + vein + 1]) < 1e-6, 'neither leaf vein teleports at full size')
      }
    }
    updateRoomWeather(weather, autumn, wrap + 0.25 / rate, true)
    const a = positions(weather), offset = i * 12
    assert.ok(Math.hypot(a[offset + 3] - a[offset], a[offset + 4] - a[offset + 1]) > 0.03)
  }
  dispose(weather.group)
})

test('clouds and all precipitation layers follow the same bounded gust without changing their fall clocks', () => {
  const weather = createRoomWeather(), time = 2
  const gust = 0.11 * Math.sin(time * 0.95) ** 3
  for (const month of [1, 3, 9]) {
    const weatherSample = sample(month)
    weatherSample.cycle.wind = 0
    updateRoomWeather(weather, weatherSample, time, true)
    const calm = positions(weather), cloudX = weather.clouds.position.x
    weatherSample.cycle.wind = 1
    updateRoomWeather(weather, weatherSample, time, true)
    const windy = positions(weather)
    assert.ok(Math.abs(weather.clouds.position.x - cloudX - gust * 0.12) < 1e-10)
    for (let j = 0; j < 64; j += month === 3 ? 2 : 4) {
      const a = center(calm, j), b = center(windy, j)
      assert.ok(Math.abs(b[1] - a[1]) < 1e-7, 'breeze never changes elapsed fall phase')
      const rate = 0.48 + (((j / 2) * 5) % 7) / 6 * 0.31
      const expected = gust * (month === 1 ? 0.4 : month === 9 ? 0.65 : rate * 1.06)
      const width = 0.87
      const difference = b[0] - a[0] - expected
      assert.ok(Math.abs(month === 3 ? difference - Math.round(difference / width) * width : difference) < 1e-7,
        'gust coherently advects each layer, allowing rain to wrap horizontally')
    }
  }
  dispose(weather.group)
})

test('manual autumn rain and snow take precedence over seasonal leaves and reset on switching', () => {
  const weather = createRoomWeather(), autumn = sample(9)
  const attribute = weather.precipitation.geometry.getAttribute('position')
  autumn.kind = 'rain'
  updateRoomWeather(weather, autumn, 3, true)
  const rain = positions(weather)
  assert.equal(weather.precipitation.visible, true)
  for (let j = 0; j < 64; j += 2) {
    assert.ok(attribute.getY(j) >= attribute.getY(j + 1), 'manual rain is not tumbling leaf veins')
  }
  autumn.kind = 'snow'
  updateRoomWeather(weather, autumn, 3, true)
  const snow = positions(weather)
  assert.notDeepEqual(snow, rain)
  const color = weather.precipitation.material.color.clone()
  const opacity = weather.precipitation.material.opacity
  updateRoomWeather(weather, { ...autumn, season: 'winter' }, 3, true)
  assert.deepEqual(positions(weather), snow, 'manual autumn snow has the same flake geometry as winter')
  assert.ok(weather.precipitation.material.color.equals(color))
  assert.equal(weather.precipitation.material.opacity, opacity)
  autumn.kind = 'cloud'
  updateRoomWeather(weather, autumn, 3, true)
  assert.notDeepEqual(positions(weather), snow)
  updateRoomWeather(weather, autumn, 0, false)
  const quiet = positions(weather)
  updateRoomWeather(weather, autumn, 18, true)
  assert.notDeepEqual(positions(weather), quiet)
  updateRoomWeather(weather, autumn, 0, false)
  assert.deepEqual(positions(weather), quiet)
  assert.equal(attribute.count, 64)
  dispose(weather.group)
})

test('absolute weather poses do not accumulate and switching season removes old precipitation', () => {
  const weather = createRoomWeather()
  updateRoomWeather(weather, sample(3), 12, true)
  const rain = pose(weather)
  updateRoomWeather(weather, sample(1), 40, true)
  assert.notDeepEqual(pose(weather), rain)
  updateRoomWeather(weather, sample(3), 12, true)
  assert.deepEqual(pose(weather), rain)
  updateRoomWeather(weather, sample(6), 12, true)
  assert.equal(weather.precipitation.visible, false)
  updateRoomWeather(weather, sample(1), 0, false)
  assert.equal(weather.precipitation.visible, true)
  dispose(weather.group)
})

test('combined twilight accent uses the chosen illustration, local daylight and autumn warmth', () => {
  const twilight = month => sampleRoomWeather(new Date(2026, month - 1, 15, 17))
  const autumn = twilight(9), summer = twilight(6), spring = twilight(3), winter = twilight(1)
  const envelope = 4 * autumn.cycle.daylight * (1 - autumn.cycle.daylight)
  assert.equal(sampleRoomWeatherAccent(autumn), envelope * autumn.cycle.cloudCover * 0.2)
  assert.equal(sampleRoomWeatherAccent(summer), envelope * summer.cycle.cloudCover * 0.1)
  assert.equal(sampleRoomWeatherAccent(spring), envelope * spring.cycle.precipitation * 0.06)
  assert.equal(sampleRoomWeatherAccent(winter), envelope * winter.cycle.precipitation * 0.04)
  assert.equal(sampleRoomWeatherAccent(sample(9)), 0, 'full daylight has no twilight accent')
  assert.equal(sampleRoomWeatherAccent(sampleRoomWeather(new Date(2026, 8, 15, 23))), 0)
  for (const kind of ['rain', 'snow']) {
    const manual = { ...autumn, kind }
    assert.equal(sampleRoomWeatherAccent(manual), sampleRoomWeatherAccent({ ...manual, season: 'winter' }),
      'manual rain/snow does not inherit autumn cloud warmth')
  }
  const fixed = Object.freeze({ ...autumn, cycle: Object.freeze({ ...autumn.cycle, daylight: 0.5, cloudCover: 1 }) })
  assert.equal(sampleRoomWeatherAccent(fixed), 0.2)
  for (const daylight of [0, 1, NaN, Infinity, -1, 2]) assert.equal(sampleRoomWeatherAccent(fixed, daylight), 0)
  for (const cloudCover of [undefined, NaN, Infinity, -1]) {
    assert.equal(sampleRoomWeatherAccent({ ...fixed, cycle: { ...fixed.cycle, cloudCover } }), 0)
  }
  assert.equal(sampleRoomWeatherAccent({ ...fixed, cycle: undefined }), 0)
})

test('twilight accent really tints existing clouds without animating or uploading a quiet pose', () => {
  const weather = createRoomWeather(), resources = new TrackedResources()
  resources.track(weather.group)
  try {
    const sample = sampleRoomWeather(new Date(2026, 8, 15, 17))
    const attribute = weather.precipitation.geometry.getAttribute('position')
    const cloudAttribute = weather.clouds.geometry.getAttribute('position')
    const cloudVersion = cloudAttribute.version
    updateRoomWeather(weather, sample, 7, false)
    const quiet = pose(weather), version = attribute.version
    const light = sample.cycle.daylight
    const base = new THREE.Color(0x9aafcb).lerp(new THREE.Color(0xdde7ea), light)
    const twilight = new THREE.Color(0xe3bfae)
    const expected = base.clone().lerp(twilight,
      4 * light * (1 - light) * 0.28 + 4 * light * (1 - light) * sample.cycle.cloudCover * 0.2)
    assert.ok(weather.clouds.material.color.equals(expected))
    assert.ok(!expected.equals(base.clone().lerp(twilight, 4 * light * (1 - light) * 0.28)),
      'visible material differs from the pre-accent twilight tint')
    sample.cycle.cloudCover = 0
    assert.equal(updateRoomWeather(weather, sample, 1e6, false), true)
    assert.ok(weather.clouds.material.color.equals(base.clone().lerp(twilight, 4 * light * (1 - light) * 0.28)))
    assert.deepEqual(pose(weather), quiet)
    assert.equal(attribute.version, version, 'only existing materials change as the local clock/detail changes')
    for (const manualLight of [0, 1]) {
      updateRoomWeather(weather, sample, 1e6, false, manualLight)
      assert.ok(weather.clouds.material.color.equals(new THREE.Color(manualLight ? 0xdde7ea : 0x9aafcb)),
        'explicit scene day/night overrides twilight tint completely')
    }
    sample.cycle.cloudCover = 0.8
    updateRoomWeather(weather, sample, 7, true)
    updateRoomWeather(weather, sample, 9e4, true)
    updateRoomWeather(weather, sample, 7, false)
    assert.deepEqual(pose(weather), quiet, 'resuming then reducing motion leaves no accumulated accent state')
    assert.equal(cloudAttribute.version, cloudVersion)
    assert.equal(updateRoomWeather(weather, sample, 8e4, false), false)
    assert.deepEqual(resources.getStats(), { geometries: 2, materials: 2, textures: 0 })
    assert.equal(weather.group.children.length, 2)
    assert.equal(attribute.array.byteLength, 768)
  } finally { resources.dispose() }
})

test('seasonal sprig changes color and silhouette in place without adding obstacles or pick targets', () => {
  const prop = createRoomSeasonalProp()
  const shapes = new Set()
  const initialPosition = prop.group.position.clone()
  const geometry = prop.foliage[0].geometry, material = prop.foliage[0].material
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    assert.equal(updateRoomSeasonalProp(prop, season), true)
    assert.equal(updateRoomSeasonalProp(prop, season), false)
    const tip = prop.foliage[0]
    shapes.add(JSON.stringify([tip.material.color.getHex(), tip.scale.toArray()]))
    assert.equal(tip.geometry, geometry)
    assert.equal(tip.material, material)
    assert.ok(prop.group.position.equals(initialPosition))
  }
  assert.equal(shapes.size, 4)
  prop.group.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(prop.group)
  assert.ok(bounds.max.y <= 0.25)
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.15, 1), new THREE.Vector3(0, 0, -1))
  assert.deepEqual(ray.intersectObject(prop.group, true), [])
  dispose(prop.group)
})

test('real decor attaches weather, sill sprig and lamp diffuser; batching preserves identities and four maps', () => {
  const restore = installDomStub()
  try {
    const decor = buildRoomDecor()
    assert.equal(decor.windowWeather.group.parent, decor.group)
    assert.equal(decor.seasonalProp.group.parent, decor.group)
    assert.ok(decor.windowWeather.group.position.z > decor.windowOverlay.position.z)
    assert.ok(decor.windowWeather.group.position.z < -2.836, 'weather stays behind mullions')
    assert.ok(Math.abs(decor.seasonalProp.group.position.y - 1.279) < 1e-9)
    assert.ok(decor.lampGlow.parent.children.includes(decor.lampShade))
    assert.equal(decor.lampGlow.userData.dynamic, true)
    assert.equal(decor.lampGlow.material.map, null)
    assert.ok(decor.lampGlow.material.opacity > 0.4)
    assert.ok(new Set(Object.values(decor.windowPhaseMaps)).size === 4)
    assert.equal(Object.values(decor.windowPhaseMaps).reduce((n, map) => n + map.image.width * map.image.height, 0), 4 * 512 * 512)
    const weatherChildren = [...decor.windowWeather.group.children]
    batchStaticMeshes(decor.group)
    assert.deepEqual(decor.windowWeather.group.children, weatherChildren)
    assert.equal(decor.seasonalProp.foliage[0].parent, decor.seasonalProp.group)
    assert.ok(decor.lampGlow.parent)
    const ray = new THREE.Raycaster()
    assert.deepEqual(ray.intersectObject(decor.windowWeather.group, true), [])
    const resources = new TrackedResources()
    resources.track(decor.group)
    Object.values(decor.windowPhaseMaps).forEach((map) => resources.trackTexture(map))
    decor.artworks.forEach(({ map }) => resources.trackTexture(map))
    const tracked = new Map()
    decor.group.traverse((object) => {
      for (const item of [object.isSprite ? null : object.geometry, ...[object.material].flat()].filter(Boolean)) {
        if (tracked.has(item)) continue
        tracked.set(item, 0)
        item.addEventListener('dispose', () => tracked.set(item, tracked.get(item) + 1))
      }
    })
    resources.dispose()
    resources.dispose()
    for (const count of tracked.values()) assert.equal(count, 1)
  } finally { restore() }
})

test('factories never share weather or seasonal GPU resources between scene lifetimes', () => {
  const first = createRoomWeather(), second = createRoomWeather()
  const a = createRoomSeasonalProp(), b = createRoomSeasonalProp()
  assert.notEqual(first.clouds.geometry, second.clouds.geometry)
  assert.notEqual(first.precipitation.geometry, second.precipitation.geometry)
  assert.notEqual(first.precipitation.material, second.precipitation.material)
  assert.notEqual(a.foliage[0].geometry, b.foliage[0].geometry)
  assert.notEqual(a.foliage[0].material, b.foliage[0].material)
  dispose(first.group, a.group)
  updateRoomWeather(second, sample(3), 10, true)
  assert.equal(second.precipitation.visible, true)
  updateRoomSeasonalProp(b, 'summer')
  assert.equal(b.season, 'summer')
  dispose(second.group, b.group)
})


test('autumn glide-settle rhythm varies descent speed while staying downward, seam-safe and absolute', () => {
  const weather = createRoomWeather(), autumn = sample(9), dt = 0.002
  autumn.cycle.wind = 0
  const frame = time => { updateRoomWeather(weather, autumn, time, true); return positions(weather) }
  for (let i = 0; i < 16; i++) {
    const depth = ((i * 5) % 7) / 6, rate = 0.045 + depth * 0.045
    const seed = (0.5 + i * 0.569840291) % 1
    const speeds = []
    for (const fall of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
      const time = (1 + fall - seed) / rate
      const before = center(frame(time - dt), i * 4), current = center(frame(time), i * 4), after = center(frame(time + dt), i * 4)
      const expectedY = (0.5 - fall) * 1.06 + Math.sin(fall * Math.PI * 4) * (0.018 + depth * 0.01)
      assert.ok(Math.abs(current[1] - expectedY) < 1e-7)
      const speed = (before[1] - after[1]) / (2 * dt)
      assert.ok(speed > rate * 0.7 && speed < rate * 1.42, 'bounded slowing never suspends or lifts a leaf')
      assert.ok(Math.abs(after[1] + before[1] - 2 * current[1]) < 2e-7)
      speeds.push(speed)
    }
    assert.ok(Math.max(...speeds) / Math.min(...speeds) > 1.5, 'each leaf visibly alternates gliding and settling')
  }
  const expected = frame(17)
  frame(1e6)
  assert.deepEqual(frame(17), expected)
  assert.equal(weather.precipitation.geometry.getAttribute('position').array.byteLength, 768)
  dispose(weather.group)
})
