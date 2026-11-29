import assert from 'node:assert/strict'
import { test } from 'node:test'

import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

// Exercise the production scheduling/lifecycle methods without a WebGL context.
function sceneFixture(t) {
  const previous = {
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    clearTimeout: window.clearTimeout,
    setTimeout: window.setTimeout,
    hidden: document.hidden,
  }
  const cancelled = []
  const cleared = []
  const timers = []
  globalThis.cancelAnimationFrame = (id) => cancelled.push(id)
  window.clearTimeout = (id) => cleared.push(id)
  window.setTimeout = (callback, delay) => { timers.push({ callback, delay }); return 50 + timers.length }
  document.hidden = false
  t.after(() => {
    globalThis.cancelAnimationFrame = previous.cancelAnimationFrame
    window.clearTimeout = previous.clearTimeout
    window.setTimeout = previous.setTimeout
    document.hidden = previous.hidden
  })
  const scene = Object.create(NestScene.prototype)
  Object.assign(scene, {
    running: true, disposed: false, bookOpen: true, transition: null,
    room: { bookCover: { rotation: { z: -2.4 }, userData: { openRotationZ: -2.4 } } },
    frameId: 0, idleTimer: 0, lastFrame: 1234, reducedMotion: false,
    walk: { moving: false }, feedbackTime: 2,
    activity: { cat: 0, fire: 0, yarn: 0, art: 0, tea: 0, chime: 0, swing: 0, tree: 0, birdbath: 0, plant: 0 },
    clockDate: new Date(2026, 10, 29, 12, 0, 10),
  })
  let requested = 0
  scene.requestRender = () => { requested++; scene.frameId = 100 + requested }
  return { scene, cancelled, cleared, timers, requested: () => requested }
}

test('reading pauses only after the physical cover and camera transition settle', (t) => {
  const { scene, requested } = sceneFixture(t)
  scene.room.bookCover.rotation.z = -1.2
  assert.equal(scene.isReadingPaused(), false)
  scene.scheduleNextFrame()
  assert.equal(requested(), 1)
  scene.room.bookCover.rotation.z = -2.4
  scene.transition = { target: 'inside' }
  assert.equal(scene.isReadingPaused(), false)
  scene.scheduleNextFrame()
  assert.equal(requested(), 2)
  scene.transition = null
  scene.scheduleNextFrame()
  assert.equal(scene.isReadingPaused(), true)
  assert.equal(requested(), 2)
})

test('settled reading cancels already queued control frames and the minute timer', (t) => {
  const { scene, requested, cancelled, cleared, timers } = sceneFixture(t)
  scene.frameId = 17
  scene.idleTimer = 23
  scene.scheduleNextFrame()
  assert.deepEqual(cancelled, [17])
  assert.deepEqual(cleared, [23])
  assert.equal(scene.frameId, 0)
  assert.equal(scene.idleTimer, 0)
  assert.equal(scene.lastFrame, 0, 'resuming must not advance animations by the reading time')
  assert.equal(requested(), 0)
  assert.equal(timers.length, 0)
})

test('a one-shot reading redraw does not restart the background animation loop', (t) => {
  const { scene, requested, timers } = sceneFixture(t)
  scene.scheduleNextFrame()
  scene.requestRender() // resize, visibility restoration, or motion preference change
  scene.scheduleNextFrame()
  assert.equal(requested(), 1)
  assert.equal(scene.frameId, 0)
  assert.equal(timers.length, 0)
})

test('closing a paused book restores ordinary frame scheduling', (t) => {
  const { scene, requested } = sceneFixture(t)
  scene.scheduleNextFrame()
  scene.bookOpen = false
  assert.equal(scene.isReadingPaused(), false)
  scene.scheduleNextFrame()
  assert.equal(requested(), 1)
})

test('reduced motion pauses reading and retains minute refresh after closing', (t) => {
  const { scene, requested, timers } = sceneFixture(t)
  scene.reducedMotion = true
  scene.feedbackTime = 0
  scene.scheduleNextFrame()
  assert.equal(requested(), 0)
  assert.equal(timers.length, 0)
  scene.bookOpen = false
  scene.scheduleNextFrame()
  assert.equal(requested(), 0)
  assert.equal(timers.length, 1)
  assert.equal(timers[0].callback, scene.requestRender)
})

test('hidden, stopped, or disposed scenes cannot queue continuous or idle work', (t) => {
  const { scene, requested, timers } = sceneFixture(t)
  scene.bookOpen = false
  document.hidden = true
  scene.scheduleNextFrame()
  document.hidden = false
  scene.running = false
  scene.scheduleNextFrame()
  scene.running = true
  scene.disposed = true
  scene.scheduleNextFrame()
  assert.equal(requested(), 0)
  assert.equal(timers.length, 0)
})

test('stop/start keeps the lifecycle independent of the paused reading state', (t) => {
  const { scene, requested, cancelled, cleared } = sceneFixture(t)
  scene.frameId = 19
  scene.idleTimer = 24
  scene.stop()
  assert.equal(scene.isRunning(), false)
  assert.deepEqual(cancelled, [19])
  assert.deepEqual(cleared, [24])
  scene.start()
  assert.equal(scene.isRunning(), true)
  assert.equal(requested(), 1)
  scene.scheduleNextFrame()
  assert.equal(scene.frameId, 0)
  scene.stop()
  scene.disposed = true
  scene.start()
  assert.equal(scene.isRunning(), false)
  assert.equal(requested(), 1)
})
