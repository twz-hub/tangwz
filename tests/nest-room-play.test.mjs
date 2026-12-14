import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'
import { sampleRoomAtmosphere } from '../src/nest/room-atmosphere.ts'
import { sampleRoomWeather, updateRoomWeather } from '../src/nest/room-weather.ts'
import { getShelfBook } from '../src/nest/bookshelf-catalog.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
process.on('exit', restore)

// Execute the real constructor, batching, pointer routing, frame and teardown.
// Only GPU output is replaced; tests never start a browser or private API.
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
  if (specifier === 'three' && context.parentURL?.endsWith('scene.ts?room-play'))
    return { url: facade, shortCircuit: true }
  return next(specifier, context)
} })
let NestScene
try { ({ NestScene } = await import('../src/nest/scene.ts?room-play')) }
finally { hooks.deregister() }

function fixture(t, reduced = true) {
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
  let date = new RealDate(2026, 8, 12, 22, 17)
  replace(globalThis, 'Date', class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [date.getTime()])) }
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
  return { scene, states, replace, setDate(value) { date = value }, date: () => date }
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)

function assertLight(scene, target) {
  near(scene.key.intensity, target.keyIntensity + target.keyWindowIntensity)
  assert.equal(scene.decor.windowBase.material.map, scene.decor.windowPhaseMaps[target.phaseFrom])
  assert.equal(scene.decor.windowOverlay.material.map, scene.decor.windowPhaseMaps[target.phaseTo])
}

test('manual room time changes actual lights/window, not frame date, season, garden or clock', t => {
  const { scene, states, date, setDate } = fixture(t)
  scene.frame(1000)
  const actualTime = date().getTime()
  const garden = structuredClone(scene.timeOfDay)
  const hands = [scene.decor.hourHand.rotation.z, scene.decor.minuteHand.rotation.z]
  const expectedDay = sampleRoomAtmosphere(new Date(2026, 8, 12, 12))
  assert.equal(scene.getRoomTimeMode(), 'auto')
  scene.setRoomTimeMode('day')
  assertLight(scene, expectedDay)
  assert.equal(states.at(-1).roomTimeMode, 'day')
  assert.equal(scene.getFrameDate().getTime(), actualTime)
  assert.equal(scene.roomWeather.season, 'autumn')
  scene.frame(1050)
  assertLight(scene, expectedDay)
  assert.equal(scene.getFrameDate().getTime(), actualTime)
  assert.deepEqual(scene.timeOfDay, garden)
  assert.deepEqual([scene.decor.hourHand.rotation.z, scene.decor.minuteHand.rotation.z], hands)
  scene.setRoomTimeMode('night')
  assertLight(scene, sampleRoomAtmosphere(new Date(2026, 8, 12, 23)))
  assert.equal(scene.decor.windowWeather.daylight, 0)
  scene.applyView('far')
  scene.frame(1100)
  const nightGarden = scene.key.intensity
  scene.setRoomTimeMode('day')
  near(scene.key.intensity, nightGarden)
  scene.applyView('inside')
  assertLight(scene, expectedDay)
  setDate(new Date(2026, 8, 13, 8, 30))
  scene.frame(1150)
  scene.setRoomTimeMode('auto')
  assertLight(scene, sampleRoomAtmosphere(date()))
  assert.equal(scene.getFrameDate().getTime(), date().getTime())
})

test('mode validation is idempotent, has no extra timers and emits no discovery or furniture event', t => {
  const { scene, states, replace } = fixture(t)
  let renders = 0
  scene.requestRender = () => renders++
  replace(window, 'setTimeout', () => { throw new Error('no mode-owned timers') })
  replace(globalThis, 'fetch', () => { throw new Error('no room mode request') })
  for (const invalid of [null, undefined, '', 'dusk', {}, 1]) scene.setRoomTimeMode(invalid)
  scene.setRoomTimeMode('auto')
  assert.equal(renders, 0)
  const previous = states.length
  scene.setRoomTimeMode('day')
  scene.setRoomTimeMode('day')
  assert.equal(renders, 1)
  assert.equal(states.length, previous + 1)
  assert.equal(scene.interaction, undefined)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  scene.dispose()
  scene.setRoomTimeMode('night')
  assert.equal(scene.getRoomTimeMode(), 'day')
  assert.equal(renders, 1)
})

