import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'
import { applyCatMotion } from '../src/nest/cat-motion.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

function fixture() {
  const group = new THREE.Group()
  const camera = new THREE.PerspectiveCamera(45, 800 / 600, 0.1, 100)
  camera.position.set(0, 1, 6)
  camera.lookAt(0, 1, 0)
  camera.updateMatrixWorld(true)
  const mesh = (x, y, kind) => {
    const target = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial())
    target.position.set(x, y, 0)
    target.userData = { interactive: true, kind }
    group.add(target)
    return target
  }
  const catHead = mesh(-1.4, 1.5, 'cat')
  const teaGroup = mesh(0, 0.4, 'tea')
  const lampShade = mesh(1.5, 1.5, 'lamp')
  const curtain = mesh(1.5, 2.5, 'curtain')
  const scene = Object.create(NestScene.prototype)
  Object.assign(scene, {
    disposed: false, view: 'inside', phase: 'inside', transition: null,
    bookOpen: false, pointerStart: null, walkLookPointerId: null, walk: { moving: false },
    lightsOn: true, curtainsOpen: true,
    camera, pointer: new THREE.Vector2(), ray: new THREE.Raycaster(),
    room: { group, catHead, teaGroup }, decor: { lampShade, curtains: [curtain] },
    renderer: { domElement: { getBoundingClientRect: () => ({ left: 20, top: 40, width: 800, height: 600 }) } },
  })
  group.updateMatrixWorld(true)
  return { scene, group, camera }
}

test('hotspots project actual visible targets into canvas-local CSS pixels with state labels', () => {
  const { scene } = fixture()
  const targets = scene.getInteractionHotspots()
  assert.deepEqual(targets.map((target) => target.kind).sort(), ['cat', 'curtain', 'lamp', 'tea'])
  assert.equal(targets.find((target) => target.kind === 'lamp').label, '关灯')
  const cat = targets.find((target) => target.kind === 'cat')
  const ndc = scene.room.catHead.getWorldPosition(new THREE.Vector3()).project(scene.camera)
  assert.ok(Math.abs(cat.x - (ndc.x + 1) * 400) < 0.001)
  assert.ok(Math.abs(cat.y - (1 - ndc.y) * 300) < 0.001)
  scene.lightsOn = scene.curtainsOpen = false
  const changed = scene.getInteractionHotspots()
  assert.equal(changed.find((target) => target.kind === 'lamp').label, '开灯')
  assert.equal(changed.find((target) => target.kind === 'curtain').label, '拉开窗帘')
})

test('hotspots use production picking and do not see through opaque objects', () => {
  const { scene, group } = fixture()
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.3), new THREE.MeshBasicMaterial())
  blocker.position.copy(scene.room.catHead.position)
  blocker.position.z = 0.8
  group.add(blocker)
  group.updateMatrixWorld(true)
  assert.equal(scene.getInteractionHotspots().some((target) => target.kind === 'cat'), false)
  blocker.visible = false
  assert.equal(scene.getInteractionHotspots().some((target) => target.kind === 'cat'), true)
})

test('hotspot sampling refreshes moved targets and blockers before a render', () => {
  const { scene, group } = fixture()
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.3), new THREE.MeshBasicMaterial())
  blocker.position.set(100, 1.5, 0.8)
  group.add(blocker)
  group.updateMatrixWorld(true)
  assert.ok(scene.getInteractionHotspots().some(target => target.kind === 'cat'))
  // Do not call updateMatrixWorld: a reduced-motion canvas may not have rendered yet.
  blocker.position.x = scene.room.catHead.position.x
  assert.equal(scene.getInteractionHotspots().some(target => target.kind === 'cat'), false)
  blocker.position.x = 100
  scene.room.catHead.position.x = -0.9
  const cat = scene.getInteractionHotspots().find(target => target.kind === 'cat')
  assert.ok(cat, 'the projected point and the production ray must use the same fresh transforms')
  const ndc = scene.room.catHead.getWorldPosition(new THREE.Vector3()).project(scene.camera)
  assert.ok(Math.abs(cat.x - (ndc.x + 1) * 400) < 0.001)
})

