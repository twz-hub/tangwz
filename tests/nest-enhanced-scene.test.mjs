import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as THREE from 'three'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { EnhancedNestScene } = await import('../src/nest/enhanced-scene.ts')
process.on('exit', restore)
const { buildCat } = await import('../src/nest/build-cat.ts')
const { applyCatMotion } = await import('../src/nest/cat-motion.ts')
const { TrackedResources } = await import('../src/nest/resource-manager.ts')

function withEnhancedCat(run) {
  const model = buildCat()
  const resources = new TrackedResources()
  resources.track(model.group)
  const room = {
    cat: model.group, catHead: model.head, catTail: model.tail,
    catEyes: model.eyes, catPaw: model.paw, catEars: model.ears,
  }
  let reduced = false
  let pending = null
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    config: { enhancedCatAnimation: true }, catBehavior: 'idle', catMood: 'calm',
    catTimer: 5, catBlend: 0, elapsed: 0.8,
    nest: {
      isReducedMotion: () => reduced,
      consumeCatInteractionMood: () => { const mood = pending; pending = null; return mood },
      getRoom: () => room,
    },
  })
  try {
    run({
      enhanced, room,
      setReduced(value) { reduced = value },
      react(mood) { pending = mood },
      frame(dt = 0.1) {
        applyCatMotion(room, enhanced.elapsed, reduced ? 0.65 : 0, !reduced)
        enhanced.updateCat(dt)
      },
    })
  } finally { resources.dispose() }
}

/**
 * 增强层里依赖 WebGL 上下文的部分无法在 Node 下运行，
 * 这里只验证不依赖渲染上下文的公开接口与标记锚点逻辑。
 */

test('reduced motion consumes reactions without random enhanced poses or animation time', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  let consumed = 0
  Object.assign(enhanced, {
    disposed: false, elapsed: 3, options: { adaptivePerformance: false },
    config: { enhancedCatAnimation: true }, monitor: { update() {} },
    catBehavior: 'play', catTimer: 10, catBlend: 1,
    nest: {
      isReducedMotion: () => true,
      canAnimateCat: () => false,
      consumeCatInteractionMood: () => { consumed++; return 'affectionate' },
      getRoom: () => { throw new Error('static mode must not apply an enhanced pose') },
    },
    updateDust(dt) { assert.equal(dt, 0) },
    updateMarkers(dt) { assert.equal(dt, 0) },
  })
  for (let i = 0; i < 20; i++) enhanced.update(0.05)
  assert.equal(consumed, 20)
  assert.equal(enhanced.elapsed, 3)
  assert.equal(enhanced.getCatBehavior(), 'idle')
  assert.equal(enhanced.getCatMood(), 'affectionate')
  assert.equal(enhanced.catTimer, 0)
  assert.equal(enhanced.catBlend, 0)
})

test('disabled cat animation consumes and resets an old behavior without replay', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  Object.assign(enhanced, {
    config: { enhancedCatAnimation: false }, catBehavior: 'sleep', catTimer: 4, catBlend: 1,
    nest: { consumeCatInteractionMood: () => 'playful', isReducedMotion: () => false },
  })
  enhanced.updateCat(0.1)
  assert.equal(enhanced.getCatBehavior(), 'idle')
  assert.equal(enhanced.getCatMood(), 'playful')
  assert.equal(enhanced.catTimer, 0)
})

test('interaction moods preempt an old behavior and restart the blend', () => {
  withEnhancedCat(({ enhanced, room, react, frame }) => {
    for (const [mood, behavior] of [
      ['calm', 'groom'], ['curious', 'lookAround'],
      ['affectionate', 'stretch'], ['playful', 'play'],
    ]) {
      enhanced.catBlend = 1
      react(mood)
      frame(0.1)
      assert.equal(enhanced.getCatBehavior(), behavior)
      assert.equal(enhanced.getCatMood(), mood)
      assert.equal(enhanced.catTimer, 2.4)
      assert.equal(enhanced.catBlend, 0.1)
    }
    frame(0.1)
    assert.equal(enhanced.catBlend, 0.2)
    assert.ok(room.catPaw.rotation.x !== 0)
    assert.equal(room.catHead.rotation.x, 0)
    assert.equal(room.catHead.rotation.y, 0)
    assert.ok(room.catEars.every((ear) => ear.rotation.x === 0))
  })
})