test('visitor reaction validates mood and cooldown, is presentation-only and works statically', t => {
  const { scene, replace } = fixture(t)
  let now = 1000, renders = 0
  replace(performance, 'now', () => now)
  scene.requestRender = () => renders++
  const feedback = scene.feedback
  for (const invalid of ['', 'hello', '<script>', {}, null, Infinity]) assert.equal(scene.reactToVisitor(invalid), false)
  assert.equal(scene.canShowCatExpression(), true)
  assert.equal(scene.canAnimateCat(), false)
  for (const mood of ['calm', 'curious', 'affectionate', 'playful']) {
    assert.equal(scene.reactToVisitor(mood), true)
    assert.equal(scene.activity.cat, 2.4)
    assert.equal(scene.consumeCatInteractionMood(), mood)
    assert.equal(scene.consumeCatInteractionMood(), null)
    assert.equal(scene.reactToVisitor(mood), false)
    now += 1000
  }
  assert.equal(renders, 4)
  assert.equal(scene.interaction, undefined)
  assert.equal(scene.consumeCatFurnitureInteraction(), null)
  assert.equal(scene.feedback, feedback)
  scene.frame(1000)
  assert.ok(scene.catAttention > 0, 'real reduced frame applies static pet pose')
  assert.equal(scene.decor.windowWeather.time, 0)
  now = NaN
  assert.equal(scene.reactToVisitor('calm'), false)
})

test('visitor and expression gates reject stopped/hidden/outside/transition/reading scenes without queued reactions', t => {
  const { scene, replace } = fixture(t, false)
  for (const [key, value] of [['running', false], ['disposed', true], ['view', 'far'], ['phase', 'entering'], ['transition', {}], ['bookOpen', true]]) {
    const old = scene[key]
    scene[key] = value
    assert.equal(scene.canShowCatExpression(), false, key)
    assert.equal(scene.canAnimateCat(), false, key)
    assert.equal(scene.reactToVisitor('curious'), false, key)
    assert.equal(scene.catInteractionMood, null)
    scene[key] = old
  }
  replace(document, 'hidden', true)
  assert.equal(scene.canShowCatExpression(), false)
  assert.equal(scene.reactToVisitor('calm'), false)
  replace(document, 'hidden', false)
  assert.equal(scene.canAnimateCat(), true)
})

test('real batched paper pinwheel is pickable, routes plant feedback, retains pose and preserves private book identity', t => {
  const { scene } = fixture(t)
  const pinwheel = scene.decor.pinwheel
  assert.equal(pinwheel.children.length, 5)
  pinwheel.traverse(object => {
    assert.equal(object.userData.dynamic, true)
    if (object instanceof THREE.Mesh) {
      assert.equal(object.userData.kind, 'plant')
      assert.equal(object.userData.interactive, true)
    }
  })
  pinwheel.updateWorldMatrix(true, true)
  const target = pinwheel.getWorldPosition(new THREE.Vector3())
  scene.camera.position.copy(target).add(new THREE.Vector3(0, 0, 0.6))
  scene.camera.lookAt(target)
  scene.camera.updateMatrixWorld(true)
  scene.room.group.updateMatrixWorld(true)
  const hit = scene.pick(400, 300)
  assert.equal(hit?.kind, 'plant')
  assert.ok(pinwheel.children.includes(hit.object), 'real ray hits the pinwheel, not an invisible proxy')
  const event = { isPrimary: true, button: 0, pointerId: 1, clientX: 400, clientY: 300, type: 'pointerup' }
  scene.pointerDown(event)
  scene.pointerUp(event)
  assert.equal(pinwheel.userData.turned, true)
  near(pinwheel.rotation.z, Math.PI / 4)
  assert.match(scene.feedback, /纸风车/)
  assert.equal(scene.interaction.kind, 'plant')
  assert.equal(scene.consumeCatFurnitureInteraction(), 'plant')
  scene.frame(1000)
  scene.frame(1050)
  near(pinwheel.rotation.z, Math.PI / 4)
  scene.activate('plant')
  assert.equal(pinwheel.userData.turned, false)
  near(pinwheel.rotation.z, 0)
  assert.equal(scene.bookOpen, false)
  for (const [section, book] of Object.entries(scene.decor.journalBooks)) {
    assert.equal(book.userData.kind, 'book')
    assert.equal(book.userData.journalSection, section)
    assert.equal(getShelfBook(book.userData.shelfBookId).kind, 'journal')
  }
  const tracked = new Map()
  pinwheel.traverse(object => {
    for (const resource of [object.geometry, ...[object.material].flat()].filter(Boolean)) {
      if (tracked.has(resource)) continue
      tracked.set(resource, 0)
      resource.addEventListener('dispose', () => tracked.set(resource, tracked.get(resource) + 1))
    }
  })
  scene.dispose()
  for (const count of tracked.values()) assert.equal(count, 1, 'shared paper geometry/material release once')
})

