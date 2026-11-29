import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installDomStub } from './helpers/dom-stub.mjs'

const restore = installDomStub()
const { NestScene } = await import('../src/nest/scene.ts')
process.on('exit', restore)

test('leaving the canvas cancels a queued hover pick and a later move can schedule a fresh pick', t => {
  const oldRequest = window.requestAnimationFrame
  const oldCancel = window.cancelAnimationFrame
  const oldGlobalCancel = globalThis.cancelAnimationFrame
  const frames = new Map()
  let frameId = 0
  window.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId }
  window.cancelAnimationFrame = id => frames.delete(id)
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame
  t.after(() => {
    window.requestAnimationFrame = oldRequest
    window.cancelAnimationFrame = oldCancel
    if (oldGlobalCancel) globalThis.cancelAnimationFrame = oldGlobalCancel
    else delete globalThis.cancelAnimationFrame
  })
  const hits = []
  const scene = Object.create(NestScene.prototype)
  Object.assign(scene, {
    pointerStart: null, pointerPending: null, pickFrame: 0, transition: null,
    walk: { moving: false }, hovered: null, hoverMesh: null,
    updateHover(x, y) { hits.push([x, y]); this.hovered = 'cat' },
    clearHover() {}, emitState() {},
  })
  function flushFrames() {
    const callbacks = [...frames.values()]
    frames.clear()
    callbacks.forEach(callback => callback())
  }

  scene.pointerMove({ pointerType: 'mouse', clientX: 123, clientY: 45 })
  scene.pointerCancel()
  flushFrames()
  assert.equal(scene.hovered, null, 'A pointer that already left must not restore the old highlight')
  assert.deepEqual(hits, [])

  scene.pointerMove({ pointerType: 'mouse', clientX: 210, clientY: 90 })
  flushFrames()
  assert.deepEqual(hits, [[210, 90]], 'Re-entering must still schedule a fresh hover pick')
})