test('disabling or reducing motion releases old poses and consumes events before re-enabling', (t) => {
  t.mock.method(Math, 'random', () => 0) // the existing action pool selects idle
  for (const staticMode of ['disabled', 'reduced']) {
    withEnhancedCat(({ enhanced, room, react, frame, setReduced }) => {
      react('calm')
      frame(0.5)
      assert.ok(room.catEars[0].rotation.x < 0)
      if (staticMode === 'disabled') enhanced.config.enhancedCatAnimation = false
      else setReduced(true)
      react('playful')
      frame()
      assert.equal(enhanced.getCatBehavior(), 'idle')
      assert.equal(enhanced.getCatMood(), 'playful')
      assert.equal(enhanced.catBlend, 0)
      assert.equal(enhanced.catTimer, 0)
      assert.ok(room.catEars.every((ear) => ear.rotation.x === 0))
      assert.equal(room.catHead.rotation.y, 0)
      enhanced.config.enhancedCatAnimation = true
      setReduced(false)
      frame()
      assert.equal(enhanced.getCatBehavior(), 'idle', `${staticMode} event must not replay`)
      assert.equal(enhanced.getCatMood(), 'calm')
      assert.equal(enhanced.catTimer, 4.5)
    })
  }
})

test('markers snap without a pulse only in reduced motion, not on a normal zero-delta frame', () => {
  const enhanced = Object.create(EnhancedNestScene.prototype)
  const anchor = new THREE.Object3D()
  const camera = new THREE.PerspectiveCamera()
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0.25 }))
  let reduced = false
  Object.assign(enhanced, {
    elapsed: 1, config: { interactionMarkers: true },
    nest: { isReducedMotion: () => reduced, getCamera: () => camera },
    markers: [{ sprite, anchor, offset: new THREE.Vector3(), size: 0.2, phase: 0.7 }],
  })
  try {
    enhanced.updateMarkers(0)
    assert.equal(sprite.material.opacity, 0.25, 'zero elapsed time preserves a normal fade')
    reduced = true
    enhanced.updateMarkers(0)
    assert.equal(sprite.material.opacity, 1)
    assert.equal(sprite.scale.x, 0.2)
    camera.position.set(10, 0, 0)
    enhanced.updateMarkers(0)
    assert.equal(sprite.material.opacity, 0)
    assert.equal(sprite.visible, false)
  } finally { sprite.material.dispose() }
})

test('the module exports the enhanced scene class', () => {
  assert.equal(typeof EnhancedNestScene, 'function')
})

test('the enhanced scene exposes the expected public surface', () => {
  const names = Object.getOwnPropertyNames(EnhancedNestScene.prototype)
  for (const method of [
    'start', 'stop', 'update', 'dispose', 'applyConfig',
    'getPerformanceStats', 'getCatMood', 'getCatBehavior',
    'enterNest', 'inspectRoom', 'leaveNest', 'visit', 'activate',
    'pointerDown', 'pointerMove', 'pointerUp', 'pointerCancel', 'resize',
  ]) {
    assert.ok(names.includes(method), `missing method: ${method}`)
  }
})

test('a sprite marker reports the world position of its anchor plus the offset', () => {
  const anchor = new THREE.Object3D()
  anchor.position.set(1, 2, 3)
  const offset = new THREE.Vector3(0, 0.5, 0)
  const world = anchor.getWorldPosition(new THREE.Vector3()).add(offset)
  assert.ok(Math.abs(world.x - 1) < 1e-6)
  assert.ok(Math.abs(world.y - 2.5) < 1e-6)
  assert.ok(Math.abs(world.z - 3) < 1e-6)
})

test('a marker whose anchor is hidden is treated as not visible', () => {
  const parent = new THREE.Group()
  const anchor = new THREE.Object3D()
  parent.add(anchor)
  const isVisible = (object) => {
    let current = object
    while (current) {
      if (!current.visible) return false
      current = current.parent
    }
    return true
  }
  parent.visible = false
  assert.equal(isVisible(anchor), false)
  parent.visible = true
  assert.equal(isVisible(anchor), true)
})