test('real picking distinguishes another interactive object from a transparent non-blocker', () => {
  const { scene, group } = fixture()
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.3), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2 }))
  blocker.position.copy(scene.room.catHead.position)
  blocker.position.z = 0.8
  group.add(blocker)
  assert.ok(scene.getInteractionHotspots().some(target => target.kind === 'cat'))
  blocker.userData = { interactive: true, kind: 'book', shelfBookId: 'diary' }
  assert.equal(scene.getInteractionHotspots().some(target => target.kind === 'cat'), false)
})

test('hidden, offscreen, behind-camera and overlapping targets do not become misleading hotspots', () => {
  const { scene, group } = fixture()
  group.visible = false
  assert.deepEqual(scene.getInteractionHotspots(), [])
  group.visible = true
  scene.room.catHead.position.x = -100
  scene.decor.lampShade.position.z = 10
  scene.decor.curtains[0].position.copy(scene.room.teaGroup.position)
  group.updateMatrixWorld(true)
  const targets = scene.getInteractionHotspots()
  assert.equal(targets.length, 1)
  assert.equal(targets[0].kind, 'tea')
})

test('scene transitions, books, gestures, disposal and the courtyard suppress hotspots', () => {
  for (const patch of [
    { transition: {} }, { bookOpen: true }, { pointerStart: { id: 1 } },
    { disposed: true }, { view: 'far' }, { phase: 'entering' },
    { walkLookPointerId: 0 }, { walk: { moving: true } },
  ]) {
    const { scene } = fixture()
    Object.assign(scene, patch)
    assert.deepEqual(scene.getInteractionHotspots(), [])
  }
})

// Mock only GPU output; construct the real scene, geometry, controls and bound
// frame/matchMedia callbacks. No source extraction or duplicate animation logic.
async function liveSceneFixture(t, reducedMotion = false) {
  const threeUrl = import.meta.resolve('three')
  const facade = `data:text/javascript,${encodeURIComponent(`
    export * from ${JSON.stringify(threeUrl)};
    export class WebGLRenderer {
      constructor({ canvas }) {
        this.domElement = canvas;
        this.shadowMap = {};
        this.capabilities = { maxTextureSize: 4096, getMaxAnisotropy: () => 1 };
      }
      setClearColor() {}
      render(scene) { scene.updateMatrixWorld(true); }
      dispose() {}
    }
  `)}`
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'three' && context.parentURL?.endsWith('scene.ts?frame-integration')) {
        return { url: facade, shortCircuit: true }
      }
      return next(specifier, context)
    },
  })
  let LiveNestScene
  try {
    ;({ NestScene: LiveNestScene } = await import('../src/nest/scene.ts?frame-integration'))
  } finally { hooks.deregister() }
  const noop = () => {}
  const cleanups = []
  let scene
  t.after(() => {
    try { scene?.dispose() } finally { cleanups.reverse().forEach(cleanup => cleanup()) }
  })
  const restoreProperty = (object, key, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { value, writable: true, configurable: true })
    cleanups.push(() => descriptor ? Object.defineProperty(object, key, descriptor) : delete object[key])
  }
  const preference = { matches: reducedMotion, addEventListener: noop, removeEventListener: noop }
  restoreProperty(window, 'matchMedia', () => preference)
  restoreProperty(window, 'clearTimeout', noop)
  restoreProperty(document, 'addEventListener', noop)
  restoreProperty(document, 'removeEventListener', noop)
  restoreProperty(globalThis, 'cancelAnimationFrame', noop)
  restoreProperty(globalThis, 'requestAnimationFrame', () => 0)
  const canvas = {
    style: {}, ownerDocument: document, clientWidth: 800, clientHeight: 600,
    addEventListener: noop, removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 20, top: 40, width: 800, height: 600 }),
  }
  scene = new LiveNestScene(canvas, reducedMotion, buildCat)
  // Drive deterministic frame timestamps without starting timers or a browser.
  scene.requestRender = noop
  scene.scheduleNextFrame = noop
  scene.running = true
  return { scene, preference }
}

function catPose(room) {
  return [
    ...room.cat.scale.toArray(), ...room.catHead.position.toArray(),
    ...room.catHead.rotation.toArray(), ...room.catTail.rotation.toArray(),
    ...room.catEyes.map(eye => eye.scale.y), ...room.catPaw.rotation.toArray(),
    ...room.catEars.flatMap(ear => ear.rotation.toArray()),
  ]
}

