import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { getLocalRoomSeason } from '../src/nest/room-atmosphere.ts'
import {
  ROOM_WEATHER_LABEL, sampleRoomWeather, sampleRoomWeatherCycle, createRoomWeather, updateRoomWeather,
  createRoomSeasonalProp, updateRoomSeasonalProp,
} from '../src/nest/room-weather.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { installDomStub } from './helpers/dom-stub.mjs'
import { buildRoomDecor } from '../src/nest/build-room-decor.ts'

const atMonth = (month) => new Date(2026, month - 1, 15, 12)
const sample = (month) => sampleRoomWeather(atMonth(month))
const positions = (weather) => [...weather.precipitation.geometry.getAttribute('position').array]
const pose = (weather) => ({ positions: positions(weather), cloudX: weather.clouds.position.x })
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
      weather.clouds.geometry.computeBoundingBox()
      const bounds = weather.clouds.geometry.boundingBox
      assert.ok(bounds.min.x + weather.clouds.position.x > -0.485)
      assert.ok(bounds.max.x + weather.clouds.position.x < 0.485)
      assert.ok(bounds.max.y < 0.62)
    }
  }
  assert.equal(weather.precipitation.geometry, geometry)
  assert.equal(weather.precipitation.material, material)
  assert.equal(geometry.getAttribute('position'), attribute)
  assert.equal(attribute.array, array)
  dispose(weather.group)
})

test('reduced/low motion resets rain and snow to a stable pose and repeated updates are no-ops', () => {
  for (const month of [1, 3, 6]) {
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
