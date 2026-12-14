import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { installDomStub } from './helpers/dom-stub.mjs'
import { buildCat } from '../src/nest/build-cat.ts'
import { applyCatMotion } from '../src/nest/cat-motion.ts'
import { CatNavigationController } from '../src/nest/cat-navigation.ts'
import { AdaptivePerformanceGovernor, createPerformanceMonitor } from '../src/nest/device-detection.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const restore = installDomStub()
process.on('exit', restore)
const { EnhancedNestScene, updateCatContactShadow } = await import('../src/nest/enhanced-scene.ts')

function fixture(t, hour = 16) {
  const cat = buildCat()
  const group = new THREE.Group()
  const sofa = new THREE.Group()
  sofa.position.set(0, 0.5, 1.5)
  sofa.rotation.y = 0.2
  group.add(sofa)
  sofa.add(cat.group)
  const room = { group, cat: cat.group, catHead: cat.head, catTail: cat.tail,
    catEyes: cat.eyes, catPaw: cat.paw, catEars: cat.ears, catRig: cat.rig }
  const resources = new TrackedResources()
  resources.track(group)
  t.after(() => resources.dispose())
  const nav = new CatNavigationController(42)
  let reduced = false, available = true, mood = null, furniture = null, interval = 1 / 60
  let date = new Date(2026, 11, 12, hour)
  let invalidations = 0, consumed = 0
  const config = { enhancedCatAnimation: true, aoIntensity: 1 }
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    disposed: false, elapsed: 0, config, options: { adaptivePerformance: true },
    presetName: 'high', monitor: createPerformanceMonitor(),
    governor: new AdaptivePerformanceGovernor({ name: 'high', config }),
    catNavigation: nav, catNavigationSample: nav.getSample(),
    catNavigationPrevious: { x: NaN, y: NaN, z: NaN, yaw: NaN, pose: '' },
    catReactionRemaining: 0, catBehavior: 'idle', catMood: 'calm', catTimer: 0, catBlend: 0,
    contactShadows: [],
    nest: {
      isReducedMotion: () => reduced, isReadingPaused: () => false,
      canAnimateCat: () => available && !reduced, canShowCatExpression: () => available, getFrameDate: () => date,
      getFrameInterval: () => interval, getRoom: () => room,
      invalidateCatShadow: () => invalidations++,
      consumeCatInteractionMood() { const result = mood; mood = null; return result },
      consumeCatFurnitureInteraction() { consumed++; const result = furniture; furniture = null; return result },
    },
    updateDust() {}, updateMarkers() {},
  })
  return { enhanced, room, nav, get invalidations() { return invalidations }, get consumed() { return consumed },
    setReduced(value) { reduced = value }, setAvailable(value) { available = value }, setMood(value) { mood = value },
    setFurniture(value) { furniture = value }, setInterval(value) { interval = value },
    setHour(value) { date = new Date(2026, 11, 12, value) },
    frame(dt = 0.05) {
      applyCatMotion(room, enhanced.elapsed, mood ? 1 : 0, !reduced)
      enhanced.update(dt)
    },
  }
}

test('public visitor/time controls forward only the selected mood or room mode', t => {
  const f = fixture(t)
  const received = []
  f.enhanced.nest.reactToVisitor = (...args) => { received.push(args); return args[0] === 'curious' }
  f.enhanced.nest.setRoomTimeMode = (...args) => received.push(args)
  assert.equal(f.enhanced.reactToVisitor('curious'), true)
  assert.equal(f.enhanced.reactToVisitor('calm'), false)
  f.enhanced.setRoomTimeMode('night')
  assert.deepEqual(received, [['curious'], ['calm'], ['night']])
})

test('reduced-motion frames share the scene clock and cannot publish an invented clock after invalidation', t => {
  const f = fixture(t, 23)
  f.setReduced(true)
  const times = []
  f.enhanced.onCatPresentation = () => times.push(f.enhanced.getFrameDate()?.getHours())
  f.frame(0)
  assert.equal(f.enhanced.getFrameDate(), f.enhanced.nest.getFrameDate())
  assert.deepEqual(times, [23])
  f.frame(0)
  assert.deepEqual(times, [23])
  f.enhanced.clearCatPresentation()
  assert.equal(f.enhanced.getFrameDate(), undefined)
  f.setHour(10)
  f.frame(0)
  assert.deepEqual(times, [23, undefined, 10])
  delete f.enhanced.nest.getFrameDate
  f.frame(0)
  assert.equal(f.enhanced.getFrameDate(), undefined)
  assert.equal(times.at(-1), undefined)
})

test('production enhanced frame consumes furniture/pet once and freezes navigation before applying reactions', t => {
  const f = fixture(t)
  for (let i = 0; i < 1000 && f.nav.getSample().pose !== 'walk'; i++) f.frame()
  assert.equal(f.nav.getSample().pose, 'walk')
  const before = structuredClone(f.nav.getSample())
  f.setFurniture('yarn')
  f.frame()
  assert.deepEqual(f.nav.getSample(), before)
  assert.equal(f.enhanced.getCatBehavior(), 'play')
  assert.equal(f.enhanced.catReactionRemaining, 2.4)
  f.frame()
  assert.deepEqual(f.nav.getSample(), before)
  assert.equal(f.enhanced.catReactionRemaining, 2.35)
  f.setMood('affectionate')
  f.setFurniture('curtain')
  f.frame()
  assert.equal(f.enhanced.getCatBehavior(), 'stretch', 'direct pet wins over furniture')
  assert.ok(f.consumed > 0)
})