test('season animation changes summer/cloud to autumn/leaves with zero texture allocations and bounded absolute poses', t => {
  const { scene, setDate, replace } = fixture(t, false)
  const weather = scene.decor.windowWeather
  const geometry = weather.precipitation.geometry
  const array = geometry.getAttribute('position').array
  const attribute = geometry.getAttribute('position')
  setDate(new Date(2026, 5, 12, 12))
  scene.frame(1000)
  assert.equal(weather.season, 'summer')
  assert.equal(weather.precipitation.visible, false)
  setDate(new Date(2026, 8, 12, 12))
  scene.frame(1050)
  assert.equal(weather.season, 'autumn')
  assert.equal(weather.precipitation.visible, true)
  const sample = sampleRoomWeather(new Date(2026, 8, 12, 12))
  updateRoomWeather(weather, sample, 7, true)
  const pose = [...array]
  updateRoomWeather(weather, sample, 200, true)
  assert.notDeepEqual([...array], pose)
  updateRoomWeather(weather, sample, 7, true)
  assert.deepEqual([...array], pose)
  for (const time of [0, 1, 67, 3600, 1e6]) {
    updateRoomWeather(weather, sample, time, true)
    for (let i = 0; i < attribute.count; i++) {
      assert.ok(Math.abs(attribute.getX(i)) < 0.485)
      assert.ok(Math.abs(attribute.getY(i)) < 0.62)
    }
  }
  assert.equal(weather.precipitation.geometry, geometry)
  assert.equal(geometry.getAttribute('position').array, array)
  assert.equal(weather.precipitation.material.map, null)
  scene.quality = 'low'
  scene.frame(1100)
  assert.equal(weather.time, 0)
  const staticPose = [...array]
  scene.frame(1150)
  assert.deepEqual([...array], staticPose)
  scene.quality = 'high'
  scene.bookOpen = true
  scene.frame(1200)
  assert.equal(weather.time, 0)
  const timers = []
  let frames = 0
  scene.room.bookCover.rotation.z = Number(scene.room.bookCover.userData.openRotationZ)
  scene.requestRender = () => frames++
  replace(window, 'setTimeout', (...args) => timers.push(args))
  Object.getPrototypeOf(scene).scheduleNextFrame.call(scene)
  assert.equal(frames, 0)
  assert.equal(timers.length, 0)
  replace(document, 'hidden', true)
  Object.getPrototypeOf(scene).scheduleNextFrame.call(scene)
  assert.equal(frames, 0)
})


test('opted-in seasonal themes follow the real frame calendar and manual selection cancels automation', t => {
  const { scene, states, setDate } = fixture(t)
  const visible = name => scene.roomFestivals.group.getObjectByName(`nest-room-festival-${name}`).visible
  assert.equal(visible('winter'), false)
  setDate(new Date(2026, 11, 31, 23, 59)); scene.frame(1000)
  assert.equal(visible('winter'), false, 'default mode never automatically decorates')
  scene.setSeasonalRoomFestivals(true)
  assert.equal(visible('winter'), true)
  assert.equal(states.at(-1).roomFestivalSeasonal, true)
  setDate(new Date(2027, 1, 1, 0, 0)); scene.frame(1050)
  assert.equal(visible('spring'), true)
  assert.equal(visible('winter'), false)
  scene.setRoomTimeMode('night')
  assert.equal(visible('spring'), true, 'manual light never rewrites calendar')
  scene.setRoomFestival('winter')
  setDate(new Date(2027, 5, 1)); scene.frame(1100)
  assert.equal(visible('winter'), true, 'explicit theme exits automation')
  assert.equal(states.at(-1).roomFestivalSeasonal, false)
  scene.setSeasonalRoomFestivals(true)
  assert.equal(visible('winter'), false)
  assert.equal(visible('spring'), false)
  assert.equal(states.at(-1).roomFestival, 'none')
})

