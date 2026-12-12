import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import * as THREE from 'three'
import { CatToyController, createCatWand } from '../src/nest/cat-toys.ts'
import { buildCat } from '../src/nest/build-cat.ts'
import { CatNavigationController } from '../src/nest/cat-navigation.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
process.on('exit', restore)
const threeUrl = import.meta.resolve('three')
const facade = `data:text/javascript,${encodeURIComponent(`
  export * from ${JSON.stringify(threeUrl)};
  export class WebGLRenderer {
    constructor({canvas}) { this.domElement=canvas; this.shadowMap={};
      this.capabilities={maxTextureSize:4096,getMaxAnisotropy:()=>1}; }
    setClearColor() {} render(scene) { scene.updateMatrixWorld(true); } dispose() {}
  }
`)}`
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'three' && context.parentURL?.endsWith('scene.ts?cat-toys')) return { url: facade, shortCircuit: true }
  return next(specifier, context)
} })
let NestScene
try { ({ NestScene } = await import('../src/nest/scene.ts?cat-toys')) }
finally { hooks.deregister() }
const { EnhancedNestScene } = await import('../src/nest/enhanced-scene.ts')

function fixture(t, reduced = false) {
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
  const noop = () => {}
  replace(window, 'matchMedia', () => ({ matches: reduced, addEventListener: noop, removeEventListener: noop }))
  replace(window, 'clearTimeout', noop)
  replace(document, 'addEventListener', noop)
  replace(document, 'removeEventListener', noop)
  replace(document, 'hidden', false)
  replace(globalThis, 'cancelAnimationFrame', noop)
  replace(globalThis, 'requestAnimationFrame', () => 0)
  const canvas = { style: {}, ownerDocument: document, clientWidth: 800, clientHeight: 600,
    addEventListener: noop, removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) }
  const states = []
  scene = new NestScene(canvas, reduced, buildCat, state => states.push(state))
  scene.requestRender = noop
  scene.scheduleNextFrame = noop
  scene.running = true
  scene.applyView('inside')
  scene.phase = 'inside'
  scene.quality = 'high'
  return { scene, replace, states }
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} vs ${b}`)

test('damped toy sampler is deterministic and timestep independent, then settles exactly', () => {
  for (const kind of ['wand', 'yarn']) {
    const a = new CatToyController(), b = new CatToyController()
    a.kick(kind); b.kick(kind)
    for (let i = 0; i < 60; i++) a.update(1 / 60)
    for (let i = 0; i < 30; i++) b.update(1 / 30)
    for (const key of ['x', 'z', 'lift', 'turn', 'lure']) near(a.getSample()[key], b.getSample()[key])
    assert.notEqual(a.getSample().x, 0)
    a.update(10)
    assert.deepEqual(a.getSample(), { kind: null, x: 0, z: 0, lift: 0, turn: 0, lure: 0 })
    const before = structuredClone(b.getSample())
    for (const bad of [NaN, Infinity, -1, 0]) assert.deepEqual(b.update(bad), before)
  }
})

test('rapid impulses retain position continuity and bounded inertia for every toy', () => {
  for (const kind of ['wand', 'yarn']) {
    const toy = new CatToyController()
    for (let i = 0; i < 2000; i++) {
      const x = toy.getSample().x, z = toy.getSample().z
      toy.kick(kind)
      near(toy.getSample().x, x); near(toy.getSample().z, z)
      const sample = toy.update(1 / 120)
      assert.ok(Math.abs(sample.x) <= 0.2 && Math.abs(sample.z) <= 0.2)
      assert.ok(sample.lift >= 0 && sample.lift <= 0.024)
      assert.ok(Math.abs(sample.turn) <= 0.2 / 0.14)
    }
  }
})

test('reduced/low feedback is static and inactive gates discard inertia without replay', () => {
  const toy = new CatToyController()
  toy.kick('wand', false)
  const staticSample = structuredClone(toy.getSample())
  assert.notEqual(staticSample.turn, 0)
  for (let i = 0; i < 100; i++) assert.deepEqual(toy.update(0.05, false), staticSample)
  assert.deepEqual(toy.update(0.05, true), staticSample)
  toy.kick('yarn'); toy.update(0.05)
  toy.update(0.05, false)
  const frozen = structuredClone(toy.getSample())
  for (let i = 0; i < 100; i++) assert.deepEqual(toy.update(0.05, true), frozen)
  toy.update(0.05, true, false)
  assert.equal(toy.getSample().kind, null)
  assert.equal(toy.getSample().x, 0)
})

test('wand is visible geometry with dynamic pick identity and per-instance once-only resource disposal', () => {
  const a = createCatWand(), b = createCatWand()
  const resources = new TrackedResources()
  const disposed = new Map()
  let meshes = 0
  a.group.traverse(object => {
    assert.equal(object.userData.dynamic, true)
    assert.equal(object.userData.kind, 'wand')
    if (!(object instanceof THREE.Mesh)) return
    meshes++
    assert.equal(object.userData.interactive, true)
    assert.equal(object.material.visible, true)
    assert.equal(object.userData.hitTestOnly, undefined)
    for (const resource of [object.geometry, object.material]) {
      disposed.set(resource, 0)
      resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1))
    }
  })
  assert.equal(meshes, 3)
  assert.notEqual(a.group.children[0].geometry, b.group.children[0].geometry)
  resources.track(a.group); resources.dispose(); resources.dispose()
  for (const count of disposed.values()) assert.equal(count, 1)
  const other = new TrackedResources(); other.track(b.group); other.dispose()
})

test('real scene moves the existing yarn and wand locally; emits feedback, mood and one revision without cat navigation', t => {
  const { scene, states } = fixture(t)
  const root = scene.room.cat.position.clone(), camera = scene.camera.position.clone()
  const rest = scene.room.yarn.position.clone()
  const book = scene.shelfBookId
  assert.equal(scene.playCatToy('yarn'), true)
  assert.equal(scene.interaction.kind, 'yarn')
  assert.equal(scene.consumeCatFurnitureInteraction(), 'yarn')
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  assert.equal(scene.consumeCatInteractionMood(), 'playful')
  scene.frame(1000); scene.frame(1050)
  assert.notDeepEqual(scene.room.yarn.position, rest)
  assert.ok(scene.room.yarn.position.distanceTo(rest) < 0.3)
  const revision = scene.interaction.revision
  scene.activate('wand')
  scene.frame(1100)
  assert.equal(scene.interaction.revision, revision + 1)
  assert.equal(states.at(-1).interaction.kind, 'wand')
  assert.equal(scene.consumeCatFurnitureInteraction(), 'wand')
  assert.notEqual(scene.decor.catWand.group.rotation.z, -0.34)
  assert.deepEqual(scene.room.cat.position, root)
  assert.deepEqual(scene.camera.position, camera)
  assert.equal(scene.shelfBookId, book)
  assert.equal(scene.bookOpen, false)
})

test('scene toy rejection never queues across stopped/hidden/reading/transition or unsafe-navigation gates', t => {
  const { scene, replace } = fixture(t)
  for (const invalid of [null, undefined, '', {}, 'feed']) assert.equal(scene.playCatToy(invalid), false)
  for (const [key, value] of [['running', false], ['disposed', true], ['view', 'far'], ['phase', 'entering'], ['transition', {}], ['bookOpen', true], ['catToyNavigationSafe', false]]) {
    const previous = scene[key]; scene[key] = value
    assert.equal(scene.playCatToy('wand'), false, key)
    scene.activate('yarn')
    assert.equal(scene.pendingInteraction, null)
    assert.equal(scene.interaction, undefined)
    scene[key] = previous
  }
  replace(document, 'hidden', true)
  assert.equal(scene.playCatToy('yarn'), false)
  replace(document, 'hidden', false)
  assert.equal(scene.playCatToy('yarn'), true)
  scene.stop()
  assert.equal(scene.catToys.getSample().kind, null)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  assert.equal(scene.consumeCatInteractionMood(), null)
})

test('hidden/read cancellation drops pending toy reactions; direct petting wins over burst toy furniture', t => {
  const { scene, replace } = fixture(t)
  scene.playCatToy('yarn'); scene.playCatToy('wand')
  scene.activate('cat')
  assert.equal(scene.isCatToyPlaying(), false)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  assert.notEqual(scene.consumeCatInteractionMood(), 'playful')
  assert.equal(scene.activity.cat, 2.4)
  scene.playCatToy('wand')
  scene.bookOpen = true
  scene.frame(1000)
  assert.equal(scene.isCatToyPlaying(), false)
  assert.equal(scene.activity.cat, 0)
  scene.bookOpen = false
  scene.playCatToy('yarn')
  replace(document, 'hidden', true)
  scene.onVisibilityChange()
  assert.equal(scene.isCatToyPlaying(), false)
  assert.equal(scene.activity.cat, 0)
  assert.equal(scene.consumeCatInteractionMood(), null)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  replace(document, 'hidden', false)
  scene.onVisibilityChange()
  scene.frame(1050)
  assert.equal(scene.isCatToyPlaying(), false)
  let disposed = 0
  scene.decor.catWand.group.children[0].geometry.addEventListener('dispose', () => disposed++)
  scene.dispose()
  assert.equal(disposed, 1)
  assert.equal(scene.playCatToy('wand'), false)
})

test('real reduced/low scene toy geometry is static, motion gates consume old spring velocity', t => {
  const { scene } = fixture(t, true)
  assert.equal(scene.playCatToy('wand'), true)
  scene.frame(1000)
  const angle = scene.decor.catWand.group.rotation.z
  scene.frame(1050); scene.frame(1100)
  assert.equal(scene.decor.catWand.group.rotation.z, angle)
  scene.reducedMotion = false
  scene.quality = 'low'
  assert.equal(scene.playCatToy('yarn'), true)
  assert.equal(scene.activity.cat, 0, 'low mode does not start a moving pet reaction')
  const position = scene.room.yarn.position.clone(), turn = scene.room.yarn.rotation.z
  scene.frame(1150); scene.frame(1200)
  assert.deepEqual(scene.room.yarn.position, position)
  assert.equal(scene.room.yarn.rotation.z, turn)
  scene.quality = 'high'
  scene.frame(1250)
  assert.deepEqual(scene.room.yarn.position, position)
})

test('real batched wand is ray-pickable; room-growth setter remains presentation-only', t => {
  const { scene, states } = fixture(t)
  const rod = scene.decor.catWand.group.children[0]
  const target = rod.getWorldPosition(new THREE.Vector3())
  scene.camera.position.copy(target).add(new THREE.Vector3(0, 0, 0.6))
  scene.camera.lookAt(target); scene.camera.updateMatrixWorld(true)
  scene.room.group.updateMatrixWorld(true)
  assert.equal(scene.pick(400, 300)?.kind, 'wand')
  assert.equal(rod.parent, scene.decor.catWand.group)
  const revision = scene.interaction
  const count = states.length
  scene.setRoomGrowth(['wall-sprig'])
  assert.equal(scene.decor.growth.items['wall-sprig'].visible, true)
  assert.equal(scene.interaction, revision)
  assert.equal(states.length, count)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  scene.setRoomGrowth([])
  assert.equal(scene.decor.growth.items['wall-sprig'].visible, false)
})

test('enhanced forwarding respects the authored cat locomotion gate and low quality without moving the rig', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  const nav = new CatNavigationController(42)
  let safe, motion, calls = 0
  Object.assign(enhanced, { config: { enhancedCatAnimation: true }, presetName: 'high', catNavigationSample: nav.getSample(), nest: {
    setCatToyAvailability(a, b) { safe = a; motion = b }, playCatToy() { calls++; return safe }, setRoomGrowth(ids) { assert.deepEqual(ids, ['wall-sprig']) },
  } })
  assert.equal(enhanced.playCatToy('wand'), true)
  for (const pose of ['walk', 'jump']) {
    enhanced.catNavigationSample = { pose }
    assert.equal(enhanced.playCatToy('wand'), false)
  }
  enhanced.catNavigationSample = { pose: 'sit' }; enhanced.presetName = 'low'
  assert.equal(enhanced.playCatToy('yarn'), true)
  assert.equal(motion, false)
  assert.equal(calls, 4)
  enhanced.setRoomGrowth(['wall-sprig'])
})

test('cat contact shadow cache retains the exact tracked shadow and clears on disposal', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  const group = new THREE.Group(), nav = new CatNavigationController()
  const resources = new TrackedResources()
  Object.assign(enhanced, { nest: { getRoom: () => ({ group, cat: group }), dispose() {} }, resources,
    config: { aoIntensity: 1 }, catNavigationSample: nav.getSample(), contactShadows: [], markers: [], dust: null, disposed: false })
  enhanced.buildContactShadows()
  assert.equal(enhanced.catContactShadow, enhanced.contactShadows[0])
  assert.equal(enhanced.catContactShadow.name, 'nest-cat-contact-shadow')
  assert.equal(enhanced.catContactShadow.parent, group)
  let disposals = 0
  enhanced.catContactShadow.geometry.addEventListener('dispose', () => disposals++)
  enhanced.dispose(); enhanced.dispose()
  assert.equal(enhanced.catContactShadow, null)
  assert.equal(disposals, 1)
})


test('scene photo refreshes the actual renderer then copies pixels before encoding, without advancing simulation', async t => {
  const { scene, replace } = fixture(t)
  const calls = []
  const copy = { width: 0, height: 0, getContext: () => ({ drawImage: source => { assert.equal(source, scene.renderer.domElement); calls.push('copy') } }),
    toBlob: callback => { calls.push('encode'); callback(new Blob(['png'], { type: 'image/png' })) } }
  replace(document, 'createElement', () => copy)
  scene.renderer.domElement.width = 1600
  scene.renderer.domElement.height = 900
  scene.renderer.render = (graph, camera) => { assert.equal(graph, scene.scene); assert.equal(camera, scene.camera); calls.push('render') }
  const elapsed = scene.elapsed, lastFrame = scene.lastFrame
  scene.running = false
  const pending = scene.capturePhoto()
  assert.deepEqual(calls, ['render', 'copy', 'encode'])
  assert.equal((await pending).type, 'image/png')
  assert.equal(scene.elapsed, elapsed)
  assert.equal(scene.lastFrame, lastFrame)
  assert.equal(scene.running, false)
  assert.equal(copy.width, 0)
  assert.equal(copy.height, 0)
  scene.bookOpen = true
  await assert.rejects(scene.capturePhoto(), /屋内/)
  assert.equal(calls.length, 3)
})

test('scene resize consumes the low-tier pixel policy and respects the renderer edge limit', t => {
  const { scene } = fixture(t)
  let ratio, size
  scene.mode = 'walk'
  scene.deviceCapabilities = { isLowEnd: true, isMobile: false, devicePixelRatio: 2 }
  scene.renderer.setPixelRatio = value => { ratio = value }
  scene.renderer.setSize = (width, height) => { size = [width, height] }
  scene.resize(3840, 2160)
  assert.ok(ratio < 1)
  assert.ok(3840 * 2160 * ratio ** 2 <= 2_000_000 + 0.001)
  assert.deepEqual(size, [3840, 2160])
  scene.renderer.capabilities.maxTextureSize = 512
  scene.resize(3840, 2160)
  assert.ok(3840 * ratio <= 512)
})
