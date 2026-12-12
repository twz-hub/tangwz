import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { AdaptivePerformanceGovernor, PERFORMANCE_PRESETS, createPerformanceMonitor } from '../src/nest/device-detection.ts'
import { buildHouse } from '../src/nest/build-house.ts'
import { buildRoom } from '../src/nest/build-room.ts'
import { buildRoomDecor } from '../src/nest/build-room-decor.ts'
import { buildCat } from '../src/nest/build-cat.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

function fixture(t) {
  const scene = Object.create(NestScene.prototype)
  const room = buildRoom(buildCat, 'low')
  const decor = buildRoomDecor(room.bedsideLandscape)
  room.group.add(decor.group)
  const house = buildHouse()
  const resources = new TrackedResources()
  resources.track(house.group)
  resources.track(room.group)
  Object.values(decor.windowPhaseMaps).forEach(texture => resources.trackTexture(texture))
  decor.tvMaps.forEach(texture => resources.trackTexture(texture))
  decor.artworks.forEach(({ map }) => resources.trackTexture(map))
  t.after(() => resources.dispose())
  const renders = []
  Object.assign(scene, {
    room, house, decor,
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(68),
    hemi: new THREE.HemisphereLight(), key: new THREE.DirectionalLight(),
    fill: new THREE.DirectionalLight(), indoorTop: new THREE.PointLight(),
    renderer: { shadowMap: {}, domElement: { style: {} }, render: () => renders.push(scene.shadowsDirty) },
    controls: { enableDamping: true, update() {} },
    walk: { moving: false, update: () => false, followSwing() {}, setReducedMotion() {} },
    disposed: false, running: true, reducedMotion: false, quality: 'high',
    view: 'inside', phase: 'inside', mode: 'overview', spot: 'entry',
    transition: null, queuedSpot: null, bookOpen: false, feedbackTime: 0,
    activity: { cat: 0, fire: 0, yarn: 0, art: 0, tea: 0, chime: 0, swing: 0, tree: 0, birdbath: 0, plant: 0 },
    catAttention: 0, catInteractionMood: null, catFurnitureInteractions: [],
    catShadowBaseline: { scale: 1, tail: 0, attention: 0 },
    fireIntensity: 1, swingPhase: 0, elapsed: 0, lastFrame: 0, frameInterval: 0,
    frameId: 0, idleTimer: 0, shadowElapsed: 0, shadowsDirty: false,
    clockDate: new Date(2026, 2, 15, 12), clockMinute: -1,
    timeOfDay: { daylight: 1, lamps: 0 }, gardenLightsOn: true, gardenLightLevel: 0,
    curtainProgress: 0, curtainsOpen: true, tvChannel: 2, lightsOn: true,
    teaRest: room.teaGroup.position.clone(), yarnY: room.yarn.position.y, artwork: decor.artwork,
    fovTarget: 68, hovered: null, hoverMesh: null, hoverMaterials: null,
    onFrame() {}, onState() {}, refreshHover() {}, emitState() {},
    requestRender() {}, scheduleNextFrame() {}, motionPreference: { matches: false },
  })
  return { scene, renders }
}

function movingPose(scene) {
  const bird = scene.house.garden.birds[0]
  return {
    tree: scene.house.treeCrowns.map(crown => crown.rotation.z),
    swing: scene.house.garden.swingPivot.rotation.x,
    chime: [scene.house.chime.rotation.x, scene.house.chime.rotation.z],
    bird: [bird.head.rotation.x, bird.group.position.y, ...bird.wings.map(wing => wing.rotation.z)],
    smoke: scene.house.smoke.map(sprite => [...sprite.position.toArray(), ...sprite.scale.toArray(), sprite.material.opacity]),
    flies: scene.house.fireflies.map(sprite => [...sprite.position.toArray(), sprite.material.opacity]),
    tea: [...scene.room.teaGroup.position.toArray(), scene.room.teaGroup.rotation.x, scene.room.teaSteam.visible],
    yarn: [scene.room.yarn.rotation.z, scene.room.yarn.position.y],
    leaves: scene.decor.leaves.map(leaf => leaf.rotation.z),
    fire: scene.decor.firePlanes.map(sprite => sprite.scale.y),
    dust: [scene.decor.dust.visible, scene.decor.dust.rotation.y],
    weather: [scene.decor.windowWeather.clouds.position.x, ...scene.decor.windowWeather.precipitation.geometry.attributes.position.array],
  }
}