test('disabled animation freezes travel and consumes furniture without replay on re-enable', t => {
  const f = fixture(t)
  const before = structuredClone(f.nav.getSample())
  f.enhanced.config.enhancedCatAnimation = false
  f.setFurniture('yarn')
  for (let i = 0; i < 50; i++) f.frame()
  assert.deepEqual(f.nav.getSample(), before)
  assert.equal(f.enhanced.catReactionRemaining, 0)
  f.enhanced.config.enhancedCatAnimation = true
  f.frame()
  assert.equal(f.enhanced.getCatBehavior(), 'lookAround')
})

test('reduced motion restores frozen locomotion after the base sampler resets rig channels', t => {
  const f = fixture(t)
  for (let i = 0; i < 1000 && f.nav.getSample().pose !== 'walk'; i++) f.frame()
  assert.equal(f.nav.getSample().pose, 'walk')
  f.setReduced(true)
  f.frame()
  const sample = structuredClone(f.nav.getSample())
  const pose = () => {
    f.room.cat.updateMatrixWorld(true)
    const matrices = []
    f.room.cat.traverse(node => matrices.push(...node.matrix.elements))
    return matrices
  }
  const expected = pose()
  const elapsed = f.enhanced.elapsed
  for (let i = 0; i < 20; i++) f.frame()
  assert.deepEqual(f.nav.getSample(), sample)
  assert.deepEqual(pose(), expected)
  assert.equal(f.enhanced.elapsed, elapsed)
})

test('same-frame clock drives safe sleep/feed holds and direct interaction temporarily overrides them', t => {
  const f = fixture(t, 23)
  f.frame()
  assert.equal(f.nav.getSample().routineActivity, 'sleep')
  assert.equal(f.enhanced.getCatBehavior(), 'sleep')
  assert.ok(f.room.catEyes.every(eye => eye.scale.y >= 0 && eye.scale.y <= 0.06))
  f.setHour(7)
  f.frame()
  assert.equal(f.nav.getSample().routineActivity, 'feed')
  assert.ok(f.room.catHead.rotation.x >= 0.125)
  f.setFurniture('yarn')
  f.frame()
  assert.equal(f.enhanced.getCatBehavior(), 'play')
  assert.equal(f.room.catHead.rotation.x, 0)
  for (let i = 0; i < 55; i++) f.frame()
  assert.equal(f.nav.getSample().routineActivity, 'feed')
  assert.ok(f.room.catHead.rotation.x >= 0.125)
})

test('final expression hook preserves pet closure and resets disabled or unavailable channels', t => {
  const f = fixture(t)
  const rig = f.room.catHead.userData.expression
  assert.ok(rig)
  f.setMood('affectionate')
  f.frame()
  assert.equal(rig.eyes[0].scale.y, 0.55)
  assert.ok(f.room.catEyes[0].scale.y < 1)
  const root = f.room.cat.position.toArray()
  f.enhanced.config.enhancedCatAnimation = false
  f.frame()
  assert.equal(rig.eyes[0].scale.y, 1)
  assert.equal(rig.mouth.visible, false)
  assert.deepEqual(f.room.cat.position.toArray(), root)
  f.enhanced.config.enhancedCatAnimation = true
  f.setReduced(true)
  f.setMood('curious')
  f.frame()
  const ears = f.room.catEars.map(ear => ear.rotation.toArray())
  assert.equal(f.room.catEars[0].rotation.x, 0.1)
  f.setMood('curious')
  f.frame()
  assert.deepEqual(f.room.catEars.map(ear => ear.rotation.toArray()), ears)
  f.setAvailable(false)
  f.frame()
  assert.equal(rig.eyes[0].scale.y, 1)
  assert.equal(rig.mouth.visible, false)
  assert.ok(f.room.catEars.every(ear => ear.rotation.x === 0 && ear.rotation.z === ear.userData.baseRotationZ))
})

test('airborne contact shadow stays at receiver height and fades with altitude', t => {
  const f = fixture(t)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial())
  t.after(() => { shadow.geometry.dispose(); shadow.material.dispose() })
  const sample = structuredClone(f.nav.getSample())
  sample.supportY = 0.05
  f.room.cat.position.set(0, 0.05 - 0.5, -0.5)
  updateCatContactShadow(f.room, shadow, sample)
  const grounded = shadow.material.opacity
  f.room.cat.position.y += 0.7
  updateCatContactShadow(f.room, shadow, sample)
  assert.equal(shadow.position.y, 0.052000000000000005)
  assert.ok(shadow.material.opacity < grounded / 2)
})

test('manual lower quality stays lower when the adaptive governor runs', t => {
  const f = fixture(t)
  f.enhanced.refreshEffects = () => {}
  f.enhanced.applyConfig({ aoIntensity: 0, dustParticleCount: 0, postEffects: false, interactionMarkers: false })
  for (let i = 0; i < 500; i++) f.enhanced.governor.update(5)
  assert.equal(f.enhanced.governor.currentPreset.config.aoIntensity, 0)
  assert.equal(f.enhanced.governor.currentPreset.config.dustParticleCount, 0)
  assert.equal(f.enhanced.governor.downgradeLevel, 0)
  assert.equal(f.enhanced.governor.limited, true)
})

test('raw frame interval detects slow rendering while idle zero-interval frames reset the guard', t => {
  const f = fixture(t)
  f.setInterval(0.2)
  for (let i = 0; i < 6; i++) f.frame(0.05)
  assert.equal(f.enhanced.getPerformanceStats().fps, 5)
  assert.equal(f.enhanced.getPerformanceStats().avgFps, 5)
  f.setInterval(0)
  f.frame()
  assert.equal(f.enhanced.monitor.fps, 0)
})
