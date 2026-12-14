import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildCat } from '../src/nest/build-cat.ts'
import { sampleRoomAtmosphere } from '../src/nest/room-atmosphere.ts'
import { sampleRoomAmbience } from '../src/nest/room-ambience.ts'
import { sampleRoomWeather, updateRoomWeather } from '../src/nest/room-weather.ts'
import { sampleRoomWeatherLink } from '../src/nest/room-weather-link.ts'
import { sampleRoomLightDetail } from '../src/nest/room-light-detail.ts'
import { RoomWalkthrough } from '../src/nest/walkthrough.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
process.on('exit', restore)

// Only GPU output is replaced. Constructor, controls, geometry, frame, dates,
// atmosphere and resource disposal all execute the production implementation.
async function fixture(t, reduced = true, hour = 9) {
  const threeUrl = import.meta.resolve('three')
  const facade = `data:text/javascript,${encodeURIComponent(`
    export * from ${JSON.stringify(threeUrl)};
    export class WebGLRenderer {
      constructor({ canvas }) { this.domElement=canvas; this.shadowMap={};
        this.capabilities={maxTextureSize:4096,getMaxAnisotropy:()=>1}; }
      setClearColor() {} render(scene) { scene.updateMatrixWorld(true); } dispose() {}
    }
  `)}`
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'three' && context.parentURL?.endsWith('scene.ts?atmosphere-integration'))
      return { url: facade, shortCircuit: true }
    return next(specifier, context)
  } })
  let NestScene
  try { ({ NestScene } = await import('../src/nest/scene.ts?atmosphere-integration')) }
  finally { hooks.deregister() }
  const cleanups = []
  const replace = (object, key, value) => {
    const previous = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { value, writable: true, configurable: true })
    cleanups.push(() => previous ? Object.defineProperty(object, key, previous) : delete object[key])
  }
  let scene
  t.after(() => {
    try { if (scene && !scene.disposed) scene.dispose() }
    finally { cleanups.reverse().forEach(cleanup => cleanup()) }
  })
  const RealDate = Date
  let date = new RealDate(2026, 11, 12, hour)
  replace(globalThis, 'Date', class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [date.getTime()])) }
  })
  const noop = () => {}
  replace(window, 'matchMedia', () => ({ matches: reduced, addEventListener: noop, removeEventListener: noop }))
  replace(window, 'clearTimeout', noop)
  replace(document, 'addEventListener', noop)
  replace(document, 'removeEventListener', noop)
  replace(globalThis, 'cancelAnimationFrame', noop)
  replace(globalThis, 'requestAnimationFrame', () => 0)
  const canvas = { style: {}, ownerDocument: document, clientWidth: 800, clientHeight: 600,
    addEventListener: noop, removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) }
  scene = new NestScene(canvas, reduced, buildCat)
  scene.requestRender = noop
  scene.scheduleNextFrame = noop
  scene.running = true
  scene.applyView('inside')
  scene.phase = 'inside'
  return { scene, replace, setHour(value) { date = new RealDate(2026, 11, 12, 0, 0, 0, value * 3600000) },
    expected: () => sampleRoomAtmosphere(date) }
}

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`)
function assertTargets(scene, target, transmission = 1, weather = 1) {
  near(scene.hemi.intensity, target.hemiIntensity + target.hemiWindowIntensity * transmission * weather)
  near(scene.key.intensity, target.keyIntensity + target.keyWindowIntensity * transmission * weather)
  near(scene.fill.intensity, target.fillIntensity + target.fillWindowIntensity * transmission * weather)
  near(scene.indoorTop.intensity, target.topIntensity)
  near(scene.decor.roomWarm.intensity, target.warmIntensity)
  assert.deepEqual(scene.key.color.toArray(), target.keyColor.toArray())
  assert.deepEqual(scene.fill.color.toArray(), target.fillColor.toArray())
  assert.deepEqual(scene.hemi.color.toArray(), target.ambientColor.toArray())
  assert.equal(scene.decor.windowBase.material.map, scene.decor.windowPhaseMaps[target.phaseFrom])
  assert.equal(scene.decor.windowOverlay.material.map, scene.decor.windowPhaseMaps[target.phaseTo])
  near(scene.decor.windowOverlay.material.opacity, target.phaseMix)
  near(scene.decor.moonPatch.material.opacity, Math.min(1, target.patchOpacity * transmission * weather))
}

test('entry and frame use identical changing baseline/window targets without a first-frame flash', async t => {
  const { scene, setHour, expected } = await fixture(t)
  const keyPosition = scene.key.position.toArray()
  const domesticTargets = []
  for (const hour of [6.999, 7, 7.5, 8, 9, 10, 12, 16, 17, 18, 18.5, 19, 23]) {
    setHour(hour)
    scene.applyView('inside')
    assertTargets(scene, expected())
    const target = expected()
    domesticTargets.push([target.hemiIntensity, target.keyIntensity, target.fillIntensity, target.topIntensity, target.warmIntensity].join(','))
    const before = [scene.key.intensity, ...scene.key.color.toArray()]
    scene.frame(1000 + hour)
    assert.deepEqual([scene.key.intensity, ...scene.key.color.toArray()], before)
    assertTargets(scene, expected())
    assert.deepEqual(scene.key.position.toArray(), keyPosition)
  }
  assert.ok(new Set(domesticTargets).size >= 4, 'dawn, day, dusk and night domestic light intensity are distinct')
  assert.notDeepEqual(sampleRoomAtmosphere(new Date(2026, 11, 12, 8)).keyColor.toArray(), sampleRoomAtmosphere(new Date(2026, 11, 12, 23)).keyColor.toArray())
})

test('existing lamp toggle still controls its light, emissive shade and glow across time phases', async t => {
  const { scene, setHour } = await fixture(t)
  const count = scene.scene.children.length
  for (const hour of [8, 12, 18, 23]) {
    setHour(hour)
    scene.applyView('inside')
    scene.lightsOn = true
    scene.frame(1000 + hour)
    near(scene.decor.lampLight.intensity, 1.8)
    near(scene.decor.lampShade.material.emissiveIntensity, 0.38)
    near(scene.decor.lampGlow.material.opacity, 0.55)
    scene.activate('lamp')
    scene.frame(1000 + hour)
    near(scene.decor.lampLight.intensity, 0)
    near(scene.decor.lampShade.material.emissiveIntensity, 0)
    near(scene.decor.lampGlow.material.opacity, 0)
    scene.activate('lamp')
    scene.frame(1000 + hour)
    near(scene.decor.lampLight.intensity, 1.8)
    assert.equal(scene.scene.children.length, count)
  }
})

test('room ambience adjusts only existing lights and restores home/outdoor targets', async t => {
  const { scene, expected } = await fixture(t)
  const base=expected(), count=scene.scene.children.length
  for(const id of ['reading','cinema','home']) {
    assert.equal(scene.setRoomAmbience(id),true)
    const preset=sampleRoomAmbience(id)
    near(scene.hemi.intensity,base.hemiIntensity*preset.domesticScale+base.hemiWindowIntensity)
    near(scene.indoorTop.intensity,base.topIntensity*preset.topScale)
    assert.equal(scene.indoorTop.color.getHex(),preset.topColor)
    assert.equal(scene.scene.children.length,count)
  }
  assert.equal(scene.getRoomAmbience(),'home')
  assert.equal(scene.setRoomAmbience('__proto__'),false)
  scene.setRoomAmbience('cinema'); scene.applyView('far')
  near(scene.decor.roomWarm.intensity,base.warmIntensity)
  assert.equal(scene.indoorTop.color.getHex(),sampleRoomAmbience('home').topColor)
})

test('optional offline weather linkage scales only the window contribution and manual lighting stays neutral', async t => {
  const { scene, setHour, expected } = await fixture(t)
  setHour(12)
  scene.applyView('inside')
  const weather = sampleRoomWeather(new Date(2026, 11, 12, 12))
  scene.roomWeather = weather
  const factor = sampleRoomWeatherLink(weather, true, 'auto')
  scene.setRoomWeatherLink(true)
  assertTargets(scene, expected(), 1, factor)
  const domestic = [scene.indoorTop.intensity, scene.decor.roomWarm.intensity]
  const indoorTop = scene.indoorTop.intensity
  const roomWarm = scene.decor.roomWarm.intensity
  scene.setRoomTimeMode('night')
  assertTargets(scene, sampleRoomAtmosphere(new Date(2026, 11, 12, 23)), 1, 1)
  assert.notEqual(scene.indoorTop.intensity, indoorTop, 'manual night samples a different indoor top-light baseline')
  assert.notEqual(scene.decor.roomWarm.intensity, roomWarm, 'manual night samples a different warm-light baseline')
  near(scene.indoorTop.intensity, 1.55)
  near(scene.decor.roomWarm.intensity, 2.25)
  assert.notDeepEqual([scene.indoorTop.intensity, scene.decor.roomWarm.intensity], domestic)
  scene.setRoomTimeMode('auto')
  assertTargets(scene, expected(), 1, factor)
  scene.setRoomWeatherLink(false)
  assertTargets(scene, expected())
})

test('optional indoor light detail scales only existing window and contact-shadow layers', async t => {
  const { scene, setHour, expected } = await fixture(t, true, 9)
  setHour(17)
  scene.applyView('inside')
  const target = expected()
  const detail = sampleRoomLightDetail(target, true, 'auto')
  const domestic = [scene.indoorTop.intensity, scene.decor.roomWarm.intensity]
  scene.setRoomLightDetail(true)
  near(scene.hemi.intensity, target.hemiIntensity + target.hemiWindowIntensity * detail.windowScale)
  near(scene.key.intensity, target.keyIntensity + target.keyWindowIntensity * detail.windowScale)
  near(scene.fill.intensity, target.fillIntensity + target.fillWindowIntensity * detail.windowScale)
  near(scene.indoorTop.intensity, domestic[0])
  near(scene.decor.roomWarm.intensity, domestic[1])
  near(scene.room.contactMaterial.opacity, 0.42 * detail.contactOpacity)
  near(scene.decor.moonPatch.material.opacity, Math.min(1, target.patchOpacity * detail.windowScale))
  const expectedColor = target.patchColor.clone().lerp(new THREE.Color(0xffdbb7), detail.warmth)
  assert.deepEqual(scene.decor.moonPatch.material.color.toArray(), expectedColor.toArray())

  scene.setRoomTimeMode('night')
  const manual = sampleRoomAtmosphere(new Date(2026, 11, 12, 23))
  const manualDetail = sampleRoomLightDetail(manual, true, 'night')
  near(scene.key.intensity, manual.keyIntensity + manual.keyWindowIntensity * manualDetail.windowScale)
  near(scene.room.contactMaterial.opacity, 0.42 * manualDetail.contactOpacity)
  scene.setRoomLightDetail(false)
  near(scene.room.contactMaterial.opacity, 0.42)
  assert.equal(scene.decor.moonPatch.material.color.equals(manual.patchColor), true)
  scene.applyView('far')
  near(scene.room.contactMaterial.opacity, 0.42)
})

test('routine/aftercare cue accents only indoor window transmission and restores neutral targets', async t => {
  const { scene, expected } = await fixture(t, true, 17)
  scene.applyView('inside')
  scene.setRoomLightDetail(true)
  const detail = sampleRoomLightDetail(expected(), true, 'auto')
  const beforeDomestic = [scene.indoorTop.intensity, scene.decor.roomWarm.intensity]
  scene.setCatPresentationCue('rest')
  near(scene.key.intensity, expected().keyIntensity + expected().keyWindowIntensity * detail.windowScale * 0.76)
  assert.deepEqual([scene.indoorTop.intensity, scene.decor.roomWarm.intensity], beforeDomestic)
  scene.curtainsOpen = false
  scene.frame(1000)
  assert.equal(scene.curtainProgress, 1)
  near(scene.key.intensity, expected().keyIntensity)
  scene.curtainsOpen = true
  scene.frame(1050)
  scene.setCatPresentationCue(null)
  near(scene.key.intensity, expected().keyIntensity + expected().keyWindowIntensity * detail.windowScale)
  scene.setCatPresentationCue('after-play')
  near(scene.key.intensity, expected().keyIntensity + expected().keyWindowIntensity * detail.windowScale * 1.1)
  const daylightKey = scene.key.color.clone()
  scene.setCatPresentationCue('rest')
  assert.ok(scene.key.color.r < daylightKey.r || scene.key.color.g < daylightKey.g || scene.key.color.b < daylightKey.b,
    'rest shifts existing window light toward a quieter warm tone')
  scene.setCatPresentationCue(null)
  scene.setRoomTimeMode('night')
  const manual = sampleRoomAtmosphere(new Date(2026, 11, 12, 23))
  const manualDetail = sampleRoomLightDetail(manual, true, 'night')
  near(scene.key.intensity, manual.keyIntensity + manual.keyWindowIntensity * manualDetail.windowScale)
})

test('closed curtains remove only window contributions and retain domestic light', async t => {
  const { scene, expected } = await fixture(t)
  scene.curtainsOpen = false
  scene.frame(1000)
  assert.equal(scene.curtainProgress, 1)
  assertTargets(scene, expected(), 0)
  assert.ok(scene.indoorTop.intensity > 0 && scene.decor.roomWarm.intensity > 0)
  scene.curtainsOpen = true
  scene.frame(1050)
  assertTargets(scene, expected())
})

test('normal frames interpolate numeric light colors while static phases remain continuous', async t => {
  const { scene, setHour, expected } = await fixture(t, false, 10)
  scene.frame(1000)
  const previous = scene.key.color.clone()
  setHour(18.5)
  scene.frame(1050)
  const target = expected()
  const alpha = 1 - Math.exp(-3 * 0.05)
  const interpolated = previous.lerp(target.keyColor, alpha)
  scene.key.color.toArray().forEach((value, index) => near(value, interpolated.toArray()[index]))
  assert.notDeepEqual(scene.key.color.toArray(), target.keyColor.toArray())
  near(scene.decor.windowOverlay.material.opacity, target.phaseMix)
})

test('reduced-motion atmosphere retains one minute wakeup without a new animation loop', async t => {
  const { scene, replace } = await fixture(t)
  let frames = 0
  const timers = []
  scene.requestRender = () => frames++
  replace(window, 'setTimeout', (callback, delay) => { timers.push({ callback, delay }); return timers.length })
  scene.clockDate = new Date()
  scene.frameId = 0
  Object.getPrototypeOf(scene).scheduleNextFrame.call(scene)
  assert.equal(frames, 0)
  assert.equal(timers.length, 1)
  assert.ok(timers[0].delay > 0 && timers[0].delay <= 60000)
  replace(document, 'hidden', true)
  Object.getPrototypeOf(scene).scheduleNextFrame.call(scene)
  assert.equal(timers.length, 1)
})

test('all four phase textures including inactive aliases are disposed exactly once', async t => {
  const { scene } = await fixture(t, true, 23)
  const textures = new Set(Object.values(scene.decor.windowPhaseMaps))
  assert.equal(textures.size, 4)
  assert.ok(textures.has(scene.room.bedsideLandscape.day))
  assert.ok(textures.has(scene.room.bedsideLandscape.night))
  const disposals = new Map([...textures].map(texture => [texture, 0]))
  for (const texture of textures) texture.addEventListener('dispose', () => disposals.set(texture, disposals.get(texture) + 1))
  scene.dispose()
  for (const count of disposals.values()) assert.equal(count, 1)
})

test('cat animation guard freezes navigation, reading, hidden and reduced-motion states', async t => {
  const { scene, replace } = await fixture(t, false)
  assert.equal(scene.canAnimateCat(), true)
  for (const [key, value] of [['transition', {}], ['bookOpen', true], ['phase', 'entering'], ['view', 'far'], ['reducedMotion', true], ['disposed', true]]) {
    const old = scene[key]
    scene[key] = value
    assert.equal(scene.canAnimateCat(), false, key)
    scene[key] = old
  }
  replace(document, 'hidden', true)
  assert.equal(scene.canAnimateCat(), false)
  replace(document, 'hidden', false)
  let renders = 0
  scene.requestRender = () => renders++
  scene.shadowsDirty = false
  scene.invalidateCatShadow()
  assert.equal(scene.shadowsDirty, true)
  assert.equal(renders, 0, 'the enhanced layer already runs inside this frame and must not self-schedule')
})

test('furniture event queue excludes books/cat/outdoors and drains each accepted event once', async t => {
  const { scene } = await fixture(t)
  for (const kind of ['tea', 'lamp', 'curtain', 'tv']) scene.activate(kind)
  assert.deepEqual(Array.from({ length: 5 }, () => scene.consumeCatFurnitureInteraction()), ['tea', 'lamp', 'curtain', 'tv', null])
  for (const kind of ['cat', 'feed', 'book', 'book']) scene.activate(kind)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  for (let index = 0; index < 12; index++) scene.activate('lamp')
  assert.equal(scene.catFurnitureInteractions.length, 8)
  scene.transition = { target: 'inside', spot: 'entry' }
  scene.activate('tea')
  assert.equal(scene.catFurnitureInteractions.length, 8, 'pending actions must not enqueue before execution')
  scene.transition = null
})

test('cat station uses current head target without moving its safe eye or pursuing the cat', async t => {
  const { scene } = await fixture(t)
  scene.room.cat.position.x += 0.8
  scene.room.cat.position.z -= 0.4
  scene.visit('cat')
  const target = scene.room.catHead.getWorldPosition(new THREE.Vector3())
  const direction = target.clone().sub(scene.camera.position).normalize()
  assert.ok(scene.camera.getWorldDirection(new THREE.Vector3()).distanceTo(direction) < 1e-6)
  assert.deepEqual(scene.camera.position.toArray(), [0.18, 1.15, 0.64])
  const before = scene.camera.quaternion.clone()
  scene.room.cat.position.x -= 1
  scene.frame(1000)
  assert.ok(scene.camera.quaternion.angleTo(before) < 1e-6)
})

test('walk target override preserves default stations and rejects invalid targets', () => {
  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 100)
  const controls = new OrbitControls(camera)
  const walk = new RoomWalkthrough(camera, controls, [])
  try {
    walk.enter('cat')
    const defaultPose = camera.quaternion.clone()
    const position = camera.position.clone()
    for (const invalid of [new THREE.Vector3(NaN, 0, 0), position.clone()]) {
      walk.enter('cat', invalid)
      assert.ok(camera.position.distanceTo(position) < 1e-9)
      assert.ok(camera.quaternion.angleTo(defaultPose) < 1e-6)
    }
    walk.enter('cat', new THREE.Vector3(-2, 1, -1))
    assert.ok(camera.position.distanceTo(position) < 1e-9)
    walk.enter('cat')
    assert.ok(camera.quaternion.angleTo(defaultPose) < 1e-6)
  } finally { walk.dispose() }
})