function assertSamplerPose(scene) {
  const actual = catPose(scene.getRoom())
  applyCatMotion(scene.getRoom(), scene.elapsed, scene.catAttention, !scene.isReducedMotion())
  assert.deepEqual(actual, catPose(scene.getRoom()), 'the production frame must apply the shared sampler before its overlay')
}

test('actual batched room targets remain projectable and pickable at their physical anchors', async t => {
  const { scene } = await liveSceneFixture(t, true)
  scene.applyView('inside')
  scene.phase = 'inside'
  for (const [kind, anchor, lift] of [
    ['cat', scene.room.catHead, 0], ['tea', scene.room.teaGroup, 0.05],
    ['lamp', scene.decor.lampShade, 0], ['curtain', scene.decor.curtains[0], 0],
  ]) {
    const point = anchor.localToWorld(new THREE.Vector3(0, lift, 0))
    scene.camera.position.copy(point).add(new THREE.Vector3(0, 0, 1.5))
    scene.camera.lookAt(point)
    scene.camera.updateMatrixWorld(true)
    const target = scene.getInteractionHotspots().find(target => target.kind === kind)
    assert.ok(target, `${kind}: the production mesh/group anchor must hit its actual geometry after batching`)
    assert.ok(Math.abs(target.x - 400) < 0.001)
    assert.ok(Math.abs(target.y - 300) < 0.001)
  }
})

test('production frames sample the actual cat rig, smooth petting and restore the baseline', async t => {
  const { scene } = await liveSceneFixture(t)
  scene.applyView('inside')
  scene.phase = 'inside'
  scene.frame(1000)
  scene.frame(1050)
  assert.equal(scene.elapsed, 0.05)
  assertSamplerPose(scene)
  scene.activate('cat')
  assert.equal(scene.activity.cat, 2.4)
  assert.ok(scene.feedback.includes('麦麦'))
  const observations = []
  scene.onFrame = () => {
    assertSamplerPose(scene)
    observations.push(scene.catAttention)
  }
  scene.frame(1100)
  const attention = scene.catAttention
  assert.ok(attention > 0 && attention < 1)
  scene.frame(1150)
  assert.ok(scene.catAttention > attention)
  assert.equal(observations.length, 2)
  scene.activity.cat = 0
  for (let now = 1200; now <= 3200; now += 50) scene.frame(now)
  assert.equal(scene.catAttention, 0)
  assertSamplerPose(scene)
})

test('motion preference switching resets moving/enhanced channels and keeps static pet feedback', async t => {
  const { scene, preference } = await liveSceneFixture(t)
  scene.applyView('inside')
  scene.phase = 'inside'
  scene.frame(1000)
  scene.frame(1050)
  scene.activate('cat')
  scene.frame(1100)
  const elapsed = scene.elapsed
  scene.room.catHead.rotation.x = 0.4
  scene.room.catHead.rotation.y = -0.3
  scene.room.catEars.forEach(ear => { ear.rotation.x = -0.5 })
  preference.matches = true
  scene.onMotionChange()
  assert.equal(scene.isReducedMotion(), true)
  assert.equal(scene.controls.enableDamping, false)
  scene.frame(1150)
  assert.equal(scene.elapsed, elapsed)
  assert.equal(scene.catAttention, 0.65)
  assertSamplerPose(scene)
  const staticPose = catPose(scene.room)
  scene.frame(1200)
  assert.deepEqual(catPose(scene.room), staticPose)
  assert.equal(scene.room.catTail.rotation.y, 0)
  scene.activity.cat = 0
  scene.frame(1250)
  assert.equal(scene.catAttention, 0)
  assert.deepEqual(scene.room.cat.scale.toArray(), [1, 1, 1])
  assert.equal(scene.room.catHead.position.y, scene.room.catHead.userData.baseY)
  assert.ok(scene.room.catEyes.every(eye => eye.scale.y === 1))
  preference.matches = false
  scene.onMotionChange()
  assert.equal(scene.controls.enableDamping, true)
  scene.frame(1300)
  scene.frame(1350)
  assert.ok(scene.elapsed > elapsed)
  assertSamplerPose(scene)
})