test('festival application settles the selected wall motif without adding resources or reduced-motion movement', t => {
  const { scene } = fixture(t, false)
  scene.setRoomFestival('winter')
  const winter = scene.roomFestivals.group.getObjectByName('nest-room-festival-winter')
  const spring = scene.roomFestivals.group.getObjectByName('nest-room-festival-spring')
  assert.equal(winter.scale.x, 1)
  assert.equal(spring.scale.x, 1)
  scene.frame(1000)
  scene.frame(1050)
  assert.ok(winter.scale.x > 1.01 && winter.scale.x < 1.1, `winter settles with a bounded overshoot: ${winter.scale.x}`)
  assert.equal(spring.scale.x, 1)
  for (let time = 1100; time <= 1400; time += 50) scene.frame(time)
  assert.equal(winter.scale.x, 1, 'settling returns the shared merged mesh to its authored scale')
  scene.setRoomFestival('spring')
  scene.frame(1450)
  assert.ok(spring.scale.x > 1.01 && spring.scale.x < 1.1)
  scene.applyView('far')
  assert.equal(spring.scale.x, 1, 'leaving the room cancels the transient presentation')
})

test('reduced-motion festival selection remains static', t => {
  const { scene } = fixture(t, true)
  scene.setRoomFestival('winter')
  scene.frame(1000)
  scene.frame(1050)
  assert.equal(scene.roomFestivals.group.getObjectByName('nest-room-festival-winter').scale.x, 1)
})

test('outfits, festival and furniture layout update real scene without changing navigation, time or discovery', t => {
  const { scene, states, date } = fixture(t)
  const obstacles = scene.room.obstacles.map(box => box.clone())
  const rootPosition = scene.room.cat.position.clone()
  const beforeDate = date().getTime()
  const beforeStates = states.length
  const resources = new Set()
  scene.room.group.traverse(object => {
    if (object.isMesh) {
      resources.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) resources.add(material)
    }
  })
  const featureResources = new Set()
  for (const group of [scene.catOutfits.group, scene.roomFestivals.group]) group.traverse(object => {
    if (!object.isMesh) return
    featureResources.add(object.geometry)
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) featureResources.add(material)
  })
  const disposalCounts = new Map([...featureResources].map(resource => [resource, 0]))
  for (const resource of featureResources) resource.addEventListener('dispose', () => disposalCounts.set(resource, disposalCounts.get(resource) + 1))
  let renders = 0
  scene.requestRender = () => renders++
  scene.shadowsDirty = false
  scene.setCatOutfit('scarf')
  assert.equal(scene.catOutfits.selected, 'scarf')
  assert.equal(scene.catOutfits.group.visible, true)
  assert.equal(scene.shadowsDirty, true)
  scene.setRoomFestival('winter')
  assert.equal(scene.roomFestivals.group.getObjectByName('nest-room-festival-winter').visible, true)
  const visibility = Object.values(scene.decor.growth.items).map(item => item.visible)
  scene.setFurnitureLayout('airy')
  assert.equal(scene.decor.growth.items['wall-sprig'].position.y, 2.54)
  assert.deepEqual(Object.values(scene.decor.growth.items).map(item => item.visible), visibility)
  scene.setFurnitureLayout('original')
  assert.equal(scene.decor.growth.items['wall-sprig'].position.y, 2.48)
  assert.ok(renders >= 4)
  assert.deepEqual(scene.room.obstacles, obstacles)
  assert.ok(scene.room.cat.position.equals(rootPosition))
  assert.equal(date().getTime(), beforeDate)
  assert.equal(states.length, beforeStates + 1, 'festival emits only its applied presentation state')
  assert.equal(states.at(-1).roomFestival, 'winter')
  assert.equal(states.at(-1).interaction?.revision, states[beforeStates - 1]?.interaction?.revision, 'presentation changes never invent interaction revisions')
  for (let i = 0; i < 12; i++) {
    scene.setCatOutfit(i % 2 ? 'none' : 'bow')
    scene.setRoomFestival(i % 2 ? 'none' : 'spring')
    scene.setFurnitureLayout(i % 2 ? 'compact' : 'original')
  }
  scene.room.group.traverse(object => {
    if (object.isMesh) assert.ok(resources.has(object.geometry), 'switches never rebuild geometry')
  })
  scene.dispose()
  for (const count of disposalCounts.values()) assert.equal(count, 1)
})