test('governor low preset never enables a feature and sustained exhaustion emits an actionable bounded signal', () => {
  const steps = [], events = []
  const governor = new AdaptivePerformanceGovernor(PERFORMANCE_PRESETS.low, {
    requiredStreak: 3, onDowngrade: step => steps.push(step), onLowFps: event => events.push(event),
  })
  governor.update(15)
  governor.update(15)
  assert.equal(events.length, 0)
  governor.update(15)
  assert.deepEqual(steps, [])
  assert.deepEqual(governor.currentPreset.config, PERFORMANCE_PRESETS.low.config)
  assert.equal(governor.limited, true)
  assert.deepEqual(events[0], { fps: 15, threshold: 40, preset: 'low', downgradeLevel: 0 })
  for (let i = 0; i < 30; i++) governor.update(15)
  assert.equal(events.length, 1)
  governor.update(60)
  assert.equal(governor.limited, false)
  for (let i = 0; i < 3; i++) governor.update(15)
  assert.equal(events.length, 2)
})

test('medium governor skips no-op AO step and invalid/paused samples break the low streak', () => {
  const steps = []
  const governor = new AdaptivePerformanceGovernor(PERFORMANCE_PRESETS.medium, {
    requiredStreak: 2, onDowngrade: step => steps.push(step),
  })
  governor.update(20)
  governor.update(0)
  governor.update(20)
  assert.equal(steps.length, 0)
  governor.reset()
  governor.update(20)
  assert.equal(steps.length, 0)
  governor.update(20)
  assert.deepEqual(steps, [{ dustParticleCount: 40 }])
  assert.equal(governor.downgradeLevel, 1)
})

test('monitor weights slow render intervals and expires its minimum with the window', () => {
  const monitor = createPerformanceMonitor({ sampleSize: 2 })
  monitor.update(0.1)
  monitor.update(1 / 120)
  assert.ok(Math.abs(monitor.avgFps - 2 / (0.1 + 1 / 120)) < 1e-8)
  assert.ok(monitor.avgFps < 20, 'a 100ms frame must not be hidden by averaging reciprocal FPS')
  monitor.update(1 / 60)
  assert.equal(monitor.minFps, 60)
  for (const size of [NaN, Infinity, -1]) {
    const bounded = createPerformanceMonitor({ sampleSize: size })
    for (let i = 0; i < 100; i++) bounded.update(1 / 60)
    assert.ok(bounded.sampleCount <= 60)
  }
})

test('scene provides unclamped performance intervals but caps animation integration; first frames never sample idle time', t => {
  const { scene } = fixture(t)
  scene.renderFrame(1_000)
  assert.equal(scene.getFrameInterval(), 0)
  scene.renderFrame(1_100)
  assert.ok(Math.abs(scene.getFrameInterval() - 0.1) < 1e-8)
  assert.ok(Math.abs(scene.elapsed - 0.05) < 1e-8)
  assert.ok(scene.getFrameDate() instanceof Date)
  scene.lastFrame = 0 // start, visibility restore, reading/minute pause
  scene.renderFrame(80_000)
  assert.equal(scene.getFrameInterval(), 0)
  assert.equal(scene.elapsed, 0.05)
})

test('normal to reduced to normal consumes motion activity, restores canonical transforms and never replays old gestures', t => {
  const { scene } = fixture(t)
  scene.view = 'far'
  Object.assign(scene.activity, { tree: 1.4, swing: 4.5, chime: 3.8, birdbath: 2.6, plant: 2.2, tea: 3.2, yarn: 1.6, fire: 1.1, cat: 2.4 })
  scene.renderFrame(1_000)
  scene.renderFrame(1_040)
  assert.ok(scene.house.treeCrowns.some(crown => crown.rotation.z !== 0))
  const moving = movingPose(scene)
  scene.motionPreference.matches = true
  scene.syncMotionPreference()
  scene.renderFrame(1_080)
  assert.ok(Object.entries(scene.activity).every(([key, value]) => key === 'cat' || value === 0))
  assert.equal(scene.catAttention, 0.65, 'an active pet remains a static reaction under reduced motion')
  assert.equal(scene.swingPhase, 0)
  assert.ok(scene.house.treeCrowns.every(crown => crown.rotation.z === 0))
  assert.equal(scene.room.teaSteam.visible, false)
  assert.equal(scene.decor.dust.visible, false)
  const quiet = movingPose(scene)
  assert.notDeepEqual(quiet, moving)
  scene.renderFrame(1_120)
  assert.deepEqual(movingPose(scene), quiet, 'all unowned ambient transforms use stable reduced-motion pose')
  scene.motionPreference.matches = false
  scene.syncMotionPreference()
  scene.renderFrame(1_160)
  scene.renderFrame(1_200)
  assert.equal(scene.house.garden.swingPivot.rotation.x, 0)
  assert.ok(scene.house.treeCrowns.every(crown => crown.rotation.z === 0))
  assert.notDeepEqual(movingPose(scene).smoke, quiet.smoke, 'ambient motion resumes')
})

test('low weather is static without losing seasonal objects; lamp diffuser follows actual light in reduced mode', t => {
  const { scene } = fixture(t)
  scene.quality = 'low'
  scene.renderFrame(1_000)
  const initial = movingPose(scene).weather
  scene.renderFrame(1_040)
  assert.deepEqual(movingPose(scene).weather, initial)
  assert.equal(scene.decor.windowWeather.group.visible, true)
  assert.equal(scene.decor.dust.visible, false)
  assert.ok(scene.decor.seasonalProp.season)
  scene.reducedMotion = true
  scene.lightsOn = false
  scene.renderFrame(1_080)
  assert.equal(scene.decor.lampLight.intensity, 0)
  assert.equal(scene.decor.lampGlow.material.opacity, 0)
  scene.lightsOn = true
  scene.renderFrame(1_120)
  assert.equal(scene.decor.lampLight.intensity, 1.8)
  assert.equal(scene.decor.lampGlow.material.opacity, 0.55)
  assert.equal(scene.decor.lampShade.material.emissiveIntensity, 0.38)
})

test('enhanced shadow changes flush in the same frame and do not self-schedule reduced animation', t => {
  const { scene, renders } = fixture(t)
  scene.reducedMotion = true
  let requested = 0
  scene.requestRender = () => requested++
  const order = []
  const flush = scene.refreshShadows.bind(scene)
  scene.refreshShadows = () => { order.push('shadow'); flush() }
  scene.onFrame = () => { order.push('enhanced'); scene.invalidateCatShadow() }
  scene.renderFrame(1_000)
  assert.deepEqual(order, ['enhanced', 'shadow'])
  assert.deepEqual(renders, [false])
  assert.equal(requested, 0)
})

test('reduced idle minute scheduling resets raw frame samples without starting a continuous loop', t => {
  const { scene } = fixture(t)
  const previousSet = window.setTimeout, previousClear = window.clearTimeout
  const timers = []
  window.setTimeout = (fn, delay) => { timers.push({ fn, delay }); return 1 }
  window.clearTimeout = () => {}
  t.after(() => { window.setTimeout = previousSet; window.clearTimeout = previousClear })
  scene.reducedMotion = true
  scene.lastFrame = 1_000
  scene.frameInterval = 0.016
  delete scene.scheduleNextFrame
  scene.scheduleNextFrame()
  assert.equal(timers.length, 1)
  assert.equal(scene.lastFrame, 0)
  assert.equal(scene.getFrameInterval(), 0)
})
